(() => {
  'use strict';
  const html = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const KEY_RE = /^[a-z0-9_]{2,80}$/;
  const REVISION_RE = /^[A-Za-z0-9 .()_-]{1,80}$/;
  const ROLES = new Set(['company_admin','manager','hr','supervisor','employee']);

  async function fetchAvailable({ apiBase, token, companyId, role, fetchImpl = fetch }) {
    if (!ROLES.has(role)) throw new Error('Seu perfil não pode consultar documentos legais.');
    if (typeof companyId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)) throw new Error('Não foi possível identificar a empresa autenticada.');
    if (typeof token !== 'string' || !token) throw new Error('Sua sessão expirou. Entre novamente.');
    const response = await fetchImpl(`${apiBase}/api/companies/${encodeURIComponent(companyId)}/legal-documents`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar os documentos publicados.');
    if (!Array.isArray(data.items)) throw new Error('A API não retornou uma lista válida de documentos.');
    const audience = role === 'employee' ? 'employee' : 'customer';
    const allowed = audience === 'employee'
      ? new Set(['employee_privacy_notice','biometric_notice','data_subject_rights'])
      : new Set(['contract_main','commercial_proposal','data_processing_annex','support_sla','privacy_policy','terms_of_service','cancellation_refund','cookies_local_storage']);
    const items = data.items.filter(item => item && allowed.has(item.document_key)
      && typeof item.title === 'string' && typeof item.revision_label === 'string'
      && KEY_RE.test(item.document_key) && REVISION_RE.test(item.revision_label)
      && Number.isInteger(Number(item.page_count)) && Number(item.page_count) > 0
      && Number.isFinite(Date.parse(item.effective_from)));
    return { items, audience };
  }

  function render({ items, audience }) {
    const heading = audience === 'employee' ? 'Documentos para colaboradores' : 'Documentos da organização';
    const intro = audience === 'employee'
      ? 'Consulte apenas documentos jurídicos publicados e atualmente vigentes para colaboradores.'
      : 'Consulte apenas documentos jurídicos publicados e atualmente vigentes para a organização.';
    const rows = (Array.isArray(items) ? items : []).map(item => {
      const date = new Date(item.effective_from);
      const effectiveDate = Number.isFinite(date.getTime())
        ? new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'America/Sao_Paulo'}).format(date)
        : 'Data indisponível';
      return `<article class="card legal-document-card"><div><h3>${html(item.title)}</h3><p class="muted">Versão ${html(item.revision_label)} · vigente desde ${html(effectiveDate)} · ${Number(item.page_count)} páginas</p></div><button class="secondary" type="button" data-legal-document-download data-document-key="${html(item.document_key)}" data-document-revision="${html(item.revision_label)}">Baixar PDF vigente</button></article>`;
    }).join('');
    return `<section class="legal-documents-page" aria-labelledby="legal-documents-title"><p class="eyebrow">CERTUS · DOCUMENTOS</p><h2 id="legal-documents-title">${heading}</h2><p class="muted">${intro}</p><div class="legal-documents-list">${rows || '<article class="card legal-documents-empty"><h3>Nenhum documento vigente disponível</h3><p>Não há documentos aprovados, publicados e em vigor para este perfil no momento.</p></article>'}</div><p class="muted legal-documents-note">A lista é obtida da API autenticada da sua organização. Minutas e documentos internos não são disponibilizados neste portal.</p></section>`;
  }

  async function bind({ root, apiBase, token, companyId, onError = () => {}, fetchImpl = fetch, documentImpl = document, cryptoImpl = crypto }) {
    if (!root) return;
    root.querySelectorAll('[data-legal-document-download]').forEach(button => {
      button.addEventListener('click', async () => {
        const key = button.dataset.documentKey;
        const revision = button.dataset.documentRevision;
        if (!KEY_RE.test(key || '') || !REVISION_RE.test(revision || '')) return onError('Documento não encontrado.');
        button.disabled = true;
        try {
          const path = `/api/companies/${encodeURIComponent(companyId)}/legal-documents/${encodeURIComponent(key)}/${encodeURIComponent(revision)}/pdf`;
          const response = await fetchImpl(`${apiBase}${path}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' },
            cache: 'no-store',
          });
          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || 'Documento não encontrado.');
          }
          if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) throw new Error('A API não retornou um PDF válido.');
          const blob = await response.blob();
          // Compute the browser-side digest for a visible integrity reference when supported.
          // The server independently verifies source integrity and returns a filtered PDF.
          const digest = [...new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(x => x.toString(16).padStart(2,'0')).join('');
          const expected = String(response.headers.get('X-Document-SHA256') || '').toLowerCase();
          if (!/^[a-f0-9]{64}$/.test(expected) || digest !== expected) throw new Error('A integridade do PDF baixado não confere com o SHA-256 informado pela API.');
          const objectUrl = URL.createObjectURL(blob);
          const link = documentImpl.createElement('a');
          link.href = objectUrl;
          link.download = `certus-${key}-${revision.replace(/[^A-Za-z0-9._-]/g,'_')}.pdf`;
          link.rel = 'noopener';
          documentImpl.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
          if (digest) button.setAttribute('aria-label', `${button.textContent.trim()} (SHA-256 ${digest})`);
        } catch (error) {
          onError(error.message || 'Não foi possível baixar o documento.');
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  const CENTER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const STATUS = {effective:'Vigente',superseded:'Substituído',archived:'Arquivado',signed:'Assinado'};
  const GROUPS = [
    ['Contratos e propostas',['contract_main','commercial_proposal','data_processing_annex','support_sla']],
    ['Comodato',['equipment_bailment']],
    ['Termos e políticas',['privacy_policy','terms_of_service','cancellation_refund','cookies_local_storage']],
  ];
  function centerPath(companyId){if(!CENTER_UUID.test(companyId||''))throw Error('Empresa não identificada.');return '/api/companies/'+encodeURIComponent(companyId)+'/legal-document-center';}
  async function fetchCenter({apiBase,token,companyId,role,fetchImpl=fetch}){
    if(!token||!['company_admin','manager','hr','supervisor'].includes(role))throw Error('Perfil sem acesso à central jurídica.');
    const r=await fetchImpl(apiBase+centerPath(companyId),{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
    const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Central jurídica indisponível.');
    if(!Array.isArray(data.items))throw Error('A central não retornou uma lista válida.');
    const items=data.items.filter(x=>x&&CENTER_UUID.test(x.id)&&['publication','signed'].includes(x.kind)&&Object.hasOwn(STATUS,x.status)&&GROUPS.some(g=>g[1].includes(x.document_key))&&typeof x.title==='string'&&typeof x.revision==='string'&&/^[a-f0-9]{64}$/.test(String(x.sha256).trim())&&(x.kind!=='signed'||role==='company_admin'));
    return {items};
  }
  function renderCenter({items}){
    const fmt=v=>Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(v)):'—';
    const row=x=>`<article class="card legal-document-card"><div><h3>${html(x.title)}</h3><p class="muted">Versão ${html(x.revision)} · ${STATUS[x.status]} · ${x.kind==='signed'?'Assinado em '+fmt(x.signed_at):'Vigência desde '+fmt(x.effective_from)}${x.page_count?' · '+Number(x.page_count)+' páginas':''}</p></div>${x.status==='archived'?'<span class="muted">Retirado de circulação</span>':`<button type="button" class="secondary" data-center-document="${html(x.id)}" data-kind="${html(x.kind)}" data-sha="${html(String(x.sha256).trim())}">Baixar PDF</button>`}</article>`;
    const active=items.filter(x=>x.status==='effective'),history=items.filter(x=>['archived','superseded'].includes(x.status)),signed=items.filter(x=>x.status==='signed');
    return `<section class="legal-documents-page"><p class="eyebrow">CERTUS · DOCUMENTOS</p><h2>Documentos da organização</h2><p class="muted">Documentos finais publicados, contratos assinados e histórico. Minutas não são exibidas.</p>${GROUPS.map(([title,keys])=>{const docs=active.filter(x=>keys.includes(x.document_key));return docs.length?`<h3>${title}</h3><div class="legal-documents-list">${docs.map(row).join('')}</div>`:''}).join('')}${!active.length&&!signed.length?'<article class="card legal-documents-empty"><h3>Nenhum documento vigente disponível</h3><p>Os documentos aparecem após revisão e publicação pelo CERTUS.</p></article>':''}${signed.length?`<h3>Contratos assinados</h3><p class="muted">Assinatura concluída não implica vigência contratual.</p><div class="legal-documents-list">${signed.map(row).join('')}</div>`:''}${history.length?`<details><summary>Histórico de versões (${history.length})</summary><div class="legal-documents-list">${history.map(row).join('')}</div></details>`:''}</section>`;
  }
  function bindCenter({root,apiBase,token,companyId,onError=()=>{},fetchImpl=fetch,cryptoImpl=crypto,documentImpl=document}){
    root?.querySelectorAll('[data-center-document]').forEach(button=>button.addEventListener('click',async()=>{
      button.disabled=true;try{
        const {centerDocument:id,kind,sha}=button.dataset;
        if(!CENTER_UUID.test(id)||!['publication','signed'].includes(kind)||!/^[a-f0-9]{64}$/.test(sha))throw Error('Documento inválido.');
        const r=await fetchImpl(apiBase+centerPath(companyId)+'/'+kind+'/'+encodeURIComponent(id)+'/pdf',{headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},cache:'no-store'});
        if(!r.ok||!(r.headers.get('content-type')||'').toLowerCase().includes('application/pdf'))throw Error('PDF indisponível.');
        const blob=await r.blob(),actual=[...new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
        if(actual!==sha||r.headers.get('X-Document-SHA256')!==sha)throw Error('Integridade do PDF divergente.');
        const url=URL.createObjectURL(blob),a=documentImpl.createElement('a');a.href=url;a.download='certus-'+id+'.pdf';documentImpl.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      }catch(e){onError(e.message||'Download indisponível.')}finally{button.disabled=false}
    }));
  }
  window.CertusLegalDocuments = Object.freeze({ fetchAvailable, render, bind, fetchCenter, renderCenter, bindCenter });
})();

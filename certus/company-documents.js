/* CERTUS Gestão — Documentos da empresa: contrato e Atestados REP-P/PTRP.
   A empresa é sempre a da sessão (o servidor ignora qualquer empresa vinda
   do cliente); aqui só exibimos status, download e histórico devolvidos
   pela API. Nenhum dado de empresa real vive neste arquivo público. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const kinds = new Set(['atestado_rep_p', 'atestado_ptrp', 'contrato']);
  const roles = new Set(['company_admin', 'manager', 'hr']);
  const date = v => (v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

  async function fetchAvailable({ apiBase, token, role, fetchImpl = fetch }) {
    if (!roles.has(role) || !token) throw new Error('Área de documentos indisponível para este perfil.');
    const response = await fetchImpl(`${apiBase}/api/company/documents`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar os documentos da empresa.');
    if (!Array.isArray(data.items)) throw new Error('Resposta inválida.');
    return {
      items: data.items.filter(item => item && uuid.test(item.id) && kinds.has(item.kind)
        && typeof item.title === 'string' && typeof item.status_label === 'string'),
    };
  }

  function render({ items }) {
    const current = items.filter(item => item.status !== 'substituido');
    const history = items.filter(item => item.status === 'substituido');
    const card = item => '<article class="card legal-document-card"><div>'
      + `<h3>${esc(item.title)}</h3>`
      + `<p class="muted">Status: <strong>${esc(item.status_label)}</strong>`
      + `${item.recipient_cnpj ? ` · CNPJ ${esc(item.recipient_cnpj)}` : ''}`
      + `${item.plan?.name ? ` · Plano ${esc(item.plan.name)}` : ''}`
      + `${item.generated_at ? ` · Gerado em ${esc(date(item.generated_at))}` : ''}`
      + `${item.signed_at ? ` · Assinado em ${esc(date(item.signed_at))}` : ''}</p></div>`
      + (item.downloadable
        ? `<button class="secondary" type="button" data-company-document-download data-id="${esc(item.id)}" data-kind="${esc(item.kind)}">Baixar PDF</button>`
        : '<span class="muted">Download liberado após a assinatura.</span>')
      + `<button class="secondary" type="button" data-company-document-history data-id="${esc(item.id)}">Histórico</button>`
      + (item.kind === 'contrato' && item.status === 'aguardando_assinatura_cliente'
        ? `<label class="secondary">Enviar contrato assinado<input type="file" accept="application/pdf" hidden data-company-contract-upload data-id="${esc(item.id)}"></label>`
        : '')
      + `<div data-company-document-history-box="${esc(item.id)}"></div></article>`;
    return '<section class="legal-documents-page company-documents-page">'
      + '<h2>Documentos da empresa</h2>'
      + '<p class="muted">Contrato e Atestados Técnicos REP-P/PTRP da sua empresa matriz (valem para as filiais). '
      + 'Guarde os atestados assinados para apresentação à Inspeção do Trabalho.</p>'
      + (current.length ? `<div class="legal-documents-list">${current.map(card).join('')}</div>`
        : '<p class="muted">Nenhum documento gerado ainda. Eles são criados automaticamente no cadastro da empresa.</p>')
      + (history.length
        ? `<h3>Histórico</h3><div class="legal-documents-list">${history.map(card).join('')}</div>` : '')
      + '</section>';
  }

  async function download({ apiBase, token, id, kind, fetchImpl = fetch }) {
    const response = await fetchImpl(`${apiBase}/api/company/documents/${encodeURIComponent(id)}/pdf`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' }, cache: 'no-store',
    });
    if (!response.ok || !String(response.headers.get('content-type')).includes('application/pdf')) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'PDF indisponível.');
    }
    const blob = await response.blob();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
      .map(x => x.toString(16).padStart(2, '0')).join('');
    if (hash !== response.headers.get('X-Document-SHA256')) throw new Error('Não foi possível confirmar a integridade do PDF.');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certus-${kind}.pdf`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function bind({ root, apiBase, token, onError = () => {}, onReload = () => {}, fetchImpl = fetch }) {
    if (!root) return;
    root.querySelectorAll('[data-company-document-download]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try { await download({ apiBase, token, id: button.dataset.id, kind: button.dataset.kind, fetchImpl }); }
        catch (error) { onError(error.message); } finally { button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-company-document-history]').forEach(button => {
      button.onclick = async () => {
        const box = root.querySelector(`[data-company-document-history-box="${button.dataset.id}"]`);
        if (!box || !uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          const response = await fetchImpl(`${apiBase}/api/company/documents/${encodeURIComponent(button.dataset.id)}/history`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store',
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !Array.isArray(data.items)) throw new Error(data.error || 'Histórico indisponível.');
          box.innerHTML = '<ul class="muted">' + data.items.map(event =>
            `<li>${esc(date(event.created_at))} — ${esc(event.action)}</li>`).join('') + '</ul>';
        } catch (error) { onError(error.message); } finally { button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-company-contract-upload]').forEach(input => {
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file || !uuid.test(input.dataset.id)) return;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = '';
          bytes.forEach(byte => { binary += String.fromCharCode(byte); });
          const response = await fetchImpl(
            `${apiBase}/api/company/documents/${encodeURIComponent(input.dataset.id)}/contract-client-signature`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ pdf_base64: btoa(binary) }),
              cache: 'no-store',
            });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Não foi possível registrar a assinatura do contrato.');
          onReload();
        } catch (error) { onError(error.message); }
      };
    });
  }

  window.CertusCompanyDocuments = Object.freeze({ fetchAvailable, render, bind });
})();

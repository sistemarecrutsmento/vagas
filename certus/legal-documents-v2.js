/* CERTUS Gestão — authenticated final-document registry. */
(() => {
'use strict';
const roles=new Set(['company_admin','manager','hr','supervisor']);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const base=(apiBase,companyId)=>apiBase+'/api/companies/'+encodeURIComponent(companyId)+'/legal-documents-v2';
async function fetchAvailable({apiBase,token,companyId,role,fetchImpl=fetch}){
 if(!uuid.test(String(companyId||''))||!roles.has(role)||!token)throw Error('Área de documentos indisponível para este perfil.');
 const r=await fetchImpl(base(apiBase,companyId),{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
 const d=await r.json().catch(()=>({}));if(!r.ok){const e=Error(d.code==='legal_documents_not_enabled'?'A área de documentos legais ainda não foi liberada para a sua empresa. Se precisar do contrato, fale com a Certus. Os atestados REP-P/PTRP ficam em Configurações → Conformidade REP-P.':(d.error||'Não foi possível consultar os documentos.'));e.code=d.code||'';e.status=r.status;throw e}
 if(!Array.isArray(d.items))throw Error('Resposta inválida.');
 return {items:d.items.filter(x=>x&&uuid.test(x.id)&&['document','signed_contract'].includes(x.kind)&&['current','archived','signed'].includes(x.status)),audience:'customer'};
}
function render({items}){
 const groups=[['Documentos vigentes','current'],['Contratos assinados','signed'],['Histórico','archived']];
 const card=x=>'<article class="card legal-document-card" data-document-kind="'+esc(x.kind)+'"><div class="legal-document-main"><h3>'+esc(x.title)+'</h3><p class="muted legal-document-status">Versão '+esc(x.revision_label)+(x.effective_from?' · vigente desde '+esc(new Date(x.effective_from).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})):'')+'</p></div><div class="legal-document-actions"><button class="secondary" type="button" data-legal-v2-download data-id="'+esc(x.id)+'" data-kind="'+esc(x.kind)+'">Baixar PDF</button></div></article>';
 const visible=groups.map(([title,status])=>[title,status,items.filter(x=>x.status===status)]).filter(([, ,rows])=>rows.length);
 return '<section class="legal-documents-page"><h2>Documentos legais publicados</h2><p class="muted">Documentos finalizados publicados pela Certus para sua organização. Minutas não são disponibilizadas. O contrato assinado na plataforma fica na seção Documentos da empresa desta página; os atestados REP-P/PTRP ficam em Configurações → Conformidade REP-P.</p>'+(visible.length?visible.map(([title,status,rows])=>'<section class="legal-document-section" data-document-section="'+status+'"><h3 class="legal-document-section-title">'+title+'</h3><div class="legal-documents-list">'+rows.map(card).join('')+'</div></section>').join(''):'<p class="muted legal-document-empty">Nenhum documento publicado disponível no momento.</p>')+'</section>';
}
function bind({root,apiBase,token,companyId,onError=()=>{},fetchImpl=fetch}){
 if(!root)return;
 root.querySelectorAll('[data-legal-v2-download]').forEach(button=>button.onclick=async()=>{
 const {id,kind}=button.dataset;if(!uuid.test(id)||!['document','signed_contract'].includes(kind))return;
 button.disabled=true;try{
 const r=await fetchImpl(base(apiBase,companyId)+'/'+kind+'/'+id+'/pdf',{headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},cache:'no-store'});
 if(!r.ok||!String(r.headers.get('content-type')).includes('application/pdf')){const d=await r.json().catch(()=>({}));throw Error(d.code==='legal_documents_not_enabled'?'A área de documentos legais ainda não foi liberada para a sua empresa. Se precisar do contrato, fale com a Certus. Os atestados REP-P/PTRP ficam em Configurações → Conformidade REP-P.':(d.error||'PDF indisponível.'))}
 const blob=await r.blob(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==r.headers.get('X-Document-SHA256'))throw Error('Não foi possível confirmar a integridade do PDF.');
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='certus-'+kind+'-'+id+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
 }catch(e){onError(e.message)}finally{button.disabled=false}
 });
}
window.CertusLegalDocumentsV2=Object.freeze({fetchAvailable,render,bind});
})();

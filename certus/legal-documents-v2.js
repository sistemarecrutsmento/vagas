/* CERTUS Gestão — authenticated final-document registry. */
(() => {
'use strict';
const roles=new Set(['company_admin','manager','hr','supervisor']);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tenant='219932e2-9809-410e-9845-48c61133b433';
const base=(apiBase,companyId)=>apiBase+'/api/companies/'+encodeURIComponent(companyId)+'/legal-documents-v2';
async function fetchAvailable({apiBase,token,companyId,role,fetchImpl=fetch}){
 if(companyId!==tenant||!roles.has(role)||!token)throw Error('Área de documentos indisponível para este perfil.');
 const r=await fetchImpl(base(apiBase,companyId),{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store'});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Não foi possível consultar os documentos.');
 if(!Array.isArray(d.items))throw Error('Resposta inválida.');
 return {items:d.items.filter(x=>x&&uuid.test(x.id)&&['document','signed_contract'].includes(x.kind)&&['current','archived','signed'].includes(x.status)),audience:'customer'};
}
function render({items}){
 const groups=[['Documentos vigentes','current'],['Contratos assinados','signed'],['Histórico','archived']];
 return '<section class="legal-documents-page"><h2>Documentos legais</h2><p class="muted">Documentos finalizados e autorizados para sua organização. Minutas não são disponibilizadas.</p>'+groups.map(([title,status])=>'<h3>'+title+'</h3><div class="legal-documents-list">'+(items.filter(x=>x.status===status).map(x=>'<article class="card legal-document-card"><div><h3>'+esc(x.title)+'</h3><p class="muted">Versão '+esc(x.revision_label)+' · '+esc(x.effective_from?new Date(x.effective_from).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'')+'</p></div><button class="secondary" type="button" data-legal-v2-download data-id="'+esc(x.id)+'" data-kind="'+esc(x.kind)+'">Baixar PDF</button></article>').join('')||'<p class="muted">Nenhum documento disponível nesta categoria.</p>')+'</div>').join('')+'</section>';
}
function bind({root,apiBase,token,companyId,onError=()=>{},fetchImpl=fetch}){
 if(!root)return;
 root.querySelectorAll('[data-legal-v2-download]').forEach(button=>button.onclick=async()=>{
 const {id,kind}=button.dataset;if(!uuid.test(id)||!['document','signed_contract'].includes(kind))return;
 button.disabled=true;try{
 const r=await fetchImpl(base(apiBase,companyId)+'/'+kind+'/'+id+'/pdf',{headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},cache:'no-store'});
 if(!r.ok||!String(r.headers.get('content-type')).includes('application/pdf'))throw Error('PDF indisponível.');
 const blob=await r.blob(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==r.headers.get('X-Document-SHA256'))throw Error('Não foi possível confirmar a integridade do PDF.');
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='certus-'+kind+'-'+id+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
 }catch(e){onError(e.message)}finally{button.disabled=false}
 });
}
window.CertusLegalDocumentsV2=Object.freeze({fetchAvailable,render,bind});
})();

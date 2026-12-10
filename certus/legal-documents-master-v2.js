/* CERTUS Master — finalized legal documents for the pilot organization. */
(() => {
'use strict';
const tenant='219932e2-9809-410e-9845-48c61133b433';
const path='/api/master/companies/'+tenant+'/legal-documents-v2';
const keys=new Set(['contract_main','commercial_proposal','data_processing_annex','equipment_bailment','support_sla','privacy_policy','terms_of_service','cancellation_refund','cookies_local_storage']);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const status={draft:'Minuta final para revisão',approved:'Aprovado',rejected:'Rejeitado',published:'Publicado / programado',archived:'Arquivado'};
function render(sources,items){
 return '<article class="demo-card" id="legal-final-console"><h3>Documentos finalizados · Multigym</h3><p class="sub">Importe uma versão final preenchida, sem páginas internas. Revise o PDF exato antes de aprovar. Publicação e vigência são ações separadas.</p><form id="legal-final-upload"><label class="label">Fonte<select name="source_id" required><option value="">Selecione</option>'+sources.filter(s=>keys.has(s.document_key)).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+' · '+esc(s.revision_label)+'</option>').join('')+'</select></label><label class="label">Nova revisão<input name="revision_label" maxlength="80" required></label><label class="label">PDF final (até 2 MB)<input type="file" name="pdf" accept="application/pdf,.pdf" required></label><label><input type="checkbox" name="confirm_fields_resolved" required> Todos os campos obrigatórios foram preenchidos e conferidos.</label><label><input type="checkbox" name="confirm_no_internal_pages" required> O PDF não inclui páginas ou informações internas.</label><button class="demo-button primary" type="submit">Importar para revisão</button></form>'+items.map(x=>'<section class="demo-card"><h4>'+esc(x.title)+'</h4><p class="sub">Versão '+esc(x.revision_label)+' · '+esc(status[x.state]||x.state)+' · '+esc(x.effective_from||'Sem vigência definida')+'</p><p class="sub">SHA-256 <code>'+esc(x.sha256)+'</code></p><button class="demo-button" type="button" data-final-pdf="'+esc(x.id)+'" data-hash="'+esc(String(x.sha256).trim())+'">Conferir PDF exato</button><details><summary>Histórico de revisão e publicação</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(x.events||[],null,2))+'</pre></details>'+(['draft','approved','published'].includes(x.state)?'<form class="legal-final-event" data-id="'+esc(x.id)+'" data-hash="'+esc(String(x.sha256).trim())+'"><label class="label">Ação<select name="action">'+(x.state==='draft'?'<option value="approved">Registrar aprovação jurídica</option><option value="rejected">Rejeitar</option>':x.state==='approved'?'<option value="published">Publicar / programar vigência</option><option value="rejected">Rejeitar</option>':'<option value="archived">Arquivar</option>')+'</select></label>'+(x.state==='draft'?'<label class="label">Referência do parecer jurídico<input name="review_reference" maxlength="500"></label><label><input type="checkbox" name="confirm_reviewed"> Conferi o PDF e possuo aprovação jurídica documentada para seu SHA-256.</label>':'')+(x.state==='approved'?'<label class="label">Início da vigência (horário local)<input type="datetime-local" name="effective_from"></label><label><input type="checkbox" name="confirm_publish"> Autorizo expressamente a publicação para a Multigym.</label>':'')+'<label class="label">Justificativa<input name="note" minlength="8" maxlength="2000" required></label><button class="demo-button primary" type="submit">Registrar ação</button></form>':'')+'</section>').join('')+'</article>';
}
function bind({apiWrite,apiBase,token,refresh,root=document}){
 const form=root.querySelector('#legal-final-upload');
 if(!form)return;
 form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),file=f.get('pdf'),button=e.submitter;button.disabled=true;try{
 if(!file||file.size>2000000)throw Error('PDF de até 2 MB obrigatório.');
 const bytes=new Uint8Array(await file.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
 await apiWrite(path,'POST',{source_id:f.get('source_id'),revision_label:f.get('revision_label'),pdf_base64:btoa(raw),confirm_fields_resolved:f.has('confirm_fields_resolved'),confirm_no_internal_pages:f.has('confirm_no_internal_pages')});await refresh();
 }catch(err){alert(err.message)}finally{button.disabled=false}};
 root.querySelectorAll('.legal-final-event').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),button=e.submitter,action=f.get('action');if(!confirm('Registrar esta ação para o PDF identificado pelo SHA-256 exibido?'))return;button.disabled=true;try{
 const body={action,sha256:form.dataset.hash,note:f.get('note'),review_reference:f.get('review_reference'),confirm_reviewed:f.has('confirm_reviewed'),confirm_publish:f.has('confirm_publish')};
 if(action==='published'){if(!f.get('effective_from'))throw Error('Informe a vigência.');body.effective_from=new Date(f.get('effective_from')).toISOString();}
 await apiWrite(path+'/'+encodeURIComponent(form.dataset.id)+'/events','POST',body);await refresh();
 }catch(err){alert(err.message)}finally{button.disabled=false}});
 root.querySelectorAll('[data-final-pdf]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{
 const r=await fetch(apiBase+path+'/'+encodeURIComponent(button.dataset.finalPdf)+'/pdf',{headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},cache:'no-store'});
 if(!r.ok||!String(r.headers.get('content-type')).includes('application/pdf'))throw Error('PDF indisponível.');
 const blob=await r.blob(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==button.dataset.hash||hash!==r.headers.get('X-Document-SHA256'))throw Error('SHA-256 divergente.');
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='certus-revisao-'+button.dataset.finalPdf+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
 }catch(e){alert(e.message)}finally{button.disabled=false}});
}
window.CertusFinalLegalMaster=Object.freeze({path,render,bind});
})();

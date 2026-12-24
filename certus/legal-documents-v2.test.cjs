'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const tenant='22222222-2222-4222-8222-222222222222',id='11111111-1111-4111-8111-111111111111';
function load(name){const context={window:{},document:{},Date,Set,URL};const raw=fs.readFileSync(path.join(__dirname,name),'utf8');const code=name==='master-runtime.js'?raw.split('/* BEGIN CERTUS FINAL LEGAL MASTER */')[1].split('/* END CERTUS FINAL LEGAL MASTER */')[0]:raw;vm.runInNewContext(code,context);return context.window;}
test('final registry renders only allowed categories and escapes uploaded titles',async()=>{
 const ui=load('legal-documents-v2.js').CertusLegalDocumentsV2;
 const row={id,kind:'document',status:'current',title:'<img src=x onerror=alert(1)>',revision_label:'1.0',effective_from:'2026-12-01T00:00:00Z'};
 const fetchImpl=async(url,opts)=>{assert.equal(url,'https://example.test/api/companies/'+tenant+'/legal-documents-v2');assert.equal(opts.headers.Authorization,'Bearer fixture');assert.equal(opts.cache,'no-store');return {ok:true,json:async()=>({items:[row,{...row,status:'draft'},{...row,id:'not-uuid'}]})}};
 const result=await ui.fetchAvailable({apiBase:'https://example.test',companyId:tenant,token:'fixture',role:'manager',fetchImpl});
 assert.equal(result.items.length,1);const html=ui.render(result);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src/);assert.doesNotMatch(html,/Contratos assinados/);assert.doesNotMatch(html,/Histórico/);assert.match(html,/Documentos vigentes/);
 await assert.rejects(ui.fetchAvailable({apiBase:'https://example.test',companyId:'not-a-uuid',token:'fixture',role:'manager',fetchImpl}),/indisponível/);
 await assert.rejects(ui.fetchAvailable({apiBase:'https://example.test',companyId:tenant,token:'fixture',role:'employee',fetchImpl}),/indisponível/);
});
test('Master requires final field confirmation, exact review and separate publication',()=>{
 const ui=load('master-runtime.js').CertusFinalLegalMaster;
 const sources=[{id:1,document_key:'equipment_bailment',title:'Comodato',revision_label:'0.3'}];
 const html=ui.render(sources,[{id,title:'Fixture',revision_label:'1.0',state:'draft',sha256:'a'.repeat(64),events:[]},{id,title:'Fixture',revision_label:'2.0',state:'approved',sha256:'b'.repeat(64),events:[]}]);
 for(const term of ['confirm_fields_resolved','confirm_no_internal_pages','confirm_reviewed','confirm_publish','effective_from','data-final-pdf','document_text','legal-load-template','legal-required-fields'])assert.ok(html.includes(term),term);
});

'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const script = fs.readFileSync(path.join(__dirname, 'legal-documents.js'), 'utf8');
const portalShell = fs.readFileSync(path.join(__dirname, 'operacao-schedules-v2.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');

test('legal documents remain available through authorized routes and the Multigym management sidebar only', () => {
  assert.match(portalShell, /views=\{documents:'Documentos legais'/);
  assert.match(portalShell, /\['worker','timesheet'\]\.includes\(k\)/);assert.match(portalShell,/id="notification-center-shortcut"/);
  assert.match(portalShell, /'reports','password','settings'/);
  assert.doesNotMatch(portalShell, /'reports','documents','password','settings'/);
  const helper = portalShell.match(/function showMultigymLegalDocumentsMenu\(account\)\{[^\n]+\}/)?.[0];
  assert.ok(helper);
  const visible = require('node:vm').runInNewContext(helper + ';showMultigymLegalDocumentsMenu');
  const tenant = '219932e2-9809-410e-9845-48c61133b433';
  for (const role of ['company_admin','manager','hr','supervisor']) {
    assert.equal(visible({role,company:{id:tenant}}),true);
    assert.equal(visible({role,company_id:tenant}),true);
    assert.equal(visible({role,company:{id:'11111111-1111-4111-8111-111111111111',name:'Multigym'}}),false);
    assert.equal(visible({role}),false);
  }
  assert.equal(visible({role:'employee',company:{id:tenant}}),false);
  assert.equal(visible({role:'unknown',company:{id:tenant}}),false);
  assert.equal(visible({role:'company_admin',company:{id:tenant},support_session:true}),false);
  assert.match(portalShell,/\.\.\.\(showMultigymLegalDocumentsMenu\(user\)\?\['documents'\]:\[\]\)/);
  assert.match(indexHtml,/multigym-legal-documents=20261210-v1/);
  assert.match(serviceWorker,/multigym-legal-documents=20261210-v1/);
  assert.match(portalShell, /if\(v==='documents'\)return await renderLegalDocuments\(\)/);
  assert.match(portalShell, /fetchAvailable\(\{apiBase:API,token,companyId:user\?\.company\?\.id\|\|user\?\.company_id,role:user\?\.role\}\)/);
  assert.match(indexHtml, /legal-documents\.js\?v=approved-legal-docs-20261130-v1/);
  assert.match(serviceWorker, /legal-documents\.js\?v=approved-legal-docs-20261130-v1/);
});

test('authenticated legal-document portal filters by role and downloads only through the tenant PDF route', async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const companyId = '11111111-1111-4111-8111-111111111111';
  const calls = [];
  try {
    await page.route('https://legal-documents.test/**', route => route.fulfill({status:200,contentType:'text/html',body:'<main id="content"></main><p id="message"></p>'}));
    await page.goto('https://legal-documents.test/');
    await page.addScriptTag({ content: script });
    const result = await page.evaluate(async ({ companyId }) => {
      const requestLog = [];
      const pdfText='%PDF synthetic published-only';
      const pdfHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pdfText)))].map(x=>x.toString(16).padStart(2,'0')).join('');
      const response = (items, type='application/json') => ({
        ok: true, status: 200,
        headers: { get: name => name.toLowerCase()==='content-type'?type:name.toLowerCase()==='x-document-sha256'?pdfHash:null },
        json: async () => ({items}),
        blob: async () => new Blob([pdfText],{type:'application/pdf'}),
      });
      const fetchImpl = async (url, options={}) => {
        requestLog.push({url, authorization: options.headers?.Authorization, accept: options.headers?.Accept, cache: options.cache});
        if (url.endsWith('/legal-documents')) return response([
          {document_key:'employee_privacy_notice',title:'Aviso válido',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:2},
          {document_key:'biometric_notice',title:'Aviso <img src=x onerror=alert(1)>',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:2},
          {document_key:'contract_main',title:'Somente organização',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:7},
          {document_key:'equipment_bailment',title:'Anexo interno de comodato',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:4},
          {document_key:'privacy_policy',title:'Fonte sem status ativo',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:4},
        ]);
        if (url.endsWith('/employee_privacy_notice/0.3/pdf')) return response([], 'application/pdf');
        throw new Error('Unexpected request ' + url);
      };
      const available = await window.CertusLegalDocuments.fetchAvailable({
        apiBase:'https://certus-api.example.test', token:'synthetic-tenant-token', companyId,
        role:'employee', fetchImpl,
      });
      document.querySelector('#content').innerHTML = window.CertusLegalDocuments.render(available);
      await window.CertusLegalDocuments.bind({
        root:document.querySelector('#content'), apiBase:'https://certus-api.example.test',
        token:'synthetic-tenant-token', companyId, fetchImpl,
      });
      const button=document.querySelector('[data-legal-document-download]');
      const download={key:button?.dataset.documentKey,revision:button?.dataset.documentRevision,text:button?.textContent};
      // Avoid opening a real file chooser/download in this isolated browser fixture.
      const created=[];
      URL.createObjectURL=()=>{created.push('blob:synthetic');return 'blob:synthetic'};
      URL.revokeObjectURL=()=>{};
      const origClick=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){window.__syntheticDownload={href:this.href,filename:this.download};};
      button.click();
      await new Promise((resolve,reject)=>{const started=Date.now();const timer=setInterval(()=>{if(window.__syntheticDownload){clearInterval(timer);resolve()}else if(Date.now()-started>5000){clearInterval(timer);reject(new Error('Synthetic PDF download did not finish'))}},10)});
      HTMLAnchorElement.prototype.click=origClick;
      return {
        requestLog, available:available.items.map(x=>x.document_key),
        html:document.querySelector('#content').innerHTML,
        titleText:document.querySelector('#content').textContent,
        download, saved:window.__syntheticDownload, created,
      };
    }, { companyId });
    calls.push(...result.requestLog);
    assert.deepEqual(result.available, ['employee_privacy_notice','biometric_notice']);
    assert.ok(!result.html.includes('contract_main') && !result.html.includes('equipment_bailment') && !result.html.includes('privacy_policy'));
    assert.ok(!result.html.includes('<img src=x'));
    assert.match(result.html, /&lt;img/);
    assert.ok(!result.titleText.includes('Somente organização'));
    assert.equal(result.requestLog[0].url, `https://certus-api.example.test/api/companies/${companyId}/legal-documents`);
    assert.equal(result.requestLog[0].authorization,'Bearer synthetic-tenant-token');
    assert.equal(result.requestLog[0].cache,'no-store');
    assert.equal(result.saved.filename,'certus-employee_privacy_notice-0.3.pdf');
    assert.match(result.saved.href,/^blob:/);
    assert.equal(result.requestLog[1].url,`https://certus-api.example.test/api/companies/${companyId}/legal-documents/employee_privacy_notice/0.3/pdf`);
    assert.equal(result.requestLog[1].authorization,'Bearer synthetic-tenant-token');
    assert.equal(result.requestLog[1].accept,'application/pdf');

    const management = await page.evaluate(async () => {
      const fetchImpl=async url=>({ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>({items:[
        {document_key:'contract_main',title:'Contrato vigente',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:7},
        {document_key:'employee_privacy_notice',title:'Somente colaboradores',revision_label:'0.3',effective_from:'2026-11-29T00:00:00Z',page_count:2},
      ]})});
      return window.CertusLegalDocuments.fetchAvailable({apiBase:'https://certus-api.example.test',token:'synthetic-management-token',companyId:'11111111-1111-4111-8111-111111111111',role:'manager',fetchImpl});
    });
    assert.deepEqual(management.items.map(x=>x.document_key),['contract_main']);
    const empty = await page.evaluate(() => window.CertusLegalDocuments.render({items:[],audience:'employee'}));
    assert.match(empty,/Nenhum documento vigente disponível/);
    assert.doesNotMatch(empty,/DOC-20261129-WA00/);
  } finally {
    await browser.close();
  }
  assert.equal(calls.length,2);
});

test('pilot document center groups final documents, protects signed artifacts and rejects tampered downloads', async()=>{
 const browser=await chromium.launch({headless:true}),page=await browser.newPage();
 const companyId='219932e2-9809-410e-9845-48c61133b433';
 try{
  await page.route('https://legal-center.test/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<main id="content"></main>'}));
  await page.goto('https://legal-center.test/');await page.addScriptTag({content:script});
  const result=await page.evaluate(async({companyId})=>{
   const text='%PDF synthetic final',sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');
   const rows=[
    {id:'11111111-1111-4111-8111-111111111111',kind:'publication',status:'effective',document_key:'terms_of_service',title:'Termos <img src=x>',revision:'2',effective_from:'2026-12-01',sha256:sha,page_count:1},
    {id:'22222222-2222-4222-8222-222222222222',kind:'publication',status:'archived',document_key:'terms_of_service',title:'Versão retirada',revision:'1',effective_from:'2026-11-01',sha256:sha},
    {id:'33333333-3333-4333-8333-333333333333',kind:'signed',status:'signed',document_key:'contract_main',title:'Contrato assinado',revision:'3',signed_at:'2026-12-01',sha256:sha},
    {id:'44444444-4444-4444-8444-444444444444',kind:'publication',status:'draft',document_key:'terms_of_service',title:'Minuta privada',revision:'4',sha256:sha}
   ];
   const calls=[],errors=[];
   const fetchImpl=async(url,opts)=>{calls.push({url,cache:opts.cache});return url.endsWith('/pdf')?{ok:true,headers:{get:k=>k==='content-type'?'application/pdf':sha},blob:async()=>new Blob(['tampered'],{type:'application/pdf'})}:{ok:true,json:async()=>({items:rows})}};
   const options={apiBase:'https://api.test',token:'synthetic',companyId,role:'hr',fetchImpl};
   const center=await window.CertusLegalDocuments.fetchCenter(options),root=document.querySelector('#content');root.innerHTML=window.CertusLegalDocuments.renderCenter(center);
   window.CertusLegalDocuments.bindCenter({...options,root,onError:e=>errors.push(e)});
   const html=root.innerHTML,btn=root.querySelector('[data-center-document]');btn.click();
   await new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(errors.length){clearInterval(timer);resolve()}else if(++n>100){clearInterval(timer);reject(Error('No integrity error'))}},10)});
   const admin=await window.CertusLegalDocuments.fetchCenter({...options,role:'company_admin'});
   return {html,count:root.querySelectorAll('[data-center-document]').length,errors,calls,admin:admin.items.map(x=>x.status)};
  },{companyId});
  assert.match(result.html,/Termos e políticas/);assert.match(result.html,/Histórico de versões/);assert.match(result.html,/&lt;img/);assert.doesNotMatch(result.html,/<img src=x|Contrato assinado|Minuta privada/);assert.equal(result.count,1);
  assert.deepEqual(result.admin,['effective','archived','signed']);assert.match(result.errors[0],/Integridade/);
  assert.ok(result.calls.every(c=>c.cache==='no-store'));assert.match(result.calls[1].url,/legal-document-center\/publication\/11111111-1111-4111-8111-111111111111\/pdf$/);
 }finally{await browser.close()}
});

test('Master legal center collects required source fields, uploads a final PDF and records explicit approval/publication',async()=>{
 const browser=await chromium.launch({headless:true}),page=await browser.newPage();
 try{
  await page.route('https://master-legal-fixture.test/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<main id="fixture"></main>'}));
  await page.goto('https://master-legal-fixture.test/');
  const master=fs.readFileSync(path.join(__dirname,'master-runtime.js'),'utf8'),from=master.indexOf('const LEGAL_PILOT_COMPANY='),to=master.indexOf('function legalDocumentLibraryView(items)',from);
  assert.ok(from>=0&&to>from);
  await page.addScriptTag({content:`const $=s=>document.querySelector(s);const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');const API='https://api.test';let token='fixture';window.calls=[];window.errors=[];window.confirm=()=>true;window.alert=e=>window.errors.push(e);async function apiWrite(path,method,body){window.calls.push({path,method,body})}`+master.slice(from,to)+`
   const sources=[{id:17,document_key:'terms_of_service',title:'Termos sintéticos',revision_label:'0.3',required_dynamic_fields:['effective date']}];
   const items=[{id:'11111111-1111-4111-8111-111111111111',title:'Documento revisado',revision:'2',latest_action:'approved',sha256:'a'.repeat(64),page_count:1,events:[]}];
   $('#fixture').innerHTML=legalCenterMasterView(sources,items,'');bindLegalCenterMaster(sources,async()=>{});
  `});
  const form=page.locator('#legal-center-create');
  await form.locator('[name=source_id]').selectOption('17');await form.locator('[name=field_0]').fill('2026-12-10');await form.locator('[name=revision]').fill('1');
  await form.locator('[name=pdf]').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF synthetic upload fixture')});
  await form.locator('[name=confirm_final]').check();await form.locator('[name=confirm_no_internal]').check();await form.getByRole('button',{name:'Cadastrar versão para revisão'}).click();
  await page.waitForFunction(()=>window.calls.length===1);
  const event=page.locator('.legal-center-event');await event.locator('[name=action]').selectOption('published');await event.locator('[name=effective_from]').fill('2026-12-11T09:30');await event.locator('[name=note]').fill('Synthetic publication only');await event.locator('[name=confirm]').check();await event.getByRole('button',{name:'Registrar decisão'}).click();
  await page.waitForFunction(()=>window.calls.length===2);
  const result=await page.evaluate(()=>({calls:window.calls,errors:window.errors}));assert.deepEqual(result.errors,[]);
  assert.equal(result.calls[0].body.source_id,17);assert.equal(result.calls[0].body.field_values['effective date'],'2026-12-10');assert.equal(result.calls[0].body.confirm_final_pdf,true);assert.equal(result.calls[0].body.confirm_no_internal_pages,true);assert.equal(Buffer.from(result.calls[0].body.pdf_base64,'base64').toString(),'%PDF synthetic upload fixture');
  assert.match(result.calls[1].path,/legal-document-center\/11111111-1111-4111-8111-111111111111\/events$/);assert.equal(result.calls[1].body.action,'published');assert.equal(result.calls[1].body.effective_from,'2026-12-11T09:30:00-03:00');assert.equal(result.calls[1].body.sha256,'a'.repeat(64));
 }finally{await browser.close()}
});

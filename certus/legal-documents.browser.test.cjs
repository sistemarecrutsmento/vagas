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
  assert.equal(visible({role:'company_admin',company:{id:tenant},scope:'master_company',is_superadmin:true}),true);
  for(const flag of ['support_session','company_portal_master']){
    assert.equal(visible({role:'company_admin',company:{id:tenant},[flag]:true}),true);
    assert.equal(visible({role:'company_admin',company:{id:'11111111-1111-4111-8111-111111111111'},[flag]:true}),false);
    assert.equal(visible({role:'employee',company:{id:tenant},[flag]:true}),false);
  }
  assert.equal(visible({role:'company_admin',company:{id:tenant},scope:'master',is_superadmin:true}),false);
  assert.match(indexHtml,/legal-documents-v2\.js/);
  assert.match(portalShell,/\.\.\.\(showMultigymLegalDocumentsMenu\(user\)\?\['documents'\]:\[\]\)/);
  assert.match(indexHtml,/multigym-legal-documents=20261210-v2/);
  assert.match(serviceWorker,/multigym-legal-documents=20261210-v2/);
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

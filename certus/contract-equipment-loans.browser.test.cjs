'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const masterPath=process.env.CERTUS_MASTER_HTML||path.join(__dirname,'master.html');
const html=fs.readFileSync(masterPath,'utf8');
const masterRuntime=fs.readFileSync(path.join(path.dirname(masterPath),'master-runtime.js'));
const companyId='11111111-1111-4111-8111-111111111111',contractId='22222222-2222-4222-8222-222222222222',loanId='33333333-3333-4333-8333-333333333333';
test('Master portal creates, lists and returns fictional equipment loans without making a contract effective or sending anything',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}
if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}res.writeHead(404);res.end('Not found')});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[];let items=[];
 const company={id:companyId,name:'Empresa Fixture',slug:'fixture',status:'active',users:1,employees:0,branches:1,clock_events:0,pending_adjustments:0};
 const contract={id:contractId,title:'Contrato fictício de CI',status:'draft',validity_status:'pending',current_document_version:null,legal_review_status:null,signature_status:null};
 const loan={id:loanId,company_id:companyId,contract_id:contractId,item_description:'Relógio de ponto fictício',asset_identifier:'FAKE-CI-1',serial_number:'SERIAL-CI-1',condition_on_delivery:'good',delivered_at:'2026-11-29',expected_return_at:'2026-12-29',notes:null,events:[{action:'loan_recorded',details:{condition_on_delivery:'good'},created_at:'2026-11-29T12:00:00Z'}]};
 await page.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();if(!url.startsWith('https://certus-api.onrender.com/'))return route.abort();const req=route.request(),u=new URL(url),body=req.postDataJSON?.()||{},headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push({method:req.method(),path:u.pathname,body});const json=(status,payload)=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(payload)});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return json(200,{access_token:'fictional-master-token',user:{id:'master-ci',name:'Master Fixture',email:'master@example.test',role:'master'}});
  if(u.pathname==='/api/master/overview')return json(200,{items:[company],total:1,active:1,trial:0,suspended:0});
  if(u.pathname==='/api/master/companies/'+companyId+'/contracts')return json(200,{items:[contract],note:'Fictional fixture only.'});
  if(u.pathname==='/api/master/companies/'+companyId+'/contract-party-profile')return json(200,{item:null,suggested:null});
  if(u.pathname==='/api/master/companies/'+companyId+'/subscriptions')return json(200,{items:[]});
  if(u.pathname==='/api/master/legal-document-reviews')return json(200,{items:[]});
  if(u.pathname==='/api/master/contract-signing/status')return json(200,{item:{ready:false,blocked_reasons:['synthetic test fixture; sending disabled']}});
  if(u.pathname==='/api/master/contracts/contractor-profile')return json(200,{item:null});
  if(u.pathname==='/api/master/companies/'+companyId+'/contracts/'+contractId+'/equipment-loans'&&req.method()==='GET')return json(200,{items,note:'Fixture only.'});
  if(u.pathname==='/api/master/companies/'+companyId+'/contracts/'+contractId+'/equipment-loans'&&req.method()==='POST'){assert.equal(body.audit_note,'CI synthetic loan record');assert.equal(body.item_description,'Relógio de ponto fictício');assert.equal(body.delivered_at,'2026-11-29');items=[loan];return json(201,{item:loan,note:'Entrega fictícia registrada como fato informado; nenhum contrato foi tornado eficaz.'})}
  if(u.pathname==='/api/master/companies/'+companyId+'/contracts/'+contractId+'/equipment-loans/'+loanId+'/return'&&req.method()==='POST'){assert.equal(body.audit_note,'CI synthetic return record');assert.equal(body.returned_at,'2026-12-02');const returned={action:'returned',details:{returned_at:body.returned_at,return_condition:body.return_condition},created_at:'2026-12-02T12:00:00Z'};loan.events=[returned,...loan.events];items=[loan];return json(201,{item:returned,note:'Devolução fictícia registrada; nenhum documento contratual alterado.'})}
  return json(404,{error:`Unexpected fixture route ${req.method()} ${u.pathname}`});
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fake-only-password');await page.getByRole('button',{name:'Entrar'}).click();await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor();await page.getByRole('button',{name:'Contratos e Testes',exact:true}).click();await page.locator('#company-select').waitFor();await page.locator('#company-select').selectOption(companyId);await page.getByRole('heading',{name:'Equipamentos emprestados (comodato informado)'}).waitFor();await page.locator('#equipment-loan-contract').selectOption(contractId);await page.getByRole('button',{name:'Registrar entrega informada'}).waitFor();
  assert.match(await page.locator('#contract-equipment-loans').innerText(),/por si só não cria comodato, aprovação jurídica, vigência, aceite ou assinatura/);
  await page.locator('#equipment-loan-create-form [name="item_description"]').fill(loan.item_description);await page.locator('#equipment-loan-create-form [name="asset_identifier"]').fill(loan.asset_identifier);await page.locator('#equipment-loan-create-form [name="serial_number"]').fill(loan.serial_number);await page.locator('#equipment-loan-create-form [name="condition_on_delivery"]').selectOption('good');await page.locator('#equipment-loan-create-form [name="delivered_at"]').fill(loan.delivered_at);await page.locator('#equipment-loan-create-form [name="expected_return_at"]').fill(loan.expected_return_at);await page.locator('#equipment-loan-create-form [name="audit_note"]').fill('CI synthetic loan record');
  page.on('dialog',async d=>d.accept());await page.getByRole('button',{name:'Registrar entrega informada'}).click();await page.getByText('Relógio de ponto fictício',{exact:true}).waitFor();assert.ok(calls.some(c=>c.method==='POST'&&c.path.endsWith('/equipment-loans')));
  await page.locator('[data-equipment-loan-return="'+loanId+'"]').click();await page.locator('#equipment-loan-return-form [name="returned_at"]').fill('2026-12-02');await page.locator('#equipment-loan-return-form [name="return_condition"]').selectOption('fair');await page.locator('#equipment-loan-return-form [name="audit_note"]').fill('CI synthetic return record');await page.getByRole('button',{name:'Registrar devolução',exact:true}).click();await page.getByText('Devolução registrada',{exact:false}).first().waitFor();assert.ok(calls.some(c=>c.method==='POST'&&c.path.endsWith('/'+loanId+'/return')));assert.equal(calls.filter(c=>['POST','PUT','PATCH','DELETE'].includes(c.method)&&/signing|invitations|otp/i.test(c.path)).length,0);assert.deepEqual(calls.filter(c=>c.method==='POST'&&c.path!=='/api/master/auth/login'&&!c.path.endsWith('/equipment-loans')&&!c.path.endsWith('/'+loanId+'/return')).map(c=>c.path),[]);
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

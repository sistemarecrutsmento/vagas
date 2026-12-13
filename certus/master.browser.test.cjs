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
const companyId='11111111-1111-4111-8111-111111111111';
const invoiceId='44444444-4444-4444-8444-444444444444';

test('Master prepares a Mercado Pago invoice only after confirmation without generating an external link',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}

  const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;
  if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}
  if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}
  res.writeHead(404);res.end('Not found');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true});const page=await browser.newPage();
 const calls=[];const invoice={id:invoiceId,company_id:companyId,invoice_number:'INV-CI',status:'draft',amount:'15.00',currency:'BRL',due_at:'2026-12-01',created_at:'2026-11-18'};
 const company={id:companyId,name:'Empresa Fixture',slug:'empresa-fixture',status:'active',users:1,employees:1,branches:1,clock_events:0,pending_adjustments:0};
 await page.route('**/*',async route=>{
  const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();
  if(!url.startsWith('https://certus-api.onrender.com/'))return route.abort();
  const req=route.request(),u=new URL(url),body=req.postDataJSON?.()||{};const common={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:common});
  calls.push({method:req.method(),path:u.pathname,body});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return route.fulfill({status:200,contentType:'application/json',headers:common,body:JSON.stringify({access_token:'fixture-token',user:{id:'master-fixture',name:'Master Fixture',email:'master@example.test',role:'master',is_superadmin:true}})});
  if(u.pathname==='/api/master/overview')return route.fulfill({status:200,contentType:'application/json',headers:common,body:JSON.stringify({items:[company],total:1,active:1,trial:0,suspended:0})});
  if(u.pathname===`/api/master/companies/${companyId}/invoices`){return route.fulfill({status:200,contentType:'application/json',headers:common,body:JSON.stringify({items:[invoice]})})}
  if(u.pathname===`/api/master/companies/${companyId}/invoices/${invoiceId}/mercadopago-prepare`&&req.method()==='POST'){
   assert.ok(body.audit_note.length>=8);invoice.status='open';invoice.provider='mercadopago';
   return route.fulfill({status:201,contentType:'application/json',headers:common,body:JSON.stringify({item:invoice,provider:'mercadopago',note:'Fatura disponível para pagamento pelo titular na Gestão.'})});
  }
  return route.fulfill({status:404,contentType:'application/json',headers:common,body:JSON.stringify({error:`Unexpected fixture route ${req.method()} ${u.pathname}`})});
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fake-only-password');await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor();await page.getByRole('button',{name:'Financeiro e Cobranças',exact:true}).click();
  await page.locator('#company-select').waitFor();await page.locator('#company-select').selectOption(companyId);await page.getByRole('button',{name:'Preparar Mercado Pago'}).waitFor();assert.equal(calls.filter(c=>c.path.endsWith('/mercadopago-prepare')).length,0);
  let confirmed=false;page.on('dialog',async d=>{if(d.type()==='prompt')await d.accept('CI-only payment audit reason');else if(d.type()==='confirm'&&!confirmed)await d.dismiss();else await d.accept()});
  await page.getByRole('button',{name:'Preparar Mercado Pago'}).click();assert.equal(calls.filter(c=>c.method==='POST'&&c.path.endsWith('/mercadopago-prepare')).length,0);confirmed=true;
  await page.getByRole('button',{name:'Preparar Mercado Pago'}).click();
  await page.getByText('Disponível na Gestão',{exact:true}).waitFor();
  assert.equal(calls.filter(c=>c.method==='POST'&&c.path===`/api/master/companies/${companyId}/invoices/${invoiceId}/mercadopago-prepare`).length,1);assert.equal(invoice.status,'open');assert.equal(invoice.provider,'mercadopago');assert.equal(invoice.payment_reference,undefined);assert.ok(!calls.some(c=>c.path.endsWith('/infinitepay-link')));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});


test('Portal Master requires and verifies a second factor before opening an admin session',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}

  if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}
  const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;
  if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}
  res.writeHead(404);res.end('Not found');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[],pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));page.on('console',m=>{if(m.type()==='error')pageErrors.push('console: '+m.text())});
 await page.route('https://certus-api.onrender.com/**',async route=>{
  const req=route.request(),u=new URL(req.url()),body=req.postDataJSON?.()||{},headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  calls.push({path:u.pathname,method:req.method(),body});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({two_factor_required:true,challenge_token:'fixture-master-totp-challenge',expires_in:300})});
  if(u.pathname==='/api/auth/totp/verify'&&req.method()==='POST'){
   assert.equal(body.challenge_token,'fixture-master-totp-challenge');assert.equal(body.code,'123456');
   return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({access_token:'fixture-master-session',expires_in:7200,user:{id:'fixture-master',name:'Master 2FA Fixture',email:'master@example.test',role:'master'}})});
  }
  return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({items:[],companies:[],total:0})});
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fake-only-password');await page.getByRole('button',{name:'Entrar'}).click();
  const otp=page.getByLabel('Código do autenticador');await otp.waitFor({state:'visible'});assert.equal(calls.filter(c=>c.path==='/api/master/auth/login').length,1);assert.equal(calls.filter(c=>c.path==='/api/auth/totp/verify').length,0);assert.equal(await page.getByRole('button',{name:'Confirmar código'}).isDisabled(),true);
  await otp.fill('12345');assert.equal(await page.getByRole('button',{name:'Confirmar código'}).isDisabled(),true);
  await otp.fill('123456');assert.equal(await page.getByRole('button',{name:'Confirmar código'}).isEnabled(),true);await page.getByRole('button',{name:'Confirmar código'}).click();try{await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor({timeout:10000})}catch(e){throw new Error(`Master MFA portal did not reach dashboard. body=${(await page.locator('body').innerText()).slice(0,1800)} calls=${JSON.stringify(calls.map(x=>({path:x.path,method:x.method})))} errors=${JSON.stringify(pageErrors)}; ${e.message}`)}
  assert.equal(calls.filter(c=>c.path==='/api/auth/totp/verify').length,1);
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});


test('Master first access enrolls TOTP, confirms it, then enforces temporary-password change',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}

  if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}
  const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;
  if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}
  res.writeHead(404);res.end('Not found');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[],setupToken='synthetic-setup-token';
 await page.route('https://certus-api.onrender.com/**',async route=>{
  const req=route.request(),u=new URL(req.url()),body=req.postDataJSON?.()||{},headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push({path:u.pathname,method:req.method(),body,authorization:req.headers().authorization||''});
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(value)});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return json({totp_setup_required:true,password_change_required:true,setup_token:setupToken,expires_in:300});
  if(u.pathname==='/api/master/auth/totp/setup'&&req.method()==='POST'){
   assert.equal(body.setup_token,setupToken);
   return json({setup_required:true,secret:'JBSWY3DPEHPK3PXP',otpauth_url:'otpauth://totp/Certus%20Master:master@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Certus%20Master&algorithm=SHA1&digits=6&period=30'});
  }
  if(u.pathname==='/api/master/auth/totp/confirm'&&req.method()==='POST'){
   assert.equal(body.setup_token,setupToken);assert.equal(body.code,'123456');
   return json({access_token:'temporary-change-token',expires_in:900,password_change_required:true,user:{id:'master-fixture',email:'master@example.test',name:'Master Fixture',role:'master',must_change_password:true}});
  }
  if(u.pathname==='/api/master/auth/change-password'&&req.method()==='POST'){
   assert.equal(req.headers().authorization,'Bearer temporary-change-token');assert.equal(body.new_password,'Fixture-Password-2026!');
   return json({ok:true,reauthentication_required:true,message:'Senha atualizada. Entre novamente com a senha nova e confirme o MFA.'});
  }
  return json({error:`Unexpected fixture route ${req.method()} ${u.pathname}`},404);
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  assert.equal(await page.getByLabel('Código do autenticador').isVisible(),false,'MFA input stays hidden until the login response requires it');
  await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fake-only-temporary-password');await page.getByRole('button',{name:'Entrar'}).click();
  const secret=page.locator('#master-totp-secret');await page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Configurar autenticador'}).isVisible(),true);
  assert.equal(await page.getByLabel('Código do autenticador').isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'Confirmar configuração'}).isVisible(),true);assert.equal(await page.getByRole('button',{name:'Confirmar configuração'}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.length),0,'setup token and secret must not persist in web storage');
  await page.getByLabel('Código do autenticador').fill('12345');assert.equal(await page.getByRole('button',{name:'Confirmar configuração'}).isDisabled(),true);await page.getByLabel('Código do autenticador').fill('123456');assert.equal(await page.getByRole('button',{name:'Confirmar configuração'}).isEnabled(),true);await page.getByRole('button',{name:'Confirmar configuração'}).click();
  await page.getByRole('heading',{name:'Trocar senha temporária'}).waitFor();assert.equal(await secret.textContent(),'','secret is cleared from the DOM after TOTP confirmation');
  assert.equal(await page.getByRole('heading',{name:'Visão geral da plataforma'}).count(),0,'no admin session before required password change');
  await page.getByLabel('Nova senha',{exact:true}).fill('Fixture-Password-2026!');await page.getByLabel('Confirmar nova senha').fill('Fixture-Password-2026!');await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await page.getByText('Senha atualizada. Entre novamente com a senha nova e confirme o MFA.').waitFor();
  assert.deepEqual(calls.map(x=>x.path),['/api/master/auth/login','/api/master/auth/totp/setup','/api/master/auth/totp/confirm','/api/master/auth/change-password']);
  assert.equal(calls[0].body.password,'fake-only-temporary-password');assert.equal(calls[1].body.setup_token,setupToken);assert.equal(calls[2].body.code,'123456');assert.equal(calls[3].authorization,'Bearer temporary-change-token');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

test('Master setup-token expiry clears the pending enrollment and requires a fresh login',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}
if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}res.writeHead(404);res.end('Not found')});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[];
 await page.route('https://certus-api.onrender.com/**',async route=>{const req=route.request(),u=new URL(req.url()),headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push(u.pathname);const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(value)});if(u.pathname==='/api/master/auth/login')return json({totp_setup_required:true,password_change_required:false,setup_token:'expired-setup-token',expires_in:300});if(u.pathname==='/api/master/auth/totp/setup')return json({error:'A configuração do autenticador expirou. Entre novamente.'},401);return json({error:'Unexpected route'},404)});
 try{await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fixture-only-password');await page.getByRole('button',{name:'Entrar'}).click();await page.getByText('A configuração do autenticador expirou. Entre novamente.').waitFor();assert.equal(await page.getByLabel('E-mail Master').isEnabled(),true);assert.equal(await page.getByLabel('Senha',{exact:true}).isEnabled(),true);assert.equal(await page.locator('#master-totp-setup').isVisible(),false);assert.equal(await page.locator('#master-totp-secret').textContent(),'');assert.deepEqual(calls,['/api/master/auth/login','/api/master/auth/totp/setup'])}
 finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

test('Master records a synthetic data-subject request through response and closure without sending externally',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}
if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}res.writeHead(404);res.end('Not found')});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[];const requestId='77777777-7777-4777-8777-777777777777';let item=null,events=[];
 const company={id:companyId,name:'Synthetic Company',slug:'synthetic-company',status:'active'};
 await page.route('https://certus-api.onrender.com/**',async route=>{
  const req=route.request(),u=new URL(req.url()),body=req.postDataJSON?.()||{},headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS','Cache-Control':'no-store'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push({method:req.method(),path:u.pathname,body});
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(value)});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return json({access_token:'synthetic-master-token',user:{id:'master-fixture',name:'Synthetic Master',email:'master@example.test',role:'master'}});
  if(u.pathname==='/api/master/overview')return json({items:[company],total:1,active:1,trial:0,suspended:0});
  if(u.pathname==='/api/master/data-subject-requests'&&req.method()==='GET')return json({items:item?[item]:[]});
  if(u.pathname==='/api/master/data-subject-requests'&&req.method()==='POST'){
   assert.deepEqual(Object.keys(body).sort(),['company_id','intake_channel','request_type','subject_reference']);assert.equal(body.company_id,companyId);assert.equal(body.subject_reference,'CASE-SYNTH-UI-001');
   item={id:requestId,company_id:body.company_id,request_type:body.request_type,subject_reference:body.subject_reference,intake_channel:body.intake_channel,status:'received',created_at:'2026-11-29T10:00:00Z'};events=[{event_type:'intake_recorded',to_status:'received',created_at:'2026-11-29T10:00:00Z'}];return json({item},201);
  }
  if(u.pathname===`/api/master/data-subject-requests/${requestId}`&&req.method()==='GET')return json({request:item,events});
  if(u.pathname===`/api/master/data-subject-requests/${requestId}/status`&&req.method()==='PATCH'){
   assert.equal(body.status,'under_review');item.status=body.status;events.push({event_type:'status_changed',from_status:'received',to_status:body.status,note:body.note,created_at:'2026-11-29T10:01:00Z'});return json({item});
  }
  if(u.pathname===`/api/master/data-subject-requests/${requestId}/responses`&&req.method()==='POST'){
   item.status='response_recorded';events.push({event_type:'response_recorded',from_status:'under_review',to_status:item.status,response_channel:body.response_channel,note:body.summary,created_at:'2026-11-29T10:02:00Z'});return json({item,message:'Response log saved. No email, message, or external response was sent.'});
  }
  if(u.pathname===`/api/master/data-subject-requests/${requestId}/close`&&req.method()==='POST'){
   item.status='closed';events.push({event_type:'closure_recorded',from_status:'response_recorded',to_status:'closed',note:body.closure_summary,created_at:'2026-11-29T10:03:00Z'});return json({item});
  }
  return json({items:[],note:'Synthetic empty fixture'});
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('synthetic-only-password');await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor();await page.getByRole('button',{name:'Pedidos de titulares (LGPD)',exact:true}).click();
  await page.getByRole('heading',{name:'Registrar entrada'}).waitFor();await page.getByLabel('Categoria do pedido').selectOption('access');await page.getByLabel('Canal de entrada').selectOption('web_form');await page.getByLabel('Referência interna opaca').fill('CASE-SYNTH-UI-001');await page.getByRole('button',{name:'Registrar pedido'}).click();
  await page.getByText('CASE-SYNTH-UI-001',{exact:true}).first().waitFor();await page.getByRole('button',{name:'Histórico'}).click();
  await page.locator('.master-data-subject-status [name="status"]').selectOption('under_review');await page.locator('.master-data-subject-status [name="note"]').fill('Synthetic status audit note');await page.locator('.master-data-subject-status button[type="submit"]').click();
  await page.locator('#master-data-subject-response [name="response_channel"]').selectOption('email');await page.locator('#master-data-subject-response [name="summary"]').fill('Synthetic response record, nothing sent');await page.locator('#master-data-subject-response button[type="submit"]').click();
  await page.locator('#master-data-subject-close [name="closure_summary"]').fill('Synthetic closure summary only');await page.locator('#master-data-subject-close button[type="submit"]').click();
  assert.deepEqual(events.map(e=>e.event_type),['intake_recorded','status_changed','response_recorded','closure_recorded']);assert.equal(item.status,'closed');assert.equal(calls.filter(c=>c.path.includes('/data-subject-requests')).length>=9,true);assert.ok(!calls.some(c=>/email|whatsapp|send/i.test(c.path)));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

test('Master exposes audited manual payment from the subscription screen for an existing billing period',async()=>{
 let origin;const server=http.createServer((req,res)=>{
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-runtime.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(masterRuntime)}
  if(new URL(req.url,'http://localhost').pathname==='/certus/master-legal-library.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end('window.CertusFinalLegalMaster={bind(){}};')}
  const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;
  if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}
  if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}
  res.writeHead(404);res.end('Not found');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[];
 const company={id:companyId,name:'Empresa Fixture',slug:'empresa-fixture',status:'active',users:1,employees:1,branches:1,clock_events:0,pending_adjustments:0};
 const invoice={id:invoiceId,company_id:companyId,subscription_id:'55555555-5555-4555-8555-555555555555',invoice_number:'CERTUS-RENEWAL-CI',status:'overdue',amount:'99.00',currency:'BRL',due_at:'2026-12-10',period_start:'2026-12-01',period_end:'2026-12-31',provider:'mercadopago',metadata:{subscription_renewal:true,billing_period:'monthly'}};
 await page.route('**/*',async route=>{
  const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();
  if(!url.startsWith('https://certus-api.onrender.com/'))return route.abort();
  const req=route.request(),u=new URL(url),body=req.postDataJSON?.()||{},common={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:common});
  calls.push({method:req.method(),path:u.pathname,body});
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers:common,body:JSON.stringify(value)});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return json({access_token:'fixture-token',user:{id:'master-fixture',name:'Master Fixture',email:'master@example.test',role:'master',is_superadmin:true}});
  if(u.pathname==='/api/master/overview')return json({items:[company],total:1,active:1,trial:0,suspended:0});
  if(u.pathname==='/api/master/plans')return json({items:[{id:'66666666-6666-4666-8666-666666666666',code:'standard',name:'Standard',billing_period:'monthly',price:99,currency:'BRL',status:'active'}]});
  if(u.pathname===`/api/master/companies/${companyId}/subscriptions`)return json({items:[{id:invoice.subscription_id,plan_name:'Standard',billing_period:'monthly',status:'past_due',price_locked:99,currency:'BRL',current_period_end:'2026-11-30T03:00:00.000Z'}]});
  if(u.pathname===`/api/master/companies/${companyId}/invoices`)return json({items:[invoice]});
  if(u.pathname===`/api/master/companies/${companyId}/invoices/${invoiceId}/manual-payment`&&req.method()==='POST'){
   assert.equal(body.amount_cents,9900);assert.equal(body.code,'123456');assert.equal(body.audit_note,'Comprovante conferido com o titular');
   invoice.status='paid';return json({paid:true,access_reactivated:true});
  }
  return json({error:`Unexpected fixture route ${req.method()} ${u.pathname}`},404);
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  await page.getByLabel('E-mail Master').fill('master@example.test');await page.getByLabel('Senha',{exact:true}).fill('fake-only-password');await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor();await page.getByRole('button',{name:'Planos e assinaturas',exact:true}).click();
  await page.locator('#company-select').waitFor();await page.locator('#company-select').selectOption(companyId);
  await page.getByRole('heading',{name:'Pagamentos manuais da assinatura'}).waitFor();
  const settlementDetails=page.locator(`form[data-manual-settlement="${invoiceId}"]`).locator('xpath=ancestor::details[1]');await settlementDetails.locator('summary').click();
  const form=page.locator(`form[data-manual-settlement="${invoiceId}"]`);await form.waitFor({state:'visible'});
  assert.equal(await form.getAttribute('data-cents'),'9900');
  assert.equal(await form.getByLabel('Código do autenticador Master').isVisible(),true);
  await form.getByLabel('Referência ou observação do recebimento').fill('Comprovante conferido com o titular');
  await form.getByLabel('Código do autenticador Master').fill('123456');
  page.on('dialog',async dialog=>dialog.accept());
  await form.getByRole('button',{name:'Confirmar pagamento e acesso'}).click();
  await page.getByRole('heading',{name:'Pagamentos manuais da assinatura'}).waitFor();
  const write=calls.find(c=>c.method==='POST'&&c.path.endsWith(`/invoices/${invoiceId}/manual-payment`));
  assert.ok(write,'manual settlement endpoint was called');assert.equal(write.body.amount_cents,9900);assert.equal(write.body.code,'123456');assert.equal(write.body.audit_note,'Comprovante conferido com o titular');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

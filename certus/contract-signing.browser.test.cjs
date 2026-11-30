'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const crypto=require('node:crypto');
const {chromium}=require('playwright');

const html=fs.readFileSync(process.env.CERTUS_MASTER_HTML||path.join(__dirname,'master.html'),'utf8');
const companyId='11111111-1111-4111-8111-111111111111';
const contractId='22222222-2222-4222-8222-222222222222';
const versionId='33333333-3333-4333-8333-333333333333';
const sessionId='55555555-5555-4555-8555-555555555555';
const otpSessionId='66666666-6666-4666-8666-666666666666';

test('Master signing console previews a synthetic invite and keeps real delivery blocked without matching legal and party checks',async()=>{
 let origin;
 const server=http.createServer((req,res)=>{
  if(req.url==='/certus/master.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html.replace('<head>','<head><base href="'+origin+'/certus/">'))}
  const logo=req.url==='/certus/certus-logo-color.png'?'certus-logo-color.png':req.url==='/certus/certus-logo-white.png'?'certus-logo-white.png':null;
  if(logo){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,logo)))}
  res.writeHead(404);res.end('Not found');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true}),page=await browser.newPage(),calls=[];
 const company={id:companyId,name:'Fixture legal entity',slug:'fixture-legal-entity',status:'active',users:1,employees:0,branches:1,clock_events:0,pending_adjustments:0};
 const contract={id:contractId,company_id:companyId,title:'Synthetic service agreement',status:'draft',current_document_version:1,current_document_sha256:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',legal_review_status:'pending',signature_status:'not_requested',validity_status:'pending'};
 const session={id:sessionId,party_role:'contractor',signer_name:'Synthetic Signer',signer_email:'signer@example.test',status:'invitation_draft',invitation_expires_at:'2026-12-01T12:00:00Z'};
 const otpSession={id:otpSessionId,party_role:'customer',signer_name:'Synthetic Reader',signer_email:'reader@example.test',status:'document_opened',invitation_expires_at:'2026-12-01T12:00:00Z',deliveries:[{id:'synthetic-delivery',kind:'otp',generation:1,state:'sent',attempt_count:1,last_outcome:'accepted',created_at:'2026-11-29T20:00:00Z',otp_code:'SHOULD_NEVER_RENDER'}]};
 const pdf=Buffer.from('%PDF-1.4\nSynthetic signed artifact only\n%%EOF\n','ascii'),pdfHash=crypto.createHash('sha256').update(pdf).digest('hex');
 await page.route('**/*',async route=>{
  const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();
  if(!url.startsWith('https://certus-api.onrender.com/'))return route.abort();
  const req=route.request(),u=new URL(url),body=req.postDataJSON?.()||{},common={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:common});
  calls.push({method:req.method(),path:u.pathname,body,authorization:req.headers()['authorization']||''});
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:common,body:JSON.stringify(data)});
  if(u.pathname==='/api/master/auth/login'&&req.method()==='POST')return json({access_token:'synthetic-master-token',user:{id:'synthetic-master',name:'Synthetic Master',email:'master@example.test',role:'master'}});
  if(u.pathname==='/api/master/overview')return json({items:[company],total:1,active:1,trial:0,suspended:0});
  if(u.pathname==='/api/master/legal-document-reviews')return json({items:[]});
  if(u.pathname==='/api/master/contracts/contractor-profile')return json({item:{version:0}});
  if(u.pathname==='/api/master/contract-signing/status')return json({item:{signing_enabled:true,email_delivery_ready:true,note:'synthetic fixture; no external delivery'}});
  if(u.pathname===`/api/master/companies/${companyId}/contracts`&&req.method()==='GET')return json({items:[contract]});
  if(u.pathname===`/api/master/companies/${companyId}/contract-party-profile`)return json({item:{}});
  if(u.pathname===`/api/master/companies/${companyId}/subscriptions`)return json({items:[]});
  if(u.pathname===`/api/master/companies/${companyId}/contracts/${contractId}/versions`&&req.method()==='GET')return json({items:[{id:versionId,version:1,legal_review_status:'pending',document_sha256:contract.current_document_sha256}]});
  if(u.pathname===`/api/master/companies/${companyId}/contracts/${contractId}/versions/${versionId}/signing-sessions`&&req.method()==='GET')return json({items:[session,otpSession],legal_approval:null,party_checks:[]});
  if(u.pathname===`/api/master/companies/${companyId}/contracts/${contractId}/versions/${versionId}/signed.pdf`&&req.method()==='GET')return route.fulfill({status:200,headers:{...common,'content-type':'application/pdf','X-Document-SHA256':pdfHash,'content-disposition':'attachment; filename=certus-contrato-assinado.pdf'},body:pdf});
  if(u.pathname===`/api/master/companies/${companyId}/contracts/${contractId}/signing-sessions/${sessionId}/preview`&&req.method()==='GET')return json({item:{to:session.signer_email,subject:'Synthetic signature invitation',text:'Synthetic-only invitation text. No email sent.',preview_sha256:'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'}});
  if(u.pathname.endsWith(`/signing-sessions/${sessionId}/send`))return json({error:'Unexpected real-delivery endpoint in fail-closed fixture'},500);
  if(u.pathname==='/api/master/dashboard')return json({items:[]});
  return json({items:[],item:null,note:'Synthetic fixture; no side effects.'},404);
 });
 try{
  await page.goto(`${origin}/certus/master.html`,{waitUntil:'domcontentloaded'});
  await page.getByLabel('E-mail Master').fill('master@example.test');
  await page.getByLabel('Senha',{exact:true}).fill('synthetic-only-password');
  await page.getByRole('button',{name:'Entrar'}).click();
  await page.getByRole('heading',{name:'Visão geral da plataforma'}).waitFor();
  await page.getByRole('button',{name:'Contratos e Testes',exact:true}).click();
  await page.locator('#contract-signing-console').waitFor();
  await page.waitForFunction(()=>document.querySelector('#contract-signing-status')?.textContent.includes('entrega de e-mail configurada'));
  await page.locator('#sign-contract').selectOption(contractId);
  await page.locator('#sign-version').waitFor({state:'visible'});
  await page.locator(`#sign-version option[value="${versionId}"]`).waitFor({state:'attached'});
  await page.locator('#sign-version').selectOption(versionId);
  const artifactButton=page.locator('#sign-artifact-download');
  assert.equal(await artifactButton.isDisabled(),false,'selected version enables an explicit API-verified artifact check');
  const [artifactDownload]=await Promise.all([page.waitForEvent('download'),artifactButton.click()]);
  assert.equal(artifactDownload.suggestedFilename(),'certus-contrato-assinado.pdf');
  assert.equal(await page.locator('#sign-artifact-hash').textContent(),`SHA-256 do PDF final (calculado localmente): ${pdfHash}`);
  assert.match(await page.locator('#sign-artifact-status').textContent(),/cabeçalho não foi exposto pelo CORS/);
  assert.equal(await page.locator('#sign-artifact-verification').isHidden(),true,'no public reference or verification link is invented when the API has not returned artifact metadata');
  await page.locator('#sign-sessions-list').getByText(/Entrega OTP · geração 1 · sent · tentativas 1 · accepted/).waitFor();
  assert.doesNotMatch(await page.locator('#sign-sessions-list').textContent(),/SHOULD_NEVER_RENDER/,'OTP telemetry never renders OTP values');
  await page.locator(`#sign-send-form select[name="session_id"] option[value="${sessionId}"]`).waitFor({state:'attached'});
  await page.locator('#sign-send-form select[name="session_id"]').selectOption(sessionId);
  const send=page.locator('#sign-send-button');
  assert.equal(await send.isDisabled(),true,'send stays disabled without version-matched counsel review and party check even when delivery status is true');
  await page.locator('#sign-invite-preview').click();
  const preview=page.locator('#sign-invite-preview-text');
  await preview.waitFor({state:'visible'});
  assert.match(await preview.textContent(),/signer@example\.test/);
  assert.match(await preview.textContent(),/Synthetic-only invitation text\. No email sent\./);
  assert.equal(await send.isDisabled(),true,'viewing the exact invitation does not bypass missing legal/identity checks');
  assert.equal(calls.filter(c=>c.method==='POST'&&c.path.endsWith(`/signing-sessions/${sessionId}/send`)).length,0,'fixture must never hit send');
  assert.ok(calls.filter(c=>c.path.includes('/api/master/')&&!c.path.endsWith('/auth/login')).every(c=>c.authorization==='Bearer synthetic-master-token'));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

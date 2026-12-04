'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const html=fs.readFileSync('certus/master.html','utf8');
const origin='https://certus-api.onrender.com';
const secret='JBSWY3DPEHPK3PXP';
async function fixture(t,{temporary=false,existing=false,expire=false}={}){
 const browser=await chromium.launch({headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const requests=[];let confirmed=false;
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin==='https://vagasio.com.br'&&url.pathname==='/certus/master.html')return route.fulfill({contentType:'text/html',body:html});
  if(url.origin!==origin)return route.fulfill({status:404,body:''});
  const body=req.postDataJSON?.()||null;
  const headers={'access-control-allow-origin':'https://vagasio.com.br','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type, authorization, accept'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  requests.push({path:url.pathname,body,authorization:req.headers().authorization});
  const reply=(data,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/api/master/auth/login'){
   assert.equal(body.email,'master@example.invalid');assert.equal(body.password,'Synthetic-only-password');
   return reply(existing?{two_factor_required:true,challenge_token:'challenge-test'}:{totp_setup_required:true,setup_token:'setup-test',password_change_required:temporary});
  }
  if(url.pathname==='/api/master/auth/totp/setup'){
   assert.deepEqual(body,{setup_token:'setup-test'});return reply({setup_required:true,secret,otpauth_url:'otpauth://totp/test'});
  }
  if(url.pathname==='/api/master/auth/totp/confirm'){
   assert.equal(body.setup_token,'setup-test');
   if(expire)return reply({error:'A configuração do autenticador expirou. Entre novamente.'},401);
   if(body.code!=='123456')return reply({error:'Código inválido; confira o relógio do aplicativo.'},401);
   confirmed=true;return reply({access_token:'session-test',user:{role:'master',name:'Synthetic Master'},password_change_required:temporary});
  }
  if(url.pathname==='/api/auth/totp/verify'){
   assert.deepEqual(body,{challenge_token:'challenge-test',code:'123456'});confirmed=true;return reply({access_token:'session-test',user:{role:'master',name:'Synthetic Master'}});
  }
  if(url.pathname==='/api/master/auth/change-password'){
   assert.ok(confirmed);assert.equal(req.headers().authorization,'Bearer session-test');assert.deepEqual(body,{new_password:'Synthetic-new-password'});return reply({ok:true,reauthentication_required:true});
  }
  assert.ok(confirmed,'no authenticated API access before MFA confirmation');
  return reply({items:[],summary:{},total:0});
 });
 await page.goto('https://vagasio.com.br/certus/master.html');
 assert.equal(await page.locator('[name=totp_code]').isVisible(),false);
 assert.equal(await page.locator('#change-temp-password').isVisible(),false);
 await page.locator('[name=email]').fill('master@example.invalid');
 await page.locator('[name=password]').fill('Synthetic-only-password');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 return{page,requests};
}
test('first Master login enrolls authenticator, retries invalid code and opens panel only after MFA',async t=>{
 const {page,requests}=await fixture(t);
 await page.locator('#master-totp-setup-form').waitFor();
 assert.equal(await page.locator('#master-setup-secret').inputValue(),secret);
 assert.equal(await page.locator('#master-sidebar').count(),0);
 assert.deepEqual(requests.map(x=>x.path),['/api/master/auth/login','/api/master/auth/totp/setup']);
 await page.locator('[name=totp_code]').fill('111111');
 await page.getByRole('button',{name:'Confirmar autenticador'}).click();
 await page.getByText('Código inválido; confira o relógio do aplicativo.').waitFor();
 assert.equal(await page.locator('#master-sidebar').count(),0);
 await page.locator('[name=totp_code]').fill('123456');
 await page.getByRole('button',{name:'Confirmar autenticador'}).click();
 await page.locator('#master-sidebar').waitFor();
 assert.equal(await page.locator('#master-setup-secret').count(),0);
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('setup-test')),false);
});
test('expired setup returns to login without revealing panel or secret',async t=>{
 const {page}=await fixture(t,{expire:true});
 await page.locator('[name=totp_code]').fill('123456');
 await page.getByRole('button',{name:'Confirmar autenticador'}).click();
 await page.locator('#login-form').waitFor();
 assert.equal(await page.locator('#master-setup-secret').count(),0);
 assert.equal(await page.locator('#master-sidebar').count(),0);
});
test('existing Master MFA continues to use the existing challenge route',async t=>{
 const {page,requests}=await fixture(t,{existing:true});
 await page.locator('#master-totp-label').waitFor();
 await page.locator('[name=totp_code]').fill('123456');
 await page.getByRole('button',{name:'Confirmar código'}).click();
 await page.locator('#master-sidebar').waitFor();
 assert.ok(requests.some(x=>x.path==='/api/auth/totp/verify'));
 assert.ok(!requests.some(x=>x.path==='/api/master/auth/totp/setup'));
});
test('temporary password account must complete MFA and password change before panel',async t=>{
 const {page}=await fixture(t,{temporary:true});
 await page.locator('[name=totp_code]').fill('123456');
 await page.getByRole('button',{name:'Confirmar autenticador'}).click();
 await page.locator('#master-initial-password-form').waitFor();
 assert.equal(await page.locator('#master-sidebar').count(),0);
 await page.locator('[name=next]').fill('Synthetic-new-password');
 await page.locator('[name=confirm]').fill('Synthetic-new-password');
 await page.getByRole('button',{name:'Atualizar senha'}).click();
 await page.locator('#login-form').waitFor();
 assert.equal(await page.locator('#master-sidebar').count(),0);
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const root=__dirname;
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.json':'application/json'};
async function staticServer(){
 const server=http.createServer((req,res)=>{let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{pathname='/'}if(pathname==='/'||pathname==='/index.html')pathname='/index.html';const file=path.resolve(root,'.'+pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end('Not found');return}res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(data)})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return{server,origin:`http://127.0.0.1:${server.address().port}`};
}
test('Management login handles Master-user TOTP in-page, not a dismissible prompt',async t=>{
 const {server,origin}=await staticServer();t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();t.after(async()=>{await context.close();await browser.close()});
 const apiCalls=[],dialogs=[];
 page.on('dialog',async dialog=>{dialogs.push({type:dialog.type(),message:dialog.message()});await dialog.dismiss()});
 await page.route('https://certus-api.onrender.com/**',async route=>{
  const req=route.request(),url=new URL(req.url()),body=req.postDataJSON?.()||{},headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  apiCalls.push({path:url.pathname,method:req.method(),body});
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(data)});
  if(url.pathname==='/api/auth/login')return json({two_factor_required:true,challenge_token:'fixture-management-totp-challenge',expires_in:300});
  if(url.pathname==='/api/auth/totp/verify'){
   assert.equal(body.challenge_token,'fixture-management-totp-challenge');assert.equal(body.code,'123456');
   return json({access_token:'fixture-management-session',token_type:'Bearer',expires_in:7200,persistent:false,user:{id:'fixture-manager',name:'MaxClean QA',email:'manager@example.test',role:'company_admin',must_change_password:false,company:{id:'fixture-company',slug:'maxclean-solucoes',name:'MaxClean-soluções'}}});
  }
  if(url.pathname==='/api/me')return json({id:'fixture-manager',name:'MaxClean QA',role:'company_admin',company:{id:'fixture-company',slug:'maxclean-solucoes',name:'MaxClean-soluções'}});
  return json({items:[],companies:[],branches:[],departments:[],schedules:[],total:0});
 });
 await page.goto(`${origin}/index.html`,{waitUntil:'domcontentloaded'});
 await page.locator('#login-form').waitFor();
 await page.locator('[name="slug"]').fill('MaxClean-soluções');
 await page.locator('#login-form [name="email"]').fill('manager@example.test');
 await page.locator('[name="password"]').fill('fixture-only-password');
 await page.locator('#login-submit').click();
 const code=page.locator('#login-totp-code');await code.waitFor({state:'visible'});
 assert.equal(await code.isVisible(),true);assert.equal(await code.getAttribute('required'),'');
 assert.equal(await page.locator('#login-submit').isDisabled(),true,'confirmation is disabled until six digits are entered');
 await code.fill('12345');assert.equal(await page.locator('#login-submit').isDisabled(),true);
 await code.fill('123456');assert.equal(await page.locator('#login-submit').isEnabled(),true);
 await page.locator('#login-submit').click();
 await page.waitForFunction(()=>sessionStorage.getItem('certus_token')==='fixture-management-session',null,{timeout:10000});
 assert.deepEqual(dialogs,[],'login must not use browser prompt/confirm dialogs');
 assert.deepEqual(apiCalls.filter(c=>c.path.startsWith('/api/auth/')).map(c=>c.path),['/api/auth/login','/api/auth/totp/verify']);
 assert.equal(apiCalls[0].body.company_slug,'MaxClean-soluções');
 assert.equal(apiCalls[1].body.code,'123456');
});

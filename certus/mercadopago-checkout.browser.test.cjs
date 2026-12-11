'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
async function fixture(scenario,run){
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.setContent('<html><head></head><body></body></html>');
 await page.addStyleTag({path:path.join(__dirname,'mercadopago-checkout.css')});
 await page.addScriptTag({path:path.join(__dirname,'mercadopago-checkout.js')});
 await page.evaluate(async scenario=>{
  window.calls=[];window.paid=0;
  const inv={id:'fixture-invoice',invoice_number:'CERTUS-TEST',amount:99,billing_period:'monthly'};
  let sent=false;
  window.MercadoPago=function(){this.bricks=()=>({create:async(_,mountId,settings)=>{
   window.cardSettings=settings;
   const b=document.createElement('button');b.textContent='Enviar cartão de teste';b.onclick=()=>settings.callbacks.onSubmit({token:'fixture-token',installments:1,payment_method_id:'visa',payer:{email:'test@example.invalid',identification:{type:'CPF',number:'12345678909'}}},{paymentTypeId:'credit_card'}).catch(()=>{});document.getElementById(mountId).append(b);settings.callbacks.onReady();return {unmount:async()=>{b.remove()}}}})};
  const api=async(p,opt)=>{window.calls.push({p,method:opt?.method||'GET',body:opt?.body?JSON.parse(opt.body):null});
   if(p.endsWith('/config'))return {enabled:true,public_key:'fixture'};
   if(p.endsWith('/reconcile'))return {confirmed:true};
   if(p.endsWith('/recover')){sent=false;return {status:'not_started',retry_available:true};}
   if(opt?.method==='POST'){if(sent)throw Error('duplicate');sent=true;if(scenario==='review')return {status:'charged_back',review_required:true,qr_code:'must-not-display'};if(scenario==='retry')return {status:'failed',status_detail:'failed'};if(scenario==='card')return {status:'processed',status_detail:'accredited'};if(scenario==='boleto')return {status:'action_required',digitable_line:'fixture-line',ticket_url:'https://evil.invalid'};return {status:'action_required',qr_code:'fixture-pix'};}
   if(scenario==='retry')return {status:'failed',status_detail:'failed'};
   return {status:'processed',status_detail:'accredited'};
  };
  await window.CertusMercadoPagoCheckout.open({api,invoice:inv,onPaid:()=>window.paid++});
 },scenario);
 await run(page);
 }finally{await browser.close()}
}
test('mobile Pix renders instructions, blocks second submission and reconciles before confirmation',async()=>fixture('pix',async page=>{
 await page.getByLabel('E-mail').fill('test@example.invalid');await page.getByRole('button',{name:'Gerar Pix'}).click();
 await page.getByLabel('Código Pix',{exact:true}).waitFor();assert.equal(await page.getByLabel('Código Pix',{exact:true}).inputValue(),'fixture-pix');
 assert.equal(await page.getByRole('button',{name:'Pix',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'Consultar pagamento'}).click();await page.getByText('Pagamento confirmado e fatura atualizada.').waitFor();
 const calls=await page.evaluate(()=>window.calls);assert.equal(calls.filter(c=>c.method==='POST'&&c.p.endsWith('/order')).length,1);assert.equal(calls.find(c=>c.method==='POST'&&c.p.endsWith('/order')).body.expected_amount_cents,9900);
 assert.equal(await page.evaluate(()=>window.paid),1);
 const dimensions=await page.locator('dialog').evaluate(d=>({scroll:d.scrollWidth,width:d.clientWidth}));assert.ok(dimensions.scroll<=dimensions.width+1);
}));
test('card Brick submits token only, single installment and local reconciliation',async()=>fixture('card',async page=>{
 await page.getByRole('button',{name:'Cartão',exact:true}).click();await page.getByRole('button',{name:'Enviar cartão de teste'}).click();await page.getByText('Pagamento confirmado e fatura atualizada.').waitFor();
 const body=await page.evaluate(()=>window.calls.find(c=>c.method==='POST'&&c.p.endsWith('/order')).body);assert.equal(body.token,'fixture-token');assert.equal(body.installments,1);assert.ok(!('card_number' in body));assert.ok(!('security_code' in body));assert.equal(await page.evaluate(()=>window.cardSettings.customization.paymentMethods.maxInstallments),1);
}));
test('boleto collects payer fields, renders digit line and refuses foreign link',async()=>fixture('boleto',async page=>{
 await page.getByRole('button',{name:'Boleto',exact:true}).click();
 for(const [name,value] of Object.entries({email:'test@example.invalid',first_name:'Test',last_name:'Fixture',document:'12345678909',street_name:'Rua Teste',street_number:'1',zip_code:'49000000',neighborhood:'Centro',state:'SE',city:'Aracaju'}))await page.locator('input[name="'+name+'"]').fill(value);
 await page.getByRole('button',{name:'Gerar boleto'}).click();await page.getByLabel('Linha digitável',{exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Abrir instruções do pagamento'}).count(),0);
 const body=await page.evaluate(()=>window.calls.find(c=>c.method==='POST'&&c.p.endsWith('/order')).body);assert.equal(body.identification.type,'CPF');assert.equal(body.address.state,'SE');
}));

test('declined order allows a new manual attempt only after verified recovery',async()=>fixture('retry',async page=>{
 await page.getByLabel('E-mail').fill('test@example.invalid');await page.getByRole('button',{name:'Gerar Pix'}).click();
 await page.getByRole('button',{name:'Consultar pagamento'}).click();
 await page.waitForFunction(()=>window.calls.some(c=>c.p.endsWith('/recover')));
 await page.getByLabel('E-mail').waitFor();
 assert.equal(await page.getByRole('button',{name:'Pix',exact:true}).isEnabled(),true);
 assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='POST'&&c.p.endsWith('/order')).length),1);
}));

test('financial review hides payment instructions and prevents a second submission',async()=>fixture('review',async page=>{await page.getByLabel('E-mail').fill('test@example.invalid');await page.getByRole('button',{name:'Gerar Pix'}).click();await page.getByText('Pagamento em revisão financeira. Não gere outra cobrança.').waitFor();assert.equal(await page.getByLabel('Código Pix',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Pix',exact:true}).isDisabled(),true)}));

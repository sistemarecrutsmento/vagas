/* CERTUS authenticated checkout candidate. Card fields belong exclusively to Mercado Pago.js. */
(function(global){
'use strict';
let sdkPromise,activeDialog,opening=false;
function sdk(){if(global.MercadoPago)return Promise.resolve(global.MercadoPago);if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://sdk.mercadopago.com/js/v2';s.async=true;s.onload=()=>global.MercadoPago?resolve(global.MercadoPago):reject(Error('SDK indisponível'));s.onerror=()=>reject(Error('Não foi possível carregar o formulário seguro.'));document.head.append(s)}).catch(e=>{sdkPromise=null;throw e});return sdkPromise}
function el(tag,attrs={},text){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n}
function field(form,label,name,opts={}){const l=el('label',{},label),i=el('input',{name,required:'',...opts});l.append(i);form.append(l);return i}
function safeTicket(raw){try{const u=new URL(raw);return u.protocol==='https:'&&['www.mercadopago.com.br','mercadopago.com.br','www.mercadopago.com.ar'].includes(u.hostname)?u.href:null}catch{return null}}
function money(n){return Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
async function open({api,invoice,onClose,onPaid}){
 if(activeDialog||opening)throw Error('Já existe um checkout aberto.');
 if(invoice?.payment_review_required)throw Error('Pagamento em revisão financeira. Entre em contato com o suporte.');
 if(invoice?.provider&&invoice.provider!=='mercadopago')throw Error('Esta é uma fatura antiga de outro provedor. Pague pelo link já existente dela; novas cobranças são somente pelo Mercado Pago.');
 if(!invoice?.id||!Number.isFinite(Number(invoice.amount))||Number(invoice.amount)<1)throw Error('Fatura inválida.');
 opening=true;let config;try{config=await api('/api/subscription/mercadopago/config')}finally{opening=false}if(!config?.enabled||!config.public_key)throw Error('Pagamento pelo Mercado Pago indisponível agora. Tente novamente em instantes ou fale com o suporte.');
 const endpoint='/api/subscription/invoices/'+encodeURIComponent(invoice.id)+'/mercadopago/order';
 const dlg=el('dialog',{class:'certus-payment-dialog','aria-label':'Pagamento CERTUS'}),head=el('header'),title=el('h2',{},'Pagamento da assinatura — Mercado Pago'),close=el('button',{type:'button',class:'secondary'},'Fechar');
 head.append(title,close);dlg.append(head,el('p',{class:'muted'},'Fatura '+(invoice.invoice_number||'')+' · '+money(invoice.amount)),el('p',{class:'muted'},'Novas cobranças são processadas somente pelo Mercado Pago: Pix, cartão de crédito ou boleto.'));
 const methods=el('div',{class:'certus-payment-methods',role:'group','aria-label':'Forma de pagamento'}),area=el('section'),status=el('p',{role:'status','aria-live':'polite'}),refresh=el('button',{type:'button',class:'secondary'},'Consultar pagamento');refresh.hidden=true;dlg.append(methods,area,status,refresh);document.body.append(dlg);activeDialog=dlg;
 let busy=false,brick=null,closed=false,started=Boolean(invoice.mercadopago_attempt_status),generation=0;
 async function unmount(){if(brick){const b=brick;brick=null;await b.unmount()}}
 const setStatus=t=>{status.textContent=t};
 function disable(v){busy=v;for(const b of methods.querySelectorAll('button'))b.disabled=v||started;for(const b of area.querySelectorAll('button,input,select'))b.disabled=v;refresh.disabled=v;close.disabled=v}
 async function finish(){if(closed)return;closed=true;generation++;try{await unmount()}finally{dlg.remove();activeDialog=null;onClose?.()}}
 dlg.addEventListener('close',finish);dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});close.addEventListener('click',()=>{if(!busy)dlg.close()});
 function instructions(order){
  area.replaceChildren();if(order.review_required||order.status==='refunded'||order.status==='charged_back'||order.status_detail==='partially_refunded'){area.append(el('p',{},'Pagamento em revisão financeira. Entre em contato com o suporte.'));return}const p=el('p',{},order.confirmed?'Pagamento confirmado.':order.status==='processed'?'Pagamento aprovado pelo provedor; confirmando fatura.':'Acompanhe o status do pagamento.');area.append(p);
  if(order.qr_code_base64&&/^[A-Za-z0-9+/=]+$/.test(order.qr_code_base64)&&order.qr_code_base64.length<300000)area.append(el('img',{src:'data:image/png;base64,'+order.qr_code_base64,alt:'QR Code Pix',width:'200',height:'200'}));
  for(const [name,value] of [['Código Pix',order.qr_code],['Linha digitável',order.digitable_line]])if(typeof value==='string'&&value.length){const t=el('textarea',{readonly:'',rows:'3','aria-label':name});t.value=value;const b=el('button',{type:'button',class:'secondary'},'Copiar '+name);b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(value);setStatus('Código copiado.')}catch{t.focus();t.select();setStatus('Selecione e copie o código.')}});area.append(el('label',{},name),t,b)}
  const url=safeTicket(order.ticket_url);if(url)area.append(el('a',{href:url,target:'_blank',rel:'noopener noreferrer',class:'secondary'},'Abrir instruções do pagamento'));
 }
 async function reconcile(order){
  if(order.review_required||order.status==='refunded'||order.status==='charged_back'||order.status_detail==='partially_refunded'){setStatus('Pagamento em revisão financeira. Não gere outra cobrança.');return}
  if(order.confirmed){setStatus('Pagamento confirmado.');onPaid?.();return}
  if(order.status==='processed'&&order.status_detail==='accredited'){
   const r=await api(endpoint.replace(/\/order$/,'/reconcile'),{method:'POST',body:'{}'});if(r.confirmed){setStatus('Pagamento confirmado e fatura atualizada.');onPaid?.();return}if(r.review_required){instructions(r);setStatus('Pagamento em revisão financeira. Não gere outra cobrança.');return}
  }
  if(order.status==='reconciliation_required')setStatus('Uma tentativa anterior precisa ser conciliada. Não gere outra cobrança.');
  else if(['failed','canceled','expired'].includes(order.status))setStatus('Pagamento não concluído. Consulte o pagamento para verificar se uma nova tentativa está disponível.');
  else setStatus('Aguardando confirmação do pagamento.');
 }
 async function submit(input){
  if(busy||started)throw Error('Já existe uma tentativa em andamento.');
  started=true;disable(true);setStatus('Processando pagamento…');
  try{const order=await api(endpoint,{method:'POST',body:JSON.stringify({...input,expected_amount_cents:Math.round(Number(invoice.amount)*100)})});await unmount().catch(()=>{});instructions(order);await reconcile(order)}
  catch(e){setStatus('Não foi possível concluir a solicitação. Consulte o status antes de tentar novamente.');throw e}
  finally{refresh.hidden=false;disable(false)}
 }
 async function select(method){
  if(busy||started||closed)return;const g=++generation;await unmount();if(g!==generation||closed)return;area.replaceChildren();setStatus('');
  for(const b of methods.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.method===method));
  if(method==='card'){
   setStatus('Carregando formulário seguro…');const mount=el('div',{id:'certus-card-payment-brick'});area.append(mount);
   try{const MercadoPago=await sdk();if(g!==generation||closed)return;const mp=new MercadoPago(config.public_key,{locale:'pt-BR'});
    const created=await mp.bricks().create('cardPayment',mount.id,{initialization:{amount:Number(invoice.amount)},customization:{paymentMethods:{maxInstallments:invoice.billing_period==='annual'?12:1}},callbacks:{onReady:()=>{if(g===generation)setStatus('')},onSubmit:(data,extra)=>{if(g!==generation||closed)return Promise.reject(Error('Checkout encerrado'));if(extra?.paymentTypeId&&extra.paymentTypeId!=='credit_card')return Promise.reject(Error('Use cartão de crédito.'));return submit({method:'card',email:data.payer?.email,identification:data.payer?.identification,payment_method_id:data.payment_method_id,token:data.token,installments:Number(data.installments)})},onError:()=>{if(g===generation)setStatus('Não foi possível carregar ou processar o cartão.')}}});
    if(g!==generation||closed)await created.unmount();else brick=created;
   }catch{if(g===generation&&!closed)setStatus('Formulário de cartão indisponível.')}
   return;
  }
  const f=el('form');const email=field(f,'E-mail','email',{type:'email',maxlength:'254'});
  if(method==='boleto'){for(const [label,name,opts] of [['Nome','first_name',{}],['Sobrenome','last_name',{}],['CPF ou CNPJ (somente números)','document',{inputmode:'numeric',pattern:'[0-9]{11}|[0-9]{14}'}],['Rua','street_name',{}],['Número','street_number',{}],['CEP','zip_code',{inputmode:'numeric',pattern:'[0-9]{8}'}],['Bairro','neighborhood',{}],['UF','state',{maxlength:'2',pattern:'[A-Za-z]{2}'}],['Cidade','city',{}]])field(f,label,name,opts)}
  f.append(el('button',{type:'submit',class:'primary'},method==='pix'?'Gerar Pix':'Gerar boleto'));area.append(f);f.addEventListener('submit',async e=>{e.preventDefault();const input={method,email:email.value};if(method==='boleto'){const d=f.elements.document.value;Object.assign(input,{first_name:f.elements.first_name.value,last_name:f.elements.last_name.value,identification:{type:d.length===11?'CPF':'CNPJ',number:d},address:Object.fromEntries(['street_name','street_number','zip_code','neighborhood','state','city'].map(k=>[k,k==='state'?f.elements[k].value.toUpperCase():f.elements[k].value]))})}try{await submit(input)}catch{}});
 }
 for(const [method,label] of [['pix','Pix'],['card','Cartão'],['boleto','Boleto']]){const b=el('button',{type:'button',class:'secondary','data-method':method,'aria-pressed':'false'},label);b.addEventListener('click',()=>select(method));methods.append(b)}
 refresh.addEventListener('click',async()=>{if(busy)return;disable(true);try{let order=await api(endpoint);if(['reconciliation_required','failed','canceled','expired'].includes(order.status))order=await api(endpoint.replace(/\/order$/,'/recover'),{method:'POST',body:'{}'});if(order.status==='not_started'){started=false;disable(false);await select('pix');refresh.hidden=true;setStatus(order.retry_available?'Tentativa anterior encerrada sem pagamento. Você pode escolher uma nova forma de pagamento.':'Nenhuma tentativa ativa.')}else{started=true;await unmount();instructions(order);await reconcile(order)}}catch{setStatus('Não foi possível consultar o pagamento. Tente consultar novamente.')}finally{disable(false)}});
 dlg.showModal();if(started){refresh.hidden=false;refresh.click()}else await select('pix');
}
global.CertusMercadoPagoCheckout={open};
})(window);

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
function helper(name){const s=read(name),start=s.indexOf('function showManagementMfaNotice('),ends=['async function shell()','function showLegalDocumentsMenu('].map(m=>s.indexOf(m,start)).filter(i=>i>start),end=Math.min(...ends);assert.ok(start>=0&&end>start);return s.slice(start,end).trim()}
const primary=helper('operacao-schedules-v2.js'),legacy=helper('operacao.js');
const grace={state:'grace',today:'2026-12-07',deadline:'2026-12-13',days_remaining:6},required={...grace,state:'required',today:'2026-12-13',days_remaining:0};
function fixture(role='manager',support_session=false){
 const root={hidden:false},storage=new Map(),dialogs=[],requests=[],logouts=[],qrRenders=[];
 const document={
  getElementById:id=>dialogs.find(d=>d.id===id),
  createElement:()=>{const fields=new Map(),handlers=new Map();return{dataset:{},open:false,setAttribute(){},querySelector(id){if(!fields.has(id))fields.set(id,{hidden:false,disabled:false,textContent:''});return fields.get(id)},addEventListener(name,fn){handlers.set(name,fn)},showModal(){this.open=true},close(){this.open=false;handlers.get('close')?.()},remove(){const i=dialogs.indexOf(this);if(i>=0)dialogs.splice(i,1)},cancel(){let prevented=false;handlers.get('cancel')?.({preventDefault(){prevented=true}});return prevented}}},
  querySelectorAll:()=>dialogs.filter(d=>d.open),
  body:{append:d=>dialogs.push(d)}
 };
 const sandbox={document,root,user:{id:'synthetic-manager',role,support_session},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},api:async(p,o)=>{requests.push([p,JSON.parse(o.body)]);return p.endsWith('/setup')?{secret:'FIXTURE-ONLY'}:{enabled:true}},logout:m=>logouts.push(m),CertusTotpQr:{render:(el,opts)=>{qrRenders.push(opts);el.innerHTML='<svg></svg>';return true}},FormData:class{constructor(f){this.f=f}get(k){return this.f.fields[k]}}};
 vm.runInNewContext(primary,sandbox);
 return{show:sandbox.showManagementMfaNotice,root,storage,dialogs,requests,logouts,qrRenders};
}
test('both entry scripts implement the same management MFA notice',()=>assert.equal(primary,legacy));
test('defer once per server-supplied date; next day prompts again',()=>{
 const f=fixture();assert.equal(f.show(grace),true);const d=f.dialogs[0];assert.equal(d.querySelector('#management-mfa-defer').disabled,false);d.querySelector('#management-mfa-defer').onclick();assert.equal(f.dialogs.length,0);assert.equal(f.show(grace),false);assert.equal(f.show({...grace,today:'2026-12-08'}),true);
});
test('mandatory screen overrides deferral, cannot dismiss via escape, and restores UI on exit',()=>{
 const f=fixture();f.show(grace);f.dialogs[0].querySelector('#management-mfa-defer').onclick();assert.equal(f.show(required),true);const d=f.dialogs[0];assert.equal(f.root.hidden,true);assert.equal(d.querySelector('#management-mfa-defer').hidden,true);assert.equal(d.cancel(),true);assert.equal(d.open,true);d.querySelector('#management-mfa-signout').onclick();assert.equal(f.root.hidden,false);assert.equal(f.logouts.length,1);
});
test('activation requires password and OTP and requests new login',async()=>{
 const f=fixture();f.show(required);const d=f.dialogs[0];await d.querySelector('#management-mfa-setup').onclick();assert.equal(d.querySelector('#management-mfa-secret').textContent,'FIXTURE-ONLY');assert.equal(f.qrRenders.length,1);assert.equal(f.qrRenders[0].secret,'FIXTURE-ONLY');assert.equal(f.qrRenders[0].issuer,'Certus');assert.ok(d.querySelector('#management-mfa-qr').innerHTML.includes('<svg'));const button={disabled:false},form={fields:{code:'123456',password:'synthetic-password'},querySelector:()=>button,reset(){this.fields={}}};await d.querySelector('#management-mfa-confirm').onsubmit({preventDefault(){},currentTarget:form});assert.deepEqual(f.requests[1],['/api/account/totp/confirm',{code:'123456',password:'synthetic-password'}]);assert.equal(d.querySelector('#management-mfa-secret').textContent,'');assert.equal(f.root.hidden,false);assert.equal(f.logouts.length,1);
});
test('employee, support and previously enrolled accounts are exempt',()=>{for(const f of [fixture('employee'),fixture('manager',true)])assert.equal(f.show(required),false);assert.equal(fixture().show({state:'active'}),false)});
test('portal asset revision matches service worker cache',()=>{const html=read('index.html'),sw=read('service-worker.js');const asset=html.match(/src="(\.\/operacao-schedules-v2\.js\?[^"]+)"/)[1];assert.ok(asset.includes('management-mfa=20261207-v1'));assert.ok(sw.includes("'"+asset+"'"));});

test('deferred MFA notice resumes the existing redesign announcement',()=>{const f=fixture();let called=0;assert.equal(f.show(grace,()=>called++),true);f.dialogs[0].querySelector('#management-mfa-defer').onclick();assert.equal(called,1);});

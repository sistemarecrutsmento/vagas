'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
// Fábio, 2026-12-22: tela de bloqueio de assinatura não prende o colaborador;
// titular/gestão seguem vendo a tela e a área de assinatura para regularizar.
// O shell servido pelo index.html é operacao-schedules-v2.js (não operacao.js).
test('subscription block screen exempts employee role in the served shell',()=>{
 const index=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
 assert.match(index,/operacao-schedules-v2\.js\?[^"]*employee-billing-exempt=20261222-v1/);
 const src=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 assert.match(src,/if\(!subscriptionUnlocked&&!subscriptionOwner&&user\.role!=='employee'\)\{root\.innerHTML=/);
 assert.match(src,/ASSINATURA NECESSÁRIA/);
 const sw=fs.readFileSync(path.join(__dirname,'service-worker.js'),'utf8');
 assert.match(sw,/certus-static-v183-employee-billing-manual-payment-20261222-v1/);
 assert.match(sw,/employee-billing-exempt=20261222-v1/);
});

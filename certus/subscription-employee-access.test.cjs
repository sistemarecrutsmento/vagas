'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
// Fábio, 2026-12-22: tela de bloqueio de assinatura não prende o colaborador;
// titular/gestão seguem vendo a tela e a área de assinatura para regularizar.
test('subscription block screen exempts employee role',()=>{
 const src=fs.readFileSync(path.join(__dirname,'operacao.js'),'utf8');
 assert.match(src,/if\(!subscriptionUnlocked&&!subscriptionOwner&&user\.role!=='employee'\)\{root\.innerHTML=/);
 assert.match(src,/ASSINATURA NECESSÁRIA/);
});

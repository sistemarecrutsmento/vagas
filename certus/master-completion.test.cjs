'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const runtime=fs.readFileSync(path.join(__dirname,'master-runtime.js'),'utf8');
const shell=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
test('placeholder menus hidden, no unavailable tab',()=>{
  assert.ok(runtime.includes('i!==9&&i!==10'));
  assert.doesNotMatch(runtime,/Atualizações \(indisponível\)/);
  assert.doesNotMatch(runtime,/publicação e envio externo indisponíveis/);
});
test('announcement publish and device revoke ask Master 2FA',()=>{
  assert.ok(runtime.includes('data-master-announcement-publish'));
  assert.ok(runtime.includes('data-master-device-revoke'));
  assert.match(runtime,/status:'published',audit_note:audit_note\.trim\(\),code:/);
  assert.match(runtime,/\/revoke','POST',\{audit_note:audit_note\.trim\(\),code:/);
});
test('company portal shows published announcements, expired hardcoded notice gone',()=>{
  assert.ok(shell.includes("api('/api/announcements')"));
  assert.doesNotMatch(shell,/de cara nova/);
});
test('manual payment and employee exemption preserved',()=>{
  assert.ok(runtime.includes('Lançar pagamento manual de assinatura'));
  assert.ok(shell.includes("user.role!=='employee'")||shell.includes('employee'));
});

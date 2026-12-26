'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=__dirname;
const divergent=['#50001f','#080608','#c5a45e','#c9a961','#722f37','#3d0018','#74183d','#7a173d','#650025','#850b35','#70092f'];
test('item26: brand colors unified to official palette',()=>{
 for(const file of fs.readdirSync(dir)){
  if(file.includes('.test.')||!/\.(html|css|js|json)$/.test(file))continue;
  const text=fs.readFileSync(path.join(dir,file),'utf8').toLowerCase();
  for(const color of divergent)assert.ok(!text.includes(color),`${file} still has ${color}`);
 }
 for(const file of ['index.html','master.html','partner.html','contabilidade.html','terminal.html','cadastro.html']){
  const text=fs.readFileSync(path.join(dir,file),'utf8');
  assert.match(text,/name="theme-color" content="#7B0636"/,file);
 }
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 assert.equal(manifest.theme_color,'#7B0636');
 assert.equal(manifest.background_color,'#F6F5F6');
});
test('item26: unmapped English errors fail in Portuguese',()=>{
 const text=fs.readFileSync(path.join(dir,'operacao-schedules-v2.js'),'utf8');
 assert.match(text,/Não foi possível concluir a operação\. Confira os dados e tente novamente\./);
 assert.doesNotMatch(text,/return mapa\[t\]\|\|t\}/);
});

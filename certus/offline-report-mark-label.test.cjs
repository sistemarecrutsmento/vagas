'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const ui=fs.readFileSync('certus/operacao-schedules-v2.js','utf8');const css=fs.readFileSync('certus/operacao.css','utf8');
test('espelho mostra só símbolo e cor na célula, detalhe em title/aria e legenda',()=>{
 assert.match(ui,/function timesheetMarkState\(m\)/);assert.match(ui,/function timesheetMarkEntry\(m,timeText\)/);
 assert.match(ui,/timesheet-mark-entry \$\{state\}/);assert.match(ui,/title="\$\{esc\(detail\)\}" aria-label=/);
 assert.match(ui,/Âmbar\/laranja = pendente de análise\/aprovação/);assert.match(ui,/cinza\/vermelho discreto = rejeitada\/desconsiderada/);
 assert.doesNotMatch(ui,/timesheetMarkSymbol\(m\)\}\$\{timesheetMarkStatus\(m\)\}<\/span>`\)\.join\(' \| '\)/);
 assert.match(css,/\.timesheet-mark-entry\.pending\{background:#fff0c2;color:#6b3d00/);
 assert.match(css,/\.timesheet-mark-entry\.rejected\{background:#f1e7e9;color:#7a2434/);
});
test('fechamento visível com antecedência e pendência lista motivo e caminho',()=>{
 assert.match(ui,/closurePanel=`<section class="records-closure-card"/);
 assert.doesNotMatch(ui,/closurePanel=\(closureDueToday\|\|closureHistoricalMonth\)/);
 assert.match(ui,/Não é possível fechar o ponto\/espelho: há marcação\(ões\) pendente\(s\)/);
 assert.match(ui,/i\.employee_name,date,i\.time,i\.kind\|\|i\.type/);
 assert.match(ui,/Trate em \$\{x\.treatment_path\}/);
 assert.match(ui,/O fechamento fica disponível no fim do mês\./);
 assert.doesNotMatch(ui,/certifique[^<]*inativo/i);
});

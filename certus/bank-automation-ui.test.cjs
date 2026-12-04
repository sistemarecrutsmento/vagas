'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'operacao.js'),'utf8');
const shell=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(__dirname,'service-worker.js'),'utf8');
test('Gestão exposes per-company opt-in automation settings and protected authorized recipients',()=>{
 assert.match(source,/api\('\/api\/bank-hours\/automation-settings'\)/);
 assert.match(source,/automatic_cycle_closure_enabled/);
 assert.match(source,/alerts_enabled/);
 assert.match(source,/automation\.can_manage\?'':'disabled'/);
 assert.match(source,/company_admin/);
 assert.match(source,/recipient_roles/);
 assert.match(source,/Cada colaborador, somente o próprio ciclo/);
 assert.match(source,/Endereços repetidos são deduplicados/);
 assert.match(source,/bank-hours\/automation-settings/);
 assert.match(source,/prazos únicos entre 1 e 90 dias/);
});
test('settings form includes an audit reason and does not enable alerts or closure by default',()=>{
 assert.match(source,/name="audit_note" minlength="8" maxlength="500" required/);
 assert.match(source,/alertas não poderão ser entregues/);
 assert.match(source,/As opções começam desligadas para cada empresa/);
 assert.match(shell,/operacao-schedules-v2\.js\?v=optional-bank-evidence-20261203-v1/);
 assert.match(sw,/certus-static-v169-historical-schedule-regularization-20261204/);
 assert.match(sw,/operacao-schedules-v2\.js\?v=optional-bank-evidence-20261203-v1/);assert.match(sw,/bank-hours-config-no-review=20261204-v1/);
});


test('bank-hour configuration activates without document, reference, or documentary-attestation gates',()=>{const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');assert.match(bank,/Documento PDF \(opcional; até 5 MB\)/);assert.doesNotMatch(bank,/name="evidence"[^>]*required/);assert.doesNotMatch(bank,/name="instrument_reference" maxlength="240" required/);assert.doesNotMatch(bank,/attests_valid:true/);assert.match(bank,/operational_valid_until:f\.elements\.valid_to\.value\|\|null/);assert.match(bank,/Salvar e ativar configuração/);assert.match(bank,/Fim operacional \(opcional; vazio = indeterminado\)/);assert.match(source,/name="bank_cycle_days" type="number" min="30" max="366"/)})

test('bank-hours authorization banner follows the selected monthly report rows',()=>{
 const vm=require('node:vm');
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf('function bankHoursPeriodAuthorized');
 const end=bank.indexOf('\nfunction bankAgreementScopeLabel',start);
 assert.ok(start>=0&&end>start,'monthly authorization helper must be present');
 const authorized=vm.runInNewContext(`(()=>{${bank.slice(start,end).trim()};return bankHoursPeriodAuthorized})()`);
 const rows=[{id:'eliabe',bank_authorized:true},{id:'januario',bank_authorized:false}];
 assert.equal(authorized(rows,'eliabe'),true);
 assert.equal(authorized(rows,'januario'),false);
 assert.equal(authorized(rows,''),true);
 assert.equal(authorized([],''),false);
 assert.match(bank,/bankPeriodAuthorized=bankHoursPeriodAuthorized\(data\.items,employeeFilter,employees\.items,agreements\.items,year,month\)/);
 assert.match(bank,/bankPeriodAuthorized\?'instrumento vigente registrado na competência consultada'/);
});


test('explicit November reconciliation is scoped, audited, cutoff-aware and leaves the cycle open',()=>{
 const vm=require('node:vm');
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf('function bankReconciliationThroughDate');
 const end=bank.indexOf('\nfunction bankBalanceTone',start);
 assert.ok(start>=0&&end>start,'reconciliation cutoff helper must be present');
 const helperBlock=bank.slice(start,end).trim();
 assert.match(helperBlock,/function bankReconciliationContext/);
 const context=vm.runInNewContext(`(()=>{${helperBlock};return bankReconciliationContext})()`);
 assert.equal(context({employeeId:'rebeca',month:'11',year:'2026'},[{id:'rebeca',employment_end_date:'2026-11-26'}]).throughDate,'2026-11-26');
 assert.equal(context({employeeId:'eliabe',month:'11',year:'2026'},[{id:'eliabe',employment_end_date:null}]).throughDate,'2026-11-30');
 assert.equal(context({employeeId:'wrong',month:'10',year:'2026'},[{id:'wrong'}]),null);
 assert.match(bank,/cache\.bankEmployees=employees\.items\|\|\[\]/);
 assert.match(bank,/data-employee-id=\"\$\{esc\(employeeFilter\)\}\"/);
 assert.match(bank,/button\.dataset,cache\.bankEmployees/);
 const handlerStart=bank.indexOf("$('#bank-reconcile-selected')");
 const handlerEnd=bank.indexOf("$$('[data-bank-page]')",handlerStart);
 assert.ok(handlerStart>=0&&handlerEnd>handlerStart,'reconciliation event handler must be bound');
 const handler=bank.slice(handlerStart,handlerEnd);
 assert.doesNotMatch(handler,/confirm\(/);
 assert.match(handler,/Processando/);
 assert.ok(bank.includes('Processando ${person.full_name} em novembro/2026 até ${throughDate}'));
 assert.match(bank,/id="bank-reconcile-selected"/);
 assert.match(sw,/certus-static-v169-historical-schedule-regularization-20261204/);
 assert.match(bank,/month===11&&year===2026/);
 assert.match(bank,/api\(`\/api\/bank-hours\/\$\{encodeURIComponent\(id\)\}\/reconcile`/);
 assert.match(bank,/as_of_month:context\.asOfMonth,through_date:throughDate/);
 assert.match(bank,/Reconciliação explicitamente autorizada/);
 assert.match(bank,/Nenhum movimento reconciliado/);
 assert.match(bank,/preservar marcações-fonte e manter o ciclo aberto/);
});


test('bank agreement scope is explicit and inactive employee authorization uses the historical employment cutoff',()=>{
 const vm=require('node:vm');
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf('function bankHoursPeriodAuthorized');
 const end=bank.indexOf('\nfunction bankBalanceTone',start);
 assert.ok(start>=0&&end>start);
 const helpers=vm.runInNewContext(`(()=>{${bank.slice(start,end).trim()};return {authorized:bankHoursPeriodAuthorized,scope:bankAgreementScopeLabel}})()`);
 const collective={id:'collective',employee_id:null,status:'active',modality:'collective',valid_from:'2026-11-01',valid_to:null};
 const employeeSpecific={id:'individual',employee_id:'rebeca',status:'active',modality:'collective',valid_from:'2026-11-01',valid_to:null};
 const people=[{id:'rebeca',full_name:'Rebeca',status:'inactive',employment_end_date:'2026-11-26'}];
 assert.equal(helpers.scope(collective,people),'Abrangência: toda a empresa');
 assert.equal(helpers.scope(employeeSpecific,people),'Vínculo: Rebeca');
 assert.equal(helpers.authorized([],'rebeca',people,[collective],2026,11),true);
 assert.equal(helpers.authorized([],'rebeca',people,[{...collective,status:'pending_review'}],2026,11),false);
 assert.equal(helpers.authorized([],'rebeca',people,[{...collective,valid_to:'2026-11-25'}],2026,11),false);
 assert.match(bank,/bankHoursPeriodAuthorized\(data\.items,employeeFilter,employees\.items,agreements\.items,year,month\)/);
});


test('minimal bank table separates current-month confirmed movements from unknown accumulated balance',()=>{
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf('aria-label="Movimentos do mês e saldo acumulado por colaborador ativo"');
 const end=bank.indexOf('<details class="card bank-instruments-title-only">',start);
 assert.ok(start>=0&&end>start,'minimal bank table must remain bounded to filters, balances and collapsed instruments');
 const table=bank.slice(start,end);
 assert.match(table,/<th>Movimento líquido de/);
 assert.match(table,/bank_credits_minutes/);
 assert.match(table,/bank_debits_minutes/);
 assert.match(table,/Créditos .*débitos/);
 assert.match(table,/<th>Saldo acumulado<\/th>/);
 assert.match(table,/bank_balance_minutes/);
 assert.match(table,/movementKnown/);
 assert.match(table,/<br><small>Créditos/);
 assert.match(shell,/maxclean-ui-cleanup=20261204-v3-bank-spacing/);
 assert.match(sw,/maxclean-ui-cleanup=20261204-v3-bank-spacing/);
 assert.match(table,/Não informado/);
 assert.match(table,/colspan="3"/);
});

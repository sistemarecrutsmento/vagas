'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'operacao.js'),'utf8');
const shell=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(__dirname,'service-worker.js'),'utf8');
test('current bank UI and styles are precached at the exact page asset revision',()=>{
 const assets=[...shell.matchAll(/(?:src|href)="(\.\/(?:operacao-schedules-v2\.js|operacao\.css)\?[^"]+)"/g)].map(match=>match[1]);
 assert.equal(assets.length,2);
 for(const asset of assets){assert.ok(asset.includes('homologation-ui=20261207-v1'));assert.ok(asset.includes('bank-settlement-ui=20261206-v1'));assert.ok(sw.includes("'"+asset+"'"),'missing exact precache asset '+asset);}
});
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
 assert.match(sw,/const VERSION='certus-static-v\d+-[a-z0-9-]+'/);
 assert.match(sw,/operacao-schedules-v2\.js\?v=optional-bank-evidence-20261203-v1/);assert.match(sw,/bank-hours-config-no-review=20261204-v1/);
});


test('bank screen exposes automation and agreements without Gestão activating collective',()=>{const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');const start=bank.indexOf("if(v==='bank'){");const end=bank.indexOf("if(v==='password')",start);assert.ok(start>=0&&end>start);const page=bank.slice(start,end);assert.match(page,/bank-automation-form/);assert.match(page,/maintenance_enabled/);assert.match(page,/bank-agreement-form/);assert.match(page,/Aguardando análise do suporte\/Master/);assert.match(page,/a\.modality!=='collective'&&a\.status==='pending_review'/);assert.doesNotMatch(page,/attests_valid|Salvar e ativar configuração|Fim operacional/);assert.match(source,/name="bank_cycle_days" type="number" min="30" max="366"/)})

test('bank-hours agreement authorization helper distinguishes selected and unselected employees',()=>{
 const vm=require('node:vm');
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf('function bankHoursPeriodAuthorized');
 const end=bank.indexOf('\nfunction bankAgreementScopeLabel',start);
 assert.ok(start>=0&&end>start,'monthly authorization helper must be present');
 const authorized=vm.runInNewContext(`(()=>{${bank.slice(start,end).trim()};return bankHoursPeriodAuthorized})()`);
 const rows=[{id:'gabriel',bank_authorized:true},{id:'januario',bank_authorized:false}];
 assert.equal(authorized(rows,'gabriel'),true);
 assert.equal(authorized(rows,'januario'),false);
 assert.equal(authorized(rows,''),true);
 assert.equal(authorized([],''),false);
});


test('bank settlement UI no longer exposes reconciliation controls or the instruments section',()=>{
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf("if(v==='bank'){");const end=bank.indexOf("if(v==='password')",start);const page=bank.slice(start,end);
 assert.doesNotMatch(page,/bank-reconcile-selected|data-bank-reconcile|Reconciliar extrato|Instrumentos de compensação|bank-instruments-title-only/);
 assert.match(page,/data-bank-settlement-select/);assert.match(page,/data-bank-settlement-reverse/);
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
 assert.match(bank,/selected\.bank_authorized/);
});


test('bank-hours view is a settlement console with all requested filters and five canonical balances',()=>{
 const bank=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 const start=bank.indexOf("if(v==='bank'){");
 const end=bank.indexOf("if(v==='password')",start);
 assert.ok(start>=0&&end>start,'bank-hours page is defined');
 const page=bank.slice(start,end);
 for(const field of ['month','year','employee_id','branch_id','department_id'])assert.match(page,new RegExp(`name=\"${field}\"`));
 for(const label of ['Saldo de meses anteriores','Créditos do mês','Débitos do mês','Horas já quitadas no mês','Saldo acumulado disponível'])assert.ok(page.includes(label),`missing displayed bank value ${label}`);
 for(const feature of ['Quitar tudo','Confirmar baixa','Últimas baixas','payment','compensatory_day','reduced_working_hours','data-bank-settlement-reverse'])assert.ok(page.includes(feature),`missing settlement capability ${feature}`);
 assert.doesNotMatch(page,/Instrumentos de compensação|bank-instruments-title-only|Reconciliar extrato/);assert.match(page,/bank-agreement-form/);assert.match(page,/bank-automation-form/);
 assert.match(page,/bank_settled_month_minutes/);
 assert.match(bank,/settlement_type:f\.elements\.settlement_type\.value/);
 assert.match(bank,/Idempotency-Key/);
 assert.match(page,/HH:mm/);
 assert.match(shell,/bank-settlement-ui=20261206-v1/);
 assert.match(sw,/bank-settlement-ui=20261206-v1/);
 assert.match(sw,/const VERSION='certus-static-v\d+-[a-z0-9-]+'/);
});

test('timesheet summary shows API values only (no local recalculation) and distinguishes unknown balance from zero',()=>{
 const vm=require('node:vm'),page=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8'),start=page.indexOf('function bankBalanceTone'),end=page.indexOf('\nfunction isOfflineMark',start);
 assert.ok(start>=0&&end>start);
 const render=vm.runInNewContext(`(()=>{const esc=String;const reportDuration=v=>Number.isFinite(v)?String(v):'—';const reportSigned=reportDuration;${page.slice(start,end)};return timesheetSummary})()`);
 const html=render({bankAuthorized:true,bankCreditsMinutes:90,bankDebitsMinutes:30,bankPeriodBalanceMinutes:60,bankOpeningBalanceMinutes:null,bankBalanceMinutes:null,bankSettledMonthMinutes:0,bankMonthCalculationComplete:true,bankCalculationBlockers:[{reason:'opening_balance_unverified'}],totalizers:{fullAbsenceMinutes:480},tardinessKnownMinutes:10,tardinessPartial:true});
 for(const label of ['Jornada e Trabalho','Extras e Ocorrências','Banco de Horas','Total de faltas','Horas quitadas','Saldo acumulado','Saldo do período'])assert.ok(html.includes(label));
 assert.match(html,/Saldo do período<\/span><b[^>]*>60<\/b>/);
 assert.match(html,/Saldo acumulado<small>Parcial<\/small><\/span><b[^>]*>—<\/b>/);
 assert.match(html,/Saldo de abertura ainda não conferido/);
 assert.doesNotMatch(html,/Adicional semanal|Créditos da competência|Encerramento do ciclo/);
});

test('opening review is contextual, administrator-only, explicit, signed and separate from settlements',()=>{
 const page=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
 assert.match(page,/user\.role==='company_admin'&&selected\.bank_authorized&&selected\.bank_opening_balance_known===false&&selected\.bank_cycle_id/);
 assert.match(page,/id="bank-opening-confirmation-form"/);
 assert.match(page,/name="opening_hours"[^>]*required/);
 assert.match(page,/name="attested" required/);
 assert.match(page,/opening_balance_minutes:minutes,attested:true,audit_note:/);
 assert.match(page,/\/opening-balance/);
 assert.match(shell,/timesheet-parity=20261207-v3/);
 assert.match(sw,/timesheet-parity=20261207-v3/);
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ui=fs.readFileSync(path.join(__dirname,'operacao.js'),'utf8');
const legacy=fs.readFileSync(path.join(__dirname,'order-master.html'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'operacao.css'),'utf8');
const index=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const serviceWorker=fs.readFileSync(path.join(__dirname,'service-worker.js'),'utf8');
const employeeCss=fs.readFileSync(path.join(__dirname,'management-employees-polish.css'),'utf8');
const recordsCss=fs.readFileSync(path.join(__dirname,'records-reform.css'),'utf8');
const schedulesStart=ui.indexOf("if(v==='schedules'){");
const scheduleView=ui.slice(schedulesStart,ui.indexOf("if(v==='calendar')",schedulesStart));

test('former Order Master features now live in the authenticated native Certus modules',()=>{
 for(const feature of [
  'schedule-assignment-form','schedule-assignment-history',
  'native-calendar-form','native-calendar-history','labor-overrides-form',
  'records-closure-card','records-closure-confirm-form','official-monthly-export-form','bank-automation-form'
 ])assert.ok(ui.includes(feature),`native module missing ${feature}`);
 for(const route of [
  '/api/employees/${encodeURIComponent(employee)}/schedule-assignments','/api/management/calendar-events','/api/management/calendar-events/${encodeURIComponent',
  '/api/company/labor-catalog','/api/company/labor-catalog/overrides',
  '/api/management/employee-timesheet/${encodeURIComponent(employee)}/closure',
  '/api/management/monthly-timesheets.csv','/api/management/monthly-timesheets.xlsx','/api/management/monthly-payroll.csv',
  '/api/bank-hours/automation-settings'
 ])assert.ok(ui.includes(route),`native UI no longer calls ${route}`);
 assert.ok(ui.includes("'monthly-timesheets.csv':'/api/management/monthly-timesheets.csv'"));
 assert.ok(ui.includes("'monthly-timesheets.xlsx':'/api/management/monthly-timesheets.xlsx'"));
 assert.ok(ui.includes("'monthly-payroll.csv':'/api/management/monthly-payroll.csv'"));
 assert.match(ui,/calendar:'Calendário e eventos'/);
 assert.match(scheduleView,/Escalas cadastradas/);
 assert.match(scheduleView,/Associar escala a um colaborador/);
 assert.match(scheduleView,/schedule-history-details/);
 assert.doesNotMatch(scheduleView,/Compatibilidade de jornadas antigas|Regularização histórica|Revisões pendentes|Prévia de escala 12×36|Política de aprovação de jornadas|migration-readiness|schedule-pending-list|native-cycle-preview|schedule-policy-form/);
 assert.doesNotMatch(ui,/data-regularize-schedule|form\.elements\.valid_from\.value=/);
 assert.match(ui,/name=\"schedule_valid_from\" type=\"date\"/);
 assert.match(ui,/name=\"schedule_audit_note\" minlength=\"8\"/);
 assert.ok(ui.includes("initialScheduleId&&(!body.schedule_valid_from||String(body.schedule_audit_note||'').trim().length<8)"));
 assert.ok(ui.includes("api('/api/employees',{method:'POST',body:JSON.stringify(body)})"));
 assert.match(ui,/created\.item\.initial_schedule_assignment\?\.status==='pending_review'/);
 assert.match(ui,/data-open-employee-schedules/);
 assert.match(ui,/data-open-employee-schedules/);
 assert.doesNotMatch(ui,/nav-order-master|href="\.\/order-master\.html"/);
 assert.doesNotMatch(legacy,/order-master\.(?:js|css)/);
 assert.match(legacy,/http-equiv="refresh"/i);
 assert.match(legacy,/location\.replace\('\.\/index\.html\?view=schedules'\)/);
});

test('internal 12x36 projection is not rendered in the customer-facing Journeys view',()=>{
 assert.doesNotMatch(scheduleView,/Prévia de escala 12×36|native-cycle-preview|cycle-preview/);
 assert.match(scheduleView,/12h de plantão · 36h de descanso/);
});

test('native monthly closure is bound to the individual report and retains audited existing endpoints',()=>{
 assert.ok(ui.includes('api(`/api/management/employee-timesheet/${encodeURIComponent(closureCurrent.employee)}/${action}`'));
 assert.match(ui,/body:JSON\.stringify\(\{year:closureCurrent\.year,month:closureCurrent\.month,reason\}\)/);
 assert.match(ui,/name="reason" minlength="8" maxlength="2000" required/);
 assert.match(ui,/await load\('records'\)/);
 assert.ok(ui.includes('apiAllClockAnomalies(`/api/clock-anomalies?from=${monthFrom}&to=${anomalyTo}`)'));
 assert.match(ui,/records-closure-audit-note/);
 assert.match(recordsCss,/\.records-closure-card/);
 assert.match(recordsCss,/\.records-closure-status\.closed/);
 assert.match(recordsCss,/\.records-closure-dialog/);
 assert.match(ui,/monthly-timesheets\.xlsx/);
 assert.match(ui,/monthly-payroll\.csv/);
});

test('customer Journeys UI keeps legacy and migration controls out while retaining assignment',()=>{assert.ok(scheduleView.includes('schedule-assignment-form'));assert.ok(scheduleView.includes('schedule-history-details'));assert.ok(scheduleView.includes('id=\"new-schedule\"'));assert.ok(scheduleView.includes('data-edit-schedule='));assert.doesNotMatch(scheduleView,/migration-readiness|schedule-pending-list|native-cycle-preview|schedule-policy-form/);const source=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');assert.match(source,/user\?\.company\?\.id==='51376866-94c7-44c4-9acf-b6b2ccebb0fe'&&user\?\.company\?\.slug==='the-goods'&&assignmentCanWrite\?`<section class=\"card schedule-legacy-regularization\"/);});

test('journey catalog and assignment layout has shared desktop and mobile responsive rules',()=>{assert.match(css,/\.schedule-catalog\{display:grid/);assert.match(css,/@media\(max-width:760px\)\{\.schedule-page-heading/);assert.match(css,/\.schedule-week-overview\{display:grid;grid-template-columns:repeat\(4/);assert.match(css,/\.schedule-effective-dates\{display:grid/);});
test('dashboard quick action labels stay readable in the narrow panel',()=>{assert.match(css,/\.dashboard-shortcuts \.dashboard-shortcut-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/\.dashboard-shortcuts \.dashboard-shortcut span\{display:block;min-width:0;overflow-wrap:normal;word-break:normal/);});
test('employee navigation does not repeat the timesheet link under Account',()=>{assert.match(ui,/timesheet:'Espelho de ponto'/);assert.ok(ui.includes('<nav class="account-menu" aria-label="Conta"><button data-view="password">Segurança</button></nav>'));assert.ok(!ui.includes('<nav class="account-menu" aria-label="Conta"><button data-view="timesheet">Espelho de ponto</button>'));});
test('notification rows reserve separate date and category columns without implicit overflow',()=>{assert.match(css,/\.notification-date-group \.notification-item\{grid-template-columns:44px minmax\(0,1fr\) minmax\(140px,max-content\) max-content 10px\}/);assert.match(css,/\.notification-date-group \.notification-item-meta\{display:contents\}/);assert.match(css,/@media\(max-width:760px\).*?\.notification-date-group \.notification-item-meta\{grid-column:2;grid-row:2/s);});

test('employee row actions stay compact and readable in the responsive roster table',()=>{assert.match(ui,/employee-action-cell/);assert.match(ui,/employee-row-menu/);assert.match(ui,/data-employee-records/);assert.match(employeeCss,/\.employee-row-menu summary/);assert.match(employeeCss,/\.employee-row-menu-panel/);assert.match(employeeCss,/@media\(max-width:760px\)/)});

test('employee action style is cache-busted in the Portal and PWA shell',()=>{assert.match(index,/operacao\.css\?v=offline-mark-symbol-20261125&employee-actions=nowrap-v1/);assert.match(serviceWorker,/operacao\.css\?v=offline-mark-symbol-20261125&employee-actions=nowrap-v1/);assert.match(index,/schedule-catalog=20261129-v5/);assert.match(serviceWorker,/certus-static-v\d+-.+/)});


test('calendar supports exact schedule-version scope and exports cache-busted canonical ledger client',()=>{assert.match(ui,/value=\"schedule\"/);assert.match(ui,/name=\"schedule_key\"/);assert.match(ui,/body\.schedule_id=schedule_id;body\.schedule_version=Number\(schedule_version\)/);assert.ok(ui.includes("api('/api/schedules')"));assert.match(index,/bank-calendar=canonical-movements-20261128-v1/);assert.match(serviceWorker,/bank-calendar=canonical-movements-20261128-v1/) });

test('day-only dates in anomalies and calendar render as DD/MM/YYYY without timezone conversion',()=>{assert.match(ui,/const formatWorkDate=v=>/);assert.match(ui,/formatWorkDate\(x\.work_date\)/);assert.match(ui,/formatWorkDate\(x\.starts_on\)/);assert.match(ui,/formatWorkDate\(x\.ends_on\)/);assert.match(ui,/apiAllClockAnomalies\('\/api\/clock-anomalies'\)/);});

test('dashboard slow responses leave skeletons for a retryable message without dropping late data',()=>{assert.match(ui,/const DASHBOARD_REQUEST_FALLBACK_MS=20000/);assert.match(ui,/function showDashboardRequestFallback\(/);assert.match(ui,/setDashboardError\(id,labels\[index\],error,section\)/);assert.match(ui,/clearTimeout\(attendanceTimer\)/);assert.match(ui,/clearTimeout\(summaryTimer\)/);assert.match(ui,/A consulta demorou mais que o esperado/);});

test('isolated schedules application bundle contains the catalog and company create action',()=>{const source=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');assert.match(source,/if\(v==='schedules'\)/);assert.match(source,/id=\"new-schedule\"/);assert.match(index,/operacao-schedules-v2\.js\?v=the-goods-legacy-regularization-20261210-v1/);assert.match(serviceWorker,/operacao-schedules-v2\.js\?v=the-goods-legacy-regularization-20261210-v1/);});

test('Jornadas devolve o catálogo ao roteador e não cai no fallback genérico',()=>{const source=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');const start=source.indexOf("if(v==='schedules')"),end=source.indexOf("if(v==='calendar')",start),branch=source.slice(start,end);assert.ok(start>=0&&end>start);assert.match(branch,/return scheduleCards;/);assert.match(branch,/id=\"new-schedule\"/);});

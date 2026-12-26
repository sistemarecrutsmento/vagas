'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const ui = fs.readFileSync(path.join(__dirname, 'operacao.js'), 'utf8');
const activeUi=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
const css = fs.readFileSync(path.join(__dirname, 'operacao.css'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const recordsCss=fs.readFileSync(path.join(__dirname,'records-reform.css'),'utf8');
const announcementCss=fs.readFileSync(path.join(__dirname,'management-announcement.css'),'utf8');

test('employee timesheet screen preview uses readable text while print keeps its compact layout',()=>{
 const screenCss=css.slice(css.indexOf('@media screen{'),css.indexOf('@media screen and (max-width:650px)'));
 assert.match(screenCss,/\.timesheet-document-table th\{[^}]*font-size:12px/);
 assert.match(screenCss,/\.timesheet-document-table td\{[^}]*font-size:12px/);
 assert.match(css,/@media screen and \(max-width:650px\)\{[^}]*\.timesheet-document-table table\{min-width:800px\}/);
 assert.match(css,/@media print\{\.timesheet-filter/);
 assert.match(css,/@media print\{[\s\S]*?\.timesheet-document-table table\{min-width:0/);
 assert.match(css,/#content \.timesheet-document \.timesheet-document-table th\{[^}]*font-size:12px!important/);assert.match(css,/#content \.timesheet-document \.timesheet-document-table td\{[^}]*font-size:12px!important/);assert.match(css,/@media print\{#content \.timesheet-document \.timesheet-document-table th\{font-size:7px!important/);
 assert.match(html,/employee-timesheet-readable=20261128-v3/);
 assert.match(sw,/certus-static-v\d+-[^']+/);
 assert.match(sw,/employee-timesheet-readable=20261128-v3/);
});

test('employee report mark list is displayed chronologically by captured occurrence time',()=>{
 assert.match(ui,/marks=\(report\.rawMarks\|\|\[\]\)\.filter\([\s\S]*?\)\.sort\(\(a,b\)=>Date\.parse\(a\.timestamp\)-Date\.parse\(b\.timestamp\)\|\|String\(a\.id\)\.localeCompare\(String\(b\.id\)\)\)/);
 assert.match(html,/employee-timesheet-mark-order=20261128-v1/);assert.match(sw,/certus-static-v\d+-[^']+/);
});

test('management timesheet renders every daily-balance column cell in the right place', () => {
  const table = ui.match(/<table class="records-calendar"><thead><tr>(.*?)<\/tr><\/thead>/s);
  assert.ok(table, 'records calendar header exists');
  const headers = [...table[1].matchAll(/<th>(.*?)<\/th>/g)].map(([, text]) => text);
  assert.equal(headers.length, 8, 'eight table headers');
  assert.ok(headers.indexOf('Saldo diário') > headers.indexOf('Jornada'));
  assert.ok(headers.indexOf('Saldo diário') < headers.indexOf('Marcações'));

  const row = ui.match(/const dayRows=visibleDays\.map\(d=>\{[\s\S]*?return `(\<tr class="records-day[\s\S]*?<\/tr>)`\}\)\.join\(''\);/);
  assert.ok(row, 'daily row template exists');
  const cells = [...row[1].matchAll(/<td>/g)].length;
  assert.equal(cells, headers.length, 'each daily row has one cell per header');
  assert.match(row[1], /d\.nightWork&&Number\.isFinite\(d\.nightWork\.actualNightMinutes\)/,
    'the work-night column has its own cell and does not shift the balance');
  assert.match(row[1], /reportSigned\(d\.dailyBalanceMinutes\)/,
    'the daily balance value is rendered in the row');
});

test('narrow management timesheet places day details below the horizontally scrollable table', () => {
  assert.match(ui, /tabindex="0" role="region" aria-label="Espelho diário;/,
    'table is keyboard-focusable and announces horizontal scrolling');
  assert.match(css, /@container records \(max-width:780px\)\{[\s\S]*?\.records-layout\{[^}]*grid-template-columns:minmax\(0,1fr\)/,
    'narrow content uses a single column');
  assert.match(css, /@container records \(max-width:780px\)\{[\s\S]*?\.records-day-panel\{position:relative;/,
    'narrow content keeps the detail panel in document flow');
  assert.match(css, /records-day-dsr\{background:#f8f0f3\}/, 'DSR pink styling is preserved');
  assert.match(css, /records-day\.selected:not\(\.records-day-abono\):not\(\.records-day-abono-hours\)[\s\S]*?background:#e7f3e9/,
    'selected non-abono day remains green');
  assert.match(css, /records-day-abono-hours\{background:#fff4c2\}/, 'abono yellow styling is preserved');
});


test('employee and management timesheets use a concise offline # marker',()=>{
  assert.match(ui,/timesheetMarkSymbol\(m\)/);
  assert.match(ui,/# Marcação offline/);
  const rows=ui.slice(ui.indexOf('function timesheetRows'),ui.indexOf('function timesheetDocument'));
  assert.doesNotMatch(rows,/Offline — horário não confirmado/);
  const at=ui.indexOf('const dayRows=visibleDays.map');
  const end=ui.indexOf('return `<section class=\"records-page\">',at);
  assert.doesNotMatch(ui.slice(at,end),/Offline; horário não confirmado/);
});


test('wide management timesheet preserves readable columns when the details panel reduces available width',()=>{
 assert.match(css,/\.records-calendar\{width:100%;min-width:900px;border-collapse:collapse;table-layout:fixed;background:#fff\}/);
 assert.match(css,/\.records-table-area \.table-wrap\{max-height:65vh;overflow:auto\}/);
 assert.match(ui,/Espelho diário; deslize horizontalmente para consultar todas as colunas/);
});


test('Empresa Exemplo missing snapshots fall back to assigned workday; full-day abonos credit full net hours',()=>{
  const start=ui.indexOf('function reportFallbackSchedule(');
  const end=ui.indexOf('function reportSchedule(',start);
  assert.ok(start>=0&&end>start,'fallback helpers are present before report schedule rendering');
  const context={};
  vm.runInNewContext(`function companyCapability(){return true}${ui.slice(start,end)};globalThis.helpers={reportFallbackSchedule,reportEffectiveDay};`,context);
  const {reportFallbackSchedule,reportEffectiveDay}=context.helpers;
  const schedule={name:'Empresa Exemplo 6x1 — 44h semanais',rules:{daily_schedule:{mon:{start:'08:00',end:'17:30',break_minutes:90},tue:{start:'08:00',end:'17:30',break_minutes:90},wed:{start:'08:00',end:'17:30',break_minutes:90},thu:{start:'08:00',end:'17:30',break_minutes:90},fri:{start:'08:00',end:'17:30',break_minutes:90},sat:{start:'08:00',end:'12:00',break_minutes:0},sun:{rest:true}},days:['mon','tue','wed','thu','fri','sat'],rest_day:'sun'}};
  const report={companyName:'Empresa Exemplo Ltda',contractualSchedule:schedule};
  assert.equal(reportFallbackSchedule(report,'2026-11-03').plannedMinutes,480);
  const a=reportEffectiveDay(report,{date:'2026-11-02',schedule:{plannedMinutes:0,journeyUnknown:true},scheduleSource:'approved_day_abono',abonoType:'day',status:'aboned',marks:[]});
  const b=reportEffectiveDay(report,{date:'2026-11-20',schedule:{plannedMinutes:0,journeyUnknown:true},scheduleSource:'approved_day_abono',abonoType:'day',status:'aboned',marks:[]});
  assert.equal(a.approvedAbonoMinutes,480);assert.equal(b.approvedAbonoMinutes,480);assert.equal(a.creditedMinutes+b.creditedMinutes,960);
  const holiday=reportEffectiveDay(report,{date:'2026-11-02',schedule:{plannedMinutes:0,holiday:true},scheduleSource:'special_holiday',abonoType:'day',status:'aboned',marks:[]});assert.equal(holiday.schedule.start,'08:00');assert.equal(holiday.plannedMinutes,480);assert.equal(holiday.approvedAbonoMinutes,480);assert.equal(holiday.creditedMinutes,480);
  const c=reportEffectiveDay(report,{date:'2026-11-03',schedule:null,scheduleSource:'missing',status:'unknown',occurrences:[],marks:[{type:'entry',timestamp:'2026-11-03T11:12:00Z'},{type:'break_start',timestamp:'2026-11-03T15:00:00Z'},{type:'break_end',timestamp:'2026-11-03T16:30:00Z'},{type:'exit',timestamp:'2026-11-03T20:30:00Z'}]});
  assert.equal(c.plannedMinutes,480);assert.equal(c.schedule.start,'08:00');assert.equal(c.workedMinutes,undefined);
  assert.equal(reportFallbackSchedule(report,'2026-11-08').restDay,true);
});

test('assigned-schedule fallback does not retain a stale missing-journey warning',()=>{
 assert.match(ui,/if\(d\.scheduleSource==='assigned_schedule_fallback'\)continue/);
});

test('management and employee report UI contains no generic Conferir batidas label',()=>{
 assert.doesNotMatch(ui,/Conferir batidas/);
});


test('PWA refreshes the management script for the corrected Empresa Exemplo report',()=>{
 assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);assert.match(sw,/weekly-total-pending=20261204-v1/);assert.match(html,/weekly-total-pending=20261204-v1/);
 assert.doesNotMatch(activeUi,/extra50Minutes:reportSummaryExtra50Minutes\(visibleDays\)/);
 assert.match(activeUi,/if\(report\.presentation\?\.version===1\)return timesheetPresentationDocument\(report\.presentation,options\)/);
 assert.match(activeUi,/const totals=p\.summary\.groups\.map/);
 assert.match(activeUi,/timesheetDocument\(report,\{selected,editable:true\}\)/);
 assert.match(activeUi,/timesheetDocument\(data\)/);
 assert.match(activeUi,/Déficit de jornada/);
 assert.match(sw,/operacao\.js\?v=custom-bank-cycle-policy-20261203-v1/);
 assert.match(html,/operacao-schedules-v2\.js\?v=legacy-regularization-20261210-v1&company-capabilities=20261217-v1(?:&academy-tenant-detail=20261216-v1)?(?:&academy-help-categories=20261210-v1)?&records-summary=20261130-v1/);assert.match(sw,/operacao-schedules-v2\.js\?v=legacy-regularization-20261210-v1&company-capabilities=20261217-v1(?:&academy-tenant-detail=20261216-v1)?(?:&academy-help-categories=20261210-v1)?&records-summary=20261130-v1/);assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
});

test('monthly extra-50 summary keeps gross extras separate from deficits',()=>{
 const start=activeUi.indexOf('function reportSummaryExtra50Minutes('),end=activeUi.indexOf('\n',start);assert.ok(start>=0&&end>start);
 const context={};vm.runInNewContext(`${activeUi.slice(start,end)};globalThis.f=reportSummaryExtra50Minutes;`,context);
 const day=(extra50Minutes,plannedMinutes,workedMinutes)=>({schedule:{start:'08:00',end:'17:30'},status:'complete',extra50Minutes,plannedMinutes,workedMinutes});
 const incomplete=day('18','480','498');incomplete.status='review';
 assert.equal(context.f([incomplete,day(0,480,240)]),18, 'numeric-string classified gross extra is retained even when another day is pending');
 assert.match(activeUi,/number\(s\.extra50Minutes,s\.extra50KnownMinutes\),s\.extra50Partial/,'fallback displays classified official subtotal without client calculation');assert.match(activeUi,/if\(report\.presentation\?\.version===1\)return timesheetPresentationDocument\(report\.presentation,options\)/);
 assert.match(activeUi,/function dashboardAbsenceEligibilityDetails/);
 assert.match(activeUi,/Jornada ausente ou sem vigência reconhecida/);
 assert.match(activeUi,/data\.absence\?\.eligibility_diagnostics\?\.reasons/);
 assert.match(activeUi,/confirmed_workday:'Jornada trabalhada confirmada'/);
 assert.match(activeUi,/eligible_scheduled_day:'Dia previsto elegível'/);
 assert.match(activeUi,/dashboardHours\(value\.minutes\)/);
 assert.equal(context.f([day(null,480,498)]),0, 'unknown overtime is excluded instead of treated as zero-known data');
 const explicitButIncomplete={extra50Minutes:'15',status:'review'};
 assert.equal(context.f([explicitButIncomplete]),15, 'already-classified daily extra remains reportable even when jornada/worked totals are incomplete');
 assert.equal(context.f([{extra50Minutes:0.25},{extra50Minutes:0.25},{extra50Minutes:null}]),0.5,'sum exact known daily overtime fractions without whole-minute rounding');
});

test('timesheet keeps gross overtime visible even when signed daily balance is zero',()=>{
 const start=activeUi.indexOf('function reportDuration('),obs=activeUi.indexOf('function reportObservations(d){'),end=activeUi.indexOf('\n',obs);assert.ok(start>=0&&obs>start&&end>obs);
 const context={};vm.runInNewContext(`${activeUi.slice(start,obs)}${activeUi.slice(obs,end)};globalThis.f=reportObservations;`,context);
 const classify=context.f;
 assert.equal(classify({dailyBalanceMinutes:-240,extra50Minutes:0,extra100Minutes:0,calculationBasis:'recorded_partial_compared_with_schedule'}),'Déficit de jornada');
 assert.equal(classify({dailyBalanceMinutes:0,extra50Minutes:0,extra100Minutes:0,calculationBasis:'recorded_partial_compared_with_schedule'}),'—');
 assert.equal(classify({dailyBalanceMinutes:60,extra50Minutes:60,extra100Minutes:0}),'Extra 50% 01:00');
 assert.equal(classify({dailyBalanceMinutes:0,extra50Minutes:60,extra100Minutes:0}),'Extra 50% 01:00');
});


test('monthly closure is removed from the employee picker and tied to the open individual report',()=>{
 const a=ui.indexOf("if(v==='records'){"),b=ui.indexOf("if(v==='anomalies'",a),records=ui.slice(a,b);
 const picker=records.slice(records.indexOf("if(!employeeId){"),records.indexOf("recordsEmployeeId=employeeId;"));
 assert.doesNotMatch(picker,/Fechamento mensal do espelho|native-timesheet-closure-form|native-closure-employee/);
 assert.match(records,/records-closure-card/);assert.match(records,/data-employee=\"\$\{esc\(employeeId\)\}\" data-year=\"\$\{year\}\" data-month=\"\$\{month\}\"/);
 assert.match(records,/records-sidebar-stack/);assert.match(records,/records-closure-dialog/);assert.match(ui,/viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10"/);assert.match(recordsCss,/--records-wine:#7b0636/);assert.match(recordsCss,/--records-ink:#191316/);assert.match(recordsCss,/--records-graphite:#343137/);assert.match(recordsCss,/--records-ice:#f6f5f6/);
 assert.match(records,/name=\"reason\" minlength=\"8\" maxlength=\"2000\" required/);
 assert.ok(ui.includes('api(`/api/management/employee-timesheet/${encodeURIComponent(employee)}/closure?year=${year}&month=${month}`)'));
 assert.ok(ui.includes('apiAllClockAnomalies(`/api/clock-anomalies?from=${monthFrom}&to=${anomalyTo}`)'));assert.match(ui,/anomalyTo=monthFrom>todayLocal\?null:monthTo>todayLocal\?todayLocal:monthTo/);
 assert.match(ui,/monthTo=new Date\(Date\.UTC\(year,month,0\)\)\.toISOString\(\)\.slice\(0,10\)/);
 assert.ok(ui.includes("/${action}`,{method:'POST',body:JSON.stringify({year:closureCurrent.year,month:closureCurrent.month,reason})}"));
 assert.match(ui,/await load\('records'\)/);
 assert.match(records,/records-closure-audit-note/);
 assert.match(recordsCss,/records-sidebar-stack/);assert.match(recordsCss,/grid-template-columns:minmax\(0,1fr\) minmax\(270px,300px\)/);
 assert.match(recordsCss,/records-balance-value\.positive/);assert.match(recordsCss,/records-balance-value\.negative/);assert.match(recordsCss,/records-balance-value\.zero/);
 assert.match(recordsCss,/@media\(max-width:760px\)[\s\S]*?\.records-layout\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(recordsCss,/@media\(max-width:760px\)[\s\S]*?\.records-calendar\{min-width:830px\}/);
 assert.match(html,/records-reform\.css\?v=records-reform-20261130-v4/);assert.match(sw,/records-reform\.css\?v=records-reform-20261130-v4/);assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
});
test('attendance review separates odd effective-mark parity from operational issues and displays per-day breaks',()=>{
 const sourceUi=ui;
 assert.match(sourceUi,/operationalItems=q\.operational_items\|\|\[\]/);
 assert.match(ui,/Inconsistências de paridade/);assert.match(ui,/Outros pontos para conferência/);
 assert.match(ui,/quantidade ímpar de marcações efetivas no espelho oficial/);
 assert.match(ui,/day\.working&&day\.breakMinutes!==undefined\?`<small>Intervalo/);
 assert.match(ui,/breakMinutes=d\?\.break_minutes\?\?d\?\.breakMinutes\?\?rules\.break_minutes\?\?rules\.breakMinutes\?\?0/);
 assert.match(html,/attendance-parity-20261130-v1/);
 assert.match(sw,/attendance-parity-20261130-v1/);
});

test('active management bundle consumes backend closure readiness and gates confirmation by current permission',()=>{
 const start=activeUi.indexOf('const refreshRecordsClosure=async'),end=activeUi.indexOf("$('#records-closure-dialog-x')",start),flow=activeUi.slice(start,end);
 assert.ok(start>=0&&end>start,'active closure screen and handlers exist');
 assert.match(flow,/closure\/preview\?year=\$\{year\}&month=\$\{month\}/);
 assert.match(flow,/inspectRecordsClosureSnapshot\(state,preview\)/);
 assert.match(flow,/snapshot\.readiness/);
 assert.match(flow,/snapshot\.canClose/);
 assert.match(flow,/async function openRecordsClosureConfirmation/);
 assert.match(flow,/if\(closureCurrent\.closed!==false\|\|closureCurrent\.closureCanClose!==true\)/);
 assert.match(flow,/!fresh\.consistent\|\|fresh\.closed!==false\|\|!fresh\.canClose/);
 assert.match(flow,/canClose=\['company_admin','manager','hr'\]/);
 assert.match(flow,/canReopen=\['company_admin','manager'\]/);
 assert.match(flow,/closureBlockerLabel/);
 assert.match(activeUi,/records-closure-readiness/);
 assert.match(html,/closure-readiness=20261130-v1/);assert.match(sw,/closure-readiness=20261130-v1/);
 assert.match(recordsCss,/\.records-closure-readiness\.ready/);assert.match(recordsCss,/\.records-closure-readiness\.blocked/);
});


test('all authenticated management users receive the redesign announcement once per session',()=>{
 assert.match(html,/management-announcement\.css\?v=redesign-notice-20261204-v1/);
 assert.match(sw,/management-announcement\.css\?v=redesign-notice-20261204-v1/);
 assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
 assert.match(html,/management-announcement=20261204-v2&extra-summary-values=20261130-classified-v4&absence-diagnostics=20261130-v2/);assert.match(sw,/management-announcement=20261204-v2&extra-summary-values=20261130-classified-v4&absence-diagnostics=20261130-v2/);
 assert.match(activeUi,/function showManagementAnnouncement\(\)/);
 assert.match(activeUi,/async function shell\(\)/, 'the authenticated management shell awaits API operations safely');
 assert.match(activeUi,/company_admin','manager','hr','supervisor/);
 assert.match(activeUi,/support_session===true/);
 assert.match(activeUi,/certus-management-announcement-20261204/);
 assert.match(activeUi,/load\(view\)\.then\(\(\)=>\{if\(!showManagementMfaNotice\(user\?\.management_mfa,showManagementAnnouncement\)\)showManagementAnnouncement\(\)\}\)/);
 for(const text of ['A Certus está ficando','de cara nova.','04\/12\/2026','funcionando','nosso suporte'])assert.ok(activeUi.includes(text.replace('\/','/')),`notice contains ${text}`);
 assert.match(announcementCss,/\.management-announcement-dialog/);
 assert.match(announcementCss,/@media\(max-width:680px\)/);
});


test('management timesheet omits the detailed diagnostic panel from the rendered portal while preserving safe server calculations',()=>{
 assert.doesNotMatch(activeUi,/class="records-math-diagnostic card"/);
 assert.doesNotMatch(activeUi,/<h3 id="records-math-diagnostic-title">Diagnóstico matemático detalhado<\/h3>/);
 assert.match(activeUi,/\/api\/management\/employee-timesheet\/\$\{encodeURIComponent\(recordsEmployeeId\)\}\/math-diagnostics/);
 assert.match(activeUi,/output\.textContent=JSON\.stringify\(result\.item,null,2\)/);
 assert.doesNotMatch(activeUi,/records-math-diagnostic-output['"]?\}\.?innerHTML/);
 assert.match(activeUi,/rawMarkCount/);
 assert.match(html,/operacao-schedules-v2\.js\?[^"]*math-diagnostic=20261130-v4/);
 assert.match(sw,/operacao-schedules-v2\.js\?[^'"]*math-diagnostic=20261130-v4/);
 assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
 assert.match(recordsCss,/records-math-diagnostic/);
});

test('detailed diagnostic control and technical output are not rendered in the records screen',()=>{
 assert.doesNotMatch(activeUi,/id="records-math-diagnostic(?:-summary|-details|-status|-output)?"/);
 assert.doesNotMatch(activeUi,/<summary>Ver dados técnicos do cálculo<\/summary>/);
 assert.match(activeUi,/math-diagnostics\?year=/);
 assert.match(html,/math-diagnostic=20261130-v4/);
 assert.match(sw,/math-diagnostic=20261130-v4/);
 assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
 assert.match(recordsCss,/records-math-diagnostic/);
});

test('source calculation retains daily timestamps and exact metrics without rendering diagnostic markup',()=>{assert.doesNotMatch(activeUi,/id="records-math-diagnostic-summary"/);assert.match(activeUi,/row\.textContent=`\$\{day\.date\} \| \$\{day\.status\}/);assert.match(activeUi,/day\.rawMarks\|\|\[\]/);assert.match(activeUi,/day\.observedPairedSeconds/);assert.match(activeUi,/day\.perMarkDeviations/);assert.match(activeUi,/day\.dailyNetBeforeToleranceSeconds/);assert.match(activeUi,/day\.breakReturnDelaySeconds/)});


test('daily exact diagnostic separates effective calculation sequence from source/history events',()=>{assert.match(activeUi,/day\.calculatedSequence\|\|\[\]/);assert.match(activeUi,/sequência efetiva usada no cálculo/);assert.match(activeUi,/eventos fonte\/histórico/);assert.match(activeUi,/m\.includedInTotals/);assert.match(activeUi,/m\.superseded/);assert.match(activeUi,/m\.retified/);assert.match(activeUi,/m\.nsr/)});

test('management timesheet rounds presentation to HH:mm after calculations retain fractional minutes',()=>{const start=activeUi.indexOf('function reportDuration('),end=activeUi.indexOf('function reportFallbackSchedule(',start);const context={};vm.runInNewContext(`${activeUi.slice(start,end)};globalThis.fmt={reportDuration,reportDurationSeconds,reportSigned,reportPreciseDurationMinutes,reportCompactPreciseDurationMinutes};`,context);assert.equal(context.fmt.reportDuration(480.49),'08:00');assert.equal(context.fmt.reportDuration(480.5),'08:01');assert.equal(context.fmt.reportDurationSeconds(29),'00:00');assert.equal(context.fmt.reportDurationSeconds(30),'00:01');assert.equal(context.fmt.reportSigned(-0.5),'-00:01');assert.equal(context.fmt.reportPreciseDurationMinutes(.5),'00:01');assert.equal(context.fmt.reportCompactPreciseDurationMinutes(.25),'00:00');});


test('fractional-minute measurements from second-precision marks remain in timesheet totals and rows',()=>{
 const start=ui.indexOf('function reportDuration('),end=ui.indexOf('function reportFallbackSchedule(',start);
 assert.ok(start>=0&&end>start,'duration helpers are present');
 const context={};vm.runInNewContext(`${ui.slice(start,end)};globalThis.durationHelpers={reportDuration,reportSigned};`,context);
 assert.equal(context.durationHelpers.reportDuration(480.5),'08:01');
 assert.equal(context.durationHelpers.reportSigned(-0.5),'-00:01');
 assert.match(activeUi,/periodSummary=report\.summary\|\|\{\}/);
 assert.doesNotMatch(activeUi,/report\.summary=\{\.\.\.report\.summary,workedMinutes:/);
 assert.match(activeUi,/esc\(reportDuration\(d\.workedMinutes\)\)/);
 assert.match(activeUi,/timesheetPresentationDocument\(report\.presentation,options\)/);
 assert.match(html,/fractional-timesheet-minutes=20261204-v1/);assert.match(html,/time-display-hhmm=20261204-v1/);
 assert.match(sw,/certus-static-v\d+-.+/);assert.match(sw,/time-display-hhmm=20261204-v1/);
});


test('post-employment dates are distinct from DSR and keep source marks visible without treating them as worked',()=>{
 assert.match(activeUi,/schedule\?\.employmentEnded\?'Fora do vínculo'/);
 assert.match(activeUi,/employmentEnded\?'Fora do vínculo':d\.date>=localToday/);
 assert.match(activeUi,/schedule\?\.restDay&&!d\.schedule\?\.employmentEnded/);
 assert.match(html,/employment-cutoff=20261204-v1/);
 assert.match(sw,/certus-static-v\d+-.+/);
});

test('partial ISO-week summary and reporting scopes are explicit',()=>{assert.match(activeUi,/s\.weeklyOvertimePartial\?'Parcial — há semana\(s\) em aberto; o total definitivo ainda não está disponível\./);assert.match(activeUi,/Os indicadores e a evolução do absenteísmo consideram somente o intervalo Data inicial–Data final abaixo/);assert.match(activeUi,/O relatório de registros considera exatamente o intervalo De–Até e os filtros selecionados/);assert.match(activeUi,/Estas exportações consideram o mês\/ano e colaborador selecionados; não herdam o intervalo, filial ou departamento do dashboard/);});

test('active employee sidebar contains personal point views only; the notification bell retains access',()=>{
 assert.match(activeUi,/user\.role==='employee'\?\['worker','timesheet'\]\.includes\(k\)/);
 assert.match(activeUi,/id="notification-center-shortcut"/);
 assert.match(activeUi,/notification-quick-all'\)\.onclick=\(\)=>\{closeQuickNotifications\(\);load\('notifications'\)\}/);
});
test('both portals share the same daily row and header, and employee rows expose no management edit target',()=>{
 const start=activeUi.indexOf('function timesheetTableHeader()'),end=activeUi.indexOf('\nfunction timesheetDocument(',start);
 assert.ok(start>=0&&end>start);
 const helpers=vm.runInNewContext(`(()=>{const esc=String,reportSchedule=d=>d.schedule.start+'–'+d.schedule.end,reportSigned=v=>Number.isFinite(v)?(v>0?'+':'')+v:'—',reportDuration=v=>Number.isFinite(v)?String(v):'—',timesheetMarkSymbol=()=>'',timesheetMarkStatus=()=>'',reportCurrentDayStatus=()=> '—',reportObservations=()=> 'Extra 50% 00:30';${activeUi.slice(start,end)};return{timesheetTableHeader,timesheetDailyRow}})()`);
 const d={date:'2026-11-03',schedule:{start:'08:00',end:'17:00'},workedMinutes:510,dailyBalanceMinutes:30,nightWork:{actualNightMinutes:0},rawMarkEvents:[{id:'b',timestamp:'2026-11-03T20:00:00Z'},{id:'a',timestamp:'2026-11-03T11:00:00Z'}]},report={timeZone:'America/Sao_Paulo'};
 const employee=helpers.timesheetDailyRow(report,d),management=helpers.timesheetDailyRow(report,d,{selected:d.date,editable:true});
 const cells=h=>Array.from(h.matchAll(/<td>([\s\S]*?)<\/td>/g),m=>m[1]);
 assert.equal(cells(employee).length,8);
 assert.deepEqual(cells(employee),cells(management));
 assert.match(management,/data-records-day="2026-11-03"/);
 assert.doesNotMatch(employee,/data-records-day=/);
 assert.match(helpers.timesheetTableHeader(),/Jornada<\/th><th>Saldo diário<\/th><th>Marcações/);
 assert.match(activeUi,/days\.map\(d=>timesheetDailyRow\(report,d,options\)\)/);
 assert.match(activeUi,/timesheetDocument\(report,\{selected,editable:true\}\)/);assert.match(activeUi,/presentation_revision:revision/);
});


test('management settlement screen selects one whole competence and keeps operational layout separate from PDF',()=>{
 for(const src of [ui,activeUi]){const filter=src.slice(src.indexOf('<form id="records-filter">'),src.indexOf('</form>',src.indexOf('<form id="records-filter">')));assert.match(filter,/name="month"/);assert.match(filter,/name="year"/);assert.doesNotMatch(filter,/name="(?:from|to)"/);assert.match(src,/const requestFrom=`\$\{year\}/);assert.doesNotMatch(src,/const requestFrom=q\.get\('from'\)/);}
 const start=activeUi.indexOf('function timesheetPresentationDocument('),end=activeUi.indexOf('function timesheetDocument(',start),ctx={esc:String};vm.runInNewContext(activeUi.slice(start,end)+';globalThis.render=timesheetPresentationDocument;',ctx);const p={employee:{name:'Pessoa'},employer:{company:'Empresa'},revision:'rev',period:{label:'Novembro'},contract:'6x1',headers:['Data','Saldo'],rows:[{date:'2026-11-01',style:'dsr',cells:['01/11','03:50'],marks:[]}],legend:'Legenda',disclaimer:'Parcial',observations:[],summary:{groups:[{title:'Banco',rows:[{label:'Saldo',text:'+03:50',tone:'positive'}]}],notes:['Nota']}};const work=ctx.render(p,{editable:true,selected:'2026-11-01'}),pdf=ctx.render(p);assert.match(work,/records-operational/);assert.match(work,/data-records-day="2026-11-01"/);assert.match(work,/\+03:50/);assert.doesNotMatch(work,/timesheet-doc-sign|timesheet-identity|timesheet-doc-head/);assert.match(pdf,/timesheet-doc-sign/);assert.match(pdf,/\+03:50/);assert.match(work,/data-presentation-revision="rev"/);assert.match(pdf,/data-presentation-revision="rev"/);
});

test('future competence does not query an inverted anomaly range or claim a completed review',()=>{
 for(const src of [ui,activeUi]){
  const start=src.indexOf("if(v==='records')"),end=src.indexOf("recordsEmployeeId=employeeId;",start),list=src.slice(start,end);
  assert.match(list,/from>todayLocal\?Promise\.resolve\(\{items:\[\]\}\):apiAllClockAnomalies\(/);
  assert.match(list,/from>todayLocal\?'Competência futura':'Sem inconsistências'/);
 }
});

test('closure blockers render only short user messages without technical reason codes',()=>{
 assert.match(activeUi,/user_blockers/);
 assert.match(activeUi,/Para fechar/);
 assert.doesNotMatch(activeUi,/Impedimentos da prévia/);
 assert.doesNotMatch(activeUi,/reasonLabels|past incomplete|bank policy changes/);
});

test('closure panel minimizes with session state and dedupes fallback blockers',()=>{
 assert.match(activeUi,/records-closure-toggle/);
 assert.match(activeUi,/certus-closure-panel-minimized/);
 assert.match(activeUi,/sessionStorage\.setItem\('certus-closure-panel-minimized'/);
 assert.match(activeUi,/aria-expanded/);
 assert.match(activeUi,/codes\.has\('pending_marks'\)/);
 assert.match(activeUi,/Informe a carga semanal na escala em Jornadas/);
 assert.doesNotMatch(activeUi,/Cálculo de horas extras precisa de revisão/);
 assert.doesNotMatch(activeUi,/Símbolos e cores: # offline/);
});

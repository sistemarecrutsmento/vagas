'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const ui = fs.readFileSync(path.join(root, 'operacao.js'), 'utf8');
const managementUi = fs.readFileSync(path.join(root, 'operacao-schedules-v2.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'operacao.css'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('employee timesheet screen preview uses readable text while print keeps its compact layout',()=>{
 const screenCss=css.slice(css.indexOf('@media screen{'),css.indexOf('@media screen and (max-width:650px)'));
 assert.match(screenCss,/\.timesheet-document-table th\{[^}]*font-size:12px/);
 assert.match(screenCss,/\.timesheet-document-table td\{[^}]*font-size:12px/);
 assert.match(css,/@media screen and \(max-width:650px\)\{[^}]*\.timesheet-document-table table\{min-width:800px\}/);
 assert.match(css,/@media print\{\.timesheet-filter/);
 assert.match(css,/@media print\{[\s\S]*?\.timesheet-document-table table\{min-width:0/);
 assert.match(css,/#content \.timesheet-document \.timesheet-document-table th\{[^}]*font-size:12px!important/);assert.match(css,/#content \.timesheet-document \.timesheet-document-table td\{[^}]*font-size:12px!important/);assert.match(css,/@media print\{#content \.timesheet-document \.timesheet-document-table th\{font-size:7px!important/);
 assert.match(html,/employee-timesheet-readable=20261128-v3/);
 assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
 assert.match(sw,/employee-timesheet-readable=20261128-v3/);
});

test('employee report mark list is displayed chronologically by captured occurrence time',()=>{
 assert.match(ui,/marks=\(report\.rawMarks\|\|\[\]\)\.filter\([\s\S]*?\)\.sort\(\(a,b\)=>Date\.parse\(a\.timestamp\)-Date\.parse\(b\.timestamp\)\|\|String\(a\.id\)\.localeCompare\(String\(b\.id\)\)\)/);
 assert.match(html,/employee-timesheet-mark-order=20261128-v1/);assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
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
  assert.match(row[1], /d\.nightWork&&Number\.isInteger\(d\.nightWork\.actualNightMinutes\)/,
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


test('MaxClean missing snapshots fall back to assigned workday; full-day abonos credit full net hours',()=>{
  const start=ui.indexOf('function reportFallbackSchedule(');
  const end=ui.indexOf('function reportSchedule(',start);
  assert.ok(start>=0&&end>start,'fallback helpers are present before report schedule rendering');
  const context={};
  vm.runInNewContext(`${ui.slice(start,end)};globalThis.helpers={reportFallbackSchedule,reportEffectiveDay};`,context);
  const {reportFallbackSchedule,reportEffectiveDay}=context.helpers;
  const schedule={name:'MaxClean 6x1 — 44h semanais',rules:{daily_schedule:{mon:{start:'08:00',end:'17:30',break_minutes:90},tue:{start:'08:00',end:'17:30',break_minutes:90},wed:{start:'08:00',end:'17:30',break_minutes:90},thu:{start:'08:00',end:'17:30',break_minutes:90},fri:{start:'08:00',end:'17:30',break_minutes:90},sat:{start:'08:00',end:'12:00',break_minutes:0},sun:{rest:true}},days:['mon','tue','wed','thu','fri','sat'],rest_day:'sun'}};
  const report={companyName:'MaxClean soluções em limpeza e higiene Ltda',contractualSchedule:schedule};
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


test('PWA refreshes the management script for the corrected MaxClean report',()=>{
 assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
 assert.match(sw,/operacao-schedules-v2\.js\?v=schedules-module-20261201-cycle-preview-v1/);
 assert.match(html,/operacao-schedules-v2\.js\?v=schedules-module-20261201-cycle-preview-v1/);
});

test('timesheet distinguishes gross daily overtime facts from signed daily balance',()=>{
 const start=managementUi.indexOf('function reportPreciseDurationMinutes('),obs=managementUi.indexOf('function reportObservations(d){'),end=managementUi.indexOf('\n',obs);assert.ok(start>=0&&obs>start&&end>obs);
 const context={};vm.runInNewContext(`${managementUi.slice(start,obs)}${managementUi.slice(obs,end)};globalThis.f=reportObservations;`,context);
 const classify=context.f;
 assert.equal(classify({dailyBalanceMinutes:-240,extra50Minutes:0,extra100Minutes:0,calculationBasis:'recorded_partial_compared_with_schedule'}),'Déficit de jornada');
 assert.equal(classify({dailyBalanceMinutes:0,extra50Minutes:0,extra100Minutes:0,calculationBasis:'recorded_partial_compared_with_schedule'}),'—');
 assert.equal(classify({dailyBalanceMinutes:60,extra50Minutes:60,extra100Minutes:0}),'Extra 50% 60min');
 assert.equal(classify({dailyBalanceMinutes:0,extra50Minutes:60,extra100Minutes:0}),'Extra 50% 60min');
});

test('current-day officially confirmed attendance states stay visible while unknown/review remain unclassified',()=>{
 const start=ui.indexOf('function reportCurrentDayStatus('),end=ui.indexOf('\n',start);assert.ok(start>=0&&end>start);const context={};vm.runInNewContext(`${ui.slice(start,end)};globalThis.f=reportCurrentDayStatus;`,context);const label=context.f;assert.equal(label({date:'2026-11-30',status:'absent',schedule:{start:'08:00',end:'17:30'}}),'Falta');assert.equal(label({date:'2026-11-30',status:'unknown',schedule:{start:'08:00',end:'17:30'}}),'—');assert.equal(label({date:'2026-11-30',status:'review',schedule:{start:'08:00',end:'17:30'}}),'—');assert.equal(label({date:'2026-11-30',status:'aboned',schedule:{start:'08:00',end:'17:30'}}),'Abono dia');assert.equal(label({date:'2026-11-30',status:'leave',schedule:{leave:true}}),'Férias');assert.match(ui,/note=d\.date>=localToday\?reportCurrentDayStatus\(d\):reportObservations\(d\)/);assert.match(managementUi,/note=d\.date>=localToday\?reportCurrentDayStatus\(d\):reportObservations\(d\)/);assert.match(managementUi,/esc\(d\.date>=localToday\?reportCurrentDayStatus\(d\):reportObservations\(d\)\)/);assert.match(managementUi,/selectedDay\?\.date>=localToday\?reportCurrentDayStatus\(selectedDay\)/);assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');assert.match(html,/current-day-status=20261130-v1&table-status=20261130-v1&overtime-precision=20261130-v1/);
});

test('fractional daily overtime uses exact seconds and totals remain equal to the sum of daily facts',()=>{
 const start=managementUi.indexOf('function reportPreciseDurationMinutes('),obs=managementUi.indexOf('function reportObservations(d){'),end=managementUi.indexOf('\n',obs);assert.ok(start>=0&&obs>start&&end>obs);const context={};vm.runInNewContext(`${managementUi.slice(start,obs)}${managementUi.slice(obs,end)};globalThis.fmt=reportPreciseDurationMinutes;globalThis.compact=reportCompactPreciseDurationMinutes;globalThis.note=reportObservations;`,context);assert.equal(context.fmt(0.5),'00h00min30s');assert.equal(context.compact(0.25),'0m15s');assert.match(context.note({dailyBalanceMinutes:0,extra50Minutes:0.25,extra100Minutes:0}),/Extra 50% 0m15s/);const daily=[0.25,0.25],monthly=daily.reduce((a,b)=>a+b,0);assert.equal(context.fmt(monthly),daily.map(context.fmt).reduce((sum,x)=>sum+(x.endsWith('15s')?.25:0),0)===monthly?'00h00min30s':'mismatch');
});

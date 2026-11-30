const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'operacao.js'), 'utf8');
const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, 'operacao.css'), 'utf8');

test('Gestão mantém a ordem solicitada no menu principal em todas as empresas', () => {
  const match = source.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);
  assert.ok(match, 'não foi possível localizar a lista única do menu da Gestão');
  const keys = [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  assert.deepEqual(keys, [
    'dashboard', 'employees', 'records', 'requests', 'anomalies', 'users',
    'bank', 'schedules', 'calendar', 'branches', 'terminals', 'reports', 'password',
    'settings', 'subscription',
  ]);
});

test('desktop e mobile usam a mesma navegação lateral renderizada', () => {
  assert.equal((source.match(/<nav aria-label="Menu principal">/g) || []).length, 1);
  assert.match(source, /<button data-view="\$\{k\}">\$\{v\}<\/button>/);
});

test('PWA atualiza o cache para a versão nova do menu', () => {
  assert.match(index, /operacao-schedules-v2\.js\?v=schedules-module-20261129/);
  assert.match(serviceWorker, /VERSION='certus-static-v130-management-maintenance-until-0800-20261130'/);
  assert.match(serviceWorker, /\.\/operacao-schedules-v2\.js\?v=schedules-module-20261129/);
});

test('navigation caches only safe reference lists briefly in memory and ignores stale renders',()=>{
 assert.match(source,/NAVIGATION_READ_CACHE_PATHS=new Set\(\['\/api\/branches','\/api\/departments','\/api\/schedules'\]\)/);
 assert.match(source,/NAVIGATION_READ_CACHE_TTL_MS=5000/);
 assert.match(source,/navigationReadCache=new Map\(\)/);
 assert.match(source,/if\(method!=='GET'\)\{navigationReadCacheEpoch\+\+;navigationReadCache\.clear\(\);try\{return await apiUncached/);
 assert.match(source,/async function apiUncached\(path,opts=\{\}\)/);
 assert.match(source,/const renderSequence=\+\+viewRenderSequence/);
 assert.match(source,/renderSequence!==viewRenderSequence/);
 assert.doesNotMatch(source,/localStorage\.setItem\([^)]*navigationReadCache|sessionStorage\.setItem\([^)]*navigationReadCache/);
 assert.match(index,/navigation-read-cache=20261129-v1/);
 assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);
 assert.match(serviceWorker,/navigation-read-cache=20261129-v1/);
});

test('employee directory uses server-side search, filters, accurate totals, paging and refreshed assets',()=>{
 const start=source.indexOf("if(v==='employees'){"),end=source.indexOf("if(v==='branches'",start),directory=source.slice(start,end);
 assert.match(directory,/api\(`\/api\/employees\?\$\{new URLSearchParams/);assert.match(directory,/total_count/);assert.match(directory,/employeePageOffset/);assert.match(directory,/employeeBranch/);assert.match(directory,/employeeDepartment/);assert.match(directory,/employeeStatus/);assert.match(directory,/d\.next_offset/);
 assert.match(source,/employeePageOffset=Math\.max/);assert.match(source,/employeePageOffset=0;load\('employees'\)/);assert.match(index,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);
});

test('history views follow all pages and date filters use the company timezone',()=>{
 assert.match(source,/async function apiAllPages\(path,limit=500\)[\s\S]*?next_offset/);
 assert.match(source,/apiAllPages\('\/api\/adjustment-requests',300\)/);
 assert.match(source,/apiAllPages\('\/api\/clock-events',500\)/);
 assert.match(source,/function companyLocalMidnightIso\(date,timeZone=user\?\.company\?\.timezone/);
 assert.match(source,/companyLocalMidnightIso\(date\)[\s\S]*?companyLocalMidnightIso\(next\.toISOString\(\)\.slice\(0,10\)\)/);
 const adjustment=source.slice(source.indexOf('function adjustmentForm'),source.indexOf('function reviewForm'));
 assert.doesNotMatch(adjustment,/T00:00:00-03:00/);
});

test('employee home exposes personal bank balance, cycles, ledger and authorized PDF links',()=>{
 const worker=source.slice(source.indexOf("if(v==='worker'){"),source.indexOf("if(v==='timesheet')"));
 assert.match(worker,/api\(`\/api\/employee\/timesheet\?year=/);
 assert.match(worker,/apiAllPages\('\/api\/bank-hours\/cycles',500\)/);
 assert.match(worker,/api\('\/api\/bank-hours\/notifications'\)/);
 assert.match(worker,/Meu banco de horas/);
 assert.match(worker,/bankBalanceMinutes!==null&&bankSummary\.bankBalanceMinutes!==undefined/);
 assert.match(worker,/Não há acordo de compensação vigente registrado/);
 assert.match(worker,/Saldo não disponível para conferência/);
 assert.match(worker,/data-employee-cycle=/);
 assert.match(worker,/worker-bank-section/);
});
test('employee cycle statement reads only the employee-scoped cycle API and renders canonical movements',()=>{
 assert.match(source,/api\(`\/api\/bank-hours\/cycles\/\$\{encodeURIComponent\(b\.dataset\.employeeCycle\)\}`\)/);
 assert.match(source,/Movimentações do ciclo/);
 assert.match(source,/movement_type==='closing_treatment'/);
 assert.match(source,/data-employee-cycle-pdf/);
 assert.match(source,/timeZone:portalTimeZone/);
});

test('bank cycle consumers load all server pages rather than silently stopping at the first page',()=>{
 assert.equal((source.match(/apiAllPages\('\/api\/bank-hours\/cycles',500\)/g)||[]).length,3);
 assert.match(source,/const \[bank,cycles,alerts\]=await Promise\.all\(\[api\(`\/api\/employee\/timesheet/);
 assert.match(source,/apiAllPages\('\/api\/bank-hours\/cycles',500\)/);
 assert.match(source,/\[data,agreements,employees,cycles,alerts,policy,automation\]=await Promise\.all\(/);
});

test('dashboard exposes month, year, branch and department filters specifically for absence indicator',()=>{
 const start=source.indexOf("if(v==='dashboard'){"),end=source.indexOf("if(v==='employees')",start),dashboard=source.slice(start,end);
 assert.match(dashboard,/id=\"dashboard-overview-filter\"/);
 assert.match(dashboard,/name=\"month\"/);assert.match(dashboard,/name=\"year\"/);
 assert.match(dashboard,/name=\"branch_id\"/);assert.match(dashboard,/name=\"department_id\"/);
 assert.match(dashboard,/overviewParams=new URLSearchParams/);
 assert.match(dashboard,/os demais cartões mantêm o escopo geral autorizado/);
 assert.match(source,/dashboard-overview-filter.*addEventListener\('submit'/);
});

test('records employee directory consumes every page while retaining its selected branch',()=>{
 assert.match(source,/apiAllPages\(`\/api\/management\/employees\?\$\{new URLSearchParams/);assert.match(source,/department_id:recordsDepartment/);assert.match(source,/branch_id:recordsBranch/);
});

test('records and inconsistency views traverse paginated official anomaly results',()=>{
 assert.match(source,/async function apiAllClockAnomalies\(path\)[\s\S]*?employee_cursor/);
 assert.match(source,/apiAllClockAnomalies\(`\/api\/clock-anomalies\?from=\$\{from\}&to=\$\{to\}`\)/);
 assert.match(source,/apiAllClockAnomalies\('\/api\/clock-anomalies'\)/);
 assert.match(source,/if\(next===cursor\)throw Error\('A paginação das inconsistências não avançou\.'\)/);
});

test('employee navigation labels the personal notification route without restoring it to the management sidebar',()=>{assert.match(source,/user\.role==='employee'\?\['worker','timesheet','notifications'\]\.includes\(k\)/);assert.match(source,/notifications:'Notificações'/);assert.doesNotMatch(source,/\['dashboard','notifications','employees'/)});
test('notification center uses official feed and read APIs, server filters, and no preference controls',()=>{assert.match(source,/api\(`\/api\/notifications\?\$\{params\}`\)/);assert.match(source,/api\('\/api\/notifications\?limit=6&offset=0'\)/);assert.match(source,/api\('\/api\/notifications\/read-all'/);assert.match(source,/data-notification-read-filter/);assert.match(source,/notification-center-shortcut/);assert.match(source,/notification-quick-panel/);assert.doesNotMatch(source,/data-notification-preference/);assert.match(source,/notificationGroupedList/);assert.match(styles,/notification-quick-panel/);assert.match(styles,/notification-date-group/);});

test('pending offline mark review loads every authorized API page',()=>{
 assert.match(source,/apiAllPages\('\/api\/offline\/clock-events\/pending',500\)/);
 assert.match(index,/offline-review-pagination=20261128-v1/);
 assert.match(serviceWorker,/offline-review-pagination=20261128-v1/);assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);
});

test('adjustment requests retain all-page loading and support local-date range filtering in company timezone',()=>{
 assert.match(source,/apiAllPages\('\/api\/adjustment-requests',300\)/);
 assert.match(source,/requestDateFrom=''/);assert.match(source,/requestDateTo=''/);
 assert.match(source,/requestDateOnly=x=>/);assert.match(source,/timeZone:user\?\.company\?\.timezone\|\|'America\/Sao_Paulo'/);
 assert.match(source,/date>=requestDateFrom/);assert.match(source,/date<=requestDateTo/);
 assert.match(source,/id=\"requests-date-from\"/);assert.match(source,/id=\"requests-date-to\"/);
 assert.match(source,/\$\('#requests-date-from'\)\?\.addEventListener\('change'/);assert.match(source,/\$\('#requests-date-to'\)\?\.addEventListener\('change'/);
 assert.match(index,/request-period-filter=20261128-v1/);
 assert.match(serviceWorker,/request-period-filter=20261128-v1/);
 assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);
});

test('pending schedule reviews and employee schedule history load every bounded API page',()=>{
 assert.match(source,/apiAllPages\(`\/api\/employees\/\$\{encodeURIComponent\(employeeId\)\}\/schedule-assignments`,500\)/);
 assert.match(source,/apiAllPages\('\/api\/schedule-assignments\/pending',500\)/);
 assert.match(index,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);
});

test('calendar view consumes all bounded event pages for the existing date range',()=>{
 assert.match(source,/apiAllPages\(`\/api\/management\/calendar-events\?from=\$\{from\}&to=\$\{to\}`,500\)/);
});

test('dashboard keeps successful cards visible when independent sources fail and labels missing data instead of zero',()=>{
 const start=source.indexOf("if(v==='dashboard'){"),end=source.indexOf("if(v==='employees')",start),dashboard=source.slice(start,end);
 assert.match(dashboard,/Promise\.allSettled/);assert.match(dashboard,/Algumas informações não foram carregadas/);assert.match(dashboard,/Indisponível/);assert.match(dashboard,/absenceOk=overviewOk&&!!absence/);assert.match(dashboard,/absenceBreakdownOk=absenceOk/);assert.match(dashboard,/Detalhamento de horas indisponível/);assert.match(dashboard,/Os cartões afetados mostram/);
});
test('absence dashboard shortcut preserves month, year and branch through the records directory and employee detail',()=>{
 assert.match(source,/dashboard-open-absence-records.*recordsBranch=form\?\.elements\.branch_id\.value/);assert.match(source,/recordsDepartment=form\?\.elements\.department_id\.value/);
 assert.match(source,/new URLSearchParams\(\{month:String\(recordsMonth\),year:String\(recordsYear\),\.\.\.\(recordsBranch\?\{branch_id:recordsBranch\}:\{\}\),\.\.\.\(recordsDepartment\?\{department_id:recordsDepartment\}:\{\}\)\}\)/);
 assert.match(source,/recordsParams\.get\('branch_id'\)/);assert.match(source,/recordsParams\.get\('department_id'\)/);assert.match(source,/records-department-filter/);
 assert.match(source,/data-records-employee.*employee_id:recordsEmployeeId,month:String\(recordsMonth\),year:String\(recordsYear\),\.\.\.\(recordsBranch/);
});

test('employee directory search resets the server page and preserves filter state across rerenders',()=>{
 assert.match(source,/employeePageOffset=0;const position=e\.currentTarget\.selectionStart;clearTimeout\(e\.currentTarget\._filterTimer\)/);assert.match(source,/employeePageMove=direction/);assert.match(source,/employeeDepartment=''/);assert.match(source,/employeePageOffset\+\(d\.items\|\|\[\]\)\.length/);
});


test('maintenance expires at 08:00 Brasília, keeps the support and employee exemptions, and refreshes the PWA cache',()=>{
 const declaration=source.match(/function managementMaintenanceActive\(now=new Date\(\)\)\{[^\n]+\}/)?.[0];
 assert.ok(declaration,'função de prazo da manutenção não encontrada');
 const activeAt=(role,supportSession,instant)=>vm.runInNewContext(`(()=>{const user={role:${JSON.stringify(role)},support_session:${JSON.stringify(supportSession)}};${declaration};return managementMaintenanceActive(new Date(${JSON.stringify(instant)}))})()`);
 assert.equal(activeAt('manager',false,'2026-11-30T10:59:59Z'),true);
 assert.equal(activeAt('manager',false,'2026-11-30T11:00:00Z'),false);
 assert.equal(activeAt('manager',false,'2026-11-30T11:00:01Z'),false);
 assert.equal(activeAt('employee',false,'2026-11-30T10:00:00Z'),false);
 assert.equal(activeAt('manager',true,'2026-11-30T10:00:00Z'),false);
 assert.match(source,/if\(managementMaintenanceActive\(\)\)\{showManagementMaintenance\(\);return\}/);
 assert.match(source,/Estamos em manutenção até <strong>30\/11\/2026 às 08:00<\/strong>/);
 assert.match(source,/O serviço de registro de ponto está funcionando normalmente\. Agradecemos a compreensão\./);
 assert.match(source,/https:\/\/wa\.me\/5516988300435/);
 assert.doesNotMatch(source,/support-session-banner/);assert.match(source,/supportReturnControl=user\.support_session/);
 assert.match(styles,/maintenance-screen/);assert.match(styles,/support-session-return/);
 assert.match(index,/management-maintenance=20261130-0800-v1/);
 assert.match(serviceWorker,/certus-static-v130-management-maintenance-until-0800-20261130/);assert.match(serviceWorker,/management-maintenance=20261130-0800-v1/);
});


test('service worker precaches the exact current schedule script URL from the app shell',()=>{
 const scheduleScript=index.match(/<script src="([^"]*operacao-schedules-v2\.js[^"]*)"><\/script>/);
 assert.ok(scheduleScript,'schedule script tag not found in index');
 assert.ok(serviceWorker.includes(`'${scheduleScript[1]}'`),'service worker cache key must match the current HTML asset URL exactly');
 assert.match(serviceWorker,/VERSION='certus-static-v131-attendance-shell-sync-20261130'/);
});

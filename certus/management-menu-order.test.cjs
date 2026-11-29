const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, 'operacao.js'), 'utf8');
const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, 'operacao.css'), 'utf8');

test('Gestão mantém a ordem solicitada no menu principal em todas as empresas', () => {
  const match = source.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);
  assert.ok(match, 'não foi possível localizar a lista única do menu da Gestão');
  const keys = [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  assert.deepEqual(keys, [
    'dashboard', 'notifications', 'employees', 'records', 'requests', 'anomalies', 'users',
    'bank', 'schedules', 'calendar', 'branches', 'terminals', 'reports', 'password',
    'settings', 'subscription',
  ]);
});

test('desktop e mobile usam a mesma navegação lateral renderizada', () => {
  assert.equal((source.match(/<nav aria-label="Menu principal">/g) || []).length, 1);
  assert.match(source, /<button data-view="\$\{k\}">\$\{v\}<\/button>/);
});

test('PWA atualiza o cache para a versão nova do menu', () => {
  assert.match(index, /operacao\.js\?v=maxclean-partial-calculation-20261127/);
  assert.match(serviceWorker, /VERSION='certus-static-v107-management-dashboard-20261129'/);
  assert.match(serviceWorker, /\.\/operacao\.js\?v=maxclean-partial-calculation-20261127/);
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
 assert.match(serviceWorker,/certus-static-v107-management-dashboard-20261129/);
 assert.match(serviceWorker,/navigation-read-cache=20261129-v1/);
});

test('management dashboard uses a compact global date/org filter and reads official API sections independently',()=>{
 const start=source.indexOf("if(v==='dashboard'){"),end=source.indexOf("if(v==='employees')",start),dashboard=source.slice(start,end);
 assert.match(dashboard,/renderDashboardShell\(\)/);assert.doesNotMatch(dashboard,/apiAllEmployees\(\)|apiAllPages\('\/api\/clock-events'/);
 assert.match(source,/id=\"dashboard-global-filters\"/);assert.match(source,/name=\"from\" type=\"date\"/);assert.match(source,/name=\"to\" type=\"date\"/);assert.match(source,/name=\"branch_id\"/);assert.match(source,/name=\"department_id\"/);
 assert.match(source,/api\(dashboardQuery\('summary'\)\)/);assert.match(source,/api\(dashboardQuery\('attendance'\)\)/);assert.match(source,/epoch!==dashboardRenderEpoch/);
 assert.match(source,/NAVIGATION_READ_CACHE_PATHS/);assert.match(index,/dashboard-360=20261129-v1/);assert.match(serviceWorker,/dashboard-360=20261129-v1/);
});
test('dashboard renders only API values, reports unsupported historical roster context, and has real module shortcuts',()=>{
 assert.match(source,/historical_roster_status!=='current'/);assert.match(source,/unavailable_historical_population/);assert.match(source,/Sem dados para apuração/);
 assert.match(source,/official-export-form/);assert.match(source,/dashboardQuickAction/);assert.match(source,/data-dashboard-action/);assert.match(source,/dashboardNavigate\('reports'\)/);
 assert.match(styles,/--certus-wine:#4d0620/);assert.match(styles,/--certus-bordeaux:#850b35/);assert.match(styles,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);assert.match(styles,/@media\(max-width:760px\)/);
 assert.match(source,/header-account-popover/);assert.match(source,/account-signout/);assert.match(source,/master-return/);
});

test('dashboard preserves exact date, branch and department context when opening native detail modules',()=>{
 assert.match(source,/dashboardFilterState=dashboardFreshDefaults\(\)/);
 assert.match(source,/dash_from:state\.from,dash_to:state\.to/);
 assert.match(source,/dashboardContext\?\.from/);
 assert.match(source,/recordsContextFrom/);
 assert.match(source,/records-open-context-report/);
 assert.match(source,/reportForm\.requestSubmit\(\)/);
 assert.match(source,/employeeById\.get\(x\.employee_id\)\?\.department_id/);
});
test('employee directory uses server-side search, filters, accurate totals, paging and refreshed assets',()=>{
 const start=source.indexOf("if(v==='employees'){"),end=source.indexOf("if(v==='branches'",start),directory=source.slice(start,end);
 assert.match(directory,/api\(`\/api\/employees\?\$\{new URLSearchParams/);assert.match(directory,/total_count/);assert.match(directory,/employeePageOffset/);assert.match(directory,/employeeBranch/);assert.match(directory,/employeeDepartment/);assert.match(directory,/employeeStatus/);assert.match(directory,/d\.next_offset/);
 assert.match(source,/employeePageOffset=Math\.max/);assert.match(source,/employeePageOffset=0;load\('employees'\)/);assert.match(index,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/certus-static-v107-management-dashboard-20261129/);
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

test('employee navigation includes direct timesheet and centralized personal notifications',()=>{
 assert.match(source,/user\.role==='employee'\?\['worker','timesheet','notifications'\]\.includes\(k\)/);
 assert.match(source,/notifications:'Avisos'/);
});
test('notification center is a view of real scoped events with persistent preferences and read state',()=>{
 assert.match(source,/api\('\/api\/notifications\?limit=100&offset=0'\)/);
 assert.match(source,/api\('\/api\/notifications\/preferences'\)/);
 assert.match(source,/data-notification-read-type/);
 assert.match(source,/data-notification-preference/);
 assert.match(source,/CENTRAL DE AVISOS/);assert.match(source,/schedule_assignment:'Alterações de jornada'/);assert.match(source,/schedule_assignment:'Alterações de jornada'/);
 assert.match(source,/Regras de destinatários e permissões do sistema continuam valendo/);
 assert.match(styles,/\.notification-list>\.notification-card\{width:100%;min-width:0\}/);assert.match(styles,/\.notification-card-head\{width:100%;display:grid;grid-template-columns:minmax\(0,1fr\) auto/);assert.match(styles,/\.notification-card-head time\{margin-left:auto;white-space:nowrap;text-align:right\}/);assert.match(styles,/@media\(max-width:600px\)\{\.notification-card-head\{grid-template-columns:minmax\(0,1fr\)/);
});

test('pending offline mark review loads every authorized API page',()=>{
 assert.match(source,/apiAllPages\('\/api\/offline\/clock-events\/pending',500\)/);
 assert.match(index,/offline-review-pagination=20261128-v1/);
 assert.match(serviceWorker,/offline-review-pagination=20261128-v1/);assert.match(serviceWorker,/certus-static-v107-management-dashboard-20261129/);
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
 assert.match(serviceWorker,/certus-static-v107-management-dashboard-20261129/);
});

test('pending schedule reviews and employee schedule history load every bounded API page',()=>{
 assert.match(source,/apiAllPages\(`\/api\/employees\/\$\{encodeURIComponent\(employeeId\)\}\/schedule-assignments`,500\)/);
 assert.match(source,/apiAllPages\('\/api\/schedule-assignments\/pending',500\)/);
 assert.match(index,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/certus-static-v107-management-dashboard-20261129/);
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

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'operacao.js'), 'utf8');
const portalSource = fs.readFileSync(path.join(__dirname, 'operacao-schedules-v2.js'), 'utf8');
const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, 'operacao.css'), 'utf8');

test('Gestão mantém a ordem solicitada no menu e agrupa acessos dentro de Funcionários', () => {
  const match = source.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);
  assert.ok(match, 'não foi possível localizar a lista única do menu da Gestão');
  const keys = [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  assert.deepEqual(keys, [
    'dashboard', 'employees', 'records', 'requests', 'anomalies',
    'bank', 'schedules', 'calendar', 'branches', 'terminals', 'reports', 'password',
    'settings', 'subscription',
  ]);
});

test('desktop e mobile usam a mesma navegação lateral renderizada', () => {
  assert.equal((source.match(/<nav aria-label="Menu principal">/g) || []).length, 1);
  assert.match(source, /<button data-view="\$\{k\}">\$\{v\}<\/button>/);
});

test('PWA atualiza o cache para a versão nova do menu', () => {
  assert.match(index, /operacao-schedules-v2\.js\?v=alerta-escala-20261225-v1&legacy-regularization-20261210-v1/);
  assert.match(serviceWorker, /VERSION='certus-static-v\d+-[^']+'/);
  assert.match(serviceWorker, /\.\/operacao-schedules-v2\.js\?v=alerta-escala-20261225-v1&legacy-regularization-20261210-v1/);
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
 assert.match(serviceWorker,/certus-static-v\d+-[^']+/);
 assert.match(serviceWorker,/navigation-read-cache=20261129-v1/);
});

test('management dashboard uses a compact global date/org filter and reads official API sections independently',()=>{
 const start=source.indexOf("if(v==='dashboard'){"),end=source.indexOf("if(v==='employees')",start),dashboard=source.slice(start,end);
 assert.match(dashboard,/renderDashboardShell\(\)/);assert.doesNotMatch(dashboard,/apiAllEmployees\(\)|apiAllPages\('\/api\/clock-events'/);
 assert.match(source,/id=\"dashboard-global-filters\"/);assert.match(source,/name=\"from\" type=\"date\"/);assert.match(source,/name=\"to\" type=\"date\"/);assert.match(source,/name=\"branch_id\"/);assert.match(source,/name=\"department_id\"/);
 assert.match(source,/api\(dashboardQuery\('summary'\)\)/);assert.match(source,/api\(dashboardQuery\('attendance'\)\)/);assert.match(source,/epoch!==dashboardRenderEpoch/);
 assert.match(source,/NAVIGATION_READ_CACHE_PATHS/);assert.match(index,/dashboard-360=20261129-v4/);assert.match(serviceWorker,/dashboard-360=20261129-v4/);
});
test('dashboard renders only API values, reports unsupported historical roster context, and has real module shortcuts',()=>{
 assert.match(source,/function dashboardHours\(minutes\)\{return minutes!==null&&minutes!==undefined&&minutes!==''/);assert.match(source,/historical_roster_status!=='current'/);assert.match(source,/unavailable_historical_population/);assert.match(source,/Sem dados para apuração/);
 assert.match(source,/official-export-form/);assert.match(source,/dashboardQuickAction/);assert.match(source,/data-dashboard-action/);assert.match(source,/dashboardNavigate\('reports'\)/);
 assert.doesNotMatch(styles,/\.side nav a\.nav-order-master\{display:block;width:100\n\/\* Ordem Mestre link \*\//);assert.equal((styles.match(/\{/g)||[]).length,(styles.match(/\}/g)||[]).length,'dashboard stylesheet must remain structurally balanced');assert.match(styles,/--certus-wine:#4d0620/);assert.match(styles,/--certus-bordeaux:#7B0636/);assert.match(styles,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);assert.match(styles,/@media\(max-width:760px\)/);
 assert.match(source,/header-account-popover/);assert.match(source,/account-signout/);assert.match(source,/master-return/);
 assert.match(styles,/@media\(min-width:1001px\)/);assert.match(styles,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)!important/);assert.match(styles,/@media\(max-width:760px\), \(hover:none\) and \(pointer:coarse\)/);assert.match(styles,/\.dashboard-donut\{display:block;width:min\(122px,100%\)/);
});

test('dashboard preserves exact date, branch and department context when opening native detail modules',()=>{
 assert.match(source,/dashboardFilterState=dashboardFreshDefaults\(\)/);
 assert.match(source,/dash_from:state\.from,dash_to:state\.to/);
 assert.match(source,/dashboardContext\?\.from/);
 assert.match(source,/recordsContextFrom/);
 assert.doesNotMatch(source,/records-open-context-report/);
 assert.match(source,/form\.requestSubmit\(\)/);
 assert.match(source,/employeeById\.get\(x\.employee_id\)\?\.department_id/);
});
test('employee directory matches approved summary, filters, table layout and nested portal access',()=>{
 const start=source.indexOf("if(v==='employees'){"),end=source.indexOf("if(v==='branches'",start),directory=source.slice(start,end);
 assert.match(directory,/api\(`\/api\/employees\?\$\{new URLSearchParams/);assert.match(directory,/allEmployeeData\.items/);assert.match(directory,/employee-summary-grid/);assert.match(directory,/data-view=\"users\">Acessos e senhas/);assert.match(directory,/total_count/);assert.match(directory,/employeePageOffset/);assert.match(directory,/employeeBranch/);assert.match(directory,/employeeDepartment/);assert.match(directory,/employeeStatus/);assert.match(directory,/employeeSchedule/);assert.match(directory,/employee-schedule-filter/);assert.match(directory,/employee-clear-filters/);assert.match(directory,/employee-directory-table/);assert.match(directory,/employee-identity/);assert.match(directory,/page>=pageCount/);
 const nav=source.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);assert.ok(nav);assert.doesNotMatch(nav[1],/'users'/);
 assert.match(source,/if\(v==='users'\)\{if\(!\['company_admin','hr'\]\.includes\(user\.role\)\)/);assert.match(source,/data-reset-password/);assert.match(source,/data-edit-access/);assert.match(source,/data-link-employee/);
 assert.match(source,/employeePageOffset=Math\.max/);assert.match(source,/employeePageOffset=0;load\('employees'\)/);assert.match(index,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/employee-directory-filters=20261128-v1/);assert.match(serviceWorker,/certus-static-v\d+-[^']+/);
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
 assert.match(worker,/Regra cadastrada na escala: compensação dentro do mesmo mês/);
 assert.match(worker,/Não há acordo de banco de horas vigente registrado/);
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

test('management Overview uses the global date, branch and department filters',()=>{
 const start=source.indexOf("if(v==='dashboard'){"),end=source.indexOf("if(v==='employees')",start),dashboard=source.slice(start,end);
 assert.match(dashboard,/renderDashboardShell\(\)/);assert.match(source,/id="dashboard-global-filters"/);
 assert.match(source,/name="from" type="date"/);assert.match(source,/name="to" type="date"/);
 assert.match(source,/name="branch_id"/);assert.match(source,/name="department_id"/);
 assert.match(source,/dashboardFreshDefaults\(\)/);assert.match(source,/A data final não pode ser posterior a hoje/);
 assert.match(source,/api\(dashboardQuery\('summary'\)\)/);assert.match(source,/api\(dashboardQuery\('attendance'\)\)/);
 assert.match(source,/dashboardRenderEpoch/);assert.match(styles,/dashboard-global-filters/);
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
test('notification center uses official feed and read APIs, server filters, and no preference controls',()=>{assert.match(source,/api\(`\/api\/notifications\?\$\{params\}`\)/);assert.match(source,/api\('\/api\/notifications\?limit=6&offset=0'\)/);assert.match(source,/api\('\/api\/notifications\/read-all'/);assert.match(source,/data-notification-read-filter/);assert.match(source,/notification-center-shortcut/);assert.match(source,/notification-quick-panel/);assert.doesNotMatch(source,/data-notification-preference/);assert.match(source,/notificationGroupedList/);assert.match(styles,/notification-quick-panel/);assert.match(styles,/notification-date-group/);assert.match(styles,/notification-mark-all\[hidden\],\.notification-more\[hidden\]\{display:none!important\}/);});

test('pending offline mark review loads every authorized API page',()=>{
 assert.match(source,/apiAllPages\('\/api\/offline\/clock-events\/pending',500\)/);
 assert.match(index,/offline-review-pagination=20261128-v1/);
 assert.match(serviceWorker,/offline-review-pagination=20261128-v1/);assert.match(serviceWorker,/certus-static-v\d+-[^']+/);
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
 assert.match(serviceWorker,/certus-static-v\d+-[^']+/);
});

test('pending schedule reviews and employee schedule history load every bounded API page',()=>{
 assert.match(source,/apiAllPages\(`\/api\/employees\/\$\{encodeURIComponent\(employeeId\)\}\/schedule-assignments`,500\)/);
 assert.match(source,/apiAllPages\('\/api\/schedule-assignments\/pending',500\)/);
 assert.match(index,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/schedule-history-pagination=20261128-v1/);
 assert.match(serviceWorker,/certus-static-v\d+-[^']+/);
});

test('calendar view consumes all bounded event pages for the existing date range',()=>{
 assert.match(source,/apiAllPages\(`\/api\/management\/calendar-events\?from=\$\{from\}&to=\$\{to\}`,500\)/);
});

test('dashboard summary and attendance fail independently and discard stale results',()=>{
 assert.match(source,/summaryPromise=api\(dashboardQuery\('summary'\)\)/);assert.match(source,/attendancePromise=api\(dashboardQuery\('attendance'\)\)/);
 assert.match(source,/summaryPromise\.then/);assert.match(source,/attendancePromise\.then/);assert.match(source,/epoch!==dashboardRenderEpoch/);
 assert.match(source,/setDashboardError\('dashboard-metrics'/);assert.match(source,/setDashboardError\('dashboard-absence'/);
 assert.match(source,/Indisponível/);assert.match(source,/Sem dados para apuração/);
});
test('dashboard preserves the exact date and organization context through records and native reports',()=>{
 assert.match(source,/dash_from:state\.from,dash_to:state\.to/);assert.match(source,/recordsContextFrom=state\.from/);assert.match(source,/recordsContextTo=state\.to/);
 assert.doesNotMatch(source,/records-open-context-report/);assert.match(source,/form\.requestSubmit\(\)/);
 assert.match(source,/const requestFrom=\x60\$\{year\}/);assert.doesNotMatch(source,/const requestFrom=q\.get\('from'\)/);assert.match(source,/employeeById\.get\(x\.employee_id\)\?\.department_id/);
 assert.match(source,/recordsParams\.get\('branch_id'\)/);assert.match(source,/recordsParams\.get\('department_id'\)/);assert.match(source,/records-department-filter/);
});

test('employee directory search resets paging and preserves filter state across rerenders',()=>{
 assert.match(source,/employeePageOffset=0;const position=e\.currentTarget\.selectionStart;clearTimeout\(e\.currentTarget\._filterTimer\)/);assert.match(source,/employeePageMove=direction/);assert.match(source,/employeeDepartment=''/);assert.match(source,/first=total\?employeePageOffset\+1/);assert.match(source,/last=Math\.min\(employeePageOffset\+visibleEmployees\.length,total\)/);
});


test('maintenance gate stays through 04/12 inclusive and bypasses only employee/support contexts',()=>{
 assert.match(source,/function managementMaintenanceActive\(now=new Date\(\)\)\{if\(!user\|\|user\.role==='employee'\|\|user\.support_session===true\)return false;return now\.getTime\(\)<Date\.parse\('2026-12-05T00:00:00-03:00'\)\}/);
 assert.match(portalSource,/function managementMaintenanceActive\(\)\{if\(!user\|\|user\.role==='employee'\|\|user\.support_session===true\)return false/);
 assert.match(portalSource,/return `\$\{date\.year\}-\$\{date\.month\}-\$\{date\.day\}`<='2026-12-04'/);
 assert.match(source,/timeZone:'America\/Sao_Paulo'/);assert.match(source,/2026-12-05T00:00:00-03:00/);
 assert.match(source,/if\(managementMaintenanceActive\(\)\)\{showManagementMaintenance\(\);return\}/);
 assert.match(source,/setTimeout\(\(\)=>\{if\(user&&user\.role!=='employee'&&user\.support_session!==true&&!managementMaintenanceActive\(\)\)shell\(\)\}/);
 assert.match(source,/Estamos em manutenção até <strong>04\/12\/2026<\/strong>/);assert.match(portalSource,/Estamos em manutenção até <strong>04\/12\/2026<\/strong>/);
 assert.match(source,/O serviço de registro de ponto está funcionando normalmente\. Agradecemos a compreensão\./);
 assert.match(source,/https:\/\/wa\.me\/5516988300435/);assert.match(source,/maintenance-signout/);
 assert.doesNotMatch(source,/support-session-banner/);assert.match(source,/supportReturnControl=user\.support_session/);
 assert.match(styles,/maintenance-screen/);assert.match(styles,/support-session-return/);
 assert.match(index,/management-maintenance=20261201-0122-v2/);
 assert.match(serviceWorker,/certus-static-v\d+-.+/);assert.match(serviceWorker,/management-maintenance=20261201-0122-v2/);
});
test('maintenance cutoff is active through December 4 while support-session and employees bypass it',()=>{
 const legacy=source.match(/function managementMaintenanceActive\(now=new Date\(\)\)\{[^\n]+\}/)?.[0];assert.ok(legacy);
 const portal=portalSource.match(/function managementMaintenanceActive\(\)\{[^\n]+\}/)?.[0];assert.ok(portal);
 const legacyActive=(role,support,at)=>{const c={user:{role,support_session:support},Date};vm.runInNewContext(`${legacy};globalThis.check=managementMaintenanceActive(new Date(${JSON.stringify(at)}));`,c);return c.check};
 for(const at of ['2026-12-01T12:00:00-03:00','2026-12-04T23:59:59-03:00'])assert.equal(legacyActive('manager',false,at),true);
 assert.equal(legacyActive('manager',false,'2026-12-05T00:00:00-03:00'),false);assert.equal(legacyActive('manager',true,'2026-12-04T12:00:00-03:00'),false);assert.equal(legacyActive('employee',false,'2026-12-04T12:00:00-03:00'),false);
 const portalActive=(role,support,at)=>{class FixedDate extends Date{constructor(...args){super(...(args.length?args:[at]))}static now(){return new Date(at).getTime()}}const c={user:{role,support_session:support},Date:FixedDate,Intl};return vm.runInNewContext(`${portal};managementMaintenanceActive()`,c)};
 for(const at of ['2026-12-01T12:00:00-03:00','2026-12-04T23:59:59-03:00'])assert.equal(portalActive('manager',false,at),true);
 assert.equal(portalActive('manager',false,'2026-12-05T00:00:00-03:00'),false);assert.equal(portalActive('manager',true,'2026-12-04T12:00:00-03:00'),false);assert.equal(portalActive('employee',false,'2026-12-04T12:00:00-03:00'),false);
});

test('Empresa Exemplo: telas enxutas preservam cálculo real e só oferecem fechamento no último dia do mês',()=>{
  assert.doesNotMatch(portalSource,/Diagnóstico matemático detalhado|records-math-diagnostic card/);
  assert.match(portalSource,/closureDueToday=year===Number\(localToday\.slice\(0,4\)\)&&month===Number\(localToday\.slice\(5,7\)\)&&localToday===closureMonthEnd/);
  assert.match(portalSource,/closureHistoricalMonth=closureMonthEnd<localToday/);
  assert.match(portalSource,/closurePanel=\(closureDueToday\|\|closureHistoricalMonth\)\?/);
  assert.match(portalSource,/closureDialog=\(closureDueToday\|\|closureHistoricalMonth\)\?/);
  assert.doesNotMatch(portalSource,/Dados de formalização da atribuição|schedule-assignment-details/);
  assert.match(portalSource,/companyCapability\('legacy_schedule_regularization'\)&&assignmentCanWrite\?`<section class=\"card schedule-legacy-regularization\"/);assert.match(portalSource,/schedule-assignments\/legacy-regularization\/preview/);assert.match(portalSource,/schedule-assignments\/legacy-regularization\/apply/);
  assert.match(portalSource,/schedule-history-details/);
  const assignmentStart=portalSource.indexOf("$('#schedule-assignment-form')?.addEventListener('submit'");
  const assignmentEnd=portalSource.indexOf("$('#schedule-pending-list')?.addEventListener",assignmentStart);
  const assignmentHandler=portalSource.slice(assignmentStart,assignmentEnd);
  assert.match(assignmentHandler,/legal_basis:null,audit_note:'Atribuição registrada pela gestão na tela de Jornadas\.'/);
  assert.doesNotMatch(assignmentHandler,/elements\.(?:legal_basis|audit_note)/);
  assert.match(portalSource,/\['dashboard','employees','records','requests','anomalies','bank','schedules','calendar','branches','terminals','reports','password','settings'/);
  const bankStart=portalSource.indexOf("if(v==='bank')"),bankEnd=portalSource.indexOf("if(v==='password')",bankStart),bank=portalSource.slice(bankStart,bankEnd);
  assert.ok(bankStart>=0&&bankEnd>bankStart,'Banco de horas deve continuar sendo uma tela independente');
  assert.match(bank,/id="bank-filter"/);
  for(const filter of ['month','year','employee_id','branch_id','department_id'])assert.match(bank,new RegExp(`name="${filter}"`));
  for(const label of ['Saldo de meses anteriores','Créditos do mês','Débitos do mês','Horas já quitadas no mês','Saldo acumulado disponível'])assert.ok(bank.includes(label));
  assert.match(bank,/bank_settled_month_minutes/);assert.match(bank,/Quitar tudo/);assert.match(bank,/Últimas baixas/);
  assert.doesNotMatch(bank,/Instrumentos de compensação|bank-instruments-title-only|Reconciliar extrato|bank-reconcile-selected/);
  assert.match(bank,/data-bank-settlement-reverse/);assert.match(bank,/bank\.bank_balance_minutes|selected\.bank_balance_minutes/);
  const settingsStart=portalSource.indexOf("if(v==='settings')"),settingsEnd=portalSource.indexOf("if(v==='reports'",settingsStart),settings=portalSource.slice(settingsStart,settingsEnd);
  assert.ok(settingsStart>=0&&settingsEnd>settingsStart);
  assert.doesNotMatch(settings,/renderLaborCatalogSettings\(\)/);
  assert.match(index,/schedule-assignment-cleanup=20261206-v1&bank-settlement-ui=20261206-v1/);
  const cacheVersion=serviceWorker.match(/VERSION='certus-static-v(\d+)-[^']+'/);assert.ok(cacheVersion&&Number(cacheVersion[1])>=178,'Cache must retain or advance the customer-help release');assert.match(index,/homologation-ui=20261207-v1/);
  assert.match(serviceWorker,/operacao-schedules-v2\.js\?v=alerta-escala-20261225-v1&legacy-regularization-20261210-v1[^']*schedule-assignment-cleanup=20261206-v1&bank-settlement-ui=20261206-v1/);
});

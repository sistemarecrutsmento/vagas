'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = __dirname;
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const styles = ['operacao.css', 'operacao-mobile.css', 'login-premium.css', 'login-support.css', 'management-visual-polish.css', 'management-adjustments-polish.css', 'management-employees-polish.css', 'records-reform.css'];
const markup = `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<div class="layout management-layout"><aside class="side" id="company-sidebar"><div class="side-heading"><div class="brand"><img class="brand-logo" alt="Certus"></div><button class="close-menu" id="close-menu" aria-label="Fechar menu">×</button></div><div class="org"><small>EMPRESA</small><b>MaxClean soluções em limpeza e higiene Ltda</b></div><nav aria-label="Menu principal">
<button data-view="dashboard">Visão geral</button><button data-view="employees">Funcionários</button><button data-view="records">Registros de ponto</button><button data-view="requests">Ajustes</button><button data-view="anomalies">Inconsistências diárias</button><button data-view="bank">Banco de horas</button><button data-view="schedules">Jornadas</button><button data-view="calendar">Calendário e eventos</button><button data-view="branches">Filiais</button><button data-view="terminals">Terminais e dispositivos</button><button data-view="reports">Relatórios e exportações</button><button data-view="password">Segurança</button><button data-view="settings">Configurações</button><button data-view="subscription">Assinatura</button></nav><div class="side-bottom"><button class="logout">Sair da conta</button></div></aside><button class="nav-scrim" hidden aria-label="Fechar menu"></button>
<main class="main"><header><button id="menu-toggle" class="menu-toggle" aria-label="Abrir menu" aria-expanded="false"><span></span><span></span><span></span></button><div class="page-heading"><small id="crumb">MaxClean soluções em limpeza e higiene Ltda</small><h1>Visão geral</h1></div><div class="header-account-actions"><button class="header-notification-button" aria-label="Notificações"><svg class="dashboard-inline-icon" viewBox="0 0 24 24"><path d="M12 4v16"/></svg></button><button class="support-session-return">Voltar ao Master</button><details class="header-account-menu"><summary><span id="identity">Suporte Certus · Administrador titular</span><span class="header-account-avatar">SC</span><span class="header-account-chevron">⌄</span></summary></details></div></header><section id="content"><h2>Conteúdo do portal</h2></section></main></div></body></html>`;
async function makePage(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(markup, { waitUntil: 'domcontentloaded' });
  for (const name of styles) await page.addStyleTag({ content: read(name) });
  return page;
}
test('Gestão visual: cabeçalho/login, menu sem contorno branco e ícones próprios em mobile e desktop', async (t) => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const desktop = await makePage(browser, 1365, 900);
  const desktopHeader = await desktop.locator('.main>header').evaluate(el => getComputedStyle(el).backgroundImage);
  const desktopSide = await desktop.locator('.side').evaluate(el => getComputedStyle(el).backgroundImage);
  assert.match(desktopHeader, /radial-gradient/);
  assert.match(desktopSide, /linear-gradient/);
  for (const view of ['dashboard','employees','records','requests','anomalies','bank','schedules','calendar','branches','terminals','reports','password','settings','subscription']) {
    const icon = await desktop.locator(`.side nav button[data-view="${view}"]`).evaluate(el => getComputedStyle(el, '::before').maskImage);
    assert.match(icon, /data:image\/svg\+xml/, `missing vector for ${view}`);
  }
  const recordsMask = await desktop.locator('[data-view="records"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  const terminalMask = await desktop.locator('[data-view="terminals"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  assert.notEqual(recordsMask, terminalMask, 'records and terminals must not share a fingerprint icon');
  const requestsMask = await desktop.locator('[data-view="requests"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  const anomalyMask = await desktop.locator('[data-view="anomalies"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  assert.notEqual(requestsMask, anomalyMask, 'adjustments should use a checked square, not the warning triangle');
  const securityMask = await desktop.locator('[data-view="password"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  const settingsMask = await desktop.locator('[data-view="settings"]').evaluate(el => getComputedStyle(el, '::before').maskImage);
  assert.notEqual(securityMask, settingsMask, 'security lock and settings gear must be distinct');
  const mobile = await makePage(browser, 390, 844);
  assert.equal(await mobile.locator('#menu-toggle').evaluate(el => getComputedStyle(el).display), 'flex');
  for (const selector of ['#menu-toggle', '#close-menu']) {
    const button = await mobile.locator(selector).evaluate(el => { const s = getComputedStyle(el); return { border: s.borderTopWidth, background: s.backgroundColor, color: s.color }; });
    assert.equal(button.border, '0px', `${selector} should not have the white outline`);
    assert.notEqual(button.background, 'rgb(255, 255, 255)', `${selector} should not be a white tile`);
    assert.notEqual(button.color, 'rgb(255, 255, 255)');
  }
  await mobile.locator('#menu-toggle').evaluate(el => { el.setAttribute('aria-expanded','true'); document.querySelector('.side').classList.add('open'); });
  assert.equal(await mobile.locator('.side').evaluate(el => el.classList.contains('open')), true, 'drawer open state is represented by the open class');
  assert.equal(await mobile.locator('#menu-toggle').getAttribute('aria-expanded'), 'true');
  assert.equal(await mobile.locator('#menu-toggle span').count(), 3);
  const index = read('index.html');
  const sw = read('service-worker.js');
  assert.match(index, /management-visual-polish\.css\?v=20261129-pro-header-icons-v1/);
  assert.match(sw, /management-visual-polish\.css\?v=20261129-pro-header-icons-v1/);
  assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
  const app = read('operacao.js');
  assert.match(app, /finger:'<path d="M3 19 C3 10\.5 7 4 12 4 C17 4 21 10\.5 21 19"\/><path d="M5\.5 19 C5\.5 12 8\.2 7 12 7 C15\.8 7 18\.5 12 18\.5 19"/);
  const fingerSvg = read('login-fingerprint.svg');
  assert.equal((fingerSvg.match(/<path /g) || []).length, 4);
  assert.doesNotMatch(fingerSvg, /c0\s*2\.|c0\s*3\.|c0\s*4\./i, 'no long lower fingerprint scribbles');
  const recordsIcon = await desktop.locator('[data-view="records"]').evaluate(el => { const s = getComputedStyle(el, '::before'); return [s.maskImage, s.webkitMaskImage].map(x => decodeURIComponent(x)).join(' '); });
  assert.match(recordsIcon, /M3 19 C3 10\.5/);
  assert.equal((recordsIcon.match(/<path /g) || []).length, 8, 'two browser mask properties each carry the same four ridges');
  assert.equal((recordsIcon.match(/M3 19 C3 10\.5/g) || []).length, 2, 'standard and WebKit masks both use the top-half fingerprint');
  assert.doesNotMatch(recordsIcon, /c0%202\./i);
  assert.match(index, /management-adjustments-polish\.css\?v=20261129-pro-adjustments-v1/);
  assert.match(sw, /management-adjustments-polish\.css\?v=20261129-pro-adjustments-v1/);
  assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
  assert.match(app, /requestCounts=d\.items\.reduce/);
  assert.match(app, /request-summary-grid/);
  assert.ok(app.includes("request-status ${{approved:'approved'"), 'status values are rendered as explicit visual chips');
  const adjustmentPage = await makePage(browser, 1280, 900);
  await adjustmentPage.locator('#content').evaluate(el => { el.innerHTML = `<article class="card"><h2>Solicitações de ajuste</h2><p>Decisões são registradas em trilha de auditoria; a marcação original é preservada.</p></article><section class="request-summary-grid">${['total','pending','approved','rejected','reviewing'].map((status,i)=>`<article class="request-summary-card ${status}"><span class="request-summary-icon">✓</span><span class="request-summary-copy"><span>${status}</span><strong>${i}</strong></span></article>`).join('')}</section><div class="filter-row"><input id="requests-search"><select id="requests-status"><option>Todos</option></select><label>De <input type="date"></label><label>Até <input type="date"></label><span class="muted">12 de 12 solicitações</span></div><div class="table-wrap"><table><thead><tr>${Array.from({length:7},(_,i)=>`<th>Coluna ${i}</th>`).join('')}</tr></thead><tbody><tr><td>Funcionário</td><td>Tipo</td><td>Data</td><td>Justificativa</td><td>Anexo</td><td><span class="request-status approved">Aprovado</span></td><td><button class="small">Ver</button></td></tr></tbody></table></div>`; });
  assert.equal(await adjustmentPage.locator('.request-summary-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 5, 'summary uses five balanced cards on desktop');
  assert.match(await adjustmentPage.locator('.table-wrap th').first().evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient/);
  assert.match(await adjustmentPage.locator('.request-status.approved').evaluate(el => getComputedStyle(el).backgroundColor), /rgb/);
  await adjustmentPage.setViewportSize({ width: 390, height: 844 });
  assert.equal(await adjustmentPage.locator('.request-summary-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1, 'very narrow phones use a single comfortable card column');
  await adjustmentPage.setViewportSize({ width: 500, height: 844 });
  assert.equal(await adjustmentPage.locator('.request-summary-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 2, 'mobile summary uses two readable columns');
  assert.equal(await adjustmentPage.locator('.filter-row #requests-search').evaluate(el => getComputedStyle(el).gridColumn), '1 / -1', 'search spans the filter width on mobile');
  assert.equal(await adjustmentPage.locator('.table-wrap').evaluate(el => el.scrollWidth > el.clientWidth), true, 'wide table scrolls inside its own container');
  assert.equal(await adjustmentPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'mobile page does not expand the viewport');
  await adjustmentPage.close();
  await desktop.close(); await mobile.close();
});

function employeeDirectoryFixture(){return `<section class="employee-page-intro"><div class="employee-intro-icon">♙</div><div class="employee-intro-copy"><span class="employee-eyebrow">GESTÃO DE PESSOAS</span><h2>Funcionários</h2><p>Gerencie os colaboradores, seus vínculos e os acessos ao portal.</p></div><div class="employee-intro-actions"><button class="secondary employee-access-link">Acessos e senhas</button><button class="primary">＋ Cadastrar funcionário</button></div></section><section class="employee-summary-grid">${['total','active','inactive','portal'].map(x=>`<article class="employee-summary-card ${x}"><span class="employee-summary-icon">✓</span><span><small>${x}</small><strong>120</strong></span></article>`).join('')}</section><section class="employee-filter-panel"><label class="employee-search-field"><input id="employee-search" type="search" placeholder="Buscar por nome, matrícula ou cargo"></label><div class="employee-filter-selects">${['Filial','Departamento','Jornada','Status'].map(x=>`<select><option>Todos ${x}</option></select>`).join('')}</div><div class="employee-filter-summary"><span>120 funcionários encontrados</span><button>Limpar filtros</button></div></section><section class="employee-table-card"><div class="table-wrap employee-directory-table"><table><thead><tr>${['Funcionário','Filial','Departamento','Jornada','Status','Acesso ao portal','Ações'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody><tr><td><div class="employee-identity"><span class="employee-avatar">JC</span><span class="employee-identity-copy"><strong>Januário Cirillo Júnior</strong><small>00001 · Assistente</small></span></div></td><td>Filial</td><td>Operacional</td><td><span class="employee-schedule-name">6×1 · 44h semanais</span><button class="employee-schedule-link">Ver vigências</button></td><td><span class="employee-status-chip active">Ativo</span></td><td><span class="employee-portal-chip available">Ativo</span></td><td><details class="employee-row-menu"><summary aria-label="Ações">•••</summary></details></td></tr></tbody></table></div></section>`;}
test('Funcionários integram acessos/senhas e mantêm o painel responsivo',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const source=read('operacao.js'),index=read('index.html'),sw=read('service-worker.js');
 assert.match(source,/employeeCounts=\{total:Number\(allEmployeeData\.total_count\|\|allEmployees\.length\),active:allEmployees\.filter/);
 assert.match(source,/data-view="users">Acessos e senhas/);
 assert.match(source,/if\(v==='users'\)\{if\(!\['company_admin','hr'\]\.includes\(user\.role\)\)/);
 assert.match(source,/data-reset-password/);assert.match(source,/data-edit-access/);assert.match(source,/data-link-employee/);
 const managementNav=source.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);assert.ok(managementNav);assert.doesNotMatch(managementNav[1],/'users'/,'Acessos não deve permanecer no menu lateral');
 assert.match(index,/management-employees-polish\.css\?v=20261129-pro-employees-v2/);
 assert.match(sw,/management-employees-polish\.css\?v=20261129-pro-employees-v2/);
 assert.ok(Number(sw.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
 assert.match(index,/records-reform\.css\?v=records-reform-20261130-v4/);assert.match(sw,/records-reform\.css\?v=records-reform-20261130-v4/);
 const p=await makePage(browser,1365,900);await p.locator('#content').evaluate((el,html)=>{el.innerHTML=html;},employeeDirectoryFixture());
 assert.equal(await p.locator('.employee-summary-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4);
 assert.equal(await p.locator('.employee-directory-table th').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(250, 247, 248)');
 assert.match(await p.locator('.employee-status-chip.active').evaluate(el=>getComputedStyle(el).backgroundColor),/rgb/);
 assert.equal(await p.locator('.employee-directory-table th').count(),7);
 await p.setViewportSize({width:430,height:900});
 assert.equal(await p.locator('.employee-summary-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
 assert.equal(await p.locator('.employee-filter-selects').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
 assert.equal(await p.locator('.employee-directory-table').evaluate(el=>el.scrollWidth>el.clientWidth),true);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'the page itself must not grow wider than the mobile viewport');
 await p.close();
 const narrow=await makePage(browser,375,812);await narrow.locator('#content').evaluate((el,html)=>{el.innerHTML=html;},employeeDirectoryFixture());
 assert.equal(await narrow.locator('.employee-summary-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
 assert.equal(await narrow.locator('.employee-filter-selects').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
 assert.equal(await narrow.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await narrow.close();
});


test('individual records page keeps details and monthly closure in the right rail, then stacks on mobile',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await makePage(browser,1440,900);
 await page.locator('#content').evaluate(el=>{el.innerHTML=`<section class="records-page"><header class="records-heading"><button>← Colaboradores</button><div class="records-heading-identity"><h2>Colaborador</h2><p>Matrícula · Cargo · Filial</p><div class="records-contract-meta"><span><small>Jornada contratual</small><strong>Conforme jornada</strong></span><span><small>Carga horária semanal</small><strong>44 h/semana</strong></span></div></div></header><div class="records-layout"><div class="records-table-area"><div class="table-wrap"><table class="records-calendar"><thead><tr>${Array.from({length:8},()=>'<th>Coluna</th>').join('')}</tr></thead><tbody><tr><td><span class="records-balance-value positive">+01h</span></td></tr></tbody></table></div><div class="records-totals"><div class="timesheet-period-total">${Array.from({length:20},()=>'<div><small>Total</small><strong>00h</strong></div>').join('')}</div></div><details class="records-audit"><summary>Histórico de Auditoria</summary></details></div><div class="records-sidebar-stack"><aside class="records-day-panel"><h3>Detalhes do Dia</h3></aside><section class="records-closure-card"><h3>Fechamento mensal do espelho</h3><span class="records-closure-status open">Em aberto</span><button class="primary">Fechar espelho de ponto</button></section></div></div><dialog class="dialog records-closure-dialog"><form class="card dialog-card records-closure-dialog-card"><label class="records-closure-reason-label">Justificativa<textarea required minlength="8"></textarea></label><div class="records-closure-dialog-actions"><button>Cancelar</button><button class="primary">Confirmar</button></div></form></dialog></section>`});
 assert.equal(await page.locator('.records-layout').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);
 assert.equal(await page.locator('.records-sidebar-stack').locator('> *').count(),2);
 assert.equal(await page.locator('.records-table-area .table-wrap').evaluate(el=>el.scrollWidth>el.clientWidth),true);
 assert.equal(await page.locator('.records-closure-card button').count(),1);
 assert.equal(await page.locator('.records-closure-reason-label textarea').getAttribute('minlength'),'8');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('.records-layout').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
 assert.equal(await page.locator('.records-sidebar-stack').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.close();
});

test('monthly closure close/reopen confirmation uses fictional data, validates reasons and calls existing audited endpoints',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const source=read('operacao.js'),start=source.indexOf("const closureCard=$('#records-closure-card')"),end=source.indexOf("$$('[data-records-day]')",start);
 assert.ok(start>=0&&end>start,'monthly closure controller exists and is extractable for isolated UI testing');
 const controller=source.slice(start,end);
 const mockPage=async initial=>{
  const p=await browser.newPage({viewport:{width:900,height:800}});
  await p.setContent(`<main id="content"><section class="records-page"><div class="records-layout"><div class="records-table-area"><table class="records-calendar"><tr><td>Teste fictício</td></tr></table></div><div class="records-sidebar-stack"><aside class="records-day-panel"><h3>Detalhes do Dia</h3></aside><section class="records-closure-card" id="records-closure-card" data-employee="employee-fixture-1" data-year="2026" data-month="11"><header class="records-closure-heading"><h3>Fechamento mensal do espelho</h3></header><div id="records-closure-content" class="records-closure-content" aria-live="polite"><p>Consultando…</p></div><p class="records-closure-audit-note">O fechamento e a reabertura ficam registrados no histórico de auditoria.</p></section></div></div><dialog id="records-closure-dialog"><form method="dialog" id="records-closure-confirm-form"><button type="button" id="records-closure-dialog-x">×</button><span id="records-closure-dialog-eyebrow"></span><h2 id="records-closure-dialog-title"></h2><p id="records-closure-dialog-lead"></p><div id="records-closure-facts"></div><label>Justificativa obrigatória<textarea id="records-closure-reason" name="reason" minlength="8" maxlength="2000" required></textarea></label><p id="records-closure-dialog-error" role="alert" hidden></p><button type="button" id="records-closure-cancel">Cancelar</button><button type="submit" id="records-closure-confirm">Confirmar</button></form></dialog></section></main>`);
  await p.evaluate(initial=>{
   window.mockState=initial;window.mockCalls=[];window.reloadViews=[];
   window.api=async(path,opts={})=>{window.mockCalls.push({path,opts});if(opts.method==='POST'){const body=JSON.parse(opts.body||'{}');if(path.endsWith('/close'))window.mockState={closed:true,item:{reason:body.reason,created_at:'2026-11-29T12:00:00Z',actor_name:'Gestora fictícia'}};if(path.endsWith('/reopen'))window.mockState={closed:false};return{ok:true}}return window.mockState};
   window.apiAllClockAnomalies=async(path)=>{window.anomalyPath=path;return{items:[{employee_id:'employee-fixture-1',work_date:'2026-11-03'},{employee_id:'employee-fixture-1',work_date:'2026-11-28'},{employee_id:'other-employee',work_date:'2026-11-28'},{employee_id:'employee-fixture-1',work_date:'2026-12-01'}]}};
   window.esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));window.dashboardIcon=()=>'<svg aria-hidden="true"></svg>';window.formatDateTime=v=>String(v);window.recordsReport={item:{employeeName:'Colaboradora Fictícia'}};window.user={company:{timezone:'America/Sao_Paulo'}};window.message=()=>{};window.load=async view=>{window.reloadViews.push(view)};
   window.$=s=>document.querySelector(s);window.$$=s=>[...document.querySelectorAll(s)];
  },initial);
  await p.addScriptTag({content:controller});
  await p.waitForFunction(()=>document.querySelector('#records-closure-content')?.querySelector('.records-closure-status,.records-closure-inline-error'));
  return p;
 };
 const openPage=await mockPage({closed:false});
 assert.match(await openPage.locator('#records-closure-content').innerText(),/Em aberto/);
 assert.match(await openPage.locator('#records-closure-content').innerText(),/2 pendentes/);
 const anomalyPath=await openPage.evaluate(()=>window.anomalyPath),anomalyParams=new URLSearchParams(anomalyPath.split('?')[1]);assert.equal(anomalyParams.get('from'),'2026-11-01','count starts at the competence boundary');assert.ok(anomalyParams.get('to')>='2026-11-01'&&anomalyParams.get('to')<='2026-11-30','count covers all elapsed days of the whole competence, not the display-filter range');
 await openPage.locator('[data-closure-action="close"]').click();
 assert.equal(await openPage.locator('#records-closure-dialog').evaluate(el=>el.open),true);
 assert.match(await openPage.locator('#records-closure-facts').innerText(),/Colaboradora Fictícia/);
 assert.match(await openPage.locator('#records-closure-facts').innerText(),/novembro de 2026/i);
 await openPage.locator('#records-closure-reason').fill('x');await openPage.locator('#records-closure-confirm').click();
 assert.equal(await openPage.evaluate(()=>window.mockCalls.filter(x=>x.opts.method==='POST').length),0,'invalid short reason must not reach the endpoint');
 await openPage.locator('#records-closure-reason').fill('Encerramento fictício após conferência mensal');await openPage.locator('#records-closure-confirm').click();
 await openPage.waitForFunction(()=>window.mockCalls.some(x=>x.opts.method==='POST'));
 const closeCall=await openPage.evaluate(()=>window.mockCalls.find(x=>x.opts.method==='POST'));
 assert.match(closeCall.path,/employee-fixture-1\/close$/);assert.equal(JSON.parse(closeCall.opts.body).year,2026);assert.equal(JSON.parse(closeCall.opts.body).month,11);assert.equal(JSON.parse(closeCall.opts.body).reason,'Encerramento fictício após conferência mensal');
 assert.deepEqual(await openPage.evaluate(()=>window.reloadViews),['records'],'successful closure reloads the currently open report to refresh status');
 await openPage.close();
 const closedPage=await mockPage({closed:true,item:{created_at:'2026-11-29T12:00:00Z',actor_name:'Gestora fictícia',reason:'Fechamento de teste'}});
 const closedText=await closedPage.locator('#records-closure-content').innerText();assert.match(closedText,/Fechado/);assert.match(closedText,/Gestora fictícia/);assert.match(closedText,/Consultar justificativa/);
 await closedPage.locator('[data-closure-action="reopen"]').click();assert.match(await closedPage.locator('#records-closure-dialog-title').innerText(),/reabertura/i);
 await closedPage.locator('#records-closure-reason').fill('Reabertura fictícia para correção de teste');await closedPage.locator('#records-closure-confirm').click();
 await closedPage.waitForFunction(()=>window.mockCalls.some(x=>x.opts.method==='POST'));
 const reopenCall=await closedPage.evaluate(()=>window.mockCalls.find(x=>x.opts.method==='POST'));
 assert.match(reopenCall.path,/employee-fixture-1\/reopen$/);assert.equal(JSON.parse(reopenCall.opts.body).reason,'Reabertura fictícia para correção de teste');
 assert.deepEqual(await closedPage.evaluate(()=>window.reloadViews),['records']);await closedPage.close();
});

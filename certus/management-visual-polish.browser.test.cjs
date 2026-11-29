'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = __dirname;
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const styles = ['operacao.css', 'operacao-mobile.css', 'login-premium.css', 'login-support.css', 'management-visual-polish.css'];
const markup = `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<div class="layout management-layout"><aside class="side" id="company-sidebar"><div class="side-heading"><div class="brand"><img class="brand-logo" alt="Certus"></div><button class="close-menu" id="close-menu" aria-label="Fechar menu">×</button></div><div class="org"><small>EMPRESA</small><b>MaxClean soluções em limpeza e higiene Ltda</b></div><nav aria-label="Menu principal">
<button data-view="dashboard">Visão geral</button><button data-view="employees">Funcionários</button><button data-view="records">Registros de ponto</button><button data-view="requests">Ajustes</button><button data-view="anomalies">Inconsistências diárias</button><button data-view="users">Acessos de funcionários</button><button data-view="bank">Banco de horas</button><button data-view="schedules">Jornadas</button><button data-view="calendar">Calendário e eventos</button><button data-view="branches">Filiais</button><button data-view="terminals">Terminais e dispositivos</button><button data-view="reports">Relatórios e exportações</button><button data-view="password">Segurança</button><button data-view="settings">Configurações</button><button data-view="subscription">Assinatura</button></nav><div class="side-bottom"><button class="logout">Sair da conta</button></div></aside><button class="nav-scrim" hidden aria-label="Fechar menu"></button>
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
  for (const view of ['dashboard','employees','records','requests','anomalies','users','bank','schedules','calendar','branches','terminals','reports','password','settings','subscription']) {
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
  assert.match(sw, /certus-static-v115-management-fingerprint-arches-20261129/);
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
  await desktop.close(); await mobile.close();
});

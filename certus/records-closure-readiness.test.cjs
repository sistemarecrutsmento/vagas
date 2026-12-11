'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chromium } = require('playwright');

const root = __dirname;
const source = fs.readFileSync(path.join(root, 'operacao-schedules-v2.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const reformCss = fs.readFileSync(path.join(root, 'records-reform.css'), 'utf8');
const operationCss = fs.readFileSync(path.join(root, 'operacao.css'), 'utf8');
const mobileCss = fs.readFileSync(path.join(root, 'operacao-mobile.css'), 'utf8');

function loadSnapshotInspector() {
  const start = source.indexOf('function inspectRecordsClosureSnapshot(');
  const end = source.indexOf('const refreshRecordsClosure=async()=>', start);
  assert.notEqual(start, -1, 'the closure-safety inspector is present');
  assert.notEqual(end, -1, 'the inspector remains independent from rendering/network code');
  return vm.runInNewContext(`${source.slice(start, end)}\ninspectRecordsClosureSnapshot`);
}

function loadClosureBlockerLabel() {
  const marker='closureBlockerLabel=';
  const start = source.indexOf(marker);
  const end = source.indexOf(';function inspectRecordsClosureSnapshot', start);
  assert.notEqual(start, -1, 'the closure blocker formatter is present');
  assert.notEqual(end, -1, 'the blocker formatter remains isolated from rendering/network code');
  return vm.runInNewContext(`(${source.slice(start + marker.length, end)})`);
}

const formatClosureBlocker = loadClosureBlockerLabel();
const inspect = loadSnapshotInspector();
const validOpenState = { closed: false };
const preview = (readiness, closed = false) => ({ item: { closed, ...(readiness === undefined ? {} : { readiness }) } });

// Deterministic response fixtures: no network, account, company, or real competence is used.
test('dated closure blockers show the employee-relevant day and why bank balance is unknown',()=>{
 const text=formatClosureBlocker({code:'bank_balance_unknown',count:1,items:[{date:null,reason_codes:['opening_or_calculated_bank_balance_unknown']}]});
 assert.match(text,/O saldo do banco é desconhecido, não zero/);assert.match(text,/saldo anterior ou calculado desconhecido/);
 const day=formatClosureBlocker({code:'daily_bank_balance_incomplete',count:1,items:[{date:'2026-11-12',reason_codes:['incomplete_day_not_classified_for_overtime','scheduled_break_missing_marks']}]});assert.match(day,/2026-11-12/);assert.match(day,/dia incompleto/);assert.match(day,/faltam as marcações do intervalo/);
});

test('missing readiness fails closed on the initial snapshot', () => {
  const result = inspect(validOpenState, preview(undefined));
  assert.equal(result.consistent, true);
  assert.equal(result.readinessValid, false);
  assert.equal(result.canClose, false);
});

test('malformed/incomplete readiness fails closed', () => {
  for (const readiness of [null, [], { ready: 'true', blockers: [] }, { ready: true }, { ready: true, blockers: 'none' }, { ready: true, blockers: ['pending'] }]) {
    const result = inspect(validOpenState, preview(readiness));
    assert.equal(result.consistent, true);
    assert.equal(result.canClose, false);
  }
});

test('ready=false blocks; ready=true with complete empty blockers permits closure', () => {
  const blocked = inspect(validOpenState, preview({ ready: false, revision: 'b'.repeat(64), blockers: ['pending mark'] }));
  assert.equal(blocked.readinessValid, true);
  assert.equal(blocked.canClose, false);

  const ready = inspect(validOpenState, preview({ ready: true, revision: 'a'.repeat(64), blockers: [] }));
  assert.equal(ready.readinessValid, true);
  assert.equal(ready.canClose, true);
});

test('state.closed and preview.item.closed divergence is inconsistent and cannot offer operations', () => {
  for (const [stateClosed, previewClosed] of [[false, true], [true, false]]) {
    const result = inspect({ closed: stateClosed }, preview({ ready: true, blockers: [] }, previewClosed));
    assert.equal(result.consistent, false);
    assert.equal(result.canClose, false);
  }
  assert.equal(inspect({}, preview({ ready: true, blockers: [] })).consistent, false);
  assert.equal(inspect(validOpenState, { item: { readiness: { ready: true, blockers: [] } } }).consistent, false);
});

test('a consistent closed state does not require close-readiness to retain existing reopen behavior', () => {
  const result = inspect({ closed: true }, preview(undefined, true));
  assert.equal(result.consistent, true);
  assert.equal(result.closed, true);
  assert.equal(result.canClose, false);
});

test('rendering fails closed and fresh confirmation rechecks both state and preview endpoints', () => {
  assert.match(source, /serverBlocked=!snapshot\.canClose\|\|state\.can_close===false\|\|state\.close_allowed===false/);
  assert.match(source, /if\(!snapshot\.consistent\)\{closureCurrent=null/);
  assert.match(source, /if\(closureCurrent\.closed!==false\|\|closureCurrent\.closureCanClose!==true\)/);
  assert.match(source, /Promise\.all\(\[api\(`\/api\/management\/employee-timesheet\/\$\{encodeURIComponent\(employee\)\}\/closure\?year=\$\{year\}&month=\$\{month\}`\),api\(`\/api\/management\/employee-timesheet\/\$\{encodeURIComponent\(employee\)\}\/closure\/preview\?year=\$\{year\}&month=\$\{month\}`\)\]\)/);
  assert.match(source, /!fresh\.consistent\|\|fresh\.closed!==false\|\|!fresh\.canClose\|\|!fresh\.readiness\?\.revision\|\|fresh\.readiness\.revision!==closureCurrent\.expectedRevision/);assert.match(source,/expected_revision:closureCurrent\.expectedRevision/);
});

test('fictional closure-card fixture fits desktop and mobile viewports without horizontal overflow', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const card = `<meta name="viewport" content="width=device-width, initial-scale=1"><style>${operationCss}\n${mobileCss}\n${reformCss}</style><main class="main" style="max-width:100%;min-width:0"><section class="records-closure-card" id="records-closure-card"><header class="records-closure-heading"><h3>Fechamento mensal do espelho</h3></header><div class="records-closure-content"><div class="records-closure-competence"><span>Competência</span><strong>novembro de 2026</strong></div><div class="records-closure-state-row"><span>Situação</span><span class="records-closure-status open">Em aberto</span></div><div class="records-closure-readiness blocked" role="status">Prévia incompleta ou inválida: fechamento bloqueado até reconsulta.</div><p class="records-closure-blocked-note">A resposta da prévia está incompleta ou inválida; nenhuma tentativa de fechamento será permitida.</p><div class="records-closure-actions"><button disabled>Fechar espelho de ponto</button></div></div></section></main>`;
  await page.setContent(card);
  for (const viewport of [{ width: 1280, height: 900 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(viewport);
    const geometry = await page.evaluate(() => {
      const cardRect = document.querySelector('#records-closure-card').getBoundingClientRect();
      const button = document.querySelector('.records-closure-actions button').getBoundingClientRect();
      return { viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth, cardRight: cardRect.right, buttonRight: button.right, buttonDisabled: document.querySelector('.records-closure-actions button').disabled };
    });
    assert.ok(geometry.scrollWidth <= geometry.viewport, `no horizontal page overflow at ${viewport.width}px`);
    assert.ok(geometry.buttonRight <= geometry.cardRight + 1, `closure action fits card at ${viewport.width}px`);
    assert.equal(geometry.buttonDisabled, true);
  }
  await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>${operationCss}\n${mobileCss}\n${reformCss}</style><section class="records-closure-card"><p class="records-closure-inline-error" role="alert">A situação da competência diverge da prévia atual. Nenhuma operação foi liberada.</p><button class="secondary" id="records-closure-retry">Reconsultar competência</button></section>`);
  assert.equal(await page.locator('[data-closure-action]').count(), 0, 'divergent-state fixture exposes no close/reopen action');
  assert.equal(await page.locator('#records-closure-retry').count(), 1);
});

test('layout shell and cache versions include the same revised asset URL and remain responsive', () => {
  const assetUrl = text => text.match(/\.\/operacao-schedules-v2\.js\?[^'"\s>]+/);
  const htmlAsset = assetUrl(html)?.[0];
  const workerAsset = assetUrl(serviceWorker)?.[0];
  assert.ok(htmlAsset);
  assert.equal(workerAsset, htmlAsset, 'service worker and index use the same app script URL');
  assert.match(htmlAsset, /closure-readiness-fail-closed=20261130-v1/);
  assert.match(htmlAsset, /maxclean-summary=20261130-v1/);
  assert.match(serviceWorker, /certus-static-v\d+-.+/);assert.match(htmlAsset,/closure-revision=20261201-v1/);assert.match(htmlAsset,/closure-blocker-details=20261204-v1/);assert.match(htmlAsset,/homologation-ui=20261207-v1/);const cacheVersion=serviceWorker.match(/VERSION='certus-static-v(\d+)-[^']+'/);assert.ok(cacheVersion&&Number(cacheVersion[1])>=178,'Cache must retain or advance the customer-help release');
  assert.match(html, /name="viewport"[^>]*width=device-width/);
  assert.match(reformCss, /\.records-closure-card\{[^}]*min-width:0/);
  assert.match(reformCss, /\.records-closure-actions button\{[^}]*width:100%/);
  assert.match(reformCss, /@media\(max-width:760px\)/);
});

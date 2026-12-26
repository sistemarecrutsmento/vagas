'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

test('lote A item 1: alerta de escala fora de conformidade no dashboard e nas escalas', () => {
  for (const file of ['operacao.js', 'operacao-schedules-v1.js', 'operacao-schedules-v2.js']) {
    const text = read(file);
    assert.match(text, /function complianceAlertsHtml\(alerts\)/, file);
    assert.match(text, /id="dashboard-compliance-alerts"/, file);
    assert.match(text, /complianceAlertsHtml\(data\.compliance_alerts\)/, file);
    assert.match(text, /complianceAlertsHtml\(d\.compliance_alerts\)/, file);
    assert.match(text, /Escala fora de conformidade/, file);
  }
  assert.match(read('operacao.css'), /\.compliance-alerts\{[^}]*#7B0636/);
});

test('lote A item 4: tela Master do acordo coletivo ligada ao menu e à API', () => {
  const runtime = read('master-runtime.js');
  assert.match(runtime, /\['Acordo coletivo','§','Plataforma'\]/);
  assert.match(runtime, /i===21\)\{html=window\.CertusMasterColetivo/);
  assert.match(runtime, /i===21\)window\.CertusMasterColetivo\?\.bind/);
  const html = read('master.html');
  assert.match(html, /master-coletivo\.js\?v=coletivo-20261225-v1/);
  assert.match(html, /master-coletivo\.css\?v=coletivo-20261225-v1/);
  const mod = read('master-coletivo.js');
  assert.match(mod, /\/api\/master\/collective-instruments/);
  assert.match(mod, /\/collective-instruments', 'POST', payload/);
  assert.match(mod, /Interjornada de 11h nunca é liberável/);
  assert.doesNotMatch(mod, /(?<![\w.])(alert|confirm|prompt)\(/);
  const css = read('master-coletivo.css').toLowerCase();
  for (const divergent of ['#50001f', '#c5a45e', '#c9a961', '#722f37']) {
    assert.ok(!css.includes(divergent), divergent);
  }
});

test('cache: service worker novo e versões consistentes com o HTML', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /certus-static-v232-item26-alerta-escala-coletivo-20261225-v1/);
  assert.match(sw, /\.\/master-coletivo\.js\?v=coletivo-20261225-v1/);
  assert.match(sw, /\.\/master-coletivo\.css\?v=coletivo-20261225-v1/);
  assert.match(sw, /master-runtime\.js\?v=master-session-20261222-v4&coletivo=20261225-v1/);
  assert.match(sw, /operacao-schedules-v2\.js\?v=alerta-escala-20261225-v1/);
  assert.match(read('index.html'), /operacao-schedules-v2\.js\?v=alerta-escala-20261225-v1/);
  assert.match(read('master.html'), /master-runtime\.js\?v=master-session-20261222-v4&coletivo=20261225-v1/);
});

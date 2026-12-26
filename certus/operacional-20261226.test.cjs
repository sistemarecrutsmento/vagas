'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('Master operacional: estado sem segredos, regulamentar, coletivo e desconto', () => {
  const mod = read('master-operacional.js');
  for (const marker of [
    '/api/master/config-status',
    '/api/master/regulatory-config',
    '/api/master/bank-hours/collective-agreements/pending',
    '/decision',
    '/apply-discount',
    'nenhum segredo é exibido',
    'fonte única do AEJ',
    'window.CertusMasterOperacional',
  ]) assert.ok(mod.includes(marker), marker);
  assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(mod.replace(/CertusDialog\.(alert|confirm|prompt)/g, '')),
    'sem modal nativo');
  const runtime = read('master-runtime.js');
  assert.ok(runtime.includes("['Operacional e regulamentar'"));
  assert.ok(runtime.includes('i===22'));
  assert.ok(runtime.includes('CertusMasterOperacional'));
  assert.ok(read('master.html').includes('master-operacional.js?v=operacional-20261226-v1'));
});

test('Master premiações mostra pagamentos em revisão/chargeback', () => {
  const s = read('master-premiacoes.js');
  assert.ok(s.includes('queue.payment_alerts'));
  assert.ok(s.includes('Pagamentos em revisão / chargeback'));
  assert.ok(s.includes('Código já entregue não é desfeito sozinho'));
});

test('Gestão: desconto/free month, transferência, banco e Plus Code opcional', () => {
  const s = read('operacao-schedules-v2.js');
  for (const marker of [
    'partner_benefit',
    'Primeiro mês grátis',
    'r.activated',
    '/api/subscription/owner-candidates',
    '/api/subscription/transfer-owner',
    'bank-automation-form',
    'maintenance_enabled',
    'bank-agreement-form',
    'Aguardando análise do suporte/Master',
    'Plus Code da filial (opcional)',
    'name="latitude"',
    'name="longitude"',
  ]) assert.ok(s.includes(marker), marker);
  assert.ok(!s.includes("name=\"plus_code\" maxlength=\"20\" placeholder=\"Ex.: 8FVC9G8F+6X ou R344+XX\" value=\"${esc(x.plus_code||'')}\" required"),
    'Plus Code não pode ser obrigatório');
  assert.ok(s.includes("a.modality!=='collective'&&a.status==='pending_review'"),
    'Gestão não ativa acordo coletivo');
});

test('Terminal offline não bloqueia filial sem coordenadas', () => {
  const s = read('terminal.js');
  assert.ok(!s.includes('A filial precisa de coordenadas cadastradas para preparar o modo offline'));
  assert.ok(s.includes('Filial sem coordenadas não bloqueia o offline'));
});

test('Cache v252 espelha os assets alterados', () => {
  const sw = read('service-worker.js');
  assert.ok(sw.includes("certus-static-v252-operacional-20261226-v1"));
  for (const asset of [
    './master-operacional.js?v=operacional-20261226-v1',
    'operacional=20261226-v1',
  ]) assert.ok(sw.includes(asset), asset);
  for (const html of ['index.html', 'master.html', 'terminal.html']) {
    const assets = [...read(html).matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map(m => './' + m[1]);
    for (const asset of assets) assert.ok(sw.includes(asset), `${html}: ${asset}`);
  }
});

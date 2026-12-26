'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('item 12: premiações sem "sem taxa" genérico', () => {
  const src = read('premiacoes.js');
  assert.doesNotMatch(src, /sem taxa[.:]/i);
  assert.doesNotMatch(src, /Sem taxa: você paga/);
  const hits = src.match(/taxa do cartão é da empresa/g) || [];
  assert.ok(hits.length >= 3, 'frase do cartão em todas as telas de pagamento');
  assert.match(src, /Sem taxa no Pix à vista/);
});

test('item 22: holerites pede motivo e mostra quem/de→para', () => {
  const src = read('holerites.js');
  assert.match(src, /assignReasonModal/);
  assert.match(src, /body: \{ employee_id: picked\.id, reason \}/);
  assert.match(src, /Atribuído manualmente por/);
  assert.match(read('index.html'), /holerites-20261225-v9-manual-motivo/);
  assert.match(read('index.html'), /premiacoes-20261225-v10-taxa-pix-cartao/);
});

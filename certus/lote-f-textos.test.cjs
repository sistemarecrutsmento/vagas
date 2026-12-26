'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function academy() {
  const src = read('academy-content.js');
  return JSON.parse(src.slice(src.indexOf('['), src.lastIndexOf(']') + 1));
}

test('item 25: Academy com guias dos módulos novos', () => {
  const data = academy();
  const ids = new Set(data.map((d) => d.id));
  for (const id of ['holerites-gestao', 'contabilidade-portal',
    'premiacoes-beneficios', 'parceiro-indicacoes',
    'pagamentos-assinatura-beneficios']) {
    assert.ok(ids.has(id), id);
  }
  for (const d of data) {
    for (const r of d.related || []) assert.ok(ids.has(r), `${d.id} -> ${r}`);
  }
});

test('item 25: sem promessa de folha/férias; taxa honesta', () => {
  const all = JSON.stringify(academy());
  assert.match(all, /não calcula folha nem férias/);
  assert.match(all, /Sem taxa no Pix à vista/);
  assert.match(all, /taxa do cartão é da empresa/);
  assert.doesNotMatch(all, /calcula a folha|calcula as férias|cálculo de férias do Certus/);
  const contab = read('contabilidade.html');
  assert.doesNotMatch(contab, /A folha das suas empresas/);
  assert.match(contab, /Holerites e espelhos das suas empresas/);
  assert.match(contab, /não calcula folha nem férias/);
  assert.match(read('index.html'), /academy-guias-novos-20261225-v1/);
});

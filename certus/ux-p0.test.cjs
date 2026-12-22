'use strict';
/* UX P0 (2026-12-22): verificações estáticas das correções preparadas.
   Não executa o app; só confere os arquivos entregues. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

test('ícone digital vira facial onde o produto é facial', () => {
  const app = read('operacao-schedules-v2.js');
  assert.match(app, /face:'<path d="M4 8V6a2 2 0 0 1 2-2h2/);
  assert.doesNotMatch(app, /'finger'|login-fingerprint|fingerprint-icon/);
  assert.match(app, /login-face\.svg/);
  assert.match(read('login-face.svg'), /Reconhecimento facial/);
  assert.doesNotMatch(read('management-visual-polish.css'), /M3%2019%20C3%2010\.5/);
  assert.doesNotMatch(read('operacao.css'), /M12 11a2 2 0 0 0-2 2v1/);
});

test('tabelas Gestão/Master viram cartão no mobile, desktop intacto', () => {
  const css = read('ux-p0.css');
  assert.match(css, /@media screen and \(max-width:760px\)/);
  assert.match(css, /content:attr\(data-label\)/);
  assert.match(css, /\.demo-table-wrap/);
  assert.match(css, /\.timesheet-document-table/);
  assert.match(css, /\[data-bank-settlement-select\]\{white-space:nowrap/);
  const js = read('ux-p0.js');
  assert.match(js, /MutationObserver/);
  assert.match(js, /data-label/);
  for (const shell of ['index.html', 'master.html']) {
    assert.match(read(shell), /ux-p0\.css\?v=ux-p0-20261222-v1/, shell);
    assert.match(read(shell), /ux-p0\.js\?v=ux-p0-20261222-v1/, shell);
  }
  const sw = read('service-worker.js');
  assert.match(sw, /certus-static-v197-ux-p0-20261222-v1/);
  assert.match(sw, /ux-p0\.css\?v=ux-p0-20261222-v1/);
  assert.match(sw, /login-face\.svg/);
});

test('telas vazias orientam o próximo passo sem inventar dado', () => {
  const app = read('operacao-schedules-v2.js');
  assert.match(app, /Nada a tratar aqui agora; próximo passo: confira o espelho/);
  assert.match(app, /“Não informado” significa que o dado não veio nesta competência/);
  assert.match(app, /Toque para abrir e conferir a origem/);
  assert.match(app, /Nenhum chamado ainda\.<\/strong> Próximo passo/);
  assert.match(app, /data-academy-empty-support/);
});

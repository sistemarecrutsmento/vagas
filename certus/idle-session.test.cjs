'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { portalFromPath, idleMinutesFor } = require('./idle-session.js');

test('item 23: minutos por portal/perfil; terminal nunca pausa', () => {
  assert.equal(idleMinutesFor('master', null), 15);
  assert.equal(idleMinutesFor('gestao', { support_session: true, role: 'company_admin' }), 15);
  assert.equal(idleMinutesFor('gestao', { role: 'company_admin' }), 30);
  assert.equal(idleMinutesFor('gestao', { role: 'hr' }), 30);
  assert.equal(idleMinutesFor('accounting', null), 30);
  assert.equal(idleMinutesFor('gestao', { role: 'employee' }), 120);
  assert.equal(idleMinutesFor('terminal', null), null);
  assert.equal(portalFromPath('/certus/terminal.html'), 'terminal');
  assert.equal(portalFromPath('/certus/master.html'), 'master');
  assert.equal(portalFromPath('/certus/contabilidade.html'), 'accounting');
});

test('item 23: idle carregado em Gestão/Master/contabilidade, nunca no terminal', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  for (const f of ['index.html', 'master.html', 'contabilidade.html']) {
    assert.match(read(f), /idle-session\.js\?v=idle-20261225-v1/, f);
  }
  assert.doesNotMatch(read('terminal.html'), /idle-session/);
  assert.doesNotMatch(read('partner.html'), /idle-session/);
});

test('item 11: Gestão mostra Suporte Certus, nunca titular, na sessão de suporte', () => {
  const js = fs.readFileSync(path.join(__dirname, 'operacao-schedules-v2.js'), 'utf8');
  assert.match(js, /Sessão de suporte/);
  assert.match(js, /Suporte Certus/);
  assert.match(js, /user\.support_session\?'Sessão de suporte'/);
});

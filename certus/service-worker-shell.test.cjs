'use strict';
/* Item 24: shell por portal gerado dos HTMLs, versões consistentes,
   colaborador/Gestão sem baixar Master/parceiro/contabilidade/terminal. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function shells() {
  const sw = read('service-worker.js');
  const start = sw.indexOf('const PORTAL_SHELLS=') + 'const PORTAL_SHELLS='.length;
  return JSON.parse(sw.slice(start, sw.indexOf(';\nconst PORTAL_HTML', start)));
}
function refs(html) {
  return [...read(html).matchAll(/(?:src|href)="(\.\/[^"]+)"/g)]
    .map((m) => m[1]).filter((u) => u !== './');
}

test('item 24: toda referência dos HTMLs está no shell do próprio portal', () => {
  const s = shells();
  const map = { gestao: ['index.html'], master: ['master.html'],
    partner: ['partner.html', 'cadastro.html'],
    contabilidade: ['contabilidade.html'], terminal: ['terminal.html'] };
  for (const [portal, htmls] of Object.entries(map)) {
    for (const html of htmls) {
      for (const ref of refs(html)) {
        assert.ok(s[portal].includes(ref), `${portal} sem ${ref} (de ${html})`);
      }
    }
  }
});

test('item 24: Gestão/colaborador não baixa Master nem outros portais', () => {
  const s = shells();
  const gestao = s.gestao.join(' ');
  for (const banned of ['master.html', 'master-runtime', 'master-partners',
    'partner.html', 'partner.js', 'contabilidade.html', 'contabilidade.js',
    'terminal.html', 'terminal.js', 'operacao.js?']) {
    assert.ok(!gestao.includes(banned), `gestao contém ${banned}`);
  }
  assert.ok(!s.master.join(' ').includes('operacao-schedules'));
  assert.ok(!s.terminal.join(' ').includes('master'));
  assert.ok(!s.contabilidade.join(' ').includes('master-runtime'));
});

test('item 24: sem variantes velhas duplicadas no shell', () => {
  const s = shells();
  for (const [portal, list] of Object.entries(s)) {
    assert.equal(new Set(list).size, list.length, `${portal} com duplicado`);
    const byPath = {};
    for (const u of list) {
      const p = u.split('?')[0];
      byPath[p] = (byPath[p] || 0) + 1;
    }
    for (const [p, n] of Object.entries(byPath)) {
      assert.equal(n, 1, `${portal}: ${p} em ${n} versões`);
    }
  }
});

test('item 24: precache só do próprio portal, sem download em massa', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /certus-static-v246-colaborador-terminal-visual-20261226-v1/);
  assert.match(sw, /certus-precache/);
  assert.doesNotMatch(sw, /SHELL\.map/);
  assert.match(read('pwa.js'), /certus-precache/);
  assert.match(read('terminal-pwa.js'), /portal:'terminal'/);
  assert.match(read('idle-session.js'), /certus-precache/);
});

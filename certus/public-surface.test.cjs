'use strict';
// Auditoria de segurança 2026-12-17 (A3/M1/M2): o repositório público não pode
// voltar a conter backend de recrutamento, rotas de debug, .bak ou nome de
// cliente em nome de arquivo. Ver .github/scripts/public-surface-guard.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { checkPublicSurface } = require('../.github/scripts/public-surface-guard.cjs');

test('superfície pública sem backend/debug/.bak/nome de cliente', () => {
  const root = path.join(__dirname, '..');
  assert.deepEqual(checkPublicSurface(root), []);
});

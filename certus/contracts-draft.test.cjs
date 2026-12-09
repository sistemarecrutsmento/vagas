'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('certus/master-runtime.js', 'utf8');

test('Master exposes only draft/version review controls and separate lifecycle labels', () => {
  assert.match(html, /master-contract-version-form/);
  assert.match(html, /Revisão jurídica/);
  assert.match(html, /Assinatura/);
  assert.match(html, /Vigência/);
  assert.match(html, /não aprovada, não enviada e não assinada/);
  assert.match(html, /Congelar versão de revisão/);
  assert.match(html, /Prévia e verificar hash/);
  assert.match(html, /crypto\.subtle\.digest\('SHA-256'/);
  assert.doesNotMatch(html, /contract-signature-form|contract-otp-form|Enviar para assinatura/);
});

test('Master preview inserts frozen document as text and fails closed on hash mismatch', () => {
  const preview = html.slice(html.indexOf("document.querySelectorAll('[data-master-contract-preview]')"), html.indexOf("$('#master-invoice-form')"));
  assert.match(preview, /crypto\.subtle\.digest\('SHA-256'/);
  assert.match(preview, /textContent=item\.document_content/);
  assert.match(preview, /if\(actual!==item\.document_sha256\)throw Error/);
  assert.doesNotMatch(preview, /innerHTML=item\.document_content|window\.open\(/);
});

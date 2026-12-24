'use strict';
/* Item 3 (24/12/2026) — portal: interruptor de Documentos legais no
   Master (Jurídico e Contratos) + coerência dos atestados.
   Contrato com a API: PUT /api/master/companies/:id/features/legal_documents
   {enabled, audit_note>=8, code}; overview traz legal_documents_enabled;
   empresa desligada recebe 403 {code:'legal_documents_not_enabled'}. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');

function loadModule(file) {
  const sandbox = { window: {}, fetch: async () => { throw new Error('fetch não esperado'); },
    crypto: require('node:crypto').webcrypto, URL,
    document: { createElement: () => ({ click() {}, remove() {} }), body: { append() {} } } };
  vm.runInNewContext(read(file), sandbox);
  return sandbox.window;
}

test('Master: cartão Liberado/Não liberado no Jurídico, com seletor, justificativa e 2FA', () => {
  const master = read('master-runtime.js');
  assert.match(master, /Documentos legais desta empresa/);
  assert.match(master, /legal_documents_enabled/);
  assert.match(master, /\/features\/legal_documents','PUT',\{enabled,audit_note:String\(note\)\.trim\(\),code\}/);
  assert.match(master, /Justificativa curta demais/);
  assert.match(master, /bindLegalDocumentsFeature\(i\)/);
  // Seletor de empresa visível também no índice 16 (Jurídico).
  assert.match(master, /i===16\)\{const \[d,o\][\s\S]{0,300}?companySelect\(companies\)\+legalDocumentsFeatureCard\(companies\)/);
  // Diálogos Certus, sem modal nativo no gesto novo.
  const bind = master.slice(master.indexOf('function bindLegalDocumentsFeature'),
    master.indexOf('function tabFilter'));
  assert.match(bind, /CertusDialog\.confirm/);
  assert.match(bind, /CertusDialog\.prompt/);
  assert.match(bind, /askMasterTotpCode\(\)/);
  assert.doesNotMatch(bind, /(^|[^.])\b(alert|confirm|prompt)\(/);
  // Desligar avisa que corta o download do contrato assinado.
  assert.match(bind, /perde também o download do contrato já assinado/);
  assert.match(bind, /Código de dois fatores incorreto ou expirado/);
});

test('Gestão: 403 legal_documents_not_enabled vira mensagem clara (link direto)', async () => {
  const { CertusCompanyDocuments } = loadModule('company-documents.js');
  const fetchImpl = async () => ({
    ok: false, status: 403,
    json: async () => ({ code: 'legal_documents_not_enabled', error: 'x' }),
  });
  await assert.rejects(
    CertusCompanyDocuments.fetchAvailable({
      apiBase: 'https://api.example', token: 't', role: 'company_admin', fetchImpl }),
    error => error.code === 'legal_documents_not_enabled'
      && /ainda não foi liberada para a sua empresa/.test(error.message)
      && /Conformidade REP-P/.test(error.message));
  const { CertusLegalDocumentsV2 } = loadModule('legal-documents-v2.js');
  await assert.rejects(
    CertusLegalDocumentsV2.fetchAvailable({
      apiBase: 'https://api.example', token: 't', role: 'hr', fetchImpl,
      companyId: '11111111-1111-4111-8111-111111111111' }),
    error => error.code === 'legal_documents_not_enabled'
      && /ainda não foi liberada/.test(error.message));
  const bundle = read('operacao-schedules-v2.js');
  assert.match(bundle, /legal_documents_not_enabled/);
  assert.match(bundle, /showLegalDocumentsMenu\(user\)/);
});

test('Atestados: lugar único em Configurações → Conformidade, sem duplicar', () => {
  const bundle = read('operacao-schedules-v2.js');
  // Configurações não chama a rota de documentos só para status.
  assert.doesNotMatch(bundle, /api\('\/api\/company\/documents'\)/);
  assert.match(bundle, /const conformidadeCard=/);
  assert.match(bundle, /data-download-atestado="REP-P"/);
  assert.match(bundle, /data-download-atestado="PTRP"/);
  assert.match(bundle, /lugar único dos atestados/);
  // Gerente e supervisor também veem o cartão de conformidade.
  assert.match(bundle, /user\.role==='supervisor'\)return conformidadeCard/);
  assert.match(bundle, /user\.role==='manager'\)return `\$\{faceSection\}\$\{conformidadeCard\}`/);
  // Documentos legais só aponta, sem download de atestado.
  const docs = read('company-documents.js');
  assert.doesNotMatch(docs, /Baixar atestado/);
  assert.match(docs, /Configurações → Conformidade REP-P/);
  const v2 = read('legal-documents-v2.js');
  assert.match(v2, /atestados REP-P\/PTRP ficam em Configurações/);
});

test('Cache/versão: SW novo e query strings dos arquivos alterados', () => {
  const sw = read('service-worker.js');
  const index = read('index.html');
  const masterHtml = read('master.html');
  assert.match(sw, /certus-static-v218-item3-documentos-legais-20261224-v1/);
  for (const html of [index, sw]) {
    assert.match(html, /company-documents\.js\?v=company-documents-20261224-v8-item3/);
    assert.match(html, /legal-documents-v2\.js\?v=legal-final-20261224-v3-item3/);
    assert.match(html, /item3-documentos-legais=20261224-v1/);
  }
  for (const html of [masterHtml, sw]) {
    assert.match(html, /master-runtime\.js\?v=[^"']*item3-documentos-legais=20261224-v1/);
  }
});

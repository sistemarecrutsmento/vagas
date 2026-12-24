/* Testes locais do aceite do contrato pelo cliente (selfie na plataforma)
   e da fila/trilha de prova do Master. Sem rede.
   Rodar: node --test extra/portal/certus/document-signing.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.window = global;
global.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
global.document = {
  readyState: 'complete',
  getElementById: () => ({}), // mount() da fila não roda no teste
  createElement: () => ({}),
  body: { append() {} },
  addEventListener() {},
};
require('./company-documents.js');
require('./master-document-queue.js');
const company = global.CertusCompanyDocuments;
const master = global.CertusMasterDocumentQueue;
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const ID = '123e4567-e89b-42d3-a456-426614174000';

test('contrato aguardando cliente: aceite com selfie, sem upload de PDF', () => {
  const html = company.render({ items: [{
    id: ID, kind: 'contrato', title: 'Contrato de prestação de serviços',
    status: 'aguardando_assinatura_cliente', status_label: 'Aguardando assinatura da empresa',
    downloadable: false, unsigned_sha256: 'b'.repeat(64),
  }] });
  assert.match(html, /Visualizar minuta/);
  assert.doesNotMatch(html, /Baixar contrato assinado/); // download só depois do aceite
  assert.match(html, /Li o contrato integralmente/);
  assert.match(html, /Tirar selfie/);
  assert.match(html, /Enviar foto da galeria/);
  // Senha atual obrigatória para assinar (achado 2), com mostrar/ocultar.
  assert.match(html, /Sua senha atual/);
  assert.match(html, /data-company-contract-password=/);
  assert.match(html, /type="password" required/);
  assert.match(html, /autocomplete="current-password"/);
  assert.match(html, /data-company-contract-password-toggle=/);
  assert.match(html, /data-company-contract-signer-name=/);
  assert.match(html, /Nome completo de quem está assinando/);
  assert.match(html, new RegExp('data-company-contract-sha256="' + 'b'.repeat(64) + '"'));
  assert.match(html, /reduzida automaticamente/);
  assert.match(html, /Assinar e aceitar/);
  assert.match(html, /data-company-contract-submit=/);
  assert.match(html, /disabled/);
  assert.match(html, /Lei nº 14\.063\/2020/);
  assert.doesNotMatch(html, /Enviar contrato assinado|application\/pdf/);
});

test('contrato já concluído: histórico preservado, sem bloco de aceite', () => {
  const html = company.render({ items: [{
    id: ID, kind: 'contrato', title: 'Contrato', status: 'concluido',
    status_label: 'Concluído', downloadable: true, signed_at: '2026-12-20T12:00:00-03:00',
  }] });
  assert.match(html, /Baixar contrato assinado \(PDF\)/);
  assert.doesNotMatch(html, /data-company-contract-accept-box/);
});

test('payload do aceite: hash do item + nome + selfie_content_type + aparelho', () => {
  const selfie = { base64: 'aGVsbG8=', mime: 'image/jpeg' };
  assert.deepEqual(
    company.buildAcceptPayload(selfie, 'Android SM-A155M',
      { unsigned_sha256: 'B'.repeat(64) }, '  Dona Exemplo  ', 'senha-da-dona'),
    { accept: true, document_sha256: 'b'.repeat(64), signer_name: 'Dona Exemplo',
      password: 'senha-da-dona',
      selfie_base64: 'aGVsbG8=', selfie_content_type: 'image/jpeg',
      device_model: 'Android SM-A155M' });
  // Sem senha não há payload: sessão aberta sozinha não assina.
  assert.equal(company.buildAcceptPayload(selfie, 'x', 'b'.repeat(64), 'Dona Exemplo'), null);
  assert.equal(company.buildAcceptPayload(selfie, 'x', 'b'.repeat(64), 'Dona Exemplo', ''), null);
  // Botão travado diz que falta a senha; com tudo, libera.
  assert.match(company.acceptMissing({ signerName: 'Dona Exemplo', read: true,
    selfie, documentHash: 'b'.repeat(64) }).join('; '), /senha atual/);
  assert.deepEqual(company.acceptMissing({ signerName: 'Dona Exemplo', read: true,
    selfie, documentHash: 'b'.repeat(64), password: 'x' }), []);
  // Senha errada não vira "sessão expirada": erro claro, selfie mantida.
  assert.match(company.acceptErrorText(401, { code: 'invalid_password', error: 'Senha incorreta' }),
    /Senha incorreta.*selfie/);
  assert.match(company.acceptErrorText(403, { error: 'Senha não confere' }), /Senha incorreta/);
  assert.match(company.acceptErrorText(401, {}), /sessão expirou/);
  // document_sha256 do item tem prioridade; unsigned_sha256 é o fallback
  assert.equal(company.documentSha256({ document_sha256: 'c'.repeat(64),
    unsigned_sha256: 'b'.repeat(64) }), 'c'.repeat(64));
  assert.equal(company.documentSha256({ unsigned_sha256: 'b'.repeat(64) }), 'b'.repeat(64));
  assert.equal(company.documentSha256({ signed_sha256: 'b'.repeat(64) }), '');
  assert.equal(company.documentSha256({ unsigned_sha256: 'xyz' }), '');
  assert.equal(company.SELFIE_MAX_BYTES, 2 * 1024 * 1024);
  assert.equal(company.buildAcceptPayload(null, 'x', 'b'.repeat(64), 'Dona Exemplo', 'senha'), null);
  assert.equal(company.buildAcceptPayload({ base64: 'aGVsbG8=', mime: 'application/pdf' },
    'x', 'b'.repeat(64), 'Dona Exemplo', 'senha'), null);
  assert.equal(company.buildAcceptPayload({ base64: '', mime: 'image/jpeg' },
    'x', 'b'.repeat(64), 'Dona Exemplo', 'senha'), null);
  assert.equal(company.buildAcceptPayload(selfie, 'x', '', 'Dona Exemplo', 'senha'), null); // sem hash
  assert.equal(company.buildAcceptPayload(selfie, 'x', 'b'.repeat(64), '', 'senha'), null); // sem nome
  assert.equal(company.buildAcceptPayload(selfie, 'x', 'b'.repeat(64), 'Ab', 'senha'), null); // nome curto (API: 400)
  const big = 'A'.repeat(Math.ceil((2 * 1024 * 1024 + 3) * 4 / 3));
  assert.equal(company.buildAcceptPayload({ base64: big, mime: 'image/jpeg' },
    'x', 'b'.repeat(64), 'Dona Exemplo', 'senha'), null); // > 2 MB (API: 413)
});

test('fila do Master: sem subir PDF, com código TOTP e trilha de prova', () => {
  const html = master.renderQueue({
    automatic_signing_configured: true,
    safeid: { configured: true, connected: false },
    items: [
      { id: ID, kind: 'contrato', title: 'Contrato', status: 'aguardando_assinatura_certus',
        status_label: 'Aguardando assinatura da Certus', company_name: 'Empresa Exemplo',
        generated_at: '2026-12-22T10:00:00-03:00' },
      { id: ID, kind: 'atestado_rep_p', title: 'Atestado REP-P', status: 'aguardando_assinatura',
        status_label: 'Aguardando assinatura', company_name: 'Empresa Exemplo',
        generated_at: '2026-12-22T10:00:00-03:00' },
    ],
  });
  assert.doesNotMatch(html, /Subir PDF assinado|data-doc-upload/);
  assert.match(html, /data-doc-queue-code/);
  assert.match(html, /pattern="\[0-9\]\{6\}"/);
  assert.match(html, /Ver trilha de prova/);
  assert.match(html, /Assinar com SafeID/);
  assert.match(html, /Tentar assinatura automática/);
  assert.match(html, /Autorizar SafeID/);
});

test('trilha de prova: formato da API, campos escapados, selfie via rota autenticada', () => {
  const html = master.renderEvidence({ document: { id: ID }, evidence: {
    accepted_by_name: '<script>alert(1)</script>', accepted_by_email: 'dono@exemplo.com.br',
    accepted_at: '2026-12-22T12:46:00-03:00', document_sha256: 'a'.repeat(64),
    ip_address: '203.0.113.10', device_model: 'SM-A155M', user_agent: 'Mozilla/5.0',
    selfie: { has_selfie: true, content_type: 'image/jpeg',
      url: `/api/master/documents/${ID}/acceptance-evidence/selfie` },
  } }, ID);
  assert.match(html, /Carregando selfie/);
  assert.equal(master.evidencePath(ID), `/api/master/documents/${ID}/acceptance-evidence`);
  assert.equal(master.evidenceSelfiePath(ID),
    `/api/master/documents/${ID}/acceptance-evidence/selfie`);
  // base64 na resposta (formato antigo) continua virando data URL local
  const legacy = master.renderEvidence({ evidence: {
    signer_name: 'Dono', selfie_base64: 'aGVsbG8=', selfie_content_type: 'image/jpeg' } });
  assert.match(legacy, /src="data:image\/jpeg;base64,aGVsbG8="/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /dono@exemplo\.com\.br/);
  assert.match(html, new RegExp('a'.repeat(64)));
  assert.match(html, /203\.0\.113\.10/);
  assert.match(html, /SM-A155M/);
  assert.match(html, /Mozilla\/5\.0/);
});

test('trilha de prova: URL pública de selfie é recusada; vazio explica', () => {
  const ev = master.normalizeEvidence({ evidence: {
    signer_name: 'Dono', selfie_url: 'https://exemplo.com/selfie.jpg',
  } });
  assert.equal(ev.selfieSrc, '');
  assert.equal(ev.selfiePath, '');
  assert.match(master.renderEvidence({}), /Sem trilha de prova registrada/);
  assert.match(master.renderEvidence({ evidence: null }), /Sem trilha de prova registrada/);
  assert.equal(master.normalizeEvidence({ selfie_url: '/api/master/documents/x/selfie' }).selfiePath,
    '/api/master/documents/x/selfie');
  // has_selfie sem url: cai para a rota .../acceptance-evidence/selfie do documento
  assert.equal(master.normalizeEvidence(
    { evidence: { accepted_by_name: 'Dono', selfie: { has_selfie: true } } }, ID).selfiePath,
    `/api/master/documents/${ID}/acceptance-evidence/selfie`);
  // aceite antigo sem selfie: mostra o que existe e diz que não há selfie
  assert.match(master.renderEvidence({ evidence: {
    source: 'historico_pdf_assinado_anexado', document_sha256: 'a'.repeat(64),
    selfie: { has_selfie: false, url: null } } }), /Selfie não registrada/);
});

test('fontes: sem upload de PDF assinado e sem selfie em storage', () => {
  const companySrc = read('company-documents.js');
  const masterSrc = read('master-document-queue.js');
  for (const src of [companySrc, masterSrc]) {
    assert.doesNotMatch(src, /pdf_base64|upload-signed|Enviar contrato assinado|Subir PDF assinado/);
  }
  assert.doesNotMatch(companySrc, /(?:localStorage|sessionStorage)\s*\./);
  assert.match(companySrc, /contract-client-signature/);
  assert.match(companySrc, /document_sha256/);
  assert.match(companySrc, /signer_name/);
  assert.match(companySrc, /selfie_content_type/);
  assert.match(companySrc, /password: String\(password\)/);
  assert.match(companySrc, /data-company-contract-password/);
  assert.doesNotMatch(companySrc, /selfie_mime|8 \* 1024 \* 1024/);
  assert.match(masterSrc, /acceptance-evidence/);
  assert.match(masterSrc, /acceptance-evidence\/selfie/);
  assert.doesNotMatch(masterSrc, /documents\/\$\{encodeURIComponent\(id\)\}\/evidence`/);
  for (const route of ['safeid/authorization', 'safeid/revoke', 'sign-safeid', 'retry-signing']) {
    assert.match(masterSrc, new RegExp(route.replace('/', '\\/')));
  }
  assert.match(masterSrc, /JSON\.stringify\(\{ code \}\)/);
});

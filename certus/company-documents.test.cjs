'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadModule(file, extra = {}) {
  const code = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const sandbox = {
    window: {},
    document: {
      readyState: 'complete',
      getElementById: () => ({}),
      addEventListener() {},
      createElement: () => ({ click() {}, remove() {} }),
      body: { append() {} },
    },
    sessionStorage: { getItem: () => '' },
    setInterval: () => 0,
    setTimeout,
    fetch: async () => { throw new Error('fetch não esperado'); },
    crypto: require('node:crypto').webcrypto,
    URL,
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    ...extra,
  };
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

const ITEMS = [
  {
    id: '11111111-1111-4111-8111-111111111111', kind: 'atestado_rep_p',
    title: 'Atestado Técnico e Termo de Responsabilidade — REP-P',
    status: 'disponivel', status_label: 'Assinado e disponível',
    recipient_cnpj: '12.345.678/0001-90', generated_at: '2026-12-17T12:00:00Z',
    signed_at: '2026-12-17T12:01:00Z', downloadable: true, signed: true,
  },
  {
    id: '22222222-2222-4222-8222-222222222222', kind: 'contrato',
    title: 'Contrato de prestação de serviços — Certus by VagasIO',
    status: 'aguardando_assinatura_cliente', status_label: 'Aguardando assinatura da empresa',
    recipient_cnpj: '12.345.678/0001-90', plan: { name: 'Standard' },
    generated_at: '2026-12-17T12:00:00Z', downloadable: true, signed: false,
  },
];

test('Gestão: busca documentos da sessão (sem companyId do cliente) e filtra itens inválidos', async () => {
  const { CertusCompanyDocuments } = loadModule('company-documents.js');
  let requestedUrl = '';
  const fetchImpl = async url => {
    requestedUrl = url;
    return {
      ok: true,
      json: async () => ({ items: [...ITEMS, { id: 'x', kind: 'outro', title: 'x', status_label: 'x' }] }),
    };
  };
  const result = await CertusCompanyDocuments.fetchAvailable({
    apiBase: 'https://api.example', token: 'token', role: 'company_admin', fetchImpl,
  });
  assert.equal(requestedUrl, 'https://api.example/api/company/documents');
  assert.equal(result.items.length, 2);
  await assert.rejects(
    CertusCompanyDocuments.fetchAvailable({ apiBase: 'x', token: 't', role: 'employee', fetchImpl }),
    /indisponível/);
});

test('Gestão: render mostra contrato (minuta/aceite), histórico e apontamento dos atestados; escapa HTML', () => {
  const { CertusCompanyDocuments } = loadModule('company-documents.js');
  const html = CertusCompanyDocuments.render({ items: ITEMS });
  assert.match(html, /Documentos da empresa/);
  assert.match(html, /Aguardando assinatura da empresa/);
  assert.match(html, /data-company-document-minuta/);
  assert.match(html, /data-company-contract-accept-box/);
  assert.match(html, /data-company-document-history/);
  // Item 3: atestado não duplica aqui; lugar único é Configurações.
  assert.doesNotMatch(html, /Baixar atestado/);
  assert.match(html, /Configurações → Conformidade REP-P/);
  const evil = CertusCompanyDocuments.render({
    items: [{ ...ITEMS[1], title: '<script>alert(1)</script>' }],
  });
  assert.doesNotMatch(evil, /<script>alert/);
});

test('Master: fila mostra pendência por empresa, motivo manual e contingência de upload', () => {
  const { CertusMasterDocumentQueue } = loadModule('master-document-queue.js');
  const html = CertusMasterDocumentQueue.renderQueue({
    automatic_signing_configured: false,
    items: [{
      id: ITEMS[0].id, kind: 'atestado_rep_p', title: ITEMS[0].title,
      employer_legal_name: 'Empresa Fictícia LTDA', status_label: 'Aguardando assinatura da Certus',
      generated_at: '2026-12-17T12:00:00Z', signing_attempts: 1,
      last_error: 'certificado_ausente: assinatura automática indisponível',
    }],
  });
  assert.match(html, /Assinatura da Certus/);
  assert.match(html, /não configurada/);
  assert.match(html, /Empresa Fictícia LTDA/);
  assert.match(html, /certificado_ausente/);
  assert.doesNotMatch(html, /data-doc-upload/);
  assert.match(html, /data-doc-retry/);
});

test('ligação no portal: script no index/master e seção na view Documentos', () => {
  const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const master = fs.readFileSync(path.join(__dirname, 'master.html'), 'utf8');
  const bundle = fs.readFileSync(path.join(__dirname, 'operacao-schedules-v2.js'), 'utf8');
  assert.match(index, /company-documents\.js/);
  assert.match(master, /master-document-queue\.js/);
  assert.match(bundle, /CertusCompanyDocuments\.fetchAvailable/);
  assert.match(bundle, /CertusCompanyDocuments\.bind/);
});

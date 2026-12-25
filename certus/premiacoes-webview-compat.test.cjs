'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const premiacoes = read('premiacoes.js');
const masterPremiacoes = read('master-premiacoes.js');
const serviceWorker = read('service-worker.js');

test('Premiações não sombreia o CSS global nem depende de CSS.escape', () => {
  for (const [name, source] of [['premiacoes.js', premiacoes], ['master-premiacoes.js', masterPremiacoes]]) {
    assert.doesNotMatch(source, /\b(?:const|let|var)\s+CSS\b/, name + ' não pode declarar CSS local');
    assert.doesNotMatch(source, /\bCSS\.escape\s*\(/, name + ' não pode usar CSS.escape');
  }
  assert.match(premiacoes, /const PREMIACOES_CSS\s*=/);
  assert.match(premiacoes, /findByData\(root, 'data-code', b\.dataset\.reveal\)/);
  assert.match(premiacoes, /findByData\(root, 'data-receipt', b\.dataset\.pixReceipt\)/);
  assert.match(masterPremiacoes, /findByData\(document, 'data-pix-key', b\.dataset\.pixReveal\)/);
});

test('busca por atributo funciona com id contendo aspas e barra', () => {
  const line = premiacoes.split('\n').find((item) => item.startsWith('const findByData ='));
  assert.ok(line, 'helper findByData presente');
  const context = {};
  vm.runInNewContext(line + '\nthis.findByData = findByData;', context);
  const weirdId = 'premio-"teste"\\123';
  const elements = [
    { getAttribute: (attr) => attr === 'data-code' ? 'outro' : null },
    { getAttribute: (attr) => attr === 'data-code' ? weirdId : null },
  ];
  const root = { querySelectorAll: (selector) => selector === '[data-code]' ? elements : [] };
  assert.equal(context.findByData(root, 'data-code', weirdId), elements[1]);
  assert.equal(context.findByData(root, 'data-code', 'inexistente'), null);
});

test('fluxos de Premiações evitam APIs modernas sem fallback em webview', () => {
  const forbidden = [
    /structuredClone\s*\(/,
    /\.replaceAll\s*\(/,
    /crypto\.randomUUID\s*\(/,
    /Object\.hasOwn\s*\(/,
    /\.findLast(?:Index)?\s*\(/,
    /\.to(?:Sorted|Reversed|Spliced)\s*\(/,
    /Promise\.(?:allSettled|any|withResolvers)\s*\(/,
    /\bAbortController\b/,
    /\b(?:ResizeObserver|IntersectionObserver)\b/,
    /\bglobalThis\b/,
    /\bqueueMicrotask\s*\(/,
    /\bURLSearchParams\b/,
  ];
  for (const [name, source] of [
    ['premiacoes.js', premiacoes],
    ['master-premiacoes.js', masterPremiacoes],
    ['service-worker.js', serviceWorker],
  ]) {
    for (const pattern of forbidden) assert.doesNotMatch(source, pattern, name + ' contém ' + pattern);
  }

  // Clipboard só dentro do helper protegido, com fallback por textarea/execCommand.
  assert.match(premiacoes, /navigator\.clipboard && typeof navigator\.clipboard\.writeText === 'function'/);
  assert.match(premiacoes, /document\.execCommand\('copy'\)/);
  assert.equal((premiacoes.match(/navigator\.clipboard\.writeText/g) || []).length, 2);
  assert.doesNotMatch(masterPremiacoes, /navigator\.clipboard/);

  // Arquivo, rolagem e remoção de modal têm caminho compatível/mensagem clara.
  assert.match(premiacoes, /typeof FileReader !== 'function'/);
  assert.match(masterPremiacoes, /typeof FileReader !== 'function'/);
  assert.match(premiacoes, /typeof node\.remove === 'function'/);
  assert.match(premiacoes, /node\.scrollIntoView\(true\)/);
});

test('cache publicado aponta para os arquivos corrigidos', () => {
  assert.match(read('index.html'), /premiacoes\.js\?v=premiacoes-20261225-v9-checkout-prefill/);
  assert.match(read('master.html'), /master-premiacoes\.js\?v=premiacoes-20261225-v7-css-escape-fix/);
  assert.match(serviceWorker, /certus-static-v230-infinitepay-prefill-20261225-v1/);
  assert.match(serviceWorker, /premiacoes\.js\?v=premiacoes-20261225-v9-checkout-prefill/);
  assert.match(serviceWorker, /master-premiacoes\.js\?v=premiacoes-20261225-v7-css-escape-fix/);
});

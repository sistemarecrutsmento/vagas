const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const css = read('employee-visual.css');
const js = read('employee-visual.js');
const index = read('index.html');
const terminalJs = read('terminal.js');
const terminalCss = read('terminal-audit.css');
const terminalHtml = read('terminal.html');
const sw = read('service-worker.js');

assert.ok(index.includes('employee-visual.css?v=colaborador-visual-20261226-v1'));
assert.ok(index.includes('employee-visual.js?v=colaborador-visual-20261226-v1'));
assert.match(css, /\.layout\.employee-layout\{/);
assert.match(css, /\.employee-bottom-nav\{[^}]*position:fixed/);
assert.match(css, /employee-more-open>\.side/);
assert.ok(!css.includes('.layout.management-layout'));
for (const label of ['Ponto', 'Espelho', 'Holerites', 'Benefícios', 'Mais']) assert.ok(js.includes(label), label);
assert.ok(js.includes("sourceButton(root, view)"), 'benefícios só aparece se a view existir');
assert.ok(js.includes('source.click()'), 'reaproveita a navegação existente');
assert.ok(!js.includes('/api/'), 'camada visual não chama API');

assert.ok(terminalHtml.includes('captura-facial-visual-20261226-v1'));
assert.ok(terminalJs.includes('class="face-scan-line"'));
assert.ok(terminalJs.includes('class="camera-cancel"'));
assert.ok(terminalJs.includes("querySelector('.camera-cancel').onclick=()=>dialog.close()"));
assert.match(terminalCss, /\.camera-modal \.camera-box\{[^}]*border-radius:50%/);
assert.match(terminalCss, /\.camera-modal \.face-guide\{[^}]*border-radius:48%/);
assert.ok(sw.includes('certus-static-v246-colaborador-terminal-visual-20261226-v1'));
assert.ok(sw.includes('employee-visual.css?v=colaborador-visual-20261226-v1'));
assert.ok(sw.includes('captura-facial-visual-20261226-v1'));
console.log('employee-terminal-visual: ok');

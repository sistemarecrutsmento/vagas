const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const dir = __dirname;
const html = fs.readFileSync(path.join(dir, 'contabilidade.html'), 'utf8');
const js = fs.readFileSync(path.join(dir, 'contabilidade.js'), 'utf8');
const css = fs.readFileSync(path.join(dir, 'contabilidade.css'), 'utf8');
const operacao = fs.readFileSync(path.join(dir, 'operacao-schedules-v2.js'), 'utf8');
const sw = fs.readFileSync(path.join(dir, 'service-worker.js'), 'utf8');

test('pagina separada so pede e-mail e senha, sem nome da empresa', () => {
  assert.match(html, /name="email"/);
  assert.match(html, /name="password"/);
  assert.doesNotMatch(html, /name="slug"|Nome da empresa|company_slug/);
  assert.match(html, /Acesso da contabilidade/);
  assert.match(html, /href="\.\/"/); // volta pra tela principal
});
test('login chama a rota da contabilidade e guarda a sessao do painel', () => {
  assert.match(js, /\/api\/accounting\/login/);
  assert.match(js, /certus_token/);
  assert.match(js, /role: 'accounting'/);
  assert.match(js, /\.\/\?view=holerites/);
  assert.doesNotMatch(js, /company_slug/);
});
test('esqueci senha usa as rotas da contabilidade', () => {
  assert.match(js, /password-reset\/request/);
  assert.match(js, /password-reset\/confirm/);
});
test('tela principal linka para a pagina separada, sem toggle', () => {
  assert.match(operacao, /href="\.\/contabilidade\.html">Sou da contabilidade<\/a>/);
  assert.doesNotMatch(operacao, /login-accounting-toggle/);
});
test('service worker novo precacheia a pagina', () => {
  assert.match(sw, /v214-contabilidade-login/);
  assert.match(sw, /\.\/contabilidade\.html/);
  assert.match(sw, /contabilidade\.js\?v=contabilidade-20261224-v1/);
});
test('so as seis cores oficiais', () => {
  const cores = [...css.matchAll(/#[0-9A-Fa-f]{6}/g)].map(m => m[0].toUpperCase());
  const oficiais = new Set(['#7B0636', '#191316', '#343137', '#C77B9C', '#F6F5F6', '#FFFFFF']);
  for (const c of cores) assert.ok(oficiais.has(c), 'cor fora do padrao: ' + c);
});

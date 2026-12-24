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
  assert.match(sw, /v215-contabilidade-holerite/);
  assert.match(sw, /\.\/contabilidade\.html/);
  assert.match(sw, /contabilidade\.js\?v=contabilidade-20261224-v2/);
});
test('so as seis cores oficiais', () => {
  const cores = [...css.matchAll(/#[0-9A-Fa-f]{6}/g)].map(m => m[0].toUpperCase());
  const oficiais = new Set(['#7B0636', '#191316', '#343137', '#C77B9C', '#F6F5F6', '#FFFFFF']);
  for (const c of cores) assert.ok(oficiais.has(c), 'cor fora do padrao: ' + c);
});

test('login profissional: marca vinho, beneficios, primeiro acesso e celular', () => {
  const html2 = html, css2 = css;
  assert.match(html2, /A folha das suas empresas, num lugar só/);
  assert.match(html2, /Minhas empresas/);
  assert.match(html2, /Espelhos de ponto/);
  assert.match(html2, /aguardando fechamento/);
  assert.match(html2, /Primeiro acesso\? Use a senha temporária/);
  assert.match(html2, /Ainda não tem acesso\?/);
  assert.match(html2, /certus-logo-white\.png/);
  assert.match(html2, /contabilidade\.css\?v=contabilidade-20261224-v2/);
  assert.match(html2, /contabilidade\.js\?v=contabilidade-20261224-v2/);
  assert.match(css2, /\.acc-brand\{[^}]*background:#7B0636/); // vinho predominante
  assert.match(css2, /@media \(max-width:860px\)/);
  assert.match(css2, /font-size:16px/); // campo sem zoom no celular
  assert.doesNotMatch(css2, /background:#191316;color:#FFFFFF;padding:48px/); // saiu o bloco preto simples
});
test('login: validacao, caps lock, mostrar senha e reenviar codigo', () => {
  assert.match(js, /emailOk/);
  assert.match(js, /CapsLock/);
  assert.match(js, /acc-show-new-password/);
  assert.match(js, /acc-reset-resend/);
  assert.match(js, /acc-step-2/);
  assert.match(html, /id="acc-reset-resend"/);
  assert.match(html, /id="acc-caps"/);
});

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
  assert.match(sw, /certus-static-v237-cache-por-portal-20261225-v1/);
  assert.match(sw, /"contabilidade": \[/);
  assert.match(sw, /\.\/contabilidade\.html/);
  assert.match(sw, /contabilidade\.js\?v=contabilidade-20261224-v4/);
});
test('so as seis cores oficiais', () => {
  const cores = [...css.matchAll(/#[0-9A-Fa-f]{6}/g)].map(m => m[0].toUpperCase());
  const oficiais = new Set(['#7B0636', '#191316', '#343137', '#C77B9C', '#F6F5F6', '#FFFFFF']);
  for (const c of cores) assert.ok(oficiais.has(c), 'cor fora do padrao: ' + c);
});

test('login profissional: marca vinho, beneficios, primeiro acesso e celular', () => {
  const html2 = html, css2 = css;
  assert.match(html2, /Holerites e espelhos das suas empresas, num lugar só/);
  assert.doesNotMatch(html2, /A folha das suas empresas/);
  assert.match(html2, /Minhas empresas/);
  assert.match(html2, /Espelhos de ponto/);
  assert.match(html2, /aguardando fechamento/);
  assert.match(html2, /senha que você mesmo definiu pelo link do convite/);
  assert.doesNotMatch(html2, /senha temporária/);
  assert.match(html2, /Ainda não tem acesso\?/);
  assert.match(html2, /certus-logo-white\.png/);
  assert.match(html2, /contabilidade\.css\?v=contabilidade-20261224-v3/);
  assert.match(html2, /contabilidade\.js\?v=contabilidade-20261224-v4/);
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

test('convite e vínculo: telas próprias, endpoints combinados, token fora da URL', () => {
  assert.match(html, /id="acc-invite-form"/);
  assert.match(html, /id="acc-invite-password"[^>]*autocomplete="new-password"/);
  assert.match(html, /id="acc-invite-confirm"/);
  assert.match(html, /data-toggle-for="acc-invite-password"/);
  assert.match(html, /id="acc-link-form"/);
  assert.match(html, /id="acc-link-password"[^>]*autocomplete="current-password"/);
  assert.match(html, /id="acc-token-error"/);
  assert.match(html, /Peça um convite novo à empresa/);
  assert.match(js, /params\.get\('convite'\)/);
  assert.match(js, /params\.get\('vinculo'\)/);
  assert.match(js, /\/api\/accounting\/invite\/' \+ encodeURIComponent\(inviteToken\) \+ '\/accept'/);
  assert.match(js, /\/api\/accounting\/link\/' \+ encodeURIComponent\(linkToken\) \+ '\/confirm'/);
  assert.match(js, /replaceState\(null, '', location\.pathname\)/);
  assert.doesNotMatch(js, /temporary_password|senha temporária/);
  // Senha do convite: mínimo 14 e confirmação igual antes de enviar.
  assert.match(js, /password\.length < 14/);
  assert.match(js, /As senhas digitadas não coincidem/);
});

test('2FA contabilidade: código no login e cadastro com QR/segredo', () => {
  assert.match(html, /id="acc-totp-form"/);
  assert.match(html, /id="acc-totp-code"[^>]*inputmode="numeric"[^>]*maxlength="6"/);
  assert.match(html, /id="acc-setup-form"/);
  assert.match(html, /id="acc-qr"/);
  assert.match(html, /id="acc-secret"/);
  assert.match(html, /id="acc-setup-code"/);
  assert.match(html, /totp-qr\.js\?v=totp-qr-20261222-v1/);
  assert.match(js, /CertusTotpQr\?\.render/);
  assert.match(js, /secretEl\.textContent/);
  // Contrato exato da API (PR #311): confirma em mfa/confirm com
  // setup_token+code; login com 2FA repete com totp_code. Nenhuma
  // rota inventada de verificação/setup.
  assert.match(js, /\/api\/accounting\/mfa\/confirm/);
  assert.match(js, /setup_token: setupState\.setupToken, code/);
  assert.match(js, /totp_code: code/);
  assert.match(js, /totp_required/);
  assert.doesNotMatch(js, /totp\/verify|totp\/setup|totp\/confirm|challenge_token:/);
  // Sem modal nativo.
  assert.doesNotMatch(js, /window\.alert|window\.confirm|window\.prompt|showModal/);
});

test('authState: contrato exato da API (setup sem token, totp_required, entrar)', () => {
  const pure = require('./contabilidade.js');
  // Login sem 2FA / aceite do convite: setup SEM token de sessão.
  const setup = pure.authState({ ok: true, mfa_setup_required: true, mfaSetupRequired: true,
    setup_token: 'setup-1', setupToken: 'setup-1', totp_secret: 'ABCDEF',
    otpauth_url: 'otpauth://totp/Certus:a%40b.com.br?secret=ABCDEF&issuer=Certus',
    expires_in: 600, user: { id: '1', name: 'Cont', email: 'a@b.com.br' } });
  assert.equal(setup.kind, 'setup');
  assert.equal(setup.setupToken, 'setup-1');
  assert.equal(setup.secret, 'ABCDEF');
  assert.equal(setup.token, '');
  // Login com 2FA sem código: 401 totp_required vira tela de código.
  assert.equal(pure.authState({ code: 'totp_required', mfa_required: true }).kind, 'challenge');
  assert.equal(pure.isTotpRequiredError({ status: 401, code: 'totp_required', data: { mfa_required: true } }), true);
  assert.equal(pure.isTotpRequiredError({ status: 401, code: 'totp_invalid', data: { mfa_required: true } }), false);
  assert.equal(pure.isTotpRequiredError({ status: 401, code: '', data: {} }), false);
  // Sucesso (login com código ou mfa/confirm): token entra.
  assert.equal(pure.authState({ token: 't', role: 'accounting', mfa_enabled: true,
    user: { email: 'a@b.com.br' } }).kind, 'token');
  // Vínculo confirmado: sem token, sem setup -> none (volta p/ entrar).
  assert.equal(pure.authState({ ok: true, status: 'active', company_name: 'Empresa' }).kind, 'none');
  assert.equal(pure.authState({}).kind, 'none');
  assert.equal(pure.authState(null).kind, 'none');
  assert.equal(pure.codeOk('123456'), true);
  assert.equal(pure.codeOk('12345'), false);
  // Token expirado x senha errada são erros diferentes na tela.
  assert.equal(pure.isTokenError(400, 'invite_invalid', ''), true);
  assert.equal(pure.isTokenError(401, 'password_incorrect', 'Senha incorreta'), false);
  assert.equal(pure.isPasswordError(401, 'password_incorrect', ''), true);
});

(() => {
'use strict';
/* Acesso da contabilidade (24/12/2026, achados 1 e 5):
   - Primeiro acesso é por CONVITE: contabilidade.html?convite=<token>
     abre "criar senha" (a senha é só dela, a empresa nunca vê) e depois
     o cadastro obrigatório do 2FA (QR/segredo manual + código).
   - Empresa nova para quem já tem conta: ?vinculo=<token> pede a senha
     atual para confirmar — vínculo só ativa com a confirmação dela.
   - Login: e-mail + senha; se a API pedir o código do autenticador,
     mostramos o campo de código; se pedir o cadastro do 2FA, mostramos
     QR/segredo + confirmação antes de entrar.
   Contrato EXATO da API publicada (PR #311, reconciliado 24/12/2026):
   - GET /api/accounting/invite/:token | /link/:token ->
     {kind, requires_password_setup, requires_current_password} ou
     400 {code:'invite_invalid'}; a tela segue o requires_*.
   - POST /api/accounting/invite/:token/accept {password} ->
     {mfa_setup_required:true, setup_token, totp_secret, otpauth_url}
     SEM token de sessão (409 {code:'use_link_confirm'} se já ativa).
   - POST /api/accounting/link/:token/confirm {password} (senha atual) ->
     {ok, status:'active', company_name} sem token
     (401 {code:'password_incorrect'} mantém o vínculo pendente).
   - POST /api/accounting/login {email, password}:
     sem 2FA cadastrado -> 200 {mfa_setup_required:true, setup_token,
     totp_secret, otpauth_url} SEM token (cada login gera segredo novo);
     com 2FA e sem código -> 401 {code:'totp_required',
     mfa_required:true} e a tela repete o login com totp_code;
     código errado -> 401 {code:'totp_invalid'}.
   - POST /api/accounting/mfa/confirm {setup_token, code} -> só então
     {token, role:'accounting', mfa_enabled:true, user}.
   Token inválido/expirado nunca vira beco: a tela explica e manda pedir
   convite novo ao titular da empresa. Sem modal nativo. */
const API = 'https://certus-api.onrender.com';
const tokenKey = 'certus_token', userKey = 'certus_user';

/* ===== Lógica pura (testável sem DOM) ===== */
function secretFromOtpauth(url) {
  const m = String(url || '').match(/[?&]secret=([^&]+)/i);
  return m ? decodeURIComponent(m[1]).replace(/\s+/g, '') : '';
}
/* Lê a resposta EXATA da API (login, aceite do convite, confirmação do
   cadastro 2FA) e diz o próximo passo: 'setup' (cadastrar 2FA com
   setup_token + totp_secret + otpauth_url, sem sessão), 'challenge'
   (informar o código e repetir o login com totp_code), 'token'
   (entrar) ou 'none' (ex.: vínculo confirmado, sem sessão). */
function authState(d) {
  if (!d || typeof d !== 'object') return { kind: 'none' };
  const otpauthUrl = String(d.otpauth_url || '');
  const base = {
    secret: String(d.totp_secret || '') || secretFromOtpauth(otpauthUrl),
    otpauthUrl,
    setupToken: String(d.setup_token || d.setupToken || ''),
    token: String(d.token || ''),
    user: d.user || null,
    account: String(d.user?.email || ''),
    expiresIn: Number(d.expires_in) || 0,
  };
  if (d.mfa_setup_required === true || d.mfaSetupRequired === true) {
    return { kind: 'setup', ...base };
  }
  if (d.code === 'totp_required' || d.mfa_required === true) {
    return { kind: 'challenge', ...base };
  }
  if (base.token) return { kind: 'token', ...base };
  return { kind: 'none', ...base };
}
/* Login com 2FA já cadastrado e sem código: a API responde 401
   {code:'totp_required', mfa_required:true} — não é senha errada, é o
   pedido do código; a tela repete o login com totp_code. */
const isTotpRequiredError = err =>
  Number(err?.status) === 401
  && (err?.code === 'totp_required'
    || (!err?.code && err?.data?.mfa_required === true));
const isPasswordError = (status, code, message) =>
  /password|senha/i.test(String(code || ''))
  || /senha (incorreta|inválida|invalida|não confere|nao confere)|password.*(incorrect|invalid|mismatch)/i.test(String(message || ''));
function isTokenError(status, code, message) {
  if (isPasswordError(status, code, message)) return false;
  const text = String(code || '') + ' ' + String(message || '');
  return /token|convite|v[ií]nculo|expir|inv[aá]lid|utilizado|already.?used|cancelad/i.test(text)
    && [0, 400, 401, 403, 404, 410].includes(Number(status) || 0);
}
const codeOk = v => /^\d{6}$/.test(String(v || '').replace(/\s+/g, ''));
const pure = Object.freeze({ authState, isTokenError, isPasswordError, isTotpRequiredError, codeOk, secretFromOtpauth });
if (typeof document === 'undefined') {
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  return; // testes (node) só usam a lógica pura
}
if (typeof window !== 'undefined') window.CertusContabilidadePure = pure;

/* ===== Tela ===== */
const $ = s => document.querySelector(s);
const message = $('#acc-message');
const titleEl = $('#acc-title');
const subEl = $('#acc-sub');
const noteEl = document.querySelector('.acc-note');
const forms = {
  login: $('#acc-login-form'),
  reset: $('#acc-reset-form'),
  totp: $('#acc-totp-form'),
  setup: $('#acc-setup-form'),
  invite: $('#acc-invite-form'),
  link: $('#acc-link-form'),
  token: $('#acc-token-error'),
};
const TITLES = {
  login: 'Entrar na sua conta',
  reset: 'Recuperar senha',
  totp: 'Verificação em duas etapas',
  setup: 'Ativar a verificação em duas etapas',
  invite: 'Criar sua senha',
  link: 'Confirmar vínculo com a empresa',
  token: 'Este link não vale mais',
};

function show(text, ok = false) {
  message.hidden = !text;
  message.textContent = text || '';
  message.className = 'acc-message' + (ok ? ' ok' : '');
  if (text && !ok) message.focus({ preventScroll: false });
}
function showForm(name) {
  for (const [key, el] of Object.entries(forms)) if (el) el.hidden = key !== name;
  if (titleEl) titleEl.textContent = TITLES[name] || TITLES.login;
  if (subEl) subEl.hidden = name !== 'login';
  if (noteEl) noteEl.hidden = !(name === 'login' || name === 'reset');
}
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
function markInvalid(input, bad) {
  if (!input) return;
  const wrap = input.closest ? input.closest('.acc-input') : null;
  if (wrap) wrap.setAttribute('aria-invalid', String(!!bad));
  input.setAttribute('aria-invalid', String(!!bad));
  if (bad) input.focus();
}
function bindToggle(btn, input) {
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.textContent = reveal ? 'Ocultar' : 'Mostrar';
    btn.setAttribute('aria-pressed', String(reveal));
    input.focus();
  });
}
async function api(path, body, token) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let r;
  try {
    r = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body || {}),
      signal: controller.signal
    });
  } catch {
    throw Error('Não foi possível falar com o servidor. Confira a conexão e tente novamente.');
  } finally { clearTimeout(timer); }
  let data = {};
  try { data = await r.json(); } catch { /* resposta sem corpo */ }
  if (!r.ok) {
    const err = new Error(data.error || 'Não foi possível concluir. Confira os dados e tente novamente.');
    err.status = r.status; err.code = data.code || ''; err.data = data;
    throw err;
  }
  return data;
}
/* GET sem login, só para validar o link do e-mail ao abrir
   (invite/link): 400 {code:'invite_invalid'} = link morto. */
async function apiGet(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let r;
  try {
    r = await fetch(API + path, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
  } catch {
    throw Error('Não foi possível falar com o servidor. Confira a conexão e tente novamente.');
  } finally { clearTimeout(timer); }
  let data = {};
  try { data = await r.json(); } catch { /* resposta sem corpo */ }
  if (!r.ok) {
    const err = new Error(data.error || 'Não foi possível concluir. Confira os dados e tente novamente.');
    err.status = r.status; err.code = data.code || ''; err.data = data;
    throw err;
  }
  return data;
}
function busy(btn, on, label) {
  if (!btn) return;
  btn.disabled = on;
  btn.setAttribute('aria-busy', String(on));
  if (label) btn.textContent = label;
}

const params = new URLSearchParams(location.search);
let inviteToken = params.get('convite') || '';
let linkToken = params.get('vinculo') || '';
/* Token fora da barra de endereço assim que a tela abre: ele já cumpriu
   o papel de chegar até aqui e não precisa ficar em histórico/print. */
if ((inviteToken || linkToken) && window.history?.replaceState) {
  try { window.history.replaceState(null, '', location.pathname); } catch { /* segue */ }
}

/* Já logado como contabilidade nesta aba: entra direto no painel —
   exceto abrindo convite/vínculo, que é justamente para confirmar. */
if (!inviteToken && !linkToken) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(userKey) || 'null');
    if (sessionStorage.getItem(tokenKey) && saved && saved.role === 'accounting') {
      location.replace('./?view=holerites');
      return;
    }
  } catch { /* segue para o formulário */ }
}

const loginForm = forms.login;
const resetForm = forms.reset;
if (!inviteToken && !linkToken && params.get('senha-alterada') === '1') {
  show('Senha alterada. Entre novamente com a nova senha.', true);
}

bindToggle($('#acc-show-password'), loginForm.querySelector('[name="password"]'));
bindToggle($('#acc-show-new-password'), resetForm.querySelector('[name="new_password"]'));
document.querySelectorAll('[data-toggle-for]').forEach(btn => {
  bindToggle(btn, document.getElementById(btn.dataset.toggleFor));
});
const capsHint = $('#acc-caps');
loginForm.querySelector('[name="password"]').addEventListener('keyup', e => {
  if (capsHint && typeof e.getModifierState === 'function') capsHint.hidden = !e.getModifierState('CapsLock');
});
const passHint = $('#acc-pass-hint');
resetForm.querySelector('[name="new_password"]').addEventListener('input', e => {
  const n = e.currentTarget.value.length;
  if (!passHint) return;
  passHint.textContent = n >= 14 ? 'Tamanho certo. Guarde essa senha só para você.'
    : 'Use pelo menos 14 caracteres (' + n + ' de 14). Uma frase que só você sabe funciona bem.';
  passHint.classList.toggle('ok', n >= 14);
});
const inviteHint = $('#acc-invite-hint');
forms.invite.querySelector('[name="password"]').addEventListener('input', e => {
  const n = e.currentTarget.value.length;
  if (!inviteHint) return;
  inviteHint.textContent = n >= 14 ? 'Tamanho certo. Guarde essa senha só para você.'
    : 'Use pelo menos 14 caracteres (' + n + ' de 14). Uma frase que só você sabe funciona bem.';
  inviteHint.classList.toggle('ok', n >= 14);
});

async function enterPanel(d) {
  const token = d.token || d.access_token;
  if (!token) throw Error('O servidor não devolveu o acesso. Tente novamente.');
  let user = { ...(d.user || {}), role: 'accounting', must_change_password: d.must_change_password === true, capabilities: d.capabilities || { payslips: true } };
  sessionStorage.setItem(tokenKey, token);
  sessionStorage.setItem(userKey, JSON.stringify(user));
  try {
    const r = await fetch(API + '/api/accounting/me', { headers: { 'Accept': 'application/json', Authorization: 'Bearer ' + token } });
    if (r.ok) {
      const profile = await r.json();
      user = { ...user, ...profile, role: 'accounting' };
      sessionStorage.setItem(userKey, JSON.stringify(user));
    }
  } catch { /* o painel valida a sessão ao abrir */ }
  location.replace('./?view=holerites');
}

let totpState = null;
let setupState = null;

function clearSetupSecrets() {
  const secretEl = $('#acc-secret');
  if (secretEl) secretEl.textContent = '';
  const qrEl = $('#acc-qr');
  if (qrEl) qrEl.innerHTML = '';
  if (setupState) setupState.secret = '';
}
function renderSetup() {
  const secretEl = $('#acc-secret');
  const qrEl = $('#acc-qr');
  const secret = setupState?.secret || '';
  if (secretEl) secretEl.textContent = secret.replace(/(.{4})/g, '$1 ').trim();
  if (qrEl) {
    qrEl.innerHTML = '';
    if (secret && window.CertusTotpQr?.render) {
      window.CertusTotpQr.render(qrEl, {
        secret,
        issuer: 'Certus',
        account: setupState.account || 'Contabilidade',
        otpauthUrl: setupState.otpauthUrl || undefined,
      });
    }
  }
}
function showSetup(state) {
  setupState = state;
  showForm('setup');
  show('');
  renderSetup();
  if (!setupState.secret || !setupState.setupToken) {
    /* Sem segredo/setup_token não há cadastro possível nesta tela:
       entrar de novo gera um segredo pendente novo na API. */
    show('Não foi possível gerar o QR Code agora. Volte para entrar e tente de novo — um novo código de cadastro será gerado; se repetir, peça ajuda ao suporte Certus.');
  }
  forms.setup.querySelector('[name="code"]').focus();
}
function showTotp(state) {
  totpState = state;
  showForm('totp');
  show('Senha conferida. Informe o código do seu aplicativo autenticador.', true);
  const input = forms.totp.querySelector('[name="code"]');
  input.value = '';
  input.focus();
}
function showLoginSuccess(text) {
  totpState = null;
  clearSetupSecrets();
  setupState = null;
  showForm('login');
  show(text, true);
  loginForm.querySelector('[name="password"]').focus();
}

/* Próximo passo depois de qualquer resposta de autenticação, no
   contrato exato: setup (mfa_setup_required, sem sessão) mostra o
   QR/chave; challenge pede o código; token entra. O aceite do convite
   devolve o mesmo setup do login sem 2FA — nada de sessão antes de
   confirmar em /api/accounting/mfa/confirm. */
async function handleAuth(d, ctx = {}) {
  const st = authState(d);
  const email = ctx.email || st.account || '';
  if (st.kind === 'setup') {
    showSetup({ ...st, account: st.account || email });
    return true;
  }
  if (st.kind === 'challenge') {
    showTotp({ email, password: ctx.password || '' });
    return true;
  }
  if (st.kind === 'token') {
    await enterPanel(d);
    return true;
  }
  return false;
}

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  const email = String(loginForm.querySelector('[name="email"]').value || '').trim();
  const password = String(loginForm.querySelector('[name="password"]').value || '');
  const emailInput = loginForm.querySelector('[name="email"]');
  const passInput = loginForm.querySelector('[name="password"]');
  markInvalid(emailInput, false); markInvalid(passInput, false);
  if (!emailOk(email)) { show('Confira o e-mail: ele precisa ser o endereço convidado pela empresa, como voce@contabilidade.com.br.'); markInvalid(emailInput, true); return; }
  if (!password) { show('Informe sua senha — a que você definiu pelo link do convite.'); markInvalid(passInput, true); return; }
  if (!navigator.onLine) { show('Você está sem internet agora. Confira a conexão e tente de novo.'); return; }
  const btn = $('#acc-submit');
  busy(btn, true, 'Verificando acesso…');
  show('');
  try {
    const d = await api('/api/accounting/login', { email, password });
    if (!(await handleAuth(d, { email, password }))) {
      throw Error('O servidor não devolveu o acesso. Tente novamente.');
    }
  } catch (err) {
    /* Com 2FA cadastrado e sem código a API responde 401
       totp_required: senha conferida, falta o código. */
    if (isTotpRequiredError(err)) showTotp({ email, password });
    else show(err.message);
  }
  busy(btn, false, 'Entrar');
});

forms.totp.addEventListener('submit', async e => {
  e.preventDefault();
  if (!totpState) { showForm('login'); return; }
  const input = forms.totp.querySelector('[name="code"]');
  const code = String(input.value || '').replace(/\s+/g, '');
  if (!codeOk(code)) { show('Informe o código de 6 dígitos do aplicativo autenticador.'); markInvalid(input, true); return; }
  const btn = $('#acc-totp-submit');
  busy(btn, true, 'Confirmando código…');
  try {
    /* Contrato exato: repete o login com totp_code (sem rota de
       verificação separada e sem challenge_token). */
    const d = await api('/api/accounting/login',
      { email: totpState.email, password: totpState.password, totp_code: code });
    if (!(await handleAuth(d, { email: totpState.email, password: totpState.password }))) {
      throw Error('O servidor não devolveu o acesso. Entre novamente.');
    }
    totpState = null;
  } catch (err) {
    show(err.code === 'totp_invalid' || err.code === 'totp_required'
      ? 'Código não confere. Confira o aplicativo autenticador — o código muda a cada 30 segundos — e tente de novo.'
      : err.code === 'totp_rate_limited'
        ? 'Muitas tentativas de código. Aguarde um pouco e tente de novo com o código atual do aplicativo.'
        : err.message);
    input.value = '';
    input.focus();
  }
  busy(btn, false, 'Confirmar código e entrar');
});
$('#acc-totp-back').addEventListener('click', () => {
  totpState = null;
  loginForm.querySelector('[name="password"]').value = '';
  showForm('login');
  show('');
});

forms.setup.addEventListener('submit', async e => {
  e.preventDefault();
  if (!setupState) { showForm('login'); return; }
  const input = forms.setup.querySelector('[name="code"]');
  const code = String(input.value || '').replace(/\s+/g, '');
  if (!codeOk(code)) { show('Informe o código de 6 dígitos que o aplicativo autenticador mostra agora.'); markInvalid(input, true); return; }
  if (!setupState.setupToken) {
    show('Este cadastro expirou. Volte para entrar e tente de novo — um novo QR Code será gerado.');
    return;
  }
  const btn = $('#acc-setup-submit');
  busy(btn, true, 'Ativando verificação…');
  try {
    /* Contrato exato: confirma com setup_token + code e só então a
       API entrega a sessão plena (token). */
    const d = await api('/api/accounting/mfa/confirm',
      { setup_token: setupState.setupToken, code });
    const account = setupState.account;
    clearSetupSecrets();
    if (await handleAuth(d, { email: account })) { setupState = null; return; }
    showLoginSuccess('Verificação em duas etapas ativada. Entre com seu e-mail, sua senha e o código do autenticador.');
  } catch (err) {
    /* QR e chave continuam na tela: código errado não obriga a recomeçar.
       Setup vencido/reusado (10 min) pede entrar de novo p/ novo QR. */
    show(err.code === 'totp_invalid' || /c[oó]digo/i.test(err.message)
      ? 'Código não confere. Confira se o aplicativo leu o QR Code desta tela e informe o código atual de 6 dígitos.'
      : err.code === 'totp_rate_limited'
        ? 'Muitas tentativas de código. Aguarde um pouco e tente de novo com o código atual do aplicativo.'
        : err.status === 401 || err.status === 409
          ? 'Este cadastro expirou. Volte para entrar e tente de novo — um novo QR Code será gerado.'
          : err.message);
    input.value = '';
    input.focus();
  }
  busy(btn, false, 'Ativar verificação e continuar');
});
$('#acc-setup-back').addEventListener('click', () => {
  clearSetupSecrets();
  setupState = null;
  showForm('login');
  show('');
});
$('#acc-secret-copy')?.addEventListener('click', async e => {
  const secret = setupState?.secret || '';
  if (!secret) return;
  try {
    await navigator.clipboard.writeText(secret);
    e.currentTarget.textContent = 'Copiada';
  } catch { e.currentTarget.textContent = 'Copie manualmente'; }
});

forms.invite.addEventListener('submit', async e => {
  e.preventDefault();
  const passwordInput = forms.invite.querySelector('[name="password"]');
  const confirmInput = forms.invite.querySelector('[name="confirm"]');
  const password = String(passwordInput.value || '');
  markInvalid(passwordInput, false); markInvalid(confirmInput, false);
  if (password.length < 14) { show('A senha precisa de pelo menos 14 caracteres. Uma frase que só você sabe funciona bem.'); markInvalid(passwordInput, true); return; }
  if (password !== String(confirmInput.value || '')) { show('As senhas digitadas não coincidem. Confira e tente de novo.'); markInvalid(confirmInput, true); return; }
  const btn = $('#acc-invite-submit');
  busy(btn, true, 'Criando sua senha…');
  show('');
  try {
    const d = await api('/api/accounting/invite/' + encodeURIComponent(inviteToken) + '/accept', { password });
    passwordInput.value = ''; confirmInput.value = '';
    if (!(await handleAuth(d, {}))) {
      showLoginSuccess('Senha criada. Entre com seu e-mail e a senha que você acabou de criar — o cadastro da verificação em duas etapas será pedido no acesso.');
    }
  } catch (err) {
    if (err.code === 'use_link_confirm') {
      /* Conta já ativa: este link não cria senha; o vínculo confirma
         com a senha atual pelo link de vínculo do e-mail. */
      showLoginSuccess('Sua conta já existe. Para vincular esta empresa, use o link de confirmação de vínculo do e-mail e informe sua senha atual — ou entre normalmente se o vínculo já estiver ativo.');
    }
    else if (err.code === 'invite_invalid' || isTokenError(err.status, err.code, err.message)) { showForm('token'); show(''); }
    else show(err.message);
  }
  busy(btn, false, 'Criar senha e continuar');
});

forms.link.addEventListener('submit', async e => {
  e.preventDefault();
  const passwordInput = forms.link.querySelector('[name="password"]');
  const password = String(passwordInput.value || '');
  if (!password) { show('Informe sua senha atual para confirmar o vínculo.'); markInvalid(passwordInput, true); return; }
  const btn = $('#acc-link-submit');
  busy(btn, true, 'Confirmando vínculo…');
  show('');
  try {
    const d = await api('/api/accounting/link/' + encodeURIComponent(linkToken) + '/confirm', { password });
    passwordInput.value = '';
    if (!(await handleAuth(d, { password }))) {
      showLoginSuccess('Vínculo confirmado. A empresa já aparece na sua conta — entre para ver.');
    }
  } catch (err) {
    passwordInput.value = '';
    if (err.code === 'use_invite_accept') {
      show('Sua conta ainda não tem senha. Use o link de convite do e-mail para criar sua senha e ativar a verificação em duas etapas.');
    }
    else if (err.code === 'invite_invalid' || isTokenError(err.status, err.code, err.message)) { showForm('token'); show(''); }
    else if (err.code === 'password_incorrect' || isPasswordError(err.status, err.code, err.message)) {
      show('Senha incorreta. Confira sua senha atual e tente de novo — o vínculo ainda não foi confirmado.');
      passwordInput.focus();
    } else show(err.message);
  }
  busy(btn, false, 'Confirmar vínculo');
});
$('#acc-link-back').addEventListener('click', () => { showForm('login'); show(''); });
$('#acc-token-login').addEventListener('click', () => { showForm('login'); show(''); });

$('#acc-forgot').addEventListener('click', () => {
  showForm('reset');
  const email = loginForm.querySelector('[name="email"]').value;
  if (email) resetForm.querySelector('[name="email"]').value = email;
  show('');
  resetForm.querySelector('[name="email"]').focus();
});
$('#acc-back-login').addEventListener('click', () => {
  showForm('login');
  show('');
});

let resetRequested = false;
resetForm.addEventListener('submit', async e => {
  e.preventDefault();
  const email = String(resetForm.querySelector('[name="email"]').value || '').trim();
  const resetEmailInput = resetForm.querySelector('[name="email"]');
  markInvalid(resetEmailInput, false);
  if (!emailOk(email)) { show('Confira o e-mail: informe o endereço da sua conta de contabilidade.'); markInvalid(resetEmailInput, true); return; }
  if (!resetRequested) {
    const btn = $('#acc-reset-request');
    busy(btn, true, 'Enviando…');
    try {
      await api('/api/accounting/password-reset/request', { email });
      resetRequested = true;
      $('#acc-step-1').removeAttribute('aria-current');
      $('#acc-step-2').setAttribute('aria-current', 'step');
      $('#acc-reset-confirm').hidden = false;
      btn.hidden = true;
      show('Se esse e-mail tiver conta de contabilidade, o código chegou nele. Informe o código e a senha nova.', true);
      resetForm.querySelector('[name="code"]').focus();
    } catch (err) { show(err.message); }
    busy(btn, false, 'Enviar código');
    return;
  }
  const code = String(resetForm.querySelector('[name="code"]').value || '').trim();
  const newPassword = String(resetForm.querySelector('[name="new_password"]').value || '');
  if (!code) { show('Informe o código recebido por e-mail.'); return; }
  if (newPassword.length < 14) { show('A senha nova precisa de pelo menos 14 caracteres.'); return; }
  const btn = $('#acc-reset-confirm-btn');
  busy(btn, true, 'Criando senha…');
  try {
    await api('/api/accounting/password-reset/confirm', { email, code, new_password: newPassword });
    showForm('login');
    loginForm.querySelector('[name="email"]').value = email;
    show('Senha nova criada. Entre com ela e o código do autenticador.', true);
    loginForm.querySelector('[name="password"]').focus();
  } catch (err) { show(err.message); }
  busy(btn, false, 'Criar senha nova');
});
$('#acc-reset-resend')?.addEventListener('click', async e => {
  const email = String(resetForm.querySelector('[name="email"]').value || '').trim();
  if (!emailOk(email)) { show('Confira o e-mail antes de pedir outro código.'); return; }
  const btn = e.currentTarget;
  busy(btn, true, 'Enviando de novo…');
  try {
    await api('/api/accounting/password-reset/request', { email });
    show('Enviamos outro código para ' + email + '. Use o mais recente.', true);
    resetForm.querySelector('[name="code"]').focus();
  } catch (err) { show(err.message); }
  busy(btn, false, 'Não chegou? Enviar o código de novo');
});

/* Abertura por convite/vínculo: a tela certa já vem aberta e o link é
   validado na API (GET invite/link): link morto cai direto na tela de
   pedir convite novo, e o requires_* decide a tela (criar senha x
   confirmar com a senha atual). Falha de rede não bloqueia o
   formulário — o envio mostra o erro. */
if (inviteToken || linkToken) {
  const kind = inviteToken ? 'invite' : 'link';
  const token = inviteToken || linkToken;
  showForm(kind);
  forms[kind].querySelector('[name="password"]').focus();
  apiGet('/api/accounting/' + kind + '/' + encodeURIComponent(token))
    .then(info => {
      if (info?.requires_password_setup && kind !== 'invite') {
        inviteToken = token; linkToken = '';
        showForm('invite');
        forms.invite.querySelector('[name="password"]').focus();
      } else if (info?.requires_current_password && kind !== 'link') {
        linkToken = token; inviteToken = '';
        showForm('link');
        forms.link.querySelector('[name="password"]').focus();
      }
    })
    .catch(err => {
      if (err.code === 'invite_invalid') { showForm('token'); show(''); }
    });
} else {
  showForm('login');
}
})();

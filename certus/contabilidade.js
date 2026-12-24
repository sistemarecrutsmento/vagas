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
   Contrato assumido com a API (defensivo a nomes equivalentes):
   - POST /api/accounting/invite/:token/accept {password}
   - POST /api/accounting/link/:token/confirm {password}
   - login pedindo código: {two_factor_required:true, challenge_token,
     expires_in} -> POST /api/accounting/totp/verify {challenge_token, code}
     (fallback de rota inexistente: /api/auth/totp/verify, mesmo corpo;
     sem challenge_token, reenvia o login com {email,password,code})
   - cadastro 2FA: {totp_setup_required:true, challenge_token|token,
     secret, otpauth_url} -> confirma em /api/accounting/totp/setup/confirm
     {challenge_token, code} ou, com token, /api/accounting/totp/confirm
     {code} (segredo buscado em POST /api/accounting/totp/setup se não vier)
   Token inválido/expirado nunca vira beco: a tela explica e manda pedir
   convite novo ao titular da empresa. Sem modal nativo. */
const API = 'https://certus-api.onrender.com';
const tokenKey = 'certus_token', userKey = 'certus_user';

/* ===== Lógica pura (testável sem DOM) ===== */
const pick = (obj, keys) => {
  for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  return '';
};
const safeApiPath = v => {
  const s = String(v || '').trim();
  return /^\/api\/[A-Za-z0-9/_-]+$/.test(s) ? s : '';
};
function secretFromOtpauth(url) {
  const m = String(url || '').match(/[?&]secret=([^&]+)/i);
  return m ? decodeURIComponent(m[1]).replace(/\s+/g, '') : '';
}
/* Lê a resposta da API (login, convite, vínculo, confirmações) e diz o
   próximo passo: 'setup' (cadastrar 2FA), 'challenge' (informar código),
   'token' (entrar) ou 'none'. Aceita os nomes equivalentes que a API
   pode usar, para a tela não quebrar por um nome de campo. */
function authState(d) {
  if (!d || typeof d !== 'object') return { kind: 'none' };
  const nested = [d.totp_setup, d.mfa_setup, d.two_factor_setup, d.setup, d.enrollment]
    .find(v => v && typeof v === 'object') || {};
  const secret = String(pick(d, ['secret', 'totp_secret', 'manual_key', 'setup_secret'])
    || pick(nested, ['secret', 'totp_secret', 'manual_key', 'setup_secret']) || '');
  const otpauthUrl = String(pick(d, ['otpauth_url', 'otpauthUrl', 'provisioning_uri'])
    || pick(nested, ['otpauth_url', 'otpauthUrl', 'provisioning_uri']) || '');
  const challengeToken = String(pick(d, ['challenge_token', 'challengeToken', 'mfa_token', 'totp_challenge'])
    || pick(nested, ['challenge_token', 'challengeToken']) || '');
  const token = String(d.token || d.access_token || nested.token || '');
  const setupFlag = [d.totp_setup_required, d.mfa_setup_required,
    d.two_factor_setup_required, d.requires_totp_setup, d.setup_required,
    d.enrollment_required, d.must_setup_totp, nested.required].some(v => v === true);
  const challengeFlag = [d.two_factor_required, d.totp_required, d.mfa_required,
    d.requires_2fa, d.requires_totp, d.code_required].some(v => v === true);
  const base = {
    secret: secret || secretFromOtpauth(otpauthUrl),
    otpauthUrl,
    challengeToken,
    token,
    user: d.user || null,
    account: String(pick(d, ['account', 'email']) || d.user?.email || nested.account || ''),
    verifyPath: safeApiPath(pick(d, ['verify_path', 'totp_verify_path', 'verify_url'])),
    confirmPath: safeApiPath(pick(d, ['setup_confirm_path', 'confirm_path', 'totp_confirm_path'])
      || pick(nested, ['confirm_path', 'setup_confirm_path'])),
    expiresIn: Number(d.expires_in) || 0,
  };
  if (setupFlag || (base.secret && !challengeFlag)) return { kind: 'setup', ...base };
  if (challengeFlag || (challengeToken && !token)) return { kind: 'challenge', ...base };
  if (token) return { kind: 'token', ...base };
  if (base.secret) return { kind: 'setup', ...base };
  return { kind: 'none', ...base };
}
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
const pure = Object.freeze({ authState, isTokenError, isPasswordError, codeOk, secretFromOtpauth, safeApiPath });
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
/* Tenta as rotas candidatas em ordem, só seguindo para a próxima quando
   a anterior não existe (404/405) — erro de código/senha nunca repete
   em outra rota, para não gastar tentativas do limitador. */
async function apiFirst(attempts) {
  let lastError = null;
  for (const [path, body, token] of attempts) {
    try { return await api(path, body, token); }
    catch (e) {
      lastError = e;
      if (e.status !== 404 && e.status !== 405) throw e;
    }
  }
  throw lastError || new Error('Não foi possível concluir agora.');
}
function busy(btn, on, label) {
  if (!btn) return;
  btn.disabled = on;
  btn.setAttribute('aria-busy', String(on));
  if (label) btn.textContent = label;
}

const params = new URLSearchParams(location.search);
const inviteToken = params.get('convite') || '';
const linkToken = params.get('vinculo') || '';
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
async function showSetup(state) {
  setupState = state;
  showForm('setup');
  show('');
  renderSetup();
  if (!setupState.secret) {
    /* API pediu o cadastro mas não mandou o segredo: busca na rota de
       setup (com o token restrito ou com o desafio do login/convite). */
    try {
      const d = setupState.token
        ? await api('/api/accounting/totp/setup', {}, setupState.token)
        : await api('/api/accounting/totp/setup', { challenge_token: setupState.challengeToken });
      const st = authState(d);
      setupState = { ...setupState, secret: st.secret, otpauthUrl: st.otpauthUrl || setupState.otpauthUrl,
        account: st.account || setupState.account, confirmPath: st.confirmPath || setupState.confirmPath,
        challengeToken: st.challengeToken || setupState.challengeToken, token: st.token || setupState.token };
      renderSetup();
    } catch (e) {
      show('Não foi possível gerar o QR Code agora. ' + e.message
        + ' Volte para entrar e tente de novo; se repetir, peça ajuda ao suporte Certus.');
    }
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

/* Próximo passo depois de qualquer resposta de autenticação.
   forceSetup: logo após aceitar o convite, o 2FA é obrigatório mesmo se
   a API só devolver o token — buscamos o cadastro antes de entrar. */
async function handleAuth(d, ctx = {}) {
  const st = authState(d);
  const email = ctx.email || st.account || '';
  if (st.kind === 'setup') {
    await showSetup({ ...st, account: st.account || email, password: ctx.password || '' });
    return true;
  }
  if (st.kind === 'challenge') {
    showTotp({ ...st, email, password: ctx.password || '' });
    return true;
  }
  if (st.kind === 'token') {
    if (ctx.forceSetup) {
      try {
        const setup = await api('/api/accounting/totp/setup', {}, st.token);
        const setupSt = authState(setup);
        if (setupSt.secret || setupSt.kind === 'setup') {
          await showSetup({ ...setupSt, token: setupSt.token || st.token,
            user: st.user, account: setupSt.account || email, password: ctx.password || '' });
          return true;
        }
      } catch (e) {
        if (![404, 405, 409, 501].includes(e.status)) {
          showLoginSuccess('Senha criada. Entre com seu e-mail e a senha que você acabou de criar — o cadastro da verificação em duas etapas será pedido no acesso.');
          return true;
        }
        /* Rota de cadastro inexistente/já cadastrado: entra direto. */
      }
    }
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
    show(err.message);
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
    const attempts = [];
    if (totpState.challengeToken || totpState.verifyPath) {
      const body = { challenge_token: totpState.challengeToken, code, totp_code: code };
      attempts.push([totpState.verifyPath || '/api/accounting/totp/verify', body]);
      if ((totpState.verifyPath || '/api/accounting/totp/verify') !== '/api/auth/totp/verify') {
        attempts.push(['/api/auth/totp/verify', body]);
      }
    } else {
      attempts.push(['/api/accounting/login',
        { email: totpState.email, password: totpState.password, code, totp_code: code }]);
    }
    const d = await apiFirst(attempts);
    const st = authState(d);
    if (st.kind === 'challenge') throw Error('O código não foi aceito. Confira o aplicativo autenticador e tente com o código atual.');
    if (!(await handleAuth(d, { email: totpState.email, password: totpState.password }))) {
      throw Error('O servidor não devolveu o acesso. Entre novamente.');
    }
    totpState = null;
  } catch (err) {
    show(/c[oó]digo|code|totp/i.test(String(err.code || '') + ' ' + err.message)
      ? 'Código não confere. Confira o aplicativo autenticador — o código muda a cada 30 segundos — e tente de novo.'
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
  const btn = $('#acc-setup-submit');
  busy(btn, true, 'Ativando verificação…');
  try {
    const attempts = [];
    const seen = new Set();
    const add = (path, body, token) => {
      if (!path || seen.has(path)) return;
      seen.add(path);
      attempts.push([path, body, token]);
    };
    if (setupState.confirmPath) {
      add(setupState.confirmPath,
        { challenge_token: setupState.challengeToken, code, totp_code: code }, setupState.token || undefined);
    }
    if (setupState.token) {
      add('/api/accounting/totp/confirm',
        { code, totp_code: code, ...(setupState.password ? { password: setupState.password } : {}) },
        setupState.token);
      if (setupState.password) {
        add('/api/account/totp/confirm', { code, password: setupState.password }, setupState.token);
      }
    }
    if (setupState.challengeToken) {
      add('/api/accounting/totp/setup/confirm', { challenge_token: setupState.challengeToken, code, totp_code: code });
      add('/api/accounting/totp/confirm', { challenge_token: setupState.challengeToken, code, totp_code: code });
    }
    if (setupState.account && setupState.password) {
      add('/api/accounting/login',
        { email: setupState.account, password: setupState.password, code, totp_code: code });
    }
    if (!attempts.length) throw Error('Não foi possível ativar agora. Volte para entrar e tente de novo.');
    const d = await apiFirst(attempts);
    const tokenBefore = setupState.token;
    const userBefore = setupState.user;
    const account = setupState.account;
    clearSetupSecrets();
    if (await handleAuth(d, { email: account, password: setupState.password })) { setupState = null; return; }
    if (tokenBefore) { await enterPanel({ token: tokenBefore, user: userBefore }); return; }
    showLoginSuccess('Verificação em duas etapas ativada. Entre com seu e-mail, sua senha e o código do autenticador.');
  } catch (err) {
    /* QR e chave continuam na tela: código errado não obriga a recomeçar. */
    show(/c[oó]digo|code|totp/i.test(String(err.code || '') + ' ' + err.message)
      ? 'Código não confere. Confira se o aplicativo leu o QR Code desta tela e informe o código atual de 6 dígitos.'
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
    if (!(await handleAuth(d, { password, forceSetup: true }))) {
      showLoginSuccess('Senha criada. Entre com seu e-mail e a senha que você acabou de criar — o cadastro da verificação em duas etapas será pedido no acesso.');
    }
  } catch (err) {
    if (isTokenError(err.status, err.code, err.message)) { showForm('token'); show(''); }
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
    if (isTokenError(err.status, err.code, err.message)) { showForm('token'); show(''); }
    else if (isPasswordError(err.status, err.code, err.message)) {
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

/* Abertura por convite/vínculo: a tela certa já vem aberta. */
if (inviteToken) {
  showForm('invite');
  forms.invite.querySelector('[name="password"]').focus();
} else if (linkToken) {
  showForm('link');
  forms.link.querySelector('[name="password"]').focus();
} else {
  showForm('login');
}
})();

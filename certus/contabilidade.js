(() => {
'use strict';
const API = 'https://certus-api.onrender.com';
const tokenKey = 'certus_token', userKey = 'certus_user';
const $ = s => document.querySelector(s);
const message = $('#acc-message');

function show(text, ok = false) {
  message.hidden = !text;
  message.textContent = text || '';
  message.className = 'acc-message' + (ok ? ' ok' : '');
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
  if (!r.ok) throw Error(data.error || 'Não foi possível concluir. Confira os dados e tente novamente.');
  return data;
}
function busy(btn, on, label) {
  btn.disabled = on;
  btn.setAttribute('aria-busy', String(on));
  if (label) btn.textContent = label;
}

// Já logado como contabilidade nesta aba: entra direto no painel.
try {
  const saved = JSON.parse(sessionStorage.getItem(userKey) || 'null');
  if (sessionStorage.getItem(tokenKey) && saved && saved.role === 'accounting') {
    location.replace('./?view=holerites');
    return;
  }
} catch { /* segue para o formulário */ }

const loginForm = $('#acc-login-form');
if (new URLSearchParams(location.search).get('senha-alterada') === '1') show('Senha alterada. Entre novamente com a nova senha.', true);
const resetForm = $('#acc-reset-form');

$('#acc-show-password').addEventListener('click', e => {
  const input = loginForm.querySelector('[name="password"]');
  const showPass = input.type === 'password';
  input.type = showPass ? 'text' : 'password';
  e.currentTarget.textContent = showPass ? 'Ocultar' : 'Mostrar';
  e.currentTarget.setAttribute('aria-pressed', String(showPass));
  input.focus();
});

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  const email = String(loginForm.querySelector('[name="email"]').value || '').trim();
  const password = String(loginForm.querySelector('[name="password"]').value || '');
  if (!email || !password) { show('Informe seu e-mail e sua senha.'); return; }
  const btn = $('#acc-submit');
  busy(btn, true, 'Verificando acesso…');
  show('');
  try {
    const d = await api('/api/accounting/login', { email, password });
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
  } catch (err) {
    show(err.message);
    busy(btn, false, 'Entrar');
  }
});

$('#acc-forgot').addEventListener('click', () => {
  loginForm.hidden = true;
  resetForm.hidden = false;
  const email = loginForm.querySelector('[name="email"]').value;
  if (email) resetForm.querySelector('[name="email"]').value = email;
  show('');
  resetForm.querySelector('[name="email"]').focus();
});
$('#acc-back-login').addEventListener('click', () => {
  resetForm.hidden = true;
  loginForm.hidden = false;
  show('');
});

let resetRequested = false;
resetForm.addEventListener('submit', async e => {
  e.preventDefault();
  const email = String(resetForm.querySelector('[name="email"]').value || '').trim();
  if (!email) { show('Informe seu e-mail.'); return; }
  if (!resetRequested) {
    const btn = $('#acc-reset-request');
    busy(btn, true, 'Enviando…');
    try {
      await api('/api/accounting/password-reset/request', { email });
      resetRequested = true;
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
    resetForm.hidden = true;
    loginForm.hidden = false;
    loginForm.querySelector('[name="email"]').value = email;
    show('Senha nova criada. Entre com ela.', true);
    loginForm.querySelector('[name="password"]').focus();
  } catch (err) { show(err.message); }
  busy(btn, false, 'Criar senha nova');
});
})();

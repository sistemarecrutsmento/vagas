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
  if (text && !ok) message.focus({ preventScroll: false });
}
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
function markInvalid(input, bad) {
  const wrap = input.closest('.acc-input');
  if (wrap) wrap.setAttribute('aria-invalid', String(!!bad));
  input.setAttribute('aria-invalid', String(!!bad));
  if (bad) input.focus();
}
function bindToggle(btnId, input) {
  const btn = document.querySelector(btnId);
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.textContent = reveal ? 'Ocultar' : 'Mostrar';
    btn.setAttribute('aria-pressed', String(reveal));
    btn.setAttribute('aria-label', (reveal ? 'Ocultar ' : 'Mostrar ') + (input.name === 'new_password' ? 'senha nova' : 'senha'));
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

bindToggle('#acc-show-password', loginForm.querySelector('[name="password"]'));
bindToggle('#acc-show-new-password', resetForm.querySelector('[name="new_password"]'));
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

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  const email = String(loginForm.querySelector('[name="email"]').value || '').trim();
  const password = String(loginForm.querySelector('[name="password"]').value || '');
  const emailInput = loginForm.querySelector('[name="email"]');
  const passInput = loginForm.querySelector('[name="password"]');
  markInvalid(emailInput, false); markInvalid(passInput, false);
  if (!emailOk(email)) { show('Confira o e-mail: ele precisa ser o endereço associado pela empresa, como voce@contabilidade.com.br.'); markInvalid(emailInput, true); return; }
  if (!password) { show('Informe sua senha. No primeiro acesso, use a senha temporária que a empresa te passou.'); markInvalid(passInput, true); return; }
  if (!navigator.onLine) { show('Você está sem internet agora. Confira a conexão e tente de novo.'); return; }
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
    resetForm.hidden = true;
    loginForm.hidden = false;
    loginForm.querySelector('[name="email"]').value = email;
    show('Senha nova criada. Entre com ela.', true);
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
})();

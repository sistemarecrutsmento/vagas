/* Página do link de indicação do parceiro (cadastro.html?parceiro=CERTUS-XXXXXX).
   Valida o código na API pública (sem dado pessoal do parceiro), mostra o
   benefício e orienta a empresa a informar o código ao falar com a Certus —
   é esse código que amarra a indicação e o desconto no cadastro da empresa. */
(() => {
'use strict';
const API = 'https://certus-api.onrender.com';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const codeFromUrl = () => String(new URLSearchParams(location.search).get('parceiro') || '').trim().toUpperCase();

function shell(inner) {
  $('#app').innerHTML = `<main class="login"><section class="login-card">
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    ${inner}
    <p class="center" style="margin-top:16px"><a class="link-btn" href="https://certusbyvagasio.com.br/">Conhecer a Certus</a></p>
  </section></main>`;
}

function showForm(note = '') {
  shell(`<h1>Você foi indicado para a Certus</h1>
    <p>Informe o código de quem te indicou para garantir seu benefício.</p>
    ${note ? `<div class="notice" role="alert">${esc(note)}</div>` : ''}
    <form id="code-form">
      <label class="label">Código de indicação
        <input name="code" value="${esc(codeFromUrl())}" placeholder="CERTUS-XXXXXX"
               autocomplete="off" style="text-transform:uppercase" required></label>
      <button class="btn btn-primary" type="submit">Confirmar código</button>
    </form>`);
  $('#code-form').addEventListener('submit', e => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') || '').trim().toUpperCase();
    if (code) validate(code);
  });
}

async function validate(code) {
  shell('<h1>Confirmando…</h1><p>Validando seu código de indicação.</p>');
  let d;
  try {
    const r = await fetch(API + '/api/public/partner-referral/' + encodeURIComponent(code),
      {headers:{Accept:'application/json'}, cache:'no-store', credentials:'omit'});
    d = await r.json();
  } catch {
    showForm('Sem conexão agora. Confira sua internet e tente de novo — seu código continua valendo.');
    return;
  }
  if (!d.valid) {
    showForm('Este código não foi reconhecido ou está pausado. Confira se digitou exatamente como recebeu, ou peça o link de novo a quem te indicou.');
    return;
  }
  const discount = Number(d.discount_percent || 0);
  shell(`<h1>Indicação confirmada ✓</h1>
    <p>Você entra na Certus com ${d.first_month_free ? '<b>o primeiro mês gratuito</b>' : 'condição especial de indicado'}
    ${discount ? ` e <b>${esc(discount)}% de desconto</b> na mensalidade enquanto durar a parceria de quem te indicou` : ''}.</p>
    <p class="sub" style="margin-top:12px">Guarde seu código e informe ao falar com a Certus — é ele que registra
      sua indicação e aplica o benefício no cadastro da sua empresa:</p>
    <p class="code-big" style="text-align:center">${esc(code)}</p>
    <button class="btn btn-primary" type="button" id="copy-code">Copiar código</button>
    <a class="btn" style="margin-top:9px" href="https://certusbyvagasio.com.br/">Ver como a Certus funciona</a>`);
  $('#copy-code').onclick = async e => {
    try { await navigator.clipboard.writeText(code); e.currentTarget.textContent = 'Copiado ✓'; }
    catch { e.currentTarget.textContent = 'Toque e segure no código para copiar'; }
  };
}

const initial = codeFromUrl();
if (initial) validate(initial); else showForm();
})();

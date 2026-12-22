/* Diálogos próprios Certus — substituem alert/confirm/prompt do navegador.
   Identidade: somente as 6 cores oficiais. Fila sequencial, acessível,
   funciona em celular e computador, sem alterar regra de negócio. */
(() => {
  'use strict';
  if (window.CertusDialog) return;
  const CSS = `
  .certus-dialog{border:0;padding:0;background:transparent;max-width:min(480px,calc(100vw - 32px));width:100%}
  .certus-dialog::backdrop{background:rgba(25,19,22,.62)}
  .certus-dialog-card{background:#FFFFFF;color:#191316;border-radius:18px;padding:22px;box-shadow:0 24px 60px rgba(25,19,22,.35);font-family:inherit;box-sizing:border-box}
  .certus-dialog-logo{display:inline-flex;background:#F6F5F6;border-radius:999px;padding:6px 14px;margin-bottom:14px}
  .certus-dialog-logo img{height:22px;width:auto;display:block}
  .certus-dialog h2{font-size:19px;line-height:1.25;margin:0 0 8px;color:#191316}
  .certus-dialog-msg{font-size:15px;line-height:1.55;color:#343137;margin:0;white-space:pre-wrap;word-break:break-word}
  .certus-dialog-field{margin-top:16px}
  .certus-dialog-field label{display:block;font-size:13px;font-weight:600;color:#343137;margin-bottom:6px}
  .certus-dialog-field input,.certus-dialog-field textarea{width:100%;box-sizing:border-box;border:1.5px solid #C77B9C;border-radius:12px;padding:13px 14px;font-size:16px;color:#191316;background:#FFFFFF;font-family:inherit}
  .certus-dialog-field input:focus,.certus-dialog-field textarea:focus{outline:3px solid #F6F5F6;border-color:#7B0636}
  .certus-dialog-error{display:none;margin-top:8px;font-size:13px;color:#7B0636;font-weight:600}
  .certus-dialog-error.show{display:block}
  .certus-dialog-actions{display:flex;gap:10px;margin-top:20px;flex-wrap:wrap}
  .certus-dialog-btn{flex:1;min-height:48px;border-radius:12px;border:1.5px solid #343137;background:#FFFFFF;color:#191316;font-size:15px;font-weight:700;cursor:pointer;padding:12px 16px;font-family:inherit}
  .certus-dialog-btn.primary{background:#7B0636;border-color:#7B0636;color:#FFFFFF}
  .certus-dialog-btn:active{transform:translateY(1px)}
  .certus-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,16px);background:#191316;color:#FFFFFF;border-left:5px solid #C77B9C;border-radius:14px;padding:14px 18px;font-size:15px;line-height:1.45;max-width:min(480px,calc(100vw - 32px));box-shadow:0 16px 40px rgba(25,19,22,.35);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:2147483000;box-sizing:border-box}
  .certus-toast.show{opacity:1;transform:translate(-50%,0)}
  @media (max-width:520px){.certus-dialog-card{padding:18px}.certus-dialog-actions{flex-direction:column-reverse}.certus-dialog-btn{width:100%}}`;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  let queue = Promise.resolve();
  const enqueue = (job) => { const run = queue.then(job, job); queue = run.catch(() => {}); return run; };
  const text = (v) => String(v == null ? '' : v);

  function titleFor(message, kind) {
    const m = text(message).toLowerCase();
    if (/código de dois fatores|autenticador/.test(m)) return 'Código de dois fatores';
    if (/justificativa|motivo/.test(m)) return 'Justificativa';
    if (/comissão|pagamento|pix|valor|reais|r\$/.test(m)) return kind === 'confirm' ? 'Confirmar pagamento' : 'Pagamento';
    if (/excluir|apagar|revogar|suspender|cancelar/.test(m)) return 'Confirmar ação';
    if (/erro|falha|não foi possível|inválid|informe|escolha|selecione/.test(m)) return 'Atenção';
    if (kind === 'confirm') return 'Confirmar';
    if (kind === 'prompt') return 'Informe';
    return 'Certus';
  }

  function fieldSpec(message, fallback) {
    const m = text(message).toLowerCase();
    const min = (m.match(/mínimo\s*(?:de\s*)?(\d+)\s*caracteres/) || [])[1];
    if (/código de dois fatores|autenticador|código de 6 dígitos|código de seis dígitos/.test(m))
      return { label: 'Código do autenticador', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '^\\d{6}$', error: 'Informe o código de 6 dígitos do autenticador.', placeholder: '000000' };
    if (/pin facial|pin de 6 dígitos/.test(m))
      return { label: 'PIN facial (opcional)', inputmode: 'numeric', maxlength: 6, placeholder: '6 dígitos, se tiver' };
    if (/matrícula/.test(m))
      return { label: 'Matrícula', inputmode: 'numeric', placeholder: 'Sua matrícula' };
    if (/quantas horas|horas foram pagas/.test(m))
      return { label: 'Horas pagas', inputmode: 'decimal', placeholder: 'Ex.: 8 ou 8,5' };
    if (/valor|reais|r\$|quantia/.test(m))
      return { label: 'Valor', inputmode: 'decimal', money: true, placeholder: 'R$ 0,00' };
    if (/justificativa|motivo|observação|descreva/.test(m) || min)
      return { label: 'Justificativa', textarea: true, minlength: min ? Number(min) : undefined, error: min ? `Informe uma justificativa com pelo menos ${min} caracteres.` : undefined, placeholder: 'Escreva o motivo' };
    if (/senha/.test(m))
      return { label: 'Senha', type: 'password', autocomplete: 'current-password' };
    if (/e-mail|email/.test(m))
      return { label: 'E-mail', type: 'email', inputmode: 'email', autocomplete: 'email' };
    if (/data/.test(m))
      return { label: 'Data', placeholder: 'DD/MM/AAAA' };
    return { label: 'Resposta', placeholder: fallback || '' };
  }

  function moneyMask(input) {
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '');
      if (!digits) { input.value = ''; return; }
      const value = Number(digits) / 100;
      input.value = value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    });
  }

  function open(kind, message, fallback) {
    return enqueue(() => new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'certus-dialog';
      dlg.setAttribute('aria-labelledby', 'certus-dialog-title');
      const spec = kind === 'prompt' ? fieldSpec(message, fallback) : null;
      const fieldHtml = spec ? `<div class="certus-dialog-field"><label for="certus-dialog-input">${spec.label}</label>` +
        (spec.textarea
          ? `<textarea id="certus-dialog-input" rows="3" placeholder="${spec.placeholder || ''}"></textarea>`
          : `<input id="certus-dialog-input" type="${spec.type || 'text'}" ${spec.inputmode ? `inputmode="${spec.inputmode}"` : ''} ${spec.autocomplete ? `autocomplete="${spec.autocomplete}"` : ''} ${spec.maxlength ? `maxlength="${spec.maxlength}"` : ''} placeholder="${spec.placeholder || ''}">`) +
        `<div class="certus-dialog-error" id="certus-dialog-error" role="alert"></div></div>` : '';
      dlg.innerHTML = `<form method="dialog" class="certus-dialog-card" novalidate>
        <span class="certus-dialog-logo"><img src="./certus-logo-color.png" alt="Certus by VagasIO"></span>
        <h2 id="certus-dialog-title">${titleFor(message, kind)}</h2>
        <p class="certus-dialog-msg"></p>
        ${fieldHtml}
        <div class="certus-dialog-actions">
          ${kind === 'alert' ? '' : '<button type="button" class="certus-dialog-btn" data-cancel>Cancelar</button>'}
          <button type="submit" class="certus-dialog-btn primary" data-ok>${kind === 'alert' ? 'Entendi' : 'Confirmar'}</button>
        </div></form>`;
      dlg.querySelector('.certus-dialog-msg').textContent = text(message);
      document.body.appendChild(dlg);
      const input = dlg.querySelector('#certus-dialog-input');
      const error = dlg.querySelector('#certus-dialog-error');
      if (input && fallback != null && kind === 'prompt') input.value = text(fallback);
      if (input && spec && spec.money) moneyMask(input);
      let settled = false;
      const finish = (value) => { if (settled) return; settled = true; try { dlg.close(); } catch (_) {} dlg.remove(); resolve(value); };
      const cancelValue = kind === 'confirm' ? false : kind === 'prompt' ? null : undefined;
      dlg.querySelector('[data-cancel]')?.addEventListener('click', () => finish(cancelValue));
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(cancelValue); });
      dlg.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        if (kind === 'alert') return finish(undefined);
        if (kind === 'confirm') return finish(true);
        const value = input.value;
        const fail = (msg) => { error.textContent = msg; error.classList.add('show'); input.focus(); };
        if (spec.pattern && !new RegExp(spec.pattern).test(value.trim())) return fail(spec.error || 'Confira o valor informado.');
        if (spec.minlength && value.trim().length < spec.minlength) return fail(spec.error || `Informe pelo menos ${spec.minlength} caracteres.`);
        // Máscara é só visual: devolve número puro ("1234,56") como o prompt antigo.
        finish(spec.money ? value.replace(/[R$\s.]/g, '') : value);
      });
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      setTimeout(() => (input || dlg.querySelector('[data-ok]')).focus(), 30);
    }));
  }

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'certus-toast';
    el.setAttribute('role', 'status');
    el.textContent = text(message);
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); }, 4200);
  }

  window.CertusDialog = Object.freeze({
    alert: (message) => open('alert', message),
    confirm: (message) => open('confirm', message),
    prompt: (message, fallback) => open('prompt', message, fallback),
    toast,
  });
})();

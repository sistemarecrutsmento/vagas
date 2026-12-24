/* CERTUS Master — Premiações: liberação por empresa, confirmação de
   pagamento e fila de emissão manual. Sem modal nativo. */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let ctxRef = null;

async function load(ctx) {
  ctxRef = ctx;
  const [companies, queue] = await Promise.all([
    ctx.apiGet('/api/master/rewards/companies'),
    ctx.apiGet('/api/master/rewards/queue'),
  ]);
  const vaultWarn = queue.vault_configured ? '' :
    '<article class="demo-card"><h3>Emissão indisponível</h3><p class="sub">O cofre de códigos ainda não está configurado no servidor. Liberação e pagamento funcionam; emitir código fica bloqueado até configurar.</p></article>';
  return vaultWarn + `
  <article class="demo-card"><h3>Empresas</h3>
  <p class="sub">Premiações nasce desligado. Libere empresa por empresa, com justificativa e dois fatores. Desligar corta novas campanhas; prêmio já emitido continua com o colaborador.</p>
  ${(companies.items || []).map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(c.name)}</strong> <span>${c.enabled ? '· liberado' : '· desligado'}</span>
    <div class="sub">Aguardando pagamento: ${c.awaiting_payment} · fila de emissão: ${c.queue} · limite por campanha: ${esc(brl(c.max_campaign_amount))}</div>
    <form class="prm-master-company" data-id="${esc(c.id)}" data-enabled="${c.enabled ? '1' : '0'}">
      <label class="label">Justificativa<input name="note" minlength="4" maxlength="500" required placeholder="Ex.: empresa pediu premiação de fim de ano"></label>
      <label class="label">Limite por campanha (R$)<input name="max_campaign_amount" type="number" min="1" max="100000" step="0.01" value="${esc(c.max_campaign_amount)}"></label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="allow_adult_brands" ${c.allow_adult_brands ? 'checked' : ''}> Permitir marcas 18+ (Zé Delivery)</label>
      <button type="submit" class="demo-button primary">${c.enabled ? 'Salvar e manter liberado' : 'Liberar Premiações'}</button>
      ${c.enabled ? '<button type="button" class="demo-button" data-disable>Desligar</button>' : ''}
    </form></div>`).join('') || '<p>Nenhuma empresa.</p>'}
  </article>
  <article class="demo-card"><h3>Aguardando pagamento</h3>
  <p class="sub">Confira o recebimento e confirme com dois fatores. Só depois a premiação libera para os colaboradores.</p>
  ${(queue.awaiting_payment || []).map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(c.company_name)}</strong> · ${esc(c.title)}<br>
    ${c.people} pessoa(s) × ${esc(brl(c.amount_per_person))} = <strong>${esc(brl(c.total_amount))}</strong>
    <div><button type="button" class="demo-button primary" data-pay="${esc(c.id)}">Confirmar pagamento recebido</button></div>
  </div>`).join('') || '<p>Nenhuma campanha aguardando pagamento.</p>'}
  </article>
  <article class="demo-card"><h3>Fila de emissão</h3>
  <p class="sub">Compre o vale da marca e valor exatos, confira antes de pagar: vale emitido não tem estorno. Depois registre código e PIN/senha aqui.</p>
  ${(queue.queue || []).map((a) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(a.brand_name)} · ${esc(brl(a.amount))}</strong> para ${esc(a.employee_name)} (${esc(a.company_name)})<br>
    <span class="sub">${esc(a.campaign_title)} · solicitado em ${esc(new Date(a.requested_at).toLocaleString('pt-BR'))} · ${esc(a.status)}</span>
    <form class="prm-master-issue" data-id="${esc(a.id)}">
      <label class="label">Código do vale<input name="code" maxlength="200" required autocomplete="off"></label>
      <label class="label">PIN/senha (se houver)<input name="pin" maxlength="100" autocomplete="off"></label>
      <label class="label">Validade (se informada)<input name="expires_at" type="date"></label>
      <button type="submit" class="demo-button primary">Emitir e liberar para o colaborador</button>
      <button type="button" class="demo-button" data-error="${esc(a.id)}">Marcar erro/indisponível</button>
    </form></div>`).join('') || '<p>Fila vazia.</p>'}
  </article>`;
}

async function askTotp() {
  if (window.CertusDialog?.prompt) {
    const code = await window.CertusDialog.prompt('Informe o código de dois fatores do autenticador Master.');
    return /^\d{6}$/.test(String(code || '').trim()) ? String(code).trim() : null;
  }
  return null;
}
async function alertMsg(m) { if (window.CertusDialog?.alert) await window.CertusDialog.alert(m); }

function bind(ctx) {
  ctxRef = ctx;
  document.querySelectorAll('.prm-master-company').forEach((form) => {
    const submit = async (enabled) => {
      const note = form.querySelector('[name=note]').value.trim();
      if (note.length < 4) { await alertMsg('Informe a justificativa.'); return; }
      const code = await askTotp(); if (!code) return;
      try {
        await ctx.apiWrite('/api/master/rewards/companies/' + encodeURIComponent(form.dataset.id), 'PUT', {
          enabled, note, code,
          allow_adult_brands: form.querySelector('[name=allow_adult_brands]').checked,
          max_campaign_amount: Number(form.querySelector('[name=max_campaign_amount]').value),
        });
        await ctx.refresh();
      } catch (e) { await alertMsg(e.message); }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(true); });
    form.querySelector('[data-disable]')?.addEventListener('click', () => submit(false));
  });
  document.querySelectorAll('[data-pay]').forEach((b) => b.onclick = async () => {
    const code = await askTotp(); if (!code) return;
    b.disabled = true;
    try {
      await ctx.apiWrite('/api/master/rewards/campaigns/' + encodeURIComponent(b.dataset.pay) + '/confirm-payment', 'POST', { code });
      await ctx.refresh();
    } catch (e) { await alertMsg(e.message); b.disabled = false; }
  });
  document.querySelectorAll('.prm-master-issue').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code2fa = await askTotp(); if (!code2fa) return;
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        await ctx.apiWrite('/api/master/rewards/awards/' + encodeURIComponent(form.dataset.id) + '/issue', 'POST', {
          code: form.querySelector('[name=code]').value.trim(),
          pin: form.querySelector('[name=pin]').value.trim(),
          expires_at: form.querySelector('[name=expires_at]').value || null,
          code_2fa: code2fa,
        });
        await ctx.refresh();
      } catch (err) { await alertMsg(err.message); btn.disabled = false; }
    });
    form.querySelector('[data-error]')?.addEventListener('click', async () => {
      const reason = window.CertusDialog?.prompt
        ? await window.CertusDialog.prompt('Motivo do erro/indisponibilidade:') : null;
      if (!reason || String(reason).trim().length < 4) return;
      try {
        await ctx.apiWrite('/api/master/rewards/awards/' + encodeURIComponent(form.dataset.id) + '/error', 'POST', { reason: String(reason).trim() });
        await ctx.refresh();
      } catch (e) { await alertMsg(e.message); }
    });
  });
}

window.CertusMasterPremiacoes = Object.freeze({ load, bind });
})();

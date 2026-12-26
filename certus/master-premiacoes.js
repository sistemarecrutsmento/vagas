/* CERTUS Master — Premiações: liberação por empresa, confirmação de
   pagamento e fila de emissão manual. Sem modal nativo.
   Lista de empresas recolhida, com busca, filtros e paginação para
   funcionar com centenas de empresas sem virar uma página infinita. */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const findByData = (root, attr, value) => Array.from(root.querySelectorAll('[' + attr + ']')).find(el => el.getAttribute(attr) === String(value)) || null;
const readFileDataUrl = (file) => new Promise((resolve, reject) => {
  if (typeof FileReader !== 'function') { reject(Error('Este aparelho não conseguiu ler o arquivo. Tente outro navegador.')); return; }
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(Error('Não foi possível ler o arquivo selecionado.'));
  reader.readAsDataURL(file);
});
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const PAGE_SIZE = 20;
const FILTERS = [
  ['all', 'Todas'],
  ['enabled', 'Liberadas'],
  ['disabled', 'Desligadas'],
  ['awaiting', 'Aguardando pagamento'],
  ['queue', 'Fila de emissão'],
];
let ctxRef = null;
let companiesAll = [];
const view = { query: '', filter: 'all', page: 1, expandedId: null };

const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const matchesFilter = (c, filter) => {
  if (filter === 'enabled') return !!c.enabled;
  if (filter === 'disabled') return !c.enabled;
  if (filter === 'awaiting') return Number(c.awaiting_payment || 0) > 0;
  if (filter === 'queue') return Number(c.queue || 0) > 0;
  return true;
};
function filteredCompanies() {
  const q = norm(view.query);
  return companiesAll
    .filter((c) => matchesFilter(c, view.filter) && (!q || norm(c.name).includes(q)))
    .sort((a, b) =>
      (Number(b.queue || 0) - Number(a.queue || 0)) ||
      (Number(b.awaiting_payment || 0) - Number(a.awaiting_payment || 0)) ||
      String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
}
function counts() {
  return {
    all: companiesAll.length,
    enabled: companiesAll.filter((c) => c.enabled).length,
    disabled: companiesAll.filter((c) => !c.enabled).length,
    awaiting: companiesAll.filter((c) => Number(c.awaiting_payment || 0) > 0).length,
    queue: companiesAll.filter((c) => Number(c.queue || 0) > 0).length,
  };
}

function companyRow(c) {
  const expanded = String(view.expandedId) === String(c.id);
  const pending = [];
  if (Number(c.awaiting_payment || 0) > 0) pending.push(`aguardando pagamento: ${c.awaiting_payment}`);
  if (Number(c.queue || 0) > 0) pending.push(`fila de emissão: ${c.queue}`);
  if (Number(c.pix_queue || 0) > 0) pending.push(`fila Pix: ${c.pix_queue}`);
  if (Number(c.refund_due || 0) > 0) pending.push(`reembolso devido: ${brl(c.refund_due)}`);
  return `<div style="border:1px solid #e7e1e5;border-radius:10px;margin:8px 0;overflow:hidden">
    <button type="button" class="prm-company-toggle" data-company="${esc(c.id)}" aria-expanded="${expanded ? 'true' : 'false'}"
      style="width:100%;min-height:52px;display:flex;align-items:center;gap:10px;justify-content:space-between;text-align:left;background:${expanded ? '#f7eaf0' : '#fff'};border:0;padding:10px 12px;color:inherit">
      <span style="min-width:0">
        <strong style="display:block;overflow-wrap:anywhere">${esc(c.name)}</strong>
        <span class="sub" style="margin:2px 0 0">${pending.length ? esc(pending.join(' · ')) : `limite por campanha: ${esc(brl(c.max_campaign_amount))}`}</span>
      </span>
      <span style="display:flex;align-items:center;gap:8px;flex:none">
        <span class="pill ${c.enabled ? '' : 'gray'}">${c.enabled ? 'liberado' : 'desligado'}</span>
        <span aria-hidden="true" style="font-size:18px;line-height:1">${expanded ? '▾' : '▸'}</span>
      </span>
    </button>
    ${expanded ? `<div style="border-top:1px solid #e7e1e5;padding:12px">
      <div class="sub">Aguardando pagamento: ${c.awaiting_payment} · fila de emissão: ${c.queue} · fila Pix: ${c.pix_queue || 0} · limite por campanha: ${esc(brl(c.max_campaign_amount))}${c.enabled ? ' · vale-presente + saldo livre Pix até ' + esc(brl(c.max_pix_per_person)) + '/pessoa' : ''}</div>
      <form class="prm-master-company" data-id="${esc(c.id)}" data-name="${esc(c.name)}" data-enabled="${c.enabled ? '1' : '0'}">
        <label class="label">Justificativa<input name="note" minlength="4" maxlength="500" required placeholder="Ex.: empresa pediu premiação de fim de ano"></label>
        <label class="label">Limite por campanha (R$)<input name="max_campaign_amount" type="number" min="1" max="100000" step="0.01" value="${esc(c.max_campaign_amount)}"></label>
        <label style="display:flex;gap:8px;align-items:center;min-height:40px"><input type="checkbox" name="allow_adult_brands" ${c.allow_adult_brands ? 'checked' : ''}> Permitir marcas 18+ (Zé Delivery)</label>
        <p class="sub">Liberar Premiações libera junto vale-presente e saldo livre via Pix, respeitando os limites abaixo.</p>
        <label class="label">Limite Pix por pessoa (R$)<input name="max_pix_per_person" type="number" min="1" max="100000" step="0.01" value="${esc(c.max_pix_per_person ?? 500)}"></label>
        <button type="submit" class="demo-button primary">${c.enabled ? 'Salvar e manter liberado' : 'Liberar Premiações'}</button>
        ${c.enabled ? '<button type="button" class="demo-button" data-disable>Desligar</button>' : ''}
      </form>
    </div>` : ''}
  </div>`;
}

function renderCompanies() {
  const host = document.querySelector('#prm-companies-list');
  if (!host) return;
  const list = filteredCompanies();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (view.page > pages) view.page = pages;
  if (view.page < 1) view.page = 1;
  const start = (view.page - 1) * PAGE_SIZE;
  const pageItems = list.slice(start, start + PAGE_SIZE);
  if (view.expandedId != null && !pageItems.some((c) => String(c.id) === String(view.expandedId))) {
    // Mantém expandida só a empresa visível selecionada.
    if (!list.some((c) => String(c.id) === String(view.expandedId))) view.expandedId = null;
  }
  const summary = document.querySelector('#prm-companies-summary');
  if (summary) {
    summary.textContent = list.length
      ? `Mostrando ${start + 1}–${start + pageItems.length} de ${list.length} empresa(s) · página ${view.page} de ${pages}`
      : 'Nenhuma empresa encontrada com essa busca/filtro.';
  }
  host.innerHTML = pageItems.map(companyRow).join('') ||
    '<p class="sub">Nenhuma empresa encontrada. Limpe a busca ou troque o filtro.</p>';
  const prev = document.querySelector('#prm-companies-prev');
  const next = document.querySelector('#prm-companies-next');
  if (prev) prev.disabled = view.page <= 1;
  if (next) next.disabled = view.page >= pages;
  bindCompanyList();
}

function bindCompanyList() {
  document.querySelectorAll('.prm-company-toggle').forEach((b) => {
    b.onclick = () => {
      view.expandedId = String(view.expandedId) === String(b.dataset.company) ? null : b.dataset.company;
      renderCompanies();
    };
  });
  document.querySelectorAll('.prm-master-company').forEach((form) => {
    const submit = async (enabled) => {
      const note = form.querySelector('[name=note]').value.trim();
      if (note.length < 4) { await alertMsg('Informe a justificativa.'); return; }
      const code = await askTotp(); if (!code) return;
      const buttons = form.querySelectorAll('button');
      buttons.forEach((b) => { b.disabled = true; });
      try {
        await ctxRef.apiWrite('/api/master/rewards/companies/' + encodeURIComponent(form.dataset.id), 'PUT', {
          enabled, note, code,
          allow_adult_brands: form.querySelector('[name=allow_adult_brands]').checked,
          max_campaign_amount: Number(form.querySelector('[name=max_campaign_amount]').value),
          max_pix_per_person: Number(form.querySelector('[name=max_pix_per_person]').value),
        });
        await alertMsg(enabled
          ? `Premiações liberado para ${form.dataset.name}.`
          : `Premiações desligado para ${form.dataset.name}. Prêmios já emitidos continuam com os colaboradores.`);
        await ctxRef.refresh();
      } catch (e) {
        buttons.forEach((b) => { b.disabled = false; });
        await alertMsg(e.message || 'Não foi possível salvar. Nada foi alterado; tente novamente.');
      }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(true); });
    form.querySelector('[data-disable]')?.addEventListener('click', () => submit(false));
  });
}

async function load(ctx) {
  ctxRef = ctx;
  const [companies, queue] = await Promise.all([
    ctx.apiGet('/api/master/rewards/companies'),
    ctx.apiGet('/api/master/rewards/queue'),
  ]);
  companiesAll = companies.items || [];
  const n = counts();
  const vaultWarn = queue.vault_configured ? '' :
    '<article class="demo-card"><h3>Emissão indisponível</h3><p class="sub">O cofre de códigos ainda não está configurado no servidor. Liberação e pagamento funcionam; emitir código fica bloqueado até configurar.</p></article>';
  return vaultWarn + `
  <article class="demo-card"><h3>Empresas</h3>
  <p class="sub">Premiações nasce desligado. Busque a empresa, toque para abrir e libere com justificativa e dois fatores. Desligar corta novas campanhas; prêmio já emitido continua com o colaborador.</p>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px;margin:0 0 10px">
    <label class="label" style="margin:0">Buscar empresa
      <input id="prm-companies-search" type="search" inputmode="search" autocomplete="off" placeholder="Digite o nome da empresa" value="${esc(view.query)}">
    </label>
    <label class="label" style="margin:0">Filtro
      <select id="prm-companies-filter">
        ${FILTERS.map(([value, label]) => `<option value="${value}" ${view.filter === value ? 'selected' : ''}>${label} (${n[value]})</option>`).join('')}
      </select>
    </label>
  </div>
  <div style="display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px">
    ${FILTERS.map(([value, label]) => `<button type="button" class="demo-button prm-filter-chip" data-filter="${value}" aria-pressed="${view.filter === value ? 'true' : 'false'}" style="min-height:38px;${view.filter === value ? 'background:#7B0636;color:#fff;border-color:#7B0636' : ''}">${label} · ${n[value]}</button>`).join('')}
  </div>
  <p class="sub" id="prm-companies-summary" aria-live="polite"></p>
  <div id="prm-companies-list"></div>
  <div style="display:flex;gap:8px;justify-content:space-between;margin-top:10px">
    <button type="button" class="demo-button" id="prm-companies-prev">← Anterior</button>
    <button type="button" class="demo-button" id="prm-companies-next">Próxima →</button>
  </div>
  </article>
  <article class="demo-card"><h3>Aguardando pagamento</h3>
  <p class="sub">Pagamento gerado na criação e confirmado automaticamente pelo gateway. Use a confirmação manual só como fallback, com dois fatores. Colaborador só vê depois de pago e disponível.</p>
  ${(queue.awaiting_payment || []).map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(c.company_name)}</strong> · ${esc(c.title)}<br>
    ${c.people} pessoa(s) × ${esc(brl(c.amount_per_person))} = <strong>${esc(brl(c.total_amount))}</strong>
    ${c.release_at ? `<br><span class="sub">Programada: aparece ao colaborador em ${esc(new Date(c.release_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</span>` : ''}
    <br><span class="sub">Cobrança: ${esc(c.payment_provider || 'manual')} · ${esc(c.payment_status || 'não gerada')}${c.payment_expires_at ? ' · vence ' + esc(new Date(c.payment_expires_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })) : ''}</span>
    <div><button type="button" class="demo-button primary" data-pay="${esc(c.id)}">Confirmar manualmente (fallback 2FA)</button></div>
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
  </article>
  <article class="demo-card"><h3>Fila Pix — saldo livre</h3>
  <p class="sub">Transfira manualmente em até 24h da solicitação. Revele a chave com dois fatores (isso trava o pedido), confira no banco se nome e CPF do titular são do colaborador e só então transfira. Se divergir, não transfira: devolva para correção. Conclua com ID da transação e/ou comprovante sem dados de terceiros.</p>
  ${(queue.pix_queue || []).map((a) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(brl(a.amount))}</strong> para ${esc(a.employee_name)} (${esc(a.company_name)})${a.overdue ? ' <span class="pill" style="background:#7B0636;color:#fff">prazo vencido</span>' : ''}<br>
    <span class="sub">${esc(a.campaign_title)} · solicitado em ${esc(new Date(a.pix_requested_at).toLocaleString('pt-BR'))} · prazo ${esc(new Date(a.pix_due_at).toLocaleString('pt-BR'))} · ${a.status === 'pix_processing' ? 'em andamento' : 'aguardando'}</span><br>
    <span class="sub">Chave ${esc(a.pix_key_type)} ${esc(a.pix_key_masked)} · titular ${esc(a.pix_holder_name)} · CPF final ${esc(a.pix_holder_cpf_last4)}</span>
    <div data-pix-key="${esc(a.id)}" style="margin:8px 0"></div>
    <button type="button" class="demo-button" data-pix-reveal="${esc(a.id)}">Revelar chave Pix (2FA)</button>
    <form class="prm-master-pix-complete" data-id="${esc(a.id)}">
      <label class="label">ID da transação (do comprovante)<input name="txid" maxlength="120" autocomplete="off" placeholder="Ex.: E1234567820261224..."></label>
      <label class="label">Comprovante (imagem ou PDF até 700 KB, sem dados de terceiros)<input name="receipt" type="file" accept="image/png,image/jpeg,image/webp,application/pdf"></label>
      <label style="display:flex;gap:8px;align-items:flex-start;min-height:40px"><input type="checkbox" name="holder_checked"> Conferi no banco: nome e CPF do titular são do colaborador.</label>
      <button type="submit" class="demo-button primary">Concluir transferência (2FA)</button>
      <button type="button" class="demo-button" data-pix-release="${esc(a.id)}">Voltar para a fila</button>
      <button type="button" class="demo-button" data-pix-reject="${esc(a.id)}">Devolver p/ corrigir chave</button>
    </form></div>`).join('') || '<p>Fila Pix vazia.</p>'}
  </article>
  <article class="demo-card"><h3>Pagamentos em revisão / chargeback</h3>
  <p class="sub">Campanhas seguradas porque o líquido recebido não fechou com o valor de face
  (taxa do cartão não repassada) ou porque o provedor reverteu/estornou o pagamento, inclusive
  depois da emissão. Código já entregue não é desfeito sozinho: confira, cobre a empresa ou
  confirme o pagamento manualmente com dois fatores quando o dinheiro tiver entrado.</p>
  ${(queue.payment_alerts || []).map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(c.company_name)}</strong> · ${esc(c.title)} · <strong>${esc(brl(c.total_amount))}</strong>
    <br><span class="sub">${esc(c.provider || 'provedor')} · pagamento ${esc(c.payment_status || '—')}${c.failure_code ? ` · motivo ${esc(c.failure_code)}` : ''} · prêmios já entregues: ${esc(c.delivered_count ?? 0)} de ${esc(c.awards_count ?? '—')} · atualizado em ${esc(new Date(c.payment_updated_at || c.updated_at).toLocaleString('pt-BR'))}</span>
  </div>`).join('') || '<p>Nenhum pagamento de benefícios em revisão.</p>'}
  </article>
  <article class="demo-card"><h3>Reembolsos devidos às empresas</h3>
  <p class="sub">Cancelamentos antes da emissão/transferência de campanhas já pagas. Devolva o valor à empresa e confirme com dois fatores.</p>
  ${(queue.refunds || []).map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
    <strong>${esc(c.company_name)}</strong> · ${esc(c.title)} · <strong>${esc(brl(c.refund_due_amount))}</strong>
    <div><button type="button" class="demo-button primary" data-refund="${esc(c.id)}">Confirmar reembolso feito (2FA)</button></div>
  </div>`).join('') || '<p>Nenhum reembolso pendente.</p>'}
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
  const search = document.querySelector('#prm-companies-search');
  const filter = document.querySelector('#prm-companies-filter');
  const setFilter = (value) => {
    view.filter = FILTERS.some(([v]) => v === value) ? value : 'all';
    view.page = 1;
    if (filter) filter.value = view.filter;
    document.querySelectorAll('.prm-filter-chip').forEach((chip) => {
      const active = chip.dataset.filter === view.filter;
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      chip.style.background = active ? '#7B0636' : '';
      chip.style.color = active ? '#fff' : '';
      chip.style.borderColor = active ? '#7B0636' : '';
    });
    renderCompanies();
  };
  search?.addEventListener('input', () => {
    view.query = search.value;
    view.page = 1;
    renderCompanies();
  });
  filter?.addEventListener('change', () => setFilter(filter.value));
  document.querySelectorAll('.prm-filter-chip').forEach((chip) => {
    chip.onclick = () => setFilter(chip.dataset.filter);
  });
  document.querySelector('#prm-companies-prev')?.addEventListener('click', () => {
    if (view.page > 1) { view.page -= 1; renderCompanies(); }
  });
  document.querySelector('#prm-companies-next')?.addEventListener('click', () => {
    view.page += 1;
    renderCompanies();
  });
  renderCompanies();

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
  document.querySelectorAll('[data-pix-reveal]').forEach((b) => b.onclick = async () => {
    const code = await askTotp(); if (!code) return;
    b.disabled = true;
    try {
      const d = await ctx.apiWrite('/api/master/rewards/awards/' + encodeURIComponent(b.dataset.pixReveal) + '/pix-reveal-key', 'POST', { code });
      const box = findByData(document, 'data-pix-key', b.dataset.pixReveal);
      if (box) box.innerHTML = `<div style="background:#F6F5F6;border:1px solid #C77B9C;border-radius:12px;padding:12px;word-break:break-all">
        <strong>Chave ${esc(d.key_type)}:</strong> ${esc(d.key)}<br>
        <span class="sub">Titular esperado: ${esc(d.holder_name)} · CPF final ${esc(d.holder_cpf_last4)} · ${esc(brl(d.amount))} para ${esc(d.employee_name)} (${esc(d.company_name)})</span><br>
        <span class="sub">${esc(d.warning || '')}</span></div>`;
      b.textContent = 'Chave revelada — pedido em andamento';
    } catch (e) { await alertMsg(e.message); b.disabled = false; }
  });
  document.querySelectorAll('.prm-master-pix-complete').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const txid = form.querySelector('[name=txid]').value.trim();
      const file = form.querySelector('[name=receipt]').files?.[0] || null;
      if (!form.querySelector('[name=holder_checked]').checked) {
        await alertMsg('Confirme que conferiu no banco o nome e o CPF do titular.'); return;
      }
      if (!txid && !file) { await alertMsg('Registre o ID da transação e/ou anexe o comprovante.'); return; }
      if (file && file.size > 700 * 1024) { await alertMsg('Comprovante de até 700 KB.'); return; }
      let receiptDataUrl = null;
      if (file) {
        try { receiptDataUrl = await readFileDataUrl(file); }
        catch (err) { await alertMsg(err.message); return; }
      }
      const code = await askTotp(); if (!code) return;
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        await ctx.apiWrite('/api/master/rewards/awards/' + encodeURIComponent(form.dataset.id) + '/pix-complete', 'POST', {
          code, holder_checked: true, txid: txid || null, receipt_data_url: receiptDataUrl,
        });
        await ctx.refresh();
      } catch (err) { await alertMsg(err.message); btn.disabled = false; }
    });
    const returnPix = async (action, btn) => {
      const reason = window.CertusDialog?.prompt
        ? await window.CertusDialog.prompt(action === 'reject'
          ? 'Motivo da devolução (o colaborador vê este texto):'
          : 'Motivo para voltar à fila:') : null;
      if (!reason || String(reason).trim().length < 4) return;
      const code = await askTotp(); if (!code) return;
      btn.disabled = true;
      try {
        await ctx.apiWrite('/api/master/rewards/awards/' + encodeURIComponent(form.dataset.id) + '/pix-return', 'POST',
          { code, action, reason: String(reason).trim() });
        await ctx.refresh();
      } catch (err) { await alertMsg(err.message); btn.disabled = false; }
    };
    form.querySelector('[data-pix-release]')?.addEventListener('click', (e) => returnPix('release', e.currentTarget));
    form.querySelector('[data-pix-reject]')?.addEventListener('click', (e) => returnPix('reject', e.currentTarget));
  });
  document.querySelectorAll('[data-refund]').forEach((b) => b.onclick = async () => {
    const code = await askTotp(); if (!code) return;
    b.disabled = true;
    try {
      await ctx.apiWrite('/api/master/rewards/campaigns/' + encodeURIComponent(b.dataset.refund) + '/confirm-refund', 'POST', { code });
      await ctx.refresh();
    } catch (e) { await alertMsg(e.message); b.disabled = false; }
  });
}

window.CertusMasterPremiacoes = Object.freeze({ load, bind });
})();

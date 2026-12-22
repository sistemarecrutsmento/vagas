/* Área Parceiros do Portal Master (MVP).
   Mesmo padrão do módulo de documentos jurídicos: arquivo separado que expõe
   window.CertusMasterPartners e recebe apiGet/apiWrite do master-runtime.js
   (API fixa, Bearer da sessão Master). Toda ação que move dinheiro ou muda
   regra exige o código de dois fatores do Master (campo `code`, igual ao
   lançamento manual de pagamento de assinatura) e fica auditada no servidor:
   marcar comissão como paga, segurar liberação, mudar regra, suspender e
   reativar parceiro. Contrato de API: PORTAL-RELATORIO.md. */
(() => {
'use strict';
const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)))
  ? '—' : Number(v).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const date = v => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', {timeZone:'America/Sao_Paulo'});
};
const dateTime = v => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleString('pt-BR', {timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
};

const TYPE = {association:'Associação / CDL', rh_consultant:'Consultor de RH', accountant:'Contador', other:'Outro'};
const STATUS = {active:'Ativo', pending_contract:'Pendente de contrato', suspended:'Suspenso'};
const REFERRAL_STATUS = {received:'Recebida', in_conversation:'Em conversa', trial:'Em teste / implantação',
  active_client:'Cliente ativo', not_closed:'Não fechou', cancelled:'Cancelou', pending_confirmation:'Aguardando confirmação'};
const COMMISSION_STATUS = {predicted:'Prevista', forecast:'Prevista', released:'Liberada', paid:'Paga', cancelled:'Cancelada', held:'Segurada'};
const MODEL = {percent_capped:'Percentual com teto (comissão única)', fixed:'Valor fixo por empresa',
  none:'Sem comissão em dinheiro (sistema gratuito)'};

let selectedPartner = '';
let filter = {q:'', type:'', status:''};

const pill = (text, kind = '') => `<span class="pill ${kind}">${esc(text)}</span>`;
const statusPill = s => pill(STATUS[s] || s, s === 'active' ? '' : s === 'suspended' ? 'red' : 'warm');
const commissionPill = s => pill(COMMISSION_STATUS[s] || s, s === 'paid' ? '' : s === 'released' ? 'warm' : 'gray');
const totpField = label => `<label class="label">${esc(label || 'Código de dois fatores do Master')}
  <input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label>`;
const validCode = v => /^\d{6}$/.test(String(v || '').trim());

function ruleFields(rule = {}) {
  const r = {model:rule.commission_model || 'percent_capped',
             percent:rule.commission_percent ?? 20,
             cap_amount:rule.commission_cap_cents == null ? '' : rule.commission_cap_cents / 100,
             fixed_amount:rule.commission_fixed_cents == null ? '' : rule.commission_fixed_cents / 100,
             payout_business_days:5, referral_discount_percent:rule.discount_percent ?? 40,
             free_system:rule.free_system ?? true};
  return `<div class="partners-form-grid">
    <label class="label full">Modelo de contrapartida<select name="model">
      ${Object.entries(MODEL).map(([v, l]) => `<option value="${v}" ${r.model === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label>
    <label class="label">Comissão única (%)<input name="percent" type="number" min="0" max="100" step="0.01" value="${esc(r.percent)}">
      <small>Sobre a primeira mensalidade paga pelo cliente indicado.</small></label>
    <label class="label">Teto por empresa (R$)<input name="cap_amount" type="number" min="0" step="0.01" value="${esc(r.cap_amount)}"></label>
    <label class="label">Valor fixo por empresa (R$, se modelo fixo)<input name="fixed_amount" type="number" min="0" step="0.01" value="${esc(r.fixed_amount)}"></label>
    <label class="label">Pagar em até (dias úteis)<input name="payout_business_days" type="number" min="1" max="30" step="1" value="${esc(r.payout_business_days)}">
      <small>Após o pagamento da primeira mensalidade do cliente.</small></label>
    <label class="label">Desconto do indicado (%)<input name="referral_discount_percent" type="number" min="0" max="100" step="1" value="${esc(r.referral_discount_percent)}">
      <small>Primeiro mês gratuito + desconto enquanto durar a parceria e enquanto o cliente for cliente do parceiro.</small></label>
    <label class="partners-check"><input type="checkbox" name="free_system" ${r.free_system ? 'checked' : ''}>
      Sistema Certus gratuito para a operação do parceiro</label>
  </div>`;
}

function readRule(f) {
  const num = name => { const v = f.get(name); return v === '' || v === null ? null : Number(v); };
  const cents = name => { const v = num(name); return v === null ? null : Math.round(v * 100); };
  return {
    commission_model: f.get('model'),
    commission_percent: num('percent') ?? 0,
    commission_cap_cents: cents('cap_amount'),
    commission_fixed_cents: cents('fixed_amount'),
    discount_percent: num('referral_discount_percent') ?? 40,
    first_month_free: true,
    free_system: f.has('free_system')
  };
}

const ruleSummary = rule => {
  if (!rule) return '—';
  if (rule.commission_model === 'none') return 'Sistema gratuito, sem comissão em dinheiro';
  if (rule.commission_model === 'fixed') return `${money((rule.commission_fixed_cents ?? 0) / 100)} por empresa que fechar e pagar`;
  return `${esc(rule.commission_percent)}% da primeira mensalidade paga, teto ${money(rule.commission_cap_cents == null ? null : rule.commission_cap_cents / 100)}, única, até 5 dias úteis`;
};

/* ---------- Aba 0: lista + ficha ---------- */
async function loadList(apiGet) {
  const qs = new URLSearchParams();
  if (filter.q) qs.set('q', filter.q);
  if (filter.type) qs.set('type', filter.type);
  if (filter.status) qs.set('status', filter.status);
  const d = await apiGet('/api/master/partners' + (qs.toString() ? '?' + qs : ''));
  const items = d.items || [];
  let html = `<form class="partners-toolbar" id="partners-filter">
      <input type="search" name="q" placeholder="Buscar parceiro…" value="${esc(filter.q)}" aria-label="Buscar parceiro">
      <select name="type" aria-label="Tipo"><option value="">Todos os tipos</option>
        ${Object.entries(TYPE).map(([v, l]) => `<option value="${v}" ${filter.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select name="status" aria-label="Status"><option value="">Todos os status</option>
        ${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${filter.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="demo-button" type="submit">Filtrar</button>
    </form>`;
  html += items.length ? `<article class="demo-card"><div class="demo-table-wrap"><table class="demo-table"><thead><tr>
      <th>Parceiro</th><th>Tipo</th><th>Cidade/UF</th><th>Status</th><th>Indicações</th><th>Clientes ativos</th>
      <th>Comissão a pagar</th><th>Já paga</th><th></th></tr></thead><tbody>
    ${items.map(p => `<tr>
      <td class="table-long"><b>${esc(p.display_name)}</b>${p.contact_name ? `<br><small>${esc(p.contact_name)}</small>` : ''}
        ${p.referral_code ? `<br><span class="partners-code">${esc(p.referral_code)}</span>` : ''}</td>
      <td>${esc(TYPE[p.partner_type] || p.partner_type)}</td>
      <td>${esc([p.city, p.state].filter(Boolean).join('/') || '—')}</td>
      <td>${statusPill(p.status)}</td>
      <td>${esc(p.referrals ?? 0)}</td>
      <td>${esc(p.active_clients ?? 0)}</td>
      <td class="partners-money">${money((p.payable_cents ?? 0) / 100)}</td>
      <td>${money((p.paid_cents ?? 0) / 100)}</td>
      <td><button class="demo-button" type="button" data-partner-open="${esc(p.id)}">${selectedPartner === String(p.id) ? 'Fechar ficha' : 'Abrir ficha'}</button></td>
    </tr>`).join('')}</tbody></table></div></article>`
    : `<article class="demo-card"><h3>Nenhum parceiro ${filter.q || filter.type || filter.status ? 'com esse filtro' : 'cadastrado ainda'}</h3>
       <p class="sub">Cadastre na aba “Novo parceiro”. O código e o link de indicação são gerados pelo sistema.</p></article>`;
  if (selectedPartner) html += await loadDetail(apiGet, selectedPartner);
  return html;
}

async function loadDetail(apiGet, id) {
  const d = await apiGet('/api/master/partners/' + encodeURIComponent(id));
  const p = d.partner || {};
  const referrals = d.referrals || [];
  const commissions = d.commissions || [];
  const audit = d.audit || [];
  const suspended = p.status === 'suspended';
  return `<article class="demo-card" id="partner-detail">
    <h3>Ficha · ${esc(p.display_name)}</h3>
    <p class="sub">${esc(TYPE[p.partner_type] || p.partner_type)} · ${esc([p.city, p.state].filter(Boolean).join('/') || '—')} · ${statusPill(p.status)}</p>
    <div class="mini-list">
      <span>Contato: <b>${esc(p.contact_name || '—')}</b> · ${esc(p.email || '—')} · ${esc(p.whatsapp || '—')}</span>
      <span>Código: <span class="partners-code">${esc(p.referral_code || '—')}</span></span>
      <span>Link: <span class="partners-code">${esc(p.referral_link || '—')}</span></span>
      <span>Chave Pix: <b>${esc(p.pix_key_masked || p.pix_key || 'não cadastrada')}</b>${p.pix_holder_name ? ' · ' + esc(p.pix_holder_name) : ''}</span>
      <span>Contrato: <b>${esc(p.contract_status || '—')}</b>${p.contract_signed_at ? ' · assinado em ' + date(p.contract_signed_at) : ''}</span>
    </div>
    <p class="partners-rule-note"><b>Regra atual:</b> ${ruleSummary(p.rule)}.
      Desconto do indicado: primeiro mês gratuito + ${esc(p.rule?.discount_percent ?? 40)}% enquanto durar a parceria
      e enquanto o cliente for cliente do parceiro.${p.rule?.free_system ? ' Sistema gratuito para a operação do parceiro.' : ''}</p>

    <details><summary><b>Alterar regra de comissão</b> (exige 2FA, fica auditado, não é retroativo)</summary>
      <form id="partner-rule-form" data-id="${esc(p.id)}">${ruleFields(p.rule)}
        <label class="label">Justificativa<input name="audit_note" minlength="8" maxlength="500" required></label>
        ${totpField()}
        <button class="demo-button primary" type="submit">Salvar nova regra</button>
      </form></details>

    <details style="margin-top:12px"><summary><b>${suspended ? 'Reativar parceiro' : 'Suspender parceiro'}</b> (exige 2FA, fica auditado)</summary>
      <form id="partner-status-form" data-id="${esc(p.id)}" data-action="${suspended ? 'reactivate' : 'suspend'}">
        <p class="sub">${suspended
          ? 'O link e o código voltam a gerar indicações novas.'
          : 'O link e o código param de gerar indicação nova na hora. O histórico e as comissões já geradas continuam visíveis.'}</p>
        <label class="label">Justificativa<input name="reason" minlength="8" maxlength="500" required></label>
        ${totpField()}
        <button class="demo-button primary" type="submit">${suspended ? 'Reativar' : 'Suspender'}</button>
      </form></details>

    <h3 style="margin-top:20px">Indicações (${referrals.length})</h3>
    ${referrals.length ? `<div class="demo-table-wrap"><table class="demo-table"><thead><tr>
        <th>Empresa</th><th>Indicada em</th><th>Status</th><th>Plano</th><th>Comissão</th><th>Mudar status</th></tr></thead><tbody>
      ${referrals.map(r => `<tr>
        <td class="table-long"><b>${esc(r.company_name)}</b>${r.city ? `<br><small>${esc(r.city)}</small>` : ''}</td>
        <td>${date(r.created_at)}</td>
        <td>${pill(REFERRAL_STATUS[r.status] || r.status, r.status === 'active_client' ? '' : 'gray')}</td>
        <td>${esc(r.plan_name || '—')}</td>
        <td>${r.commission_cents != null ? `<span class="partners-money">${money(r.commission_cents == null ? null : r.commission_cents / 100)}</span>` : '—'}</td>
        <td><form class="partners-actions" data-referral-status="${esc(r.id)}">
          <select name="status" aria-label="Novo status">
            ${['in_conversation','not_closed','received'].map(v =>
              `<option value="${v}" ${r.status === v ? 'selected' : ''}>${REFERRAL_STATUS[v]}</option>`).join('')}
          </select>
          <input name="reason" placeholder="Motivo (se não fechou)" maxlength="300">
          <button class="demo-button" type="submit">Salvar</button></form></td>
      </tr>`).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma indicação ainda.</p>'}

    <h3 style="margin-top:20px">Comissões (${commissions.length})</h3>
    ${commissions.length ? `<div class="demo-table-wrap"><table class="demo-table"><thead><tr>
        <th>Empresa</th><th>Valor</th><th>Status</th><th>Liberada em</th><th>Paga em</th><th>Referência</th></tr></thead><tbody>
      ${commissions.map(c => `<tr>
        <td class="table-long"><b>${esc(c.company_name)}</b></td>
        <td class="partners-money">${money(c.amount_cents == null ? null : c.amount_cents / 100)}</td>
        <td>${commissionPill(c.status)}</td>
        <td>${date(c.released_at)}</td><td>${date(c.paid_at)}</td>
        <td>${esc(c.payment_reference || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma comissão gerada ainda. Ela nasce quando o cliente indicado paga a primeira mensalidade.</p>'}

    ${audit.length ? `<details style="margin-top:16px"><summary><b>Histórico / auditoria</b></summary>
      <div class="mini-list" style="margin-top:10px">${audit.map(a =>
        `<span>${dateTime(a.created_at)} · <b>${esc(a.action)}</b>${a.actor_name ? ' · ' + esc(a.actor_name) : ''}${a.note ? ' · ' + esc(a.note) : ''}</span>`).join('')}</div></details>` : ''}
  </article>`;
}

/* ---------- Aba 1: fila de comissões a pagar ---------- */
async function loadQueue(apiGet) {
  const d = await apiGet('/api/master/partners/commissions/queue');
  const items = d.items || [];
  const total = (d.total_cents ?? items.reduce((sum, c) => sum + Number(c.amount_cents || 0), 0)) / 100;
  return `<div class="demo-stats">
      <article class="demo-stat"><div><small>Total a pagar</small><strong>${money(total)}</strong></div></article>
      <article class="demo-stat"><div><small>Comissões liberadas</small><strong>${items.length}</strong></div></article>
    </div>
    <article class="demo-card"><h3>Fila de comissões a pagar</h3>
    <p class="sub">Pague por Pix fora do sistema e marque como paga aqui, com o código de dois fatores.
      Comissão já paga é travada pelo servidor: não paga duas vezes. Prazo combinado: até 5 dias úteis após a liberação.</p>
    ${items.length ? `<div class="demo-table-wrap"><table class="demo-table"><thead><tr>
        <th>Parceiro</th><th>Empresa indicada</th><th>Valor</th><th>Liberada em</th><th>Pagar até</th><th>Chave Pix</th><th>Marcar paga</th>
      </tr></thead><tbody>${items.map(c => `<tr>
        <td class="table-long"><b>${esc(c.partner_name)}</b></td>
        <td class="table-long">${esc(c.company_name)}</td>
        <td class="partners-money">${money(c.amount_cents == null ? null : c.amount_cents / 100)}</td>
        <td>${date(c.released_at)}</td>
        <td>${date(c.due_date)}</td>
        <td>${esc(c.pix_key_masked || c.pix_key || 'não cadastrada')}</td>
        <td><form data-commission-pay="${esc(c.id)}" data-amount="${esc((c.amount_cents ?? 0) / 100)}" data-partner="${esc(c.partner_name)}">
          <label class="label">Data do Pix<input name="paid_at" type="date" required></label>
          <label class="label">Referência do Pix<input name="payment_reference" maxlength="240" placeholder="Código da transação"></label>
          ${totpField()}
          <button class="demo-button primary" type="submit">Marcar como paga</button>
          <button class="demo-button" type="button" data-commission-hold="${esc(c.id)}">Segurar liberação</button>
        </form></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma comissão liberada aguardando pagamento.</p>'}
    </article>`;
}

/* ---------- Aba 2: novo parceiro ---------- */
function loadCreate() {
  return `<article class="demo-card"><h3>Novo parceiro</h3>
    <p class="sub">Ao salvar, o sistema gera o código e o link de indicação e envia o convite para o e-mail criar a senha.
      Ninguém se cadastra sozinho como parceiro.</p>
    <form id="partner-create-form">
      <div class="partners-form-grid">
        <label class="label">Nome do parceiro (empresa/entidade)<input name="name" maxlength="200" required></label>
        <label class="label">Pessoa de contato<input name="contact_name" maxlength="200" required></label>
        <label class="label">Tipo<select name="type">
          ${Object.entries(TYPE).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label class="label">Status inicial<select name="status">
          <option value="pending_contract">Pendente de contrato</option>
          <option value="active">Ativo</option>
          <option value="suspended">Suspenso</option></select></label>
        <label class="label">E-mail de acesso (login do portal)<input name="email" type="email" maxlength="200" required></label>
        <label class="label">WhatsApp de contato<input name="whatsapp" maxlength="30"></label>
        <label class="label">Cidade<input name="city" maxlength="120"></label>
        <label class="label">UF<input name="uf" maxlength="2" style="text-transform:uppercase"></label>
      </div>
      <h3 style="margin-top:16px">Regra de comissão</h3>
      <p class="partners-rule-note">Padrão decidido: comissão <b>única</b> de <b>20%</b> sobre a <b>primeira mensalidade paga</b>,
        teto de <b>R$ 50</b> por empresa, paga em até <b>5 dias úteis</b> após esse pagamento.
        Indicado com primeiro mês gratuito + <b>40%</b> enquanto durar a parceria e enquanto for cliente do parceiro.
        Ajuste os números se a regra deste parceiro for outra.</p>
      ${ruleFields()}
      <button class="demo-button primary" type="submit">Cadastrar parceiro</button>
    </form></article>`;
}

/* ---------- Interface com o master-runtime ---------- */
async function load({apiGet, tabIndex}) {
  if (tabIndex === 1) return loadQueue(apiGet);
  if (tabIndex === 2) return loadCreate();
  return loadList(apiGet);
}

function bind({apiWrite, refresh}) {
  const root = document;
  root.querySelector('#partners-filter')?.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    filter = {q: String(f.get('q') || '').trim(), type: String(f.get('type') || ''), status: String(f.get('status') || '')};
    refresh();
  });
  root.querySelectorAll('[data-partner-open]').forEach(b => b.onclick = () => {
    selectedPartner = selectedPartner === b.dataset.partnerOpen ? '' : b.dataset.partnerOpen;
    refresh();
  });

  root.querySelector('#partner-create-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    if (!confirm(`Cadastrar ${f.get('name')} como parceiro e enviar o convite para ${f.get('email')}?`)) return;
    b.disabled = true;
    try {
      const r = await apiWrite('/api/master/partners', 'POST', {
        display_name: String(f.get('name') || '').trim(),
        contact_name: String(f.get('contact_name') || '').trim(),
        partner_type: f.get('type'), status: f.get('status'),
        email: String(f.get('email') || '').trim(),
        whatsapp: String(f.get('whatsapp') || '').trim() || null,
        city: String(f.get('city') || '').trim() || null,
        state: String(f.get('uf') || '').trim().toUpperCase() || null,
        rule: readRule(f)
      });
      const created = r.partner || {};
      selectedPartner = String(created.id || '');
      alert(`Parceiro cadastrado.\nCódigo: ${created.referral_code || '—'}\nLink: ${created.referral_link || '—'}\nSenha temporária: ${r.temporary_password || '—'}\nPasse a senha ao parceiro; ele troca no primeiro acesso.`);
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelector('#partner-rule-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
    if (!confirm('Salvar a nova regra? Vale só para indicações novas; comissões já geradas mantêm a regra da época. Gera aditivo de contrato.')) return;
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/' + encodeURIComponent(form.dataset.id) + '/rule', 'PATCH',
        {rule: readRule(f), audit_note: String(f.get('audit_note') || '').trim(), code: String(f.get('code')).trim()});
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelector('#partner-status-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    const action = form.dataset.action;
    if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
    if (!confirm(action === 'suspend'
      ? 'Suspender o parceiro? O link e o código param de gerar indicação nova na hora.'
      : 'Reativar o parceiro? O link e o código voltam a valer.')) return;
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/' + encodeURIComponent(form.dataset.id) + '/' + action, 'POST',
        {reason: String(f.get('reason') || '').trim(), code: String(f.get('code')).trim()});
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelectorAll('[data-referral-status]').forEach(form =>
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form), b = e.submitter;
      b.disabled = true;
      try {
        await apiWrite('/api/master/partners/referrals/'
          + encodeURIComponent(form.dataset.referralStatus) + '/status', 'POST',
          {status: f.get('status'), reason: String(f.get('reason') || '').trim() || null});
        await refresh();
      } catch (err) { alert(err.message); b.disabled = false; }
    }));

  root.querySelectorAll('[data-commission-pay]').forEach(form =>
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form), b = e.submitter;
      if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
      if (!confirm(`Marcar como paga a comissão de ${money(form.dataset.amount)} para ${form.dataset.partner}, paga em ${f.get('paid_at')}? Fica auditado e não pode ser paga de novo.`)) return;
      b.disabled = true;
      if (!form.dataset.idempotencyKey) {
        form.dataset.idempotencyKey = 'partner-commission-' + Date.now().toString(36)
          + '-' + Math.random().toString(36).slice(2, 10);
      }
      try {
        await apiWrite('/api/master/partners/commissions/' + encodeURIComponent(form.dataset.commissionPay) + '/pay', 'POST', {
          code: String(f.get('code')).trim(),
          paid_at: f.get('paid_at'),
          payment_reference: String(f.get('payment_reference') || '').trim() || null,
          idempotency_key: form.dataset.idempotencyKey
        });
        delete form.dataset.idempotencyKey;
        await refresh();
      } catch (err) { alert(err.message); b.disabled = false; }
    }));

  root.querySelectorAll('[data-commission-hold]').forEach(b => b.onclick = async () => {
    const reason = prompt('Justificativa para segurar esta liberação (fica registrada):');
    if (!reason || reason.trim().length < 8) return;
    const code = prompt('Código de dois fatores do autenticador Master:');
    if (!validCode(code)) { alert('Código de dois fatores inválido.'); return; }
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/commissions/' + encodeURIComponent(b.dataset.commissionHold) + '/hold', 'POST',
        {reason: reason.trim(), code: code.trim()});
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });
}

window.CertusMasterPartners = Object.freeze({load, bind});
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {load, bind, readRule, ruleSummary, money, esc, validCode};
}
})();

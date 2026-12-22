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
const STATUS = {active:'Ativo', pending_contract:'Pendente de contrato', suspended:'Suspenso', ended:'Encerrado'};
const REFERRAL_STATUS = {awaiting_approval:'Aguardando aprovação', received:'Recebida', in_conversation:'Em conversa',
  trial:'Em teste / implantação', active_client:'Cliente ativo', not_closed:'Não fechou', cancelled:'Cancelou',
  conflict:'Conflito de indicação', expired:'Expirou', pending_confirmation:'Aguardando confirmação'};
const COMMISSION_STATUS = {predicted:'Prevista', forecast:'Prevista', released:'Liberada', paid:'Paga', cancelled:'Cancelada', held:'Segurada'};
const MODEL = {percent_capped:'Percentual com teto (comissão única)', fixed:'Valor fixo por empresa',
  none:'Sem comissão em dinheiro (sistema gratuito)', free_system_only:'Sem comissão em dinheiro (sistema gratuito)'};
const ORIGIN = {link:'Link de indicação', code:'Código informado', master:'Registro pela Certus', manual:'Registro manual aprovado'};
const ACTOR = {master:'Certus (Master)', partner:'Parceiro', system:'Sistema'};
const AUDIT_ACTION = {
  'partner.created':'Parceria criada', 'partner.profile.updated':'Dados da parceria atualizados',
  'partner.rule.changed':'Regra de comissão alterada', 'partner.suspended':'Parceria suspensa',
  'partner.reactivated':'Parceria reativada', 'partner.password.reset_by_master':'Senha redefinida pela Certus',
  'partner.password.changed':'Senha alterada pelo parceiro', 'partner.password.reset':'Senha redefinida pelo parceiro',
  'partner.password_reset.requested':'Redefinição de senha solicitada', 'partner.pix.changed':'Chave Pix atualizada',
  'partner.contract.regenerated':'Contrato gerado/atualizado', 'partner.contract.signed':'Contrato assinado',
  'partner.referral.linked':'Empresa indicada registrada', 'partner.referral.status_changed':'Status de indicação atualizado',
  'partner.referral.conflict':'Indicação em conflito registrada',
  'partner.referral.discount_applied':'Desconto do indicado aplicado',
  'partner.referral.first_payment':'Cliente indicado fez o primeiro pagamento',
  'partner.commission.paid':'Comissão marcada como paga', 'partner.commission.held':'Comissão segurada para conferência',
  'partner.commission.released':'Comissão liberada de volta'};
/* Nenhum código interno cru na tela: valor desconhecido vira texto claro. */
const label = (map, v, fallback = 'Situação a confirmar') => map[v] || fallback;

let selectedPartner = '';
let filter = {q:'', type:'', status:''};
let lastCreated = null;   // acesso recém-criado/resetado: senha temporária só aparece aqui
const referralLink = code => code
  ? 'https://vagasio.com.br/certus/cadastro.html?parceiro=' + encodeURIComponent(code) : '';
const maskPix = v => v ? '•••' + String(v).slice(-4) : 'não cadastrada';
const CONTRACT_STATUS = {generated:'Aguardando assinatura', pending_signature:'Aguardando assinatura',
  signed:'Assinado', superseded:'Substituído por versão nova', not_generated:'Não gerado', draft:'Minuta em preparação'};
const contractLabel = v => label(CONTRACT_STATUS, v, 'Situação do contrato a confirmar');
const MANUAL_REFERRAL = {received:['in_conversation','not_closed'],
  in_conversation:['not_closed'], trial:['not_closed','cancelled'],
  active_client:['cancelled'], awaiting_approval:['not_closed']};

const pill = (text, kind = '') => `<span class="pill ${kind}">${esc(text)}</span>`;
const statusPill = s => pill(label(STATUS, s), s === 'active' ? '' : s === 'suspended' || s === 'ended' ? 'red' : 'warm');
const commissionPill = s => pill(label(COMMISSION_STATUS, s), s === 'paid' ? '' : s === 'released' ? 'warm' : 'gray');
const totpField = label => `<label class="label">${esc(label || 'Código de dois fatores do Master')}
  <input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label>`;
const validCode = v => /^\d{6}$/.test(String(v || '').trim());

function ruleFields(rule = null) {
  const isNew = !rule;
  rule = rule || {};
  const r = {model:rule.commission_model || 'percent_capped',
             percent:rule.commission_percent ?? 20,
             /* Cadastro novo nasce COM teto de R$ 50 preenchido (antes vinha vazio
                = sem teto). Na edição, teto vazio continua significando sem teto. */
             cap_amount:rule.commission_cap_cents == null ? (isNew ? 50 : '') : rule.commission_cap_cents / 100,
             fixed_amount:rule.commission_fixed_cents == null ? '' : rule.commission_fixed_cents / 100,
             referral_discount_percent:rule.discount_percent ?? 40,
             free_system:rule.free_system ?? true};
  return `<div class="partners-form-grid">
    <label class="label full">Modelo de contrapartida<select name="model">
      ${Object.entries(MODEL).map(([v, l]) => `<option value="${v}" ${r.model === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label>
    <label class="label">Comissão única (%)<input name="percent" type="number" min="0" max="100" step="0.01" value="${esc(r.percent)}">
      <small>Sobre a primeira mensalidade paga pelo cliente indicado.</small></label>
    <label class="label">Teto por empresa (R$)<input name="cap_amount" type="number" min="0" step="0.01" value="${esc(r.cap_amount)}">
      <small>Deixe vazio só se for sem teto de propósito.</small></label>
    <label class="label">Valor fixo por empresa (R$, se modelo fixo)<input name="fixed_amount" type="number" min="0" step="0.01" value="${esc(r.fixed_amount)}"></label>
    <label class="label">Prazo de pagamento<input value="Até 5 dias úteis (fixo)" disabled>
      <small>Após o pagamento da primeira mensalidade do cliente. O sistema usa sempre 5 dias úteis.</small></label>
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

function validateRuleInput(rule) {
  if (rule.commission_model === 'percent_capped' && !(rule.commission_percent > 0))
    return 'Informe o percentual da comissão (maior que zero) ou troque o modelo.';
  if (rule.commission_model === 'fixed' && !(rule.commission_fixed_cents > 0))
    return 'Informe o valor fixo da comissão ou troque o modelo.';
  if (rule.commission_cap_cents !== null && rule.commission_cap_cents < 0)
    return 'Teto inválido.';
  return '';
}

const ruleSummary = rule => {
  if (!rule) return '—';
  if (rule.commission_model === 'none' || rule.commission_model === 'free_system_only') return 'Sistema gratuito, sem comissão em dinheiro';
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
  /* A API não filtra: filtro aplicado aqui, senão buscar não fazia nada. */
  const items = (d.items || []).filter(p =>
    (!filter.type || p.partner_type === filter.type)
    && (!filter.status || p.status === filter.status)
    && (!filter.q || [p.display_name, p.contact_name, p.email, p.referral_code, p.city]
        .some(v => String(v || '').toLowerCase().includes(filter.q.toLowerCase()))));
  let html = `<form class="partners-toolbar" id="partners-filter">
      <input type="search" name="q" placeholder="Buscar parceiro…" value="${esc(filter.q)}" aria-label="Buscar parceiro">
      <select name="type" aria-label="Tipo"><option value="">Todos os tipos</option>
        ${Object.entries(TYPE).map(([v, l]) => `<option value="${v}" ${filter.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select name="status" aria-label="Status"><option value="">Todos os status</option>
        ${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${filter.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="demo-button" type="submit">Filtrar</button>
    </form>`;
  html += items.length ? `<article class="demo-card"><div class="demo-table-wrap partners-table-wrap"><table class="demo-table partners-table"><thead><tr>
      <th>Parceiro</th><th>Tipo</th><th>Cidade/UF</th><th>Status</th><th>Indicações</th><th>Clientes ativos</th>
      <th>Comissão a pagar</th><th>Já paga</th><th></th></tr></thead><tbody>
    ${items.map(p => `<tr>
      <td class="table-long" data-label="Parceiro"><b>${esc(p.display_name)}</b>${p.contact_name ? `<br><small>${esc(p.contact_name)}</small>` : ''}
        ${p.referral_code ? `<br><span class="partners-code">${esc(p.referral_code)}</span>` : ''}
        <br><small>Contrato: ${esc(contractLabel(p.contract_status))}</small></td>
      <td data-label="Tipo">${esc(label(TYPE, p.partner_type, 'Outro'))}</td>
      <td data-label="Cidade/UF">${esc([p.city, p.state].filter(Boolean).join('/') || '—')}</td>
      <td data-label="Status">${statusPill(p.status)}</td>
      <td data-label="Indicações">${esc(p.referrals ?? 0)}</td>
      <td data-label="Clientes ativos">${esc(p.active_clients ?? 0)}</td>
      <td class="partners-money" data-label="Comissão a pagar">${money((p.payable_cents ?? 0) / 100)}</td>
      <td data-label="Já paga">${money((p.paid_cents ?? 0) / 100)}</td>
      <td data-label="Ficha"><button class="demo-button" type="button" data-partner-open="${esc(p.id)}">${selectedPartner === String(p.id) ? 'Fechar ficha' : 'Abrir ficha'}</button></td>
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
  const contract = d.contract || null;
  let audit = d.audit || [];
  if (!audit.length) {
    try {
      const a = await apiGet('/api/master/partners/' + encodeURIComponent(id) + '/audit');
      audit = a.items || [];
    } catch { /* auditoria é complementar: ficha abre mesmo sem ela */ }
  }
  /* Empresas clientes existentes para o "Registrar indicação". Se a lista
     não carregar, o formulário continua utilizável pelo nome da empresa. */
  let companies = [];
  try {
    const o = await apiGet('/api/master/overview');
    companies = (o.items || []).filter(c => c && c.id && c.name);
  } catch { companies = []; }
  const suspended = p.status === 'suspended';
  const ended = p.status === 'ended';
  const contractStatus = contract?.status || p.contract_status || null;
  return `<article class="demo-card" id="partner-detail">
    <h3>Ficha · ${esc(p.display_name)}</h3>
    <p class="sub">${esc(label(TYPE, p.partner_type, 'Outro'))} · ${esc([p.city, p.state].filter(Boolean).join('/') || '—')} · ${statusPill(p.status)}</p>
    <div class="mini-list">
      <span>Contato: <b>${esc(p.contact_name || '—')}</b> · ${esc(p.whatsapp || '—')}</span>
      <span>E-mail de acesso ao portal: <b>${esc(p.email || '—')}</b> (é este e-mail que o parceiro usa para entrar)</span>
      <span>Código: <span class="partners-code">${esc(p.referral_code || '—')}</span></span>
      <span>Link: <span class="partners-code">${esc(referralLink(p.referral_code) || '—')}</span></span>
      <span>Chave Pix: <b>${esc(maskPix(p.pix_key))}</b>${p.pix_holder_name ? ' · ' + esc(p.pix_holder_name) : ''}</span>
      <span>Contrato: <b>${esc(contractStatus ? contractLabel(contractStatus) + (contract?.version ? ' · versão ' + contract.version : '') : 'não gerado')}</b>${contract?.signed_at || p.contract_signed_at ? ' · assinado em ' + date(contract?.signed_at || p.contract_signed_at) : ''}</span>
    </div>
    <p class="partners-rule-note"><b>Regra atual:</b> ${ruleSummary(p.rule)}.
      Desconto do indicado: primeiro mês gratuito + ${esc(p.rule?.discount_percent ?? 40)}% enquanto durar a parceria
      e enquanto o cliente for cliente do parceiro.${p.rule?.free_system ? ' Sistema gratuito para a operação do parceiro.' : ''}</p>
    ${ended ? '<p class="partners-rule-note">Parceria encerrada: link, código e acesso não geram indicação nova. O histórico abaixo continua visível.</p>' : ''}

    <section class="partners-action">
      <h3>Registrar indicação</h3>
      <p class="sub">Empresa que este parceiro indicou. Escolha uma empresa cliente já cadastrada
        <b>ou</b> escreva o nome da empresa indicada. Ao registrar, a indicação fica amarrada a este parceiro;
        a <b>comissão prevista</b> nasce pela regra dele quando a empresa tem assinatura/teste, é
        <b>liberada após o primeiro pagamento</b> da mensalidade dela e entra na aba
        “Fila de comissões” para você pagar por Pix e marcar como paga com o código de dois fatores.</p>
      <form id="partner-referral-form" data-id="${esc(p.id)}" data-code="${esc(p.referral_code || '')}">
        <div class="partners-form-grid">
          <label class="label full">Empresa cliente já cadastrada
            <select name="company_id">
              <option value="">— escolher empresa cadastrada —</option>
              ${companies.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </select>
            <small>${companies.length ? 'Use esta opção quando a empresa já é cliente/teste na Certus: a comissão prevista é calculada pela assinatura dela.'
              : 'A lista de empresas não carregou agora; registre pelo nome abaixo.'}</small></label>
          <label class="label">Ou nome da empresa indicada<input name="company_name" maxlength="200" placeholder="Nome da empresa"></label>
          <label class="label">Cidade da empresa<input name="city" maxlength="120"></label>
        </div>
        <button class="demo-button primary" type="submit">Registrar indicação deste parceiro</button>
      </form>
    </section>

    <section class="partners-action">
      <h3>Redefinir senha</h3>
      <p class="sub">Use se o parceiro perdeu a senha temporária ou não consegue entrar.
        A senha antiga para de valer na hora, uma temporária nova aparece aqui na tela
        (copiável e com envio no WhatsApp) e ele cria a senha dele no primeiro acesso.</p>
      <button class="demo-button primary" type="button" data-partner-reset="${esc(p.id)}">Redefinir senha — gerar temporária nova</button>
    </section>
    ${lastCreated && lastCreated.id === String(p.id) ? createdCard(lastCreated) : ''}

    <section class="partners-action">
      <h3>Editar e-mail de acesso e dados</h3>
      <p class="sub">Se trocar o e-mail, o parceiro passa a entrar com o e-mail novo
        (a senha continua a mesma). E-mail que já é de outro parceiro é recusado.</p>
      <form id="partner-edit-form" data-id="${esc(p.id)}">
        <div class="partners-form-grid">
          <label class="label">E-mail de acesso (login)<input name="email" type="email" maxlength="200" required value="${esc(p.email || '')}"></label>
          <label class="label">Pessoa de contato<input name="contact_name" maxlength="200" value="${esc(p.contact_name || '')}"></label>
          <label class="label">WhatsApp<input name="whatsapp" maxlength="32" value="${esc(p.whatsapp || '')}"></label>
          <label class="label">Cidade<input name="city" maxlength="120" value="${esc(p.city || '')}"></label>
          <label class="label">UF<input name="state" maxlength="2" pattern="[A-Za-z]{2}" style="text-transform:uppercase" value="${esc(p.state || '')}"></label>
        </div>
        <button class="demo-button primary" type="submit">Salvar e-mail e dados</button>
      </form>
    </section>

    <section class="partners-action">
      <h3>Contrato da parceria</h3>
      <p class="sub">Situação: <b>${esc(contractStatus ? contractLabel(contractStatus) : 'não gerado')}</b>${contract?.version ? ' · versão ' + esc(contract.version) : ''}.
        ${contractStatus === 'signed' ? 'Contrato assinado arquivado.' : 'A assinatura é fora do portal: baixe o PDF, colha a assinatura e anexe o PDF assinado aqui.'}</p>
      <div class="partners-actions">
        <button class="demo-button" type="button" data-contract-download="${esc(p.id)}">Baixar PDF do contrato</button>
        <button class="demo-button" type="button" data-contract-regenerate="${esc(p.id)}">Gerar contrato atualizado</button>
      </div>
      <form id="partner-contract-signed-form" data-id="${esc(p.id)}" style="margin-top:12px">
        <label class="label">Anexar PDF assinado<input name="signed_pdf" type="file" accept="application/pdf,.pdf" required>
          <small>Até 2 MB. Ao anexar, o contrato fica “Assinado” e parceiro pendente de contrato passa a “Ativo”.</small></label>
        <button class="demo-button primary" type="submit">Anexar contrato assinado</button>
      </form>
    </section>

    <section class="partners-action">
      <h3>Alterar regra de comissão</h3>
      <p class="sub">Exige o código de dois fatores, fica auditado e não é retroativo:
        vale para indicações novas e gera contrato atualizado.</p>
      <form id="partner-rule-form" data-id="${esc(p.id)}">${ruleFields(p.rule)}
        ${totpField()}
        <button class="demo-button primary" type="submit">Salvar nova regra</button>
      </form>
    </section>

    <section class="partners-action">
      <h3>${suspended ? 'Reativar parceiro' : 'Suspender parceiro'}</h3>
      <p class="sub">${suspended
        ? 'O link e o código voltam a gerar indicações novas. Exige o código de dois fatores e fica auditado.'
        : 'O link e o código param de gerar indicação nova na hora. O histórico e as comissões já geradas continuam visíveis. Exige justificativa e o código de dois fatores.'}</p>
      <form id="partner-status-form" data-id="${esc(p.id)}" data-action="${suspended ? 'reactivate' : 'suspend'}">
        ${suspended ? '' : '<label class="label">Justificativa<input name="reason" minlength="8" maxlength="500" required></label>'}
        ${totpField()}
        <button class="demo-button primary" type="submit">${suspended ? 'Reativar parceiro' : 'Suspender parceiro'}</button>
      </form>
    </section>

    <h3 style="margin-top:20px">Indicações (${referrals.length})</h3>
    ${referrals.length ? `<div class="demo-table-wrap partners-table-wrap"><table class="demo-table partners-table"><thead><tr>
        <th>Empresa</th><th>Indicada em</th><th>Origem</th><th>Status</th><th>Plano</th><th>Comissão</th><th>Mudar status</th></tr></thead><tbody>
      ${referrals.map(r => `<tr>
        <td class="table-long" data-label="Empresa"><b>${esc(r.company_name)}</b>${r.city ? `<br><small>${esc(r.city)}</small>` : ''}${r.closed_reason ? `<br><small>${esc(r.closed_reason)}</small>` : ''}</td>
        <td data-label="Indicada em">${date(r.created_at)}</td>
        <td data-label="Origem">${esc(label(ORIGIN, r.origin, 'Registro da Certus'))}</td>
        <td data-label="Status">${pill(label(REFERRAL_STATUS, r.status), r.status === 'active_client' ? '' : 'gray')}</td>
        <td data-label="Plano">${esc(r.plan_name || '—')}</td>
        <td data-label="Comissão">${r.commission_cents != null ? `<span class="partners-money">${money(r.commission_cents / 100)}</span><br><small>${esc(label(COMMISSION_STATUS, r.commission_status, ''))}</small>` : '—'}</td>
        <td data-label="Mudar status">${(MANUAL_REFERRAL[r.status] || []).length ? `<form class="partners-actions" data-referral-status="${esc(r.id)}">
          <select name="status" aria-label="Novo status">
            ${(MANUAL_REFERRAL[r.status] || []).map(v =>
              `<option value="${v}">${REFERRAL_STATUS[v]}</option>`).join('')}
          </select>
          <input name="reason" placeholder="Motivo (se não fechou)" maxlength="300">
          <button class="demo-button" type="submit">Salvar</button></form>`
          : '<small>Status definido pelo sistema</small>'}</td>
      </tr>`).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma indicação ainda. Registre a primeira no formulário “Registrar indicação” acima, ou compartilhe o link do parceiro.</p>'}

    <h3 style="margin-top:20px">Comissões (${commissions.length})</h3>
    ${commissions.length ? `<div class="demo-table-wrap partners-table-wrap"><table class="demo-table partners-table"><thead><tr>
        <th>Empresa</th><th>Valor</th><th>Status</th><th>Liberada em</th><th>Paga em</th><th>Referência</th></tr></thead><tbody>
      ${commissions.map(c => `<tr>
        <td class="table-long" data-label="Empresa"><b>${esc(c.company_name)}</b></td>
        <td class="partners-money" data-label="Valor">${money(c.amount_cents == null ? null : c.amount_cents / 100)}</td>
        <td data-label="Status">${commissionPill(c.status)}</td>
        <td data-label="Liberada em">${date(c.released_at)}</td><td data-label="Paga em">${date(c.paid_at)}</td>
        <td data-label="Referência">${esc(c.payment_reference || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma comissão gerada ainda. Ela nasce prevista quando a empresa indicada tem assinatura/teste e libera após o primeiro pagamento da mensalidade dela.</p>'}

    ${audit.length ? `<details style="margin-top:16px"><summary><b>Histórico / auditoria</b></summary>
      <div class="mini-list" style="margin-top:10px">${audit.map(a =>
        `<span>${dateTime(a.created_at)} · <b>${esc(label(AUDIT_ACTION, a.action, 'Movimentação da parceria'))}</b>${a.actor_type ? ' · ' + esc(label(ACTOR, a.actor_type, 'Certus')) : ''}${a.details?.reason ? ' · ' + esc(a.details.reason) : ''}</span>`).join('')}</div></details>` : ''}
  </article>`;
}

/* ---------- Aba 1: fila de comissões a pagar ---------- */
async function loadQueue(apiGet) {
  const d = await apiGet('/api/master/partners/commissions/queue');
  const items = d.items || [];
  const released = items.filter(c => c.status === 'released');
  const held = items.filter(c => c.status === 'held');
  const total = (d.total_cents ?? released.reduce((sum, c) => sum + Number(c.amount_cents || 0), 0)) / 100;
  const row = c => `<tr>
        <td class="table-long" data-label="Parceiro"><b>${esc(c.partner_name)}</b>${c.contract_status && c.contract_status !== 'signed' ? '<br><small>Contrato: ' + esc(contractLabel(c.contract_status)) + '</small>' : ''}</td>
        <td class="table-long" data-label="Empresa indicada">${esc(c.company_name)}</td>
        <td class="partners-money" data-label="Valor">${money(c.amount_cents == null ? null : c.amount_cents / 100)}</td>
        <td data-label="Liberada em">${date(c.released_at)}</td>
        <td data-label="Pagar até">${date(c.due_date)}</td>
        <td data-label="Chave Pix">${esc(maskPix(c.pix_key))}${c.pix_holder_name ? '<br><small>' + esc(c.pix_holder_name) + '</small>' : ''}</td>
        <td data-label="Ação">${c.status === 'held'
          ? `<span class="pill warm">Segurada</span>${c.held_reason ? '<br><small>' + esc(c.held_reason) + '</small>' : ''}
             <form data-commission-release="${esc(c.id)}" style="margin-top:8px">
               ${totpField('Código de dois fatores para liberar')}
               <button class="demo-button" type="submit">Liberar de volta</button>
             </form>`
          : `<form data-commission-pay="${esc(c.id)}" data-amount="${esc((c.amount_cents ?? 0) / 100)}" data-partner="${esc(c.partner_name)}">
          <label class="label">Data do Pix<input name="paid_at" type="date"></label>
          <label class="label">Referência do Pix<input name="payment_reference" maxlength="200" placeholder="Código da transação"></label>
          ${totpField()}
          <button class="demo-button primary" type="submit">Marcar como paga</button>
        </form>
        <form data-commission-hold="${esc(c.id)}" style="margin-top:12px">
          <label class="label">Justificativa para segurar<input name="reason" minlength="8" maxlength="500" required placeholder="Ex.: conferir contrato assinado"></label>
          ${totpField('Código de dois fatores para segurar')}
          <button class="demo-button" type="submit">Segurar liberação</button>
        </form>`}</td></tr>`;
  return `<div class="demo-stats">
      <article class="demo-stat"><div><small>Total a pagar (liberadas)</small><strong>${money(total)}</strong></div></article>
      <article class="demo-stat"><div><small>Liberadas</small><strong>${released.length}</strong></div></article>
      <article class="demo-stat"><div><small>Seguradas</small><strong>${held.length}</strong></div></article>
    </div>
    <article class="demo-card"><h3>Fila de comissões a pagar</h3>
    <p class="sub">Pague por Pix fora do sistema e marque como paga aqui, com o código de dois fatores.
      A data registrada é a de hoje. Comissão já paga é travada pelo servidor: não paga duas vezes.
      Prazo combinado: até 5 dias úteis após a liberação. Segurada não entra no total a pagar.</p>
    ${items.length ? `<div class="demo-table-wrap partners-table-wrap"><table class="demo-table partners-table"><thead><tr>
        <th>Parceiro</th><th>Empresa indicada</th><th>Valor</th><th>Liberada em</th><th>Pagar até</th><th>Chave Pix</th><th>Ação</th>
      </tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`
      : '<p class="sub">Nenhuma comissão liberada aguardando pagamento.</p>'}
    </article>`;
}

function createdCard(c) {
  const link = referralLink(c.referral_code);
  const msg = `Seu acesso ao Portal do Parceiro Certus:\nhttps://vagasio.com.br/certus/partner.html`
    + `\nE-mail: ${c.email}\nSenha temporária: ${c.temporary_password}`
    + `\nNo primeiro acesso você cria sua senha. Seu link de indicação: ${link} (código ${c.referral_code})`;
  return `<article class="demo-card" id="partner-created" style="border:2px solid #7B0636">
    <h3>Acesso criado — copie e passe ao parceiro agora</h3>
    <p class="sub">A senha temporária <b>só aparece aqui</b>. Se fechar sem copiar, use
      “Redefinir senha” na ficha do parceiro para gerar outra.</p>
    <div class="mini-list">
      <span>Portal: <span class="partners-code">https://vagasio.com.br/certus/partner.html</span></span>
      <span>E-mail de acesso: <b>${esc(c.email)}</b></span>
      <span>Senha temporária: <span class="partners-code">${esc(c.temporary_password)}</span></span>
      <span>Código: <span class="partners-code">${esc(c.referral_code)}</span></span>
      <span>Link: <span class="partners-code">${esc(link)}</span></span>
    </div>
    <div class="partners-actions" style="margin-top:12px">
      <button class="demo-button primary" type="button" data-copy-text="${esc(msg)}">Copiar mensagem completa</button>
      <button class="demo-button" type="button" data-copy-text="${esc(c.temporary_password)}">Copiar só a senha</button>
      <a class="demo-button" target="_blank" rel="noopener noreferrer"
         href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar no WhatsApp</a>
    </div></article>`;
}

/* ---------- Aba 2: novo parceiro ---------- */
function loadCreate() {
  return `<article class="demo-card"><h3>Novo parceiro</h3>
    <p class="sub">Ao salvar, o sistema gera código, link e <b>senha temporária</b> — ela aparece aqui na tela,
      uma única vez, para você passar ao parceiro junto com o e-mail de acesso.
      Ninguém se cadastra sozinho como parceiro.</p>
    ${lastCreated ? createdCard(lastCreated) : ''}
    <form id="partner-create-form">
      <div class="partners-form-grid">
        <label class="label">Nome do parceiro (empresa/entidade)<input name="name" maxlength="200" required></label>
        <label class="label">Pessoa de contato<input name="contact_name" maxlength="200" required></label>
        <label class="label">Tipo<select name="type">
          ${Object.entries(TYPE).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label class="label">Status inicial<select name="status">
          <option value="pending_contract">Pendente de contrato</option>
          <option value="active">Ativo</option></select></label>
        <label class="label">E-mail de acesso (login do portal)<input name="email" type="email" maxlength="200" required></label>
        <label class="label">WhatsApp de contato<input name="whatsapp" maxlength="30"></label>
        <label class="label">Cidade<input name="city" maxlength="120"></label>
        <label class="label">UF<input name="uf" maxlength="2" pattern="[A-Za-z]{2}" style="text-transform:uppercase"></label>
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

/* Contrato do registro manual de indicação (front -> API):
   POST /api/master/partners/:id/referrals  {company_id}            (empresa já cadastrada)
   POST /api/master/partners/:id/referrals  {company_name, city?}   (empresa ainda não cadastrada)
   Resposta esperada: 201 {referral:{id,company_name,status}, commission?}.
   Enquanto a API nova não responde (404), empresa já cadastrada usa a rota
   existente POST /api/master/partners/referrals/link {code, company_id, origin:'master'}.
   Depois de registrar, POST /api/master/partners/sync recalcula a comissão
   prevista/liberada a partir da assinatura da empresa indicada. */
function buildReferralPayload({companyId, companyName, city}) {
  if (companyId) return {company_id: companyId};
  const name = String(companyName || '').trim();
  if (!name) return null;
  return {company_name: name, ...(String(city || '').trim() ? {city: String(city).trim()} : {})};
}
async function registerReferral(apiWrite, partnerId, referralCode, payload) {
  try {
    return await apiWrite('/api/master/partners/' + encodeURIComponent(partnerId) + '/referrals', 'POST', payload);
  } catch (err) {
    const notFound = err.status === 404 || /\(404\)|indisponível na API/.test(String(err.message || ''));
    if (!notFound) throw err;
    if (payload.company_id && referralCode) {
      return apiWrite('/api/master/partners/referrals/link', 'POST',
        {code: referralCode, company_id: payload.company_id, origin: 'master'});
    }
    throw Error('Registro de indicação pelo nome ainda não está disponível no sistema. '
      + 'Cadastre a empresa como cliente primeiro e depois registre a indicação escolhendo a empresa cadastrada, '
      + 'ou peça para a empresa entrar pelo link do parceiro.');
  }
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
    const rule = readRule(f);
    const ruleError = validateRuleInput(rule);
    if (ruleError) { alert(ruleError); return; }
    if (!confirm(`Cadastrar ${f.get('name')} como parceiro com acesso pelo e-mail ${f.get('email')}? A senha temporária aparece na tela para você passar a ele.`)) return;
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
        rule
      });
      const created = r.partner || {};
      selectedPartner = String(created.id || '');
      lastCreated = {id: selectedPartner, email: created.email || String(f.get('email') || '').trim().toLowerCase(),
        temporary_password: r.temporary_password || '—', referral_code: created.referral_code || '—'};
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelector('#partner-rule-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
    const rule = readRule(f);
    const ruleError = validateRuleInput(rule);
    if (ruleError) { alert(ruleError); return; }
    if (!confirm('Salvar a nova regra? Vale só para indicações novas; comissões já geradas mantêm a regra da época. Gera aditivo de contrato.')) return;
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/' + encodeURIComponent(form.dataset.id) + '/rule', 'PATCH',
        {rule, code: String(f.get('code')).trim()});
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
      if (!confirm(`Marcar como paga HOJE a comissão de ${money(form.dataset.amount)} para ${form.dataset.partner}? Confirme só depois de fazer o Pix. Fica auditado e não pode ser paga de novo.`)) return;
      b.disabled = true;
      if (!form.dataset.idempotencyKey) {
        form.dataset.idempotencyKey = 'partner-commission-' + Date.now().toString(36)
          + '-' + Math.random().toString(36).slice(2, 10);
      }
      try {
        await apiWrite('/api/master/partners/commissions/' + encodeURIComponent(form.dataset.commissionPay) + '/pay', 'POST', {
          code: String(f.get('code')).trim(),
          paid_at: String(f.get('paid_at') || '').trim() || null,
          payment_reference: String(f.get('payment_reference') || '').trim() || null,
          idempotency_key: form.dataset.idempotencyKey
        });
        delete form.dataset.idempotencyKey;
        await refresh();
      } catch (err) { alert(err.message); b.disabled = false; }
    }));

  root.querySelectorAll('[data-commission-hold]').forEach(form =>
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form), b = e.submitter;
      const reason = String(f.get('reason') || '').trim();
      if (reason.length < 8) { alert('Informe a justificativa para segurar (mínimo 8 caracteres).'); return; }
      if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
      if (!confirm('Segurar esta comissão? Ela sai do total a pagar até você liberar de volta.')) return;
      b.disabled = true;
      try {
        await apiWrite('/api/master/partners/commissions/' + encodeURIComponent(form.dataset.commissionHold) + '/hold', 'POST',
          {reason, code: String(f.get('code')).trim()});
        await refresh();
      } catch (err) { alert(err.message); b.disabled = false; }
    }));

  root.querySelectorAll('[data-commission-release]').forEach(form =>
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form), b = e.submitter;
      if (!validCode(f.get('code'))) { alert('Informe o código de dois fatores do autenticador Master.'); return; }
      if (!confirm('Liberar esta comissão de volta para a fila de pagamento?')) return;
      b.disabled = true;
      try {
        await apiWrite('/api/master/partners/commissions/' + encodeURIComponent(form.dataset.commissionRelease) + '/release', 'POST',
          {code: String(f.get('code')).trim()});
        await refresh();
      } catch (err) { alert(err.message); b.disabled = false; }
    }));

  root.querySelectorAll('[data-partner-reset]').forEach(b => b.onclick = async () => {
    if (!confirm('Gerar senha temporária nova? A senha atual do parceiro para de valer na hora.')) return;
    b.disabled = true;
    try {
      const r = await apiWrite('/api/master/partners/' + encodeURIComponent(b.dataset.partnerReset) + '/reset-password', 'POST', {});
      const created = r.partner || {};
      lastCreated = {id: String(created.id || b.dataset.partnerReset), email: created.email || '',
        temporary_password: r.temporary_password || '—', referral_code: created.referral_code || '—'};
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelectorAll('[data-copy-text]').forEach(b => b.onclick = async () => {
    const original = b.textContent;
    let ok = false;
    try { await navigator.clipboard.writeText(b.dataset.copyText); ok = true; }
    catch {
      const ta = document.createElement('textarea');
      ta.value = b.dataset.copyText; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    b.textContent = ok ? 'Copiado ✓' : 'Não copiou — toque e segure no texto';
    setTimeout(() => { b.textContent = original; }, 2600);
  });

  root.querySelector('#partner-referral-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    const payload = buildReferralPayload({
      companyId: String(f.get('company_id') || '').trim(),
      companyName: f.get('company_name'), city: f.get('city')});
    if (!payload) { alert('Escolha a empresa cadastrada ou escreva o nome da empresa indicada.'); return; }
    if (!confirm('Registrar esta indicação para este parceiro? A comissão prevista é calculada pela regra dele a partir da assinatura da empresa e libera após o primeiro pagamento dela.')) return;
    b.disabled = true;
    try {
      await registerReferral(apiWrite, form.dataset.id, form.dataset.code, payload);
      try { await apiWrite('/api/master/partners/sync', 'POST', {}); } catch { /* a fila recalcula ao abrir */ }
      await refresh();
      alert('Indicação registrada. Confira na ficha: a comissão aparece como prevista (empresa em teste/assinatura) e libera após o primeiro pagamento dela, entrando na Fila de comissões.');
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelector('#partner-edit-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), b = e.submitter;
    const email = String(f.get('email') || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { alert('Informe um e-mail de acesso válido.'); return; }
    if (!confirm(`Salvar os dados? O parceiro passa a entrar no portal com o e-mail ${email} (a senha continua a mesma).`)) return;
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/' + encodeURIComponent(form.dataset.id), 'PATCH', {
        email,
        contact_name: String(f.get('contact_name') || '').trim() || null,
        whatsapp: String(f.get('whatsapp') || '').trim() || null,
        city: String(f.get('city') || '').trim() || null,
        state: String(f.get('state') || '').trim().toUpperCase() || null
      });
      await refresh();
      alert('E-mail e dados salvos. Avise o parceiro do e-mail de acesso: ' + email);
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelectorAll('[data-contract-download]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try {
      const token = sessionStorage.getItem('certus_token') || '';
      const r = await fetch('https://certus-api.onrender.com/api/master/partners/'
        + encodeURIComponent(b.dataset.contractDownload) + '/contract.pdf',
        {headers:{Accept:'application/pdf', Authorization:'Bearer ' + token}, cache:'no-store'});
      if (!r.ok) throw Error('Contrato ainda não disponível para baixar. Gere o contrato atualizado e tente de novo.');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url; a.download = 'contrato-parceria-certus.pdf';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { alert(err.message); }
    finally { b.disabled = false; }
  });

  root.querySelectorAll('[data-contract-regenerate]').forEach(b => b.onclick = async () => {
    if (!confirm('Gerar contrato atualizado com a regra atual? A versão anterior aguardando assinatura é substituída; se já havia contrato assinado, a nova versão volta a aguardar assinatura.')) return;
    b.disabled = true;
    try {
      await apiWrite('/api/master/partners/' + encodeURIComponent(b.dataset.contractRegenerate) + '/contract/regenerate', 'POST', {});
      await refresh();
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  root.querySelector('#partner-contract-signed-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, b = e.submitter;
    const file = form.elements.signed_pdf?.files?.[0];
    if (!file) { alert('Escolha o arquivo PDF assinado.'); return; }
    if (file.size > 2000000) { alert('O PDF assinado precisa ter até 2 MB.'); return; }
    if (!confirm('Anexar este PDF como contrato assinado? O contrato fica “Assinado” e parceiro pendente de contrato passa a “Ativo”.')) return;
    b.disabled = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      await apiWrite('/api/master/partners/' + encodeURIComponent(form.dataset.id) + '/contract/signed', 'PUT',
        {signed_pdf_base64: btoa(binary)});
      await refresh();
      alert('Contrato assinado anexado.');
    } catch (err) { alert(err.message); b.disabled = false; }
  });

  document.querySelector('#partner-created')?.scrollIntoView?.({behavior:'smooth', block:'center'});
}

window.CertusMasterPartners = Object.freeze({load, bind});
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {load, bind, loadDetail, readRule, ruleSummary, money, esc, validCode, validateRuleInput, referralLink, maskPix, ruleFields, contractLabel, label, buildReferralPayload, registerReferral, STATUS, REFERRAL_STATUS, COMMISSION_STATUS, CONTRACT_STATUS, AUDIT_ACTION};
}
})();

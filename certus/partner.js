/* Portal do Parceiro Certus — shell separado, login próprio do parceiro.
   Contrato REAL da API (partner-routes.js, conferido 22/12/2026):
   login -> {token, password_change_required, partner}; valores em CENTAVOS
   (amount_cents, *_cents); parceiro usa display_name/state/referral_clicks;
   comissão predicted|released|held|paid; contrato generated|signed;
   troca de senha exige a senha atual (temporária) e nova com 14+ caracteres
   e devolve token novo. API fixa, token em sessionStorage, esc() em tudo. */
(() => {
'use strict';
const API = 'https://certus-api.onrender.com';
const TOKEN_KEY = 'certus_partner_token';
const USER_KEY = 'certus_partner_user';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)))
  ? '—' : Number(v).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const moneyCents = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)))
  ? '—' : money(Number(v) / 100);
const date = v => {
  if (!v) return '—';
  const d = new Date(String(v).length === 10 ? v + 'T12:00:00-03:00' : v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', {timeZone:'America/Sao_Paulo'});
};
const dateTime = v => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleString('pt-BR', {timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
};
/* O link que a API gera aponta para certusbyvagasio.com.br/cadastro (404 hoje).
   O portal monta o link na página publicada neste mesmo domínio, que valida
   o código na API pública e orienta a empresa indicada. */
const referralLink = code => code
  ? 'https://vagasio.com.br/certus/cadastro.html?parceiro=' + encodeURIComponent(code) : '';

const DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'file:'
  ? new URLSearchParams(location.search).get('demo') === '1' : false;

let token = sessionStorage.getItem(TOKEN_KEY) || '';
let user = null;
try { user = JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); } catch { user = null; }
let view = 'inicio';
let dash = null;
let viewRequest = 0;

const REFERRAL_STATUS = {
  awaiting_approval:'Aguardando aprovação', received:'Recebida', in_conversation:'Em conversa',
  trial:'Em teste / implantação', active_client:'Cliente ativo', not_closed:'Não fechou',
  cancelled:'Cancelou', conflict:'Conflito de indicação', expired:'Expirou'
};
const COMMISSION_STATUS = {predicted:'Prevista', forecast:'Prevista', released:'Liberada', held:'Segurada', paid:'Paga', cancelled:'Cancelada'};
const CONTRACT_STATUS = {generated:'Aguardando assinatura', pending_signature:'Aguardando assinatura',
  signed:'Assinado', superseded:'Substituído por versão nova', not_generated:'Não gerado'};
const PARTNER_STATUS = {active:'Ativo', pending_contract:'Contrato pendente de assinatura', suspended:'Parceria suspensa', ended:'Parceria encerrada'};
/* Nenhum código interno cru na tela. */
const label = (map, v, fallback = 'Situação a confirmar') => map[v] || fallback;
const ORIGIN = {link:'Link', code:'Código informado', master:'Registro pela Certus', manual:'Registro manual aprovado'};
const MOVEMENT_LABEL = {
  'partner.created':'Parceria criada', 'partner.referral.linked':'Nova empresa indicada',
  'partner.referral.first_payment':'Cliente indicado fez o primeiro pagamento',
  'partner.referral.status_changed':'Status de indicação atualizado',
  'partner.referral.conflict':'Indicação em conflito registrada',
  'partner.referral.discount_applied':'Desconto do indicado aplicado',
  'partner.commission.paid':'Comissão marcada como paga',
  'partner.commission.held':'Comissão segurada para conferência',
  'partner.commission.released':'Comissão liberada de volta',
  'partner.pix.changed':'Chave Pix atualizada',
  'partner.password.changed':'Senha alterada',
  'partner.password.reset_by_master':'Senha redefinida pela Certus',
  'partner.password.reset':'Senha redefinida por você',
  'partner.password_reset.requested':'Redefinição de senha solicitada',
  'partner.rule.changed':'Regra de comissão atualizada',
  'partner.suspended':'Parceria suspensa', 'partner.reactivated':'Parceria reativada',
  'partner.contract.signed':'Contrato assinado',
  'partner.contract.regenerated':'Contrato atualizado',
  'partner.profile.updated':'Dados da parceria atualizados'
};
const movementLabel = a => MOVEMENT_LABEL[a?.action] || 'Movimentação da parceria';

async function api(path, {method = 'GET', body} = {}) {
  if (DEMO) return demoApi(path, method, body);
  let r;
  try {
    r = await fetch(API + path, {
      method,
      headers: {Accept:'application/json', ...(body ? {'Content-Type':'application/json'} : {}),
                ...(token ? {Authorization:'Bearer ' + token} : {})},
      body: body ? JSON.stringify(body) : undefined,
      cache:'no-store', credentials:'omit', redirect:'error'
    });
  } catch { throw Error('Sem conexão com o sistema agora. Confira sua internet e tente de novo. Nenhum dado foi alterado.'); }
  let d = {};
  try { d = await r.json(); } catch { /* corpo vazio */ }
  if (!r.ok) {
    const raw = d.error || d.message || '';
    const translated = {
      'Invalid credentials or inactive account':'E-mail ou senha não conferem, ou a parceria está encerrada.',
      'Current password is incorrect':'A senha atual não confere. Confira e tente de novo.',
      'Invalid or expired session':'Sua sessão expirou. Entre novamente.'
    }[raw];
    const err = Error(translated || (/^[A-Za-z][A-Za-z ]+$/.test(raw)
      ? 'Não foi possível concluir agora. Tente novamente; se continuar, fale com a Certus.'
      : raw || 'Não foi possível concluir. Tente novamente.'));
    err.status = r.status; err.code = d.code || '';
    if (r.status === 401 && token && !path.startsWith('/api/partner/auth/')) {
      logout('Sua sessão expirou. Entre novamente com seu e-mail de parceiro.');
    }
    throw err;
  }
  return d;
}
const apiGet = path => api(path);
const apiWrite = (path, method, body) => api(path, {method, body});

function saveSession(newToken, partner) {
  token = newToken || token;
  user = partner ? {display_name: partner.display_name, contact_name: partner.contact_name,
                    email: partner.email, must_change_password: partner.must_change_password === true} : user;
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}
function logout(note = '') {
  token = ''; user = null; dash = null;
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  showLogin(note);
}

/* ---------- Login ---------- */
function showLogin(note = '') {
  viewRequest++;
  $('#app').innerHTML = `<main class="login"><form class="login-card" id="login-form" autocomplete="on" novalidate>
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    <h1>Portal do Parceiro</h1>
    <p>Acompanhe suas indicações e comissões.</p>
    <div id="login-error" class="notice" role="alert" aria-live="assertive" ${note ? '' : 'hidden'}>${esc(note)}</div>
    <label class="label">E-mail de acesso
      <input name="email" type="email" autocomplete="username" required placeholder="voce@empresa.com.br">
      <small>Use o mesmo e-mail que a Certus cadastrou para a sua parceria — não é o e-mail da empresa indicada nem o acesso de colaborador.</small></label>
    <label class="label">Senha<input name="password" type="password" autocomplete="current-password" required>
      <small>No primeiro acesso, é a senha temporária que a Certus te passou.</small></label>
    <button class="btn btn-primary" type="submit" id="login-submit">Entrar</button>
    <p class="center"><button class="link-btn" type="button" id="forgot">Esqueci minha senha</button></p>
    <div id="forgot-box" hidden>
      <label class="label">E-mail de acesso<input id="forgot-email" type="email" autocomplete="email"></label>
      <button class="btn" type="button" id="forgot-send">Enviar código para redefinir</button>
      <p class="sub" style="margin-top:10px">Se o e-mail estiver cadastrado como parceiro, você recebe um código
        (vale por 1 hora) para criar uma nova senha abaixo. Não recebeu? Peça à Certus para redefinir
        sua senha e te passar uma temporária nova.</p>
      <label class="label">Código recebido<input id="reset-token" type="text" autocomplete="one-time-code"></label>
      <label class="label">Nova senha (14 caracteres ou mais)<input id="reset-password" type="password" autocomplete="new-password" minlength="14"></label>
      <label class="label">Repita a nova senha<input id="reset-confirm" type="password" autocomplete="new-password"></label>
      <button class="btn btn-primary" type="button" id="reset-send">Salvar nova senha e entrar</button>
    </div>
  </form></main>`;
  $('#login-form').addEventListener('submit', login);
  $('#forgot').onclick = () => {
    const box = $('#forgot-box');
    box.hidden = !box.hidden;
    if (!box.hidden) $('#forgot-email').value = $('#login-form').elements.email.value || '';
  };
  const notice = $('#login-error');
  const showNotice = (msg, ok = false) => {
    notice.hidden = false; notice.className = 'notice' + (ok ? ' ok' : ''); notice.textContent = msg;
  };
  $('#forgot-send').onclick = async e => {
    const email = $('#forgot-email').value.trim().toLowerCase();
    if (!email) { showNotice('Informe seu e-mail de acesso de parceiro.'); return; }
    e.currentTarget.disabled = true;
    try {
      await apiWrite('/api/partner/auth/forgot-password', 'POST', {email});
      showNotice('Se esse e-mail estiver cadastrado como parceiro, o código foi enviado para ele. Confira também o spam.', true);
    } catch (err) { showNotice(err.message); }
    finally { e.currentTarget.disabled = false; }
  };
  $('#reset-send').onclick = async e => {
    const code = $('#reset-token').value.trim();
    const next = $('#reset-password').value;
    if (!code) { showNotice('Informe o código recebido por e-mail.'); return; }
    if (next.length < 14) { showNotice('A nova senha precisa ter pelo menos 14 caracteres.'); return; }
    if (next !== $('#reset-confirm').value) { showNotice('As senhas digitadas não coincidem.'); return; }
    e.currentTarget.disabled = true;
    try {
      const d = await apiWrite('/api/partner/auth/reset-password', 'POST', {token: code, new_password: next});
      if (!d.token) throw Error('Não foi possível redefinir. Peça um código novo.');
      saveSession(d.token, d.partner);
      await enter();
    } catch (err) { showNotice(err.message); e.currentTarget.disabled = false; }
  };
}

async function login(e) {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const b = $('#login-submit'), notice = $('#login-error');
  const email = String(f.get('email') || '').trim().toLowerCase();
  const password = String(f.get('password') || '');
  if (!email || !password) {
    notice.hidden = false; notice.textContent = 'Informe seu e-mail de acesso e sua senha.';
    return;
  }
  b.disabled = true; b.textContent = 'Validando…'; notice.hidden = true;
  try {
    const d = await apiWrite('/api/partner/auth/login', 'POST', {email, password});
    if (!d.token || !d.partner) throw Error('Não foi possível entrar. Tente novamente.');
    saveSession(d.token, d.partner);
    if (d.password_change_required || d.partner.must_change_password) { showChangePassword(true); return; }
    await enter();
  } catch (err) {
    notice.hidden = false;
    notice.textContent = err.status === 401
      ? 'E-mail ou senha não conferem. Confira se o e-mail é exatamente o cadastrado pela Certus para a sua parceria (outro e-mail não entra) e se a senha é a temporária recebida, sem espaços.'
      : err.message;
    b.disabled = false; b.textContent = 'Entrar';
  }
}

function showChangePassword(firstAccess = false) {
  $('#app').innerHTML = `<main class="login"><form class="login-card" id="pw-form" novalidate>
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    <h1>${firstAccess ? 'Crie sua senha' : 'Trocar senha'}</h1>
    <p>${firstAccess
      ? 'Primeiro acesso: confirme a senha temporária que a Certus te passou e crie uma senha só sua.'
      : 'Informe a senha atual e a nova.'}</p>
    <div id="pw-error" class="notice" role="alert" hidden></div>
    <label class="label">${firstAccess ? 'Senha temporária recebida' : 'Senha atual'}
      <input name="current_password" type="password" autocomplete="current-password" required></label>
    <label class="label">Nova senha (14 caracteres ou mais)
      <input name="new_password" type="password" autocomplete="new-password" minlength="14" required>
      <small>Dica: uma frase longa que só você sabe, ex.: três palavras juntas com um número.</small></label>
    <label class="label">Repita a nova senha<input name="confirm" type="password" autocomplete="new-password" required></label>
    <button class="btn btn-primary" type="submit" id="pw-submit">Salvar nova senha</button>
    ${firstAccess ? '' : '<p class="center"><button class="link-btn" type="button" id="pw-back">Voltar sem trocar</button></p>'}
  </form></main>`;
  const back = $('#pw-back');
  if (back) back.onclick = () => render();
  $('#pw-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), notice = $('#pw-error'), b = $('#pw-submit');
    const current = String(f.get('current_password') || '');
    const next = String(f.get('new_password') || '');
    try {
      if (!current) throw Error(firstAccess ? 'Informe a senha temporária recebida.' : 'Informe sua senha atual.');
      if (next.length < 14) throw Error('A nova senha precisa ter pelo menos 14 caracteres.');
      if (next === current) throw Error('A nova senha precisa ser diferente da atual.');
      if (next !== String(f.get('confirm') || '')) throw Error('As senhas digitadas não coincidem.');
      b.disabled = true; b.textContent = 'Salvando…';
      const d = await apiWrite('/api/partner/auth/change-password', 'POST',
        {current_password: current, new_password: next});
      saveSession(d.token, d.partner || {...user, must_change_password: false});
      await enter();
    } catch (err) {
      notice.hidden = false;
      notice.textContent = err.status === 401
        ? 'A senha atual (temporária) não confere. Confira exatamente como a Certus te passou, sem espaços.'
        : err.message;
      b.disabled = false; b.textContent = 'Salvar nova senha';
    }
  });
}

/* ---------- Shell ---------- */
const NAV = [
  ['inicio','⌂','Início'], ['indicacoes','▣','Indicações'], ['comissoes','$','Comissões'],
  ['link','⚑','Meu link'], ['contrato','§','Contrato'], ['conta','◉','Conta']
];
const partner = () => dash?.partner || {};

async function enter() {
  try {
    dash = await apiGet('/api/partner/dashboard');
  } catch (err) {
    if (err.code === 'password_change_required') { showChangePassword(true); return; }
    throw err;
  }
  if (dash.partner) saveSession(token, dash.partner);
  render();
}

function shell(content) {
  const p = partner();
  return `<div class="shell">
    <aside class="side" aria-label="Navegação do Portal do Parceiro">
      <div class="brand"><img src="./certus-logo-white.png" alt="Certus by VagasIO">
        <strong>Portal do Parceiro</strong><small>${esc(p.display_name || user?.display_name || '')}</small></div>
      <nav class="nav">${NAV.map(([id, ico, label]) =>
        `<button class="nav-item ${view === id ? 'active' : ''}" data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>
           <span class="nav-ico" aria-hidden="true">${ico}</span>${label}</button>`).join('')}
      </nav>
      <div class="side-bottom"><button class="nav-item" id="logout" type="button">⇥&nbsp; Sair</button></div>
    </aside>
    <main class="main">
      <div class="top"><div class="who"><b>${esc(p.contact_name || user?.contact_name || 'Parceiro')}</b>${esc(p.display_name || '')}</div>
      ${p.status && p.status !== 'active' ? `<span class="pill rosa">${esc(label(PARTNER_STATUS, p.status))}${p.status === 'suspended' ? ' — link pausado' : ''}</span>` : ''}</div>
      <section id="content">${content}</section>
    </main></div>`;
}

function bindShell() {
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
  const out = $('#logout');
  if (out) out.onclick = () => logout();
}

async function render() {
  const requestId = ++viewRequest;
  $('#app').innerHTML = shell('<article class="card" role="status">Carregando…</article>');
  bindShell();
  try {
    const html = view === 'inicio' ? viewInicio()
      : view === 'indicacoes' ? await viewIndicacoes()
      : view === 'comissoes' ? await viewComissoes()
      : view === 'link' ? viewLink()
      : view === 'contrato' ? await viewContrato()
      : viewConta();
    if (requestId !== viewRequest) return;
    $('#content').innerHTML = html;
    bindView();
  } catch (err) {
    if (requestId !== viewRequest || !$('#content')) return;
    if (err.code === 'password_change_required') { showChangePassword(true); return; }
    $('#content').innerHTML = `<article class="card" role="alert"><h2>Não foi possível carregar</h2>
      <p class="sub">${esc(err.message)}</p>
      <button class="btn btn-primary" type="button" id="retry">Tentar novamente</button></article>`;
    $('#retry').onclick = render;
  }
}

const heading = (title, sub) => `<h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p>`;
const stat = (label, value, note = '') =>
  `<article class="stat"><small>${esc(label)}</small><strong>${esc(value)}</strong>${note ? `<span>${esc(note)}</span>` : ''}</article>`;

function viewInicio() {
  const t = dash?.totals || {};
  const recent = dash?.movements || [];
  return heading('Início', 'Suas indicações e comissões, num olhar.')
    + `<div class="stats">
        ${stat('Empresas indicadas', t.referrals ?? 0)}
        ${stat('Clientes ativos', t.active_clients ?? 0, 'vindos das suas indicações')}
        ${stat('Comissão a receber', moneyCents(t.receivable_cents), 'prevista + liberada')}
        ${stat('Comissão já paga', moneyCents(t.paid_cents), 'total histórico')}
      </div>`
    + linkCard(true)
    + `<article class="card"><h2>Últimas movimentações</h2>
        ${recent.length ? `<div class="list">${recent.map(a =>
          `<div class="list-item"><div>${esc(movementLabel(a))}<small>${dateTime(a.created_at)}</small></div></div>`).join('')}</div>`
        : '<div class="empty"><b>Nada por aqui ainda</b>Quando uma empresa entrar pelo seu link, aparece aqui.</div>'}
      </article>`;
}

let referralFilter = {q:'', status:''};
const filterReferrals = (items, {q, status}) => items.filter(r =>
  (!status || r.status === status)
  && (!q || String(r.company_name || '').toLowerCase().includes(q.toLowerCase())));

async function viewIndicacoes() {
  const d = await apiGet('/api/partner/referrals');
  const items = filterReferrals(d.items || [], referralFilter);
  return heading('Minhas indicações', 'Cada empresa que entrou por você e em que pé está.')
    + `<form class="toolbar" id="ref-filter">
        <input type="search" name="q" placeholder="Buscar empresa…" value="${esc(referralFilter.q)}" aria-label="Buscar empresa">
        <select name="status" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          ${Object.entries(REFERRAL_STATUS).map(([v, l]) =>
            `<option value="${v}" ${referralFilter.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button class="btn" type="submit">Filtrar</button>
      </form>`
    + (items.length ? `<div class="table-wrap"><table><thead><tr>
          <th>Empresa</th><th>Indicada em</th><th>Origem</th><th>Status</th><th>Plano</th><th>Comissão</th><th></th>
        </tr></thead><tbody>${items.map(r => `<tr>
          <td class="wrap" data-label="Empresa"><b>${esc(r.company_name)}</b>${r.city ? `<br><small>${esc(r.city)}</small>` : ''}</td>
          <td data-label="Indicada em">${date(r.created_at)}</td>
          <td data-label="Origem">${esc(label(ORIGIN, r.origin, 'Registro da Certus'))}</td>
          <td data-label="Status"><span class="pill ${r.status === 'active_client' ? 'dark' : ['not_closed','cancelled','conflict','expired'].includes(r.status) ? 'gray' : ''}">${esc(label(REFERRAL_STATUS, r.status))}</span></td>
          <td data-label="Plano">${esc(r.plan_name || '—')}</td>
          <td data-label="Comissão">${r.commission_cents != null ? `<span class="amount">${moneyCents(r.commission_cents)}</span><br><small>${esc(label(COMMISSION_STATUS, r.commission_status, ''))}</small>` : '—'}</td>
          <td data-label="Detalhe"><button class="btn" type="button" data-timeline="${esc(r.id)}">Detalhe</button></td>
        </tr><tr data-timeline-row="${esc(r.id)}" hidden><td colspan="7" class="wrap">
          <div class="timeline">
            <div class="done"><span class="dot"></span><div>Indicação registrada (${esc(label(ORIGIN, r.origin, 'Registro da Certus'))})<small>${dateTime(r.created_at)}</small></div></div>
            ${r.discount_percent != null ? `<div class="done"><span class="dot"></span><div>Benefício do indicado: primeiro mês gratuito + ${esc(Number(r.discount_percent))}% de desconto</div></div>` : ''}
            ${r.first_paid_at ? `<div class="done"><span class="dot"></span><div>Primeiro pagamento do cliente — comissão liberada<small>${date(r.first_paid_at)}</small></div></div>`
              : `<div><span class="dot"></span><div>Aguardando o primeiro pagamento do cliente para liberar a comissão</div></div>`}
          </div>
        </td></tr>`).join('')}</tbody></table></div>`
      : `<article class="card"><div class="empty"><b>Nenhuma indicação ${referralFilter.q || referralFilter.status ? 'com esse filtro' : 'ainda'}</b>
          Compartilhe seu link: a empresa que entrar por ele fica registrada como sua.</div>
          <p class="center"><button class="btn btn-primary" type="button" data-goto="link">Ver meu link</button></p></article>`);
}

function ruleText(rule, summary) {
  if (summary) return summary;
  if (!rule) return '';
  if (rule.commission_model === 'none') {
    return rule.free_system
      ? 'Sua contrapartida é o sistema Certus gratuito para uso da sua operação enquanto a parceria estiver ativa.'
      : 'Sua parceria não prevê comissão em dinheiro.';
  }
  const amount = rule.commission_model === 'fixed'
    ? `comissão única de ${moneyCents(rule.commission_fixed_cents)} por empresa indicada que fechar e pagar`
    : `comissão única de ${Number(rule.commission_percent)}% sobre a primeira mensalidade paga por cada empresa indicada que fechar`
      + (rule.commission_cap_cents != null ? `, limitada a ${moneyCents(rule.commission_cap_cents)} por empresa` : '');
  return `Você recebe ${amount}. Ela é liberada após esse pagamento — que vem depois do primeiro mês gratuito do cliente — e paga em até 5 dias úteis.`
    + (rule.free_system ? ' Você também usa o sistema Certus gratuitamente na sua operação enquanto a parceria estiver ativa.' : '');
}

async function viewComissoes() {
  const d = await apiGet('/api/partner/commissions');
  const items = d.items || [];
  const t = d.totals || {};
  const p = partner();
  const block = (status, title, totalCents, note, when) => {
    const statuses = Array.isArray(status) ? status : [status];
    const rows = items.filter(c => statuses.includes(c.status));
    return `<article class="card"><h2>${title} · ${moneyCents(totalCents)}</h2><p class="sub">${note}</p>
      ${rows.length ? `<div class="list">${rows.map(c =>
        `<div class="list-item"><div><b>${esc(c.company_name)}</b><small>${when(c)}</small></div>
         <span class="amount">${moneyCents(c.amount_cents)}</span></div>`).join('')}</div>`
      : '<p class="sub">Nenhuma comissão aqui.</p>'}</article>`;
  };
  return heading('Comissões', 'Prevista, liberada e paga — separadas, sem mistura.')
    + `<article class="card rule"><h2>Sua regra</h2><p>${esc(ruleText(p.rule, d.rule_summary || p.rule_summary))}</p>
        ${p.rule?.discount_percent ? `<p class="sub" style="margin-top:10px">Quem entra por você tem ${p.rule.first_month_free ? 'o primeiro mês gratuito e ' : ''}${esc(Number(p.rule.discount_percent))}% de desconto na mensalidade enquanto durar a parceria e enquanto for seu cliente.</p>` : ''}
      </article>`
    + block(['predicted','forecast'], 'Previstas', t.predicted_cents,
        'O cliente está em teste ou aguardando o primeiro pagamento. A comissão libera após o pagamento da primeira mensalidade dele.',
        c => `Prevista desde ${date(c.predicted_at)} · paga em até 5 dias úteis após o primeiro pagamento do cliente`)
    + block('released', 'Liberadas / a receber', t.released_cents,
        'Já pode ser paga. Aguardando o pagamento da Certus por Pix.',
        c => `Liberada em ${date(c.released_at)}${c.due_date ? ' · pagar até ' + date(c.due_date) : ''}`)
    + (items.some(c => c.status === 'held')
        ? block('held', 'Seguradas para conferência',
            items.filter(c => c.status === 'held').reduce((s, c) => s + Number(c.amount_cents || 0), 0),
            'A Certus segurou temporariamente para conferir. Não é cancelamento.',
            c => `Liberada em ${date(c.released_at)} · em conferência`)
        : '')
    + block('paid', 'Pagas', t.paid_cents, 'Histórico do que já foi pago a você.',
        c => `Paga em ${date(c.paid_at)}${c.payment_reference ? ' · ' + esc(c.payment_reference) : ''}`)
    + (items.some(c => c.status === 'cancelled')
        ? block('cancelled', 'Canceladas',
            items.filter(c => c.status === 'cancelled').reduce((s, c) => s + Number(c.amount_cents || 0), 0),
            'A empresa indicada cancelou antes de pagar a primeira mensalidade, então esta comissão não é devida.',
            c => 'Cancelada — sem pagamento devido')
        : '');
}

function linkCard(compact = false) {
  const p = partner();
  const link = referralLink(p.referral_code);
  const shareText = 'Conheça a Certus, o sistema de ponto e jornada para a sua empresa. '
    + 'Entrando pelo meu link você ganha o primeiro mês gratuito e desconto na mensalidade: ' + link;
  return `<article class="card"><h2>Meu link de indicação</h2>
    <p class="sub">${p.status === 'suspended'
      ? 'Sua parceria está suspensa: o link está pausado e não gera indicação nova até a reativação.'
      : 'Envie este link para a empresa: ela confirma seu código e o benefício, e a indicação fica registrada como sua.'}</p>
    <div class="link-box">
      <input id="ref-link" readonly value="${esc(link)}" aria-label="Seu link de indicação">
      <button class="btn btn-primary" type="button" data-copy-link>Copiar link</button>
      <a class="btn" target="_blank" rel="noopener noreferrer"
         href="https://wa.me/?text=${encodeURIComponent(shareText)}">Compartilhar no WhatsApp</a>
      <button class="btn" type="button" data-share-link hidden>Compartilhar…</button>
    </div>
    ${compact ? '' : `<p class="sub" style="margin-top:16px">Seu código, para passar por telefone ou a empresa informar ao falar com a Certus:</p>
      <p class="code-big">${esc(p.referral_code || '—')}</p>
      <div class="actions"><button class="btn" type="button" data-copy-code="${esc(p.referral_code || '')}">Copiar código</button></div>
      <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        ${stat('Acessos ao link', p.referral_clicks ?? 0)}
        ${stat('Indicações registradas', dash?.totals?.referrals ?? 0)}</div>`}
  </article>`;
}
const viewLink = () => heading('Meu link e código', 'Divulgue: é assim que a indicação fica registrada como sua.') + linkCard();

async function viewContrato() {
  let c = null;
  try {
    const d = await apiGet('/api/partner/contract');
    c = d.contract || null;
  } catch (err) {
    if (err.status !== 404) throw err;
  }
  if (!c) {
    return heading('Contrato da parceria', 'Sua regra e condições, para consultar quando quiser.')
      + `<article class="card"><div class="empty"><b>Contrato ainda não gerado</b>
         Assim que a Certus gerar, ele aparece aqui para você ler e baixar.</div></article>`;
  }
  return heading('Contrato da parceria', 'Sua regra e condições, para consultar quando quiser.')
    + `<article class="card">
        <p><span class="pill ${c.status === 'signed' ? 'dark' : 'rosa'}">${esc(label(CONTRACT_STATUS, c.status, 'Situação do contrato a confirmar'))}</span></p>
        <div class="list">
          <div class="list-item"><div>Versão</div><b>${esc(c.version ?? '—')}</b></div>
          <div class="list-item"><div>Assinado em</div><b>${c.signed_at ? date(c.signed_at) : '—'}</b></div>
        </div>
        <p class="sub" style="margin-top:12px">${c.status === 'signed'
          ? 'Contrato assinado. Baixe uma cópia quando precisar.'
          : 'Leia o contrato abaixo. A assinatura é combinada com a Certus; depois de assinado, a cópia fica aqui.'}</p>
        <div class="actions">
          <button class="btn" type="button" data-contract-view>Visualizar texto</button>
          <button class="btn btn-primary" type="button" data-contract-download data-signed="${c.status === 'signed' && c.has_signed_pdf ? '1' : ''}">Baixar PDF</button>
        </div>
        <div id="contract-error" class="notice" role="alert" hidden></div>
        <pre id="contract-body" class="contract-body" hidden>${esc(c.body_text || 'Texto não disponível nesta versão. Baixe o PDF.')}</pre>
      </article>`;
}

async function downloadContract(signed) {
  const errBox = $('#contract-error');
  try {
    if (DEMO) throw Error('Demonstração local: o PDF real vem da API.');
    const r = await fetch(API + '/api/partner/contract.pdf' + (signed ? '?signed=1' : ''), {
      headers:{Accept:'application/pdf', Authorization:'Bearer ' + token},
      cache:'no-store', credentials:'omit', redirect:'error'
    });
    if (!r.ok) throw Error('Contrato ainda não disponível para baixar.');
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url; a.download = 'contrato-parceria-certus.pdf';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) { errBox.hidden = false; errBox.textContent = err.message; }
}

function viewConta() {
  const p = partner();
  return heading('Minha conta', 'Seus dados de contato e de recebimento.')
    + `<article class="card"><h2>Dados da parceria</h2><div class="list">
        <div class="list-item"><div>Parceiro</div><b>${esc(p.display_name || '—')}</b></div>
        <div class="list-item"><div>Contato</div><b>${esc(p.contact_name || '—')}</b></div>
        <div class="list-item"><div>E-mail de acesso</div><b>${esc(p.email || user?.email || '—')}</b></div>
        <div class="list-item"><div>Cidade/UF</div><b>${esc([p.city, p.state].filter(Boolean).join('/') || '—')}</b></div>
        <div class="list-item"><div>Código de indicação</div><b>${esc(p.referral_code || '—')}</b></div>
        <div class="list-item"><div>Situação da parceria</div><b>${esc(label(PARTNER_STATUS, p.status, 'Ativo'))}</b></div>
      </div>
      <p class="sub" style="margin-top:10px">Para corrigir nome, contato ou e-mail de acesso, fale com a Certus.</p></article>`
    + `<article class="card"><h2>Chave Pix para receber comissão</h2>
        <p class="sub">Confira com calma: é para esta chave que a Certus paga suas comissões.
          Para salvar, confirme com a sua senha atual. Toda troca fica registrada em auditoria.</p>
        <div id="pix-notice" class="notice" role="alert" hidden></div>
        <form id="pix-form"><div class="form-grid">
          <label class="label">Chave Pix<input name="pix_key" value="${esc(p.pix_key || '')}" maxlength="140" required></label>
          <label class="label">Nome do recebedor<input name="pix_holder_name" value="${esc(p.pix_holder_name || '')}" maxlength="160" required></label>
          <label class="label full">Sua senha atual (para confirmar a troca)<input name="current_password" type="password" autocomplete="current-password" required></label>
        </div><button class="btn btn-primary" type="submit">Salvar chave Pix</button></form></article>`
    + `<article class="card"><h2>Senha e suporte</h2>
        <div class="actions">
          <button class="btn" type="button" id="change-pw">Trocar senha</button>
          <button class="btn" type="button" id="logout-2">Sair da conta</button>
        </div>
        <p class="sub" style="margin-top:12px">Precisa falar com a Certus sobre a parceria? Use o canal de suporte combinado no seu contrato, identificando-se como parceiro.</p>
      </article>`;
}

async function copyText(text, button) {
  const original = button.textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  button.textContent = ok ? 'Copiado ✓' : 'Não copiou — toque e segure no texto';
  setTimeout(() => { button.textContent = original; }, 2600);
}

function bindView() {
  document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { view = b.dataset.goto; render(); });
  document.querySelectorAll('[data-copy-link]').forEach(b =>
    b.onclick = () => copyText(referralLink(partner().referral_code), b));
  document.querySelectorAll('[data-copy-code]').forEach(b =>
    b.onclick = () => copyText(b.dataset.copyCode || '', b));
  document.querySelectorAll('[data-share-link]').forEach(b => {
    if (!navigator.share) return;
    b.hidden = false;
    b.onclick = () => navigator.share({
      title: 'Certus by VagasIO',
      text: 'Conheça a Certus. Entrando pelo meu link você ganha o primeiro mês gratuito:',
      url: referralLink(partner().referral_code)
    }).catch(() => {});
  });
  document.querySelectorAll('[data-timeline]').forEach(b => b.onclick = () => {
    const row = document.querySelector(`[data-timeline-row="${CSS.escape(b.dataset.timeline)}"]`);
    if (row) row.hidden = !row.hidden;
  });
  const filter = $('#ref-filter');
  if (filter) filter.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(filter);
    referralFilter = {q: String(f.get('q') || '').trim(), status: String(f.get('status') || '')};
    render();
  });
  document.querySelector('[data-contract-view]')?.addEventListener('click', e => {
    const body = $('#contract-body');
    body.hidden = !body.hidden;
    e.currentTarget.textContent = body.hidden ? 'Visualizar texto' : 'Ocultar texto';
  });
  document.querySelector('[data-contract-download]')?.addEventListener('click', e =>
    downloadContract(e.currentTarget.dataset.signed === '1'));
  $('#change-pw')?.addEventListener('click', () => showChangePassword(false));
  $('#logout-2')?.addEventListener('click', () => logout());
  const pix = $('#pix-form');
  if (pix) pix.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(pix), notice = $('#pix-notice'), b = e.submitter;
    const pixKey = String(f.get('pix_key') || '').trim();
    const holder = String(f.get('pix_holder_name') || '').trim();
    if (!confirm(`Salvar a chave Pix "${pixKey}" (${holder}) para receber suas comissões?`)) return;
    b.disabled = true;
    try {
      const currentPassword = String(f.get('current_password') || '');
      if (!currentPassword) throw Error('Informe sua senha atual para confirmar a troca da chave Pix.');
      const d = await apiWrite('/api/partner/account/pix', 'PATCH',
        {pix_key: pixKey, pix_holder_name: holder, current_password: currentPassword});
      if (d.partner && dash) dash.partner = d.partner;
      notice.hidden = false; notice.className = 'notice ok';
      notice.textContent = 'Chave Pix salva e registrada.';
    } catch (err) {
      notice.hidden = false; notice.className = 'notice'; notice.textContent = err.message;
    } finally { b.disabled = false; }
  });
}

function demoApi(path, method) {
  const p = {display_name:'Consultoria Exemplo RH', contact_name:'Parceiro Exemplo',
    email:'parceiro@exemplo.com.br', city:'Cidade Exemplo', state:'SP', status:'active',
    referral_code:'CERTUS-EXEMPLO', referral_clicks:42, must_change_password:false,
    pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo',
    rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
          commission_fixed_cents:null, discount_percent:40, first_month_free:true, free_system:true},
    rule_summary:'Você recebe comissão única de 20% sobre a primeira mensalidade paga por cada empresa indicada que fechar, limitada a R$ 50,00 por empresa. Ela é liberada após esse pagamento — que vem depois do primeiro mês gratuito do cliente — e paga em até 5 dias úteis.'};
  if (path.endsWith('/auth/login')) return {token:'demo', password_change_required:false, partner:p};
  if (path === '/api/partner/dashboard') return {partner:p,
    totals:{referrals:7, active_clients:3, receivable_cents:9000, paid_cents:12000},
    movements:[{action:'partner.referral.first_payment', created_at:'2026-12-20T13:00:00-03:00'},
               {action:'partner.commission.paid', created_at:'2026-12-18T10:00:00-03:00'}]};
  if (path.startsWith('/api/partner/referrals')) return {items:[
    {id:'1', company_name:'Empresa Exemplo A', city:'Cidade Exemplo', created_at:'2026-11-02T10:00:00-03:00', origin:'link', status:'active_client', plan_name:'Premium', discount_percent:40, first_paid_at:'2026-12-10T10:00:00-03:00', commission_cents:5000, commission_status:'paid'},
    {id:'2', company_name:'Empresa Exemplo B', city:'Outra Cidade', created_at:'2026-12-01T10:00:00-03:00', origin:'code', status:'trial', plan_name:null, discount_percent:40, commission_cents:3960, commission_status:'forecast'},
    {id:'3', company_name:'Empresa Exemplo C', city:'Cidade Exemplo', created_at:'2026-12-15T10:00:00-03:00', origin:'master', status:'in_conversation', plan_name:null, discount_percent:40, commission_cents:null, commission_status:null}]};
  if (path === '/api/partner/commissions') return {
    rule_summary:p.rule_summary,
    totals:{predicted_cents:3960, released_cents:5000, paid_cents:12000},
    items:[{id:'c1', company_name:'Empresa Exemplo B', status:'forecast', amount_cents:3960, predicted_at:'2026-12-05T10:00:00-03:00'},
           {id:'c2', company_name:'Empresa Exemplo D', status:'released', amount_cents:5000, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28'},
           {id:'c3', company_name:'Empresa Exemplo A', status:'paid', amount_cents:5000, paid_at:'2026-12-15T10:00:00-03:00', payment_reference:'Pix •••1234'}]};
  if (path === '/api/partner/contract') return {contract:{status:'signed', version:1,
    signed_at:'2026-11-01T10:00:00-03:00', body_text:'CONTRATO DE PARCERIA (demonstração fictícia)'}};
  if (method !== 'GET') return {ok:true, token:'demo', partner:p};
  return {};
}

if (DEMO) {
  token = 'demo'; user = {display_name:'Parceiro Exemplo'};
  enter().catch(err => showLogin(err.message));
} else if (token) {
  enter().catch(err => { if (token) showLogin(err.message); });
} else {
  showLogin();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {ruleText, money, moneyCents, esc, referralLink, movementLabel, filterReferrals, label, CONTRACT_STATUS, COMMISSION_STATUS, REFERRAL_STATUS, PARTNER_STATUS};
}
})();

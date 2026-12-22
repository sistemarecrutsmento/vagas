/* Portal do Parceiro Certus (MVP) — shell separado, login próprio do parceiro.
   Padrões reaproveitados do Portal Master: API fixa (nunca aceita host por URL),
   token em sessionStorage, fetch com Bearer + cache no-store, esc() em tudo que
   vem da API. O parceiro só acompanha: nenhuma tela expõe dado interno do
   cliente indicado (sem CNPJ, funcionários, ponto ou financeiro do cliente).
   Contrato de API assumido: ver PORTAL-RELATORIO.md, seção "Endpoints consumidos". */
(() => {
'use strict';
const API = 'https://certus-api.onrender.com'; // origem fixa e confiável, igual ao Master
const TOKEN_KEY = 'certus_partner_token';
const USER_KEY = 'certus_partner_user';
const $ = s => document.querySelector(s);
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

/* Demonstração local (somente localhost/arquivo): dados 100% fictícios para
   conferência visual sem API. Nunca ativa em produção. */
const DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'file:'
  ? new URLSearchParams(location.search).get('demo') === '1' : false;

let token = sessionStorage.getItem(TOKEN_KEY) || '';
let user = null;
try { user = JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); } catch { user = null; }
let view = 'inicio';
let me = null;          // GET /api/partner/me
let viewRequest = 0;

const REFERRAL_STATUS = {
  received:'Recebida', in_conversation:'Em conversa', trial:'Em teste / implantação',
  active_client:'Cliente ativo', not_closed:'Não fechou', cancelled:'Cancelou',
  pending_confirmation:'Aguardando confirmação'
};
const COMMISSION_STATUS = {forecast:'Prevista', released:'Liberada', paid:'Paga', cancelled:'Cancelada'};
const CONTRACT_STATUS = {pending_signature:'Aguardando assinatura', signed:'Assinado', not_generated:'Em preparação'};
const ORIGIN = {link:'Link', code:'Código informado', manual:'Registro manual aprovado'};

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
  } catch { throw Error('API indisponível ou conexão bloqueada. Nenhum dado foi alterado.'); }
  let d = {};
  try { d = await r.json(); } catch { /* corpo vazio */ }
  if (r.status === 401 && token) { logout('Sua sessão expirou. Entre novamente.'); throw Error('Sessão expirada.'); }
  if (!r.ok) throw Error(d.error || d.message || 'Não foi possível concluir. Tente novamente.');
  return d;
}
const apiGet = path => api(path);
const apiWrite = (path, method, body) => api(path, {method, body});

function logout(note = '') {
  token = ''; user = null; me = null;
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
    <label class="label">E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label class="label">Senha<input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn btn-primary" type="submit" id="login-submit">Entrar</button>
    <p class="center"><button class="link-btn" type="button" id="forgot">Esqueci minha senha</button></p>
    <div id="forgot-box" hidden>
      <label class="label">E-mail de acesso<input id="forgot-email" type="email" autocomplete="email"></label>
      <button class="btn" type="button" id="forgot-send">Enviar link para redefinir</button>
      <p class="sub" style="margin-top:10px">Se o e-mail estiver cadastrado como parceiro, você recebe o link para criar uma nova senha.</p>
    </div>
  </form></main>`;
  $('#login-form').addEventListener('submit', login);
  $('#forgot').onclick = () => {
    const box = $('#forgot-box');
    box.hidden = !box.hidden;
    if (!box.hidden) $('#forgot-email').value = $('#login-form').elements.email.value || '';
  };
  $('#forgot-send').onclick = async e => {
    const email = $('#forgot-email').value.trim();
    const notice = $('#login-error');
    if (!email) { notice.hidden = false; notice.textContent = 'Informe seu e-mail de acesso.'; return; }
    e.currentTarget.disabled = true;
    try {
      await apiWrite('/api/partner/auth/forgot-password', 'POST', {email});
      notice.hidden = false; notice.className = 'notice ok';
      notice.textContent = 'Se o e-mail estiver cadastrado, o link de redefinição foi enviado.';
    } catch (err) {
      notice.hidden = false; notice.className = 'notice'; notice.textContent = err.message;
    } finally { e.currentTarget.disabled = false; }
  };
}

async function login(e) {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const b = $('#login-submit'), notice = $('#login-error');
  b.disabled = true; b.textContent = 'Validando…'; notice.hidden = true;
  try {
    const d = await apiWrite('/api/partner/auth/login', 'POST',
      {email: String(f.get('email') || '').trim(), password: String(f.get('password') || '')});
    if (!d.access_token || d.user?.role !== 'partner') throw Error('Este acesso não é de parceiro.');
    token = d.access_token; user = d.user;
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    if (d.user.must_change_password) { showChangePassword(true); return; }
    await enter();
  } catch (err) {
    notice.hidden = false; notice.textContent = err.message;
    b.disabled = false; b.textContent = 'Entrar';
  }
}

function showChangePassword(firstAccess = false) {
  $('#app').innerHTML = `<main class="login"><form class="login-card" id="pw-form" novalidate>
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    <h1>${firstAccess ? 'Crie sua senha' : 'Trocar senha'}</h1>
    <p>${firstAccess ? 'Primeiro acesso: troque a senha temporária por uma só sua.' : 'Informe a senha atual e a nova.'}</p>
    <div id="pw-error" class="notice" role="alert" hidden></div>
    ${firstAccess ? '' : '<label class="label">Senha atual<input name="current_password" type="password" autocomplete="current-password" required></label>'}
    <label class="label">Nova senha<input name="new_password" type="password" autocomplete="new-password" minlength="10" required></label>
    <label class="label">Repita a nova senha<input name="confirm" type="password" autocomplete="new-password" required></label>
    <button class="btn btn-primary" type="submit">Salvar nova senha</button>
  </form></main>`;
  $('#pw-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), notice = $('#pw-error');
    const next = String(f.get('new_password') || '');
    try {
      if (next.length < 10) throw Error('A nova senha precisa ter pelo menos 10 caracteres.');
      if (next !== String(f.get('confirm') || '')) throw Error('As senhas digitadas não coincidem.');
      await apiWrite('/api/partner/auth/change-password', 'POST',
        {current_password: String(f.get('current_password') || ''), new_password: next});
      if (user) { user.must_change_password = false; sessionStorage.setItem(USER_KEY, JSON.stringify(user)); }
      await enter();
    } catch (err) { notice.hidden = false; notice.textContent = err.message; }
  });
}

/* ---------- Shell ---------- */
const NAV = [
  ['inicio','⌂','Início'], ['indicacoes','▣','Indicações'], ['comissoes','$','Comissões'],
  ['link','⚑','Meu link'], ['contrato','§','Contrato'], ['conta','◉','Conta']
];

async function enter() {
  me = await apiGet('/api/partner/me');
  render();
}

function shell(content) {
  const p = me?.partner || {};
  return `<div class="shell">
    <aside class="side" aria-label="Navegação do Portal do Parceiro">
      <div class="brand"><img src="./certus-logo-white.png" alt="Certus by VagasIO">
        <strong>Portal do Parceiro</strong><small>${esc(p.name || user?.name || '')}</small></div>
      <nav class="nav">${NAV.map(([id, ico, label]) =>
        `<button class="nav-item ${view === id ? 'active' : ''}" data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>
           <span class="nav-ico" aria-hidden="true">${ico}</span>${label}</button>`).join('')}
      </nav>
      <div class="side-bottom"><button class="nav-item" id="logout" type="button">⇥&nbsp; Sair</button></div>
    </aside>
    <main class="main">
      <div class="top"><div class="who"><b>${esc(p.contact_name || user?.name || 'Parceiro')}</b>${esc(p.name || '')}</div>
      ${p.status === 'suspended' ? '<span class="pill rosa">Parceria suspensa</span>' : ''}</div>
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
    if (requestId !== viewRequest) return;
    $('#content').innerHTML = `<article class="card" role="alert"><h2>Não foi possível carregar</h2>
      <p class="sub">${esc(err.message)}</p>
      <button class="btn btn-primary" type="button" id="retry">Tentar novamente</button></article>`;
    $('#retry').onclick = render;
  }
}

const heading = (title, sub) => `<h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p>`;
const stat = (label, value, note = '') =>
  `<article class="stat"><small>${esc(label)}</small><strong>${esc(value)}</strong>${note ? `<span>${esc(note)}</span>` : ''}</article>`;

/* ---------- Início ---------- */
function viewInicio() {
  const s = me?.summary || {};
  const recent = me?.recent_activity || [];
  return heading('Início', 'Suas indicações e comissões, num olhar.')
    + `<div class="stats">
        ${stat('Empresas indicadas', s.referrals_total ?? 0)}
        ${stat('Clientes ativos', s.active_clients ?? 0, 'vindos das suas indicações')}
        ${stat('Comissão a receber', money(s.commission_receivable), 'prevista + liberada')}
        ${stat('Comissão já paga', money(s.commission_paid), 'total histórico')}
      </div>`
    + linkCard(true)
    + `<article class="card"><h2>Últimas movimentações</h2>
        ${recent.length ? `<div class="list">${recent.map(a =>
          `<div class="list-item"><div>${esc(a.label)}<small>${dateTime(a.created_at)}</small></div></div>`).join('')}</div>`
        : '<div class="empty"><b>Nada por aqui ainda</b>Quando uma empresa entrar pelo seu link, aparece aqui.</div>'}
      </article>`;
}

/* ---------- Indicações ---------- */
let referralFilter = {q:'', status:''};
async function viewIndicacoes() {
  const qs = new URLSearchParams();
  if (referralFilter.q) qs.set('q', referralFilter.q);
  if (referralFilter.status) qs.set('status', referralFilter.status);
  const d = await apiGet('/api/partner/referrals' + (qs.toString() ? '?' + qs : ''));
  const items = d.items || [];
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
          <td class="wrap"><b>${esc(r.company_name)}</b>${r.city ? `<br><small>${esc(r.city)}</small>` : ''}</td>
          <td>${date(r.created_at)}</td>
          <td>${esc(ORIGIN[r.origin] || r.origin || '—')}</td>
          <td><span class="pill ${r.status === 'active_client' ? 'dark' : r.status === 'not_closed' || r.status === 'cancelled' ? 'gray' : ''}">${esc(REFERRAL_STATUS[r.status] || r.status)}</span></td>
          <td>${esc(r.plan_name || '—')}</td>
          <td>${r.commission_amount != null ? `<span class="amount">${money(r.commission_amount)}</span><br><small>${esc(COMMISSION_STATUS[r.commission_status] || '')}</small>` : '—'}</td>
          <td>${(r.timeline || []).length ? `<button class="btn" type="button" data-timeline="${esc(r.id)}">Detalhe</button>` : ''}</td>
        </tr><tr data-timeline-row="${esc(r.id)}" hidden><td colspan="7" class="wrap">
          <div class="timeline">${(r.timeline || []).map(t =>
            `<div class="done"><span class="dot"></span><div>${esc(t.label)}<small>${dateTime(t.at)}</small></div></div>`).join('')}</div>
        </td></tr>`).join('')}</tbody></table></div>`
      : `<article class="card"><div class="empty"><b>Nenhuma indicação ${referralFilter.q || referralFilter.status ? 'com esse filtro' : 'ainda'}</b>
          Compartilhe seu link: a empresa que se cadastrar por ele entra amarrada a você.</div>
          <p class="center"><button class="btn btn-primary" type="button" data-goto="link">Ver meu link</button></p></article>`);
}

/* ---------- Comissões ---------- */
function ruleText(rule) {
  if (!rule) return '';
  if (rule.rule_text) return rule.rule_text; // texto gerado pelo servidor a partir da regra configurada
  if (rule.model === 'free_system_only' || !rule.percent) {
    return 'Sua contrapartida é o sistema Certus gratuito para uso da sua operação enquanto a parceria estiver ativa.';
  }
  const pct = Number(rule.percent).toLocaleString('pt-BR');
  const cap = rule.cap_amount ? `, limitada a ${money(rule.cap_amount)} por empresa` : '';
  const days = rule.payout_business_days ?? 5;
  return `Você recebe comissão única de ${pct}% sobre a primeira mensalidade paga por cada empresa indicada que fechar${cap}. `
    + `Ela é liberada após esse pagamento — que vem depois do primeiro mês gratuito do cliente — e paga em até ${days} dias úteis.`;
}

async function viewComissoes() {
  const d = await apiGet('/api/partner/commissions');
  const items = d.items || [];
  const s = d.summary || {};
  const block = (status, title, note, when) => {
    const rows = items.filter(c => c.status === status);
    return `<article class="card"><h2>${title} · ${money(s[status])}</h2><p class="sub">${note}</p>
      ${rows.length ? `<div class="list">${rows.map(c =>
        `<div class="list-item"><div><b>${esc(c.company_name)}</b><small>${when(c)}</small></div>
         <span class="amount">${money(c.amount)}</span></div>`).join('')}</div>`
      : '<p class="sub">Nenhuma comissão aqui.</p>'}</article>`;
  };
  return heading('Comissões', 'Prevista, liberada e paga — separadas, sem mistura.')
    + `<article class="card rule"><h2>Sua regra</h2><p>${esc(ruleText(d.rule))}</p>
        ${d.rule?.referral_discount_percent ? `<p class="sub" style="margin-top:10px">Quem entra por você tem o primeiro mês gratuito e ${esc(d.rule.referral_discount_percent)}% de desconto na mensalidade enquanto durar a parceria e enquanto for seu cliente.</p>` : ''}
        ${d.rule?.free_system ? '<p class="sub">Você também usa o sistema Certus gratuito na sua operação enquanto a parceria estiver ativa.</p>' : ''}
      </article>`
    + block('forecast', 'Previstas', 'O cliente fechou; a comissão libera após o pagamento da primeira mensalidade dele.',
        c => `Previsão de liberação: ${date(c.forecast_release_at)} · pagamento em até ${d.rule?.payout_business_days ?? 5} dias úteis após esse pagamento`)
    + block('released', 'Liberadas / a receber', 'Já pode ser paga. Aguardando o pagamento da Certus.',
        c => `Liberada em ${date(c.released_at)}`)
    + block('paid', 'Pagas', 'Histórico do que já foi pago a você.',
        c => `Paga em ${date(c.paid_at)}${c.payment_reference ? ' · ' + esc(c.payment_reference) : ''}`);
}

/* ---------- Meu link ---------- */
function linkCard(compact = false) {
  const p = me?.partner || {};
  const link = p.referral_link || '';
  return `<article class="card"><h2>Meu link de indicação</h2>
    <p class="sub">A empresa que se cadastrar por este link já entra amarrada a você.</p>
    <div class="link-box">
      <input id="ref-link" readonly value="${esc(link)}" aria-label="Seu link de indicação">
      <button class="btn btn-primary" type="button" data-copy-link>Copiar link</button>
      <a class="btn" target="_blank" rel="noopener noreferrer"
         href="https://wa.me/?text=${encodeURIComponent('Conheça a Certus, o sistema de ponto e jornada para a sua empresa. Cadastre-se pelo meu link e ganhe o primeiro mês gratuito: ' + link)}">Compartilhar no WhatsApp</a>
    </div>
    ${compact ? '' : `<p class="sub" style="margin-top:16px">Seu código, para passar por telefone ou a empresa informar no cadastro:</p>
      <p class="code-big">${esc(p.referral_code || '—')}</p>
      <div class="actions"><button class="btn" type="button" data-copy-code="${esc(p.referral_code || '')}">Copiar código</button></div>
      ${p.link_clicks != null || p.link_signups != null
        ? `<div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
             ${stat('Acessos ao link', p.link_clicks ?? 0)}${stat('Cadastros pelo link', p.link_signups ?? 0)}</div>` : ''}`}
  </article>`;
}
const viewLink = () => heading('Meu link e código', 'Divulgue: é assim que a indicação fica registrada como sua.') + linkCard();

/* ---------- Contrato ---------- */
async function viewContrato() {
  const d = await apiGet('/api/partner/contract');
  const c = d.contract || d;
  return heading('Contrato da parceria', 'Sua regra e condições, para consultar quando quiser.')
    + `<article class="card">
        <p><span class="pill ${c.status === 'signed' ? 'dark' : 'rosa'}">${esc(CONTRACT_STATUS[c.status] || c.status || '—')}</span></p>
        <div class="list">
          <div class="list-item"><div>Versão</div><b>${esc(c.version || '—')}</b></div>
          <div class="list-item"><div>Assinado em</div><b>${c.signed_at ? date(c.signed_at) : '—'}</b></div>
        </div>
        <p class="sub" style="margin-top:12px">${c.status === 'signed'
          ? 'Contrato assinado. Baixe uma cópia quando precisar.'
          : 'Assim que o contrato estiver assinado, a cópia fica disponível aqui para baixar.'}</p>
        <div class="actions">
          <button class="btn" type="button" data-contract-view ${c.status === 'not_generated' ? 'disabled' : ''}>Visualizar</button>
          <button class="btn btn-primary" type="button" data-contract-download ${c.status === 'not_generated' ? 'disabled' : ''}>Baixar PDF</button>
        </div>
        <div id="contract-error" class="notice" role="alert" hidden></div>
      </article>`;
}

async function openContract(download) {
  const errBox = $('#contract-error');
  try {
    if (DEMO) throw Error('Demonstração local: o PDF real vem da API.');
    const r = await fetch(API + '/api/partner/contract.pdf', {
      headers:{Accept:'application/pdf', Authorization:'Bearer ' + token},
      cache:'no-store', credentials:'omit', redirect:'error'
    });
    if (!r.ok) throw Error('Contrato ainda não disponível para baixar.');
    const url = URL.createObjectURL(await r.blob());
    if (download) {
      const a = document.createElement('a');
      a.href = url; a.download = 'contrato-parceria-certus.pdf'; a.click();
    } else window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) { errBox.hidden = false; errBox.textContent = err.message; }
}

/* ---------- Conta ---------- */
function viewConta() {
  const p = me?.partner || {};
  return heading('Minha conta', 'Seus dados de contato e de recebimento.')
    + `<article class="card"><h2>Dados da parceria</h2><div class="list">
        <div class="list-item"><div>Parceiro</div><b>${esc(p.name || '—')}</b></div>
        <div class="list-item"><div>Contato</div><b>${esc(p.contact_name || '—')}</b></div>
        <div class="list-item"><div>E-mail de acesso</div><b>${esc(p.email || user?.email || '—')}</b></div>
        <div class="list-item"><div>Cidade/UF</div><b>${esc([p.city, p.uf].filter(Boolean).join('/') || '—')}</b></div>
      </div></article>`
    + `<article class="card"><h2>Chave Pix para receber comissão</h2>
        <p class="sub">Toda troca fica registrada e a Certus é avisada, por segurança.</p>
        <div id="pix-notice" class="notice" role="alert" hidden></div>
        <form id="pix-form"><div class="form-grid">
          <label class="label">Chave Pix<input name="pix_key" value="${esc(p.pix_key || '')}" required></label>
          <label class="label">Nome do recebedor<input name="pix_holder_name" value="${esc(p.pix_holder_name || '')}" required></label>
          <label class="label full">Confirme com sua senha<input name="current_password" type="password" autocomplete="current-password" required></label>
        </div><button class="btn btn-primary" type="submit">Salvar chave Pix</button></form></article>`
    + `<article class="card"><h2>Senha e suporte</h2>
        <div class="actions">
          <button class="btn" type="button" id="change-pw">Trocar senha</button>
          <button class="btn" type="button" id="logout-2">Sair da conta</button>
        </div>
        <p class="sub" style="margin-top:12px">Precisa falar com a Certus sobre a parceria? Use o canal de suporte combinado no seu contrato, identificando-se como parceiro.</p>
      </article>`;
}

/* ---------- Ligações por tela ---------- */
async function copyText(text, button) {
  const original = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copiado ✓'; }
  catch {
    const input = $('#ref-link');
    if (input) { input.select(); document.execCommand?.('copy'); button.textContent = 'Copiado ✓'; }
  }
  setTimeout(() => { button.textContent = original; }, 2200);
}

function bindView() {
  document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { view = b.dataset.goto; render(); });
  document.querySelectorAll('[data-copy-link]').forEach(b =>
    b.onclick = () => copyText(me?.partner?.referral_link || '', b));
  document.querySelectorAll('[data-copy-code]').forEach(b =>
    b.onclick = () => copyText(b.dataset.copyCode || '', b));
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
  document.querySelector('[data-contract-view]')?.addEventListener('click', () => openContract(false));
  document.querySelector('[data-contract-download]')?.addEventListener('click', () => openContract(true));
  $('#change-pw')?.addEventListener('click', () => showChangePassword(false));
  $('#logout-2')?.addEventListener('click', () => logout());
  const pix = $('#pix-form');
  if (pix) pix.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(pix), notice = $('#pix-notice'), b = e.submitter;
    b.disabled = true;
    try {
      await apiWrite('/api/partner/account/pix', 'PATCH', {
        pix_key: String(f.get('pix_key') || '').trim(),
        pix_holder_name: String(f.get('pix_holder_name') || '').trim(),
        current_password: String(f.get('current_password') || '')
      });
      notice.hidden = false; notice.className = 'notice ok';
      notice.textContent = 'Chave Pix salva. A Certus foi avisada da troca.';
      me = await apiGet('/api/partner/me');
    } catch (err) {
      notice.hidden = false; notice.className = 'notice'; notice.textContent = err.message;
    } finally { b.disabled = false; }
  });
}

/* ---------- Demonstração local (fictício) ---------- */
function demoApi(path, method) {
  const partner = {name:'Consultoria Exemplo RH', contact_name:'Parceiro Exemplo', email:'parceiro@exemplo.com.br',
    city:'Cidade Exemplo', uf:'SP', status:'active', referral_code:'CERTUS-EXEMPLO',
    referral_link:'https://vagasio.com.br/certus/?parceiro=CERTUS-EXEMPLO', link_clicks:42, link_signups:7,
    pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo'};
  if (path.endsWith('/auth/login')) return {access_token:'demo', user:{name:'Parceiro Exemplo', email:partner.email, role:'partner'}};
  if (path === '/api/partner/me') return {partner,
    summary:{referrals_total:7, active_clients:3, commission_receivable:90, commission_paid:120},
    recent_activity:[{label:'Empresa Exemplo A virou cliente ativo', created_at:'2026-12-20T13:00:00-03:00'},
                     {label:'Comissão de R$ 50,00 liberada', created_at:'2026-12-18T10:00:00-03:00'}]};
  if (path.startsWith('/api/partner/referrals')) return {items:[
    {id:'1', company_name:'Empresa Exemplo A', city:'Cidade Exemplo/SP', created_at:'2026-11-02T10:00:00-03:00', origin:'link', status:'active_client', plan_name:'Premium', commission_amount:50, commission_status:'paid',
     timeline:[{label:'Indicada', at:'2026-11-02T10:00:00-03:00'},{label:'Fechou', at:'2026-11-10T10:00:00-03:00'},{label:'Primeiro pagamento', at:'2026-12-10T10:00:00-03:00'},{label:'Comissão paga', at:'2026-12-15T10:00:00-03:00'}]},
    {id:'2', company_name:'Empresa Exemplo B', city:'Outra Cidade/SP', created_at:'2026-12-01T10:00:00-03:00', origin:'code', status:'trial', plan_name:null, commission_amount:39.6, commission_status:'forecast', timeline:[{label:'Indicada', at:'2026-12-01T10:00:00-03:00'}]},
    {id:'3', company_name:'Empresa Exemplo C', city:'Cidade Exemplo/SP', created_at:'2026-12-15T10:00:00-03:00', origin:'link', status:'in_conversation', plan_name:null, commission_amount:null, commission_status:null, timeline:[]}]};
  if (path === '/api/partner/commissions') return {
    rule:{model:'percent_with_cap', percent:20, cap_amount:50, payout_business_days:5, free_system:true, referral_discount_percent:40},
    summary:{forecast:39.6, released:50, paid:120},
    items:[{id:'c1', company_name:'Empresa Exemplo B', status:'forecast', amount:39.6, forecast_release_at:'2027-01-10T10:00:00-03:00'},
           {id:'c2', company_name:'Empresa Exemplo D', status:'released', amount:50, released_at:'2026-12-18T10:00:00-03:00'},
           {id:'c3', company_name:'Empresa Exemplo A', status:'paid', amount:50, paid_at:'2026-12-15T10:00:00-03:00', payment_reference:'Pix •••1234'}]};
  if (path === '/api/partner/contract') return {contract:{status:'signed', version:'v1', signed_at:'2026-11-01T10:00:00-03:00'}};
  if (method !== 'GET') return {ok:true};
  return {};
}

/* ---------- Início ---------- */
if (DEMO) {
  token = 'demo'; user = {name:'Parceiro Exemplo', role:'partner'};
  enter().catch(err => showLogin(err.message));
} else if (token && user?.role === 'partner') {
  enter().catch(() => showLogin('Sua sessão expirou. Entre novamente.'));
} else {
  showLogin();
}

/* Exportado só para teste local (Node), sem efeito no navegador. */
if (typeof module !== 'undefined' && module.exports) module.exports = {ruleText, money, esc};
})();

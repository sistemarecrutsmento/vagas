/* Agenda do Portal Master — módulo separado, mesmo padrão de
   master-partners.js: expõe window.CertusMasterAgenda e recebe
   apiGet/apiWrite do master-runtime.js (API fixa, sessão Master).
   Nenhum dado fica em localStorage/sessionStorage: a fonte é só a API.
   Se a API falhar, a tela mostra o erro de forma clara e oferece
   tentar de novo — sem dados fictícios.
   Sem alert/confirm/prompt do navegador: formulário e confirmação de
   exclusão usam o modal próprio Certus (logo oficial em pílula clara
   sobre fundo escuro, somente as 6 cores oficiais no CSS).
   Arquivo público: nenhum dado real, segredo ou nome de cliente aqui.

   Contrato real do backend (PR API #300, certus-api):
     GET    /api/master/agenda/events?from=&to=&q=&type=&status=&limit=&offset=
            -> { items, total, limit, offset }
     POST   /api/master/agenda/events          -> 201 { item }
     PATCH  /api/master/agenda/events/:id      -> { item } (parcial;
            concluir é PATCH { status: 'concluido' }, reabrir é
            { status: 'pendente' })
     DELETE /api/master/agenda/events/:id      -> { ok: true, id }
   item: { id, title, starts_at, ends_at, type, contact, notes, status }
   type:   comercial | cliente | prospeccao | marketing | sistema | pessoal
   status: pendente | concluido | cancelado
   ends_at/contact/notes podem ser null; ends_at, quando existe, é
   depois de starts_at. Horário enviado sem fuso ('2026-12-23T08:00')
   é lido pelo backend como America/Sao_Paulo; a tela exibe e agrupa
   os dias nesse fuso, qualquer que seja o fuso do aparelho. */
(() => {
'use strict';

const TYPES = [
  ['comercial', 'Comercial'],
  ['cliente', 'Cliente'],
  ['prospeccao', 'Prospecção'],
  ['marketing', 'Marketing'],
  ['sistema', 'Sistema'],
  ['pessoal', 'Pessoal'],
];
const STATUSES = [
  ['pendente', 'Pendente'],
  ['concluido', 'Concluído'],
  ['cancelado', 'Cancelado'],
];
const typeLabel = (t) => (TYPES.find(([v]) => v === t) || [null, t || 'Comercial'])[1];
const statusLabel = (s) => (STATUSES.find(([v]) => v === s) || [null, s || 'Pendente'])[1];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- datas (tudo em horário local do navegador do Master) ---------- */
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const startOfWeek = (d) => addDays(d, -startOfDay(d).getDay()); // domingo
const sameDay = (a, b) => dayKey(a) === dayKey(b);
/* Dia/hora de um instante no fuso da agenda (America/Sao_Paulo). */
const spParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function spDayKey(d) {
  const parts = Object.fromEntries(spParts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/* Grade do mês: 6 semanas x 7 dias, começando no domingo anterior ao dia 1. */
function monthGrid(cursor) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
function weekDays(cursor) {
  const start = startOfWeek(cursor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
/* Intervalo [from, to) buscado na API para cada visão. */
function rangeForView(view, cursor) {
  if (view === 'month') { const g = monthGrid(cursor); return [g[0], addDays(g[41], 1)]; }
  if (view === 'week') { const s = startOfWeek(cursor); return [s, addDays(s, 7)]; }
  if (view === 'day') { const s = startOfDay(cursor); return [s, addDays(s, 1)]; }
  const s = startOfDay(cursor); return [s, addDays(s, 31)]; // lista: próximos 31 dias
}
function parseWhen(value) {
  if (!value) return null;
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
function normalizeItem(raw) {
  if (!raw || raw.id == null) return null;
  const start = parseWhen(raw.starts_at);
  if (!start) return null;
  const end = parseWhen(raw.ends_at);
  return {
    id: String(raw.id),
    title: String(raw.title || '(sem título)'),
    contact: String(raw.contact || ''),
    notes: String(raw.notes || ''),
    type: TYPES.some(([v]) => v === raw.type) ? raw.type : 'comercial',
    status: STATUSES.some(([v]) => v === raw.status) ? raw.status : 'pendente',
    start, end: end && end > start ? end : null,
  };
}
function filterItems(items, { q = '', type = 'all', status = 'all' } = {}) {
  const needle = q.trim().toLowerCase();
  return items.filter((it) =>
    (type === 'all' || it.type === type) &&
    (status === 'all' || it.status === status) &&
    (!needle || `${it.title} ${it.contact} ${it.notes}`.toLowerCase().includes(needle)));
}
const itemsOnDay = (items, day) => items
  .filter((it) => spDayKey(it.start) <= dayKey(day) && spDayKey(it.end || it.start) >= dayKey(day))
  .sort((a, b) => a.start - b.start);

const fmtDay = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
const fmtMonth = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const timeLabel = (it) => fmtTime.format(it.start);

function validateForm(f) {
  if (!f.title.trim()) return 'Informe o título do compromisso.';
  if (!f.starts_at) return 'Informe o início.';
  if (f.ends_at && !(new Date(f.ends_at) > new Date(f.starts_at))) return 'O fim deve ser depois do início.';
  return '';
}
/* Corpo enviado à API a partir dos campos do formulário. */
function toPayload(f) {
  // Sem fuso de propósito: o backend lê 'AAAA-MM-DDTHH:MM' como
  // America/Sao_Paulo, o mesmo fuso exibido na tela.
  const conv = (v) => (v ? String(v).slice(0, 16) : null);
  return {
    title: f.title.trim(),
    type: f.type,
    status: f.status,
    contact: (f.contact || '').trim() || null,
    notes: (f.notes || '').trim() || null,
    starts_at: conv(f.starts_at),
    ends_at: conv(f.ends_at),
  };
}
function inputValue(d) {
  const parts = Object.fromEntries(spParts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/* ---------- estado da tela (só em memória) ---------- */
const state = {
  view: 'month', cursor: startOfDay(new Date()), selected: startOfDay(new Date()),
  q: '', type: 'all', status: 'all', items: [], error: '', loading: false,
};
let deps = null; // { apiGet, apiWrite, refresh }
let rootEl = null;

function agendaPath(offset = 0) {
  const [from, to] = rangeForView(state.view, state.cursor);
  // Fronteiras sem fuso: o backend as lê em America/Sao_Paulo.
  const p = new URLSearchParams({
    from: `${dayKey(from)}T00:00:00`, to: `${dayKey(to)}T00:00:00`,
    limit: '500', offset: String(offset),
  });
  if (state.q.trim()) p.set('q', state.q.trim().slice(0, 100));
  if (state.type !== 'all') p.set('type', state.type);
  if (state.status !== 'all') p.set('status', state.status);
  return `/api/master/agenda/events?${p.toString()}`;
}

async function fetchItems() {
  state.loading = true; state.error = '';
  try {
    const list = [];
    let total = Infinity;
    while (list.length < total) {
      const data = await deps.apiGet(agendaPath(list.length));
      const page = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : null;
      if (!page) throw new Error('A API da agenda respondeu em formato inesperado.');
      list.push(...page);
      total = Number.isFinite(Number(data?.total)) ? Number(data.total) : list.length;
      if (!page.length) break;
    }
    state.items = list.map(normalizeItem).filter(Boolean);
  } catch (err) {
    state.items = [];
    state.error = err?.message || 'Não foi possível carregar a agenda.';
  } finally {
    state.loading = false;
  }
}

/* ---------- render ---------- */
function eventChip(it) {
  return `<button type="button" class="ag-chip ag-type-${esc(it.type)}${it.status === 'concluido' ? ' is-concluido' : ''}${it.status === 'cancelado' ? ' is-cancelado' : ''}" data-ag-open="${esc(it.id)}" title="${esc(it.title)}"><span class="ag-chip-time">${esc(timeLabel(it))}</span><span class="ag-chip-title">${esc(it.title)}</span></button>`;
}
function eventRow(it) {
  const done = it.status === 'concluido';
  return `<article class="ag-row${done ? ' is-concluido' : ''}${it.status === 'cancelado' ? ' is-cancelado' : ''}">
    <button type="button" class="ag-check" data-ag-toggle="${esc(it.id)}" aria-pressed="${done}" aria-label="${done || it.status === 'cancelado' ? 'Reabrir' : 'Concluir'}: ${esc(it.title)}" title="${done || it.status === 'cancelado' ? 'Reabrir' : 'Concluir'}">${done ? '✓' : ''}</button>
    <div class="ag-row-main">
      <b>${esc(it.title)}</b>
      <small>${esc(fmtShort.format(it.start))} · ${esc(timeLabel(it))}${it.end && spDayKey(it.start) === spDayKey(it.end) ? ` – ${esc(fmtTime.format(it.end))}` : ''}${it.contact ? ` · ${esc(it.contact)}` : ''}</small>
      ${it.notes ? `<p>${esc(it.notes)}</p>` : ''}
    </div>
    <span class="ag-badge ag-type-${esc(it.type)}">${esc(typeLabel(it.type))}</span>
    <span class="ag-badge ag-status-${esc(it.status)}">${esc(statusLabel(it.status))}</span>
    <div class="ag-row-actions">
      <button type="button" class="ag-btn ag-btn-small" data-ag-open="${esc(it.id)}">Editar</button>
      <button type="button" class="ag-btn ag-btn-small ag-btn-danger" data-ag-delete="${esc(it.id)}">Excluir</button>
    </div>
  </article>`;
}
const emptyMsg = (text) => `<p class="ag-empty">${esc(text)}</p>`;

function monthHtml(items) {
  const today = startOfDay(new Date());
  const head = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
    .map((d) => `<div class="ag-dow" aria-hidden="true">${d}</div>`).join('');
  const cells = monthGrid(state.cursor).map((day) => {
    const dayItems = itemsOnDay(items, day);
    const outside = day.getMonth() !== state.cursor.getMonth();
    return `<div class="ag-cell${outside ? ' is-outside' : ''}${sameDay(day, today) ? ' is-today' : ''}${sameDay(day, state.selected) ? ' is-selected' : ''}">
      <button type="button" class="ag-daynum" data-ag-day="${dayKey(day)}" aria-label="${esc(fmtDay.format(day))}">${day.getDate()}</button>
      <div class="ag-cell-events">${dayItems.slice(0, 3).map(eventChip).join('')}${dayItems.length > 3 ? `<button type="button" class="ag-more" data-ag-day="${dayKey(day)}">+${dayItems.length - 3} mais</button>` : ''}</div>
      ${dayItems.length ? `<span class="ag-dots" aria-hidden="true">${dayItems.slice(0, 4).map((it) => `<i class="ag-type-${esc(it.type)}"></i>`).join('')}</span>` : ''}
    </div>`;
  }).join('');
  const selectedItems = itemsOnDay(items, state.selected);
  return `<div class="ag-month" role="grid" aria-label="Calendário do mês">${head}${cells}</div>
    <section class="ag-daypanel" aria-label="Compromissos do dia selecionado">
      <div class="ag-daypanel-head"><h3>${esc(fmtDay.format(state.selected))}</h3>
      <button type="button" class="ag-btn ag-btn-small" data-ag-new="${dayKey(state.selected)}">＋ Novo neste dia</button></div>
      ${selectedItems.length ? selectedItems.map(eventRow).join('') : emptyMsg('Nenhum compromisso neste dia.')}
    </section>`;
}
function weekHtml(items) {
  const today = startOfDay(new Date());
  return `<div class="ag-week">${weekDays(state.cursor).map((day) => {
    const dayItems = itemsOnDay(items, day);
    return `<section class="ag-weekday${sameDay(day, today) ? ' is-today' : ''}">
      <button type="button" class="ag-weekday-head" data-ag-day="${dayKey(day)}"><span>${esc(new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(day))}</span><b>${day.getDate()}</b></button>
      <div class="ag-weekday-events">${dayItems.length ? dayItems.map(eventChip).join('') : '<span class="ag-none">—</span>'}</div>
    </section>`;
  }).join('')}</div>`;
}
function listHtml(items, grouped) {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  if (!sorted.length) return emptyMsg(state.view === 'day' ? 'Nenhum compromisso neste dia.' : 'Nenhum compromisso no período com os filtros atuais.');
  if (!grouped) return sorted.map(eventRow).join('');
  let html = ''; let lastKey = '';
  for (const it of sorted) {
    const key = spDayKey(it.start);
    if (key !== lastKey) { const [y, m, d] = key.split('-').map(Number); html += `<h3 class="ag-list-day">${esc(fmtDay.format(new Date(y, m - 1, d)))}</h3>`; lastKey = key; }
    html += eventRow(it);
  }
  return html;
}
function periodLabel() {
  if (state.view === 'month') return fmtMonth.format(state.cursor);
  if (state.view === 'week') {
    const days = weekDays(state.cursor);
    return `${fmtShort.format(days[0])} – ${fmtShort.format(days[6])} · ${fmtMonth.format(days[6])}`;
  }
  if (state.view === 'day') return fmtDay.format(state.cursor);
  return `A partir de ${fmtShort.format(state.cursor)}`;
}
function render() {
  if (!rootEl) return;
  const items = filterItems(state.items, state);
  const views = [['month', 'Mês'], ['week', 'Semana'], ['day', 'Dia'], ['list', 'Lista']];
  let body;
  if (state.loading) body = '<p class="ag-empty" role="status">Carregando agenda…</p>';
  else if (state.error) body = `<div class="ag-error" role="alert">
      <b>Não foi possível carregar a agenda.</b>
      <p>${esc(state.error)}</p>
      <p>Nada foi salvo no aparelho: os compromissos vivem na API da agenda.</p>
      <button type="button" class="ag-btn ag-btn-primary" data-ag-retry>Tentar de novo</button>
    </div>`;
  else if (state.view === 'month') body = monthHtml(items);
  else if (state.view === 'week') body = weekHtml(items);
  else body = listHtml(items, state.view === 'list');

  rootEl.innerHTML = `<section class="ag" aria-label="Agenda do Portal Master">
    <div class="ag-toolbar">
      <div class="ag-nav">
        <button type="button" class="ag-btn" data-ag-prev aria-label="Período anterior">‹</button>
        <button type="button" class="ag-btn" data-ag-today>Hoje</button>
        <button type="button" class="ag-btn" data-ag-next aria-label="Próximo período">›</button>
        <h2 class="ag-period">${esc(periodLabel())}</h2>
      </div>
      <div class="ag-views" role="tablist" aria-label="Visão da agenda">
        ${views.map(([v, label]) => `<button type="button" role="tab" aria-selected="${state.view === v}" class="ag-view${state.view === v ? ' is-active' : ''}" data-ag-view="${v}">${label}</button>`).join('')}
      </div>
      <button type="button" class="ag-btn ag-btn-primary" data-ag-new="">＋ Novo compromisso</button>
    </div>
    <div class="ag-filters">
      <label class="ag-search"><span class="ag-sr">Buscar na agenda</span>
        <input type="search" data-ag-q placeholder="Buscar título, contato ou observação…" maxlength="100" value="${esc(state.q)}"></label>
      <label>Tipo <select data-ag-type>
        <option value="all"${state.type === 'all' ? ' selected' : ''}>Todos</option>
        ${TYPES.map(([v, l]) => `<option value="${v}"${state.type === v ? ' selected' : ''}>${l}</option>`).join('')}
      </select></label>
      <label>Status <select data-ag-status>
        <option value="all"${state.status === 'all' ? ' selected' : ''}>Todos</option>
        ${STATUSES.map(([v, l]) => `<option value="${v}"${state.status === v ? ' selected' : ''}>${l}</option>`).join('')}
      </select></label>
      <span class="ag-count" role="status">${state.error || state.loading ? '' : `${items.length} compromisso(s)`}</span>
    </div>
    <div class="ag-body">${body}</div>
  </section>`;
  bind();
}

async function reload() { render(); await fetchItems(); render(); }
function move(step) {
  if (state.view === 'month') state.cursor = addMonths(state.cursor, step);
  else if (state.view === 'week') state.cursor = addDays(state.cursor, 7 * step);
  else if (state.view === 'day') state.cursor = addDays(state.cursor, step);
  else state.cursor = addDays(state.cursor, 31 * step);
  state.selected = state.cursor;
  reload();
}

/* ---------- modal Certus (formulário e confirmação) ---------- */
function openDialog(html) {
  const dlg = document.createElement('dialog');
  dlg.className = 'ag-dialog';
  dlg.innerHTML = `<div class="ag-dialog-card">
    <div class="ag-dialog-head"><span class="ag-logo-pill"><img src="./certus-logo-color.png" alt="Certus by VagasIO"></span></div>
    ${html}</div>`;
  document.body.appendChild(dlg);
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  return dlg;
}
function closeDialog(dlg) { try { dlg.close(); } catch (_) { /* já fechado */ } dlg.remove(); }

function openForm(item, presetDayKey) {
  const isNew = !item;
  const base = item || {
    title: '', contact: '', notes: '', type: 'comercial', status: 'pendente',
    start: presetDayKey ? new Date(`${presetDayKey}T12:00:00Z`) : new Date(),
    end: presetDayKey ? new Date(`${presetDayKey}T13:00:00Z`) : new Date(Date.now() + 3600000),
  };
  const dlg = openDialog(`<h2>${isNew ? 'Novo compromisso' : 'Editar compromisso'}</h2>
    <form class="ag-form" novalidate>
      <label>Título *<input name="title" maxlength="200" required value="${esc(base.title)}" placeholder="Ex.: Reunião com cliente"></label>
      <div class="ag-form-grid">
        <label>Tipo <select name="type">${TYPES.map(([v, l]) => `<option value="${v}"${base.type === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Status <select name="status">${STATUSES.map(([v, l]) => `<option value="${v}"${base.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="ag-form-grid">
        <label>Início *<input name="starts_at" type="datetime-local" required value="${inputValue(base.start)}"></label>
        <label>Fim <input name="ends_at" type="datetime-local" value="${base.end ? inputValue(base.end) : ''}"></label>
      </div>
      <label>Contato <input name="contact" maxlength="200" value="${esc(base.contact)}" placeholder="Ex.: nome, empresa, WhatsApp…"></label>
      <label>Observação <textarea name="notes" rows="3" maxlength="4000" placeholder="Detalhes, pauta, links…">${esc(base.notes)}</textarea></label>
      <p class="ag-form-error" role="alert" hidden></p>
      <div class="ag-dialog-actions">
        ${isNew ? '' : '<button type="button" class="ag-btn ag-btn-danger" data-ag-form-delete>Excluir</button>'}
        <button type="button" class="ag-btn" data-ag-cancel>Cancelar</button>
        <button type="submit" class="ag-btn ag-btn-primary">${isNew ? 'Adicionar' : 'Salvar'}</button>
      </div>
    </form>`);
  const form = dlg.querySelector('form');
  const errorEl = dlg.querySelector('.ag-form-error');
  dlg.querySelector('[data-ag-cancel]').addEventListener('click', () => closeDialog(dlg));
  dlg.querySelector('[data-ag-form-delete]')?.addEventListener('click', () => { closeDialog(dlg); confirmDelete(item); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = {
      title: form.elements.title.value, type: form.elements.type.value,
      status: form.elements.status.value,
      starts_at: form.elements.starts_at.value, ends_at: form.elements.ends_at.value,
      contact: form.elements.contact.value, notes: form.elements.notes.value,
    };
    const problem = validateForm(f);
    if (problem) { errorEl.textContent = problem; errorEl.hidden = false; return; }
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true; errorEl.hidden = true;
    try {
      const payload = toPayload(f);
      if (isNew) await deps.apiWrite('/api/master/agenda/events', 'POST', payload);
      else await deps.apiWrite(`/api/master/agenda/events/${encodeURIComponent(item.id)}`, 'PATCH', payload);
      closeDialog(dlg);
      await reload();
    } catch (err) {
      errorEl.textContent = err?.message || 'Não foi possível salvar. Nada foi alterado.';
      errorEl.hidden = false;
      submit.disabled = false;
    }
  });
  setTimeout(() => form.elements.title.focus(), 30);
}

function confirmDelete(item) {
  const dlg = openDialog(`<h2>Excluir compromisso?</h2>
    <p class="ag-dialog-msg">“${esc(item.title)}” (${esc(fmtShort.format(item.start))} · ${esc(timeLabel(item))}) será excluído da agenda. Essa ação não tem desfazer.</p>
    <p class="ag-form-error" role="alert" hidden></p>
    <div class="ag-dialog-actions">
      <button type="button" class="ag-btn" data-ag-cancel>Cancelar</button>
      <button type="button" class="ag-btn ag-btn-primary" data-ag-confirm-delete>Excluir</button>
    </div>`);
  dlg.querySelector('[data-ag-cancel]').addEventListener('click', () => closeDialog(dlg));
  dlg.querySelector('[data-ag-confirm-delete]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await deps.apiWrite(`/api/master/agenda/events/${encodeURIComponent(item.id)}`, 'DELETE', {});
      closeDialog(dlg);
      await reload();
    } catch (err) {
      const errorEl = dlg.querySelector('.ag-form-error');
      errorEl.textContent = err?.message || 'Não foi possível excluir.';
      errorEl.hidden = false;
      e.currentTarget.disabled = false;
    }
  });
}

async function toggleDone(item) {
  const next = item.status === 'pendente' ? 'concluido' : 'pendente';
  try {
    await deps.apiWrite(`/api/master/agenda/events/${encodeURIComponent(item.id)}`, 'PATCH', { status: next });
    item.status = next; // confirmação do servidor recebida; sem salvar nada local
    render();
  } catch (err) {
    state.error = err?.message || 'Não foi possível atualizar o compromisso.';
    render();
  }
}

/* ---------- ligação de eventos ---------- */
function bind() {
  if (!rootEl) return;
  const on = (sel, ev, fn) => rootEl.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, () => fn(el)));
  on('[data-ag-prev]', 'click', () => move(-1));
  on('[data-ag-next]', 'click', () => move(1));
  on('[data-ag-today]', 'click', () => { state.cursor = startOfDay(new Date()); state.selected = state.cursor; reload(); });
  on('[data-ag-retry]', 'click', reload);
  on('[data-ag-view]', 'click', (el) => { state.view = el.dataset.agView; reload(); });
  on('[data-ag-new]', 'click', (el) => openForm(null, el.dataset.agNew || null));
  on('[data-ag-day]', 'click', (el) => {
    const [y, m, d] = el.dataset.agDay.split('-').map(Number);
    state.selected = new Date(y, m - 1, d);
    if (state.view === 'week') { state.view = 'day'; state.cursor = state.selected; reload(); return; }
    if (state.selected.getMonth() !== state.cursor.getMonth()) { state.cursor = new Date(y, m - 1, 1); reload(); return; }
    render();
  });
  on('[data-ag-open]', 'click', (el) => {
    const item = state.items.find((it) => it.id === el.dataset.agOpen);
    if (item) openForm(item);
  });
  on('[data-ag-delete]', 'click', (el) => {
    const item = state.items.find((it) => it.id === el.dataset.agDelete);
    if (item) confirmDelete(item);
  });
  on('[data-ag-toggle]', 'click', (el) => {
    const item = state.items.find((it) => it.id === el.dataset.agToggle);
    if (item) toggleDone(item);
  });
  const q = rootEl.querySelector('[data-ag-q]');
  if (q) {
    let timer = null;
    q.addEventListener('input', () => {
      state.q = q.value;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await fetchItems();
        const pos = q.selectionStart;
        render();
        const again = rootEl.querySelector('[data-ag-q]');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      }, 350);
    });
  }
  const typeSel = rootEl.querySelector('[data-ag-type]');
  if (typeSel) typeSel.addEventListener('change', () => { state.type = typeSel.value; reload(); });
  const statusSel = rootEl.querySelector('[data-ag-status]');
  if (statusSel) statusSel.addEventListener('change', () => { state.status = statusSel.value; reload(); });
}

/* load/bind no mesmo contrato de master-partners.js:
   load({apiGet, apiWrite}) devolve o HTML da página já com os dados;
   bind() liga os eventos depois que o runtime insere o HTML. */
async function load(injected) {
  deps = injected;
  await fetchItems();
  return '<div id="master-agenda-root"></div>';
}
function bindPage(injected) {
  if (injected) deps = injected;
  rootEl = document.getElementById('master-agenda-root');
  render();
}

const api = {
  load, bind: bindPage,
  // expostos para teste automatizado (funções puras, sem DOM)
  _test: { monthGrid, weekDays, rangeForView, normalizeItem, filterItems, itemsOnDay, validateForm, toPayload, agendaPath, spDayKey, inputValue, state },
};
if (typeof window !== 'undefined') window.CertusMasterAgenda = Object.freeze(api);
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

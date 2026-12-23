/* Testes da Agenda do Portal Master (funções puras + contrato real
   do backend PR API #300 + encaixe no runtime/HTML/service worker).
   Rodar: node master-agenda.test.cjs */
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { _test } = require('./master-agenda.js');
const { monthGrid, weekDays, rangeForView, normalizeItem, filterItems, itemsOnDay, validateForm, toPayload, agendaPath, spDayKey, inputValue, state } = _test;
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

let passed = 0;
const ok = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };

ok('grade do mês tem 42 dias começando domingo', () => {
  const g = monthGrid(new Date(2026, 11, 22)); // dezembro/2026
  assert.strictEqual(g.length, 42);
  assert.strictEqual(g[0].getDay(), 0);
  assert.ok(g.some((d) => d.getFullYear() === 2026 && d.getMonth() === 11 && d.getDate() === 22));
  assert.strictEqual(g.filter((d) => d.getMonth() === 11).length, 31);
});

ok('semana tem 7 dias domingo→sábado', () => {
  const w = weekDays(new Date(2026, 11, 22));
  assert.strictEqual(w.length, 7);
  assert.strictEqual(w[0].getDay(), 0);
  assert.strictEqual(w[6].getDay(), 6);
});

ok('intervalos por visão', () => {
  const cursor = new Date(2026, 11, 22);
  const [mf, mt] = rangeForView('month', cursor);
  assert.strictEqual((mt - mf) / 86400000, 42);
  const [wf, wt] = rangeForView('week', cursor);
  assert.strictEqual((wt - wf) / 86400000, 7);
  const [df, dt] = rangeForView('day', cursor);
  assert.strictEqual((dt - df) / 86400000, 1);
  const [lf, lt] = rangeForView('list', cursor);
  assert.strictEqual((lt - lf) / 86400000, 31);
});

const raw = [
  { id: 'a', title: 'Reunião fictícia', type: 'cliente', status: 'pendente', starts_at: '2026-12-22T13:00:00.000Z', ends_at: '2026-12-22T14:00:00.000Z', contact: 'Contato Fictício', notes: 'Pauta fictícia' },
  { id: 'b', title: 'Bloco fictício', type: 'comercial', status: 'concluido', starts_at: '2026-12-22T11:00:00.000Z', ends_at: null, contact: null, notes: null },
  { id: 'c', title: 'Tipo estranho', type: 'xpto', status: '???', starts_at: '2026-12-23T13:00:00.000Z' },
  { title: 'sem id', starts_at: '2026-12-22T13:00:00.000Z' },
  { id: 'd', title: 'data quebrada', starts_at: 'não é data' },
];
const items = raw.map(normalizeItem).filter(Boolean);

ok('normalização descarta inválidos e saneia tipo/status', () => {
  assert.strictEqual(items.length, 3);
  assert.strictEqual(items[2].type, 'comercial');
  assert.strictEqual(items[2].status, 'pendente');
  assert.strictEqual(items[1].end, null);
  assert.strictEqual(items[1].contact, '');
});

ok('busca e filtros tipo/status', () => {
  assert.strictEqual(filterItems(items, { q: 'reunião' }).length, 1);
  assert.strictEqual(filterItems(items, { q: 'contato fictício' }).length, 1);
  assert.strictEqual(filterItems(items, { q: 'pauta' }).length, 1);
  assert.strictEqual(filterItems(items, { type: 'cliente' }).length, 1);
  assert.strictEqual(filterItems(items, { status: 'concluido' }).length, 1);
  assert.strictEqual(filterItems(items, { q: 'nada' }).length, 0);
});

ok('dia agrupado em America/Sao_Paulo, não no fuso do aparelho', () => {
  // 2026-12-23T02:30Z ainda é 22/12 23:30 em São Paulo.
  const late = normalizeItem({ id: 'e', title: 'Noite', type: 'pessoal', status: 'pendente', starts_at: '2026-12-23T02:30:00.000Z' });
  assert.strictEqual(spDayKey(late.start), '2026-12-22');
  assert.strictEqual(inputValue(late.start), '2026-12-22T23:30');
  const day = itemsOnDay([...items, late], new Date(2026, 11, 22));
  assert.deepStrictEqual(day.map((it) => it.id), ['b', 'a', 'e']);
});

ok('validação do formulário (fim estritamente depois do início)', () => {
  assert.match(validateForm({ title: ' ', starts_at: '2026-12-22T10:00' }), /título/);
  assert.match(validateForm({ title: 'X', starts_at: '' }), /início/);
  assert.match(validateForm({ title: 'X', starts_at: '2026-12-22T11:00', ends_at: '2026-12-22T10:00' }), /depois/);
  assert.match(validateForm({ title: 'X', starts_at: '2026-12-22T10:00', ends_at: '2026-12-22T10:00' }), /depois/);
  assert.strictEqual(validateForm({ title: 'X', starts_at: '2026-12-22T10:00', ends_at: '' }), '');
  assert.strictEqual(validateForm({ title: 'X', starts_at: '2026-12-22T10:00', ends_at: '2026-12-22T11:00' }), '');
});

ok('payload no contrato real: sem fuso, vazios viram null', () => {
  const p = toPayload({ title: ' X ', type: 'prospeccao', status: 'pendente', starts_at: '2026-12-22T10:00', ends_at: '', contact: ' ', notes: '' });
  assert.deepStrictEqual(p, {
    title: 'X', type: 'prospeccao', status: 'pendente',
    contact: null, notes: null, starts_at: '2026-12-22T10:00', ends_at: null,
  });
  const q = toPayload({ title: 'Y', type: 'sistema', status: 'cancelado', starts_at: '2026-12-22T10:00', ends_at: '2026-12-22T11:00', contact: ' Ana ', notes: ' obs ' });
  assert.strictEqual(q.contact, 'Ana');
  assert.strictEqual(q.notes, 'obs');
  assert.strictEqual(q.ends_at, '2026-12-22T11:00');
});

ok('caminho de listagem com período, filtros e paginação', () => {
  state.view = 'day'; state.cursor = new Date(2026, 11, 23);
  state.q = 'ana'; state.type = 'cliente'; state.status = 'pendente';
  const path1 = agendaPath(0);
  assert.ok(path1.startsWith('/api/master/agenda/events?'), path1);
  const params = new URLSearchParams(path1.split('?')[1]);
  assert.strictEqual(params.get('from'), '2026-12-23T00:00:00');
  assert.strictEqual(params.get('to'), '2026-12-24T00:00:00');
  assert.strictEqual(params.get('q'), 'ana');
  assert.strictEqual(params.get('type'), 'cliente');
  assert.strictEqual(params.get('status'), 'pendente');
  assert.strictEqual(params.get('limit'), '500');
  assert.strictEqual(new URLSearchParams(agendaPath(500).split('?')[1]).get('offset'), '500');
  state.q = ''; state.type = 'all'; state.status = 'all';
});

ok('contrato e proibições no código-fonte', () => {
  const js = read('master-agenda.js');
  assert.ok(js.includes("'/api/master/agenda/events'"), 'POST/coleção');
  assert.ok(js.includes('/api/master/agenda/events?'), 'GET com período');
  assert.ok(js.includes('/api/master/agenda/events/${encodeURIComponent(item.id)}'), 'PATCH/DELETE por id');
  assert.ok(js.includes("'DELETE'") && js.includes("'PATCH'") && js.includes("'POST'"), 'CRUD completo');
  assert.ok(js.includes("'concluido'") && js.includes("'pendente'"), 'concluir/reabrir');
  for (const t of ['comercial', 'cliente', 'prospeccao', 'marketing', 'sistema', 'pessoal']) assert.ok(js.includes(`'${t}'`), `tipo ${t}`);
  assert.ok(!/\balert\s*\(|\bconfirm\s*\(|\bprompt\s*\(/.test(js), 'sem alert/confirm/prompt');
  assert.ok(!/(localStorage|sessionStorage)\s*[.[]/.test(js), 'sem uso de storage de dados');
  assert.ok(js.includes('certus-logo-color.png'), 'logo oficial no modal');
  assert.ok(js.includes('ag-logo-pill'), 'pílula clara da logo');
});

ok('CSS usa somente as 6 cores oficiais', () => {
  const css = read('master-agenda.css');
  const allowed = new Set(['#7B0636', '#191316', '#343137', '#C77B9C', '#F6F5F6', '#FFFFFF']);
  const hexes = css.match(/#[0-9A-Fa-f]{3,8}\b/g) || [];
  for (const h of hexes) {
    const base = h.slice(0, 7).toUpperCase(); // ignora alfa de 8 dígitos
    assert.ok(allowed.has(base), `cor fora do padrão: ${h}`);
  }
  assert.ok(!/\brgba?\(|\bhsla?\(/.test(css), 'sem rgb/hsl fora das 6 cores');
  for (const t of ['comercial', 'cliente', 'prospeccao', 'marketing', 'sistema', 'pessoal']) assert.ok(css.includes(`.ag-type-${t}`), `classe tipo ${t}`);
});

ok('encaixe no Master: menu Agenda índice 19, rota e bind', () => {
  const runtime = read('master-runtime.js');
  assert.ok(runtime.includes("['Parceiros','⚑','Clientes e Comercial'],['Agenda','▦','Operação e Suporte']"), 'menu Agenda depois de Parceiros');
  assert.ok(runtime.includes("['Agenda','Compromissos"), 'config da página Agenda');
  assert.ok(runtime.includes('else if(i===19){html=window.CertusMasterAgenda?await window.CertusMasterAgenda.load({apiGet,apiWrite})'), 'rota i===19 antes do else de auditoria');
  assert.ok(runtime.includes('if(i===19)window.CertusMasterAgenda?.bind({apiGet,apiWrite});'), 'bind i===19');
  const nav = runtime.match(/const nav=\[(.*?)\];/s)[1];
  assert.strictEqual((nav.match(/\['/g) || []).length, 20, 'nav com 20 itens (Agenda é o 19)');
});

ok('master.html e service worker carregam a agenda na versão nova', () => {
  const html = read('master.html');
  assert.ok(html.includes('./master-agenda.css?v=agenda-20261222-v2'), 'CSS da agenda no head');
  assert.ok(html.includes('./master-agenda.js?v=agenda-20261222-v2'), 'JS da agenda');
  assert.ok(html.indexOf('master-agenda.js') < html.indexOf('master-runtime.js'), 'agenda antes do runtime');
  assert.ok(html.includes('master-runtime.js?v=master-session-20261222-v4&totp-qr=20261222-v1&melhorias-p0=20261222-v1&agenda=20261222-v1'), 'runtime com versão da agenda');
  const sw = read('service-worker.js');
  assert.ok(sw.includes("const VERSION='certus-static-v201-agenda-marketing-20261222-v1';"), 'cache v201');
  assert.ok(sw.includes("'./master-agenda.css?v=agenda-20261222-v2'"), 'precache CSS agenda');
  assert.ok(sw.includes("'./master-agenda.js?v=agenda-20261222-v2'"), 'precache JS agenda');
  assert.ok(sw.includes("'./master-runtime.js?v=master-session-20261222-v4&totp-qr=20261222-v1&melhorias-p0=20261222-v1&agenda=20261222-v1'"), 'precache runtime novo');
});

console.log(`\n${passed} testes passaram.`);

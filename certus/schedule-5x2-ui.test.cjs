'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Todos os bundles/espelhos que carregam o formulário de escala semanal.
const BUNDLES = [
  'operacao-schedules-v2.js',
  'operacao.js',
  'operacao-schedules-v1.js',
  path.join('..', 'operacao.js'),
];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const readBundle = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');

function extractScheduleForm(source) {
  const start = source.indexOf('function scheduleForm(');
  assert.ok(start >= 0, 'scheduleForm exists');
  const end = source.indexOf('\nfunction adjustmentForm(', start);
  assert.ok(end > start, 'complete scheduleForm found');
  return source.slice(start, end);
}

// Executa o scheduleForm real do bundle com stubs de UI/API e devolve o que
// foi aberto no modal (título, HTML e callback de salvar).
function openScheduleForm(source, schedule, preset) {
  const calls = { api: [] };
  let modal = null;
  const context = {
    esc: (value) => String(value ?? ''),
    openModal: (title, html, onSave) => { modal = { title, html, onSave }; },
    api: async (url, options) => { calls.api.push({ url, options }); return {}; },
    document: { querySelector: () => null },
    setTimeout: () => 0,
  };
  const scheduleForm = vm.runInNewContext(`(${extractScheduleForm(source)})`, context);
  scheduleForm(schedule, preset);
  assert.ok(modal, 'modal opened');
  return { ...modal, calls };
}

function fakeDialog(overrides = {}) {
  const elements = {
    name: { value: 'Escala teste' },
    rotation_group: { value: 'A' },
    employment_regime: { value: 'clt' },
    night_regime: { value: 'urban' },
    bank_mode: { value: 'same_month' },
    bank_monthly_cap: { value: '' },
    bank_agreement_confirmed: { checked: false },
    status: { value: 'active' },
  };
  for (const day of DAYS) {
    const work = !['sat', 'sun'].includes(day);
    elements[`${day}_work`] = { checked: work };
    elements[`${day}_start`] = { value: '08:00' };
    elements[`${day}_end`] = { value: '17:30' };
    elements[`${day}_break`] = { value: '66' };
  }
  for (const [key, value] of Object.entries(overrides)) {
    elements[key] = { ...elements[key], ...value };
  }
  return { querySelector: () => ({ elements }) };
}

for (const bundle of BUNDLES) {
  test(`${bundle}: break fields accept any minute (step=1), weekly and 12x36`, () => {
    const source = readBundle(bundle);
    assert.doesNotMatch(source, /step="15"/);
    assert.doesNotMatch(source, /step="5"/);
    assert.match(source, /name="\$\{key\}_break" type="number" min="0" max="240" step="1"/);
    assert.match(source, /name="break_minutes" type="number" min="0" max="240" step="1"/);
  });

  test(`${bundle}: new weekly schedule defaults to 5x2, Mon-Fri 08:00-17:30, 66min break (42h)`, () => {
    const { title, html } = openScheduleForm(readBundle(bundle), {});
    assert.match(title, /Nova (escala|jornada)/);
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri']) {
      assert.match(html, new RegExp(`name="${day}_work" checked`), `${day} is a work day`);
    }
    for (const day of ['sat', 'sun']) {
      assert.doesNotMatch(html, new RegExp(`name="${day}_work" checked`), `${day} rests`);
    }
    assert.match(html, /name="mon_start" type="time" value="08:00"/);
    assert.match(html, /name="mon_end" type="time" value="17:30"/);
    assert.match(html, /name="mon_break" type="number" min="0" max="240" step="1" value="66"/);
  });

  test(`${bundle}: "Nova escala 5×2" button sits beside 12x36 and opens the preset`, () => {
    const source = readBundle(bundle);
    assert.match(source, /id="new-12x36">Nova escala 12×36<\/button><button class="secondary" id="new-schedule-5x2">Nova escala 5×2<\/button>/);
    assert.match(source, /\$\('#new-schedule-5x2'\)\?\.addEventListener\('click',\(\)=>scheduleForm\(\{\},'5x2'\)\)/);
    const { title, html } = openScheduleForm(source, {}, '5x2');
    assert.equal(title, 'Nova escala 5×2');
    assert.match(html, /name="name"[^>]*value="Escala 5×2 — 42h"/);
  });

  test(`${bundle}: saving the default 5x2 (42h, 66min break) is accepted`, async () => {
    const { onSave, calls } = openScheduleForm(readBundle(bundle), {}, '5x2');
    await onSave(fakeDialog());
    assert.equal(calls.api.length, 1);
    assert.equal(calls.api[0].url, '/api/schedules');
    const body = JSON.parse(calls.api[0].options.body);
    assert.equal(body.rules.weekly_work_minutes, 2520);
    assert.equal(body.rules.workdays_per_week, 5);
    assert.equal(body.rules.rest_days_per_week, 2);
    assert.deepEqual(body.rules.daily_schedule.sat, { rest: true });
    assert.deepEqual(body.rules.daily_schedule.sun, { rest: true });
    assert.equal(body.rules.daily_schedule.mon.break_minutes, 66);
  });

  test(`${bundle}: saving with fewer than 2 rest days is blocked with a clear message`, async () => {
    const { onSave, calls } = openScheduleForm(readBundle(bundle), {});
    // 6 dias de trabalho (sábado ligado): só 1 descanso.
    await assert.rejects(
      () => onSave(fakeDialog({ sat_work: { checked: true } })),
      /pelo menos 2 dias de descanso por semana \(5×2\)\. Você selecionou 6 dias de trabalho e 1 de descanso/,
    );
    // 7 dias de trabalho: nenhum descanso.
    await assert.rejects(
      () => onSave(fakeDialog({ sat_work: { checked: true }, sun_work: { checked: true } })),
      /Você selecionou 7 dias de trabalho e 0 de descanso/,
    );
    assert.equal(calls.api.length, 0, 'nothing was sent to the API');
  });

  test(`${bundle}: saving above 42 net weekly hours is blocked with a clear message`, async () => {
    const { onSave, calls } = openScheduleForm(readBundle(bundle), {});
    // Seg-sex 08:00-18:30 com 60min de intervalo = 47h30 líquidas.
    const overrides = {};
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri']) {
      overrides[`${day}_end`] = { value: '18:30' };
      overrides[`${day}_break`] = { value: '60' };
    }
    await assert.rejects(
      () => onSave(fakeDialog(overrides)),
      /carga líquida semanal é de 47h30 e passa do limite de 42h\. Reduza 330 minutos/,
    );
    assert.equal(calls.api.length, 0, 'nothing was sent to the API');
  });

  test(`${bundle}: editing a historical 6-day schedule shows it as-is but blocks saving unchanged`, async () => {
    const daily = {};
    for (const day of DAYS) {
      daily[day] = day === 'sun' ? { rest: true } : { start: '08:00', end: '17:00', break_minutes: 60 };
    }
    const historical = { id: 'hist-1', name: 'Escala antiga', status: 'active', rules: { daily_schedule: daily } };
    const { title, html, onSave, calls } = openScheduleForm(readBundle(bundle), historical);
    assert.match(title, /Editar/);
    assert.match(html, /name="sat_work" checked/, 'historical Saturday still shown as work');
    assert.match(html, /name="sat_end" type="time" value="17:00"/);
    const overrides = { sat_work: { checked: true } };
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
      overrides[`${day}_end`] = { value: '17:00' };
      overrides[`${day}_break`] = { value: '60' };
    }
    await assert.rejects(() => onSave(fakeDialog(overrides)), /pelo menos 2 dias de descanso/);
    assert.equal(calls.api.length, 0, 'unchanged historical schedule was not re-saved');
  });
}

test('published portal and PWA shell use the cache-busted 5x2 schedule module', () => {
  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
  assert.match(indexHtml, /operacao-schedules-v2\.js\?v=[^"]*escala-5x2-fase1=20261217-v1/);
  assert.match(serviceWorker, /operacao-schedules-v2\.js\?v=[^']*escala-5x2-fase1=20261217-v1/);
  assert.match(serviceWorker, /VERSION='certus-static-v182-escala-5x2-fase1-20261217-v1'/);
});

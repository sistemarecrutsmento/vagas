'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'operacao.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
const scheduleModule = fs.readFileSync(path.join(__dirname, 'operacao-schedules-v2.js'), 'utf8');

test('12x36 schedule end time is derived from the 12-hour shift, including overnight shifts', () => {
  const start = source.indexOf('function schedule12x36End(');
  assert.ok(start >= 0, 'schedule12x36End helper exists');
  const bodyStart = source.indexOf('{', start);
  let depth = 0, end = -1;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  assert.ok(end > start, 'complete helper function found');
  const getEnd = vm.runInNewContext(`(${source.slice(start, end)})`);
  assert.equal(getEnd('08:00', 720), '20:00');
  assert.equal(getEnd('20:00', 720), '08:00');
  assert.equal(getEnd('not-a-time', 720), '');
});

test('12x36 schedules display the cycle, shift times, interval duration and rotating rest', () => {
  assert.match(source,/isCycle=rules\.template_type==='12x36',summary=isCycle\?'12h de plantão · 36h de descanso'/);
  assert.match(source, /schedule12x36End\(rules\.cycle_anchor_start,Number\(rules\.work_minutes\?\?720\)\)/);
  assert.match(source,/12h de plantão · 36h de descanso/);
  assert.match(source, /breakInfo=`Intervalo: \$\{breakMinutes\} min/);
  assert.match(source, /' \(horário não fixado\)'/);
});

test('editing a 12x36 schedule opens the 12x36 editor, not the weekday editor', () => {
  assert.match(source, /if\(schedule\?\.rules\?\.template_type==='12x36'\)schedule12x36Form\(schedule\);else scheduleForm\(schedule\)/);
});

test('12x36 editor accepts a known break duration without inventing fixed break times', () => {
  assert.match(source, /Intervalo dentro do plantão \(minutos; horário fixo opcional\)/);
  assert.match(source, /Início do intervalo \(opcional, se houver horário fixo\)/);
  assert.match(source, /Boolean\(payload\.break_start\)!==Boolean\(payload\.break_end\)/);
  assert.doesNotMatch(source, /name="break_start" type="time"[^>]*required/);
  assert.doesNotMatch(source, /name="break_end" type="time"[^>]*required/);
});

test('configured cycle preview helper covers the complete stored cycle and derives a full 12x36 cycle', () => {
  const extractFunction = (source, signature) => {
    const start = source.indexOf(signature);
    assert.ok(start >= 0, `${signature} exists`);
    const bodyStart = source.indexOf('){', start) + 1;
    assert.ok(bodyStart > start, `function body starts for ${signature}`);
    let depth = 0;
    for (let i = bodyStart; i < source.length; i++) {
      if (source[i] === '{') depth++;
      if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    assert.fail(`complete function body missing: ${signature}`);
  };
  const endHelper = vm.runInNewContext(`(${extractFunction(scheduleModule, 'function schedule12x36End(')})`);
  const build = vm.runInNewContext(`(${extractFunction(scheduleModule, 'function buildScheduleCyclePreview(')})`, { schedule12x36End: endHelper });
  const configured = { anchorDate: '2030-03-01', anchorPosition: 0, positions: [{ kind: 'work', periods: [{ start: '22:00', end: '06:00', breaks: [{ start: '02:00', end: '02:30' }] }] }, { kind: 'rest', periods: [] }, { kind: 'work', periods: [{ start: '08:00', end: '16:00' }] }] };
  const generic = build({ rules: { cycle_schedule: configured } });
  assert.equal(generic.from, '2030-03-01');
  assert.equal(generic.to, '2030-03-03');
  assert.equal(generic.full_cycle, true);
  assert.equal(generic.cycle_schedule.positions.length, 3);
  assert.equal(generic.cycle_schedule.positions[0].periods[0].breaks[0].start, '02:00');
  const twelveByThirtySix = build({ rules: { template_type: '12x36', cycle_anchor_date: '2030-04-05', cycle_anchor_start: '20:00', work_minutes: 720, break_minutes: 60 } });
  assert.equal(twelveByThirtySix.to, '2030-04-06');
  assert.equal(twelveByThirtySix.cycle_schedule.positions.length, 2);
  assert.equal(twelveByThirtySix.cycle_schedule.positions[0].periods[0].end, '08:00');
  assert.throws(() => build({ rules: { template_type: '12x36' } }), /âncora e um horário válidos/);
});

test('schedule UI calls authenticated cycle preview for all configured positions and displays the assigned version', () => {
  assert.match(scheduleModule, /data-preview-cycle=/);
  assert.match(scheduleModule, /api\('\/api\/schedules\/cycle-preview'/);
  assert.match(scheduleModule, /full_cycle:true/);
  assert.match(scheduleModule, /item\?\.cycle_complete!==true/);
  assert.match(scheduleModule, /data-cycle-preview-result/);
  assert.match(scheduleModule, /v\$\{esc\(x\.version\|\|1\)\}/);
  assert.match(scheduleModule, /Editar uma escala cria uma nova versão/);
  assert.match(scheduleModule, /A atribuição registra a versão selecionada e suas datas de vigência/);
});

test('published portal and PWA shell use the cache-busted full-cycle schedule module', () => {
  assert.match(indexHtml, /operacao-schedules-v2\.js\?v=schedules-module-20261201-cycle-preview-v1/);
  assert.match(serviceWorker, /certus-static-v\d+-[^']+/);
  assert.match(serviceWorker, /operacao-schedules-v2\.js\?v=schedules-module-20261201-cycle-preview-v1/);
  assert.ok(Number(serviceWorker.match(/const VERSION='certus-static-v(\d+)-/)?.[1]) >= 152, 'PWA cache generation must include the schedule preview release');
});

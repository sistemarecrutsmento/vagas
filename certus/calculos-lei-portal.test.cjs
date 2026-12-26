'use strict';
/* Cálculos/lei 25/12/2026 — portal espelha a API (fonte única):
   acordo coletivo Master com PDF real + fim obrigatório até 2 anos;
   férias/atestado com documento e aprovador; categorias do espelho e
   ressalvas do fechamento só exibidas, nunca recalculadas na tela. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('Master acordo coletivo: PDF obrigatório, fim obrigatório, teto 2 anos', () => {
  const mod = read('master-coletivo.js');
  assert.doesNotMatch(mod, /name="document_sha256"/);
  assert.match(mod, /name="document" type="file" accept="application\/pdf,\.pdf" required/);
  assert.match(mod, /name="valid_to" type="date" required/);
  assert.match(mod, /function validityError\(validFrom, validTo\)/);
  assert.match(mod, /acordo sem data final não vale/);
  assert.match(mod, /vale no máximo 2 anos/);
  assert.match(mod, /só o código \(hash\), sem o documento, não é aceito/);
  assert.match(mod, /validity\.expiry_warning/);
  assert.match(mod, /EFFECTIVE_LABEL/);
  assert.doesNotMatch(mod, /sem fim informado|hash informado/);
  // regra de datas igual à API: valid_to < início + 2 anos (29/02 clampa)
  const fn = mod.slice(mod.indexOf('function validityError'), mod.indexOf('const STATUS_LABEL'));
  const validityError = new Function(`${fn}; return validityError;`)();
  assert.equal(validityError('2026-01-01', '2027-12-31'), null);
  assert.match(validityError('2026-01-01', '2028-01-01'), /2 anos/);
  assert.match(validityError('2026-01-01', ''), /fim/);
  assert.equal(validityError('2024-02-29', '2026-02-27'), null);
  assert.match(validityError('2024-02-29', '2026-02-28'), /2 anos/);
});

test('calendário férias/atestado: documento, aprovador, individual, sem valor', () => {
  const ui = read('operacao-schedules-v2.js');
  assert.match(ui, /name="leave_document" accept="application\/pdf,image\/jpeg,image\/png/);
  assert.match(ui, /quem salva fica registrado como aprovador/);
  assert.match(ui, /Atestado é individual/);
  assert.match(ui, /body\.leave_document_base64=/);
  assert.match(ui, /body\.leave_document_name=leaveFile\.name/);
  assert.match(ui, /body\.leave_approved_by=user\.name/);
  assert.match(ui, /Sem documento, o período não tira a falta do espelho/);
  assert.match(ui, /valor de férias\/folha é da contabilidade/);
  assert.doesNotMatch(ui, /leave_document[^"]*valor|monetary_amount/);
});

test('textos de banco coletivo não prometem vigência sem fim nem sem revisão', () => {
  const ui = read('operacao-schedules-v2.js');
  assert.doesNotMatch(ui, /não faz revisão documental|pode ficar sem data final|prazo operacional é indeterminado|anexo opcional/);
  assert.match(ui, /Banco coletivo só vale com acordo aprovado pelo suporte, com PDF e vigência/);
});

test('espelho: categorias da API exibidas, saldo do período sem recálculo local', () => {
  const ui = read('operacao-schedules-v2.js');
  for (const field of ['sundayHolidayDoubleMinutes', 'compensatoryRestMinutes',
    'intervalSuppressedMinutes', 'dsrReflectionMinutes', 'dsrLossMinutes',
    'nightPremiumEquivalentMinutes', 'nightExtensionEquivalentMinutes',
    'twelve36MonthlyExcessMinutes', 'bankExpiredPayableMinutes']) {
    assert.ok(ui.includes(field), field);
  }
  assert.match(ui, /Categorias para a contabilidade/);
  assert.match(ui, /Quem calcula o valor e paga é a contabilidade/);
  assert.doesNotMatch(ui, /bankCreditsMinutes-s\.bankDebitsMinutes/);
  const start = ui.indexOf('function bankBalanceTone');
  const end = ui.indexOf('\nfunction isOfflineMark', start);
  assert.ok(start >= 0 && end > start);
  const render = new Function('esc', 'reportDuration', 'reportSigned',
    `${ui.slice(start, end)}; return timesheetSummary;`)(
    String, v => Number.isFinite(v) ? String(v) : '—', v => Number.isFinite(v) ? String(v) : '—');
  const html = render({
    bankAuthorized: true, bankCreditsMinutes: 90, bankDebitsMinutes: 30,
    dsrReflectionMinutes: 45, bankExpiredPayableMinutes: 120,
    dsrLossRequiresReview: true, totalizers: {},
  });
  assert.match(html, /Reflexo no descanso semanal<\/span><b[^>]*>45<\/b>/);
  assert.match(html, /Banco vencido a pagar<\/span><b[^>]*>120<\/b>/);
  assert.match(html, /Perda do descanso \(DSR\) — contabilidade define/);
  assert.match(html, /Saldo do período<\/span><b[^>]*>—<\/b>/);
});

test('fechamento exibe ressalvas pagáveis da API sem travar', () => {
  const ui = read('operacao-schedules-v2.js');
  assert.match(ui, /readiness\?\.reservations/);
  assert.match(ui, /Vai para a contabilidade tratar\/pagar \(só horas, não trava o fechamento\)/);
  assert.match(ui, /BANCO_VENCIDO_A_PAGAR:'Banco vencido a pagar'/);
  assert.match(ui, /12X36_EXCEDENTE_MEDIA_MENSAL/);
});

test('cache: versão nova e refs do shell iguais aos HTMLs alterados', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /certus-static-v244-calculos-lei-20261225-v1/);
  for (const html of ['index.html', 'master.html']) {
    for (const ref of read(html).matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
      if (ref[1] === './') continue;
      assert.ok(sw.includes(`"${ref[1]}"`), `${html}: ${ref[1]} fora do shell`);
    }
  }
});

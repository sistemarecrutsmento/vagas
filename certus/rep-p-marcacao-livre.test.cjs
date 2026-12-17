'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BUNDLES = [
  'operacao-schedules-v2.js',
  'operacao.js',
  'operacao-schedules-v1.js',
  path.join('..', 'operacao.js'),
];
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');

for (const bundle of BUNDLES) {
  test(`${bundle}: REP-P com INPI, sem bloqueio de marcação e exportação por competência`, () => {
    const source = read(bundle);
    // REP-P ligado com o registro real; resíduo REP-A só como histórico.
    assert.match(source, /Inicializar REP-P/);
    assert.match(source, /BR512026011700-3/);
    assert.match(source, /rep-p-initialize/);
    assert.doesNotMatch(source, /Inicializar REP-A/);
    assert.doesNotMatch(source, /rep-a-initialize/);
    // Marcação livre sinalizada: nada de bloqueio por raio/GPS/facial.
    assert.doesNotMatch(source, /Marcação bloqueada/);
    assert.doesNotMatch(source, /GPS impreciso\. Ative localização precisa/);
    assert.match(source, /occurrence_warning/);
    assert.match(source, /data-occurrence-decision/);
    assert.match(source, /\/api\/clock-events\/occurrences\/pending/);
    assert.match(source, /occurrence-decision/);
    // Atestado pendente de assinatura, com download.
    assert.match(source, /Atestado Técnico/);
    assert.match(source, /pendente de assinatura/);
    assert.match(source, /atestado-tecnico\.pdf/);
    // Exportação oficial: AFD REP-P e período padrão por competência.
    assert.match(source, /afd-rep-p/);
    assert.match(source, /competenceFrom/);
    assert.match(source, /competenceTo/);
  });
}

test('terminal: GPS/câmera não bloqueiam e matrícula identifica sem facial', () => {
  for (const file of ['terminal.js', path.join('..', 'terminal.js')]) {
    const source = read(file);
    assert.doesNotMatch(source, /Localização imprecisa\. Ative a localização precisa/);
    assert.doesNotMatch(source, /accuracy>100/);
    assert.match(source, /FACE_IDENTIFICATION_REQUIRED/);
    assert.match(source, /expected_employee_number/);
    assert.match(source, /occurrence_warning/);
  }
});

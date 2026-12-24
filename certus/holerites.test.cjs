'use strict';
const test = require('node:test'), assert = require('node:assert/strict'),
  fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');

function loadPure() {
  const context = { window: {}, console, Intl, Date, Set, URL };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'holerites.js'), 'utf8'), context);
  return context.window.CertusHoleritesPure;
}
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');

test('competência: valida, rotula em português e monta o payload exato da API', () => {
  const h = loadPure();
  assert.equal(h.validCompetence('2026-12'), true);
  assert.equal(h.validCompetence('2026-13'), false);
  assert.equal(h.validCompetence('12/2026'), false);
  assert.equal(h.competenceLabel('2026-12'), 'dezembro de 2026');
  assert.equal(h.kindLabel('decimo_terceiro'), '13º salário');
  const payload = h.buildBatchPayload('2026-12', 'mensal', [{ name: 'a.pdf', data_base64: 'JVBERi0=' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(payload)),
    { competence: '2026-12', kind: 'mensal', files: [{ name: 'a.pdf', data_base64: 'JVBERi0=' }] });
  assert.throws(() => h.buildBatchPayload('2026-13', 'mensal', []), /competência/);
  assert.throws(() => h.buildBatchPayload('2026-12', 'x', []), /tipo/);
});

test('arquivos: errado, vazio, grande, duplicado e total são barrados antes de enviar', () => {
  const h = loadPure();
  assert.equal(h.validateFilesMeta([{ name: 'holerite.pdf', size: 1000, type: 'application/pdf' }]).ok, true);
  assert.match(h.validateFilesMeta([{ name: 'foto.jpg', size: 10, type: 'image/jpeg' }]).errors.join(' '), /não é PDF/);
  assert.match(h.validateFilesMeta([{ name: 'a.pdf', size: 0 }]).errors.join(' '), /vazio/);
  assert.match(h.validateFilesMeta([{ name: 'a.pdf', size: h.MAX_FILE_BYTES + 1 }]).errors.join(' '), /limite/);
  assert.match(h.validateFilesMeta([
    { name: 'a.pdf', size: 10 }, { name: 'a.pdf', size: 10 },
  ]).errors.join(' '), /duas vezes/);
  assert.match(h.validateFilesMeta([]).errors.join(' '), /pelo menos um PDF/);
  assert.equal(h.isPdfMagic(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])), true);
  assert.equal(h.isPdfMagic(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), false);
});

test('contabilidade: login próprio e empresa no header só para ela', () => {
  const h = loadPure();
  const body = h.accountingLoginBody(' cont@exemplo.com.br ', 'segredo');
  assert.deepEqual(JSON.parse(JSON.stringify(body)),
    { email: 'cont@exemplo.com.br', password: 'segredo' });
  assert.deepEqual(JSON.parse(JSON.stringify(h.companyHeaders('accounting', 'emp-1'))),
    { 'X-Certus-Company-Id': 'emp-1' });
  assert.deepEqual(JSON.parse(JSON.stringify(h.companyHeaders('hr', 'emp-1'))), {});
  assert.deepEqual(JSON.parse(JSON.stringify(h.companyHeaders('accounting', ''))), {});
  const companies = h.normalizeCompanies({ companies: [
    { id: '1', name: 'Empresa Exemplo', slug: 'exemplo', linked_at: '2026-12-01T13:00:00Z' },
    { id: '2', name: 'Outra Exemplo', slug: 'outra', linked_at: null }, { name: 'sem id' },
  ] });
  assert.equal(companies.length, 2);
  assert.equal(companies[0].linked_at, '2026-12-01T13:00:00Z');
  // Limites iguais aos da API
  assert.equal(h.MAX_FILE_BYTES, 10 * 1024 * 1024);
  assert.equal(h.MAX_TOTAL_BYTES, 20 * 1024 * 1024);
  assert.equal(h.MAX_FILES, 200);
  assert.match(h.validateFilesMeta([{ name: 'a.pdf', size: 11 * 1024 * 1024 }]).errors.join(' '), /10,0 MB/);
  assert.match(h.validateFilesMeta([
    { name: 'a.pdf', size: 10 * 1024 * 1024 }, { name: 'b.pdf', size: 10 * 1024 * 1024 },
    { name: 'c.pdf', size: 1024 },
  ]).errors.join(' '), /20,0 MB/);
});

test('publicação: só gestão/RH, nunca sem casado, contabilidade só acompanha', () => {
  const h = loadPure();
  const items = [{ status: 'matched' }, { status: 'unmatched' }, { status: 'discarded' }];
  assert.deepEqual(JSON.parse(JSON.stringify(h.batchSummary(items))),
    { total: 3, matched: 1, unmatched: 1, discarded: 1, published: 0 });
  assert.equal(h.batchSummary([{ status: 'published' }]).published, 1);
  assert.equal(h.canPublish('hr', { status: 'draft' }, items).ok, true);
  assert.match(h.canPublish('hr', { status: 'draft' }, items).reason, /não serão publicados/);
  assert.equal(h.canPublish('manager', { status: 'draft' }, [{ status: 'unmatched' }]).ok, false);
  assert.match(h.canPublish('accounting', { status: 'draft' }, items).reason, /Quem publica é o RH/);
  assert.equal(h.canPublish('supervisor', { status: 'draft' }, items).ok, false);
  // Lote publicado com item casado restante pode publicar de novo; sem casado, não.
  assert.equal(h.canPublish('hr', { status: 'published' }, items).ok, true);
  assert.equal(h.canPublish('hr', { status: 'published' }, [{ status: 'published' }]).ok, false);
});

test('colaborador e painel: estados, nova versão, máscara e contadores', () => {
  const h = loadPure();
  assert.equal(h.payslipState({ status: 'current' }), 'novo');
  assert.equal(h.payslipState({ status: 'current', viewed_at: '2026-12-01T10:00:00Z' }), 'visualizado');
  assert.equal(h.payslipState({ status: 'current', ack_at: '2026-12-01T11:00:00Z' }), 'ciente');
  assert.equal(h.payslipState({ status: 'superseded', ack_at: '2026-12-01T11:00:00Z' }), 'substituido');
  assert.equal(h.isNewVersion({ status: 'current', version: 2 }), true);
  assert.equal(h.isNewVersion({ status: 'current', version: 1 }), false);
  assert.equal(h.isNewVersion({ status: 'superseded', version: 2 }), false);
  assert.equal(h.maskCpfDisplay('12345678901'), '***.456.789-**');
  assert.equal(h.maskCpfDisplay('***.456.789-**'), '***.456.789-**');
  const rows = [
    { state: 'ciente' }, { state: 'visualizado' }, { state: 'pendente' }, { state: 'sem_holerite' },
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(h.panelSummary(rows))),
    { sem_holerite: 1, pendente: 1, visualizado: 1, ciente: 1 });
  assert.deepEqual(JSON.parse(JSON.stringify(
    h.panelSummary(rows, { sem_holerite: 5, pendente: 2, visualizado: 1, ciente: 3 }))),
    { sem_holerite: 5, pendente: 2, visualizado: 1, ciente: 3 });
  assert.match(h.friendlyError(new Error('Failed to fetch')), /Sem conexão/);
  assert.match(h.friendlyError(new Error('The operation was aborted')), /demorou demais/);
});

test('portal: sem modal/picker nativo, só as 6 cores, menu e service worker ligados', () => {
  const js = read('holerites.js'), css = read('holerites.css'),
    operacao = read('operacao-schedules-v2.js'), index = read('index.html'), sw = read('service-worker.js');
  assert.doesNotMatch(js, /<select|type="date"|type="month"|window\.alert|window\.confirm|window\.prompt|showModal/);
  const colors = new Set([...css.matchAll(/#[0-9A-Fa-f]{6}/g)].map(m => m[0].toUpperCase()));
  assert.deepEqual([...colors].sort(),
    ['#191316', '#343137', '#7B0636', '#C77B9C', '#F6F5F6', '#FFFFFF']);
  assert.match(css, /data-view="holerites"/);
  assert.match(css, /data-view="myPayslips"/);
  assert.match(operacao, /holerites:'Holerites',myPayslips:'Meus holerites'/);
  assert.match(operacao, /function bind\(\)\{bindHolerites\(\);/); // sem isto a tela fica em 'Carregando holerites…'
  assert.match(index, /holerites=20261224-v4/);
  assert.match(operacao, /user\.role==='accounting'\?\['holerites'\]|accounting.*holerites/);
  assert.match(operacao, /Sou da contabilidade/);
  assert.match(operacao, /\/api\/accounting\/login/);
  assert.match(operacao, /\/api\/accounting\/logout/);
  assert.match(operacao, /\/api\/accounting\/me/);
  assert.match(operacao, /\/api\/accounting\/initial-password/);
  assert.doesNotMatch(js, /company_id=|account_type/);
  assert.match(js, /X-Certus-Company-Id/);
  assert.match(js, /\/api\/payslips\/employees/);
  assert.doesNotMatch(js, /request\('\/api\/employees/);
  assert.match(index, /holerites\.js\?v=holerites-20261224-v6/);
  assert.match(index, /holerites\.css\?v=holerites-20261224-v5/);
  assert.match(index, /company-documents\.js\?v=company-documents-20261224-v6/);
  assert.match(sw, /certus-static-v215-contabilidade-holerite-20261224-v3/);
  assert.match(sw, /holerites\.js\?v=holerites-20261224-v6/);
  assert.match(sw, /holerites\.css\?v=holerites-20261224-v5/);
  assert.match(sw, /company-documents\.js\?v=company-documents-20261224-v6/);
});

test('espelhos por período: contrato da API (competence, available x awaiting_closure)', () => {
  const h = loadPure();
  // Seletor consulta ?competence=AAAA-MM; sem competence, lista padrão.
  assert.equal(h.mirrorsPath('emp 1'), '/api/accounting/companies/emp%201/mirrors');
  assert.equal(h.mirrorsPath('emp-1', '2026-12'),
    '/api/accounting/companies/emp-1/mirrors?competence=2026-12');
  assert.equal(h.mirrorsPeriodPath('emp-1', '2026-12'),
    '/api/accounting/companies/emp-1/mirrors?competence=2026-12');
  assert.equal(h.mirrorsDownloadPath('emp-1', '2026-11'),
    '/api/accounting/companies/emp-1/mirrors/2026-11/download');
  // Resposta real {mirrors:[...]} com status/status_label/message/contagens.
  const rows = h.normalizeMirrors({ mirrors: [
    { competence: '2026-11', status: 'available', status_label: 'Disponível', available: true,
      message: 'Espelho fechado disponível para consulta e download.',
      closed_at: '2026-12-05T13:00:00Z', employees_total: 2, employees_closed: 2, employees_pending: 0,
      employees: [{ employee_id: 'e1', employee_name: 'Pessoa Exemplo', employee_status: 'active' }] },
    { competence: '2026-12', status: 'awaiting_closure', status_label: 'Aguardando fechamento',
      available: false, reason: 'partially_closed',
      message: 'O ponto deste período ainda não foi fechado para todos os colaboradores.',
      closed_at: null, employees_total: 3, employees_closed: 1, employees_pending: 2,
      employees: [{ employee_id: 'e9', employee_name: 'Não Expõe' }] },
    { competence: 'lixo', status: 'available' },
  ] });
  assert.deepEqual(rows.map(r => [r.competence, r.status, r.status_label]),
    [['2026-12', 'awaiting_closure', 'Aguardando fechamento'], ['2026-11', 'available', 'Disponível']]);
  assert.equal(rows[1].available, true);
  assert.equal(rows[1].employees[0].employee_name, 'Pessoa Exemplo');
  // Aguardando: message da API preservada, pendentes, nenhum colaborador/download.
  assert.equal(rows[0].available, false);
  assert.match(rows[0].message, /ainda não foi fechado/);
  assert.equal(rows[0].employees_pending, 2);
  assert.equal(rows[0].employees.length, 0);
  assert.equal(rows[0].closed_at, null);
  // Consulta de um período e ausência = aguardando (nunca libera por ausência).
  const consulted = h.normalizeMirrorPeriod({ mirrors: [{
    competence: '2026-12', status: 'awaiting_closure', status_label: 'Aguardando fechamento',
    message: 'Aguardando o fechamento da empresa.', employees_total: 2, employees_closed: 0,
    employees_pending: 2, employees: [],
  }] }, '2026-12');
  assert.equal(consulted.status, 'awaiting_closure');
  assert.equal(consulted.message, 'Aguardando o fechamento da empresa.');
  assert.equal(h.normalizeMirrorPeriod({ mirrors: [] }, '2026-12').status, 'awaiting_closure');
  assert.equal(h.normalizeMirrorPeriod(null, '2026-12').status_label, 'Aguardando fechamento');
  const js = read('holerites.js');
  assert.match(js, /\['espelhos', 'Espelhos de ponto'\]/);
  assert.match(js, /pick-mirror-competence/);
  // Seletor consulta competence; lista sem query só para os outros períodos.
  assert.match(js, /mirrorsPath\(state\.company\.id, competence\)/);
  assert.match(js, /mirrorsPath\(state\.company\.id\)/);
  assert.doesNotMatch(js, /mirrors\/' \+ encodeURIComponent\(competence\)(?! \+ '\/download')/);
  // Download (equipe e individual) só com status available; chip/message da API.
  assert.match(js, /const available = m\.status === 'available'/);
  assert.match(js, /esc\(m\.status_label\)/);
  assert.match(js, /esc\(m\.message\)/);
  assert.match(js, /if \(isAccounting\) defs\.push\(\['espelhos'/);
});

test('pré-visualização: conferir sem baixar, na conferência, no envio e no colaborador', () => {
  const js = read('holerites.js'), css = read('holerites.css');
  // Modal próprio com iframe blob (CSP frame-src blob:), baixar separado.
  assert.match(js, /function pdfPreviewModal/);
  assert.match(js, /hol-pdf-frame/);
  assert.match(js, /URL\.createObjectURL/);
  assert.match(js, />Baixar PDF<\/a>/);
  assert.match(js, /Abrir em nova aba/);
  assert.match(css, /\.hol-modal-wide/);
  assert.match(css, /\.hol-pdf-frame\{[^}]*height:min\(62dvh/);
  // Conferência/associação: Visualizar PDF por item, antes de publicar.
  assert.match(js, /data-preview-item/);
  assert.match(js, /previewItem/);
  assert.match(js, /visualizar não baixa o arquivo/);
  // Antes de enviar: Visualizar o arquivo local escolhido.
  assert.match(js, /data-preview-file/);
  assert.match(js, /previewLocalFile/);
  // Colaborador: Visualizar separado de Baixar; nada de "Abrir / baixar".
  assert.match(js, /data-view-pdf/);
  assert.match(js, /data-download-pdf/);
  assert.match(js, />Visualizar<\/button>/);
  assert.match(js, />Baixar<\/button>/);
  assert.doesNotMatch(js, /Abrir \/ baixar PDF/);
  assert.match(js, /você está só visualizando, nada foi baixado/);
  // Visualização pede preview=1 (auditoria), download não.
  assert.match(js, /downloadPdf\(id, \{ preview: true \}\)/);
  assert.match(js, /opts\.preview \? '\?preview=1'/);
});

test('menu colaborador: ícone em todos os itens; gestão/contabilidade conferidos', () => {
  const css = read('holerites.css'), operacao = read('operacao-schedules-v2.js');
  for (const view of ['worker', 'timesheet', 'myPayslips', 'password']) {
    assert.match(css, new RegExp('employee-layout[^}]*data-view="' + view + '"'), 'sem ícone: ' + view);
    assert.match(css, new RegExp('data-view="' + view + '"\]::before\{[^}]*mask-image'), 'sem máscara: ' + view);
  }
  // Gestão (inclui contabilidade, que só vê Holerites) já tinha o ícone.
  assert.match(css, /management-layout>\.side nav button\[data-view="holerites"\]::before/);
  assert.match(operacao, /user\.role==='employee'\?\['worker','timesheet','myPayslips'\]/);
});

test('cadastrar contabilidade: botão grande no topo, aba renomeada, gestão e suporte Master', () => {
  const h = loadPure();
  // Gestão/RH cadastra; suporte Master autorizado também, mesmo fora dos 3 papéis.
  assert.equal(h.canManageAccountingUser({ role: 'company_admin' }), true);
  assert.equal(h.canManageAccountingUser({ role: 'manager' }), true);
  assert.equal(h.canManageAccountingUser({ role: 'hr' }), true);
  assert.equal(h.canManageAccountingUser({ role: 'supervisor', support_session: true }), true);
  assert.equal(h.canManageAccountingUser({ role: 'company_admin', support_session: true }), true);
  // Sem autorização: supervisor comum, colaborador e a própria contabilidade não cadastram.
  assert.equal(h.canManageAccountingUser({ role: 'supervisor' }), false);
  assert.equal(h.canManageAccountingUser({ role: 'employee', support_session: true }), false);
  assert.equal(h.canManageAccountingUser({ role: 'accounting', support_session: true }), false);
  assert.equal(h.canManageAccountingUser(null), false);

  const js = read('holerites.js'), css = read('holerites.css'), operacao = read('operacao-schedules-v2.js');
  // Aba renomeada (não é mais só "Contabilidade") e botão grande no topo da tela.
  assert.match(js, /\['contabilidade', 'Cadastrar contabilidade'\]/);
  assert.doesNotMatch(js, /\['contabilidade', 'Contabilidade'\]/);
  assert.match(js, /class="hol-cta-accounting" data-act="open-accounting"/);
  assert.match(js, /hol-cta-title">Cadastrar contabilidade</);
  assert.match(js, /companyBanner\(\) \+ accountingCta\(\) \+ tabs\(\)/);
  assert.match(js, /'open-accounting':/);
  assert.match(js, /state\.tab = 'contabilidade'/);
  // Formulário de associação existente, com o mesmo nome que o Fábio procura.
  assert.match(js, /<h3>Cadastrar contabilidade<\/h3>/);
  assert.match(js, /id="hol-accounting-form"/);
  assert.match(js, /\/api\/accounting\/users/);
  // Resposta da associação: message da API mostrada em todos os link_state.
  for (const link_state of ['created', 'linked', 'already_active', 'reactivated']) {
    const fb = h.accountingLinkFeedback({ link_state, message: 'Mensagem da API (' + link_state + ').' });
    assert.equal(fb.link_state, link_state);
    assert.equal(fb.message, 'Mensagem da API (' + link_state + ').');
    // Sem message, texto equivalente pelo link_state (nunca genérico errado).
    assert.ok(h.accountingLinkFeedback({ link_state }).message.length > 20);
  }
  assert.match(h.accountingLinkFeedback({ link_state: 'already_active' }).message, /já estava associada/);
  assert.match(h.accountingLinkFeedback({ link_state: 'reactivated' }).message, /foi reativado/);
  assert.equal(h.accountingLinkFeedback({ created_account: true }).link_state, 'created');
  assert.match(js, /const feedback = accountingLinkFeedback\(d\)/);
  assert.match(js, /esc\(feedback\.message\)/);
  assert.match(js, /say\(feedback\.message\)/);
  assert.match(css, /\.hol-cta-accounting\{[^}]*border-left:3px solid #7B0636[^}]*background:#fff/);
  // Menu Holerites visível para gestão e sessão suporte; guarda da tela idem.
  assert.match(operacao, /\['company_admin','manager','hr'\]\.includes\(user\.role\)\|\|user\.support_session===true\)\?\['holerites'\]/);
  assert.match(operacao, /v==='holerites'&&!\[.*'accounting'\]\.includes\(user\.role\)&&user\.support_session!==true/);
});

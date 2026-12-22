/* Testes locais do Portal do Parceiro + área Parceiros do Master.
   Rodar: node --test certus/partner-portal.test.cjs (a partir da raiz do repo)
   Sem rede: a API é substituída por respostas fictícias. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/* Stubs mínimos de navegador para carregar os módulos no Node. */
global.window = global;
global.location = {hostname: 'localhost', protocol: 'http:', search: ''};
global.sessionStorage = {getItem: () => null, setItem() {}, removeItem() {}};
global.document = {
  querySelector: () => ({innerHTML: '', addEventListener() {}, querySelector: () => null}),
  querySelectorAll: () => [],
};
global.CSS = {escape: s => String(s)};

const partner = require('./partner.js');
const master = require('./master-partners.js');

test('regra em português simples: 20% única, teto R$ 50, até 5 dias úteis', () => {
  const text = partner.ruleText({model: 'percent_with_cap', percent: 20, cap_amount: 50, payout_business_days: 5});
  assert.match(text, /comissão única de 20% sobre a primeira mensalidade paga/);
  assert.match(text, /limitada a R\$\s?50,00 por empresa/);
  assert.match(text, /primeiro mês gratuito/);
  assert.match(text, /até 5 dias úteis/);
});

test('regra só sistema gratuito não mostra valor zerado', () => {
  const text = partner.ruleText({model: 'free_system_only'});
  assert.match(text, /sistema Certus gratuito/);
  assert.doesNotMatch(text, /R\$/);
});

test('texto da regra vindo do servidor tem prioridade', () => {
  assert.equal(partner.ruleText({rule_text: 'Regra própria do parceiro.'}), 'Regra própria do parceiro.');
});

test('dinheiro formatado em real e ausência vira traço', () => {
  assert.match(partner.money(50), /R\$\s?50,00/);
  assert.equal(partner.money(null), '—');
  assert.equal(master.money(undefined), '—');
});

test('esc neutraliza HTML vindo da API', () => {
  assert.equal(partner.esc('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
});

test('cadastro no Master nasce com a regra decidida (20% / R$ 50 / 5 dias / 40%)', () => {
  const f = new Map([['model', 'percent_with_cap'], ['percent', '20'], ['cap_amount', '50'],
    ['fixed_amount', ''], ['payout_business_days', '5'], ['referral_discount_percent', '40']]);
  const rule = master.readRule({get: k => f.get(k), has: k => k === 'free_system'});
  assert.deepEqual(rule, {model: 'percent_with_cap', percent: 20, cap_amount: 50, fixed_amount: null,
    basis: 'first_paid_monthly_fee', recurrence: 'one_time', payout_business_days: 5,
    referral_discount_percent: 40, free_system: true});
});

test('código de dois fatores: só 6 dígitos', () => {
  assert.equal(master.validCode('123456'), true);
  assert.equal(master.validCode('12345'), false);
  assert.equal(master.validCode('abcdef'), false);
});

const fakeApi = routes => async path => {
  for (const [prefix, data] of Object.entries(routes)) if (path.startsWith(prefix)) return data;
  throw new Error('rota inesperada: ' + path);
};

test('Master: lista mostra parceiro, status e comissão a pagar', async () => {
  const html = await master.load({tabIndex: 0, apiGet: fakeApi({'/api/master/partners': {items: [
    {id: 'p1', name: 'Consultoria Exemplo RH', contact_name: 'Parceiro Exemplo', type: 'hr_consultant',
     city: 'Cidade Exemplo', uf: 'SP', status: 'active', referrals: 7, active_clients: 3,
     commission_payable: 50, commission_paid: 120, referral_code: 'CERTUS-EXEMPLO'}]}})});
  assert.match(html, /Consultoria Exemplo RH/);
  assert.match(html, /Consultor de RH/);
  assert.match(html, /R\$\s?50,00/);
  assert.match(html, /CERTUS-EXEMPLO/);
});

test('Master: fila de comissões exige 2FA para marcar paga', async () => {
  const html = await master.load({tabIndex: 1, apiGet: fakeApi({'/api/master/partners/commissions/queue': {
    total_payable: 50, items: [{id: 'c1', partner_name: 'Parceiro Exemplo', company_name: 'Empresa Exemplo A',
      amount: 50, released_at: '2026-12-18T10:00:00-03:00', due_at: '2026-12-28T10:00:00-03:00',
      pix_key_masked: 'par***@exemplo.com.br'}]}})});
  assert.match(html, /Total a pagar/);
  assert.match(html, /Marcar como paga/);
  assert.match(html, /name="code"[^>]*pattern="\[0-9\]\{6\}"/);
  assert.match(html, /não paga duas vezes/);
});

test('Master: novo parceiro traz a regra padrão escrita', async () => {
  const html = await master.load({tabIndex: 2, apiGet: fakeApi({})});
  assert.match(html, /comissão <b>única<\/b> de <b>20%<\/b>/);
  assert.match(html, /teto de <b>R\$ 50<\/b>/);
  assert.match(html, /40%/);
});

test('visual: só as seis cores oficiais nos arquivos novos', () => {
  const allowed = new Set(['#7b0636', '#191316', '#343137', '#c77b9c', '#f6f5f6', '#ffffff']);
  for (const file of ['partner.html', 'partner.css', 'partner.js', 'master-partners.css', 'master-partners.js']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const hex of text.match(/#[0-9a-fA-F]{6}\b/g) || []) {
      assert.ok(allowed.has(hex.toLowerCase()), `${file} usa cor fora do padrão: ${hex}`);
    }
  }
});

test('nenhum nome de cliente real nos arquivos novos (só fictício)', () => {
  const banned = ['MaxClean', 'The Goods', 'Lomba', 'Ana Lídia', 'Natanael', 'Eliabe', 'Tá Na Hora', 'Tainá'];
  for (const file of ['partner.html', 'partner.css', 'partner.js', 'master-partners.css', 'master-partners.js']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const name of banned) assert.ok(!text.includes(name), `${file} contém "${name}"`);
  }
});

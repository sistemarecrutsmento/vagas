/* Testes locais do Portal do Parceiro + área Parceiros do Master.
   Rodar: node --test certus/partner-portal.test.cjs (a partir da raiz do repo)
   Sem rede. Fixtures no formato REAL da API (partner-routes.js): centavos,
   display_name/state, predicted|released|held|paid, generated|signed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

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

test('regra do servidor tem prioridade; fallback monta 20%/teto R$ 50/5 dias', () => {
  assert.equal(partner.ruleText(null, 'Regra própria.'), 'Regra própria.');
  const text = partner.ruleText({commission_model:'percent_capped', commission_percent:20,
    commission_cap_cents:5000, free_system:true});
  assert.match(text, /comissão única de 20% sobre a primeira mensalidade paga/);
  assert.match(text, /limitada a R\$\s?50,00 por empresa/);
  assert.match(text, /até 5 dias úteis/);
});

test('regra só sistema gratuito não mostra valor zerado', () => {
  const text = partner.ruleText({commission_model:'none', free_system:true});
  assert.match(text, /sistema Certus gratuito/);
  assert.doesNotMatch(text, /R\$/);
});

test('centavos viram real (API manda *_cents)', () => {
  assert.match(partner.moneyCents(5000), /R\$\s?50,00/);
  assert.match(partner.moneyCents(3960), /R\$\s?39,60/);
  assert.equal(partner.moneyCents(null), '—');
  assert.equal(master.money(undefined), '—');
});

test('link de indicação aponta para a página publicada, não para o 404', () => {
  assert.equal(partner.referralLink('CERTUS-ABC234'),
    'https://vagasio.com.br/certus/cadastro.html?parceiro=CERTUS-ABC234');
  assert.equal(master.referralLink('CERTUS-ABC234'), partner.referralLink('CERTUS-ABC234'));
});

test('movimentações da auditoria viram português, sem código interno', () => {
  assert.equal(partner.movementLabel({action:'partner.commission.paid'}), 'Comissão marcada como paga');
  assert.doesNotMatch(partner.movementLabel({action:'partner.x.y'}), /partner\./);
});

test('filtro de indicações funciona no front (API não filtra)', () => {
  const items = [{company_name:'Empresa Exemplo A', status:'trial'},
                 {company_name:'Outra Exemplo', status:'active_client'}];
  assert.equal(partner.filterReferrals(items, {q:'exemplo a', status:''}).length, 1);
  assert.equal(partner.filterReferrals(items, {q:'', status:'trial'}).length, 1);
  assert.equal(partner.filterReferrals(items, {q:'zzz', status:''}).length, 0);
});

test('esc neutraliza HTML vindo da API', () => {
  assert.equal(partner.esc('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
});

test('cadastro no Master: teto nasce R$ 50 preenchido (não sem teto)', () => {
  const html = master.ruleFields();
  assert.match(html, /name="cap_amount"[^>]*value="50"/);
  const f = new Map([['model','percent_capped'],['percent','20'],['cap_amount','50'],
    ['fixed_amount',''],['referral_discount_percent','40']]);
  const rule = master.readRule({get:k=>f.get(k), has:k=>k==='free_system'});
  assert.deepEqual(rule, {commission_model:'percent_capped', commission_percent:20,
    commission_cap_cents:5000, commission_fixed_cents:null, discount_percent:40,
    first_month_free:true, free_system:true});
  assert.equal(master.validateRuleInput(rule), '');
  assert.match(master.validateRuleInput({...rule, commission_percent:0}), /percentual/);
  assert.match(master.validateRuleInput({commission_model:'fixed', commission_fixed_cents:null}), /valor fixo/);
});

test('código de dois fatores: só 6 dígitos', () => {
  assert.equal(master.validCode('123456'), true);
  assert.equal(master.validCode('12345'), false);
});

const fakeApi = routes => async path => {
  for (const [prefix, data] of Object.entries(routes)) if (path.startsWith(prefix)) return data;
  throw new Error('rota inesperada: ' + path);
};

test('Master: lista no formato real (display_name/partner_type/state/centavos)', async () => {
  const html = await master.load({tabIndex:0, apiGet: fakeApi({'/api/master/partners': {items: [
    {id:'p1', display_name:'Consultoria Exemplo RH', contact_name:'Parceiro Exemplo',
     partner_type:'rh_consultant', city:'Cidade Exemplo', state:'SP', status:'active',
     referrals:7, active_clients:3, payable_cents:5000, paid_cents:12000,
     referral_code:'CERTUS-EXEMPLO'}]}})});
  assert.match(html, /Consultoria Exemplo RH/);
  assert.match(html, /Consultor de RH/);
  assert.match(html, /Cidade Exemplo\/SP/);
  assert.match(html, /R\$\s?50,00/);
  assert.match(html, /R\$\s?120,00/);
});

test('Master: fila separa liberada (paga com 2FA) de segurada (liberar de volta)', async () => {
  const html = await master.load({tabIndex:1, apiGet: fakeApi({'/api/master/partners/commissions/queue': {
    total_cents:5000, items: [
      {id:'c1', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo A', status:'released',
       amount_cents:5000, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo', contract_status:'signed'},
      {id:'c2', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo B', status:'held',
       amount_cents:3960, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', held_reason:'Conferir contrato', contract_status:'generated'}]}})});
  assert.match(html, /Total a pagar \(liberadas\)/);
  assert.match(html, /Marcar como paga/);
  assert.match(html, /name="code"[^>]*pattern="\[0-9\]\{6\}"/);
  assert.match(html, /Segurada/);
  assert.match(html, /Liberar de volta/);
  assert.match(html, /Contrato não assinado/);
  assert.doesNotMatch(html, /parceiro@exemplo\.com\.br/); // Pix mascarado na fila
  assert.equal((html.match(/data-commission-pay=/g) || []).length, 1); // segurada não tem form de pagar
});

test('Master: novo parceiro traz regra padrão e avisa da senha temporária na tela', async () => {
  const html = await master.load({tabIndex:2, apiGet: fakeApi({})});
  assert.match(html, /comissão <b>única<\/b> de <b>20%<\/b>/);
  assert.match(html, /teto de <b>R\$ 50<\/b>/);
  assert.match(html, /senha temporária/);
  assert.doesNotMatch(html, /value="suspended"/); // API ignorava e virava pendente
});

test('visual: só as seis cores oficiais nos arquivos do portal', () => {
  const allowed = new Set(['#7b0636','#191316','#343137','#c77b9c','#f6f5f6','#ffffff']);
  for (const file of ['partner.html','partner.css','partner.js','master-partners.css','master-partners.js','cadastro.html','cadastro.js']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const hex of text.match(/#[0-9a-fA-F]{6}\b/g) || []) {
      assert.ok(allowed.has(hex.toLowerCase()), `${file} usa cor fora do padrão: ${hex}`);
    }
  }
});

test('nenhum nome de cliente real nos arquivos do portal (só fictício)', () => {
  const banned = ['MaxClean','The Goods','Lomba','Ana Lídia','Natanael','Eliabe','Tá Na Hora','Tainá'];
  for (const file of ['partner.html','partner.css','partner.js','master-partners.css','master-partners.js','cadastro.html','cadastro.js']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const name of banned) assert.ok(!text.includes(name), `${file} contém "${name}"`);
  }
});

test('cache: shells apontam para a mesma versão v3', () => {
  for (const file of ['partner.html','master.html','cadastro.html']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.match(text, /partner-portal-20261222-v3/, file);
    assert.doesNotMatch(text, /partner-portal-20261222-v[12]/, file);
  }
});

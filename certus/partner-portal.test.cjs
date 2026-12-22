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
  assert.match(html, /Contrato: Aguardando assinatura/);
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

test('cache: shells apontam para a mesma versão v4', () => {
  for (const file of ['partner.html','master.html','cadastro.html']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.match(text, /partner-portal-20261222-v4/, file);
    assert.doesNotMatch(text, /partner-portal-20261222-v[123]/, file);
  }
});

/* ---- v4: falhas reais cobradas pelo Fábio (22/12) ---- */
test('v4: pending_signature e todo enum da API viram português, nunca código cru', () => {
  assert.equal(master.contractLabel('pending_signature'), 'Aguardando assinatura');
  assert.equal(partner.label(partner.CONTRACT_STATUS, 'pending_signature'), 'Aguardando assinatura');
  for (const s of ['generated','signed','superseded','not_generated'])
    assert.doesNotMatch(master.contractLabel(s), /_/);
  for (const s of ['active','pending_contract','suspended','ended'])
    assert.doesNotMatch(master.label(master.STATUS, s), /_/);
  for (const s of ['awaiting_approval','received','in_conversation','trial','active_client','not_closed','cancelled','conflict','expired'])
    assert.doesNotMatch(master.label(master.REFERRAL_STATUS, s), /_/);
  for (const s of ['predicted','forecast','released','held','paid','cancelled'])
    assert.doesNotMatch(partner.label(partner.COMMISSION_STATUS, s), /_/);
  assert.equal(master.label(master.STATUS, 'status_novo_da_api'), 'Situação a confirmar');
  assert.equal(partner.label(partner.CONTRACT_STATUS, 'xyz'), 'Situação a confirmar');
});

const detailApi = () => fakeApi({
  '/api/master/overview': {items: [{id:'empresa-1', name:'Empresa Exemplo Cliente'}]},
  '/api/master/partners/p1/audit': {items: [
    {created_at:'2026-12-22T10:00:00-03:00', action:'partner.password.reset_by_master', actor_type:'master', details:{}}]},
  '/api/master/partners/p1': {
    partner: {id:'p1', display_name:'Consultoria Exemplo RH', contact_name:'Parceiro Exemplo',
      partner_type:'rh_consultant', city:'Cidade Exemplo', state:'SP', status:'pending_contract',
      email:'parceiro@exemplo.com.br', whatsapp:'11999990000', referral_code:'CERTUS-EXEMPLO',
      referral_link:'https://certusbyvagasio.com.br/cadastro?parceiro=CERTUS-EXEMPLO',
      contract_status:'pending_signature', pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo',
      rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
            discount_percent:40, free_system:true}},
    contract: {status:'pending_signature', version:2, signed_at:null},
    referrals: [{id:'r1', company_name:'Empresa Exemplo A', city:'Cidade Exemplo',
      created_at:'2026-12-01T10:00:00-03:00', origin:'master', status:'trial',
      plan_name:'Premium', commission_cents:3960, commission_status:'forecast'}],
    commissions: [{id:'c1', company_name:'Empresa Exemplo A', amount_cents:3960, status:'predicted'}],
    audit: [{created_at:'2026-12-22T10:00:00-03:00', action:'partner.created', actor_type:'master', details:{}}]
  }
});

test('v4: ficha mostra tudo visível (reset fora de details, editar e-mail, registrar indicação, contrato)', async () => {
  const html = await master.loadDetail(detailApi(), 'p1');
  assert.match(html, /Contrato: <b>Aguardando assinatura · versão 2<\/b>/);
  assert.doesNotMatch(html, /pending_signature/);
  assert.doesNotMatch(html, /certusbyvagasio\.com\.br\/cadastro/);
  assert.match(html, /https:\/\/vagasio\.com\.br\/certus\/cadastro\.html\?parceiro=CERTUS-EXEMPLO/);
  assert.match(html, /E-mail de acesso ao portal: <b>parceiro@exemplo\.com\.br<\/b>/);
  // botão de redefinir senha visível, fora de <details>
  const resetAt = html.indexOf('data-partner-reset');
  assert.ok(resetAt > 0);
  assert.ok(!html.slice(0, resetAt).endsWith('</summary>'));
  assert.doesNotMatch(html.slice(Math.max(0, resetAt - 400), resetAt), /<details[^>]*>\s*<summary>[^<]*Redefinir/);
  assert.match(html, /Redefinir senha — gerar temporária nova/);
  assert.match(html, /id="partner-edit-form"/);
  assert.match(html, /Editar e-mail de acesso e dados/);
  assert.match(html, /id="partner-referral-form"/);
  assert.match(html, /Registrar indicação deste parceiro/);
  assert.match(html, /Empresa Exemplo Cliente/); // empresa cadastrada no select
  assert.match(html, /name="company_name"/);
  assert.match(html, /comissão prevista/);
  assert.match(html, /data-contract-download="p1"/);
  assert.match(html, /Anexar contrato assinado/);
  assert.match(html, /Alterar regra de comissão/);
  assert.match(html, /Suspender parceiro/);
  assert.match(html, /Registro pela Certus/); // origem traduzida
  assert.match(html, /Prevista/); // forecast traduzido na indicação
  assert.match(html, /Parceria criada/); // auditoria traduzida
  assert.doesNotMatch(html, /partner\.created|actor|forecast|trial</);
  assert.match(html, /data-label="Empresa"/); // tabela em cartões no celular
});

test('v4: registrar indicação chama POST /partners/:id/referrals e cai para rota existente no 404', async () => {
  assert.deepEqual(master.buildReferralPayload({companyId:'empresa-1'}), {company_id:'empresa-1'});
  assert.deepEqual(master.buildReferralPayload({companyName:' Empresa X ', city:'Cidade'}),
    {company_name:'Empresa X', city:'Cidade'});
  assert.equal(master.buildReferralPayload({}), null);

  const calls = [];
  await master.registerReferral(async (path, method, body) => { calls.push([path, method, body]); return {ok:true}; },
    'p1', 'CERTUS-EXEMPLO', {company_id:'empresa-1'});
  assert.deepEqual(calls, [['/api/master/partners/p1/referrals', 'POST', {company_id:'empresa-1'}]]);

  const calls2 = [];
  await master.registerReferral(async (path, method, body) => {
    calls2.push([path, body]);
    if (path.endsWith('/referrals')) throw Error('Falha ao salvar (404).');
    return {linked:{id:'r1'}};
  }, 'p1', 'CERTUS-EXEMPLO', {company_id:'empresa-1'});
  assert.deepEqual(calls2[1], ['/api/master/partners/referrals/link',
    {code:'CERTUS-EXEMPLO', company_id:'empresa-1', origin:'master'}]);

  await assert.rejects(
    master.registerReferral(async () => { throw Error('Falha ao salvar (404).'); },
      'p1', 'CERTUS-EXEMPLO', {company_name:'Empresa Nova'}),
    /ainda não está disponível/);
});

test('v4: fila segurar/liberar/pagar pedem 2FA (API exige code nos três)', async () => {
  const html = await master.load({tabIndex:1, apiGet: fakeApi({'/api/master/partners/commissions/queue': {
    total_cents:5000, items: [
      {id:'c1', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo A', status:'released',
       amount_cents:5000, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', contract_status:'pending_signature'},
      {id:'c2', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo B', status:'held',
       amount_cents:3960, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', held_reason:'Conferir contrato', contract_status:'signed'}]}})});
  assert.match(html, /data-commission-hold="c1"/);
  assert.match(html, /data-commission-release="c2"/);
  assert.equal((html.match(/name="code"/g) || []).length, 3); // pagar + segurar + liberar
  assert.match(html, /Contrato: Aguardando assinatura/);
  assert.doesNotMatch(html, /pending_signature/);
  assert.match(html, /data-label="Parceiro"/);
});

test('v4: cache v4 nos shells e service worker novo que assume e recarrega', () => {
  for (const file of ['partner.html','master.html','cadastro.html']) {
    const text = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.match(text, /partner-portal-20261222-v4/, file);
    assert.doesNotMatch(text, /partner-portal-20261222-v3/, file);
  }
  const sw = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
  assert.match(sw, /certus-static-v188-parceiros-20261222-v4/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /\.navigate\(c\.url\)/);
  assert.match(sw, /partner\.js\?v=partner-portal-20261222-v4/);
  assert.match(sw, /master-partners\.js\?v=partner-portal-20261222-v4/);
  assert.doesNotMatch(sw, /partner-portal-20261222-v3/);
});

test('v4: tabelas viram cartões no celular (Master e parceiro)', () => {
  const masterCss = fs.readFileSync(path.join(__dirname, 'master-partners.css'), 'utf8');
  const partnerCss = fs.readFileSync(path.join(__dirname, 'partner.css'), 'utf8');
  assert.match(masterCss, /@media\(max-width:760px\)[\s\S]*\.partners-table thead\{display:none\}/);
  assert.match(masterCss, /content:attr\(data-label\)/);
  assert.match(partnerCss, /content:attr\(data-label\)/);
});

test('v4: Pix do parceiro pede senha atual e manda current_password', () => {
  const js = fs.readFileSync(path.join(__dirname, 'partner.js'), 'utf8');
  assert.match(js, /name="current_password" type="password"/);
  assert.match(js, /current_password: currentPassword/);
  assert.match(js, /'Current password is incorrect':'A senha atual não confere/);
});

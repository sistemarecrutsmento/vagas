/* Testes locais do Portal do Parceiro + área Parceiros do Master.
   Rodar: node --test certus/partner-portal.test.cjs (a partir de portal/)
   Sem rede. Fixtures no formato da API: centavos, display_name/state,
   predicted|released|held|paid, contrato generated|accepted|signed|superseded
   com certus_signature_status pending|sealed|pending_manual|null.
   cadastro.html/js podem não estar na cópia local: entram só se existirem. */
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
  addEventListener() {},
};
const existing = files => files.filter(f => fs.existsSync(path.join(__dirname, f)));
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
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
      {id:'c1', partner_id:'p1', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo A', status:'released',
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
  assert.match(html, /Contrato: Aguardando aceite do parceiro/);
  assert.doesNotMatch(html, /parceiro@exemplo\.com\.br/); // Pix mascarado na fila
  assert.equal((html.match(/data-commission-pay=/g) || []).length, 1); // segurada não tem form de pagar
  assert.equal((html.match(/data-pix-reveal=/g) || []).length, 1); // revelar Pix completa (2FA) só na liberada
  assert.match(html, /Ver Pix completa \(2FA\)/);
  assert.match(html, /data-pix-partner="p1"/); // reveal é por parceiro, não pela comissão
});

test('Master: novo parceiro traz regra padrão e avisa da senha temporária na tela', async () => {
  const html = await master.load({tabIndex:2, apiGet: fakeApi({})});
  assert.match(html, /comissão <b>única<\/b> de <b>20%<\/b>/);
  assert.match(html, /teto de <b>R\$ 50<\/b>/);
  assert.match(html, /senha temporária/);
  assert.match(html, /Código de dois fatores para criar o parceiro/);
  assert.match(html, /name="code"[^>]*pattern="\[0-9\]\{6\}"/);
  assert.doesNotMatch(html, /value="suspended"/); // API ignorava e virava pendente
});

test('visual: só as seis cores oficiais nos arquivos do portal', () => {
  const allowed = new Set(['#7b0636','#191316','#343137','#c77b9c','#f6f5f6','#ffffff']);
  for (const file of existing(['partner.html','partner.css','partner.js','master-partners.css','master-partners.js','cadastro.html','cadastro.js'])) {
    const text = read(file);
    for (const hex of text.match(/#[0-9a-fA-F]{6}\b/g) || []) {
      assert.ok(allowed.has(hex.toLowerCase()), `${file} usa cor fora do padrão: ${hex}`);
    }
  }
});

test('nenhum nome de cliente real nos arquivos do portal (só fictício)', () => {
  const banned = ['MaxClean','The Goods','Lomba','Ana Lídia','Natanael','Eliabe','Tá Na Hora','Tainá'];
  for (const file of existing(['partner.html','partner.css','partner.js','master-partners.css','master-partners.js','cadastro.html','cadastro.js'])) {
    const text = read(file);
    for (const name of banned) assert.ok(!text.includes(name), `${file} contém "${name}"`);
  }
});

test('cache: shells partner/master apontam para a mesma versão v7', () => {
  for (const file of ['partner.html','master.html','cadastro.html']) {
    const text = read(file);
    assert.match(text, /partner-portal-20261222-v7/, file);
    assert.doesNotMatch(text, /partner-portal-20261222-v[123456]/, file);
  }
});

/* ---- v4: falhas reais cobradas pelo Fábio (22/12) ---- */
test('v4: pending_signature e todo enum da API viram português, nunca código cru', () => {
  assert.equal(master.contractLabel('pending_signature'), 'Aguardando assinatura');
  assert.equal(partner.label(partner.CONTRACT_STATUS, 'pending_signature'), 'Aguardando assinatura');
  assert.equal(master.contractLabel('generated'), 'Aguardando aceite do parceiro');
  assert.equal(master.contractLabel('accepted'), 'Aceito pelo parceiro');
  for (const s of ['generated','accepted','signed','superseded','not_generated'])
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
      contract_status:'generated', pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo',
      document_id:'11222333000181', street:'Rua Exemplo', street_number:'100',
      district:'Centro', postal_code:'01001000',
      rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
            discount_percent:40, free_system:true}},
    contract: {id:'ct1', status:'generated', version:2, model_version:2,
      sha256:'a'.repeat(64), signed_at:null, accepted_at:null, accepted_by_email:null,
      certus_signature_status:null, has_signed_pdf:false},
    referrals: [{id:'r1', company_name:'Empresa Exemplo A', city:'Cidade Exemplo',
      created_at:'2026-12-01T10:00:00-03:00', origin:'master', status:'trial',
      plan_name:'Premium', commission_cents:3960, commission_status:'forecast'}],
    commissions: [{id:'c1', company_name:'Empresa Exemplo A', amount_cents:3960, status:'predicted'}],
    audit: [{created_at:'2026-12-22T10:00:00-03:00', action:'partner.created', actor_type:'master', details:{}}]
  }
});

test('v4: ficha mostra tudo visível (reset fora de details, editar e-mail, registrar indicação, contrato)', async () => {
  const html = await master.loadDetail(detailApi(), 'p1');
  assert.match(html, /Contrato: <b>aguardando aceite do parceiro no portal · versão 2 · modelo 2<\/b>/);
  assert.doesNotMatch(html, /pending_signature|pending_manual/);
  assert.doesNotMatch(html, /data-contract-seal/); // sem aceite ainda, sem botão de selo
  assert.match(html, /CNPJ\/CPF: <b>••\.•••\.•••\/••••-81<\/b>/);
  assert.doesNotMatch(html, /11222333000181|11\.222\.333\/0001-81/); // documento nunca completo
  assert.match(html, /Rua Exemplo, 100 · Centro · Cidade Exemplo\/SP · CEP 01001000/);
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
  assert.match(html, /Editar e-mail de acesso e dados do contrato/);
  for (const field of ['document_id','street','street_number','district','postal_code','city','state'])
    assert.match(html, new RegExp('name="' + field + '"'), field);
  assert.match(html, /name="street"[^>]*value="Rua Exemplo"/);
  assert.match(html, /name="document_id"[^>]*placeholder="••\.•••/); // vazio = manter, mascarado
  assert.match(html, /id="partner-referral-form"/);
  assert.match(html, /Código de dois fatores para lançar a indicação/);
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
      {id:'c1', partner_id:'p1', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo A', status:'released',
       amount_cents:5000, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', contract_status:'generated'},
      {id:'c2', partner_name:'Parceiro Exemplo', company_name:'Empresa Exemplo B', status:'held',
       amount_cents:3960, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28',
       pix_key:'parceiro@exemplo.com.br', held_reason:'Conferir contrato', contract_status:'signed'}]}})});
  assert.match(html, /data-commission-hold="c1"/);
  assert.match(html, /data-commission-release="c2"/);
  assert.equal((html.match(/name="code"/g) || []).length, 3); // pagar + segurar + liberar
  assert.match(html, /Contrato: Aguardando aceite do parceiro/);
  assert.doesNotMatch(html, /pending_signature/);
  assert.match(html, /data-label="Parceiro"/);
});

test('v7: cache v7 nos shells e service worker v191/v8 que assume e recarrega', () => {
  for (const file of ['partner.html','master.html']) {
    const text = read(file);
    assert.match(text, /partner-portal-20261222-v7/, file);
    assert.doesNotMatch(text, /partner-portal-20261222-v6/, file);
  }
  const sw = read('service-worker.js');
  assert.match(sw, /certus-static-v191-contrato-parceria-20261222-v8/);
  assert.doesNotMatch(sw, /certus-static-v190/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /\.navigate\(c\.url\)/);
  assert.match(sw, /partner\.css\?v=partner-portal-20261222-v7/);
  assert.match(sw, /partner\.js\?v=partner-portal-20261222-v7/);
  assert.match(sw, /master-partners\.css\?v=partner-portal-20261222-v7/);
  assert.match(sw, /master-partners\.js\?v=partner-portal-20261222-v7/);
  assert.match(sw, /company-documents\.js\?v=company-documents-20261222-v3/);
  assert.match(sw, /master-document-queue\.js\?v=master-document-queue-20261222-v4/);
  assert.doesNotMatch(sw, /partner-portal-20261222-v6/);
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

/* ---- v5: contrato de parceria (aceite no portal + selo SafeID) ---- */
const contractFixture = over => ({id:'ct1', version:2, model_version:2,
  status:'generated', sha256:'a'.repeat(64), signed_at:null, accepted_at:null,
  accepted_by_email:null, certus_signature_status:null, has_signed_pdf:false,
  body_text:'CONTRATO DE PARCERIA (fictício)\nCláusula 1...', ...over});

test('v5 parceiro: estado do contrato em português para cada status/selo', () => {
  assert.equal(partner.contractState(contractFixture()).label, 'Aguardando seu aceite');
  assert.equal(partner.contractState(contractFixture()).canAccept, true);
  assert.match(partner.contractState(contractFixture({status:'accepted',
    certus_signature_status:'not_requested'})).label, /Aceito — aguardando selo da Certus \(SafeID\)/);
  assert.match(partner.contractState(contractFixture({status:'accepted',
    certus_signature_status:'pending_manual'})).label, /fila manual/);
  assert.match(partner.contractState(contractFixture({status:'accepted',
    certus_signature_status:'sealed'})).label, /Aceito e selado/);
  assert.match(partner.contractState(contractFixture({status:'signed',
    certus_signature_status:'sealed'})).label, /Assinado e selado/);
  assert.equal(partner.contractState(contractFixture({status:'superseded'})).canAccept, false);
  for (const c of [contractFixture(), contractFixture({status:'accepted', certus_signature_status:'pending_manual'})])
    assert.doesNotMatch(partner.contractState(c).label + partner.contractState(c).detail,
      /generated|accepted|pending_manual|sealed|pending/);
});

test('parceiro: aceite só com leitura, texto, hash, senha atual E selfie; payload exato', async () => {
  const c = contractFixture();
  const selfie = {base64:'aGVsbG8=', mime:'image/jpeg'};
  assert.equal(partner.SELFIE_MAX_BYTES, 2 * 1024 * 1024);
  assert.equal(partner.buildAcceptPayload(c, false, 'senha-exemplo', selfie, 'Android'), null);
  assert.equal(partner.buildAcceptPayload(c, undefined, 'senha-exemplo', selfie, 'Android'), null);
  assert.equal(partner.buildAcceptPayload(c, true, undefined, selfie, 'Android'), null);
  assert.equal(partner.buildAcceptPayload(c, true, '', selfie, 'Android'), null);
  assert.equal(partner.buildAcceptPayload(c, true, 'senha-exemplo'), null); // sem selfie: API 400
  assert.equal(partner.buildAcceptPayload(c, true, 'senha-exemplo', null, 'Android'), null);
  assert.equal(partner.buildAcceptPayload({...c, body_text:''}, true, 'senha-exemplo', selfie), null);
  assert.equal(partner.buildAcceptPayload({...c, sha256:'xyz'}, true, 'senha-exemplo', selfie), null);
  assert.equal(partner.buildAcceptPayload({...c, status:'accepted'}, true, 'senha-exemplo', selfie), null);
  assert.equal(partner.buildAcceptPayload(c, true, 'senha-exemplo',
    {base64:'aGVsbG8=', mime:'application/pdf'}), null); // tipo inválido: API 415
  const big = 'A'.repeat(Math.ceil((2 * 1024 * 1024 + 3) * 4 / 3));
  assert.equal(partner.buildAcceptPayload(c, true, 'senha-exemplo',
    {base64:big, mime:'image/jpeg'}), null); // > 2 MB: API 413
  assert.match(partner.selfieFileError({type:'image/jpeg', size:2 * 1024 * 1024 + 1}), /limite de 2 MB/);
  assert.match(partner.selfieFileError({type:'application/pdf', size:10}), /JPG, PNG ou WebP/);
  assert.equal(partner.selfieFileError({type:'image/png', size:1000}), '');
  const expected = {accept:true, sha256:'a'.repeat(64), current_password:'senha-exemplo',
    selfie_base64:'aGVsbG8=', selfie_content_type:'image/jpeg', device_model:'Android SM-A155M'};
  assert.deepEqual(partner.buildAcceptPayload(c, true, 'senha-exemplo', selfie, 'Android SM-A155M'),
    expected);
  const calls = [];
  await partner.acceptContract(async (path, method, body) => { calls.push([path, method, body]); return {ok:true}; },
    c, true, 'senha-exemplo', selfie, 'Android SM-A155M');
  assert.deepEqual(calls, [['/api/partner/contract/accept', 'POST', expected]]);
  await assert.rejects(partner.acceptContract(async () => ({ok:true}), c, false, 'senha-exemplo', selfie),
    /Confirme que leu/);
  await assert.rejects(partner.acceptContract(async () => ({ok:true}), c, true, '', selfie),
    /Informe sua senha atual/);
  await assert.rejects(partner.acceptContract(async () => ({ok:true}), c, true, 'senha-exemplo'),
    /Tire a selfie/);
});

test('v5 parceiro: tela Contrato com texto visível, checkbox e botão desabilitado', () => {
  const html = partner.contractHtml(contractFixture());
  assert.match(html, /Aguardando seu aceite/);
  assert.match(html, /Texto completo do contrato/);
  assert.match(html, /CONTRATO DE PARCERIA \(fictício\)/);
  assert.doesNotMatch(html, /id="contract-body"[^>]*hidden/); // texto aberto, não escondido
  assert.match(html, /type="checkbox" id="contract-read"/);
  assert.match(html, /Li o contrato completo acima e aceito/);
  assert.match(html, /Sua senha atual \(para confirmar o aceite\)/);
  assert.match(html, /type="password" id="contract-password" name="current_password"/);
  assert.match(html, /autocomplete="current-password" required/);
  assert.match(html, /id="contract-selfie" accept="image\/jpeg,image\/png,image\/webp" capture="user" required/);
  assert.match(html, /Sua selfie \(obrigatória para aceitar\)/);
  assert.match(html, /id="contract-selfie-preview"/);
  assert.match(html, /até 2 MB/);
  assert.match(html, /Lei nº 14\.063\/2020/);
  assert.match(html, /id="contract-accept-btn" disabled>Li e aceito o contrato</);
  assert.match(html, /Baixar PDF/);
  // resumo das decisões do Fábio
  assert.match(html, /chave Pix cadastrada aqui no portal/);
  assert.match(html, /Premium \(até 30 colaboradores\)\. Equipamento \(tablet\) é à parte/);
  assert.match(html, /desconto do indicado continua por mais 3 meses/);
  assert.match(html, /indicação vale por 90 dias/);
  assert.match(html, /encerrar a parceria com aviso de 15 dias/);
  // hash completo não vai para atributo/campo da tela (sai do objeto da API)
  assert.doesNotMatch(html, new RegExp('a'.repeat(64)));
});

test('v5 parceiro: aceito aguardando selo e selado não mostram aceite de novo', () => {
  const waiting = partner.contractHtml(contractFixture({status:'accepted',
    certus_signature_status:'pending_manual', accepted_at:'2026-12-22T12:00:00-03:00',
    accepted_by_email:'parceiro@exemplo.com.br'}));
  assert.match(waiting, /Aceito — aguardando selo da Certus \(fila manual\)/);
  assert.match(waiting, /parceiro@exemplo\.com\.br/);
  assert.doesNotMatch(waiting, /contract-accept-btn|pending_manual/);
  const sealed = partner.contractHtml(contractFixture({status:'signed',
    certus_signature_status:'sealed', has_signed_pdf:true, signed_at:'2026-12-22T12:05:00-03:00'}));
  assert.match(sealed, /Assinado e selado pela Certus \(e-CNPJ\)/);
  assert.match(sealed, /Baixar PDF assinado\/selado/);
  assert.match(sealed, /data-signed="1"/);
  assert.doesNotMatch(sealed, /contract-accept-btn/);
});

test('v5 parceiro: Pix e documento mascarados; comissão vai para a chave do portal', () => {
  const html = partner.pixCard({pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo'});
  assert.match(html, /•••m\.br/);
  assert.doesNotMatch(html, /value="parceiro@exemplo\.com\.br"/); // chave completa fora do DOM
  assert.match(html, /É para a chave cadastrada <b>aqui no portal<\/b> que a Certus paga/);
  assert.equal(partner.maskDocument('11222333000181'), '••.•••.•••/••••-81');
  assert.equal(partner.maskDocument('52998224725'), '•••.•••.•••-25');
  assert.equal(partner.maskPix('parceiro@exemplo.com.br'), '•••m.br');
});

test('v5 master: cadastro exige CNPJ/CPF e endereço completo; validação de documento/CEP/UF', async () => {
  const html = master.loadCreate();
  for (const field of ['document_id','street','street_number','district','postal_code','city','state'])
    assert.match(html, new RegExp('name="' + field + '"[^>]*required'), field);
  assert.match(html, /Dados para o contrato/);
  assert.match(html, /chave Pix cadastrada no portal do parceiro/);
  assert.equal(master.validDocument('11.222.333/0001-81'), true);
  assert.equal(master.validDocument('529.982.247-25'), true);
  assert.equal(master.validDocument('11222333000182'), false);
  assert.equal(master.validDocument('11111111111'), false);
  const f = new Map([['document_id','11.222.333/0001-81'],['street','Rua Exemplo'],
    ['street_number','100'],['district','Centro'],['postal_code','01001-000'],
    ['city','Cidade Exemplo'],['state','sp']]);
  const a = master.readAddress({get:k=>f.get(k)});
  assert.deepEqual(a, {document_id:'11222333000181', street:'Rua Exemplo', street_number:'100',
    district:'Centro', postal_code:'01001000', city:'Cidade Exemplo', state:'SP'});
  assert.equal(master.validateAddress(a, {required:true}), '');
  assert.match(master.validateAddress({...a, district:null}, {required:true}), /falta bairro/);
  assert.match(master.validateAddress({...a, document_id:'11222333000182'}), /não confere/);
  assert.match(master.validateAddress({...a, postal_code:'123'}), /CEP precisa ter 8 dígitos/);
});

test('v5 master: ficha mostra aceite/selo e botão SafeID só na fila manual/pendente', async () => {
  const base = detailApi();
  const withContract = contract => fakeApi({
    '/api/master/overview': {items: []},
    '/api/master/partners/p1': {
      partner: {id:'p1', display_name:'Consultoria Exemplo RH', partner_type:'rh_consultant',
        city:'Cidade Exemplo', state:'SP', status:'active', email:'parceiro@exemplo.com.br',
        referral_code:'CERTUS-EXEMPLO', document_id:'11222333000181', street:'Rua Exemplo',
        street_number:'100', district:'Centro', postal_code:'01001000',
        rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
              discount_percent:40, free_system:true}},
      contract, referrals: [], commissions: [], audit: []}});
  const queue = await master.loadDetail(withContract(contractFixture({status:'accepted',
    certus_signature_status:'pending_manual', accepted_at:'2026-12-22T12:00:00-03:00',
    accepted_by_email:'parceiro@exemplo.com.br'})), 'p1');
  assert.match(queue, /aceito em 22\/12\/2026/);
  assert.match(queue, /aguardando selo SafeID — fila manual/);
  assert.match(queue, /data-contract-seal="p1">Selar com SafeID \(e-CNPJ\)</);
  assert.doesNotMatch(queue, /pending_manual|11222333000181/);
  assert.match(queue, /data-contract-evidence="p1">Ver trilha de prova do aceite</);
  assert.match(queue, /data-contract-evidence-box="p1"/);
  assert.match(queue, /data-partner-reset="p1"/); // reset continua visível
  assert.match(queue, /id="partner-referral-form"/); // lançamento de indicação continua
  const sealed = await master.loadDetail(withContract(contractFixture({status:'signed',
    certus_signature_status:'sealed', has_signed_pdf:true,
    accepted_at:'2026-12-22T12:00:00-03:00', signed_at:'2026-12-22T12:05:00-03:00'})), 'p1');
  assert.match(sealed, /selado e-CNPJ/);
  assert.doesNotMatch(sealed, /data-contract-seal/);
  assert.equal(master.canSealSafeId(contractFixture({status:'accepted', certus_signature_status:'not_requested'})), true);
  assert.equal(master.canSealSafeId(contractFixture({status:'generated', certus_signature_status:'pending_manual'})), false);
  assert.equal(master.canSealSafeId(null), false);
  void base;
});

test('v5 segurança front: token só em sessionStorage, sem segredo/dado real, hash fora do DOM', () => {
  const partnerJs = read('partner.js');
  const masterJs = read('master-partners.js');
  assert.doesNotMatch(partnerJs + masterJs, /localStorage\.setItem/); // token nunca em armazenamento permanente; localStorage só é limpo no Sair
  assert.match(partnerJs, /sessionStorage\.setItem\(TOKEN_KEY/);
  assert.match(partnerJs, /30 \* 60 \* 1000/); // logout por inatividade
  assert.doesNotMatch(partnerJs + masterJs, /console\.(log|debug)/);
  // aceite usa o objeto da API (currentContract), nunca dataset/input da tela
  assert.match(partnerJs, /acceptContract\(apiWrite, currentContract, readBox\.checked, passwordBox\.value,\s*contractSelfie, await partnerDeviceModel\(\)\)/);
  assert.doesNotMatch(partnerJs, /setItem\([^)]*selfie/i); // selfie nunca vai para storage
  assert.doesNotMatch(partnerJs, /setItem\([^)]*password/i); // senha do aceite nunca vai para storage
  assert.doesNotMatch(partnerJs, /dataset\.sha256|name="sha256"/);
  assert.match(masterJs, /\/contract\/seal-safeid', 'POST', \{code\}/);
  for (const text of [partnerJs, masterJs])
    assert.doesNotMatch(text, /BEGIN (RSA |EC )?PRIVATE KEY|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}/);
});

test('v5 master: endereço da ficha é tudo ou nada (não zera campo do contrato)', () => {
  const partial = {document_id:null, street:'Rua Exemplo', street_number:null,
    district:'Centro', postal_code:'01001000', city:'Cidade Exemplo', state:'SP'};
  assert.match(master.validateAddress(partial, {partial:true}), /falta número/);
  assert.equal(master.validateAddress({...partial, street_number:'100'}, {partial:true}), '');
});

/* ---- v6: logout de verdade, API mascarada, 2FA criar/indicação ---- */
const fakeStorage = entries => {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    keys: () => [...map.keys()].sort()
  };
};

test('v6 parceiro: Sair revoga no servidor e limpa session/local mesmo se falhar', async () => {
  assert.equal(partner.LOGOUT_PATH, '/api/partner/auth/logout');
  const calls = [];
  const ok = await partner.revokeSession(async (url, opts) => {
    calls.push([url, opts]); return {ok:true};
  }, partner.LOGOUT_PATH, 'token-exemplo');
  assert.equal(ok, true);
  assert.equal(calls[0][0], 'https://certus-api.onrender.com/api/partner/auth/logout');
  assert.equal(calls[0][1].method, 'POST');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer token-exemplo');
  assert.equal(calls[0][1].keepalive, true);
  // falha de rede não lança: a limpeza local acontece de qualquer jeito
  assert.equal(await partner.revokeSession(async () => { throw Error('sem rede'); },
    partner.LOGOUT_PATH, 'token-exemplo'), false);
  assert.equal(await partner.revokeSession(async () => ({ok:true}),
    partner.LOGOUT_PATH, ''), false); // sem token, sem chamada

  const session = fakeStorage({certus_partner_token:'t', certus_partner_user:'{}',
    certus_token:'master-nao-mexe', certus_theme:'claro'});
  const local = fakeStorage({certus_partner_refresh:'r', outro_app:'fica'});
  const removed = partner.clearSessionKeys([session, local], partner.isPartnerSessionKey);
  assert.deepEqual(removed.sort(),
    ['certus_partner_refresh','certus_partner_token','certus_partner_user']);
  assert.deepEqual(session.keys(), ['certus_theme','certus_token']);
  assert.deepEqual(local.keys(), ['outro_app']);
});

test('v6 master: Sair revoga, apaga chaves de sessão e recarrega; falha não trava', async () => {
  assert.equal(master.MASTER_LOGOUT_PATH, '/api/master/auth/logout');
  for (const k of ['certus_token','certus_support_token','certus_master_user',
                   'certus_refresh_token','certus_session','certus_partner_token'])
    assert.equal(master.isMasterSessionKey(k), true, k);
  for (const k of ['certus_theme','certus_company_id','outro_token',''])
    assert.equal(master.isMasterSessionKey(k), false, k);

  const session = fakeStorage({certus_token:'tok-master', certus_support_token:'tok-suporte',
    certus_master_user:'{}', certus_theme:'claro'});
  const local = fakeStorage({certus_refresh_token:'r', outro_app:'fica'});
  const calls = []; let reloaded = 0;
  const r = await master.masterLogout({
    fetchFn: async (url, opts) => { calls.push([url, opts]); return {ok:true}; },
    storages: [session, local], reload: () => reloaded++});
  assert.equal(r.revoked, true);
  assert.equal(calls[0][0], 'https://certus-api.onrender.com/api/master/auth/logout');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer tok-master');
  assert.equal(calls[0][1].keepalive, true);
  assert.deepEqual(session.keys(), ['certus_theme']); // sessão retomável acabou
  assert.deepEqual(local.keys(), ['outro_app']);
  assert.equal(reloaded, 1);

  // sem rede: limpa e recarrega do mesmo jeito
  const s2 = fakeStorage({certus_token:'tok2'});
  let reloaded2 = 0;
  const r2 = await master.masterLogout({
    fetchFn: async () => { throw Error('sem rede'); },
    storages: [s2], reload: () => reloaded2++});
  assert.equal(r2.revoked, false);
  assert.deepEqual(s2.keys(), []);
  assert.equal(reloaded2, 1);

  // token só em memória (nada gravado): sem chamada, mas limpa e recarrega
  let reloaded3 = 0;
  const r3 = await master.masterLogout({
    fetchFn: async () => { throw Error('não devia chamar'); },
    storages: [fakeStorage({certus_support_token:'s'})], reload: () => reloaded3++});
  assert.equal(r3.hadToken, false);
  assert.equal(reloaded3, 1);
});

test('v6 master: intercepta só o Sair de verdade, não "Sair da empresa"', () => {
  assert.equal(master.isLogoutLabel('⇥ Sair'), true);
  assert.equal(master.isLogoutLabel('Sair da conta'), true);
  assert.equal(master.isLogoutLabel('Encerrar sessão'), true);
  assert.equal(master.isLogoutLabel('Sair da empresa'), false);
  assert.equal(master.isLogoutLabel('Voltar ao Master'), false);
  const js = read('master-partners.js');
  assert.match(js, /addEventListener\('click'[\s\S]*\}, true\)/); // fase de captura, antes do runtime
  assert.match(js, /stopImmediatePropagation/);
});

test('v6: Pix/documento já mascarados da API passam direto, sem mascarar de novo', () => {
  assert.equal(partner.maskPix('•••1234'), '•••1234');
  assert.equal(master.maskPix('•••m.br'), '•••m.br');
  assert.equal(partner.maskDocument('••.•••.•••/••••-81'), '••.•••.•••/••••-81');
  assert.equal(master.maskedPixOf({pix_key_masked:'•••9876'}), '•••9876');
  assert.equal(master.maskedDocumentOf({document_id_masked:'•••.•••.•••-25'}), '•••.•••.•••-25');
  assert.equal(partner.maskedPixOf({pix_key_masked:'•••9876', pix_key:'completa@exemplo.com.br'}), '•••9876');
  const card = partner.pixCard({pix_key_masked:'•••9876', pix_holder_name:'Parceiro Exemplo'});
  assert.match(card, /•••9876/);
});

test('master: Pix completa só via rota do parceiro com 2FA ao pagar', async () => {
  const calls = [];
  const r = await master.revealCommissionPix(async (path, method, body) => {
    calls.push([path, method, body]);
    return {partner_id:'p1', pix_key:'parceiro@exemplo.com.br', pix_holder_name:'Parceiro Exemplo'};
  }, 'p1', '123456', 'Pagar comissão liberada na fila do Master');
  assert.deepEqual(calls, [['/api/master/partners/p1/pix/reveal', 'POST',
    {code:'123456', reason:'Pagar comissão liberada na fila do Master'}]]);
  assert.equal(r.pixKey, 'parceiro@exemplo.com.br');
  assert.equal(r.holder, 'Parceiro Exemplo');
  const r2 = await master.revealCommissionPix(async () =>
    ({pix:{key:'11999990000', holder_name:'Parceiro Exemplo'}}), 'p2', '123456');
  assert.equal(r2.pixKey, '11999990000');
  await assert.rejects(master.revealCommissionPix(async () => ({}), 'p3', '123456'),
    /não devolveu a chave Pix completa/);
  await assert.rejects(master.revealCommissionPix(async () => ({}), '', '123456'),
    /identificar o parceiro/);
  const js = read('master-partners.js');
  assert.doesNotMatch(js, /commissions\/' \+ encodeURIComponent\(commissionId\) \+ '\/pix'/); // rota antiga fora
  assert.match(js, /\/pix\/reveal/);
  assert.match(js, /data-pix-reveal/);
  assert.match(js, /data-pix-partner/);
  assert.match(js, /60000/); // some da tela em 1 minuto
});

test('v6 master: alerta de Pix trocada na ficha (flag, evento recente, antigo não)', async () => {
  const now = Date.now();
  const recent = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();
  const old = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(master.pixChangeAlert({pix_changed_alert:true}, [], now).level, 'alert');
  assert.equal(master.pixChangeAlert({}, [{action:'partner.pix.changed', created_at:recent}], now).level, 'alert');
  assert.equal(master.pixChangeAlert({pix_changed_at:recent}, [], now).level, 'alert');
  assert.equal(master.pixChangeAlert({pix_changed_at:old}, [], now).level, 'info');
  assert.equal(master.pixChangeAlert({}, [], now), null);

  const detailWith = partnerOver => fakeApi({
    '/api/master/overview': {items: []},
    '/api/master/partners/p1': {
      partner: {id:'p1', display_name:'Consultoria Exemplo RH', partner_type:'rh_consultant',
        city:'Cidade Exemplo', state:'SP', status:'active', email:'parceiro@exemplo.com.br',
        referral_code:'CERTUS-EXEMPLO', document_id_masked:'••.•••.•••/••••-81',
        pix_key_masked:'•••9876', pix_holder_name:'Parceiro Exemplo',
        street:'Rua Exemplo', street_number:'100', district:'Centro', postal_code:'01001000',
        rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
              discount_percent:40, free_system:true}, ...partnerOver},
      contract: null, referrals: [], commissions: [],
      audit: [{created_at:recent, action:'partner.pix.changed', actor_type:'partner', details:{}}]}});
  const html = await master.loadDetail(detailWith({}), 'p1');
  assert.match(html, /partners-alert/);
  assert.match(html, /Atenção: a chave Pix deste parceiro foi trocada/);
  assert.match(html, /•••9876/); // mascarada da API, sem chave completa
  assert.match(html, /••\.•••\.•••\/••••-81/);
  const semAlerta = await master.loadDetail(detailWith({pix_changed_at:old}), 'p1');
  // a troca mais recente manda: evento recente na auditoria acende mesmo com data antiga no cadastro
  assert.match(semAlerta, /partners-alert/);
  assert.equal(master.pixChangeAlert({pix_changed_at:old},
    [{action:'partner.pix.changed', created_at:old}], now).level, 'info');
});

test('v6 master: criar parceiro e lançar indicação mandam o código de dois fatores', async () => {
  const js = read('master-partners.js');
  assert.match(js, /code: String\(f\.get\('code'\)\)\.trim\(\)/); // criar parceiro
  assert.match(js, /validCode\(f\.get\('code'\)\)/);
  const calls = [];
  await master.registerReferral(async (path, method, body) => {
    calls.push([path, method, body]); return {ok:true};
  }, 'p1', 'CERTUS-EXEMPLO', {company_id:'empresa-1'}, '123456');
  assert.deepEqual(calls, [['/api/master/partners/p1/referrals', 'POST',
    {company_id:'empresa-1', code:'123456'}]]);
  const calls2 = [];
  await master.registerReferral(async (path, method, body) => {
    calls2.push([path, body]);
    if (path.endsWith('/referrals')) throw Error('Falha ao salvar (404).');
    return {linked:{id:'r1'}};
  }, 'p1', 'CERTUS-EXEMPLO', {company_id:'empresa-1'}, '123456');
  // na rota link, `code` é o código de indicação; o TOTP vai como totp_code
  assert.deepEqual(calls2[1], ['/api/master/partners/referrals/link',
    {code:'CERTUS-EXEMPLO', company_id:'empresa-1', origin:'master', totp_code:'123456'}]);
});

test('master: trilha de prova do parceiro (rota, campos, selfie autenticada, sem evidência)', async () => {
  assert.equal(master.partnerEvidencePath('p1'),
    '/api/master/partners/p1/contract/acceptance-evidence');
  assert.equal(master.partnerEvidenceSelfiePath('p1'),
    '/api/master/partners/p1/contract/acceptance-evidence/selfie');
  const calls = [];
  const data = await master.fetchPartnerEvidence(async path => {
    calls.push(path);
    return {partner:{id:'p1'}, contract:{id:'ct1'}, evidence:{
      accepted_by_name:'<script>alert(1)</script>',
      accepted_by_email:'parceiro@exemplo.com.br',
      accepted_at:'2026-12-22T12:46:00-03:00',
      document_sha256:'a'.repeat(64), accepted_text_sha256:'a'.repeat(64),
      ip_address:'203.0.113.10', device_model:'SM-A155M', user_agent:'Mozilla/5.0',
      selfie:{has_selfie:true, content_type:'image/jpeg',
        url:'/api/master/partners/p1/contract/acceptance-evidence/selfie'}}};
  }, 'p1');
  assert.deepEqual(calls, ['/api/master/partners/p1/contract/acceptance-evidence']);
  const html = master.renderPartnerEvidence(data, 'p1');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Trilha de prova do aceite \(só Master\)/);
  assert.match(html, /parceiro@exemplo\.com\.br/);
  assert.match(html, new RegExp('a'.repeat(64)));
  assert.match(html, /203\.0\.113\.10/);
  assert.match(html, /SM-A155M/);
  assert.match(html, /Mozilla\/5\.0/);
  assert.match(html, /Carregando selfie/);
  assert.equal(master.normalizePartnerEvidence(data, 'p1').selfiePath,
    '/api/master/partners/p1/contract/acceptance-evidence/selfie');
  // sem evidência / aceite antigo sem selfie: mensagem clara, sem inventar foto
  assert.match(master.renderPartnerEvidence({evidence:null}, 'p1'),
    /Sem trilha de prova registrada para este parceiro/);
  assert.match(master.renderPartnerEvidence({evidence:{
    source:'aceite_anterior_sem_selfie', accepted_by_name:'Parceiro Exemplo',
    accepted_at:'2026-12-22T12:00:00-03:00', document_sha256:'a'.repeat(64),
    selfie:{has_selfie:false, url:null}}}, 'p1'), /Selfie não registrada neste aceite/);
  // URL pública de selfie é recusada; base64 vira data URL local
  const pub = master.normalizePartnerEvidence(
    {evidence:{accepted_by_name:'X', selfie_url:'https://exemplo.com/selfie.jpg'}}, 'p1');
  assert.equal(pub.selfieSrc, '');
  assert.equal(pub.selfiePath, '');
  assert.match(master.renderPartnerEvidence({evidence:{
    accepted_by_name:'X', selfie_base64:'aGVsbG8=', selfie_content_type:'image/png'}}, 'p1'),
    /src="data:image\/png;base64,aGVsbG8="/);
  const masterJs = read('master-partners.js');
  assert.match(masterJs, /contract\/acceptance-evidence/);
  assert.match(masterJs, /data-contract-evidence/);
});

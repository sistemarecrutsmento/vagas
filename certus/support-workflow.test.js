// Lightweight regression coverage for the company and Master support portals.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const dir = __dirname;
const company = fs.readFileSync(path.join(dir, 'operacao.js'), 'utf8');
const portalApp = fs.readFileSync(path.join(dir, 'operacao-schedules-v2.js'), 'utf8');
const masterHtml = fs.readFileSync(path.join(dir, 'master.html'), 'utf8');
const css = fs.readFileSync(path.join(dir, 'operacao.css'), 'utf8');
function masterApplicationScript(html) {
  // The hardened Master CSP requires the application to load as a same-origin external script.
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, 'Master must load exactly one application script');
  assert.match(scripts[0][1], /^\s+src="\.\/master-runtime\.js(?:\?v=[\w-]+)?"\s*$/);
  assert.equal(scripts[0][2].trim(), '', 'Master must not embed inline application code');
  return fs.readFileSync(path.join(dir, 'master-runtime.js'), 'utf8');
}
const master = masterApplicationScript(masterHtml);
test('company and Master support portal scripts parse', () => {
  assert.doesNotThrow(() => new vm.Script(company));
  assert.doesNotThrow(() => new vm.Script(master));
});
test('company support menu and form are limited to management roles', () => {
  assert.match(company, /support:'Chamados de suporte'/);
  assert.match(company, /k!=='support'\|\|\['company_admin','manager'\]\.includes\(user\.role\)/);
  assert.match(company, /Somente administrador titular ou gerente/);
  assert.match(company, /\/api\/support\/tickets/);
  assert.match(company, /help-close-ticket/);
});
test('Master support inbox offers public response, private note and audited updates', () => {
  assert.match(master, /Fila de chamados/);
  assert.match(master, /Nota interna \(não aparece para a empresa\)/);
  assert.match(master, /\/api\/master\/support\/tickets/);
  assert.match(master, /Justificativa para auditoria/);
  assert.match(master, /Respostas públicas ficam disponíveis no portal da empresa/);
});
test('company support shortcut is removed from primary navigation and placed in sidebar footer', () => {
  const managementNav=company.match(/\(user\.role==='employee'\?Object\.entries\(views\):\[(.*?)\]\.map\(k=>\[k,views\[k\]\]\)\)/s);
  assert.ok(managementNav);
  assert.doesNotMatch(managementNav[1], /'users'/, 'employee access management should be nested under the Employees module, not the sidebar');
  assert.match(company, /data-view=\"users\">Acessos e senhas/);
  assert.doesNotMatch(company, /\['dashboard','support','employees'/);
  assert.match(company, /data-view=\"support\" class=\"side-help\"/);
  assert.match(company, /<strong>Ajuda<\/strong><span>Abertura de chamados<\/span>/);
  assert.match(company, /\['company_admin','manager'\]\.includes\(user\.role\)/);
  assert.match(css, /side-bottom \.side-help\{display:block;width:100%/);
  assert.match(css, /@media\(max-width:760px\)\{\.side-bottom\{display:flex;flex-direction:column/);
});
test('company help center separates home/dashboard, ticket creation, knowledge articles, and live ticket search',()=>{
 assert.match(company,/help-center/);
 assert.match(company,/id=\"support-new-form\"/);
 assert.match(company,/help-stats/);
 assert.match(company,/help-ticket-search/);
 assert.match(company,/help-ticket-status/);
 assert.match(company,/help-ticket-category/);
 assert.match(company,/help-new-ticket/);
 assert.match(company,/help-article-list/);
 assert.match(company,/help-notification-dialog/);
 assert.match(company,/idempotency_key/);
 assert.match(company,/client_message_id/);
 assert.match(company,/help-reply-form/);
 assert.match(company,/helpStatus/);
 assert.match(company,/supportTicketFrom/);
 assert.match(company,/supportTicketSort/);
});
test('support conversation layout remains responsive on the company portal', () => {
  assert.match(css, /\.support-ticket-list/);
  assert.match(css, /\.support-messages/);
  assert.match(css, /@media\(max-width:600px\).*\.support-ticket/s);
});


test('company help center follows the supplied desktop and mobile reference layout',()=>{
 assert.doesNotMatch(company,/<header class="help-portal-topbar"/);
 assert.match(company,/class="help-page-search"/);
 assert.match(company,/id=\"help-global-search\"/);
 assert.match(company,/id=\"help-new-ticket-panel\"/);
 assert.match(company,/id=\"help-ticket-list\"/);
 assert.match(company,/id=\"help-kb-panel\"/);
 assert.match(company,/help-dropzone/);
 assert.match(company,/dragover/);
 assert.match(css,/grid-template-columns:minmax\(0,\.92fr\) minmax\(0,1\.08fr\)/);
 assert.match(css,/help-grid>\.help-contact\{grid-column:1;grid-row:2;[^}]*\}/);
 assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-width:760px\)[\s\S]*help-grid>\.help-main-panel\{grid-column:1\/-1;grid-row:2\}/);
 assert.match(css,/help-center \.help-dropzone/);assert.match(company,/dropzone\.classList\.add\('is-dragging'\)/);
});

test('support center uses semantically named consistent SVG icons, not ambiguous glyphs',()=>{
 assert.match(company,/function helpIcon\(name,size=20\)/);
 for(const name of ['search','bell','help','headset','file','clock','message','check','layers','users','calendar','wallet','monitor','sliders','upload','send','alert','paperclip'])assert.match(company,new RegExp(name+":"));
 assert.match(company,/helpIcon\(helpCategoryIcon\(c\.slug\),18\)/);
 assert.match(company,/helpIcon\(\(\{open:'file',progress:'clock',waiting:'message',resolved:'check',total:'layers'\}\)\[kind\],21\)/);
 assert.doesNotMatch(company,/helpCategoryIcon\(slug\)\{return \(\{login:'♙'/);
});


test('homologation: both portal bundles preserve the official header, permission scope and records filters',()=>{
 for(const file of ['operacao.js','operacao-schedules-v2.js']){
 const src=fs.readFileSync(path.join(dir,file),'utf8');assert.doesNotThrow(()=>new vm.Script(src));assert.doesNotMatch(src,/<header class="help-portal-topbar"/);assert.doesNotMatch(src,/class="worker-header-avatar"/);assert.match(src,/class="header-account-avatar"/);assert.doesNotMatch(src,/id="records-open-context-report"/);assert.match(src,/id="records-employee-search"/);assert.match(src,/id="create-access-branch-field"/);assert.match(src,/employee_id,branch_ids\}/);assert.equal((src.match(/function accountAccessForm\(id\)/g)||[]).length,1);}
});


test('active dashboard and compatibility bundle render the same operational journey categories',()=>{const get=s=>s.slice(s.indexOf('function renderDashboardSituation('),s.indexOf('const DASHBOARD_REQUEST_FALLBACK_MS='));const active=fs.readFileSync(path.join(dir,'operacao-schedules-v2.js'),'utf8');assert.equal(get(active),get(company));assert.match(get(active),/Jornada em andamento/);assert.match(get(active),/sit\.registered_presence/);});

const academyContent = fs.readFileSync(path.join(dir, 'academy-content.js'), 'utf8');
function academyFixture() {
  const match = academyContent.match(/window\.CERTUS_ACADEMY_DATA\s*=\s*([\s\S]*);\s*$/);
  assert.ok(match, 'Academy catalog must remain a JSON-compatible array');
  return JSON.parse(match[1]);
}
function academyForCompany(companyInfo) {
  const sandbox = { window: { CERTUS_ACADEMY_DATA: academyFixture() }, user: { company: companyInfo } };
  const allowed = company.match(/function academyEntryAllowed\(a\)\{[^}]+\}/)?.[0];
  const entries = company.match(/function academyEntries\(\)\{[^}]+\}/)?.[0];
  assert.ok(allowed && entries, 'Academy filter functions must exist');
  return vm.runInNewContext(`${allowed};${entries};academyEntries()`, sandbox);
}
test('The Goods historical schedule guide is tenant-scoped in Academy and support knowledge', () => {
  const guideId = 'regularizacao-historica-escala';
  assert.match(company, /function academyEntryAllowed\(a\).*?user\?\.company\?\.id==='51376866-94c7-44c4-9acf-b6b2ccebb0fe'&&user\?\.company\?\.slug==='the-goods'/);
  assert.match(company, /kb\.items\.filter\(academyEntryAllowed\)/);
  const forOther = academyForCompany({ id: 'other-company-fixture', slug: 'other-company' });
  const forTheGoods = academyForCompany({ id: '51376866-94c7-44c4-9acf-b6b2ccebb0fe', slug: 'the-goods' });
  assert.equal(forOther.some(x => x.id === guideId), false);
  assert.equal(forTheGoods.some(x => x.id === guideId), true);
  assert.equal(forOther.length, academyFixture().length - 1);
});
test('Academy catalog has no other named customer references', () => {
  const catalog = academyFixture();
  const namedCustomerNames = ['The Goods', 'MaxClean', 'MultiGym', 'Super Pane', 'Caixa by VagasIO'];
  const matches = namedCustomerNames.flatMap(name => catalog.flatMap(article => JSON.stringify(article).includes(name) ? [article.id + ':' + name] : []));
  assert.deepEqual(matches, [ 'regularizacao-historica-escala:The Goods' ]);
});

const academyCatalogSource = fs.readFileSync(path.join(dir, 'academy-content.js'), 'utf8');
function academyCatalogFixture() {
 const match=academyCatalogSource.match(/window\.CERTUS_ACADEMY_DATA\s*=\s*([\s\S]*);\s*$/);
 assert.ok(match,'Academy catalog must remain JSON-compatible'); return JSON.parse(match[1]);
}
function academyEntriesFor(companyInfo) {
 const allowed=portalApp.match(/function academyEntryAllowed\(a\)\{[^}]+\}/)?.[0];
 const entries=portalApp.match(/function academyEntries\(\)\{[^}]+\}/)?.[0];
 assert.ok(allowed&&entries,'tenant filter must be in the actual served app bundle');
 return vm.runInNewContext(`${allowed};${entries};academyEntries()`,{window:{CERTUS_ACADEMY_DATA:academyCatalogFixture()},user:{company:companyInfo}});
}
test('served Academy scopes The Goods guide in list, search, detail and support knowledge',()=>{
 const id='regularizacao-historica-escala',owner='51376866-94c7-44c4-9acf-b6b2ccebb0fe',catalog=academyCatalogFixture(),guide=catalog.find(x=>x.id===id);
 assert.ok(guide); assert.equal(guide.company_id,owner);
 assert.match(portalApp,/function academyFiltered\(\).*academyEntries\(\)\.filter/);
 assert.match(portalApp,/function showAcademyArticle\(id\).*academyEntries\(\)\.find/);
 assert.match(portalApp,/kb\.items\.filter\(academyEntryAllowed\)/);
 const other=academyEntriesFor({id:'other-fixture',slug:'other-fixture'}),goods=academyEntriesFor({id:owner,slug:'the-goods'});
 assert.equal(other.some(x=>x.id===id),false); assert.equal(goods.some(x=>x.id===id),true);
 assert.equal(other.filter(x=>JSON.stringify(x).toLocaleLowerCase('pt-BR').includes('the goods')).length,0);
 assert.equal(other.find(x=>x.id===id),undefined); assert.equal(other.length,catalog.length-1);
});
test('no client company names remain in Academy guide copy, keywords or metadata',()=>{
 const catalog=academyCatalogFixture(),names=['The Goods','MaxClean','MultiGym','Super Pane','Caixa by VagasIO'];
 const hits=names.flatMap(name=>catalog.flatMap(a=>JSON.stringify(a).includes(name)?[`${a.id}:${name}`]:[]));
 assert.deepEqual(hits,[]);
});

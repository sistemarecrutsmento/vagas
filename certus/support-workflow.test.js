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
  assert.ok(scripts.length >= 1 && scripts.length <= 2, 'Master loads the runtime and at most the document queue script');
  assert.match(scripts[0][1], /^\s+src="\.\/master-runtime\.js(?:\?v=[\w-]+)?"\s*$/);
  if (scripts[1]) assert.match(scripts[1][1], /^\s+src="\.\/master-document-queue\.js(?:\?v=[\w-]+)?"\s*$/);
  for (const script of scripts) assert.equal(script[2].trim(), '', 'Master must not embed inline application code');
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

const academyCatalogSource=fs.readFileSync(path.join(dir,'academy-content.js'),'utf8');
function academyCatalogFixture(){const m=academyCatalogSource.match(/window\.CERTUS_ACADEMY_DATA\s*=\s*([\s\S]*);\s*$/);assert.ok(m);return JSON.parse(m[1])}
function academyEntriesWith(companyGuides){const block=portalApp.match(/let academyCompanyGuides=[\s\S]*?(?=async function loadAcademyCompanyGuides)/)?.[0];assert.ok(block,'academy company-guides merge block exists');return vm.runInNewContext(`${block};academyCompanyGuides=${JSON.stringify(companyGuides)};academyEntries()`,{window:{CERTUS_ACADEMY_DATA:academyCatalogFixture()}})}
test('company-only Academy guide is not embedded in the public bundle and arrives only via the authenticated API',()=>{
 const id='regularizacao-historica-escala',items=academyCatalogFixture();
 assert.equal(items.length,32);
 assert.equal(items.find(x=>x.id===id),undefined,'exclusive guide must not ship in academy-content.js');
 assert.doesNotMatch(academyCatalogSource,/company_id/,'public bundle carries no company scope');
 for(const bundle of [company,portalApp]){
  assert.match(bundle,/\/api\/support\/academy\/company-guides/,'portal fetches exclusive guides from the API after login');
  assert.match(bundle,/function academyEntryAllowed\(a\)\{return !a\?\.company_id\}/,'any scoped entry in static data fails closed');
  assert.match(bundle,/await loadAcademyCompanyGuides\(\);return renderAcademy\(\)/,'Academy loads company guides before rendering');
 }
 assert.match(portalApp,/function academyFiltered\(\).*academyEntries\(\)\.filter/);
 assert.match(portalApp,/function showAcademyArticle\(id\).*academyEntries\(\)\.find/);
 assert.match(portalApp,/kb\.items\.filter\(academyEntryAllowed\)/);
 const withoutApi=academyEntriesWith([]);
 assert.equal(withoutApi.length,32);
 assert.equal(withoutApi.find(x=>x.id===id),undefined,'API failure or other company: guide simply does not appear');
 const withApi=academyEntriesWith([{id,category:'Jornadas e escalas',title:'Guia exclusivo fictício',summary:'Fixture',audience:['RH'],minutes:1,sections:[],faqs:[],related:[]}]);
 assert.equal(withApi.length,33);
 assert.ok(withApi.find(x=>x.id===id),'owner company receives the guide from the API and it joins the catalog');
 const scoped=academyEntriesWith([{id:'scoped-fixture',company_id:'fixture',category:'X',title:'Y',summary:'Z',sections:[],faqs:[]}]);
 assert.equal(scoped.find(x=>x.id==='scoped-fixture'),undefined,'payload still carrying company_id is rejected client-side');
});
test('no customer names remain in Academy content, keyword indexes or metadata',()=>{const names=['Empresa Exemplo','Caixa by VagasIO'];const hits=names.flatMap(n=>academyCatalogFixture().flatMap(a=>JSON.stringify(a).includes(n)?[`${a.id}:${n}`]:[]));assert.deepEqual(hits,[])});

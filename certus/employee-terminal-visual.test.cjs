const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const css = read('employee-visual.css');
const js = read('employee-visual.js');
const index = read('index.html');
const terminalJs = read('terminal.js');
const terminalCss = read('terminal-audit.css');
const terminalHtml = read('terminal.html');
const sw = read('service-worker.js');

assert.ok(index.includes('employee-visual.css?v=solicitacoes-recolhido-20261226-v15'));
assert.ok(index.includes('employee-visual.js?v=solicitacoes-recolhido-20261226-v7'));
assert.match(css, /\.layout\.employee-layout\{/);
assert.match(css, /\.employee-bottom-nav\{[^}]*position:fixed/);
assert.match(css, /employee-more-open>\.side/);
assert.ok(!css.includes('.layout.management-layout'));
for (const label of ['Ponto', 'Espelho', 'Holerites', 'Benefícios', 'Mais']) assert.ok(js.includes(label), label);
assert.ok(js.includes("sourceButton(root, view)"), 'benefícios só aparece se a view existir');
assert.ok(js.includes('source.click()'), 'reaproveita a navegação existente');
assert.ok(!js.includes('/api/'), 'camada visual não chama API');

assert.ok(terminalHtml.includes('captura-facial-visual-20261226-v1'));
assert.ok(!terminalJs.includes('face-scan-line'), 'captura simples sem varredura artificial');
assert.ok(terminalJs.includes('class="camera-cancel"'));
assert.ok(terminalJs.includes("querySelector('.camera-cancel').onclick=()=>dialog.close()"));
assert.match(terminalCss, /\.camera-modal \.camera-box\{[^}]*border-radius:50%/);
assert.match(terminalCss, /\.camera-modal \.face-guide\{[^}]*border-radius:48%/);
assert.ok(sw.includes('certus-static-v281-solicitacoes-recolhido-20261226-v1'));
assert.ok(sw.includes('employee-visual.css?v=solicitacoes-recolhido-20261226-v15'));
assert.ok(sw.includes('employee-visual.js?v=solicitacoes-recolhido-20261226-v7'));
assert.ok(sw.includes('captura-facial-visual-20261226-v1'));
assert.match(css, /header-notification-button svg\{[^}]*color:var\(--emp-wine\)!important/);
assert.match(css, /header-account-avatar\{[^}]*background:var\(--emp-wine\)!important[^}]*color:#fff!important/);
assert.match(css, /employee-more-open>\.side\{[^}]*overflow-y:auto!important/);
assert.match(css, />\.side nav,[\s\S]*?flex:0 0 auto!important/);
assert.match(css, />\.side \.brand-logo\{[^}]*filter:brightness\(0\) invert\(1\)!important/);
assert.match(css, /body:has\(\.layout\.employee-layout\) \.dialog-card \.actions>\*\{[^}]*height:50px!important[^}]*max-height:50px!important/);
assert.match(css, /Acabamento profissional[\s\S]*background:#F6F5F6!important;background-image:none!important/);
assert.match(css, />\.main>header\{[\s\S]*?box-shadow:none!important/);
assert.ok(js.includes('employee-menu-icon') && js.includes('ensureMenuIcons(root)'), 'menu Mais usa ícones SVG consistentes');
assert.match(css, /\.employee-menu-icon\{[^}]*color:#7B0636/);
assert.match(css, /timesheet-identity h3,[\s\S]*?background:#7B0636!important;color:#FFFFFF!important/);
const operacaoJs = read('operacao-schedules-v2.js');
assert.ok(operacaoJs.includes('formatCpfCnpj(c.id)') && operacaoJs.includes('formatCpfCnpj(e.cpf)'));
assert.ok(operacaoJs.includes('formatCepInAddress(c.address)'));
console.log('employee-terminal-visual: ok');

assert.ok(js.includes('ensureTimelineIcons(root)'), 'cronologia usa ícones SVG coerentes');
assert.ok(js.includes('entryMark') && js.includes('breakMark') && js.includes('exitMark'));
assert.match(css, /worker-card-head\{[\s\S]*?grid-template-columns:minmax\(0,1fr\) auto!important/);
assert.match(css, /worker-live-clock strong\{[\s\S]*?clamp\(42px,11vw,56px\)!important/);
assert.match(css, /\.employee-bottom-nav button\[aria-current=\"page\"\]\{background:rgba\(255,255,255,\.16\)!important/);


assert.match(css, /worker-live-clock strong\{[\s\S]*?clamp\(42px,11vw,56px\)!important/);
assert.match(css, /worker-live-clock strong\{[\s\S]*?clamp\(42px,11vw,56px\)!important/);

assert.ok(operacaoJs.includes("unclassified:'Aguardando conferência'"));
assert.ok(!operacaoJs.includes("||String(v||'—');const requestLabel"));
assert.match(css,/worker-status\.waiting\{\s*background:#7B0636!important;color:#FFFFFF!important/);
assert.match(css,/employee-more-open>\.side\{[\s\S]*?inset-top:64px!important/);

assert.match(css,/employee-more-open>\.side\{top:0!important;z-index:39!important/);

assert.match(css,/Colaborador vivo[\s\S]*linear-gradient\(105deg,#191316,#7B0636/);
assert.match(css,/\.employee-bottom-nav\{[\s\S]*?background:linear-gradient\(105deg,#191316,#7B0636\)!important/);
assert.match(css,/worker-next-action\{[\s\S]*?min-height:72px!important/);

assert.ok(!css.includes('radial-gradient'), 'topo do colaborador sem brilho/sombra vermelha');
assert.match(css,/Colaborador vivo[\s\S]*?>\.main>header\{[\s\S]*?box-shadow:none!important/);

// Sem destaque azul de toque do Android/Chrome em nenhum portal (2026-12-26)
for (const f of ['mobile.css','contabilidade.css','cartilha.html','cartilha-colaborador.html','refresh.html','master-setup.html']) {
  assert.ok(read(f).includes('-webkit-tap-highlight-color:transparent'), f + ' sem destaque azul de toque');
}
for (const f of ['index.html','master.html','partner.html','cadastro.html','terminal.html']) {
  assert.ok(read(f).includes('mobile.css?v=mobile-20261226-v6-sem-destaque-azul'), f + ' mobile.css novo');
}
assert.ok(read('contabilidade.html').includes('contabilidade.css?v=contabilidade-20261226-v4-sem-destaque-azul'));

// Menu Mais sem duplicados + Solicitar ajuste (2026-12-26)
assert.ok(!js.includes('ensureShortcuts'), 'atalhos duplicados da tela Ponto removidos');
assert.ok(js.includes('ensureMoreAdjust(root)') && js.includes('Solicitar ajuste'), 'Solicitar ajuste no Menu Mais');
assert.ok(js.includes("document.querySelector('#new-adjustment')"), 'reaproveita o botão existente de ajuste');
assert.match(css, />\.side nav:not\(\.account-menu\)\{display:none!important\}/, 'bloco duplicado do Mais escondido');
assert.match(css, /\.employee-shortcuts\{display:none!important\}/, 'atalhos duplicados escondidos');

// Minhas solicitações DENTRO do Menu Mais (2026-12-26, correção do Fábio):
// a mesma seção ACOMPANHAMENTO mora no Mais; nada de clicar, ir pro Ponto e rolar.
assert.ok(js.includes('ensureRequestsInMore(root)') && js.includes('Minhas solicitações'), 'seção Minhas solicitações dentro do Mais');
assert.ok(js.includes('employee-more-requests-section') && js.includes('account.after(fresh)'), 'seção real movida pra dentro do Mais, depois do bloco da conta');
assert.ok(js.includes('previous.replaceWith(fresh)'), 'nova renderização do Ponto substitui a seção no Mais');
assert.ok(!js.includes('scrollToRequests') && !js.includes('openRequests'), 'sem botão que leva pro Ponto e rola');
assert.ok(css.includes('.employee-more-requests-section'), 'estilo da seção dentro do Mais');

// Registros 24h (26/12): sem Ver todos/menos, lista e tabela só ultimas 24h
const operacaoV2=require('fs').readFileSync(require('path').join(__dirname,'operacao-schedules-v2.js'),'utf8');
assert.ok(operacaoV2.includes('ÚLTIMAS 24 HORAS'));
assert.ok(operacaoV2.includes('Date.now()-24*60*60*1000'));
assert.ok(!operacaoV2.includes('worker-see-records'));
assert.ok(!operacaoV2.includes('workerRecordsExpanded'));
assert.ok(operacaoV2.includes('<tbody>${recent.map'));
assert.ok(index.includes('registros-24h=20261226-v1'));

// Minhas solicitações recolhida com filtro de mês (2026-12-26)
assert.ok(js.includes('ensureRequestsCollapsed'));
assert.ok(js.includes('employee-requests-badge'));
assert.ok(js.includes('Nenhuma solicitação neste mês'));
assert.ok(css.includes('.employee-requests-toggle'));
assert.ok(sw.includes('certus-static-v281-solicitacoes-recolhido-20261226-v1'));

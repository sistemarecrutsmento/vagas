/* CERTUS — Holerites: gestão/RH, contabilidade (login próprio, várias
   empresas isoladas) e colaborador ("Meus holerites").
   O Certus não calcula folha: a contabilidade/RH sobe o PDF, o sistema casa
   por colaborador, a gestão publica e o colaborador confirma o recebimento com a senha.
   Nenhum modal/picker nativo: competência, tipo, empresa e colaborador são
   seletores próprios; confirmações e senha são modais próprios. O seletor
   de arquivo é do sistema operacional (única exceção, como no resto).
   Nenhum dado de empresa real vive neste arquivo público. */
(() => {
'use strict';

/* ===== Constantes de integração (contrato da API, RELATORIO da API) =====
   Contabilidade: rotas /api/payslips/* levam a empresa escolhida no header
   X-Certus-Company-Id (centralizado em companyHeaders). Espelhos levam a
   empresa no path, sem header. Gestão/colaborador: empresa vem do token.
   Limites iguais aos da API: 10 MB/arquivo, 20 MB total, 200 arquivos. */
const COMPANY_HEADER = 'X-Certus-Company-Id';
const MAX_FILE_BYTES = 10 * 1024 * 1024;   // por PDF (validado antes de enviar)
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;  // lote inteiro (base64 infla ~33%)
const MAX_FILES = 200;
const PAGE = 50;                            // itens por vez nas listas longas

const KINDS = Object.freeze([
  ['mensal', 'Mensal'],
  ['decimo_terceiro', '13º salário'],
  ['ferias', 'Férias'],
  ['rescisao', 'Rescisão'],
  ['outro', 'Outro'],
]);
const kindLabel = k => (KINDS.find(([v]) => v === k) || [k, 'Holerite'])[1];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const asArray = d => Array.isArray(d) ? d : (Array.isArray(d?.items) ? d.items : (Array.isArray(d?.companies) ? d.companies : (Array.isArray(d?.batches) ? d.batches : (Array.isArray(d?.mirrors) ? d.mirrors : (Array.isArray(d?.periods) ? d.periods : (Array.isArray(d?.rows) ? d.rows : []))))));

function validCompetence(c) {
  const m = String(c || '').match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  return !!m && Number(m[1]) >= 2000 && Number(m[1]) <= 2100;
}
function competenceLabel(c) {
  if (!validCompetence(c)) return String(c || '—');
  const [y, m] = c.split('-');
  return MONTHS[Number(m) - 1] + ' de ' + y;
}
function currentCompetence(now = new Date()) {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
}
function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(0) + ' KB';
  return (v / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}
function fmtDateTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(d);
}
/* CPF: exibe só mascarado. Se a API mandar dígitos a mais, mascara aqui. */
function maskCpfDisplay(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s.includes('*') || s.includes('•')) return s;
  const d = s.replace(/\D/g, '');
  if (d.length === 11) return '***.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-**';
  return s.length > 7 ? s.slice(0, 3) + '…' : s;
}

/* Validação ANTES de enviar: arquivo errado/grande falha aqui, em português
   simples, sem gastar internet do celular. `files`: [{name,size,type}]. */
function validateFilesMeta(files) {
  const errors = [];
  const list = Array.isArray(files) ? files : [];
  if (!list.length) errors.push('Escolha pelo menos um PDF de holerite.');
  if (list.length > MAX_FILES) errors.push('São muitos arquivos de uma vez (máximo ' + MAX_FILES + '). Envie em dois lotes.');
  let total = 0;
  const seen = new Set();
  for (const f of list) {
    const name = String(f?.name || 'arquivo');
    const size = Number(f?.size) || 0;
    total += size;
    if (!/\.pdf$/i.test(name) && f?.type && f.type !== 'application/pdf')
      errors.push('“' + name + '” não é PDF. Envie somente arquivos PDF.');
    else if (!/\.pdf$/i.test(name))
      errors.push('“' + name + '” não termina em .pdf. Confira se é o arquivo certo.');
    if (!size) errors.push('“' + name + '” está vazio. Gere o arquivo de novo e tente outra vez.');
    if (size > MAX_FILE_BYTES)
      errors.push('“' + name + '” tem ' + fmtBytes(size) + ' e passa do limite de ' + fmtBytes(MAX_FILE_BYTES) + ' por arquivo. Separe em PDFs menores (um por colaborador) e tente de novo.');
    const key = norm(name) + '|' + size;
    if (seen.has(key)) errors.push('“' + name + '” foi escolhido duas vezes. Remova a cópia.');
    seen.add(key);
  }
  if (total > MAX_TOTAL_BYTES)
    errors.push('Os arquivos somam ' + fmtBytes(total) + ' e passam do limite de ' + fmtBytes(MAX_TOTAL_BYTES) + ' por envio. Envie em dois lotes.');
  return { ok: !errors.length, errors, total };
}
function isPdfMagic(bytes) {
  return !!bytes && bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // %PDF-
}
function buildBatchPayload(competence, kind, files) {
  if (!validCompetence(competence)) throw Error('Escolha a competência (mês e ano) do holerite.');
  if (!KINDS.some(([v]) => v === kind)) throw Error('Escolha o tipo do holerite.');
  return { competence, kind, files: (files || []).map(f => ({ name: String(f.name), data_base64: String(f.data_base64 || '') })) };
}

/* Empresa explícita só para a contabilidade, no header que a API exige
   (gestão/colaborador são da empresa da sessão e não mandam nada). */
function companyHeaders(role, companyId) {
  return role === 'accounting' && companyId ? { [COMPANY_HEADER]: String(companyId) } : {};
}
/* Login da contabilidade: POST /api/accounting/login, só e-mail e senha. */
function accountingLoginBody(email, password) {
  return { email: String(email || '').trim(), password: String(password || '') };
}
function normalizeCompanies(data) {
  return asArray(data).map(c => ({
    id: String(c?.id ?? ''),
    name: String(c?.name ?? 'Empresa'),
    slug: String(c?.slug ?? ''),
    linked_at: c?.linked_at || null,
  })).filter(c => c.id);
}
function batchSummary(items) {
  const list = Array.isArray(items) ? items : [];
  const matched = list.filter(i => i?.status === 'matched').length;
  const discarded = list.filter(i => i?.status === 'discarded').length;
  const unmatched = list.filter(i => i?.status === 'unmatched').length;
  const published = list.filter(i => i?.status === 'published').length;
  return { total: list.length, matched, unmatched, discarded, published };
}
const PUBLISH_ROLES = new Set(['company_admin', 'manager', 'hr']);
/* Quem convida/revoga a contabilidade: SÓ o administrador titular
   (company_admin), decisão de 24/12/2026 (achado 1 da auditoria).
   Gerente, RH, supervisor, colaborador, a própria contabilidade e a
   sessão de suporte NÃO veem nem usam o cadastro; se a API responder
   403 mesmo assim, a tela explica que só o titular faz isso. */
function canManageAccountingUser(user) {
  if (!user) return false;
  if (typeof user === 'string') return user === 'company_admin';
  return user.role === 'company_admin' && user.support_session !== true;
}
const ACCOUNTING_OWNER_ONLY_MESSAGE = 'Só o administrador titular da empresa pode convidar ou revogar a contabilidade. Peça ao titular para fazer isso no acesso dele — nada foi alterado.';
/* Convite (24/12/2026): quem associa NUNCA escolhe nem recebe senha da
   contabilidade. O convite vai para o e-mail dela, ela define a própria
   senha pelo link e o vínculo só ativa depois que ela confirma.
   A resposta exibida é sempre esta, genérica: ela não revela se já
   existe conta com esse e-mail, nem o nome cadastrado nela — por isso
   a message/link_state que a API devolver NÃO é mostrada na tela. */
const ACCOUNTING_INVITE_MESSAGE = 'Se o e-mail estiver correto, enviamos um convite para a contabilidade. Ela define a própria senha pelo link do e-mail e o vínculo com esta empresa só ativa depois que ela confirmar. Você não precisa passar senha nenhuma.';
function accountingLinkFeedback() {
  return { message: ACCOUNTING_INVITE_MESSAGE };
}
/* Estado do vínculo na lista (se a API devolver): pendente = convite
   aguardando a confirmação dela (ainda sem acesso a esta empresa);
   ativa = ela confirmou; revogada = acesso cortado. Conta antiga ainda
   aguardando o primeiro acesso (must_change_password) conta como pendente. */
function accountingLinkState(u) {
  const raw = String(u?.link_status || u?.status || u?.state || '').toLowerCase();
  if (raw === 'revoked' || raw === 'revogada' || u?.revoked_at) {
    return { key: 'revoked', label: 'Vínculo revogado', chip: 'dark' };
  }
  if (['pending', 'pending_confirmation', 'invited', 'invite_pending',
    'awaiting_confirmation', 'pendente'].includes(raw) || u?.must_change_password) {
    return { key: 'pending', label: 'Pendente — aguardando confirmação dela', chip: 'warn' };
  }
  return { key: 'active', label: 'Ativa', chip: 'ok' };
}
/* Pré-visualização do item do lote (conferência, antes de publicar):
   rota própria do item — a rota do holerite publicado não serve aqui,
   porque o item ainda não virou holerite do colaborador. */
const batchItemPreviewPath = (batchId, itemId) =>
  '/api/payslips/batches/' + encodeURIComponent(batchId) +
  '/items/' + encodeURIComponent(itemId) + '/preview';
function canPublish(role, batch, items) {
  if (role === 'accounting') return { ok: false, reason: 'Quem publica é o RH/gestão da empresa. Avise a empresa que o lote está pronto para conferência.' };
  if (!PUBLISH_ROLES.has(role)) return { ok: false, reason: 'Seu perfil não publica holerites.' };
  const s = batchSummary(items);
  // Lote já publicado pode publicar de novo se restou item casado (ex.: fora
  // das filiais de quem publicou antes); sem casado, não há o que publicar.
  if (!s.matched) return { ok: false, reason: batch?.status === 'published'
    ? 'Este lote já foi publicado e não tem item casado aguardando publicação.'
    : 'Nenhum holerite foi casado com um colaborador ainda. Atribua os colaboradores antes de publicar.' };
  return { ok: true, reason: s.unmatched ? s.unmatched + ' holerite(s) sem colaborador não serão publicados.' : '' };
}
function payslipState(row) {
  if (row?.status === 'superseded') return 'substituido';
  if (row?.ack_at) return 'ciente';
  if (row?.viewed_at) return 'visualizado';
  return 'novo';
}
function isNewVersion(row) {
  return row?.status === 'current' && Number(row?.version) > 1;
}
/* Painel: contadores vêm da API ({sem_holerite,pendente,visualizado,ciente});
   sem eles, recalcula pelo state de cada linha. */
function panelSummary(rows, counters) {
  if (counters) return {
    sem_holerite: counters.sem_holerite || 0, pendente: counters.pendente || 0,
    visualizado: counters.visualizado || 0, ciente: counters.ciente || 0,
  };
  const list = Array.isArray(rows) ? rows : [];
  const count = state => list.filter(r => r?.state === state).length;
  return { sem_holerite: count('sem_holerite'), pendente: count('pendente'),
    visualizado: count('visualizado'), ciente: count('ciente') };
}
const EMPLOYEE_STATUS_LABELS = { active: 'Ativo', leave: 'Afastado', inactive: 'Desligado' };
const employeeStatusLabel = status => EMPLOYEE_STATUS_LABELS[status] || '';
/* Espelhos de ponto da contabilidade, consulta POR PERÍODO (contrato da
   API, PR certus-api #310):
   - GET .../companies/:companyId/mirrors?competence=AAAA-MM -> {mirrors:[
     um período]}. Sem query: competências com fechamento + mês atual
     (lista de outros períodos). Também aceita ?from=AAAA-MM&to=AAAA-MM.
   - Cada período: {competence, status:'available'|'awaiting_closure',
     status_label:'Disponível'|'Aguardando fechamento', available, reason,
     message, employees_total, employees_closed, employees_pending,
     closed_at, employees:[{employee_id,employee_name,...}]}.
   - Aguardando fechamento: employees [], closed_at null e NENHUM download
     (a API responde 403). Download só com status 'available':
     GET .../mirrors/:competence/download[?employee_id=] (PDF, sem header). */
const mirrorsPath = (companyId, competence) =>
  '/api/accounting/companies/' + encodeURIComponent(companyId) + '/mirrors' +
  (validCompetence(competence) ? '?competence=' + encodeURIComponent(competence) : '');
const mirrorsPeriodPath = mirrorsPath;
const mirrorsDownloadPath = (companyId, competence) =>
  '/api/accounting/companies/' + encodeURIComponent(companyId) + '/mirrors/' +
  encodeURIComponent(competence) + '/download';
function mirrorStatus(m) {
  if (m?.status === 'available' || m?.available === true) return 'available';
  return 'awaiting_closure';
}
function normalizeMirror(m) {
  if (!validCompetence(m?.competence)) return null;
  const status = mirrorStatus(m);
  const available = status === 'available';
  const total = m.employees_total ?? null, closed = m.employees_closed ?? null;
  const pending = m.employees_pending ?? (total != null && closed != null
    ? Math.max(0, Number(total) - Number(closed)) : null);
  return {
    competence: m.competence, status, available, closed: available,
    status_label: String(m.status_label || '').trim() ||
      (available ? 'Disponível' : 'Aguardando fechamento'),
    message: String(m.message || '').trim() || (available
      ? 'Espelho fechado disponível para consulta e download.'
      : 'A empresa ainda não fechou o ponto deste período. Assim que fechar, o espelho fica disponível aqui.'),
    reason: m.reason || null,
    closed_at: available ? (m.closed_at || null) : null,
    employees_total: total, employees_closed: closed, employees_pending: pending,
    // Aguardando nunca expõe colaborador nem download individual.
    employees: available && Array.isArray(m.employees) ? m.employees.map(e => ({
      employee_id: e?.employee_id ?? e?.id ?? '',
      employee_name: e?.employee_name ?? e?.name ?? '',
      employee_status: e?.employee_status ?? e?.status ?? '',
      closed_at: e?.closed_at || null,
    })).filter(e => e.employee_id !== '') : [],
  };
}
function normalizeMirrors(data) {
  const seen = new Set();
  return asArray(data).map(normalizeMirror).filter(m => {
    if (!m || seen.has(m.competence)) return false;
    seen.add(m.competence); return true;
  }).sort((a, b) => b.competence.localeCompare(a.competence));
}
/* Período consultado dentro da resposta {mirrors:[...]}. Sem o período na
   resposta = aguardando fechamento (nunca libera download por ausência). */
function normalizeMirrorPeriod(data, competence) {
  const found = normalizeMirrors(data).find(m => m.competence === competence)
    || normalizeMirror(data?.mirror || data?.period || data);
  if (found && found.competence === competence) return found;
  return normalizeMirror({ competence, status: 'awaiting_closure' });
}
function friendlyError(err) {
  const msg = String(err?.message || err || '');
  if (/abort|timeout|timed out/i.test(msg)) return 'A conexão demorou demais e o envio foi interrompido. Confira em “Lotes” se ele chegou antes de tentar de novo, para não duplicar.';
  if (/failed to fetch|network|load failed|offline/i.test(msg)) return 'Sem conexão com a internet agora. Confira o sinal do celular e tente de novo.';
  if (/401|sessão expirada|unauthorized/i.test(msg)) return 'Sua sessão expirou por segurança. Entre novamente para continuar.';
  if (/403|forbidden/i.test(msg)) return 'Seu perfil não tem acesso a esta área. Se isso estiver errado, fale com a gestão da empresa.';
  if (/413|too large|payload/i.test(msg)) return 'Os arquivos são grandes demais para um envio só. Separe em dois lotes e tente de novo.';
  return msg || 'Não foi possível concluir agora. Tente novamente em instantes.';
}

const pure = Object.freeze({
  KINDS, kindLabel, MONTHS_SHORT, validCompetence, competenceLabel, currentCompetence,
  fmtBytes, fmtDateTime, maskCpfDisplay, validateFilesMeta, isPdfMagic,
  buildBatchPayload, companyHeaders, accountingLoginBody, normalizeCompanies,
  batchSummary, canPublish, canManageAccountingUser, accountingLinkFeedback, accountingLinkState, batchItemPreviewPath, ACCOUNTING_INVITE_MESSAGE, ACCOUNTING_OWNER_ONLY_MESSAGE, payslipState, isNewVersion, panelSummary, friendlyError,
  employeeStatusLabel,
  MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_FILES, COMPANY_HEADER, mirrorsPath, mirrorsPeriodPath, mirrorsDownloadPath, mirrorStatus, normalizeMirror, normalizeMirrors, normalizeMirrorPeriod,
});
if (typeof window !== 'undefined') window.CertusHoleritesPure = pure;
if (typeof document === 'undefined') return; // testes (node) só usam a lógica pura

/* ===== Modal próprio (confirmação, seletores, senha) ===== */
let modalSeq = 0;
function openModal(build, opts = {}) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'hol-overlay';
    const card = document.createElement('section');
    card.className = 'hol-modal' + (opts.wide ? ' hol-modal-wide' : '');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    overlay.append(card);
    document.body.append(overlay);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let settled = false;
    const close = value => {
      if (settled) return; settled = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      document.body.style.overflow = prevOverflow;
      try { opts.onClose?.(); } catch { /* limpeza da pré-visualização */ }
      resolve(value);
    };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); close(null); } };
    document.addEventListener('keydown', onKey, true);
    overlay.addEventListener('pointerdown', e => { if (e.target === overlay) close(null); });
    build(card, close);
    setTimeout(() => card.querySelector('[data-autofocus]')?.focus(), 30);
  });
}
function confirmModal({ title, body, okLabel = 'Confirmar', cancelLabel = 'Voltar' }) {
  return openModal((card, close) => {
    card.innerHTML = '<h2>' + esc(title) + '</h2><p>' + esc(body) + '</p>' +
      '<div class="hol-actions"><button type="button" class="hol-btn" data-cancel>' + esc(cancelLabel) + '</button>' +
      '<button type="button" class="hol-btn primary" data-ok data-autofocus>' + esc(okLabel) + '</button></div>';
    card.querySelector('[data-cancel]').onclick = () => close(false);
    card.querySelector('[data-ok]').onclick = () => close(true);
  }).then(v => v === true);
}
function infoModal({ title, bodyHtml, okLabel = 'Entendi' }) {
  return openModal((card, close) => {
    card.innerHTML = '<h2>' + esc(title) + '</h2>' + bodyHtml +
      '<div class="hol-actions"><button type="button" class="hol-btn primary" data-ok data-autofocus>' + esc(okLabel) + '</button></div>';
    card.querySelector('[data-ok]').onclick = () => close(true);
  });
}
/* Pré-visualização de PDF em modal próprio: abre e confere SEM baixar.
   O Chrome Android não renderiza PDF em iframe blob: (mostra o ícone de
   arquivo quebrado do print de 2026-12-26), então as páginas são
   desenhadas em canvas com PDF.js servido pelo próprio portal
   (vendor/pdfjs, sem CDN). Baixar continua ação separada e explícita;
   "Abrir em nova aba" só aparece se a renderização falhar. */
let pdfJsPromise = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfJsPromise) {
    pdfJsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/pdfjs/pdf.min.js?v=pdfjs-3.11.174';
      script.onload = () => {
        if (!window.pdfjsLib) { pdfJsPromise = null; reject(Error('Visualizador de PDF indisponível.')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.js?v=pdfjs-3.11.174';
        resolve(window.pdfjsLib);
      };
      script.onerror = () => { pdfJsPromise = null; reject(Error('Não foi possível carregar o visualizador de PDF.')); };
      document.head.append(script);
    });
  }
  return pdfJsPromise;
}
async function renderPdfPages(blob, container, isAlive) {
  const pdfjs = await loadPdfJs();
  const data = await blob.arrayBuffer();
  const task = pdfjs.getDocument({ data, standardFontDataUrl: './vendor/pdfjs/standard_fonts/' });
  const pdf = await task.promise;
  try {
    const width = Math.max(260, container.clientWidth - 2);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let n = 1; n <= pdf.numPages; n++) {
      if (!isAlive()) return;
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = document.createElement('canvas');
      canvas.className = 'hol-pdf-page';
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Página ' + n + ' de ' + pdf.numPages + ' do PDF');
      container.append(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      page.cleanup();
    }
  } finally {
    try { await pdf.destroy(); } catch { /* documento já fechado */ }
  }
}
function pdfPreviewModal({ title, subtitle = '', loadBlob, downloadName = 'holerite.pdf' }) {
  let objectUrl = '';
  return openModal((card, close) => {
    /* Título/subtítulo podem trazer nome de arquivo e de colaborador:
       entram por textContent, nunca por innerHTML (achado 6). */
    card.innerHTML = '<div class="hol-pdf-head"><div><h2 data-pdf-title></h2>' +
      '<p data-pdf-subtitle hidden></p></div>' +
      '<button type="button" class="hol-pdf-close" data-close aria-label="Fechar pré-visualização">×</button></div>' +
      '<div class="hol-pdf-body"><div class="hol-loading"><span class="hol-spinner" aria-hidden="true"></span>Abrindo o PDF para conferência…</div></div>' +
      '<div class="hol-actions"><button type="button" class="hol-btn" data-close>Fechar</button></div>';
    card.querySelector('[data-pdf-title]').textContent = String(title || 'Holerite');
    const subtitleEl = card.querySelector('[data-pdf-subtitle]');
    subtitleEl.textContent = String(subtitle || '');
    subtitleEl.hidden = !subtitle;
    card.querySelectorAll('[data-close]').forEach(b => b.onclick = () => close(null));
    const body = card.querySelector('.hol-pdf-body');
    const actions = card.querySelector('.hol-actions');
    Promise.resolve().then(loadBlob).then(async blob => {
      if (!card.isConnected) return;
      if (!blob || !blob.size) throw Error('O PDF veio vazio. Tente de novo; se continuar, peça para a contabilidade reenviar o arquivo.');
      const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
      objectUrl = URL.createObjectURL(pdfBlob);
      /* Baixar é botão separado e explícito, fora da visualização. */
      actions.innerHTML = '';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button'; closeBtn.className = 'hol-btn'; closeBtn.textContent = 'Fechar';
      closeBtn.onclick = () => close(null);
      const downloadLink = document.createElement('a');
      downloadLink.className = 'hol-btn primary hol-btn-link';
      downloadLink.href = objectUrl;
      downloadLink.download = String(downloadName || 'holerite.pdf');
      downloadLink.textContent = 'Baixar PDF';
      actions.append(closeBtn, downloadLink);
      const pages = document.createElement('div');
      pages.className = 'hol-pdf-pages';
      body.innerHTML = '';
      body.append(pages);
      try {
        await renderPdfPages(pdfBlob, pages, () => card.isConnected);
        if (!card.isConnected) return;
        if (!pages.querySelector('canvas')) throw Error('Nenhuma página renderizada.');
      } catch (renderError) {
        if (!card.isConnected) return;
        pages.remove();
        const fallback = document.createElement('p');
        fallback.className = 'hol-pdf-fallback';
        fallback.append('Não foi possível mostrar o PDF aqui dentro. ');
        const openTab = document.createElement('a');
        openTab.href = objectUrl; openTab.target = '_blank'; openTab.rel = 'noopener';
        openTab.textContent = 'Abrir em nova aba';
        fallback.append(openTab, ' — continua sendo só visualização, sem baixar.');
        body.append(fallback);
      }
    }).catch(e => {
      if (!card.isConnected) return;
      body.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'hol-error'; box.setAttribute('role', 'alert');
      const strong = document.createElement('strong');
      strong.textContent = 'Não foi possível abrir o PDF';
      const p = document.createElement('p');
      p.textContent = friendlyError(e);
      box.append(strong, p);
      body.append(box);
    });
  }, { wide: true, onClose: () => { if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 4000); } });
}
/* Baixar de verdade (ação separada da visualização): blob + download. */
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.target = '_blank'; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/* Seletor próprio pesquisável (empresa, tipo, colaborador). */
function pickModal({ title, hint = '', options, selectedId = '', searchable = false, searchPlaceholder = 'Buscar…' }) {
  return openModal((card, close) => {
    const id = 'hol-pick-' + (++modalSeq);
    card.innerHTML = '<h2>' + esc(title) + '</h2>' + (hint ? '<p>' + esc(hint) + '</p>' : '') +
      (searchable ? '<input class="hol-input" id="' + id + '" type="search" autocomplete="off" placeholder="' + esc(searchPlaceholder) + '" data-autofocus>' : '') +
      '<div class="hol-list" role="listbox"></div>' +
      '<div class="hol-actions"><button type="button" class="hol-btn" data-cancel>Voltar</button></div>';
    const list = card.querySelector('.hol-list');
    const draw = q => {
      const rows = options.filter(o => !q || norm(o.label + ' ' + (o.sub || '')).includes(norm(q)));
      list.innerHTML = rows.length ? rows.slice(0, 200).map(o =>
        '<button type="button" class="hol-opt" role="option" aria-selected="' + (String(o.id) === String(selectedId)) + '" data-id="' + esc(o.id) + '"><span>' + esc(o.label) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</span>' + (String(o.id) === String(selectedId) ? '<span aria-hidden="true">✓</span>' : '') + '</button>').join('')
        : '<p>Nada encontrado com esse nome. Confira a escrita e tente de novo.</p>';
      list.querySelectorAll('[data-id]').forEach(b => b.onclick = () => close(options.find(o => String(o.id) === b.dataset.id) || null));
    };
    draw('');
    card.querySelector('[data-cancel]').onclick = () => close(null);
    const search = card.querySelector('#' + id);
    if (search) search.oninput = () => draw(search.value);
  });
}
/* Motivo obrigatório da atribuição manual (item 22): fica registrado
   com quem fez e de quem para quem o holerite foi atribuído. */
function assignReasonModal({ fromLabel, toLabel }) {
  return openModal((card, close) => {
    card.innerHTML = '<h2>Motivo da atribuição manual</h2>' +
      '<p>De <strong>' + esc(fromLabel || 'sem colaborador') + '</strong> para <strong>' + esc(toLabel) + '</strong>. ' +
      'O motivo fica registrado com o seu nome nesta atribuição.</p>' +
      '<label>Motivo<textarea class="hol-input" data-reason rows="3" maxlength="500" data-autofocus ' +
      'placeholder="Ex.: CPF do PDF estava com dígito trocado; conferido com o RH."></textarea></label>' +
      '<p class="hol-block-reason" data-error hidden></p>' +
      '<div class="hol-actions"><button type="button" class="hol-btn" data-cancel>Voltar</button>' +
      '<button type="button" class="hol-btn primary" data-ok>Atribuir com este motivo</button></div>';
    const field = card.querySelector('[data-reason]');
    const error = card.querySelector('[data-error]');
    card.querySelector('[data-cancel]').onclick = () => close(null);
    card.querySelector('[data-ok]').onclick = () => {
      const reason = field.value.trim();
      if (reason.length < 5) {
        error.hidden = false;
        error.textContent = 'Informe o motivo (pelo menos 5 caracteres) para registrar a atribuição.';
        field.focus(); return;
      }
      close(reason);
    };
  });
}
/* Seletor próprio de competência (mês/ano) — nunca o calendário nativo. */
function competenceModal(current) {
  return openModal((card, close) => {
    let [year, month] = validCompetence(current) ? current.split('-').map(Number) : currentCompetence().split('-').map(Number);
    const draw = () => {
      card.innerHTML = '<h2>Competência do holerite</h2><p>Escolha o mês e o ano a que o holerite se refere.</p>' +
        '<div class="hol-year"><button type="button" data-y="-1" aria-label="Ano anterior">‹</button><b>' + year + '</b><button type="button" data-y="1" aria-label="Próximo ano">›</button></div>' +
        '<div class="hol-months">' + MONTHS_SHORT.map((m, i) =>
          '<button type="button" class="hol-month" data-m="' + (i + 1) + '" aria-selected="' + (i + 1 === month) + '">' + m + '</button>').join('') + '</div>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-cancel>Voltar</button>' +
        '<button type="button" class="hol-btn primary" data-ok data-autofocus>Usar ' + esc(MONTHS[month - 1]) + ' de ' + year + '</button></div>';
      card.querySelectorAll('[data-y]').forEach(b => b.onclick = () => { year = Math.min(2100, Math.max(2000, year + Number(b.dataset.y))); draw(); });
      card.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { month = Number(b.dataset.m); draw(); });
      card.querySelector('[data-cancel]').onclick = () => close(null);
      card.querySelector('[data-ok]').onclick = () => close(year + '-' + String(month).padStart(2, '0'));
    };
    draw();
  });
}

/* ===== Cliente da API do módulo =====
   ctx: {apiBase, getToken, user, onSessionExpired, onMessage} */
function makeClient(ctx) {
  const role = ctx.user?.role || '';
  let companyId = '';
  async function request(path, opts = {}) {
    const url = ctx.apiBase + path;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 30000);
    let r;
    try {
      r = await fetch(url, {
        method: opts.method || 'GET',
        headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), Authorization: 'Bearer ' + ctx.getToken(), ...(opts.skipCompany ? {} : companyHeaders(role, companyId)), ...(opts.headers || {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal, cache: 'no-store',
      });
    } catch (e) { throw Error(friendlyError(e)); } finally { clearTimeout(timer); }
    if (r.status === 401 && !opts.keepSession) { ctx.onSessionExpired?.(); throw Error('Sua sessão expirou por segurança. Entre novamente para continuar.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(friendlyError(new Error(data.error || ('Falha na API (' + r.status + ')'))));
      err.status = r.status; err.code = data.code || '';
      throw err;
    }
    return data;
  }
  /* Envio do lote com progresso real (XHR). A API não tem chave de
     idempotência: repetir após queda pode gerar um segundo lote (a API
     aceita e avisa dos já publicados) — por isso o texto de erro manda
     conferir em "Lotes" antes de reenviar. */
  function uploadBatch(payload, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', ctx.apiBase + '/api/payslips/batches');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('Authorization', 'Bearer ' + ctx.getToken());
      for (const [k, v] of Object.entries(companyHeaders(role, companyId))) xhr.setRequestHeader(k, v);
      xhr.timeout = 180000;
      xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = () => {
        let data = {}; try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status === 401) { ctx.onSessionExpired?.(); reject(Error('Sua sessão expirou por segurança. Entre novamente para continuar.')); return; }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(Error(friendlyError(new Error(data.error || ('Falha na API (' + xhr.status + ')')))));
      };
      xhr.onerror = () => reject(Error('Sem conexão com a internet agora. Confira em “Lotes” se o envio chegou; se não chegou, toque em “Tentar de novo”.'));
      xhr.ontimeout = () => reject(Error('O envio demorou demais e foi interrompido. Confira em “Lotes” se ele chegou antes de tocar em “Tentar de novo”, para não duplicar.'));
      xhr.onabort = () => reject(Error('Envio cancelado. Se ele já tiver chegado ao servidor, confira em “Lotes” antes de enviar de novo.'));
      xhr.send(JSON.stringify(payload));
      uploadBatch.cancel = () => xhr.abort();
    });
  }
  async function downloadPath(path) {
    const r = await fetch(ctx.apiBase + path,
      { headers: { Authorization: 'Bearer ' + ctx.getToken(), Accept: 'application/pdf' }, cache: 'no-store' });
    if (r.status === 401) { ctx.onSessionExpired?.(); throw Error('Sua sessão expirou por segurança. Entre novamente para continuar.'); }
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Error(friendlyError(new Error(d.error || 'Não foi possível baixar o PDF agora.'))); }
    return r.blob();
  }
  /* Mesmo PDF autenticado serve para pré-visualizar (modal, sem baixar) e
     para baixar. Na visualização vai ?preview=1 para a API poder auditar
     como visualização, não download; API sem esse parâmetro ignora e
     devolve o PDF igual. */
  async function downloadPdf(id, opts = {}) {
    const r = await fetch(ctx.apiBase + '/api/payslips/' + encodeURIComponent(id) + '/download' + (opts.preview ? '?preview=1' : ''),
      { headers: { Authorization: 'Bearer ' + ctx.getToken(), Accept: 'application/pdf', ...companyHeaders(role, companyId) }, cache: 'no-store' });
    if (r.status === 401) { ctx.onSessionExpired?.(); throw Error('Sua sessão expirou por segurança. Entre novamente para continuar.'); }
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Error(friendlyError(new Error(d.error || 'Não foi possível abrir o PDF agora.'))); }
    return r.blob();
  }
  /* Conferência do lote: PDF do ITEM (ainda não publicado) pela rota de
     pré-visualização do item, auditada pela API como visualização.
     Não usa a rota do holerite publicado — antes de publicar ela nem
     existe para este item (era o 404 do achado 6). */
  async function previewBatchItem(batchId, itemId) {
    const r = await fetch(ctx.apiBase + batchItemPreviewPath(batchId, itemId),
      { headers: { Authorization: 'Bearer ' + ctx.getToken(), Accept: 'application/pdf', ...companyHeaders(role, companyId) }, cache: 'no-store' });
    if (r.status === 401) { ctx.onSessionExpired?.(); throw Error('Sua sessão expirou por segurança. Entre novamente para continuar.'); }
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Error(friendlyError(new Error(d.error || 'Não foi possível abrir a pré-visualização deste holerite agora.'))); }
    return r.blob();
  }
  /* Lista mínima do módulo (contabilidade recebe 403 em /api/employees):
     GET /api/payslips/employees -> {items:[{id,name,cpf_masked,status}]}. */
  async function employees() {
    const items = asArray(await request('/api/payslips/employees'));
    return items.map(e => ({
      id: String(e.id), name: String(e.name || 'Colaborador'),
      sub: [e.cpf_masked ? 'CPF ' + maskCpfDisplay(e.cpf_masked) : '', employeeStatusLabel(e.status)].filter(Boolean).join(' · '),
    }));
  }
  return { request, uploadBatch, downloadPdf, previewBatchItem, downloadPath, employees, setCompany: id => { companyId = String(id || ''); }, getCompany: () => companyId };
}

/* ===== Tela principal (gestão / contabilidade) ===== */
let mountSeq = 0;
function renderPage() { return '<div class="hol" id="holerites-root"><div class="hol-loading"><span class="hol-spinner" aria-hidden="true"></span>Carregando holerites…</div></div>'; }

function mount(root, ctx) {
  const seq = ++mountSeq;
  const alive = () => seq === mountSeq && root.isConnected;
  const client = makeClient(ctx);
  const role = ctx.user?.role || '';
  const isAccounting = role === 'accounting';
  const canManageAccounting = canManageAccountingUser(ctx.user);
  const state = {
    tab: 'enviar', companies: null, company: null, // contabilidade
    competence: currentCompetence(), kind: 'mensal', files: [], // {file,name,size}
    sending: false, progress: 0, sendError: '', lastPayload: null,
    batches: null, batch: null, items: [], itemFilter: 'all', itemSearch: '', itemShown: PAGE,
    panelCompetence: currentCompetence(), panel: null, panelSearch: '', panelShown: PAGE,
    accountingUsers: null, employeesCache: null, busy: false, mirrors: null, mirrorPeriod: null, mirrorCompetence: currentCompetence(), busyMirror: '', busyPreview: '', batchWarning: '', panelCounters: null,
  };
  const companyName = () => isAccounting ? (state.company?.name || '') : (ctx.user?.company?.name || 'Sua empresa');
  const say = (msg, bad) => ctx.onMessage?.(msg, bad);

  function companyBanner() {
    if (!isAccounting) return '<div class="hol-company"><div><small>EMPRESA</small><b>' + esc(companyName()) + '</b></div></div>';
    return '<div class="hol-company"><div><small>EMPRESA SELECIONADA</small><b>' + esc(companyName()) + '</b></div>' +
      '<button type="button" class="hol-btn" data-act="switch-company" ' + (state.sending ? 'disabled' : '') + '>Trocar de empresa</button></div>' +
      '<p class="hol-muted">Confira o nome acima antes de enviar: o lote vai só para esta empresa.</p>';
  }
  function tabs() {
    const defs = [['enviar', 'Enviar lote'], ['lotes', 'Lotes'], ['ciencia', 'Ciência dos colaboradores']];
    if (isAccounting) defs.push(['espelhos', 'Espelhos de ponto']);
    if (canManageAccounting) defs.push(['contabilidade', 'Cadastrar contabilidade']);
    return '<div class="hol-tabs" role="tablist" aria-label="Holerites">' + defs.map(([k, label]) =>
      '<button type="button" role="tab" class="hol-tab" data-tab="' + k + '" aria-selected="' + (state.tab === k) + '">' + label + '</button>').join('') + '</div>';
  }
  /* Botão grande no topo: cadastrar a contabilidade não pode ficar escondido
     numa aba no fim da lista. Abre o formulário de associação existente. */
  function accountingCta() {
    if (!canManageAccounting) return '';
    return '<button type="button" class="hol-cta-accounting" data-act="open-accounting">' +
      '<span class="hol-cta-title">Cadastrar contabilidade</span>' +
      '<span class="hol-cta-sub">Convide a contabilidade desta empresa pelo nome e e-mail. Ela confirma pelo link do e-mail, define a própria senha e entra com login próprio.</span></button>';
  }
  function loading(text) { return '<div class="hol-loading"><span class="hol-spinner" aria-hidden="true"></span>' + esc(text) + '</div>'; }
  function errorBox(msg, retryAct) {
    return '<div class="hol-error" role="alert"><strong>Não deu certo agora</strong><p>' + esc(msg) + '</p>' +
      (retryAct ? '<div class="hol-actions"><button type="button" class="hol-btn primary" data-act="' + retryAct + '">Tentar de novo</button></div>' : '') + '</div>';
  }

  /* ---------- Contabilidade: Minhas empresas ---------- */
  async function loadCompanies() {
    root.innerHTML = '<div class="hol">' + loading('Buscando suas empresas…') + '</div>';
    try {
      state.companies = normalizeCompanies(await client.request('/api/accounting/companies', { skipCompany: true }));
      if (!alive()) return;
      if (!state.companies.length) {
        root.innerHTML = '<div class="hol"><h2>Minhas empresas</h2><div class="hol-empty"><strong>Nenhuma empresa vinculada ainda</strong>' +
          '<p>Quando uma empresa associar a sua contabilidade no Certus, ela aparece aqui. Peça para a gestão da empresa fazer a associação pelo e-mail ' + esc(ctx.user?.email || 'da sua conta') + '.</p>' +
          '<div class="hol-actions"><button type="button" class="hol-btn primary" data-act="reload-companies">Atualizar</button></div></div></div>';
        bindCommon(); return;
      }
      if (state.companies.length === 1 && !state.company) { await enterCompany(state.companies[0]); return; }
      drawCompanies();
    } catch (e) {
      if (!alive()) return;
      root.innerHTML = '<div class="hol"><h2>Minhas empresas</h2>' + errorBox(friendlyError(e), 'reload-companies') + '</div>';
      bindCommon();
    }
  }
  function drawCompanies() {
    root.innerHTML = '<div class="hol"><h2>Minhas empresas</h2><p>Escolha a empresa para enviar e acompanhar os holerites. Cada empresa fica separada da outra.</p>' +
      state.companies.map(c => '<article class="hol-card"><div class="hol-row"><div class="hol-row-main"><b>' + esc(c.name) + '</b>' +
        (c.linked_at ? '<small>Vinculada em ' + esc(fmtDateTime(c.linked_at)) + '</small>' : '') + '</div>' +
        '<div class="hol-actions"><button type="button" class="hol-btn primary" data-company="' + esc(c.id) + '">Abrir holerites</button></div></div></article>').join('') + '</div>';
    root.querySelectorAll('[data-company]').forEach(b => b.onclick = () => {
      const c = state.companies.find(x => x.id === b.dataset.company);
      if (c) enterCompany(c);
    });
  }
  async function enterCompany(company) {
    // Trocar de empresa limpa tudo que era da anterior: nunca mistura lote.
    state.company = company;
    client.setCompany(company.id);
    state.files = []; state.batches = null; state.batch = null; state.items = [];
    state.panel = null; state.panelCounters = null; state.mirrors = null; state.mirrorPeriod = null; state.employeesCache = null; state.batchWarning = ''; state.sendError = ''; state.lastPayload = null;     state.tab = 'enviar';
    const org = document.querySelector('#org'); if (org) org.textContent = company.name;
    const crumb = document.querySelector('#crumb'); if (crumb) crumb.textContent = company.name;
    draw();
  }
  async function switchCompany() {
    if (state.sending) { say('Aguarde o envio terminar para trocar de empresa.', true); return; }
    if (state.files.length) {
      const ok = await confirmModal({ title: 'Trocar de empresa?', body: 'Você escolheu ' + state.files.length + ' arquivo(s) para ' + companyName() + ' e ainda não enviou. Ao trocar, essa escolha é apagada para não misturar as empresas.', okLabel: 'Trocar e apagar a escolha' });
      if (!ok) return;
    }
    const picked = await pickModal({
      title: 'Minhas empresas', hint: 'Os holerites de cada empresa ficam separados.',
      searchable: state.companies.length > 6, searchPlaceholder: 'Buscar empresa…',
      selectedId: state.company?.id,
      options: state.companies.map(c => ({ id: c.id, label: c.name, sub: c.linked_at ? 'Vinculada em ' + fmtDateTime(c.linked_at) : '' })),
    });
    if (!picked || String(picked.id) === String(state.company?.id)) return;
    const c = state.companies.find(x => x.id === String(picked.id));
    if (c) enterCompany(c);
  }

  /* ---------- Enviar lote ---------- */
  function drawUpload() {
    const check = state.files.length ? validateFilesMeta(state.files) : null;
    return '<section class="hol-card"><h3>Enviar holerites</h3>' +
      '<p class="hol-muted">Pode ser um PDF único com todos os holerites ou vários PDFs, um por colaborador. O sistema separa e casa cada um com o colaborador; nada é publicado sem a conferência.</p>' +
      '<div class="hol-field"><span>Competência (mês e ano)</span><button type="button" class="hol-pick" data-act="pick-competence"><span>' + esc(competenceLabel(state.competence)) + '</span><span class="hol-chev" aria-hidden="true">›</span></button></div>' +
      '<div class="hol-field"><span>Tipo</span><button type="button" class="hol-pick" data-act="pick-kind"><span>' + esc(kindLabel(state.kind)) + '</span><span class="hol-chev" aria-hidden="true">›</span></button></div>' +
      '<div class="hol-field"><span>Arquivos PDF</span>' +
      '<input type="file" id="hol-files" accept="application/pdf,.pdf" multiple hidden>' +
      '<button type="button" class="hol-pick" data-act="pick-files"><span>' + (state.files.length ? state.files.length + ' arquivo(s) escolhido(s)' : 'Escolher PDF(s)…') + '</span><span class="hol-chev" aria-hidden="true">›</span></button>' +
      '<p class="hol-hint">Até ' + fmtBytes(MAX_FILE_BYTES) + ' por arquivo, ' + fmtBytes(MAX_TOTAL_BYTES) + ' no envio e ' + MAX_FILES + ' arquivos. Se passar, envie em dois lotes.</p></div>' +
      (state.files.length ? '<div class="hol-files">' + state.files.map((f, i) =>
        '<div class="hol-file"><div><b>' + esc(f.name) + '</b><small>' + fmtBytes(f.size) + '</small></div>' +
        '<span class="hol-file-actions"><button type="button" data-preview-file="' + i + '" ' + (state.sending ? 'disabled' : '') + '>Visualizar</button>' +
        '<button type="button" data-remove-file="' + i + '" ' + (state.sending ? 'disabled' : '') + '>Remover</button></span></div>').join('') + '</div>' +
        '<p class="hol-hint">Toque em “Visualizar” para conferir o PDF aqui mesmo, antes de enviar. Visualizar não envia nem baixa nada.</p>' : '') +
      (check && !check.ok ? '<div class="hol-error" role="alert"><strong>Confira os arquivos</strong>' + check.errors.map(e => '<p>' + esc(e) + '</p>').join('') + '</div>' : '') +
      (state.sending ? '<div class="hol-progress" role="progressbar" aria-valuenow="' + state.progress + '" aria-valuemin="0" aria-valuemax="100"><div style="width:' + state.progress + '%"></div></div>' +
        '<p class="hol-muted">Enviando para ' + esc(companyName()) + '… ' + state.progress + '%. Não feche esta tela.</p>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-act="cancel-send">Cancelar envio</button></div>' : '') +
      (state.sendError ? errorBox(state.sendError, state.lastPayload ? 'retry-send' : '') : '') +
      (!state.sending ? '<div class="hol-actions"><button type="button" class="hol-btn primary" data-act="send" ' + (!state.files.length || (check && !check.ok) ? 'disabled' : '') + '>Enviar lote para conferência</button></div>' +
        (!state.files.length ? '<p class="hol-block-reason">Escolha pelo menos um PDF para enviar.</p>' : '') : '') +
      '</section>';
  }
  async function readFilesBase64() {
    const out = [];
    for (const f of state.files) {
      const buf = new Uint8Array(await f.file.arrayBuffer());
      if (!isPdfMagic(buf)) throw Error('“' + f.name + '” não é um PDF válido por dentro, mesmo com nome .pdf. Gere o arquivo de novo no sistema da folha e tente outra vez.');
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      out.push({ name: f.name, data_base64: btoa(bin) });
    }
    return out;
  }
  async function sendBatch(isRetry) {
    if (state.sending) return;
    if (!navigator.onLine) { state.sendError = 'Você está sem internet agora. Quando o sinal voltar, toque em “Tentar de novo”.'; draw(); return; }
    if (!isRetry) {
      const check = validateFilesMeta(state.files);
      if (!check.ok) { draw(); return; }
      const ok = await confirmModal({
        title: 'Enviar este lote?',
        body: 'Empresa: ' + companyName() + '\nCompetência: ' + competenceLabel(state.competence) + '\nTipo: ' + kindLabel(state.kind) + '\nArquivos: ' + state.files.length + ' (' + fmtBytes(check.total) + ')\n\nDepois do envio você confere colaborador por colaborador antes de qualquer publicação.',
        okLabel: 'Enviar lote',
      });
      if (!ok) return;
      try { state.lastPayload = buildBatchPayload(state.competence, state.kind, await readFilesBase64()); }
      catch (e) { state.sendError = friendlyError(e); draw(); return; }
    }
    state.sending = true; state.progress = 0; state.sendError = ''; draw();
    try {
      const batch = await client.uploadBatch(state.lastPayload, p => { if (p !== state.progress && (p === 100 || Math.abs(p - state.progress) >= 5)) { state.progress = p; if (alive()) draw(); } });
      if (!alive()) return;
      state.sending = false; state.files = []; state.lastPayload = null; state.batchWarning = batch?.batch?.warning || '';
            say('Lote enviado para ' + companyName() + '. Confira os colaboradores antes de publicar.');
      await openBatch(batch?.id || batch?.batch?.id, batch);
    } catch (e) {
      if (!alive()) return;
      state.sending = false; state.sendError = friendlyError(e); draw();
    }
  }

  /* ---------- Lotes e conferência ---------- */
  function batchStatusLabel(b) {
    if (b?.status === 'published') return ['Publicado', 'ok'];
    return ['Aguardando conferência', 'warn'];
  }
  async function loadBatches() {
    state.batches = null; draw();
    try { state.batches = asArray(await client.request('/api/payslips/batches')); }
    catch (e) { state.batches = { error: friendlyError(e) }; }
    if (alive()) draw();
  }
  function drawBatches() {
    if (state.batch) return drawReview();
    if (state.batches === null) return loading('Buscando os lotes…');
    if (state.batches.error) return errorBox(state.batches.error, 'reload-batches');
    if (!state.batches.length) return '<div class="hol-empty"><strong>Nenhum lote enviado ainda</strong><p>Envie o primeiro lote na aba “Enviar lote”. Ele aparece aqui para conferência antes de publicar.</p></div>';
    return state.batches.map(b => {
      const c = b.counters || {};
      const [label, cls] = batchStatusLabel(b);
      const counts = (c.matched || 0) + ' casado(s) · ' + (c.unmatched || 0) + ' sem colaborador' +
        (c.published ? ' · ' + c.published + ' publicado(s)' : '');
      return '<article class="hol-card"><div class="hol-row"><div class="hol-row-main"><b>' + esc(competenceLabel(b.competence)) + ' · ' + esc(kindLabel(b.kind)) + '</b>' +
        '<small>' + esc(counts) + (b.created_at ? ' · enviado em ' + esc(fmtDateTime(b.created_at)) : '') + '</small></div>' +
        '<span class="hol-chip ' + cls + '">' + label + '</span>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-open-batch="' + esc(b.id) + '">Conferir</button></div></div></article>';
    }).join('');
  }
  async function openBatch(id, known) {
    state.tab = 'lotes';
    if (!id && known?.items) { state.batch = known; state.items = known.items; draw(); return; }
    root.innerHTML = '<div class="hol">' + companyBanner() + tabs() + loading('Abrindo a conferência do lote…') + '</div>';
    bindCommon();
    try {
      const d = await client.request('/api/payslips/batches/' + encodeURIComponent(id));
      if (!alive()) return;
      state.batch = d.batch || d;
      state.items = asArray(d.items ? d : state.batch);
      state.itemFilter = 'all'; state.itemSearch = ''; state.itemShown = PAGE;
    } catch (e) {
      if (!alive()) return;
      state.batch = null;
      root.innerHTML = '<div class="hol">' + companyBanner() + tabs() + errorBox(friendlyError(e), 'reload-batches') + '</div>';
      bindCommon(); return;
    }
    draw();
  }
  function drawReview() {
    const b = state.batch, s = batchSummary(state.items);
    const pub = canPublish(role, b, state.items);
    const filtered = state.items.filter(i =>
      (state.itemFilter === 'all' || i.status === state.itemFilter) &&
      (!state.itemSearch || norm((i.employee_name || '') + ' ' + (i.source_file_name || '') + ' ' + (i.reason_label || '')).includes(norm(state.itemSearch))));
    const shown = filtered.slice(0, state.itemShown);
    const itemRow = i => {
      const matched = i.status === 'matched', discarded = i.status === 'discarded', published = i.status === 'published';
      const chip = published ? ['Publicado', 'ok'] : matched ? ['Casado', 'ok'] : discarded ? ['Descartado', 'dark'] : ['Sem colaborador', 'warn'];
      return '<div class="hol-row"><div class="hol-row-main"><b>' + esc(i.employee_name || i.source_file_name || 'Holerite sem nome') + '</b>' +
        '<small>' + [i.cpf_masked ? 'CPF ' + esc(maskCpfDisplay(i.cpf_masked)) : '', employeeStatusLabel(i.employee_status), i.source_file_name ? esc(i.source_file_name) : '', i.page_number ? 'página ' + esc(i.page_number) : '', discarded || published || matched ? '' : esc(i.reason_label || 'Não casou com nenhum colaborador.')].filter(Boolean).join(' · ') + '</small>' +
        (i.manual_assign ? '<small>Atribuído manualmente por ' + esc(i.manual_assign.by_label || i.manual_assign.by_type || 'gestão') +
          ': de ' + esc(i.manual_assign.from_name || 'sem colaborador') + ' para ' + esc(i.employee_name || 'colaborador') +
          ' — motivo: ' + esc(i.manual_assign.reason || '') + '</small>' : '') + '</div>' +
        '<span class="hol-chip ' + chip[1] + '">' + chip[0] + '</span>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-preview-item="' + esc(i.id) + '" ' + (state.busyPreview ? 'disabled' : '') + '>' +
          (state.busyPreview === String(i.id) ? 'Abrindo…' : 'Visualizar PDF') + '</button>' +
        (!discarded && !published ?
          '<button type="button" class="hol-btn" data-assign="' + esc(i.id) + '">' + (matched ? 'Trocar colaborador' : 'Atribuir colaborador') + '</button>' +
          '<button type="button" class="hol-btn ghost" data-discard="' + esc(i.id) + '">Descartar</button>' : '') +
        '</div></div>';
    };
    return '<section class="hol-card"><h3>Conferência — ' + esc(competenceLabel(b.competence)) + ' · ' + esc(kindLabel(b.kind)) + '</h3>' +
      '<p class="hol-muted">Empresa: <strong>' + esc(companyName()) + '</strong>. Toque em “Visualizar PDF” para abrir e conferir cada holerite antes de atribuir ou publicar — visualizar não baixa o arquivo. Só os casados são publicados; quem estiver errado, atribua ao colaborador certo ou descarte.</p>' +
      (state.batchWarning ? '<div class="hol-notice"><strong>Atenção:</strong> ' + esc(state.batchWarning) + '</div>' : '') +
      '<div class="hol-summary"><span class="hol-chip ok">' + s.matched + ' casado(s)</span><span class="hol-chip warn">' + s.unmatched + ' sem colaborador</span>' +
      (s.published ? '<span class="hol-chip ok">' + s.published + ' publicado(s)</span>' : '') +
      (s.discarded ? '<span class="hol-chip dark">' + s.discarded + ' descartado(s)</span>' : '') + '</div>' +
      '<div class="hol-field"><input class="hol-input" type="search" id="hol-item-search" placeholder="Buscar por nome…" value="' + esc(state.itemSearch) + '" autocomplete="off"></div>' +
      '<div class="hol-filter" role="group" aria-label="Filtrar conferência">' +
      [['all', 'Todos'], ['unmatched', 'Sem colaborador'], ['matched', 'Casados']].map(([k, l]) =>
        '<button type="button" class="hol-tab" data-item-filter="' + k + '" aria-selected="' + (state.itemFilter === k) + '">' + l + '</button>').join('') + '</div>' +
      (shown.length ? shown.map(itemRow).join('') : '<div class="hol-empty"><strong>Nada aqui neste filtro</strong><p>Troque o filtro ou limpe a busca para ver os outros holerites do lote.</p></div>') +
      (filtered.length > state.itemShown ? '<div class="hol-actions"><button type="button" class="hol-btn" data-act="more-items">Mostrar mais (' + (filtered.length - state.itemShown) + ' restantes)</button></div>' : '') +
      (isAccounting ? '<div class="hol-notice"><strong>Quem publica é o RH/gestão da empresa.</strong> Quando a conferência estiver pronta, avise a empresa para publicar.</div>' : '') +
      '<div class="hol-actions"><button type="button" class="hol-btn" data-act="back-batches">Voltar aos lotes</button>' +
      (PUBLISH_ROLES.has(role) ? '<button type="button" class="hol-btn primary" data-act="publish" ' + (pub.ok && !state.busy ? '' : 'disabled') + '>Publicar para os colaboradores</button>' : '') + '</div>' +
      (PUBLISH_ROLES.has(role) && !pub.ok ? '<p class="hol-block-reason">' + esc(pub.reason) + '</p>' : '') +
      (PUBLISH_ROLES.has(role) && pub.ok && pub.reason ? '<p class="hol-block-reason">' + esc(pub.reason) + '</p>' : '') +
      '</section>';
  }
  /* Pré-visualização na conferência: abre o PDF do item no modal, sem
     baixar, pela rota de preview do item do lote. Vale para casado,
     sem colaborador e já publicado. Baixar é o botão separado do modal. */
  async function previewItem(itemId) {
    const item = state.items.find(i => String(i.id) === String(itemId));
    state.busyPreview = String(itemId); draw();
    try {
      await pdfPreviewModal({
        title: item?.employee_name || item?.source_file_name || 'Holerite',
        subtitle: [companyName(), competenceLabel(state.batch?.competence), kindLabel(state.batch?.kind),
          item?.employee_name && item?.source_file_name ? item.source_file_name : '',
          item?.cpf_masked ? 'CPF ' + maskCpfDisplay(item.cpf_masked) : '',
          item?.page_number ? 'página ' + item.page_number : ''].filter(Boolean).join(' · '),
        downloadName: 'holerite-' + (state.batch?.competence || 'certus') + '-' + (state.batch?.kind || 'mensal') + '.pdf',
        loadBlob: () => client.previewBatchItem(state.batch?.id, itemId),
      });
    } finally { state.busyPreview = ''; if (alive()) draw(); }
  }
  /* Pré-visualização do arquivo escolhido, ainda no aparelho, antes de
     enviar o lote: nada sai do celular nesta conferência. */
  async function previewLocalFile(index) {
    const f = state.files[Number(index)];
    if (!f?.file) return;
    await pdfPreviewModal({
      title: f.name,
      subtitle: companyName() + ' · ' + competenceLabel(state.competence) + ' · ' + kindLabel(state.kind) + ' · ainda não enviado',
      downloadName: f.name,
      loadBlob: async () => f.file,
    });
  }
  async function assignItem(itemId) {
    try {
      if (!state.employeesCache) { say('Buscando os colaboradores…'); state.employeesCache = await client.employees(); }
    } catch (e) { say(friendlyError(e), true); return; }
    if (!state.employeesCache.length) { await infoModal({ title: 'Nenhum colaborador cadastrado', bodyHtml: '<p>Esta empresa ainda não tem colaboradores cadastrados no Certus. Cadastre os colaboradores antes de atribuir os holerites.</p>' }); return; }
    const item = state.items.find(i => String(i.id) === String(itemId));
    const picked = await pickModal({
      title: 'Atribuir a qual colaborador?',
      hint: (item?.employee_name || item?.source_file_name || 'Holerite') + (item?.cpf_masked ? ' · CPF ' + maskCpfDisplay(item.cpf_masked) : ''),
      searchable: true, searchPlaceholder: 'Buscar colaborador pelo nome…',
      selectedId: item?.employee_id || '',
      options: state.employeesCache.map(e => ({ id: e.id, label: e.name, sub: e.sub })),
    });
    if (!picked) return;
    const reason = await assignReasonModal({
      fromLabel: item?.employee_name || item?.source_file_name || 'sem colaborador',
      toLabel: picked.label,
    });
    if (!reason) return;
    state.busy = true; draw();
    try {
      await client.request('/api/payslips/batches/' + encodeURIComponent(state.batch.id) + '/items/' + encodeURIComponent(itemId) + '/assign',
        { method: 'POST', body: { employee_id: picked.id, reason } });
      say('Holerite atribuído a ' + picked.label + '.');
      await openBatch(state.batch.id);
    } catch (e) { say(friendlyError(e), true); }
    state.busy = false; if (alive()) draw();
  }
  async function discardItem(itemId) {
    const item = state.items.find(i => String(i.id) === String(itemId));
    const ok = await confirmModal({ title: 'Descartar este holerite?', body: '“' + (item?.employee_name || item?.source_file_name || 'Holerite') + '” sai do lote e não será publicado. Use quando o arquivo veio errado ou duplicado.', okLabel: 'Descartar' });
    if (!ok) return;
    state.busy = true; draw();
    try {
      await client.request('/api/payslips/batches/' + encodeURIComponent(state.batch.id) + '/items/' + encodeURIComponent(itemId) + '/discard', { method: 'POST', body: {} });
      say('Holerite descartado do lote.');
      await openBatch(state.batch.id);
    } catch (e) { say(friendlyError(e), true); }
    state.busy = false; if (alive()) draw();
  }
  async function publishBatch() {
    const s = batchSummary(state.items);
    const ok = await confirmModal({
      title: 'Publicar os holerites?',
      body: 'Empresa: ' + companyName() + '\nCompetência: ' + competenceLabel(state.batch.competence) + ' · ' + kindLabel(state.batch.kind) +
        '\nSerão publicados ' + s.matched + ' holerite(s), um para cada colaborador casado.' +
        (s.unmatched ? '\n' + s.unmatched + ' sem colaborador NÃO serão publicados.' : '') +
        '\n\nCada colaborador vê só o seu e confirma o recebimento com a própria senha.',
      okLabel: 'Publicar agora',
    });
    if (!ok) return;
    state.busy = true; draw();
    try {
      const d = await client.request('/api/payslips/batches/' + encodeURIComponent(state.batch.id) + '/publish', { method: 'POST', body: {} });
      state.batchWarning = '';
      say('Holerites publicados: ' + (d.published || 0) + (d.superseded ? ' (' + d.superseded + ' nova(s) versão(ões) substituindo a anterior)' : '') +
        (d.skipped_branch_scope ? '. ' + d.skipped_branch_scope + ' ficou(aram) de fora por filial.' : '. Os colaboradores já podem ver e confirmar o recebimento.'));
      state.batches = null;
      await openBatch(state.batch.id);
    } catch (e) { say(friendlyError(e), true); }
    state.busy = false; if (alive()) draw();
  }

  /* ---------- Painel de confirmação ---------- */
  async function loadPanel() {
    state.panel = null; state.panelCounters = null; draw();
    try {
      const d = await client.request('/api/payslips/panel?competence=' + encodeURIComponent(state.panelCompetence));
      state.panel = asArray(d); state.panelCounters = d.counters || null;
    } catch (e) { state.panel = { error: friendlyError(e) }; }
    if (alive()) draw();
  }
  function drawPanel() {
    const head = '<section class="hol-card"><h3>Ciência dos colaboradores</h3>' +
      '<div class="hol-field"><span>Competência</span><button type="button" class="hol-pick" data-act="pick-panel-competence"><span>' + esc(competenceLabel(state.panelCompetence)) + '</span><span class="hol-chev" aria-hidden="true">›</span></button></div>';
    if (state.panel === null) return head + loading('Buscando quem já deu ciência…') + '</section>';
    if (state.panel.error) return head + errorBox(state.panel.error, 'reload-panel') + '</section>';
    if (!state.panel.length) return head + '<div class="hol-empty"><strong>Nenhum colaborador nesta competência</strong><p>Depois que houver colaboradores ativos e a gestão publicar um lote de ' + esc(competenceLabel(state.panelCompetence)) + ', o acompanhamento aparece aqui.</p></div></section>';
    const s = panelSummary(state.panel, state.panelCounters);
    const rows = state.panel.filter(r => !state.panelSearch || norm(r.employee_name || '').includes(norm(state.panelSearch)));
    const rowHtml = r => {
      const chip = r.state === 'ciente' ? '<span class="hol-chip ok">Ciente</span>'
        : r.state === 'visualizado' ? '<span class="hol-chip warn">Visualizou, falta ciência</span>'
        : r.state === 'sem_holerite' ? '<span class="hol-chip dark">Sem holerite</span>'
        : '<span class="hol-chip">Pendente</span>';
      return '<div class="hol-row"><div class="hol-row-main"><b>' + esc(r.employee_name || 'Colaborador') + '</b><small>' +
        [employeeStatusLabel(r.employee_status), r.kind ? kindLabel(r.kind) + (r.version > 1 ? ' · versão ' + r.version : '') : '',
         r.published_at ? 'Publicado em ' + fmtDateTime(r.published_at) : '',
         r.viewed_at ? 'Visualizou em ' + fmtDateTime(r.viewed_at) : '',
         r.ack_at ? 'Ciência em ' + fmtDateTime(r.ack_at) : ''].filter(Boolean).join(' · ') +
        '</small></div>' + chip + '</div>';
    };
    return head + '<div class="hol-summary"><span class="hol-chip dark">' + s.sem_holerite + ' sem holerite</span><span class="hol-chip">' + s.pendente + ' pendente(s)</span>' +
      '<span class="hol-chip warn">' + s.visualizado + ' visualizaram</span><span class="hol-chip ok">' + s.ciente + ' cientes</span></div>' +
      '<div class="hol-field"><input class="hol-input" type="search" id="hol-panel-search" placeholder="Buscar colaborador…" value="' + esc(state.panelSearch) + '" autocomplete="off"></div>' +
      rows.slice(0, state.panelShown).map(rowHtml).join('') +
      (rows.length > state.panelShown ? '<div class="hol-actions"><button type="button" class="hol-btn" data-act="more-panel">Mostrar mais (' + (rows.length - state.panelShown) + ' restantes)</button></div>' : '') +
      '</section>';
  }

  /* ---------- Titular: convidar contabilidade (achado 1) ----------
     Só o administrador titular vê e usa esta aba (canManageAccountingUser).
     Não há campo de senha: o convite vai para o e-mail da contabilidade,
     ela define a própria senha pelo link e o vínculo só ativa depois que
     ela confirma. A resposta exibida é genérica e não revela se já
     existe conta com aquele e-mail. */
  const accountingError = e => (e?.status === 403
    ? ACCOUNTING_OWNER_ONLY_MESSAGE : friendlyError(e));
  async function loadAccountingUsers() {
    state.accountingUsers = null; draw();
    try { state.accountingUsers = asArray(await client.request('/api/accounting/users')); }
    catch (e) { state.accountingUsers = { error: accountingError(e) }; }
    if (alive()) draw();
  }
  function drawAccounting() {
    let list = '';
    if (state.accountingUsers === null) list = loading('Buscando as contabilidades vinculadas…');
    else if (state.accountingUsers.error) list = errorBox(state.accountingUsers.error, 'reload-accounting');
    else if (!state.accountingUsers.length) list = '<div class="hol-empty"><strong>Nenhuma contabilidade vinculada</strong><p>Convide pelo e-mail abaixo. Ela confirma pelo link, define a própria senha e entra com login próprio, vendo apenas as empresas que confirmou.</p></div>';
    else list = state.accountingUsers.map(u => {
      const link = accountingLinkState(u);
      /* Item 11: e-mail do convite que não saiu fica VISÍVEL, com
         reenvio — nunca parece que foi enviado. */
      const emailFailed = link.key === 'pending'
        && (u.invite_email_status === 'failed' || u.invite_email_status === 'not_sent');
      const detail = emailFailed
        ? 'E-MAIL DO CONVITE NÃO ENVIADO — ela não recebeu o link; toque em Reenviar convite'
        : link.key === 'pending'
        ? 'convite aguardando a confirmação dela no e-mail — ainda sem acesso a esta empresa'
        : link.key === 'active' ? 'vínculo confirmado por ela'
        : 'acesso a esta empresa cortado';
      return '<div class="hol-row"><div class="hol-row-main"><b>' + esc(u.name || 'Contabilidade') + '</b><small>' + esc(u.email || '') +
        (u.created_at ? ' · convite em ' + esc(fmtDateTime(u.created_at)) : '') +
        ' · ' + detail + '</small></div>' +
        '<span class="hol-chip ' + (emailFailed ? 'warn' : link.chip) + '">' +
        esc(emailFailed ? 'E-mail não enviado' : link.label) + '</span>' +
        (link.key !== 'revoked' ? '<div class="hol-actions">' +
          (link.key === 'pending'
            ? '<button type="button" class="hol-btn ghost" data-resend-invite="' + esc(u.id) + '">Reenviar convite</button>' : '') +
          '<button type="button" class="hol-btn ghost" data-revoke="' + esc(u.id) + '">' +
          (link.key === 'pending' ? 'Cancelar convite' : 'Revogar vínculo') + '</button></div>' : '') + '</div>';
    }).join('');
    return '<section class="hol-card" id="hol-accounting-card"><h3>Cadastrar contabilidade</h3>' +
      '<p class="hol-muted">Só o administrador titular convida a contabilidade. O convite vai para o e-mail dela: <strong>ela define a própria senha pelo link</strong> e o vínculo com esta empresa <strong>só ativa depois que ela confirmar</strong>. Você não cria nem passa senha nenhuma. Ela envia os holerites e acompanha a ciência; quem publica continua sendo a gestão/RH. Revogar corta o acesso desta empresa na hora, sem mexer nas outras empresas dela.</p>' +
      '<form id="hol-accounting-form"><div class="hol-field"><label for="hol-acc-name">Nome da contabilidade ou do contador</label>' +
      '<input class="hol-input" id="hol-acc-name" name="name" autocomplete="organization" placeholder="Ex.: Contabilidade Exemplo" required></div>' +
      '<div class="hol-field"><label for="hol-acc-email">E-mail da contabilidade</label>' +
      '<input class="hol-input" id="hol-acc-email" name="email" type="email" autocomplete="email" placeholder="contato@contabilidade.com.br" required>' +
      '<p class="hol-hint">É para este e-mail que o convite vai. Confira o endereço: quem tiver acesso a essa caixa de e-mail é quem define a senha e confirma o vínculo.</p></div>' +
      '<div class="hol-actions"><button type="submit" class="hol-btn primary" ' + (state.busy ? 'disabled' : '') + '>Enviar convite à contabilidade</button></div></form>' +
      '<h3 style="margin-top:20px">Vinculadas a ' + esc(companyName()) + '</h3>' + list + '</section>';
  }
  async function associateAccounting(form) {
    const name = form.elements.name.value.trim(), email = form.elements.email.value.trim();
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say('Informe o nome e um e-mail válido da contabilidade.', true); return; }
    state.busy = true; draw();
    try {
      await client.request('/api/accounting/users', { method: 'POST', body: { name, email } });
      state.busy = false;
      /* Resposta genérica de propósito: não mostrar message/link_state
         da API nem qualquer senha — nada aqui revela conta existente. */
      say(accountingLinkFeedback().message);
      await loadAccountingUsers();
    } catch (e) {
      state.busy = false;
      /* Erro do envio é visível e a lista recarrega mostrando
         "E-mail não enviado" com botão de reenviar (item 11). */
      say(accountingError(e), true);
      await loadAccountingUsers();
    }
  }
  async function resendAccountingInvite(id) {
    const u = (state.accountingUsers || []).find(x => String(x.id) === String(id));
    if (!u?.email) return;
    state.busy = true; draw();
    try {
      await client.request('/api/accounting/users', {
        method: 'POST', body: { name: u.name || 'Contabilidade', email: u.email },
      });
      state.busy = false;
      say('Convite reenviado para ' + u.email + '. O link anterior deixou de valer.');
      await loadAccountingUsers();
    } catch (e) {
      state.busy = false;
      say(accountingError(e), true);
      await loadAccountingUsers();
    }
  }
  async function revokeAccounting(id) {
    const u = (state.accountingUsers || []).find(x => String(x.id) === String(id));
    const pending = accountingLinkState(u || {}).key === 'pending';
    const ok = await confirmModal({
      title: pending ? 'Cancelar o convite?' : 'Revogar o vínculo?',
      body: pending
        ? 'O convite de ' + (u?.name || 'a contabilidade') + ' (' + (u?.email || '') + ') para ' + companyName() + ' é cancelado e o link deixa de valer. Para convidar de novo, envie um convite novo.'
        : (u?.name || 'A contabilidade') + ' (' + (u?.email || '') + ') perde o acesso aos holerites de ' + companyName() + ' na hora. As outras empresas dela não são afetadas, e os holerites já publicados continuam com os colaboradores.',
      okLabel: pending ? 'Cancelar convite' : 'Revogar vínculo',
    });
    if (!ok) return;
    state.busy = true; draw();
    try {
      await client.request('/api/accounting/users/' + encodeURIComponent(id) + '/revoke', { method: 'POST', body: {} });
      say(pending ? 'Convite cancelado.' : 'Vínculo revogado.');
      await loadAccountingUsers();
    } catch (e) { say(accountingError(e), true); }
    state.busy = false; if (alive()) draw();
  }

  /* ---------- Contabilidade: espelhos de ponto por período ----------
     status 'available' = baixar liberado. 'awaiting_closure' mostra a
     message da API, sem download (a API também nega com 403). O seletor
     consulta ?competence=AAAA-MM; a lista sem query traz os outros. */
  async function loadMirrors() {
    state.mirrors = null; state.mirrorPeriod = null; draw();
    const competence = state.mirrorCompetence;
    try {
      // Período escolhido no seletor: consulta direta por competence.
      const d = await client.request(mirrorsPath(state.company.id, competence), { skipCompany: true });
      state.mirrorPeriod = normalizeMirrorPeriod(d, competence);
      // Outros períodos: lista padrão da API (fechamentos + mês atual).
      // Se ela falhar, o período consultado continua valendo sozinho.
      try {
        state.mirrors = normalizeMirrors(await client.request(mirrorsPath(state.company.id), { skipCompany: true }));
      } catch { state.mirrors = [state.mirrorPeriod]; }
    } catch (e) {
      state.mirrors = { error: friendlyError(e) }; state.mirrorPeriod = null;
    }
    if (alive()) draw();
  }
  function mirrorRow(m, isConsulted) {
    const available = m.status === 'available';
    return '<div class="hol-row"><div class="hol-row-main"><b>' + esc(competenceLabel(m.competence)) + '</b>' +
      '<small>' + [esc(m.message),
        available && m.closed_at ? 'Fechado pela empresa em ' + fmtDateTime(m.closed_at) : '',
        m.employees_total != null ? (m.employees_closed ?? 0) + ' de ' + m.employees_total + ' colaborador(es) fechado(s)' +
          (m.employees_pending ? ' · ' + m.employees_pending + ' pendente(s)' : '') : '']
        .filter(Boolean).join(' · ') + '</small></div>' +
      '<span class="hol-chip ' + (available ? 'ok' : 'warn') + '">' + esc(m.status_label) + '</span>' +
      (available
        ? '<div class="hol-actions"><button type="button" class="hol-btn primary" data-mirror="' + esc(m.competence) + '" ' + (state.busyMirror ? 'disabled' : '') + '>' +
          (state.busyMirror === m.competence ? 'Baixando…' : 'Baixar espelho da equipe (PDF)') + '</button></div>'
        : (isConsulted ? '' : '<div class="hol-actions"><button type="button" class="hol-btn" data-mirror-period="' + esc(m.competence) + '">Consultar este período</button></div>')) +
      '</div>' +
      (available && m.employees.length ? '<div class="hol-files">' + m.employees.map(e =>
        '<div class="hol-file"><div><b>' + esc(e.employee_name) + '</b><small>' +
        [employeeStatusLabel(e.employee_status), e.closed_at ? 'fechado em ' + fmtDateTime(e.closed_at) : ''].filter(Boolean).join(' · ') + '</small></div>' +
        '<button type="button" data-mirror-employee="' + esc(m.competence) + '|' + esc(e.employee_id) + '" ' + (state.busyMirror ? 'disabled' : '') + '>Baixar individual</button></div>').join('') + '</div>' : '');
  }
  function drawMirrors() {
    const head = '<section class="hol-card"><h3>Espelhos de ponto</h3>' +
      '<p class="hol-muted">Consulte o espelho de <strong>' + esc(companyName()) + '</strong> por período. ' +
      'Período <strong>disponível</strong> (ponto fechado pela empresa) pode baixar; período ' +
      '<strong>aguardando fechamento</strong> mostra o motivo e só libera depois que a empresa fecha o ponto daquele mês.</p>' +
      '<div class="hol-field"><span>Período</span><button type="button" class="hol-pick" data-act="pick-mirror-competence"><span>' +
      esc(competenceLabel(state.mirrorCompetence)) + '</span><span class="hol-chev" aria-hidden="true">›</span></button></div>';
    if (state.mirrors === null) return head + loading('Consultando o período…') + '</section>';
    if (state.mirrors.error) return head + errorBox(state.mirrors.error, 'reload-mirrors') + '</section>';
    const consulted = state.mirrorPeriod || normalizeMirrorPeriod(null, state.mirrorCompetence);
    const others = state.mirrors.filter(m => m.competence !== consulted.competence);
    return head + mirrorRow(consulted, true) +
      (others.length
        ? '<h3 class="hol-subhead">Outros períodos</h3>' + others.map(m => mirrorRow(m, false)).join('')
        : '<p class="hol-muted">Nenhum outro período para mostrar ainda. Consulte outro mês pelo seletor acima.</p>') +
      '</section>';
  }
  async function downloadMirror(competence, employeeId = '') {
    state.busyMirror = competence; draw();
    try {
      const blob = await client.downloadPath(mirrorsDownloadPath(state.company.id, competence) +
        (employeeId ? '?employee_id=' + encodeURIComponent(employeeId) : ''));
      saveBlob(blob, 'espelho-ponto-' + competence + '.pdf');
      say('Espelho de ' + competenceLabel(competence) + ' baixado.');
    } catch (e) { say(friendlyError(e), true); }
    state.busyMirror = ''; if (alive()) draw();
  }

  /* ---------- Desenho e ligações ---------- */
  function draw() {
    if (!alive()) return;
    const body = state.tab === 'enviar' ? drawUpload()
      : state.tab === 'lotes' ? drawBatches()
      : state.tab === 'ciencia' ? drawPanel()
      : state.tab === 'espelhos' ? drawMirrors()
      : drawAccounting();
    root.innerHTML = '<div class="hol">' + companyBanner() + accountingCta() + tabs() + body + '</div>';
    bindCommon();
  }
  function bindCommon() {
    root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
      state.tab = b.dataset.tab;
      if (state.tab === 'lotes' && state.batches === null && !state.batch) loadBatches();
      else if (state.tab === 'ciencia' && state.panel === null) loadPanel();
      else if (state.tab === 'contabilidade' && state.accountingUsers === null) loadAccountingUsers();
      else if (state.tab === 'espelhos' && state.mirrors === null) loadMirrors();
      else draw();
    });
    const acts = {
      'switch-company': switchCompany,
      'reload-companies': loadCompanies,
      'reload-batches': () => { state.batch = null; loadBatches(); },
      'reload-panel': loadPanel,
      'reload-accounting': loadAccountingUsers,
      'open-accounting': () => {
        state.tab = 'contabilidade';
        const focusForm = () => {
          const input = root.querySelector('#hol-acc-name');
          if (input) { input.scrollIntoView({ block: 'center' }); input.focus({ preventScroll: true }); }
        };
        if (state.accountingUsers === null) { loadAccountingUsers().then(() => setTimeout(focusForm, 60)); }
        else { draw(); setTimeout(focusForm, 60); }
      },
      'reload-mirrors': loadMirrors,
      'pick-mirror-competence': async () => { const c = await competenceModal(state.mirrorCompetence); if (c) { state.mirrorCompetence = c; loadMirrors(); } },
      'pick-competence': async () => { const c = await competenceModal(state.competence); if (c) { state.competence = c; draw(); } },
      'pick-panel-competence': async () => { const c = await competenceModal(state.panelCompetence); if (c) { state.panelCompetence = c; state.panelShown = PAGE; loadPanel(); } },
      'pick-kind': async () => {
        const p = await pickModal({ title: 'Tipo do holerite', selectedId: state.kind, options: KINDS.map(([id, label]) => ({ id, label })) });
        if (p) { state.kind = p.id; draw(); }
      },
      'pick-files': () => root.querySelector('#hol-files')?.click(),
      'send': () => sendBatch(false),
      'retry-send': () => sendBatch(true),
      'cancel-send': () => client.uploadBatch.cancel?.(),
      'back-batches': () => { state.batch = null; if (state.batches === null) loadBatches(); else draw(); },
      'publish': publishBatch,
      'more-items': () => { state.itemShown += PAGE; draw(); },
      'more-panel': () => { state.panelShown += PAGE; draw(); },
    };
    root.querySelectorAll('[data-act]').forEach(b => b.onclick = () => acts[b.dataset.act]?.());
    const fileInput = root.querySelector('#hol-files');
    if (fileInput) fileInput.onchange = () => {
      const picked = [...fileInput.files].map(f => ({ file: f, name: f.name, size: f.size, type: f.type }));
      state.files = [...state.files, ...picked];
      state.sendError = ''; state.lastPayload = null;       draw();
    };
    root.querySelectorAll('[data-remove-file]').forEach(b => b.onclick = () => {
      state.files.splice(Number(b.dataset.removeFile), 1);
      state.lastPayload = null; draw();
    });
    root.querySelectorAll('[data-open-batch]').forEach(b => b.onclick = () => openBatch(b.dataset.openBatch));
    root.querySelectorAll('[data-preview-item]').forEach(b => b.onclick = () => previewItem(b.dataset.previewItem));
    root.querySelectorAll('[data-preview-file]').forEach(b => b.onclick = () => previewLocalFile(b.dataset.previewFile));
    root.querySelectorAll('[data-assign]').forEach(b => b.onclick = () => assignItem(b.dataset.assign));
    root.querySelectorAll('[data-discard]').forEach(b => b.onclick = () => discardItem(b.dataset.discard));
    root.querySelectorAll('[data-revoke]').forEach(b => b.onclick = () => revokeAccounting(b.dataset.revoke));
    root.querySelectorAll('[data-resend-invite]').forEach(b => b.onclick = () => resendAccountingInvite(b.dataset.resendInvite));
    root.querySelectorAll('[data-mirror]').forEach(b => b.onclick = () => downloadMirror(b.dataset.mirror));
    root.querySelectorAll('[data-mirror-period]').forEach(b => b.onclick = () => { state.mirrorCompetence = b.dataset.mirrorPeriod; loadMirrors(); });
    root.querySelectorAll('[data-mirror-employee]').forEach(b => b.onclick = () => {
      const [competence, employeeId] = b.dataset.mirrorEmployee.split('|');
      downloadMirror(competence, employeeId);
    });
    root.querySelectorAll('[data-item-filter]').forEach(b => b.onclick = () => { state.itemFilter = b.dataset.itemFilter; state.itemShown = PAGE; draw(); });
    const itemSearch = root.querySelector('#hol-item-search');
    if (itemSearch) itemSearch.oninput = () => { state.itemSearch = itemSearch.value; state.itemShown = PAGE; const pos = itemSearch.selectionStart; draw(); const el = root.querySelector('#hol-item-search'); el?.focus(); el?.setSelectionRange(pos, pos); };
    const panelSearch = root.querySelector('#hol-panel-search');
    if (panelSearch) panelSearch.oninput = () => { state.panelSearch = panelSearch.value; state.panelShown = PAGE; const pos = panelSearch.selectionStart; draw(); const el = root.querySelector('#hol-panel-search'); el?.focus(); el?.setSelectionRange(pos, pos); };
    const form = root.querySelector('#hol-accounting-form');
    if (form) form.onsubmit = e => { e.preventDefault(); associateAccounting(form); };
  }

  if (isAccounting) loadCompanies(); else draw();
  return { state };
}

/* ===== Colaborador: Meus holerites ===== */
function mountEmployee(root, ctx) {
  const seq = ++mountSeq;
  const alive = () => seq === mountSeq && root.isConnected;
  const client = makeClient(ctx);
  const state = { rows: null, busyId: '' };
  const say = (msg, bad) => ctx.onMessage?.(msg, bad);

  function draw() {
    if (!alive()) return;
    let body = '';
    if (state.rows === null) body = '<div class="hol-loading"><span class="hol-spinner" aria-hidden="true"></span>Buscando seus holerites…</div>';
    else if (state.rows.error) body = '<div class="hol-error" role="alert"><strong>Não deu certo agora</strong><p>' + esc(state.rows.error) + '</p><div class="hol-actions"><button type="button" class="hol-btn primary" data-act="reload">Tentar de novo</button></div></div>';
    else if (!state.rows.length) body = '<div class="hol-empty"><strong>Você ainda não tem holerite aqui</strong><p>Quando a empresa publicar o seu holerite, ele aparece nesta tela para você ver, baixar e confirmar o recebimento. Se já era para ter chegado, fale com o RH.</p></div>';
    else body = state.rows.map(r => {
      const st = payslipState(r);
      const chip = st === 'ciente' ? ['Ciente', 'ok'] : st === 'visualizado' ? ['Falta ciência', 'warn']
        : st === 'substituido' ? ['Versão substituída', 'dark'] : ['Novo', 'dark'];
      return '<article class="hol-card">' +
        (isNewVersion(r) && st !== 'ciente' ? '<div class="hol-notice"><strong>Este holerite foi atualizado.</strong> Ele substituiu a versão anterior, por isso pedimos para confirmar de novo nesta versão.</div>' : '') +
        '<div class="hol-row"><div class="hol-row-main"><b>' + esc(competenceLabel(r.competence)) + ' · ' + esc(kindLabel(r.kind)) + (r.version > 1 ? ' · versão ' + esc(r.version) : '') + '</b><small>' +
        [r.published_at ? 'Publicado em ' + fmtDateTime(r.published_at) : '',
         st === 'ciente' ? 'Ciência em ' + fmtDateTime(r.ack_at)
           : st === 'visualizado' ? 'Você já visualizou'
           : st === 'substituido' ? 'Vale a versão atual deste holerite' : 'Novo'].filter(Boolean).join(' · ') +
        '</small></div><span class="hol-chip ' + chip[1] + '">' + chip[0] + '</span></div>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-view-pdf="' + esc(r.id) + '" ' + (state.busyId ? 'disabled' : '') + '>Visualizar</button>' +
        '<button type="button" class="hol-btn" data-download-pdf="' + esc(r.id) + '" ' + (state.busyId ? 'disabled' : '') + '>Baixar</button>' +
        (st !== 'ciente' && st !== 'substituido' ? '<button type="button" class="hol-btn primary" data-ack="' + esc(r.id) + '" ' + (state.busyId ? 'disabled' : '') + '>Recebi e estou ciente</button>' : '') +
        '</div></article>';
    }).join('');
    root.innerHTML = '<div class="hol"><p class="hol-muted">Só você vê os seus holerites. Confirmar mostra que você recebeu e viu o documento.</p>' + body + '</div>';
    root.querySelector('[data-act="reload"]')?.addEventListener('click', load);
    root.querySelectorAll('[data-view-pdf]').forEach(b => b.onclick = () => viewPdf(b.dataset.viewPdf));
    root.querySelectorAll('[data-download-pdf]').forEach(b => b.onclick = () => downloadPdfFile(b.dataset.downloadPdf));
    root.querySelectorAll('[data-ack]').forEach(b => b.onclick = () => ack(b.dataset.ack));
  }
  async function load() {
    state.rows = null; draw();
    try {
      const rows = asArray(await client.request('/api/payslips/mine'));
      state.rows = rows.sort((a, b) => String(b.competence).localeCompare(String(a.competence)) || String(a.kind).localeCompare(String(b.kind)) || (b.version || 0) - (a.version || 0));
    } catch (e) { state.rows = { error: friendlyError(e) }; }
    if (alive()) draw();
  }
  /* Visualizar: abre no modal, só vê — NÃO baixa o arquivo. Registra a
     visualização (viewed_at) igual a antes. Baixar é o botão ao lado. */
  async function viewPdf(id) {
    const row = (state.rows || []).find(r => String(r.id) === String(id));
    state.busyId = id; draw();
    try {
      await pdfPreviewModal({
        title: 'Holerite de ' + competenceLabel(row?.competence),
        subtitle: kindLabel(row?.kind) + (row?.version > 1 ? ' · versão ' + row.version : '') +
          ' · você está só visualizando, nada foi baixado',
        downloadName: 'holerite-' + (row?.competence || 'certus') + '-' + (row?.kind || 'mensal') + '.pdf',
        loadBlob: async () => {
          await client.request('/api/payslips/' + encodeURIComponent(id) + '/view', { method: 'POST', body: {} }).catch(() => {});
          const blob = await client.downloadPdf(id, { preview: true });
          if (row && payslipState(row) === 'novo') row.viewed_at = new Date().toISOString();
          return blob;
        },
      });
      if (row && payslipState(row) === 'visualizado') say('Confira os valores e, estando certo, toque em “Recebi e estou ciente”.');
    } finally { state.busyId = ''; if (alive()) draw(); }
  }
  /* Baixar: salva o PDF no aparelho, sem abrir a pré-visualização. */
  async function downloadPdfFile(id) {
    state.busyId = id; draw();
    try {
      await client.request('/api/payslips/' + encodeURIComponent(id) + '/view', { method: 'POST', body: {} }).catch(() => {});
      const blob = await client.downloadPdf(id);
      const row = (state.rows || []).find(r => String(r.id) === String(id));
      saveBlob(blob, 'holerite-' + (row?.competence || 'certus') + '-' + (row?.kind || 'mensal') + '.pdf');
      if (row && payslipState(row) === 'novo') row.viewed_at = new Date().toISOString();
      say('Holerite baixado. Confira os valores e, estando certo, toque em “Recebi e estou ciente”.');
    } catch (e) { say(friendlyError(e), true); }
    state.busyId = ''; if (alive()) draw();
  }
  async function ack(id) {
    const row = (state.rows || []).find(r => String(r.id) === String(id));
    await openModal((card, close) => {
      card.innerHTML = '<h2>Recebi e estou ciente</h2>' +
        '<p>Você confirma que recebeu o holerite de <strong>' + esc(competenceLabel(row?.competence)) + ' · ' + esc(kindLabel(row?.kind)) + '</strong>. Digite a sua senha do Certus para confirmar. Fica registrado com data e hora.</p>' +
        '<div class="hol-field"><label for="hol-ack-pass" style="display:block;font-size:13px;font-weight:700;color:#343137;margin-bottom:6px">Sua senha</label>' +
        '<input class="hol-input" id="hol-ack-pass" type="password" autocomplete="current-password" data-autofocus placeholder="Digite sua senha">' +
        '<div class="hol-field-error" role="alert"></div></div>' +
        '<div class="hol-actions"><button type="button" class="hol-btn" data-cancel>Voltar</button>' +
        '<button type="button" class="hol-btn primary" data-ok>Confirmar ciência</button></div>';
      const input = card.querySelector('#hol-ack-pass');
      const error = card.querySelector('.hol-field-error');
      const okBtn = card.querySelector('[data-ok]');
      card.querySelector('[data-cancel]').onclick = () => close(null);
      const submit = async () => {
        if (!input.value) { error.textContent = 'Digite a sua senha para confirmar.'; error.classList.add('show'); input.focus(); return; }
        okBtn.disabled = true; okBtn.textContent = 'Confirmando…'; error.classList.remove('show');
        try {
          const d = await client.request('/api/payslips/' + encodeURIComponent(id) + '/ack', { method: 'POST', body: { password: input.value }, keepSession: true });
          if (row) { row.ack_at = d?.item?.ack_at || new Date().toISOString(); if (d?.item?.viewed_at) row.viewed_at = d.item.viewed_at; }
          close(true);
          say('Ciência registrada. Obrigado!');
          draw();
        } catch (e) {
          okBtn.disabled = false; okBtn.textContent = 'Confirmar ciência';
          // 401 aqui é senha errada (keepSession): a sessão NÃO cai, só o erro aparece.
          error.textContent = /senha incorreta/i.test(String(e.message))
            ? 'Senha incorreta. Confira e tente de novo — a confirmação ainda não foi registrada.'
            : friendlyError(e);
          error.classList.add('show'); input.select();
        }
      };
      okBtn.onclick = submit;
      input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
    });
  }
  load();
  return { state };
}

window.CertusHolerites = Object.freeze({ ...pure, renderPage, mount, mountEmployee });
})();

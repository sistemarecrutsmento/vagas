/* CERTUS Master — Acordo coletivo (lote A, item 4).
   Só o Master cadastra e aprova, após analisar o documento: referência,
   PDF real anexado (hash calculado no servidor; hash sozinho não vale),
   vigência com fim obrigatório de até 2 anos (CLT, art. 614, §3º),
   escopos declarados um a um, justificativa e código do autenticador.
   Interjornada de 11h nunca é liberável. Sem modal nativo do navegador:
   confirmações e código usam o diálogo próprio Certus.
   Contrato da API:
     GET  /api/master/collective-instruments -> { items, scopes, note }
     POST /api/master/companies/:id/collective-instruments -> 201 { item }
     POST /api/master/collective-instruments/:id/approve|reject|revoke
     GET  /api/master/overview -> { items: empresas } */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FALLBACK_SCOPES = [
  ['intervalo_reduzido', 'Intervalo intrajornada reduzido (mínimo 30 min)'],
  ['intervalo_acima_2h', 'Intervalo intrajornada acima de 2h'],
  ['jornada_diaria', 'Jornada diária acima do teto normal'],
  ['domingo', 'Trabalho aos domingos / rodízio'],
  ['12x36_media_mensal', 'Média mensal do 12x36'],
  ['banco_coletivo', 'Banco de horas coletivo (até 12 meses)'],
  ['compensacao', 'Compensação de jornada'],
];
const EFFECTIVE_LABEL = {
  in_force: ['Vigente', ''],
  expired: ['Vencido — não autoriza nada', 'red'],
  not_yet_effective: ['Ainda não vigente', 'warm'],
  nonconforming: ['Fora do padrão — não autoriza nada', 'red'],
};
/* Fim obrigatório e teto de 2 anos: valid_to < início + 2 anos
   (ex.: 01/01/2026 a 31/12/2027). 29/02 clampa para 28/02. */
function validityError(validFrom, validTo) {
  if (!validFrom) return 'Informe o início da vigência.';
  if (!validTo) return 'Informe o fim da vigência: acordo sem data final não vale.';
  if (validTo < validFrom) return 'O fim da vigência não pode ser antes do início.';
  const [y, m, d] = validFrom.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y + 2, m, 0)).getUTCDate();
  const limit = `${y + 2}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
  if (validTo >= limit) return 'A vigência passa de 2 anos: acordo coletivo vale no máximo 2 anos.';
  return null;
}
const STATUS_LABEL = {
  approved: ['Aprovado', ''],
  pending_review: ['Aguardando análise', 'warm'],
  rejected: ['Rejeitado', 'red'],
  revoked: ['Revogado', 'gray'],
};
let scopeLabels = new Map(FALLBACK_SCOPES);

const dateBr = v => {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
};
const scopeText = scopes => (Array.isArray(scopes) ? scopes : [])
  .map(code => scopeLabels.get(code) || code).join(' · ') || '—';

async function askCode() {
  if (!window.CertusDialog?.prompt) return null;
  const code = await window.CertusDialog.prompt('Código de dois fatores do autenticador Master (6 dígitos):');
  if (!/^\d{6}$/.test(String(code || '').trim())) {
    await window.CertusDialog.alert('Informe o código de 6 dígitos do autenticador.');
    return null;
  }
  return String(code).trim();
}
async function alertMsg(m) { if (window.CertusDialog?.alert) await window.CertusDialog.alert(m); }

function itemHtml(item) {
  const [label, pill] = STATUS_LABEL[item.status] || [item.status || '—', 'gray'];
  const actions = [];
  if (item.status === 'approved') {
    actions.push(`<button type="button" class="demo-button mc-action" data-action="revoke" data-id="${esc(item.id)}">Revogar</button>`);
  }
  const validity = item.validity || {};
  const conforming = validity.conforming !== false && item.has_document !== false && Boolean(item.valid_to);
  if (item.status === 'pending_review') {
    if (conforming) actions.push(`<button type="button" class="demo-button mc-action" data-action="approve" data-id="${esc(item.id)}">Aprovar</button>`);
    actions.push(`<button type="button" class="demo-button mc-action" data-action="reject" data-id="${esc(item.id)}">Rejeitar</button>`);
  }
  const [effLabel, effPill] = EFFECTIVE_LABEL[validity.effective_status] || [null, ''];
  return `<article class="demo-card mc-item">
    <div class="mc-item-head">
      <div><h3>${esc(item.instrument_reference || 'Acordo coletivo')}</h3>
      <p class="sub">${esc(item.company_name || 'Empresa')} · vigência ${dateBr(item.valid_from)} a ${item.valid_to ? dateBr(item.valid_to) : 'sem fim (não vale)'}</p></div>
      <span class="pill ${pill}">${esc(label)}</span>${effLabel ? ` <span class="pill ${effPill}">${esc(effLabel)}</span>` : ''}
    </div>
    <p class="sub"><b>Escopos liberados:</b> ${esc(scopeText(item.scopes))}</p>
    <p class="sub"><b>Documento:</b> ${item.has_document ? `${esc(item.document_name || 'PDF anexado')} (PDF anexado)` : 'sem PDF anexado (não vale)'} · hash ${esc(String(item.document_sha256 || '').slice(0, 16))}…</p>
    ${validity.expiry_warning ? `<p class="sub"><b>Atenção:</b> ${esc(validity.expiry_warning)}</p>` : ''}
    ${item.status === 'pending_review' && !conforming ? '<p class="sub">Sem PDF ou sem fim de até 2 anos não dá para aprovar: recadastre com o documento e a vigência.</p>' : ''}
    ${item.justification ? `<p class="sub"><b>Justificativa:</b> ${esc(item.justification)}</p>` : ''}
    ${actions.length ? `<div class="mc-actions">${actions.join('')}</div>` : ''}
  </article>`;
}

async function load(ctx) {
  const [overview, data] = await Promise.all([
    ctx.apiGet('/api/master/overview'),
    ctx.apiGet('/api/master/collective-instruments'),
  ]);
  const companies = overview.items || [];
  const items = data.items || [];
  if (Array.isArray(data.scopes) && data.scopes.length) {
    scopeLabels = new Map(data.scopes.map(s => [s.code, s.label]));
  }
  const scopeBoxes = [...scopeLabels.entries()].map(([code, label]) =>
    `<label class="mc-scope"><input type="checkbox" name="scopes" value="${esc(code)}"> <span>${esc(label)}</span></label>`).join('');
  return `
  <article class="demo-card">
    <h3>Como funciona</h3>
    <p class="sub">Acordo ou convenção coletiva só vale depois da análise do documento pelo Master/suporte.
    A empresa não altera acordo sozinha. Declare os escopos um a um: só o que estiver marcado é liberado,
    e somente dentro da vigência. <b>Interjornada de 11h nunca é liberável</b>, nem por norma coletiva.</p>
  </article>
  <article class="demo-card">
    <h3>Cadastrar e aprovar acordo</h3>
    <p class="sub">Anexe o PDF analisado: só o código (hash), sem o documento, não é aceito. A vigência precisa de fim, de no máximo 2 anos.</p>
    <form id="mc-form" class="mc-form" novalidate>
      <label>Empresa
        <select name="company_id" required>
          <option value="">Selecione a empresa</option>
          ${companies.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select>
      </label>
      <label>Referência do acordo/convenção
        <input name="instrument_reference" required maxlength="240" placeholder="Ex.: CCT 2026/2027 do sindicato da categoria">
      </label>
      <label>Documento em PDF (obrigatório, até 5 MB)
        <input name="document" type="file" accept="application/pdf,.pdf" required>
      </label>
      <div class="mc-dates">
        <label>Início da vigência <input name="valid_from" type="date" required></label>
        <label>Fim da vigência (obrigatório, até 2 anos) <input name="valid_to" type="date" required></label>
      </div>
      <fieldset class="mc-scopes">
        <legend>Escopos liberados (um a um)</legend>
        ${scopeBoxes}
      </fieldset>
      <label>Justificativa da análise
        <textarea name="justification" required minlength="8" maxlength="1000" rows="3" placeholder="O que foi conferido no documento e por que estes escopos valem."></textarea>
      </label>
      <p class="sub mc-error" id="mc-error" role="alert" hidden></p>
      <button type="submit" class="demo-button" id="mc-submit">Analisar e aprovar com código Master</button>
    </form>
  </article>
  <h3 class="mc-list-title">Acordos cadastrados (${items.length})</h3>
  ${items.length ? items.map(itemHtml).join('') : '<article class="demo-card"><p class="sub">Nenhum acordo coletivo cadastrado ainda. Sem acordo aprovado, vale o padrão da CLT.</p></article>'}`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const bytes = new Uint8Array(reader.result);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      resolve(btoa(binary));
    };
    reader.onerror = () => reject(Error('Não foi possível ler o arquivo selecionado.'));
    reader.readAsArrayBuffer(file);
  });
}

function bind(ctx) {
  const form = document.getElementById('mc-form');
  if (form) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = document.getElementById('mc-error');
      const submit = document.getElementById('mc-submit');
      const fail = message => { if (errorBox) { errorBox.textContent = message; errorBox.hidden = false; } };
      if (errorBox) errorBox.hidden = true;
      const data = new FormData(form);
      const companyId = String(data.get('company_id') || '');
      const scopes = data.getAll('scopes').map(String);
      const file = form.elements.document?.files?.[0] || null;
      if (!companyId) return fail('Selecione a empresa.');
      if (!String(data.get('instrument_reference') || '').trim()) return fail('Informe a referência do acordo/convenção.');
      if (!file) return fail('Anexe o PDF do acordo: só o código (hash), sem o documento, não é aceito.');
      if (file.size > 5 * 1024 * 1024) return fail('O documento precisa ter até 5 MB.');
      const vigError = validityError(String(data.get('valid_from') || ''), String(data.get('valid_to') || ''));
      if (vigError) return fail(vigError);
      if (!scopes.length) return fail('Marque pelo menos um escopo. Acordo sem escopo não libera nada.');
      if (String(data.get('justification') || '').trim().length < 8) return fail('Informe a justificativa da análise (mínimo 8 caracteres).');
      const code = await askCode();
      if (!code) return;
      submit.disabled = true;
      try {
        const payload = {
          instrument_reference: String(data.get('instrument_reference')).trim(),
          valid_from: String(data.get('valid_from')),
          valid_to: String(data.get('valid_to')),
          scopes,
          justification: String(data.get('justification')).trim(),
          code,
        };
        payload.document_name = file.name;
        payload.document_base64 = await fileToBase64(file);
        const result = await ctx.apiWrite(
          '/api/master/companies/' + encodeURIComponent(companyId) + '/collective-instruments', 'POST', payload);
        await alertMsg(result.note || 'Acordo aprovado e vigente dentro da vigência e dos escopos declarados.');
        if (ctx.refresh) await ctx.refresh();
      } catch (e) {
        fail(e.message || 'Não foi possível cadastrar o acordo coletivo.');
        submit.disabled = false;
      }
    });
  }
  document.querySelectorAll('.mc-action').forEach(button => {
    button.addEventListener('click', async () => {
      const action = button.dataset.action;
      const labels = { approve: 'aprovar', reject: 'rejeitar', revoke: 'revogar' };
      const justification = window.CertusDialog?.prompt
        ? await window.CertusDialog.prompt(`Justificativa para ${labels[action]} este acordo (mínimo 8 caracteres):`) : null;
      if (!justification || justification.trim().length < 8) {
        if (justification !== null) await alertMsg('Informe a justificativa (mínimo 8 caracteres).');
        return;
      }
      const code = await askCode();
      if (!code) return;
      button.disabled = true;
      try {
        await ctx.apiWrite(
          '/api/master/collective-instruments/' + encodeURIComponent(button.dataset.id) + '/' + action,
          'POST', { justification: justification.trim(), code });
        await alertMsg('Decisão registrada e auditada.');
        if (ctx.refresh) await ctx.refresh();
      } catch (e) {
        await alertMsg(e.message || 'Não foi possível registrar a decisão.');
        button.disabled = false;
      }
    });
  });
}

window.CertusMasterColetivo = Object.freeze({ load, bind });
})();

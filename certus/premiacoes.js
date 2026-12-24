/* CERTUS Premiações — gestão/RH e colaborador (Meus benefícios).
   Criativo personalizado: marca Certus + logo/nome da empresa cliente,
   padrão seis cores. Nenhuma informação interna de operação nesta tela.
   Sem modal nativo: confirmações e senha são modais próprios. */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const STATUS = {
  awaiting_payment: 'Aguardando pagamento', paid: 'Liberada', cancelled: 'Cancelada',
  refunded: 'Reembolsada', completed: 'Concluída', awaiting_choice: 'Aguardando escolha',
  requested: 'Em emissão', issuing: 'Em emissão', available: 'Disponível',
  revealed: 'Disponível', expired: 'Vencido', error: 'Em verificação',
};
const statusLabel = s => STATUS[s] || s;
const fmtDateTime = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const isScheduled = c => c.release_at && new Date(c.release_at) > new Date() && ['awaiting_payment', 'paid'].includes(c.status);

/* Ícone presente do menu (Gestão: Premiações; colaborador: Meus benefícios).
   Sem isto o menu cai no ícone genérico quadrado. */
(function menuIcon() {
  if (document.getElementById('prm-menu-icon')) return;
  const st = document.createElement('style'); st.id = 'prm-menu-icon';
  st.textContent = `
.layout.management-layout>.side nav button[data-view="premiacoes"]::before,
.layout.employee-layout>.side nav button[data-view="myBenefits"]::before{
  -webkit-mask-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.9%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Crect%20x%3D%223%22%20y%3D%228%22%20width%3D%2218%22%20height%3D%224%22%2F%3E%3Cpath%20d%3D%22M5%2012v9h14v-9M12%208v13M12%208H7.5a2.5%202.5%200%201%201%202.5-2.5V8Zm0%200h4.5A2.5%202.5%200%201%200%2014%205.5V8Z%22%2F%3E%3C%2Fsvg%3E");mask-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.9%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Crect%20x%3D%223%22%20y%3D%228%22%20width%3D%2218%22%20height%3D%224%22%2F%3E%3Cpath%20d%3D%22M5%2012v9h14v-9M12%208v13M12%208H7.5a2.5%202.5%200%201%201%202.5-2.5V8Zm0%200h4.5A2.5%202.5%200%201%200%2014%205.5V8Z%22%2F%3E%3C%2Fsvg%3E");
}
.layout.employee-layout>.side nav button[data-view="myBenefits"]{display:flex;align-items:center;gap:11px}
.layout.employee-layout>.side nav button[data-view="myBenefits"]::before{
  content:"";flex:0 0 18px;width:18px;height:18px;background:currentColor;opacity:.9;
  -webkit-mask-repeat:no-repeat;-webkit-mask-position:center;-webkit-mask-size:contain;
  mask-repeat:no-repeat;mask-position:center;mask-size:contain;
}`;
  document.head.appendChild(st);
})();

const CSS = `
.prm{max-width:980px;margin:0 auto;padding:4px 2px 40px;color:#191316}
.prm h2{font-size:24px;margin:0 0 4px}.prm .sub{color:#343137;margin:0 0 18px;line-height:1.5}
.prm-card{background:#fff;border:1px solid #e7e1e5;border-radius:20px;padding:20px;margin:0 0 16px;box-shadow:0 10px 30px rgba(25,19,22,.06)}
.prm label{display:block;font-weight:700;margin:14px 0 6px}.prm input[type=text],.prm input[type=datetime-local],.prm textarea,.prm select{width:100%;border:1px solid #d8cfd4;border-radius:12px;padding:12px;font:inherit;background:#fff}
.prm .row{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:700px){.prm .row{grid-template-columns:1fr}}
.prm-btn{display:inline-block;border:0;border-radius:14px;padding:14px 20px;font:inherit;font-weight:800;cursor:pointer;background:#F6F5F6;color:#191316;border:1px solid #d8cfd4}
.prm-btn.primary{background:#7B0636;color:#fff;border-color:#7B0636}.prm-btn:disabled{opacity:.55;cursor:wait}
.prm-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:10px 0}
.prm-choice{border:1px solid #d8cfd4;border-radius:16px;padding:14px;background:#fff;text-align:left;font:inherit;cursor:pointer}
.prm-choice.sel{border:2px solid #7B0636;background:#F6F5F6}.prm-choice b{display:block}.prm-choice small{color:#343137;line-height:1.4;display:block;margin-top:4px}
.prm-emps{max-height:280px;overflow:auto;border:1px solid #e7e1e5;border-radius:14px;padding:8px}
.prm-emps label{display:flex;gap:10px;align-items:center;font-weight:600;margin:0;padding:10px;border-radius:10px}
.prm-emps label:hover{background:#F6F5F6}.prm-emps input{width:20px;height:20px;accent-color:#7B0636}
.prm-creative{position:relative;overflow:hidden;border-radius:24px;background:linear-gradient(135deg,#7B0636,#191316 74%);color:#fff;padding:24px;min-height:240px;margin:14px 0}
.prm-creative:after{content:"";position:absolute;width:280px;height:280px;border:42px solid rgba(199,123,156,.30);border-radius:50%;right:-115px;top:-125px}
.prm-logos{display:flex;justify-content:space-between;align-items:center;gap:14px;position:relative;z-index:1}
.prm-logos img.certus{height:34px;max-width:170px;object-fit:contain;display:block}
.prm-company{border:1px solid #C77B9C;background:rgba(25,19,22,.18);color:#fff;border-radius:999px;padding:7px 13px;font-weight:800;font-size:13px;display:inline-flex;align-items:center;gap:8px;max-width:55%}
.prm-company img{height:24px;max-width:110px;object-fit:contain}
.prm-kicker{margin-top:34px;font-size:12px;letter-spacing:.18em;text-transform:uppercase;position:relative;z-index:1}
.prm-value{font-size:54px;font-weight:850;line-height:1.05;position:relative;z-index:1}
.prm-brand{font-size:22px;font-weight:800;color:#C77B9C;position:relative;z-index:1}.prm-gift{position:absolute;right:30px;top:112px;color:rgba(199,123,156,.48);z-index:1}
.prm-meta{margin-top:24px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px;position:relative;z-index:1}
.prm-badge{display:inline-block;background:#F6F5F6;border-radius:999px;padding:5px 11px;font-size:13px;font-weight:700}
.prm-code{letter-spacing:.12em;background:#F6F5F6;border-radius:14px;padding:16px;text-align:center;font-weight:850;font-size:19px;word-break:break-all;margin:12px 0}
.prm-modal{position:fixed;inset:0;background:rgba(25,19,22,.55);display:flex;align-items:flex-end;justify-content:center;z-index:9999;padding:14px}
.prm-modal-box{background:#fff;border-radius:22px;padding:24px;max-width:520px;width:100%;max-height:90vh;overflow:auto}
.prm-modal-box h3{margin:0 0 10px;font-size:20px}.prm-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}
.prm-empty{text-align:center;color:#343137;padding:28px 12px;line-height:1.6}
`;

function creative({ company, amount, brandName, personName, reason, validity }) {
  const logo = company?.logo_data_url
    ? `<span class="prm-company"><img src="${esc(company.logo_data_url)}" alt="">${esc(company.name || '')}</span>`
    : `<span class="prm-company">${esc(company?.name || 'Sua empresa')}</span>`;
  return `<div class="prm-creative" aria-label="Cartão de premiação">
    <div class="prm-logos"><img class="certus" src="./certus-logo-white.png" alt="Certus by VagasIO">${logo}</div>
    <svg class="prm-gift" width="82" height="82" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="3" y="8" width="18" height="4"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5V8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5V8Z"/></svg>
    <div class="prm-kicker">Certus Premiações</div>
    <div class="prm-value">${esc(brl(amount))}</div>
    <div class="prm-brand">${esc(brandName || 'Vale-presente para escolher')}</div>
    <div class="prm-meta"><span>${esc(personName || '')}</span><span>${esc(validity ? 'Validade: ' + validity : (reason || 'Reconhecimento'))}</span></div>
  </div>`;
}

function modal({ title, bodyHtml, confirmLabel = 'Confirmar', cancelLabel = 'Voltar', danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'prm-modal';
    wrap.innerHTML = `<div class="prm-modal-box" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><div>${bodyHtml}</div>
      <div class="prm-actions">
        <button type="button" class="prm-btn" data-x="cancel">${esc(cancelLabel)}</button>
        <button type="button" class="prm-btn primary" data-x="ok">${esc(confirmLabel)}</button>
      </div></div>`;
    document.body.appendChild(wrap);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-x=cancel]').onclick = () => done(false);
    wrap.querySelector('[data-x=ok]').onclick = () => done(true);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(false); });
  });
}
function passwordModal(title, text) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'prm-modal';
    wrap.innerHTML = `<div class="prm-modal-box" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <label style="font-weight:700">Sua senha<input type="password" autocomplete="current-password"
        style="width:100%;border:1px solid #d8cfd4;border-radius:12px;padding:12px;font:inherit;margin-top:6px"></label>
      <div class="prm-actions"><button type="button" class="prm-btn" data-x="cancel">Voltar</button>
      <button type="button" class="prm-btn primary" data-x="ok">Revelar código</button></div></div>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector('input');
    setTimeout(() => input.focus(), 50);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-x=cancel]').onclick = () => done(null);
    wrap.querySelector('[data-x=ok]').onclick = () => done(input.value);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
  });
}

function makeApi(ctx) {
  return async (path, opts = {}) => {
    const r = await fetch(ctx.apiBase + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ctx.getToken(), ...(opts.headers || {}) },
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { ctx.onSessionExpired?.(); throw Error('Sessão expirada. Entre novamente.'); }
    if (!r.ok) throw Error(data.error || 'Não foi possível concluir. Tente novamente.');
    return data;
  };
}

function renderPage() {
  return `<style>${CSS}</style><div class="prm" id="premiacoes-root"><div class="prm-card">Carregando premiações…</div></div>`;
}

/* ===== Gestão / RH ===== */
async function mount(root, ctx) {
  const api = makeApi(ctx);
  const say = (m, bad) => ctx.onMessage?.(m, bad);
  let status; let employees = []; let campaigns = [];
  const form = { mode: 'employee_choice', amount: 50, brandKey: '', selected: new Set(),
    title: '', reason: '', message: '', releaseAt: '', idempotencyKey: '' };
  let draftKey = '';
  function newIdempotencyKey() { return 'prm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12); }
  function captureFields() {
    const t = root.querySelector('#prm-title'); if (t) form.title = t.value;
    const r = root.querySelector('#prm-reason'); if (r) form.reason = r.value;
    const m = root.querySelector('#prm-message'); if (m) form.message = m.value;
    const rel = root.querySelector('#prm-release'); if (rel) form.releaseAt = rel.value;
  }
  function saveDraft() {
    captureFields();
    if (!draftKey) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({
      mode: form.mode, amount: form.amount, brandKey: form.brandKey,
      selected: [...form.selected], title: form.title, reason: form.reason,
      message: form.message, releaseAt: form.releaseAt, idempotencyKey: form.idempotencyKey,
    })); } catch {}
  }
  function restoreDraft() {
    if (!draftKey) return;
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (!d) return;
      if (['employee_choice', 'fixed_brand'].includes(d.mode)) form.mode = d.mode;
      if ((status.values || []).includes(d.amount)) form.amount = d.amount;
      form.brandKey = String(d.brandKey || '');
      form.selected = new Set((d.selected || []).filter((id) => employees.some((e) => e.id === id)));
      form.title = String(d.title || ''); form.reason = String(d.reason || '');
      form.message = String(d.message || '');
      form.releaseAt = String(d.releaseAt || '');
      form.idempotencyKey = String(d.idempotencyKey || '');
    } catch {}
    if (!form.idempotencyKey) form.idempotencyKey = newIdempotencyKey();
  }
  function clearDraft() { try { if (draftKey) sessionStorage.removeItem(draftKey); } catch {} }
  async function load() {
    status = await api('/api/rewards/status');
    if (!status.enabled) { root.innerHTML = `<div class="prm-card prm-empty"><strong>Premiações ainda não liberado</strong><br>Este recurso é liberado empresa por empresa. Fale com o suporte Certus.</div>`; return; }
    [employees, campaigns] = await Promise.all([
      api('/api/rewards/employees').then((d) => d.items || []),
      api('/api/rewards/campaigns').then((d) => d.items || []),
    ]);
    if (!draftKey) {
      draftKey = 'certus-premiacoes-draft-' + (status.company?.id || 'empresa') + '-' + (ctx.user?.id || ctx.user?.sub || 'gestor');
      restoreDraft();
    }
    draw();
  }
  function brandsFor(amount) { return (status.brands || []).filter((b) => b.values.includes(amount)); }
  function draw() {
    const total = form.amount * form.selected.size;
    const brand = (status.brands || []).find((b) => b.key === form.brandKey);
    root.innerHTML = `
    <h2>Premiações</h2><p class="sub">Reconheça sua equipe com vale-presente das marcas que eles escolhem. Sem taxa: você paga só o valor dos vales.</p>
    <section class="prm-card"><h3 style="margin-top:0">Nova premiação</h3>
      <label>Título</label><input type="text" id="prm-title" maxlength="160" placeholder="Ex.: Reconhecimento de dezembro" value="${esc(form.title)}">
      <div class="row"><div><label>Motivo</label><input type="text" id="prm-reason" maxlength="300" placeholder="Ex.: Meta batida" value="${esc(form.reason)}"></div>
      <div><label>Mensagem para o colaborador</label><input type="text" id="prm-message" maxlength="500" placeholder="Parabéns pelo seu trabalho!" value="${esc(form.message)}"></div></div>
      <label>Data programada para aparecer ao colaborador (opcional)</label>
      <input type="datetime-local" id="prm-release" value="${esc(form.releaseAt)}">
      <p class="sub" style="margin:6px 0 0">Horário de Brasília. Deixe em branco para aparecer após a confirmação do pagamento. Programada, ela só aparece na data e hora marcadas.</p>
      <label>Como o colaborador recebe?</label>
      <div class="prm-choices">
        <button type="button" class="prm-choice ${form.mode === 'employee_choice' ? 'sel' : ''}" data-mode="employee_choice"><b>Ele escolhe a marca</b><small>Saldo livre: cada um escolhe onde usar.</small></button>
        <button type="button" class="prm-choice ${form.mode === 'fixed_brand' ? 'sel' : ''}" data-mode="fixed_brand"><b>Marca definida</b><small>Todos recebem a mesma marca.</small></button>
      </div>
      <label>Valor por pessoa</label>
      <div class="prm-choices">${(status.values || []).map((v) => `<button type="button" class="prm-choice ${form.amount === v ? 'sel' : ''}" data-amount="${v}"><b>${esc(brl(v))}</b></button>`).join('')}</div>
      ${form.mode === 'fixed_brand' ? `<label>Marca</label><div class="prm-choices">${brandsFor(form.amount).map((b) => `
        <button type="button" class="prm-choice ${form.brandKey === b.key ? 'sel' : ''}" data-brand="${esc(b.key)}"><b>${esc(b.name)}</b><small>${esc(b.channel)} · validade ${esc(b.validity)}${b.single_use ? ' · uso único' : ''}</small></button>`).join('') || '<p>Nenhuma marca para este valor.</p>'}</div>` : ''}
      <label>Quem vai receber? (${form.selected.size} selecionado${form.selected.size === 1 ? '' : 's'})</label>
      <div class="prm-emps">${employees.length ? employees.map((e) => `
        <label><input type="checkbox" data-emp="${esc(e.id)}" ${form.selected.has(e.id) ? 'checked' : ''}>
        <span>${esc(e.full_name)}${e.job_title ? ' · ' + esc(e.job_title) : ''}${e.has_access ? '' : ' · sem acesso ao aplicativo'}</span></label>`).join('')
        : '<p class="prm-empty">Nenhum colaborador ativo cadastrado.</p>'}</div>
      <p style="margin-top:16px">Prévia do criativo que o colaborador recebe:</p>
      ${creative({ company: status.company, amount: form.amount, brandName: form.mode === 'fixed_brand' ? (brand?.name || 'Escolha a marca') : 'Vale-presente para escolher', personName: 'Nome do colaborador', reason: 'Reconhecimento', validity: form.mode === 'fixed_brand' ? brand?.validity : 'conforme a marca escolhida' })}
      <p><strong>Total: ${esc(brl(total))}</strong> (${form.selected.size} × ${esc(brl(form.amount))}), sem taxa. A premiação é liberada após a confirmação do pagamento. Depois que o cartão for emitido, não há troca nem reembolso.</p>
      <div class="prm-actions"><button type="button" class="prm-btn primary" id="prm-create">Confirmar premiação</button>
      <label class="prm-btn" style="margin:0">Logo da empresa<input type="file" id="prm-logo" accept="image/png,image/jpeg,image/webp" hidden></label></div>
      <p class="sub" style="margin-top:10px">A logo aparece no criativo ao lado da marca Certus.</p>
    </section>
    <section class="prm-card"><h3 style="margin-top:0">Premiações criadas</h3>
      ${campaigns.length ? campaigns.map((c) => `<div style="border-top:1px solid #e7e1e5;padding:14px 0">
        <strong>${esc(c.title)}</strong> <span class="prm-badge">${isScheduled(c) ? 'Programada' : esc(statusLabel(c.status))}</span>
        <div class="sub" style="margin:6px 0">${esc(brl(c.amount_per_person))} por pessoa · total ${esc(brl(c.total_amount))} · ${c.mode === 'fixed_brand' ? 'marca definida' : 'escolha do colaborador'}${c.release_at ? ' · aparece ao colaborador em ' + esc(fmtDateTime(c.release_at)) : ''}${isScheduled(c) && c.status === 'awaiting_payment' ? ' · aguardando pagamento' : ''}</div>
        ${(c.awards || []).map((a) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0"><span>${esc(a.employee_name)}${a.brand_name ? ' · ' + esc(a.brand_name) : ''}</span><span class="prm-badge">${esc(statusLabel(a.status))}</span></div>`).join('')}
        ${['awaiting_payment', 'paid'].includes(c.status) && !(c.awards || []).some((a) => ['available', 'revealed'].includes(a.status))
          ? `<button type="button" class="prm-btn" data-cancel="${esc(c.id)}">Cancelar antes da emissão</button>` : ''}
      </div>`).join('') : '<p class="prm-empty">Nenhuma premiação ainda. Crie a primeira acima.</p>'}
    </section>`;
    ['#prm-title', '#prm-reason', '#prm-message', '#prm-release'].forEach((sel) => {
      const input = root.querySelector(sel);
      if (input) input.addEventListener('input', saveDraft);
    });
    root.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { captureFields(); form.mode = b.dataset.mode; saveDraft(); draw(); });
    root.querySelectorAll('[data-amount]').forEach((b) => b.onclick = () => { captureFields(); form.amount = Number(b.dataset.amount); form.brandKey = ''; saveDraft(); draw(); });
    root.querySelectorAll('[data-brand]').forEach((b) => b.onclick = () => { captureFields(); form.brandKey = b.dataset.brand; saveDraft(); draw(); });
    root.querySelectorAll('[data-emp]').forEach((input) => input.onchange = () => {
      captureFields();
      if (input.checked) form.selected.add(input.dataset.emp); else form.selected.delete(input.dataset.emp);
      saveDraft(); draw();
    });
    root.querySelector('#prm-logo').onchange = async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      if (file.size > 300 * 1024) { say('A logo precisa ter até 300 KB.', true); return; }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
      });
      captureFields(); saveDraft();
      try {
        await api('/api/rewards/company-logo', { method: 'PUT', body: JSON.stringify({ logo_data_url: dataUrl }) });
        if (status.company) status.company.logo_data_url = dataUrl;
        say('Logo da empresa salva no criativo.'); draw();
      } catch (err) { say(err.message, true); draw(); }
    };
    root.querySelector('#prm-create').onclick = async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      captureFields(); saveDraft();
      const title = form.title.trim();
      if (title.length < 2) { say('Informe o título da premiação.', true); root.querySelector('#prm-title')?.focus(); return; }
      if (!form.selected.size) { say('Selecione pelo menos um colaborador.', true); return; }
      if (form.mode === 'fixed_brand' && !form.brandKey) { say('Escolha a marca.', true); return; }
      let releaseAtIso = null;
      if (form.releaseAt) {
        // Campo é horário de Brasília (America/Sao_Paulo, UTC-3).
        releaseAtIso = form.releaseAt + ':00-03:00';
        if (!(new Date(releaseAtIso) > new Date())) { say('A data programada já passou. Escolha uma data e hora futuras ou deixe em branco.', true); root.querySelector('#prm-release')?.focus(); return; }
      }
      btn.disabled = true;
      const ok = await modal({ title: 'Confirmar premiação?',
        bodyHtml: `<p>${form.selected.size} colaborador(es) × ${esc(brl(form.amount))} = <strong>${esc(brl(total))}</strong>, sem taxa.</p>
        ${releaseAtIso ? `<p><strong>Programada:</strong> aparece ao colaborador em ${esc(fmtDateTime(releaseAtIso))} (horário de Brasília), após a confirmação do pagamento.</p>` : '<p>A premiação é liberada após a confirmação do pagamento.</p>'}<p>O colaborador tem 60 dias para solicitar a partir da liberação. Depois que o cartão for emitido, não há troca nem reembolso.</p>`,
        confirmLabel: 'Confirmar' });
      if (!ok) { btn.disabled = false; return; }
      try {
        const d = await api('/api/rewards/campaigns', { method: 'POST', body: JSON.stringify({
          title, reason: form.reason.trim(),
          message: form.message.trim(),
          mode: form.mode, brand_key: form.mode === 'fixed_brand' ? form.brandKey : null,
          amount_per_person: form.amount, employee_ids: [...form.selected], release_at: releaseAtIso,
          idempotency_key: form.idempotencyKey || (form.idempotencyKey = newIdempotencyKey()),
        }) });
        say(d.message || 'Premiação criada.');
        clearDraft();
        form.selected.clear(); form.title = ''; form.reason = ''; form.message = '';
        form.brandKey = ''; form.releaseAt = ''; form.idempotencyKey = newIdempotencyKey();
        await load();
      } catch (err) { say(err.message, true); btn.disabled = false; }
    };
    root.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => {
      const ok = await modal({ title: 'Cancelar premiação?',
        bodyHtml: '<p>Cancelamento só é possível antes da emissão do cartão. Se o pagamento já foi confirmado, o reembolso será processado.</p>',
        confirmLabel: 'Cancelar premiação' });
      if (!ok) return;
      try {
        const d = await api('/api/rewards/campaigns/' + encodeURIComponent(b.dataset.cancel) + '/cancel',
          { method: 'POST', body: JSON.stringify({ reason: 'Cancelado pela gestão antes da emissão' }) });
        say(d.message); await load();
      } catch (err) { say(err.message, true); }
    });
  }
  try { await load(); } catch (e) { root.innerHTML = `<div class="prm-card prm-empty">${esc(e.message)}</div>`; }
}

/* ===== Colaborador: Meus benefícios ===== */
async function mountEmployee(root, ctx) {
  const api = makeApi(ctx);
  const say = (m, bad) => ctx.onMessage?.(m, bad);
  const chosen = new Map();
  async function load() {
    const data = await api('/api/rewards/mine');
    draw(data);
  }
  function draw(data) {
    const items = data.items || [];
    root.innerHTML = `
    <h2>Meus benefícios</h2><p class="sub">Seus prêmios ficam aqui. O código é só seu: revele na hora de usar e não compartilhe.</p>
    ${items.length ? items.map((a) => `
    <section class="prm-card">
      ${creative({ company: data.company, amount: a.amount, brandName: a.brand?.name || 'Vale-presente para escolher', personName: ctx.user?.name || '', reason: a.reason || a.title, validity: a.brand?.validity || 'conforme a marca escolhida' })}
      <p><span class="prm-badge">${esc(statusLabel(a.status))}</span></p>
      ${a.message ? `<p>${esc(a.message)}</p>` : ''}
      ${a.status === 'awaiting_choice' ? `
        ${a.mode === 'employee_choice' ? `<label>Escolha onde usar</label>
        <div class="prm-choices">${(a.choices || []).map((b) => `
          <button type="button" class="prm-choice ${chosen.get(a.id) === b.key ? 'sel' : ''}" data-choice="${esc(a.id)}:${esc(b.key)}">
          <b>${esc(b.name)}</b><small>${esc(b.channel)} · validade ${esc(b.validity)}${b.single_use ? ' · uso único, sem saldo restante' : ''}${b.adult_only ? ' · somente 18+' : ''}</small></button>`).join('')}</div>`
        : `<p>Marca definida pela empresa: <strong>${esc(a.brand?.name || '')}</strong> · ${esc(a.brand?.channel || '')} · validade ${esc(a.brand?.validity || '')}${a.brand?.single_use ? ' · uso único, sem saldo restante' : ''}</p>`}
        <p class="sub">Confira validade e onde aceita antes de confirmar. Depois de confirmar, não dá para trocar de marca.</p>
        <button type="button" class="prm-btn primary" data-request="${esc(a.id)}">Gerar meu cartão</button>`
      : a.status === 'requested' || a.status === 'issuing' || a.status === 'error'
        ? '<p>Pedido recebido. Seu cartão fica disponível em até 1 dia útil aqui em Meus benefícios.</p>'
        : ['available', 'revealed'].includes(a.status)
          ? `<p>${esc(a.brand?.instructions || '')}${a.expires_at ? ' Validade: ' + esc(String(a.expires_at).slice(0, 10).split('-').reverse().join('/')) + '.' : ''}</p>
             <div data-code="${esc(a.id)}"></div>
             <button type="button" class="prm-btn primary" data-reveal="${esc(a.id)}">Revelar código</button>`
          : ''}
    </section>`).join('')
    : '<section class="prm-card prm-empty"><strong>Nenhum prêmio por aqui ainda.</strong><br>Quando sua empresa premiar você, o cartão aparece nesta tela.</section>'}`;
    root.querySelectorAll('[data-choice]').forEach((b) => b.onclick = () => {
      const [id, key] = b.dataset.choice.split(':'); chosen.set(id, key); draw(data);
    });
    root.querySelectorAll('[data-request]').forEach((b) => b.onclick = async () => {
      const award = items.find((x) => x.id === b.dataset.request);
      const brandKey = award.mode === 'employee_choice' ? chosen.get(award.id) : award.brand?.key;
      if (award.mode === 'employee_choice' && !brandKey) { say('Escolha uma marca primeiro.', true); return; }
      const brand = (award.choices || []).find((x) => x.key === brandKey) || award.brand;
      let adultConfirmed = false;
      if (brand?.adult_only) {
        adultConfirmed = await modal({ title: 'Somente para maiores de 18 anos',
          bodyHtml: '<p>Esta marca vende bebidas alcoólicas. Ao confirmar, você declara ter 18 anos ou mais.</p>',
          confirmLabel: 'Tenho 18 anos ou mais' });
        if (!adultConfirmed) return;
      }
      const ok = await modal({ title: 'Confirmar ' + (brand?.name || 'marca') + '?',
        bodyHtml: `<p>Valor: <strong>${esc(brl(award.amount))}</strong> · ${esc(brand?.channel || '')} · validade ${esc(brand?.validity || '')}.</p>
        ${brand?.single_use ? '<p><strong>Uso único:</strong> se comprar menos que o valor, a diferença se perde.</p>' : ''}
        <p>Depois de confirmar, não dá para trocar de marca. O cartão fica disponível em até 1 dia útil.</p>`,
        confirmLabel: 'Confirmar e gerar' });
      if (!ok) return;
      b.disabled = true;
      try {
        const d = await api('/api/rewards/mine/' + encodeURIComponent(award.id) + '/request',
          { method: 'POST', body: JSON.stringify({ brand_key: brandKey, adult_confirmed: adultConfirmed }) });
        say(d.message); await load();
      } catch (e) { say(e.message, true); b.disabled = false; }
    });
    root.querySelectorAll('[data-reveal]').forEach((b) => b.onclick = async () => {
      const password = await passwordModal('Revelar código', 'Informe sua senha. Revele só na hora de usar e não compartilhe o código.');
      if (!password) return;
      try {
        const d = await api('/api/rewards/mine/' + encodeURIComponent(b.dataset.reveal) + '/reveal',
          { method: 'POST', body: JSON.stringify({ password }) });
        const box = root.querySelector(`[data-code="${CSS.escape(b.dataset.reveal)}"]`);
        if (box) box.innerHTML = `<div class="prm-code">${esc(d.code)}</div>
          ${d.pin ? `<p style="text-align:center">Senha/PIN: <strong>${esc(d.pin)}</strong></p>` : ''}
          <div class="prm-actions" style="justify-content:center"><button type="button" class="prm-btn" data-copy>Copiar código</button></div>`;
        box?.querySelector('[data-copy]')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(d.code); say('Código copiado.'); }
          catch { say('Não foi possível copiar. Anote o código da tela.', true); }
        });
      } catch (e) { say(e.message, true); }
    });
  }
  try { await load(); } catch (e) { root.innerHTML = `<div class="prm-card prm-empty">${esc(e.message)}</div>`; }
}

window.CertusPremiacoes = Object.freeze({ renderPage, mount, mountEmployee, creative, statusLabel });
})();

/* CERTUS Master — Operacional e regulamentar (varredura 26/12/2026).
   Estado do servidor sem segredos, cadastro regulamentar (fonte do AEJ),
   acordos coletivos de banco de horas aguardando ativação e aplicação
   manual do desconto de indicado. Sem modal nativo do navegador. */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateBr = v => {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
};
const dateTimeBr = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
const yesNo = v => v ? '<span class="pill">Ligado</span>' : '<span class="pill red">Desligado</span>';
let regulatory = null;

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

const GATE_LABELS = [
  ['bank_hours_maintenance', 'Manutenção automática do banco de horas'],
  ['contract_signing', 'Envio de assinatura de contrato'],
  ['email_delivery', 'E-mail transacional'],
  ['management_mfa_required', '2FA obrigatório da gestão'],
  ['mercadopago_creation_ready', 'Mercado Pago pronto p/ novas cobranças'],
  ['mercadopago_creation_paused', 'Criação Mercado Pago pausada'],
  ['mercadopago_master_mutations', 'Ações Master no Mercado Pago'],
  ['infinitepay_configured', 'InfinitePay configurada (benefícios)'],
  ['subscription_scheduler', 'Agendador de renovação de assinatura'],
  ['node_env_production', 'Ambiente de produção'],
];
const QUEUE_LABELS = [
  ['document_signing_pending', 'Documentos aguardando assinatura'],
  ['partner_commissions_released', 'Comissões liberadas aguardando pagamento'],
  ['partner_commissions_overdue', 'Comissões liberadas vencidas'],
  ['rewards_payment_alerts', 'Benefícios com pagamento em revisão/segurado'],
  ['rewards_pix_pending', 'Pix de benefícios pendentes'],
];
const VAULT_LABELS = [
  ['selfie', 'Selfie de aceite'],
  ['payslip', 'Holerites'],
  ['reward', 'Códigos de benefícios'],
  ['biometric', 'Biometria'],
];

function statusHtml(item) {
  const gates = item.gates || {};
  const queues = item.queues || {};
  const vaults = item.vaults || {};
  const alerts = item.alerts || [];
  const ecpf = item.ecpf || {};
  const safeid = item.safeid || {};
  const quota = safeid.quota || {};
  return `
  <article class="demo-card">
    <h3>Estado operacional do servidor</h3>
    <p class="sub">Somente sim/não, datas e contagens — nenhum segredo é exibido.
    Gerado em ${esc(dateTimeBr(item.generated_at))} · versão do código ${esc(item.commit || 'não informada')}
    · migrações aplicadas: ${esc(item.migrations ? `${item.migrations.count} (última ${item.migrations.latest})` : 'não foi possível ler')}.</p>
    ${alerts.length ? alerts.map(a => `<p class="sub"><span class="pill ${a.severity === 'critical' ? 'red' : 'warm'}">${a.severity === 'critical' ? 'Crítico' : 'Atenção'}</span> ${esc(a.message)}</p>`).join('') : '<p class="sub">Nenhum alerta operacional no momento.</p>'}
    <h4>Chaves de funcionamento</h4>
    ${GATE_LABELS.map(([key, label]) => `<p class="sub">${esc(label)}: ${yesNo(gates[key])}</p>`).join('')}
    <p class="sub">Manutenção do banco de horas e envio de assinatura nascem ligados;
    só desligam com a chave do servidor explicitamente em <b>false</b>. A manutenção só age
    nas empresas que ligaram o automatismo na Gestão.</p>
    <h4>Certificados e selos</h4>
    <p class="sub">e-CPF da Certus: ${ecpf.ready ? '<span class="pill">Pronto</span>' : '<span class="pill red">Não pronto</span>'}
    ${ecpf.valid_to ? `· válido até ${esc(dateBr(ecpf.valid_to))}${ecpf.days_remaining != null ? ` (${esc(ecpf.days_remaining)} dia(s))` : ''}` : ''}
    ${ecpf.reason ? `· ${esc(ecpf.reason)}` : ''}</p>
    <p class="sub">SafeID (selo e-CNPJ): ${safeid.connected ? '<span class="pill">Conectado</span>' : '<span class="pill red">Desconectado</span>'}
    ${safeid.expires_at ? `· sessão até ${esc(dateTimeBr(safeid.expires_at))}` : ''}
    ${safeid.certificate_not_after ? `· certificado até ${esc(dateBr(safeid.certificate_not_after))}` : ''}
    ${quota.remaining != null ? `· selos restantes no mês: ${esc(quota.remaining)} de ${esc(quota.limit ?? '—')}` : ''}</p>
    <p class="sub">Cadastro regulamentar (AEJ): ${item.regulatory?.complete ? '<span class="pill">Completo</span>' : `<span class="pill red">Incompleto</span> falta ${esc((item.regulatory?.missing || []).join(', ') || 'conferir')}`}</p>
    <h4>Cofres (chaves de cifra)</h4>
    ${VAULT_LABELS.map(([key, label]) => {
      const v = vaults[key] || {};
      return `<p class="sub">${esc(label)}: ${v.configured ? `<span class="pill">Configurado</span> ${esc(v.key_count)} chave(s), ativa ${v.active_configured ? 'declarada' : 'não declarada (usa a única/fallback)'}` : '<span class="pill red">Não configurado</span>'}</p>`;
    }).join('')}
    <h4>Filas</h4>
    ${QUEUE_LABELS.map(([key, label]) => `<p class="sub">${esc(label)}: <b>${esc(queues[key] ?? '—')}</b></p>`).join('')}
  </article>`;
}

function regulatoryHtml(item) {
  const d = item?.developer || {};
  const responsibles = item?.responsibles || [];
  const field = (name, label, value, attrs = '') =>
    `<label>${esc(label)}<input name="${esc(name)}" value="${esc(value || '')}" ${attrs}></label>`;
  return `
  <article class="demo-card">
    <h3>Cadastro regulamentar (fonte única do AEJ)</h3>
    <p class="sub">Estes dados alimentam o arquivo AEJ e os atestados. Salvar aqui dispensa
    variáveis duplicadas no servidor. Registro INPI: <b>${esc(item?.process?.definitive_registration_number || '—')}</b>
    (${esc(item?.process?.status || '—')}) · atualizado em ${esc(dateTimeBr(item?.updated_at))}.
    Documentos, certificados e evidência do registro já cadastrados são preservados ao salvar.</p>
    <form id="mo-regulatory-form" novalidate>
      ${field('legal_name', 'Razão social da desenvolvedora', d.legal_name, 'maxlength="200"')}
      ${field('trade_name', 'Nome fantasia', d.trade_name, 'maxlength="160"')}
      ${field('cnpj', 'CNPJ da desenvolvedora', d.cnpj, 'maxlength="18" inputmode="numeric"')}
      ${field('contact_email', 'E-mail de contato', d.contact_email, 'maxlength="254" type="email"')}
      ${field('contact_phone', 'Telefone de contato', d.contact_phone, 'maxlength="40"')}
      ${field('address', 'Endereço', d.address, 'maxlength="500"')}
      ${field('software_version', 'Versão do programa (AEJ)', item?.software_version, 'maxlength="80"')}
      <h4>Responsáveis</h4>
      <p class="sub">${responsibles.length ? responsibles.map(r => `${esc(r.name)} — ${esc(r.function)}`).join('<br>') : 'Nenhum responsável cadastrado.'}</p>
      <p class="sub">Para incluir/alterar responsáveis, documentos ou certificados, use os campos abaixo
      em JSON (mesmo formato já cadastrado). Deixe como está para preservar.</p>
      <label>Responsáveis (JSON)<textarea name="responsibles_json" rows="4">${esc(JSON.stringify(responsibles, null, 1))}</textarea></label>
      <label>Documentos (JSON)<textarea name="documents_json" rows="4">${esc(JSON.stringify(item?.documents || [], null, 1))}</textarea></label>
      <label>Certificados (JSON)<textarea name="certificates_json" rows="4">${esc(JSON.stringify(item?.certificates || [], null, 1))}</textarea></label>
      <p class="sub" id="mo-regulatory-error" role="alert" hidden></p>
      <button type="submit" class="demo-button">Salvar cadastro regulamentar</button>
    </form>
  </article>`;
}

function collectiveHtml(items) {
  return `
  <article class="demo-card">
    <h3>Acordos coletivos de banco de horas aguardando ativação (${items.length})</h3>
    <p class="sub">A empresa registra o acordo coletivo com o PDF e a vigência; ele só passa a valer
    depois da sua análise aqui, com justificativa e código do autenticador. Rejeitar não apaga o
    histórico: a empresa registra um novo com o documento correto.</p>
    ${items.length ? items.map(a => `
    <div style="border-top:1px solid #e7e1e5;padding:14px 0">
      <strong>${esc(a.company_name || 'Empresa')}</strong> · ${esc(a.instrument_reference || 'Acordo coletivo')}
      <p class="sub">Vigência ${esc(dateBr(a.valid_from))} a ${a.valid_to ? esc(dateBr(a.valid_to)) : '<b>sem fim (não pode ativar)</b>'}
      · período de compensação ${esc(a.period_months)} mês(es)
      · documento: ${a.has_document ? `${esc(a.evidence_name || 'PDF anexado')} · hash ${esc(String(a.evidence_sha256 || '').slice(0, 16))}…` : '<b>sem PDF (não pode ativar)</b>'}
      · registrado em ${esc(dateTimeBr(a.created_at))}</p>
      <div>
        ${a.has_document ? `<button type="button" class="demo-button" data-mo-doc data-company="${esc(a.company_id)}" data-id="${esc(a.id)}" data-name="${esc(a.evidence_name || 'acordo-coletivo.pdf')}">Baixar documento</button>` : ''}
        <button type="button" class="demo-button" data-mo-decision="activate" data-company="${esc(a.company_id)}" data-id="${esc(a.id)}" ${(!a.has_document || !a.valid_to) ? 'disabled' : ''}>Ativar (2FA)</button>
        <button type="button" class="demo-button" data-mo-decision="reject" data-company="${esc(a.company_id)}" data-id="${esc(a.id)}">Rejeitar (2FA)</button>
      </div>
    </div>`).join('') : '<p class="sub">Nenhum acordo coletivo aguardando análise.</p>'}
  </article>`;
}

function discountHtml() {
  return `
  <article class="demo-card">
    <h3>Aplicar desconto de indicado</h3>
    <p class="sub">Reaplica o desconto do parceiro na assinatura vigente da empresa indicada
    (ponto que move dinheiro: exige código do autenticador e fica auditado). Fatura aberta ainda
    sem checkout do provedor é recalculada na hora; cobrança já gerada no provedor não é alterada
    em silêncio — o desconto vale da próxima fatura. O desconto também já entra sozinho na
    contratação, na renovação e na troca de plano.</p>
    <form id="mo-discount-form" novalidate>
      <label>ID da indicação (parceiros)<input name="referral_id" required maxlength="80" placeholder="Cole o ID da indicação"></label>
      <label>Desconto (%) — vazio usa o da regra da indicação<input name="discount_percent" type="number" min="0" max="100" step="0.01" placeholder="40"></label>
      <p class="sub" id="mo-discount-error" role="alert" hidden></p>
      <button type="submit" class="demo-button">Aplicar desconto (2FA)</button>
    </form>
  </article>`;
}

async function load(ctx) {
  const [status, reg, pending] = await Promise.all([
    ctx.apiGet('/api/master/config-status'),
    ctx.apiGet('/api/master/regulatory-config'),
    ctx.apiGet('/api/master/bank-hours/collective-agreements/pending'),
  ]);
  regulatory = reg.item || null;
  return statusHtml(status.item || {})
    + collectiveHtml(pending.items || [])
    + regulatoryHtml(regulatory)
    + discountHtml();
}

function bind(ctx) {
  const regForm = document.getElementById('mo-regulatory-form');
  if (regForm) {
    regForm.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = document.getElementById('mo-regulatory-error');
      const fail = message => { if (errorBox) { errorBox.textContent = message; errorBox.hidden = false; } };
      if (errorBox) errorBox.hidden = true;
      const data = new FormData(regForm);
      let responsibles; let documents; let certificates;
      try {
        responsibles = JSON.parse(String(data.get('responsibles_json') || '[]'));
        documents = JSON.parse(String(data.get('documents_json') || '[]'));
        certificates = JSON.parse(String(data.get('certificates_json') || '[]'));
      } catch { return fail('Responsáveis, documentos ou certificados em JSON inválido. Confira e tente de novo.'); }
      const payload = {
        developer: {
          legal_name: String(data.get('legal_name') || '').trim(),
          trade_name: String(data.get('trade_name') || '').trim(),
          cnpj: String(data.get('cnpj') || '').trim(),
          contact_email: String(data.get('contact_email') || '').trim(),
          contact_phone: String(data.get('contact_phone') || '').trim(),
          address: String(data.get('address') || '').trim(),
        },
        responsibles,
        software_version: String(data.get('software_version') || '').trim(),
        documents,
        certificates,
        definitive_registration_number: regulatory?.process?.definitive_registration_number || '',
        registration_status: regulatory?.process?.status || 'pending',
        registration_evidence: regulatory?.process?.registration_evidence || {},
      };
      const submit = regForm.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        const result = await ctx.apiWrite('/api/master/regulatory-config', 'PUT', payload);
        await alertMsg(result.note || 'Cadastro regulamentar salvo.');
        if (ctx.refresh) await ctx.refresh();
      } catch (e) {
        fail(e.message || 'Não foi possível salvar o cadastro regulamentar.');
        submit.disabled = false;
      }
    });
  }

  document.querySelectorAll('[data-mo-doc]').forEach(button => {
    button.addEventListener('click', async () => {
      try {
        const session = window.CertusMasterSession;
        const token = session?.getToken?.();
        const base = session?.apiBase || '';
        const r = await fetch(`${base}/api/master/bank-hours/companies/${encodeURIComponent(button.dataset.company)}/agreements/${encodeURIComponent(button.dataset.id)}/document`,
          { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (!r.ok) throw Error('Não foi possível baixar o documento do acordo.');
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = button.dataset.name || 'acordo-coletivo.pdf';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      } catch (e) { await alertMsg(e.message || 'Não foi possível baixar o documento.'); }
    });
  });

  document.querySelectorAll('[data-mo-decision]').forEach(button => {
    button.addEventListener('click', async () => {
      const decision = button.dataset.moDecision;
      const label = decision === 'activate' ? 'ativar' : 'rejeitar';
      const justification = window.CertusDialog?.prompt
        ? await window.CertusDialog.prompt(`Justificativa para ${label} este acordo coletivo (mínimo 8 caracteres):`) : null;
      if (!justification || justification.trim().length < 8) {
        if (justification !== null) await alertMsg('Informe a justificativa (mínimo 8 caracteres).');
        return;
      }
      const code = await askCode();
      if (!code) return;
      button.disabled = true;
      try {
        const result = await ctx.apiWrite(
          `/api/master/bank-hours/companies/${encodeURIComponent(button.dataset.company)}/agreements/${encodeURIComponent(button.dataset.id)}/decision`,
          'POST', { decision, justification: justification.trim(), code });
        await alertMsg(result.note || 'Decisão registrada e auditada.');
        if (ctx.refresh) await ctx.refresh();
      } catch (e) {
        await alertMsg(e.message || 'Não foi possível registrar a decisão.');
        button.disabled = false;
      }
    });
  });

  const discountForm = document.getElementById('mo-discount-form');
  if (discountForm) {
    discountForm.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = document.getElementById('mo-discount-error');
      const fail = message => { if (errorBox) { errorBox.textContent = message; errorBox.hidden = false; } };
      if (errorBox) errorBox.hidden = true;
      const data = new FormData(discountForm);
      const referralId = String(data.get('referral_id') || '').trim();
      if (!referralId) return fail('Informe o ID da indicação.');
      const rawDiscount = String(data.get('discount_percent') || '').trim();
      const code = await askCode();
      if (!code) return;
      const submit = discountForm.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        const payload = { code };
        if (rawDiscount !== '') payload.discount_percent = Number(rawDiscount);
        const result = await ctx.apiWrite(
          `/api/master/partners/referrals/${encodeURIComponent(referralId)}/apply-discount`, 'POST', payload);
        await alertMsg(result.note || 'Desconto aplicado na assinatura.');
        if (ctx.refresh) await ctx.refresh();
      } catch (e) {
        fail(e.message || 'Não foi possível aplicar o desconto.');
        submit.disabled = false;
      }
    });
  }
}

window.CertusMasterOperacional = Object.freeze({ load, bind });
})();

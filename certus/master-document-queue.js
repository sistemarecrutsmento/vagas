/* CERTUS Master — fila de pendências de assinatura/documentos por empresa.
   Atestados: assinatura automática e-CPF A1 no servidor. Contrato: o
   cliente aceita dentro da plataforma com selfie (trilha de prova só
   visível aqui no Master) e, com sessão SafeID válida (e-CNPJ em nuvem
   autorizado pelo titular), a Certus assina automaticamente. Não há mais
   upload de PDF assinado, nem aqui nem na empresa (decisão do Fábio,
   22/12/2026); documento já assinado pelo fluxo antigo segue válido.
   Ações que assinam ou mexem na sessão SafeID exigem step-up TOTP do
   Master (campo `code` no corpo, igual a parceiros/pagamento manual). */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const apiBase = 'https://certus-api.onrender.com';
  const date = v => (v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

  /* PONTOS DE CHAMADA DA API (coordenador alinha se os nomes mudarem):
     POST /api/master/safeid/authorization        { code }  (step-up TOTP)
     POST /api/master/safeid/revoke               { code }  (step-up TOTP)
     POST /api/master/documents/:id/sign-safeid   { code }  (step-up TOTP)
     POST /api/master/documents/:id/retry-signing { code }  (step-up TOTP)
     GET  /api/master/documents/:id/acceptance-evidence -> trilha de prova
       do aceite do cliente: { document, evidence|null } com
       accepted_by_name/email, accepted_at, document_sha256, ip_address,
       device_model, user_agent e selfie { has_selfie, content_type,
       sha256, bytes, url } (sem os bytes da foto).
     GET  /api/master/documents/:id/acceptance-evidence/selfie -> imagem,
       só com Bearer do Master; nunca URL pública. */
  const evidencePath = id =>
    `/api/master/documents/${encodeURIComponent(id)}/acceptance-evidence`;
  const evidenceSelfiePath = id =>
    `/api/master/documents/${encodeURIComponent(id)}/acceptance-evidence/selfie`;

  /* Token real da sessão Master, que vive só em memória no runtime.
     Nunca ler de sessionStorage: 'certus_token' é o token de suporte da
     Gestão, e o Master não persiste token (decisão do Fábio, 22/12). */
  function token() { return window.CertusMasterSession?.getToken?.() || ''; }

  async function api(path, options = {}) {
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token()}`, Accept: 'application/json', ...(options.headers || {}) },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
    return data;
  }

  function postWithCode(path, code) {
    return api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
  }

  function renderQueue({ items, automatic_signing_configured, safeid }) {
    const rows = items.map(item => '<article class="card" style="margin:8px 0;padding:12px">'
      + `<strong>${esc(item.employer_legal_name || item.company_name || '')}</strong> · ${esc(item.title)}<br>`
      + `<span>Status: ${esc(item.status_label)} · desde ${esc(date(item.generated_at))}`
      + `${item.signing_attempts ? ` · tentativas automáticas: ${esc(item.signing_attempts)}` : ''}</span>`
      + (item.last_error ? `<br><span>Motivo da pendência: ${esc(item.last_error)}</span>` : '')
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
      + `<button type="button" data-doc-download data-id="${esc(item.id)}">Baixar PDF gerado</button>`
      + (item.kind !== 'contrato'
        ? `<button type="button" data-doc-retry data-id="${esc(item.id)}">Tentar assinatura automática</button>` : '')
      + (item.kind === 'contrato' && item.status === 'aguardando_assinatura_certus'
        ? `<button type="button" data-doc-safeid data-id="${esc(item.id)}">Assinar com SafeID</button>` : '')
      + `<button type="button" data-doc-evidence data-id="${esc(item.id)}">Ver trilha de prova</button>`
      + '</div>'
      + `<div data-doc-evidence-box="${esc(item.id)}"></div></article>`).join('');
    return '<section id="master-document-queue" style="margin:16px">'
      + '<h2>Assinatura da Certus — SafeID (e-CNPJ)</h2>'
      + '<p><strong>Para autorizar:</strong> digite o código de dois fatores abaixo e toque em <strong>Autorizar SafeID</strong>. Depois confirme no aplicativo SafeID escolhendo o e-CNPJ da Certus.</p>'
      + `<p>Assinatura automática dos atestados (e-CPF A1 no servidor): <strong>${automatic_signing_configured ? 'configurada' : 'não configurada — pendências aguardam configuração'}</strong>.</p>`
      + renderSafeId(safeid)
      + '<label style="display:block;margin:12px 0">Código de dois fatores do Master'
      + '<input type="text" data-doc-queue-code inputmode="numeric" pattern="[0-9]{6}" maxlength="6" '
      + 'autocomplete="one-time-code" style="display:block;margin-top:4px;min-height:40px"></label>'
      + '<p>Exigido para autorizar/revogar o SafeID, assinar com SafeID e tentar a assinatura '
      + 'automática de novo. O código é de uso único: gere um novo a cada ação.</p>'
      + (items.length ? rows : '<p>Nenhuma pendência de assinatura.</p>')
      + '<p data-doc-queue-message role="status"></p></section>';
  }

  /* Cota mensal SafeID (item 10): usados/restantes do mês, com alerta
     perto do limite e quando esgota. Automático para na cota; o botão
     manual continua como emergência consciente. */
  function renderSafeIdQuota(quota) {
    if (!quota) return '';
    if (!quota.available) {
      return '<p><strong>Cota mensal do SafeID: contador indisponível</strong> '
        + '(tabela de uso ainda não migrada ou banco indisponível) — confira antes de assinar em lote.</p>';
    }
    const base = `Cota mensal do SafeID (${esc(quota.period)}): <strong>${esc(quota.used)} de ${esc(quota.limit)} usadas · ${esc(quota.remaining)} restantes</strong>`
      + ` (${esc(quota.succeeded ?? 0)} assinadas, ${esc(quota.failed ?? 0)} falhas; teto de ${esc(quota.auto_max_attempts_per_document ?? 8)} tentativas automáticas por documento).`;
    if (quota.state === 'exhausted') {
      return `<p role="alert"><strong>⚠ ${base} COTA ESGOTADA:</strong> a assinatura automática está parada até o próximo mês; só o botão manual assina, em emergência.</p>`;
    }
    if (quota.state === 'near_limit') {
      return `<p role="alert"><strong>⚠ ${base} Perto do limite:</strong> priorize os contratos essenciais e avalie ampliar o plano do SafeID.</p>`;
    }
    return `<p>${base}</p>`;
  }

  function renderSafeId(safeid) {
    const quota = renderSafeIdQuota(safeid?.quota);
    if (!safeid?.configured) {
      return '<p>Contrato com SafeID (e-CNPJ em nuvem): <strong>não configurado no servidor</strong> — contratos aceitos pelo cliente aguardam até cadastrar a aplicação SafeID e as variáveis no Render.</p>' + quota;
    }
    if (safeid.connected) {
      return `<p>Contrato com SafeID (e-CNPJ em nuvem): <strong>sessão ativa até ${esc(date(safeid.expires_at))}</strong> — contratos aguardando a Certus são assinados automaticamente.</p>`
        + quota
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">'
        + '<button type="button" data-safeid-authorize>Renovar autorização SafeID</button>'
        + '<button type="button" data-safeid-revoke>Revogar sessão SafeID</button></div>';
    }
    return '<p>Contrato com SafeID (e-CNPJ em nuvem): <strong>sem sessão válida</strong> — autorize uma vez (até 30 dias) para os contratos serem assinados automaticamente.</p>'
      + quota
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">'
      + '<button type="button" data-safeid-authorize>Autorizar SafeID</button></div>';
  }

  /* Normaliza a resposta de evidências no formato implementado
     ({ document, evidence: { accepted_by_*, ip_address, user_agent,
     selfie: { has_selfie, url, content_type } } }) e aceita também os
     formatos antigos/planos (selfie_base64/selfie_mime/selfie_url).
     Selfie só sai daqui como data URL montada aqui ou caminho /api/ para
     buscar via blob autenticado — nunca URL pública vinda da resposta. */
  const safeApiPath = v => (typeof v === 'string' && v.startsWith('/api/')
    && !v.startsWith('//') && !/[\s"'<>\\]/.test(v) ? v : '');

  function normalizeEvidence(data, id) {
    const ev = data?.evidence ?? data?.item ?? (data && !('evidence' in data) ? data : null);
    if (!ev || typeof ev !== 'object') {
      return { hasEvidence: false, signer: '', email: '', acceptedAt: '', sha256: '',
        textSha256: '', ip: '', device: '', browser: '', source: '',
        hasSelfie: false, selfieSrc: '', selfiePath: '' };
    }
    const selfie = ev.selfie && typeof ev.selfie === 'object' ? ev.selfie : {};
    const base64 = ev.selfie_base64 || selfie.base64 || '';
    const mime = ev.selfie_content_type || ev.selfie_mime
      || selfie.content_type || selfie.mime || 'image/jpeg';
    let selfieSrc = '';
    if (base64 && /^image\/(jpeg|png|webp)$/.test(mime) && /^[A-Za-z0-9+/=]+$/.test(base64)) {
      selfieSrc = `data:${mime};base64,${base64}`;
    } else if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(ev.selfie_data_url || '')) {
      selfieSrc = ev.selfie_data_url;
    } else if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
      typeof ev.selfie === 'string' ? ev.selfie : '')) {
      selfieSrc = ev.selfie;
    }
    const hasSelfie = Boolean(selfieSrc || selfie.has_selfie || ev.has_selfie || base64);
    let selfiePath = selfieSrc ? ''
      : safeApiPath(selfie.url) || safeApiPath(ev.selfie_url) || safeApiPath(ev.selfie_path);
    if (!selfieSrc && !selfiePath && hasSelfie && id && uuid.test(id)) {
      selfiePath = evidenceSelfiePath(id);
    }
    return {
      hasEvidence: true,
      signer: ev.accepted_by_name || ev.signer_name || ev.name || '',
      email: ev.accepted_by_email || ev.signer_email || ev.email || '',
      acceptedAt: ev.accepted_at || ev.signed_at || ev.created_at || '',
      sha256: ev.document_sha256 || ev.contract_sha256 || ev.sha256 || '',
      textSha256: ev.accepted_text_sha256 || ev.text_sha256 || '',
      ip: ev.ip_address || ev.ip || '',
      device: ev.device_model || ev.device || '',
      browser: ev.user_agent || ev.browser || '',
      source: ev.source || '',
      hasSelfie,
      selfieSrc,
      selfiePath,
    };
  }

  function renderEvidence(data, id) {
    const ev = normalizeEvidence(data, id);
    const rows = [
      ['Quem aceitou', [ev.signer, ev.email].filter(Boolean).join(' · ')],
      ['Data e hora', ev.acceptedAt ? date(ev.acceptedAt) : ''],
      ['Hash do documento aceito (SHA-256)', ev.sha256],
      ...(ev.textSha256 && ev.textSha256 !== ev.sha256
        ? [['Hash do texto aceito (SHA-256)', ev.textSha256]] : []),
      ['IP', ev.ip],
      ['Aparelho', ev.device],
      ['Navegador', ev.browser],
    ].filter(([, value]) => value);
    if (!ev.hasEvidence || (!rows.length && !ev.selfieSrc && !ev.selfiePath)) {
      return '<p>Sem trilha de prova registrada para este documento '
        + '(pode ter sido assinado antes do aceite com selfie na plataforma, '
        + 'ou o cliente ainda não aceitou).</p>';
    }
    return '<div style="margin-top:8px"><strong>Trilha de prova do aceite (só Master)</strong>'
      + rows.map(([label, value]) =>
        `<div>${esc(label)}: <span style="overflow-wrap:anywhere">${esc(value)}</span></div>`).join('')
      + (ev.selfieSrc
        ? `<img alt="Selfie de quem aceitou" src="${esc(ev.selfieSrc)}" style="max-width:220px;border-radius:12px;display:block;margin-top:8px">`
        : ev.selfiePath
          ? '<p data-doc-evidence-selfie>Carregando selfie…</p>'
          : '<p>Selfie não registrada neste aceite.</p>')
      + '</div>';
  }

  async function refresh(root) {
    if (!root) return;
    if (!token()) {
      root.innerHTML = '<section id="master-document-queue" style="margin:16px">'
        + '<h2>Assinatura da Certus — SafeID (e-CNPJ)</h2>'
        + '<p>Sessão do Master não encontrada nesta aba. Saia e entre de novo no Master para autorizar o SafeID.</p></section>';
      return;
    }
    try {
      const data = await api('/api/master/document-signing-queue');
      root.innerHTML = renderQueue(data);
      bind(root);
    } catch (error) {
      root.innerHTML = `<section id="master-document-queue" style="margin:16px"><h2>Assinatura da Certus — SafeID (e-CNPJ)</h2><p>Não foi possível carregar o estado do SafeID: ${esc(error.message)}</p><button type="button" data-doc-queue-retry>Tentar de novo</button></section>`;
      root.querySelector('[data-doc-queue-retry]')?.addEventListener('click', () => refresh(root));
    }
  }

  function bind(root) {
    const message = text => {
      const box = root.querySelector('[data-doc-queue-message]');
      if (box) box.textContent = text;
    };
    /* Lê e limpa o código de dois fatores. Código errado/expirado só
       mostra a mensagem da API: a sessão do Master não é derrubada. */
    const takeCode = () => {
      const input = root.querySelector('[data-doc-queue-code]');
      const code = String(input?.value || '').trim();
      if (input) input.value = '';
      if (!/^\d{6}$/.test(code)) {
        message('Informe o código de dois fatores do Master (6 dígitos) no campo acima e toque na ação de novo.');
        input?.focus();
        return null;
      }
      return code;
    };
    const codeError = error => message(
      `${error.message} Sua sessão continua ativa — gere um novo código no autenticador e tente de novo.`);

    root.querySelectorAll('[data-doc-download]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          const response = await fetch(`${apiBase}/api/master/documents/${encodeURIComponent(button.dataset.id)}/pdf`, {
            headers: { Authorization: `Bearer ${token()}`, Accept: 'application/pdf' }, cache: 'no-store',
          });
          if (!response.ok) throw new Error('PDF indisponível.');
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'documento-certus.pdf';
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch (error) { message(error.message); } finally { button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-doc-retry]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        const code = takeCode();
        if (!code) return;
        button.disabled = true;
        try {
          const data = await postWithCode(
            `/api/master/documents/${encodeURIComponent(button.dataset.id)}/retry-signing`, code);
          const outcome = data.item?.outcome === 'assinado_e_disponivel'
            ? 'Assinado e liberado para a empresa.'
            : `Continua pendente: ${data.item?.message || data.item?.outcome || ''}`;
          await refresh(root);
          message(outcome);
        } catch (error) { codeError(error); button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-safeid-authorize]').forEach(button => {
      button.onclick = async () => {
        const code = takeCode();
        if (!code) return;
        button.disabled = true;
        try {
          const data = await postWithCode('/api/master/safeid/authorization', code);
          window.location.assign(data.authorization_url);
        } catch (error) { codeError(error); button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-safeid-revoke]').forEach(button => {
      button.onclick = async () => {
        const code = takeCode();
        if (!code) return;
        button.disabled = true;
        try {
          await postWithCode('/api/master/safeid/revoke', code);
          await refresh(root);
          message('Sessão SafeID revogada. Para assinar de novo, autorize novamente.');
        } catch (error) { codeError(error); button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-doc-safeid]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        const code = takeCode();
        if (!code) return;
        button.disabled = true;
        try {
          const data = await postWithCode(
            `/api/master/documents/${encodeURIComponent(button.dataset.id)}/sign-safeid`, code);
          const outcome = data.item?.outcome === 'assinado_safeid_e_concluido'
            ? 'Contrato assinado com SafeID e concluído.'
            : `Continua pendente: ${data.item?.message || data.item?.outcome || ''}`;
          await refresh(root);
          message(outcome);
        } catch (error) { codeError(error); button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-doc-evidence]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        const box = root.querySelector(`[data-doc-evidence-box="${button.dataset.id}"]`);
        if (!box) return;
        box.querySelectorAll('img[data-evidence-blob]').forEach(img => URL.revokeObjectURL(img.src));
        button.disabled = true;
        try {
          const data = await api(evidencePath(button.dataset.id));
          box.innerHTML = renderEvidence(data, button.dataset.id);
          const { selfiePath } = normalizeEvidence(data, button.dataset.id);
          if (selfiePath) {
            const slot = box.querySelector('[data-doc-evidence-selfie]');
            try {
              const response = await fetch(`${apiBase}${selfiePath}`, {
                headers: { Authorization: `Bearer ${token()}`, Accept: 'image/*' }, cache: 'no-store',
              });
              const type = String(response.headers.get('content-type') || '');
              if (!response.ok || !/^image\/(jpeg|png|webp)/.test(type)) {
                throw new Error('Selfie indisponível.');
              }
              const url = URL.createObjectURL(await response.blob());
              if (slot) {
                slot.innerHTML = `<img alt="Selfie de quem aceitou" data-evidence-blob src="${esc(url)}" style="max-width:220px;border-radius:12px;display:block">`;
              } else URL.revokeObjectURL(url);
            } catch {
              // Falha só na foto não apaga o resto da trilha já exibida.
              if (slot) slot.textContent = 'Não foi possível carregar a selfie deste aceite.';
            }
          }
        } catch (error) {
          box.innerHTML = `<p>${esc(error.message)}</p>`;
        } finally { button.disabled = false; }
      };
    });
  }

  /* A seção mora no topo da tela Contratos e Testes do Master (o runtime
     cria #master-document-queue-root e chama mountInto ao abrir a tela).
     Nada é anexado ao fim da página: o Fábio tem que ver o botão sem caçar. */
  function mountInto(root) { if (root) refresh(root); }
  function mount() {
    const root = document.getElementById('master-document-queue-root');
    if (root && token() && !root.innerHTML) refresh(root);
    setInterval(() => {
      const el = document.getElementById('master-document-queue-root');
      if (el && token() && !el.innerHTML) refresh(el);
    }, 3000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  window.CertusMasterDocumentQueue = Object.freeze({ renderQueue, refresh, mountInto, token, normalizeEvidence,
    renderEvidence, evidencePath, evidenceSelfiePath });
})();

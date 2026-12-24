/* CERTUS Gestão — Documentos da empresa: contrato e Atestados REP-P/PTRP.
   A empresa é sempre a da sessão (o servidor ignora qualquer empresa vinda
   do cliente); aqui só exibimos status, download e histórico devolvidos
   pela API. Nenhum dado de empresa real vive neste arquivo público.

   Contrato (decisão do Fábio, 22/12/2026): o cliente assina/aceita DENTRO
   da plataforma, com selfie — igual ao parceiro. Não há mais envio de PDF
   assinado. A trilha de prova (quem, data/hora, texto+hash, IP, aparelho,
   navegador e selfie) fica guardada no servidor e só aparece no Master;
   nesta tela o cliente nunca vê a própria selfie depois do aceite.
   Documentos já assinados pelo fluxo antigo seguem no histórico/download. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const kinds = new Set(['atestado_rep_p', 'atestado_ptrp', 'contrato']);
  const roles = new Set(['company_admin', 'manager', 'hr']);
  const date = v => (v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
  const SELFIE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const SELFIE_MAX_BYTES = 2 * 1024 * 1024; // mesmo limite da API (413 acima disso)
  /* Correção 24/12/2026 (selfie no Android): a foto da câmera chega com
     3–12 MB e o código antigo REJEITAVA acima de 2 MB sem comprimir — e,
     quando passava, guardava o arquivo inteiro em base64 (+33%) junto da
     prévia do arquivo original, estourando a memória do aparelho
     ("insuficiência de memória"). Agora a foto é reduzida no cliente
     ANTES de qualquer base64: lado maior de no máximo 1024px, JPEG
     qualidade 0,8 (baixando se precisar), alvo abaixo de 500 KB. Só a
     versão reduzida vive na memória e vai para a API (limite de 2 MB
     continua valendo como teto final). */
  const SELFIE_MAX_DIMENSION = 1024;
  const SELFIE_TARGET_BYTES = 500 * 1024;
  const SELFIE_INPUT_MAX_BYTES = 25 * 1024 * 1024; // teto de entrada p/ não decodificar arquivo absurdo
  const SELFIE_HEIC_MIMES = new Set(['image/heic', 'image/heif',
    'image/heic-sequence', 'image/heif-sequence']);

  /* Chamada da API implementada:
     POST /api/company/documents/:id/contract-client-signature
     corpo: { accept:true, document_sha256, signer_name, selfie_base64,
              selfie_content_type, device_model }
     document_sha256 é o hash do documento exibido: o item da lista traz
     sha256 (publicDocumentView) — correção 24/12/2026: o portal só lia
     document_sha256/unsigned_sha256, o hash vinha vazio e o botão
     “Assinar e aceitar” nunca liberava. Agora sha256 é aceito como
     fallback; document_sha256/unsigned_sha256, se vierem, têm
     prioridade. Hash divergente = 409, sem selfie = 400 selfie_required,
     selfie > 2 MB = 413, tipo inválido = 415. A API registra quem aceitou
     (sessão), data/hora, IP e navegador a partir da requisição.
     Erro da API volta em { error } e é mostrado como está. */
  const contractAcceptPath = id =>
    `/api/company/documents/${encodeURIComponent(id)}/contract-client-signature`;

  function documentSha256(itemOrHash) {
    const raw = typeof itemOrHash === 'string' ? itemOrHash
      : (itemOrHash?.document_sha256 || itemOrHash?.unsigned_sha256
        || itemOrHash?.sha256 || '');
    const hash = String(raw || '').trim().toLowerCase();
    return /^[a-f0-9]{64}$/.test(hash) ? hash : '';
  }

  /* O que ainda falta para liberar o “Assinar e aceitar” (24/12/2026):
     botão travado tem que dizer o motivo na tela, nunca parecer
     clicável e não responder. A mesma lista alimenta a dica visível
     embaixo do botão e o estado disabled (sync em bindAccept). */
  function acceptMissing({ signerName = '', read = false, selfie = null,
    preparing = false, documentHash = '' } = {}) {
    const missing = [];
    if (String(signerName || '').trim().length < 3) {
      missing.push('informar o nome completo de quem assina');
    }
    if (!read) missing.push('confirmar a leitura do contrato');
    if (preparing) missing.push('aguardar a foto ficar pronta');
    else if (!selfie) missing.push('tirar ou enviar a selfie');
    if (!documentHash) {
      missing.push('confirmar a versão do contrato exibida (recarregue a tela)');
    }
    return missing;
  }

  function acceptHintText(missing) {
    return missing.length
      ? `Para liberar “Assinar e aceitar”, falta: ${missing.join('; ')}.`
      : 'Tudo pronto: toque em “Assinar e aceitar” para registrar a assinatura.';
  }

  /* Disabled visivelmente distinto do botão liberado (vinho .primary):
     fundo branco, texto/borda grafite tracejada, opacidade e cursor de
     proibido — nas seis cores do grupo, sem depender de CSS externo.
     Ao liberar, o estilo inline sai e o .primary volta a mandar. */
  const SUBMIT_DISABLED_STYLE = 'opacity:.6;cursor:not-allowed;'
    + 'background:#FFFFFF;color:#343137;border:1px dashed #343137;box-shadow:none';

  function selfieDecodedBytes(base64) {
    const clean = String(base64 || '').replace(/\s+/g, '');
    if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return Infinity;
    const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    return Math.floor(clean.length * 3 / 4) - padding;
  }

  function buildAcceptPayload(selfie, deviceModel, itemOrHash, signerName) {
    const mime = selfie?.mime || selfie?.content_type || selfie?.contentType || '';
    const hash = documentSha256(itemOrHash);
    const name = String(signerName || '').trim().slice(0, 200);
    if (!selfie || !SELFIE_MIMES.has(mime)
      || typeof selfie.base64 !== 'string' || !selfie.base64
      || selfieDecodedBytes(selfie.base64) > SELFIE_MAX_BYTES
      || !hash || name.length < 3) return null;
    return {
      accept: true,
      document_sha256: hash,
      signer_name: name,
      selfie_base64: selfie.base64,
      selfie_content_type: mime,
      device_model: String(deviceModel || '').slice(0, 120),
    };
  }

  async function deviceModel() {
    try {
      const data = await navigator.userAgentData?.getHighEntropyValues?.(['model', 'platform']);
      const model = [data?.platform, data?.model].filter(Boolean).join(' ').trim();
      if (model) return model.slice(0, 120);
    } catch { /* segue para o fallback */ }
    return String(navigator.platform || '').slice(0, 120);
  }

  function isHeicSelfie(file) {
    return SELFIE_HEIC_MIMES.has(String(file?.type || '').toLowerCase())
      || /\.(heic|heif)$/i.test(String(file?.name || ''));
  }

  function selfieTargetSize(width, height, maxDimension = SELFIE_MAX_DIMENSION) {
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    const scale = Math.min(1, maxDimension / Math.max(w, h));
    return { width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale)) };
  }

  function selfieError(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  /* Decodifica sem guardar base64: createImageBitmap (com orientação
     EXIF) e, se o navegador não tiver, <img> via object URL — sempre
     liberando bitmap/URL no cleanup. */
  async function decodeSelfie(file) {
    if (typeof createImageBitmap === 'function') {
      let bitmap = null;
      try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch { try { bitmap = await createImageBitmap(file); } catch { bitmap = null; } }
      if (bitmap) {
        return { source: bitmap, width: bitmap.width, height: bitmap.height,
          cleanup: () => { try { bitmap.close?.(); } catch { /* já liberado */ } } };
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('decode-timeout')), 15000);
        img.onload = () => { clearTimeout(timer); resolve(); };
        img.onerror = error => { clearTimeout(timer); reject(error); };
        img.src = url;
      });
      return { source: img, width: img.naturalWidth, height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url) };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function canvasToJpeg(canvas, quality) {
    return new Promise(resolve => {
      try { canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality); }
      catch { resolve(null); }
    });
  }

  /* Reduz a foto da câmera/galeria para JPEG leve. Devolve também o
     blob reduzido (para a prévia) — o arquivo original nunca vira
     base64 nem fica guardado. Erros vêm com .code para a tela explicar:
     'not-image' | 'input-too-large' | 'heic' | 'decode' | 'too-large'. */
  async function prepareSelfie(file) {
    if (!file) throw selfieError('decode');
    if (file.size > SELFIE_INPUT_MAX_BYTES) throw selfieError('input-too-large');
    const type = String(file.type || '').toLowerCase();
    if (type && !type.startsWith('image/')) throw selfieError('not-image');
    let decoded;
    try {
      decoded = await decodeSelfie(file);
    } catch {
      throw selfieError(isHeicSelfie(file) ? 'heic' : 'decode');
    }
    const canvas = document.createElement('canvas');
    try {
      if (!decoded.width || !decoded.height) {
        throw selfieError(isHeicSelfie(file) ? 'heic' : 'decode');
      }
      const steps = [[SELFIE_MAX_DIMENSION, 0.8], [SELFIE_MAX_DIMENSION, 0.65],
        [800, 0.6], [640, 0.55]];
      let blob = null;
      let size = selfieTargetSize(decoded.width, decoded.height);
      for (const [maxDimension, quality] of steps) {
        size = selfieTargetSize(decoded.width, decoded.height, maxDimension);
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext('2d');
        if (!context) throw selfieError('decode');
        context.fillStyle = '#FFFFFF'; // PNG transparente não vira fundo preto no JPEG
        context.fillRect(0, 0, size.width, size.height);
        context.drawImage(decoded.source, 0, 0, size.width, size.height);
        blob = await canvasToJpeg(canvas, quality);
        if (blob && blob.size <= SELFIE_TARGET_BYTES) break;
      }
      if (!blob || blob.size > SELFIE_MAX_BYTES) throw selfieError('too-large');
      const base64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
      return { base64, mime: 'image/jpeg', blob, bytes: blob.size,
        width: size.width, height: size.height };
    } finally {
      decoded.cleanup();
      canvas.width = 0; // libera o buffer do canvas na hora
      canvas.height = 0;
    }
  }

  function bytesToBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  async function fetchAvailable({ apiBase, token, role, fetchImpl = fetch }) {
    if (!roles.has(role) || !token) throw new Error('Área de documentos indisponível para este perfil.');
    const response = await fetchImpl(`${apiBase}/api/company/documents`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar os documentos da empresa.');
    if (!Array.isArray(data.items)) throw new Error('Resposta inválida.');
    return {
      items: data.items.filter(item => item && uuid.test(item.id) && kinds.has(item.kind)
        && typeof item.title === 'string' && typeof item.status_label === 'string'),
    };
  }

  function acceptBlock(item) {
    const id = esc(item.id);
    const hash = documentSha256(item);
    return `<div class="legal-document-accept" data-company-contract-accept-box="${id}" data-company-contract-sha256="${esc(hash)}">`
      + '<h4>Assinar o contrato aqui na plataforma</h4>'
      + '<p class="muted">1. Baixe e leia o contrato inteiro. '
      + '2. Confirme a leitura abaixo. 3. Tire uma selfie sua, de frente, '
      + 'com o rosto bem visível — a foto é reduzida automaticamente aqui '
      + 'no aparelho. 4. Toque em “Assinar e aceitar”.</p>'
      + '<p class="muted">Este aceite é uma assinatura eletrônica avançada '
      + '(Lei nº 14.063/2020): junto com a selfie, a Certus registra quem '
      + 'aceitou, data e hora, o texto aceito, o IP, o aparelho e o '
      + 'navegador, como trilha de prova do aceite.</p>'
      + (hash ? '' : '<p class="muted">Não foi possível confirmar a versão do contrato exibida. '
        + 'Recarregue a tela e tente de novo — sem essa confirmação não dá para assinar.</p>')
      + `<label class="legal-document-field">Nome completo de quem está assinando<input type="text" required maxlength="200" `
      + `autocomplete="name" data-company-contract-signer-name="${id}" `
      + 'placeholder="Nome de quem assina pela empresa"></label>'
      + `<label class="legal-document-check"><input type="checkbox" data-company-contract-read="${id}"> `
      + '<span>Li o contrato integralmente e concordo com todos os termos.</span></label>'
      + '<div class="legal-document-selfie-options">'
      + `<label class="secondary legal-document-selfie">Tirar selfie<input type="file" accept="image/*" capture="user" hidden data-company-contract-selfie="${id}"></label>`
      + `<label class="secondary legal-document-selfie">Enviar foto da galeria<input type="file" accept="image/*" hidden data-company-contract-selfie-gallery="${id}"></label>`
      + '</div>'
      + `<div class="legal-document-preview" data-company-contract-preview="${id}"></div>`
      + `<button class="primary legal-document-submit" type="button" disabled `
      + `style="${SUBMIT_DISABLED_STYLE}" aria-describedby="company-contract-hint-${id}" `
      + `data-company-contract-submit="${id}">Assinar e aceitar</button>`
      + `<p class="legal-document-message legal-document-hint" id="company-contract-hint-${id}" `
      + `data-company-contract-hint="${id}" role="status">`
      + `${esc(acceptHintText(acceptMissing({ documentHash: hash })))}</p>`
      + `<p class="legal-document-message" data-company-contract-message="${id}" role="status"></p></div>`;
  }

  /* Três documentos diferentes, cada um na sua seção (24/12/2026):
     o contrato é o acordo do serviço; os dois atestados são exigências
     distintas da Portaria 671 — REP-P trata do registro das marcações e
     PTRP do tratamento/apuração desses registros. Um não substitui o
     outro, por isso cada seção explica para que serve antes do download. */
  const SECTIONS = [
    ['contrato', 'Contrato',
      'É o acordo de prestação do serviço Certus entre a sua empresa e a Certus. '
      + 'Leia o PDF, assine aqui na plataforma quando ele estiver aguardando a sua '
      + 'assinatura e baixe a via final depois de concluído.'],
    ['atestado_rep_p', 'Atestado REP-P',
      'Atestado Técnico e Termo de Responsabilidade do REP-P (Registrador '
      + 'Eletrônico de Ponto via Programa): comprova que o sistema que registra '
      + 'as marcações de ponto atende aos requisitos exigidos. Guarde o PDF '
      + 'assinado para apresentar à Inspeção do Trabalho quando for pedido.'],
    ['atestado_ptrp', 'Atestado PTRP',
      'Atestado do PTRP (Programa de Tratamento de Registro de Ponto): comprova '
      + 'o programa que trata e apura os registros de ponto (jornada, horas e '
      + 'fechamento). É um documento diferente do REP-P — os dois são exigidos e '
      + 'um não substitui o outro. Guarde o PDF assinado junto com o do REP-P.'],
  ];

  function render({ items }) {
    const current = items.filter(item => item.status !== 'substituido');
    const history = items.filter(item => item.status === 'substituido');
    const downloadLabel = item => (item.kind === 'contrato'
      ? 'Baixar contrato (PDF)'
      : item.kind === 'atestado_rep_p'
        ? 'Baixar atestado REP-P (PDF)'
        : 'Baixar atestado PTRP (PDF)');
    const card = item => {
      const awaitingClient = item.kind === 'contrato'
        && item.status === 'aguardando_assinatura_cliente';
      const meta = [
        item.recipient_cnpj ? `CNPJ ${esc(item.recipient_cnpj)}` : '',
        item.plan?.name ? `Plano ${esc(item.plan.name)}` : '',
        item.generated_at ? `Gerado em ${esc(date(item.generated_at))}` : '',
        item.signed_at ? `Assinado em ${esc(date(item.signed_at))}` : '',
      ].filter(Boolean);
      return `<article class="card legal-document-card" data-document-kind="${esc(item.kind)}">`
        + '<div class="legal-document-main">'
        + `<h3>${esc(item.title)}</h3>`
        + `<p class="muted legal-document-status">Status: <strong>${esc(item.status_label)}</strong></p>`
        + (meta.length
          ? `<ul class="muted legal-document-meta">${meta.map(line => `<li>${line}</li>`).join('')}</ul>`
          : '')
        + '</div>'
        // Contrato aguardando o cliente já pode ser lido/baixado antes do
        // aceite (a API entrega o PDF gerado); atestado só após assinar.
        + '<div class="legal-document-actions">'
        + (item.downloadable || awaitingClient
          ? `<button class="secondary" type="button" data-company-document-download data-id="${esc(item.id)}" data-kind="${esc(item.kind)}">${awaitingClient ? 'Ver / baixar contrato (PDF)' : downloadLabel(item)}</button>`
          : '<span class="muted legal-document-download-note">Download liberado após a assinatura.</span>')
        + `<button class="secondary" type="button" data-company-document-history data-id="${esc(item.id)}">Histórico</button>`
        + '</div>'
        + (awaitingClient ? acceptBlock(item) : '')
        + (item.kind === 'contrato' && item.status === 'aguardando_assinatura_certus'
          ? '<p class="muted legal-document-note">Seu aceite foi registrado. Agora falta a assinatura da Certus para concluir o contrato.</p>'
          : '')
        + `<div class="legal-document-history" data-company-document-history-box="${esc(item.id)}"></div></article>`;
    };
    const section = ([kind, title, help]) => {
      const rows = current.filter(item => item.kind === kind);
      return `<section class="legal-document-section" data-document-section="${kind}">`
        + `<h3 class="legal-document-section-title">${title}</h3>`
        + `<p class="muted legal-document-section-help">${help}</p>`
        + (rows.length
          ? `<div class="legal-documents-list">${rows.map(card).join('')}</div>`
          : '<p class="muted legal-document-empty">Nenhum documento deste tipo gerado ainda. '
            + 'Ele é criado automaticamente no cadastro da empresa.</p>')
        + '</section>';
    };
    const historyRows = SECTIONS.flatMap(([kind]) => history.filter(item => item.kind === kind));
    return '<section class="legal-documents-page company-documents-page">'
      + '<h2>Documentos da empresa</h2>'
      + '<p class="muted">São três documentos diferentes: o contrato do serviço e os dois '
      + 'atestados exigidos (REP-P e PTRP). Eles são da sua empresa matriz e valem para as '
      + 'filiais. Guarde os atestados assinados para apresentação à Inspeção do Trabalho.</p>'
      + SECTIONS.map(section).join('')
      + (historyRows.length
        ? '<section class="legal-document-section" data-document-section="historico">'
          + '<h3 class="legal-document-section-title">Histórico</h3>'
          + '<p class="muted legal-document-section-help">Versões substituídas, guardadas só para consulta.</p>'
          + `<div class="legal-documents-list">${historyRows.map(card).join('')}</div></section>`
        : '')
      + '</section>';
  }

  async function download({ apiBase, token, id, kind, fetchImpl = fetch }) {
    const response = await fetchImpl(`${apiBase}/api/company/documents/${encodeURIComponent(id)}/pdf`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' }, cache: 'no-store',
    });
    if (!response.ok || !String(response.headers.get('content-type')).includes('application/pdf')) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'PDF indisponível.');
    }
    const blob = await response.blob();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
      .map(x => x.toString(16).padStart(2, '0')).join('');
    if (hash !== response.headers.get('X-Document-SHA256')) throw new Error('Não foi possível confirmar a integridade do PDF.');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certus-${kind}.pdf`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function bindAccept(root, { apiBase, token, onReload, fetchImpl }) {
    root.querySelectorAll('[data-company-contract-accept-box]').forEach(box => {
      const id = box.dataset.companyContractAcceptBox;
      if (!uuid.test(id)) return;
      const readBox = box.querySelector(`[data-company-contract-read="${id}"]`);
      const signerInput = box.querySelector(`[data-company-contract-signer-name="${id}"]`);
      const documentHash = documentSha256(box.dataset.companyContractSha256 || '');
      const selfieInput = box.querySelector(`[data-company-contract-selfie="${id}"]`);
      const galleryInput = box.querySelector(`[data-company-contract-selfie-gallery="${id}"]`);
      const preview = box.querySelector(`[data-company-contract-preview="${id}"]`);
      const submit = box.querySelector(`[data-company-contract-submit="${id}"]`);
      const hint = box.querySelector(`[data-company-contract-hint="${id}"]`);
      const message = box.querySelector(`[data-company-contract-message="${id}"]`);
      if (!readBox || !signerInput || !selfieInput || !preview || !submit || !message) return;
      // A selfie vive só nesta memória até o envio: nunca vai para
      // localStorage/sessionStorage nem fica na tela depois do aceite.
      let selfie = null; // só a versão reduzida { base64, mime }
      let previewUrl = '';
      let preparing = false;
      let submitting = false; // envio em andamento: sync não religa o botão
      let accepted = false; // aceite registrado: dica some, botão segue travado
      let selfieToken = 0; // descarta resultado de foto trocada no meio
      const say = text => { message.textContent = text; };
      const sync = () => {
        const missing = acceptMissing({ signerName: signerInput.value,
          read: readBox.checked, selfie, preparing, documentHash });
        submit.disabled = submitting || accepted || missing.length > 0;
        if (submit.disabled) submit.setAttribute('style', SUBMIT_DISABLED_STYLE);
        else submit.removeAttribute('style');
        if (hint) {
          hint.textContent = accepted ? ''
            : submitting ? 'Registrando assinatura…'
              : acceptHintText(missing);
        }
      };
      const clearSelfie = () => {
        selfieToken += 1;
        selfie = null;
        selfieInput.value = '';
        if (galleryInput) galleryInput.value = '';
        preview.innerHTML = '';
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = '';
        sync();
      };
      const selfieErrorText = error => {
        switch (error?.code) {
          case 'heic':
            return 'Este aparelho não conseguiu abrir esta foto (formato HEIC/HEIF). '
              + 'Tire a selfie pela câmera aqui na tela ou envie da galeria uma foto JPG ou PNG.';
          case 'not-image':
            return 'O arquivo escolhido não é uma foto. Tire a selfie pela câmera '
              + 'ou envie uma foto da galeria.';
          case 'input-too-large':
            return 'Esta foto é grande demais para preparar neste aparelho. '
              + 'Tire a selfie pela câmera aqui na tela e tente de novo.';
          case 'too-large':
            return 'Não foi possível reduzir a foto o suficiente neste aparelho. '
              + 'Tire a selfie de novo, de frente e sem zoom, e tente outra vez.';
          default:
            return 'Não foi possível ler a foto neste aparelho. Tire a selfie de novo '
              + 'ou envie uma foto da galeria.';
        }
      };
      const handleSelfieFile = async (input) => {
        const file = input.files?.[0];
        if (!file) return; // cancelou a câmera/galeria: mantém a foto anterior
        const token = ++selfieToken;
        preparing = true;
        say('Preparando a foto…');
        sync();
        try {
          const prepared = await prepareSelfie(file);
          if (token !== selfieToken) return; // trocou de foto enquanto preparava
          selfie = { base64: prepared.base64, mime: prepared.mime };
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          previewUrl = URL.createObjectURL(prepared.blob); // prévia da versão leve
          preview.innerHTML = `<img alt="Prévia da sua selfie" src="${esc(previewUrl)}">`
            + '<span class="muted">Confira se é você, de frente e com o rosto visível. '
            + 'Se não estiver boa, tire ou envie outra foto.</span>';
          say('');
        } catch (error) {
          if (token !== selfieToken) return;
          clearSelfie();
          say(selfieErrorText(error));
        } finally {
          input.value = ''; // solta o arquivo original; escolher o mesmo de novo funciona
          if (token === selfieToken) preparing = false;
          sync();
        }
      };
      readBox.onchange = sync;
      signerInput.oninput = sync;
      selfieInput.onchange = () => handleSelfieFile(selfieInput);
      if (galleryInput) galleryInput.onchange = () => handleSelfieFile(galleryInput);
      sync(); // estado inicial: botão travado distinto + motivo visível
      submit.onclick = async () => {
        const payload = buildAcceptPayload(selfie, await deviceModel(),
          documentHash, signerInput.value);
        if (!readBox.checked || !payload) {
          say(!documentHash
            ? 'Não foi possível confirmar a versão do contrato exibida. Recarregue a tela, leia o contrato atual e aceite novamente.'
            : signerInput.value.trim().length < 3
              ? 'Informe o nome completo de quem está assinando o contrato.'
              : 'Confirme a leitura do contrato e tire a selfie para assinar.');
          sync();
          return;
        }
        submitting = true;
        sync();
        submit.textContent = 'Registrando assinatura…';
        try {
          const response = await fetchImpl(`${apiBase}${contractAcceptPath(id)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload),
            cache: 'no-store',
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(data.error
              || 'Não foi possível registrar sua assinatura agora. Confira a conexão e tente de novo — nada foi assinado ainda.');
          }
          submitting = false;
          accepted = true;
          clearSelfie();
          signerInput.value = '';
          readBox.checked = false;
          sync();
          submit.textContent = 'Assinar e aceitar';
          say('Contrato assinado e aceito com sucesso. Obrigado! '
            + 'A Certus conclui a assinatura dela e o contrato final fica disponível para download nesta tela.');
          setTimeout(() => onReload(), 1500);
        } catch (error) {
          // Mantém leitura e selfie para tentar de novo sem refazer tudo.
          submitting = false;
          say(error.message);
          submit.textContent = 'Assinar e aceitar';
          sync();
        }
      };
    });
  }

  function bind({ root, apiBase, token, onError = () => {}, onReload = () => {}, fetchImpl = fetch }) {
    if (!root) return;
    root.querySelectorAll('[data-company-document-download]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try { await download({ apiBase, token, id: button.dataset.id, kind: button.dataset.kind, fetchImpl }); }
        catch (error) { onError(error.message); } finally { button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-company-document-history]').forEach(button => {
      button.onclick = async () => {
        const box = root.querySelector(`[data-company-document-history-box="${button.dataset.id}"]`);
        if (!box || !uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          const response = await fetchImpl(`${apiBase}/api/company/documents/${encodeURIComponent(button.dataset.id)}/history`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store',
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !Array.isArray(data.items)) throw new Error(data.error || 'Histórico indisponível.');
          box.innerHTML = '<ul class="muted">' + data.items.map(event =>
            `<li>${esc(date(event.created_at))} — ${esc(event.action)}</li>`).join('') + '</ul>';
        } catch (error) { onError(error.message); } finally { button.disabled = false; }
      };
    });
    bindAccept(root, { apiBase, token, onReload, fetchImpl });
  }

  window.CertusCompanyDocuments = Object.freeze({ fetchAvailable, render, bind, buildAcceptPayload,
    documentSha256, acceptMissing, acceptHintText,
    prepareSelfie, selfieTargetSize, isHeicSelfie,
    SELFIE_MAX_BYTES, SELFIE_MAX_DIMENSION, SELFIE_TARGET_BYTES });
})();

/* CERTUS Gestão — Documentos da empresa: contrato e Atestados REP-P/PTRP.
   A empresa é sempre a da sessão (o servidor ignora qualquer empresa vinda
   do cliente); aqui só exibimos status, download e histórico devolvidos
   pela API. Nenhum dado de empresa real vive neste arquivo público.

   Contrato (decisão do Fábio, 22/12/2026): o cliente assina/aceita DENTRO
   da plataforma, com selfie — igual ao parceiro. Não há mais envio de PDF
   assinado. A trilha de prova (quem, data/hora, texto+hash, IP, aparelho,
   navegador e selfie) fica guardada no servidor e só aparece no Master;
   nesta tela o cliente nunca vê a própria selfie depois do aceite.
   Documentos já assinados pelo fluxo antigo seguem no histórico/download.
   Fluxo (Fábio, 24/12/2026): antes do aceite só existe "Visualizar
   minuta" em modal (sem download); o download é do contrato ASSINADO,
   liberado depois do aceite com selfie e da assinatura da Certus. */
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
     corpo: { accept:true, document_sha256, signer_name, password,
              selfie_base64, selfie_content_type, device_model }
     password é a senha atual de quem assina, reconfirmada na tela
     (24/12/2026, achado 2): sessão aberta sozinha não assina. A sessão
     de suporte continua podendo assinar (decisão expressa do Fábio),
     também reconfirmando a senha. Senha incorreta volta como erro na
     própria tela, sem fechar nada e sem perder selfie/leitura.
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
    preparing = false, documentHash = '', password = '' } = {}) {
    const missing = [];
    if (String(signerName || '').trim().length < 3) {
      missing.push('informar o nome completo de quem assina');
    }
    if (!String(password || '')) {
      missing.push('informar sua senha atual para confirmar a assinatura');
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

  /* Câmera (Fábio, 24/12/2026): no Android dele o input com
     capture="user" não abria nada (a galeria, sem capture, abria) —
     o intent de câmera do capture falha em silêncio em parte dos
     aparelhos/navegadores/PWA. "Tirar selfie" agora abre a câmera
     DENTRO da plataforma (getUserMedia, mesmo caminho do
     reconhecimento facial do portal), com captura no modal; se a
     permissão for negada ou não houver câmera, a tela explica e
     oferece o seletor do aparelho (sem capture, o que já funciona). */
  function cameraErrorText(error) {
    switch (error?.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'A câmera foi bloqueada para este site neste aparelho. '
          + 'Libere a câmera nas permissões do navegador ou use '
          + '“Abrir câmera ou galeria do aparelho” abaixo.';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'Nenhuma câmera foi encontrada neste aparelho. '
          + 'Use “Abrir câmera ou galeria do aparelho” abaixo.';
      case 'NotReadableError':
      case 'AbortError':
        return 'A câmera está ocupada por outro aplicativo. Feche o outro '
          + 'aplicativo e tente de novo, ou use o seletor do aparelho abaixo.';
      default:
        return 'Não foi possível abrir a câmera aqui na plataforma. '
          + 'Use “Abrir câmera ou galeria do aparelho” abaixo.';
    }
  }

  /* Erro do aceite nunca genérico (24/12/2026): cada status vira uma
     explicação do que fazer, com o código para o suporte identificar.
     A mensagem específica da API, quando existe, é mantida. */
  function acceptErrorText(status, data) {
    const server = String(data?.error || '').trim();
    const code = String(data?.code || '').trim();
    const suffix = status ? ` (código ${status}${code ? `/${code}` : ''})` : '';
    /* Senha de confirmação errada NÃO é sessão expirada nem falta de
       permissão: a pessoa corrige a senha na mesma tela, com a selfie
       e a leitura mantidas. */
    if (/password|senha/i.test(code)
      || /senha (incorreta|inválida|invalida|não confere|nao confere)|password.*(incorrect|invalid|mismatch)/i.test(server)) {
      return 'Senha incorreta. Confira sua senha atual e tente de novo — '
        + 'nada foi assinado ainda e sua selfie e a confirmação de leitura continuam aqui.' + suffix;
    }
    if (status === 401) {
      return 'Sua sessão expirou. Entre novamente e assine o contrato — nada foi assinado ainda.' + suffix;
    }
    if (status === 402) {
      return (server || 'A assinatura da empresa precisa ser regularizada para continuar.') + suffix;
    }
    if (status === 403) {
      return (server || 'Só o administrador titular da empresa pode assinar o contrato. '
        + 'Entre com o acesso do administrador titular e tente de novo — nada foi assinado ainda.') + suffix;
    }
    if (status === 409) {
      return (server || 'O contrato foi atualizado. Recarregue a tela, leia a minuta atual e aceite novamente.') + suffix;
    }
    if (status === 413 || status === 415 || status === 400) {
      return (server || 'Confira o nome, a leitura e a selfie e tente de novo.') + suffix;
    }
    if (status >= 500) {
      return 'Erro interno ao registrar a assinatura — nada foi assinado ainda. '
        + 'Tente de novo; se repetir, informe este código ao suporte Certus.' + suffix;
    }
    return (server || 'Não foi possível registrar sua assinatura agora. '
      + 'Confira a conexão e tente de novo — nada foi assinado ainda.') + suffix;
  }

  /* Ação do contrato por etapa (minuta x assinado): antes do aceite
     só visualizar a minuta; download só do PDF assinado. */
  function contractAction(item) {
    if (item?.kind !== 'contrato') return 'download';
    if (item.signed || item.status === 'concluido') return 'download-signed';
    if (item.status === 'aguardando_assinatura_certus') return 'awaiting-certus';
    return 'view-minuta';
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

  function buildAcceptPayload(selfie, deviceModel, itemOrHash, signerName, password) {
    const mime = selfie?.mime || selfie?.content_type || selfie?.contentType || '';
    const hash = documentSha256(itemOrHash);
    const name = String(signerName || '').trim().slice(0, 200);
    /* Senha atual obrigatória: sem ela não há payload nem envio. A senha
       vive só neste objeto até a requisição — nunca em storage. */
    if (!selfie || !SELFIE_MIMES.has(mime)
      || typeof selfie.base64 !== 'string' || !selfie.base64
      || selfieDecodedBytes(selfie.base64) > SELFIE_MAX_BYTES
      || !hash || name.length < 3 || !String(password || '')) return null;
    return {
      accept: true,
      document_sha256: hash,
      signer_name: name,
      password: String(password),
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
      role,
      items: data.items.filter(item => item && uuid.test(item.id) && kinds.has(item.kind)
        && typeof item.title === 'string' && typeof item.status_label === 'string'),
    };
  }

  function acceptBlock(item) {
    const id = esc(item.id);
    const hash = documentSha256(item);
    return `<div class="legal-document-accept" data-company-contract-accept-box="${id}" data-company-contract-sha256="${esc(hash)}">`
      + '<h4>Assinar o contrato aqui na plataforma</h4>'
      + '<p class="muted">1. Toque em “Visualizar minuta” e leia o contrato inteiro. '
      + '2. Informe seu nome e sua senha atual. 3. Confirme a leitura abaixo. '
      + '4. Tire uma selfie sua, de frente, com o rosto bem visível — a foto '
      + 'é reduzida automaticamente aqui no aparelho. 5. Toque em “Assinar e aceitar”.</p>'
      + '<p class="muted">Este aceite é uma assinatura eletrônica avançada '
      + '(Lei nº 14.063/2020): junto com a selfie, a Certus registra quem '
      + 'aceitou, data e hora, o texto aceito, o IP, o aparelho e o '
      + 'navegador, como trilha de prova do aceite.</p>'
      + (hash ? '' : '<p class="muted">Não foi possível confirmar a versão do contrato exibida. '
        + 'Recarregue a tela e tente de novo — sem essa confirmação não dá para assinar.</p>')
      + `<label class="legal-document-field">Nome completo de quem está assinando<input type="text" required maxlength="200" `
      + `autocomplete="name" data-company-contract-signer-name="${id}" `
      + 'placeholder="Nome de quem assina pela empresa"></label>'
      + `<label class="legal-document-field">Sua senha atual<input type="password" required `
      + `autocomplete="current-password" data-company-contract-password="${id}" `
      + 'placeholder="Digite sua senha para confirmar a assinatura"></label>'
      + '<p class="muted legal-document-password-note">A senha confirma que é você quem está assinando, '
      + 'mesmo com a sessão já aberta. '
      + `<button class="secondary legal-document-password-toggle" type="button" `
      + `data-company-contract-password-toggle="${id}" aria-pressed="false">Mostrar senha</button></p>`
      + `<label class="legal-document-check"><input type="checkbox" data-company-contract-read="${id}"> `
      + '<span>Li o contrato integralmente e concordo com todos os termos.</span></label>'
      + '<div class="legal-document-selfie-options">'
      + `<button class="secondary legal-document-selfie" type="button" data-company-contract-camera="${id}">Tirar selfie</button>`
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

  function render({ items, role }) {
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
        // Contrato: antes do aceite só "Visualizar minuta" (modal, sem
        // download); download só do contrato assinado, depois do aceite
        // com selfie + assinatura da Certus. Atestado só após assinar.
        + '<div class="legal-document-actions">'
        + (item.kind === 'contrato' && contractAction(item) === 'view-minuta'
          ? `<button class="secondary" type="button" data-company-document-minuta data-id="${esc(item.id)}">Visualizar minuta</button>`
            + '<span class="muted legal-document-download-note">Minuta para leitura. '
            + 'O download do contrato assinado libera depois do aceite com selfie.</span>'
          : item.kind === 'contrato' && contractAction(item) === 'awaiting-certus'
            ? `<button class="secondary" type="button" disabled style="${SUBMIT_DISABLED_STYLE}">Baixar contrato assinado (PDF)</button>`
              + '<span class="muted legal-document-download-note">Aceite registrado. '
              + 'A Certus está concluindo a assinatura dela; o download libera aqui assim que ficar pronto.</span>'
            : item.kind === 'contrato'
              ? `<button class="secondary" type="button" data-company-document-download data-id="${esc(item.id)}" data-kind="${esc(item.kind)}">Baixar contrato assinado (PDF)</button>`
              : item.downloadable
                ? `<button class="secondary" type="button" data-company-document-download data-id="${esc(item.id)}" data-kind="${esc(item.kind)}">${downloadLabel(item)}</button>`
                : '<span class="muted legal-document-download-note">Download liberado após a assinatura.</span>')
        + `<button class="secondary" type="button" data-company-document-history data-id="${esc(item.id)}">Histórico</button>`
        + '</div>'
        + (awaitingClient && (!role || role === 'company_admin') ? acceptBlock(item)
          : awaitingClient
            ? '<p class="muted legal-document-note">O contrato está aguardando assinatura. '
              + 'Só o administrador titular da empresa assina aqui na plataforma, com selfie; '
              + 'você pode visualizar a minuta acima.</p>'
            : '')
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

  async function fetchPdf({ apiBase, token, id, view = '', fetchImpl = fetch }) {
    const query = view ? `?view=${encodeURIComponent(view)}` : '';
    const response = await fetchImpl(
      `${apiBase}/api/company/documents/${encodeURIComponent(id)}/pdf${query}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' },
        cache: 'no-store',
      });
    if (!response.ok
      || !String(response.headers.get('content-type')).includes('application/pdf')) {
      const data = await response.json().catch(() => ({}));
      throw new Error(acceptErrorText(response.status, data));
    }
    const blob = await response.blob();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
      .map(x => x.toString(16).padStart(2, '0')).join('');
    if (hash !== response.headers.get('X-Document-SHA256')) {
      throw new Error('Não foi possível confirmar a integridade do PDF.');
    }
    return blob;
  }

  async function download({ apiBase, token, id, kind, fetchImpl = fetch }) {
    const blob = await fetchPdf({ apiBase, token, id, fetchImpl });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = kind === 'contrato' ? 'certus-contrato-assinado.pdf' : `certus-${kind}.pdf`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /* Modal próprio Certus (sem modal nativo do navegador): fundo
     grafite translúcido, cartão branco arredondado, título vinho.
     Só as seis cores do grupo, em estilo inline para não depender de
     CSS externo nem de outra folha. */
  function openModal({ title, bodyHtml }) {
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;'
      + 'align-items:center;justify-content:center;padding:16px;box-sizing:border-box;'
      + 'background:rgba(25,19,22,.72)';
    overlay.innerHTML = '<div style="background:#FFFFFF;color:#191316;border-radius:18px;'
      + 'width:min(920px,100%);max-height:calc(100dvh - 32px);display:flex;'
      + 'flex-direction:column;gap:12px;padding:18px;box-sizing:border-box;'
      + 'box-shadow:0 18px 50px rgba(25,19,22,.35)">'
      + `<h3 style="margin:0;color:#7B0636;font-size:1.15rem;line-height:1.3">${esc(title)}</h3>`
      + bodyHtml
      + '</div>';
    document.body.append(overlay);
    return overlay;
  }

  const MODAL_PRIMARY = 'min-height:48px;padding:12px 18px;border:0;border-radius:12px;'
    + 'background:#7B0636;color:#FFFFFF;font-weight:700;cursor:pointer';
  const MODAL_SECONDARY = 'min-height:48px;padding:12px 18px;border-radius:12px;'
    + 'background:#F6F5F6;color:#343137;border:1px solid #343137;font-weight:600;cursor:pointer';

  /* Minuta só para leitura, em modal: sem botão de download. O PDF
     vem da rota ?view=minuta (inline) e a integridade é conferida
     pelo hash, igual ao download. */
  async function viewMinuta({ apiBase, token, id, fetchImpl = fetch }) {
    const blob = await fetchPdf({ apiBase, token, id, view: 'minuta', fetchImpl });
    const url = URL.createObjectURL(blob);
    const overlay = openModal({
      title: 'Minuta do contrato — para leitura',
      bodyHtml: '<p style="margin:0;color:#343137;line-height:1.5">Esta é a minuta '
        + 'que será aceita com a sua selfie. O download do contrato assinado '
        + 'libera nesta tela depois do aceite.</p>'
        + `<iframe title="Minuta do contrato" src="${esc(url)}#toolbar=0&navpanes=0" `
        + 'style="width:100%;height:min(68dvh,720px);border:1px solid #343137;'
        + 'border-radius:12px;background:#F6F5F6"></iframe>'
        + '<p style="margin:0;color:#343137;line-height:1.5" data-minuta-fallback>'
        + 'Se a minuta não aparecer neste aparelho, feche e toque em '
        + '“Visualizar minuta” de novo.</p>'
        + '<div style="display:flex;gap:10px;flex-wrap:wrap">'
        + `<button type="button" data-minuta-close style="${MODAL_PRIMARY}">Fechar</button>`
        + '</div>',
    });
    const close = () => { overlay.remove(); URL.revokeObjectURL(url); };
    overlay.querySelector('[data-minuta-close]').onclick = close;
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    overlay.querySelector('[data-minuta-close]').focus();
    return overlay;
  }

  /* Câmera dentro da plataforma: vídeo ao vivo + capturar. Devolve o
     blob JPEG capturado, ou null se a pessoa cancelar. Falha de
     permissão/câmera mostra o motivo e o botão do seletor do
     aparelho (onFallback), que é o caminho que já funciona. */
  async function captureSelfieWithCamera({ onFallback = () => {} } = {}) {
    const overlay = openModal({
      title: 'Tirar selfie',
      bodyHtml: '<p style="margin:0;color:#343137;line-height:1.5">De frente, '
        + 'com o rosto bem visível. A foto é reduzida automaticamente aqui '
        + 'no aparelho e só é enviada quando você tocar em “Assinar e aceitar”.</p>'
        + '<video playsinline muted autoplay '
        + 'style="width:100%;max-height:min(58dvh,560px);border-radius:12px;'
        + 'background:#191316;object-fit:cover"></video>'
        + '<p style="margin:0;color:#343137;line-height:1.5" role="status" '
        + 'data-camera-status>Abrindo a câmera…</p>'
        + '<div style="display:flex;gap:10px;flex-wrap:wrap">'
        + `<button type="button" data-camera-capture disabled style="${MODAL_PRIMARY}">Capturar foto</button>`
        + `<button type="button" data-camera-fallback hidden style="${MODAL_SECONDARY}">Abrir câmera ou galeria do aparelho</button>`
        + `<button type="button" data-camera-cancel style="${MODAL_SECONDARY}">Cancelar</button>`
        + '</div>',
    });
    const video = overlay.querySelector('video');
    const status = overlay.querySelector('[data-camera-status]');
    const captureButton = overlay.querySelector('[data-camera-capture]');
    const fallbackButton = overlay.querySelector('[data-camera-fallback]');
    const cancelButton = overlay.querySelector('[data-camera-cancel]');
    let stream = null;
    const stop = () => {
      stream?.getTracks?.().forEach(track => { try { track.stop(); } catch { /* já parada */ } });
      stream = null;
      overlay.remove();
    };
    return new Promise(resolve => {
      let settled = false;
      const finish = value => { if (!settled) { settled = true; stop(); resolve(value); } };
      cancelButton.onclick = () => finish(null);
      fallbackButton.onclick = () => { finish(null); onFallback(); };
      captureButton.onclick = async () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 720;
          canvas.height = video.videoHeight || 720;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('canvas');
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const blob = await canvasToJpeg(canvas, 0.92);
          canvas.width = 0; canvas.height = 0;
          if (!blob) throw new Error('capture');
          finish(blob);
        } catch {
          status.textContent = 'Não foi possível capturar a foto. Tente de novo '
            + 'ou use “Abrir câmera ou galeria do aparelho”.';
          fallbackButton.hidden = false;
        }
      };
      (async () => {
        try {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw Object.assign(new Error('unsupported'), { name: 'NotFoundError' });
          }
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'user' },
                width: { ideal: 1280 }, height: { ideal: 1280 } },
              audio: false,
            });
          } catch (error) {
            if (error?.name !== 'OverconstrainedError') throw error;
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          }
          if (settled) { stop(); return; }
          video.srcObject = stream;
          await video.play().catch(() => {});
          status.textContent = 'Câmera aberta. Posicione o rosto e toque em “Capturar foto”.';
          captureButton.disabled = false;
          captureButton.focus();
        } catch (error) {
          if (settled) return;
          status.textContent = cameraErrorText(error);
          fallbackButton.hidden = false;
          fallbackButton.focus();
        }
      })();
    });
  }

  function bindAccept(root, { apiBase, token, onReload, fetchImpl }) {
    root.querySelectorAll('[data-company-contract-accept-box]').forEach(box => {
      const id = box.dataset.companyContractAcceptBox;
      if (!uuid.test(id)) return;
      const readBox = box.querySelector(`[data-company-contract-read="${id}"]`);
      const signerInput = box.querySelector(`[data-company-contract-signer-name="${id}"]`);
      const passwordInput = box.querySelector(`[data-company-contract-password="${id}"]`);
      const passwordToggle = box.querySelector(`[data-company-contract-password-toggle="${id}"]`);
      const documentHash = documentSha256(box.dataset.companyContractSha256 || '');
      const cameraButton = box.querySelector(`[data-company-contract-camera="${id}"]`);
      const galleryInput = box.querySelector(`[data-company-contract-selfie-gallery="${id}"]`);
      const preview = box.querySelector(`[data-company-contract-preview="${id}"]`);
      const submit = box.querySelector(`[data-company-contract-submit="${id}"]`);
      const hint = box.querySelector(`[data-company-contract-hint="${id}"]`);
      const message = box.querySelector(`[data-company-contract-message="${id}"]`);
      if (!readBox || !signerInput || !passwordInput || !cameraButton || !galleryInput || !preview || !submit || !message) return;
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
          read: readBox.checked, selfie, preparing, documentHash,
          password: passwordInput.value });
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
        const file = input?.files ? input.files[0] : input;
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
          if (input?.files) input.value = ''; // solta o arquivo original; escolher o mesmo de novo funciona
          if (token === selfieToken) preparing = false;
          sync();
        }
      };
      readBox.onchange = sync;
      signerInput.oninput = sync;
      passwordInput.oninput = sync;
      if (passwordToggle) passwordToggle.onclick = () => {
        const reveal = passwordInput.type === 'password';
        passwordInput.type = reveal ? 'text' : 'password';
        passwordToggle.textContent = reveal ? 'Ocultar senha' : 'Mostrar senha';
        passwordToggle.setAttribute('aria-pressed', String(reveal));
        passwordInput.focus();
      };
      cameraButton.onclick = async () => {
        const blob = await captureSelfieWithCamera({
          onFallback: () => galleryInput.click(),
        });
        if (blob) await handleSelfieFile(blob);
      };
      if (galleryInput) galleryInput.onchange = () => handleSelfieFile(galleryInput);
      sync(); // estado inicial: botão travado distinto + motivo visível
      submit.onclick = async () => {
        const payload = buildAcceptPayload(selfie, await deviceModel(),
          documentHash, signerInput.value, passwordInput.value);
        if (!readBox.checked || !payload) {
          say(!documentHash
            ? 'Não foi possível confirmar a versão do contrato exibida. Recarregue a tela, leia o contrato atual e aceite novamente.'
            : signerInput.value.trim().length < 3
              ? 'Informe o nome completo de quem está assinando o contrato.'
              : !passwordInput.value
                ? 'Informe sua senha atual para confirmar a assinatura.'
                : 'Confirme a leitura do contrato e tire a selfie para assinar.');
          sync();
          return;
        }
        submitting = true;
        sync();
        submit.textContent = 'Registrando assinatura…';
        try {
          // Confere a versão vigente antes de assinar: se a minuta foi
          // regenerada desde que a tela abriu, avisa em vez de enviar
          // um hash velho e receber erro.
          const current = await fetchAvailable({
            apiBase, token, role: 'company_admin', fetchImpl,
          }).catch(() => null);
          const currentItem = current?.items.find(item => item.id === id);
          if (current && (!currentItem
            || currentItem.status !== 'aguardando_assinatura_cliente'
            || documentSha256(currentItem) !== documentHash)) {
            throw Object.assign(new Error(
              'O contrato foi atualizado desde que esta tela abriu. '
              + 'Recarregue a tela, leia a minuta atual e aceite novamente — nada foi assinado ainda.'),
            { reload: true });
          }
          const response = await fetchImpl(`${apiBase}${contractAcceptPath(id)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload),
            cache: 'no-store',
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw Object.assign(new Error(acceptErrorText(response.status, data)),
              { status: response.status });
          }
          submitting = false;
          accepted = true;
          clearSelfie();
          signerInput.value = '';
          passwordInput.value = '';
          readBox.checked = false;
          sync();
          submit.textContent = 'Assinar e aceitar';
          say(data.item?.status === 'concluido'
            || data.safeid_signing === 'assinado_safeid_e_concluido'
            ? 'Contrato assinado e aceito com sucesso. Obrigado! '
              + 'O contrato assinado já está disponível para download nesta tela.'
            : 'Aceite registrado com sucesso. Obrigado! '
              + 'A Certus está concluindo a assinatura dela; o download do contrato '
              + 'assinado libera nesta tela assim que ficar pronto.');
          setTimeout(() => onReload(), 1500);
        } catch (error) {
          // Mantém leitura, nome e selfie para tentar de novo sem refazer
          // tudo; a senha é limpa e a pessoa digita de novo na mesma tela.
          submitting = false;
          passwordInput.value = '';
          passwordInput.type = 'password';
          if (passwordToggle) {
            passwordToggle.textContent = 'Mostrar senha';
            passwordToggle.setAttribute('aria-pressed', 'false');
          }
          say(error?.reload || error?.status ? error.message
            : 'Sem conexão com o servidor ao registrar a assinatura — nada foi '
              + 'assinado ainda. Confira a internet do aparelho e toque de novo; '
              + 'sua selfie e a confirmação de leitura continuam aqui.');
          submit.textContent = 'Assinar e aceitar';
          sync();
          if (/^Senha incorreta/.test(String(error?.message || ''))) passwordInput.focus();
          if (error?.reload) setTimeout(() => onReload(), 2500);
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
    root.querySelectorAll('[data-company-document-minuta]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          await viewMinuta({ apiBase, token, id: button.dataset.id, fetchImpl });
        } catch (error) { onError(error.message); } finally { button.disabled = false; }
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
    documentSha256, acceptMissing, acceptHintText, cameraErrorText, acceptErrorText,
    contractAction, viewMinuta, captureSelfieWithCamera,
    prepareSelfie, selfieTargetSize, isHeicSelfie,
    SELFIE_MAX_BYTES, SELFIE_MAX_DIMENSION, SELFIE_TARGET_BYTES });
})();

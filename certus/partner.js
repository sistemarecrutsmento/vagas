/* Portal do Parceiro Certus — shell separado, login próprio do parceiro.
   Contrato de API: login -> {token, password_change_required, partner};
   valores em CENTAVOS (amount_cents, *_cents); comissão
   predicted|released|held|paid; contrato generated|accepted|signed|superseded
   com certus_signature_status not_requested|pending_manual|sealed|failed|null e aceite em
   POST /api/partner/contract/accept {accept:true, sha256, current_password,
   selfie_base64, selfie_content_type, device_model} (reauth: senha atual
   obrigatória no aceite, Fábio 22/12, e selfie obrigatória — a foto da
   câmera/galeria é reduzida no aparelho para JPEG leve antes do envio,
   teto de 2 MB da API; senha e selfie nunca são guardadas em storage — a selfie vive
   só na memória até o envio e a trilha completa fica só no Master); troca de senha
   exige a senha atual e nova com 14+ caracteres e devolve token novo.
   Segurança: arquivo público sem dado real/segredo; esc() em todo dado do
   servidor; token só em sessionStorage (some ao fechar a aba, nunca em URL
   nem armazenamento permanente); Pix/documento chegam mascarados da API
   (pix_key_masked/document_id_masked) e a tela nunca pede a chave completa;
   Sair revoga a sessão no servidor (POST /api/partner/auth/logout) e apaga
   as chaves locais mesmo se a chamada falhar — cópia do token para de valer;
   logout por inatividade também revoga; hash do aceite guardado em
   variável de fechamento (nunca lido do DOM) e conferido pelo servidor. */
(() => {
'use strict';
const API = 'https://certus-api.onrender.com';
const TOKEN_KEY = 'certus_partner_token';
const USER_KEY = 'certus_partner_user';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const findByData = (root, attr, value) => Array.from(root.querySelectorAll('[' + attr + ']')).find(el => el.getAttribute(attr) === String(value)) || null;
const money = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)))
  ? '—' : Number(v).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const moneyCents = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)))
  ? '—' : money(Number(v) / 100);
const date = v => {
  if (!v) return '—';
  const d = new Date(String(v).length === 10 ? v + 'T12:00:00-03:00' : v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', {timeZone:'America/Sao_Paulo'});
};
const dateTime = v => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleString('pt-BR', {timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
};
/* O link que a API gera aponta para certusbyvagasio.com.br/cadastro (404 hoje).
   O portal monta o link na página publicada neste mesmo domínio, que valida
   o código na API pública e orienta a empresa indicada. */
const referralLink = code => code
  ? 'https://vagasio.com.br/certus/cadastro.html?parceiro=' + encodeURIComponent(code) : '';

const DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'file:'
  ? new URLSearchParams(location.search).get('demo') === '1' : false;

let token = sessionStorage.getItem(TOKEN_KEY) || '';
let user = null;
try { user = JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); } catch { user = null; }
let view = 'inicio';
let dash = null;
let viewRequest = 0;

const REFERRAL_STATUS = {
  awaiting_approval:'Aguardando aprovação', received:'Recebida', in_conversation:'Em conversa',
  trial:'Em teste / implantação', active_client:'Cliente ativo', not_closed:'Não fechou',
  cancelled:'Cancelou', conflict:'Conflito de indicação', expired:'Expirou'
};
const COMMISSION_STATUS = {predicted:'Prevista', forecast:'Prevista', released:'Liberada', held:'Segurada', paid:'Paga', cancelled:'Cancelada'};
const CONTRACT_STATUS = {generated:'Aguardando seu aceite', pending_signature:'Aguardando seu aceite',
  accepted:'Aceito por você', signed:'Assinado',
  superseded:'Substituído por versão nova', not_generated:'Não gerado'};
const CERTUS_SIGNATURE_STATUS = {not_requested:'Aguardando selo da Certus (SafeID)',
  sealed:'Selado pela Certus (e-CNPJ)',
  pending_manual:'Aguardando selo da Certus — fila manual', failed:'Selo da Certus falhou — será tentado de novo'};
const PARTNER_STATUS = {active:'Ativo', pending_contract:'Contrato pendente de aceite', suspended:'Parceria suspensa', ended:'Parceria encerrada'};
/* Nenhum código interno cru na tela. */
const label = (map, v, fallback = 'Situação a confirmar') => map[v] || fallback;
const ORIGIN = {link:'Link', code:'Código informado', master:'Registro pela Certus', manual:'Registro manual aprovado'};
const MOVEMENT_LABEL = {
  'partner.created':'Parceria criada', 'partner.referral.linked':'Nova empresa indicada',
  'partner.referral.first_payment':'Cliente indicado fez o primeiro pagamento',
  'partner.referral.status_changed':'Status de indicação atualizado',
  'partner.referral.conflict':'Indicação em conflito registrada',
  'partner.referral.discount_applied':'Desconto do indicado aplicado',
  'partner.commission.paid':'Comissão marcada como paga',
  'partner.commission.held':'Comissão segurada para conferência',
  'partner.commission.released':'Comissão liberada de volta',
  'partner.pix.changed':'Chave Pix atualizada',
  'partner.password.changed':'Senha alterada',
  'partner.password.reset_by_master':'Senha redefinida pela Certus',
  'partner.password.reset':'Senha redefinida por você',
  'partner.password_reset.requested':'Redefinição de senha solicitada',
  'partner.rule.changed':'Regra de comissão atualizada',
  'partner.suspended':'Parceria suspensa', 'partner.reactivated':'Parceria reativada',
  'partner.contract.signed':'Contrato assinado',
  'partner.contract.accepted':'Contrato aceito por você',
  'partner.contract.sealed':'Contrato selado pela Certus (e-CNPJ)',
  'partner.contract.seal_queued':'Selo da Certus aguardando fila manual',
  'partner.contract.regenerated':'Contrato atualizado',
  'partner.profile.updated':'Dados da parceria atualizados'
};
const movementLabel = a => MOVEMENT_LABEL[a?.action] || 'Movimentação da parceria';

/* Documento e Pix chegam mascarados da API (pix_key_masked /
   document_id_masked); valor já mascarado (com •) passa direto, sem
   mascarar de novo. O fallback mascara aqui se a API antiga mandar completo. */
const maskDocument = v => {
  if (String(v || '').includes('•')) return String(v);
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return 'não cadastrado';
  const tail = d.slice(-2);
  if (d.length === 11) return '•••.•••.•••-' + tail;
  if (d.length === 14) return '••.•••.•••/••••-' + tail;
  return '•••' + tail;
};
const maskPix = v => !v ? 'não cadastrada'
  : String(v).includes('•') ? String(v) : '•••' + String(v).slice(-4);
const maskedPixOf = p => maskPix(p?.pix_key_masked || p?.pix_masked || p?.pix_key);
const maskedDocumentOf = p =>
  maskDocument(p?.document_id_masked || p?.document_masked || p?.document_id);

/* Estado do contrato para a tela: um rótulo claro por combinação
   status + selo da Certus, sem código interno cru. */
function contractState(c) {
  if (!c) return null;
  const seal = c.certus_signature_status || null;
  if (c.status === 'superseded')
    return {key:'superseded', label:'Substituído por versão nova', canAccept:false,
      detail:'Esta versão não vale mais. Recarregue a página para ver a versão atual do contrato.'};
  if ((c.status === 'generated' || c.status === 'pending_signature') && !c.accepted_at && !c.signed_at && !c.has_signed_pdf)
    return {key:'awaiting_acceptance', label:'Aguardando seu aceite', canAccept:true,
      detail:'Leia o texto completo abaixo e confirme o aceite no fim da página. '
        + 'Depois do seu aceite, a Certus sela o contrato com o e-CNPJ dela (SafeID).'};
  if (c.status === 'accepted' && seal === 'sealed')
    return {key:'sealed', label:'Aceito e selado pela Certus (e-CNPJ)', canAccept:false,
      detail:'Seu aceite foi registrado e a Certus já selou o contrato. Baixe o PDF quando precisar.'};
  if (c.status === 'accepted' && seal === 'pending_manual')
    return {key:'accepted_pending_manual', label:'Aceito — aguardando selo da Certus (fila manual)', canAccept:false,
      detail:'Seu aceite já está registrado e vale desde o aceite. O selo e-CNPJ da Certus '
        + 'entrou na fila manual e será aplicado pela Certus; você não precisa fazer nada.'};
  if (c.status === 'accepted')
    return {key:'accepted_pending_seal', label:'Aceito — aguardando selo da Certus (SafeID)', canAccept:false,
      detail:'Seu aceite já está registrado e vale desde o aceite. Falta só o selo e-CNPJ da Certus (SafeID).'};
  if (c.status === 'signed' && (seal === 'pending_manual' || seal === 'not_requested'))
    return {key:'accepted_pending_manual', label:'Aceito — aguardando selo da Certus (fila manual)', canAccept:false,
      detail:'Seu aceite já está registrado. O selo e-CNPJ da Certus está na fila manual.'};
  if (c.status === 'signed' && seal === 'sealed')
    return {key:'sealed', label:'Assinado e selado pela Certus (e-CNPJ)', canAccept:false,
      detail:'Contrato aceito e selado. Baixe o PDF quando precisar.'};
  if (c.status === 'signed')
    return {key:'signed_no_seal', label:'Assinado — sem selo e-CNPJ registrado', canAccept:false,
      detail:'Contrato assinado. O selo e-CNPJ da Certus ainda não consta; baixe o PDF quando precisar.'};
  if (seal === 'failed')
    return {key:'seal_failed', label:'Aceito — selo da Certus falhou e será tentado de novo', canAccept:false,
      detail:'Seu aceite vale desde o aceite. A Certus vai aplicar o selo novamente; você não precisa fazer nada.'};
  return {key:'unknown', label:'Situação do contrato a confirmar', canAccept:false,
    detail:'Não foi possível confirmar a situação do contrato. Recarregue a página; se continuar, fale com a Certus.'};
}

/* Aceite só com leitura confirmada, texto carregado, hash válido, a senha
   atual do parceiro (reauth, Fábio 22/12) E a selfie de quem aceita:
   sessão aberta esquecida não aceita contrato sozinha. O hash vem do
   objeto recebido da API (fechamento), nunca de campo da tela: adulterar
   o DOM não muda o que é enviado, e o servidor confere hash, senha e
   selfie (bytes/tipo/tamanho) antes de registrar. Senha e selfie só
   viajam neste POST: nunca são guardadas em storage. */
const contractReady = c => !!c && !!contractState(c)?.canAccept
  && !!String(c.body_text || '').trim()
  && /^[a-f0-9]{64}$/i.test(String(c.sha256 || ''));
const SELFIE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SELFIE_MAX_BYTES = 2 * 1024 * 1024; // mesmo limite da API (413 acima disso)
/* Correção 24/12/2026 (mesma do aceite da empresa em company-documents.js):
   a foto da câmera chega com 3–12 MB e o código antigo REJEITAVA acima de
   2 MB sem comprimir — e, quando passava, guardava o arquivo inteiro em
   base64 (+33%) junto da prévia do original, estourando a memória do
   aparelho. Agora a foto é reduzida no cliente ANTES de qualquer base64:
   lado maior de no máximo 1024px, JPEG qualidade 0,8 (baixando se
   precisar), alvo abaixo de 500 KB. Só a versão reduzida vive na memória
   e vai para a API (o teto de 2 MB continua valendo como limite final). */
const SELFIE_MAX_DIMENSION = 1024;
const SELFIE_TARGET_BYTES = 500 * 1024;
const SELFIE_INPUT_MAX_BYTES = 25 * 1024 * 1024; // teto de entrada p/ não decodificar arquivo absurdo
const SELFIE_HEIC_MIMES = new Set(['image/heic', 'image/heif',
  'image/heic-sequence', 'image/heif-sequence']);
function isHeicSelfie(file) {
  return SELFIE_HEIC_MIMES.has(String(file?.type || '').toLowerCase())
    || /\.(heic|heif)$/i.test(String(file?.name || ''));
}
/* Pré-checagem síncrona (compatibilidade): foto grande NÃO é mais
   rejeitada aqui — quem reduz é prepareSelfie. */
function selfieFileError(file) {
  if (!file) return 'Tire a selfie para aceitar o contrato.';
  const type = String(file.type || '').toLowerCase();
  if (type && !type.startsWith('image/'))
    return 'O arquivo escolhido não é uma foto. Tire a selfie pela câmera ou envie uma foto da galeria.';
  if (file.size > SELFIE_INPUT_MAX_BYTES)
    return 'Esta foto é grande demais para preparar neste aparelho. Tire a selfie pela câmera aqui na tela e tente de novo.';
  return '';
}
function selfieTargetSize(width, height, maxDimension = SELFIE_MAX_DIMENSION) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const scale = Math.min(1, maxDimension / Math.max(w, h));
  return {width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))};
}
function selfieError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
function selfieErrorText(error) {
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
}
/* Decodifica sem guardar base64: createImageBitmap (com orientação EXIF)
   e, se o navegador não tiver, <img> via object URL — sempre liberando
   bitmap/URL no cleanup. */
async function decodeSelfie(file) {
  if (typeof createImageBitmap === 'function') {
    let bitmap = null;
    try { bitmap = await createImageBitmap(file, {imageOrientation:'from-image'}); }
    catch { try { bitmap = await createImageBitmap(file); } catch { bitmap = null; } }
    if (bitmap) {
      return {source:bitmap, width:bitmap.width, height:bitmap.height,
        cleanup:() => { try { bitmap.close?.(); } catch { /* já liberado */ } }};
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
    return {source:img, width:img.naturalWidth, height:img.naturalHeight,
      cleanup:() => URL.revokeObjectURL(url)};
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
/* Reduz a foto da câmera/galeria para JPEG leve. Devolve também o blob
   reduzido (para a prévia) — o arquivo original nunca vira base64 nem
   fica guardado. Erros vêm com .code para a tela explicar:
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
    if (!decoded.width || !decoded.height)
      throw selfieError(isHeicSelfie(file) ? 'heic' : 'decode');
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
    return {base64, mime:'image/jpeg', blob, bytes:blob.size,
      width:size.width, height:size.height};
  } finally {
    decoded.cleanup();
    canvas.width = 0; // libera o buffer do canvas na hora
    canvas.height = 0;
  }
}
function validSelfie(selfie) {
  const mime = selfie?.mime || selfie?.content_type || selfie?.contentType || '';
  const base64 = typeof selfie?.base64 === 'string' ? selfie.base64.replace(/\s+/g, '') : '';
  if (!SELFIE_MIMES.has(mime) || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor(base64.length * 3 / 4) - padding <= SELFIE_MAX_BYTES;
}
function buildAcceptPayload(c, readConfirmed, currentPassword, selfie, deviceModel) {
  if (readConfirmed !== true) return null;
  if (!String(currentPassword || '')) return null;
  if (!contractReady(c)) return null;
  if (!validSelfie(selfie)) return null;
  return {accept:true, sha256:String(c.sha256), current_password:String(currentPassword),
    selfie_base64:selfie.base64,
    selfie_content_type:selfie.mime || selfie.content_type || selfie.contentType,
    device_model:String(deviceModel || '').slice(0, 120)};
}
async function acceptContract(write, c, readConfirmed, currentPassword, selfie, deviceModel) {
  const payload = buildAcceptPayload(c, readConfirmed, currentPassword, selfie, deviceModel);
  if (!payload) throw Error(readConfirmed !== true
    ? 'Confirme que leu o contrato completo antes de aceitar.'
    : !String(currentPassword || '')
      ? 'Informe sua senha atual para confirmar o aceite do contrato.'
      : !validSelfie(selfie)
        ? 'Tire a selfie para aceitar o contrato — a foto é reduzida automaticamente neste aparelho.'
        : 'Confirme que leu o contrato completo antes de aceitar.');
  return write('/api/partner/contract/accept', 'POST', payload);
}
function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
async function partnerDeviceModel() {
  try {
    const data = await navigator.userAgentData?.getHighEntropyValues?.(['model', 'platform']);
    const model = [data?.platform, data?.model].filter(Boolean).join(' ').trim();
    if (model) return model.slice(0, 120);
  } catch { /* segue para o fallback */ }
  return String(typeof navigator !== 'undefined' ? navigator.platform || '' : '').slice(0, 120);
}

async function api(path, {method = 'GET', body} = {}) {
  if (DEMO) return demoApi(path, method, body);
  let r;
  try {
    r = await fetch(API + path, {
      method,
      headers: {Accept:'application/json', ...(body ? {'Content-Type':'application/json'} : {}),
                ...(token ? {Authorization:'Bearer ' + token} : {})},
      body: body ? JSON.stringify(body) : undefined,
      cache:'no-store', credentials:'omit', redirect:'error'
    });
  } catch { throw Error('Sem conexão com o sistema agora. Confira sua internet e tente de novo. Nenhum dado foi alterado.'); }
  let d = {};
  try { d = await r.json(); } catch { /* corpo vazio */ }
  if (!r.ok) {
    const raw = d.error || d.message || '';
    const translated = {
      'Invalid credentials or inactive account':'E-mail ou senha não conferem, ou a parceria está encerrada.',
      'Current password is incorrect':'A senha atual não confere. Confira e tente de novo.',
      'Invalid or expired session':'Sua sessão expirou. Entre novamente.'
    }[raw];
    const err = Error(translated || (/^[A-Za-z][A-Za-z ]+$/.test(raw)
      ? 'Não foi possível concluir agora. Tente novamente; se continuar, fale com a Certus.'
      : raw || 'Não foi possível concluir. Tente novamente.'));
    err.status = r.status; err.code = d.code || '';
    if (r.status === 401 && token && !path.startsWith('/api/partner/auth/')) {
      /* Sessão já inválida no servidor: só limpa local, sem revogar de novo. */
      logout('Sua sessão expirou. Entre novamente com seu e-mail de parceiro.', {revoke:false});
    }
    throw err;
  }
  return d;
}
const apiGet = path => api(path);
const apiWrite = (path, method, body) => api(path, {method, body});

function saveSession(newToken, partner) {
  token = newToken || token;
  user = partner ? {display_name: partner.display_name, contact_name: partner.contact_name,
                    email: partner.email, must_change_password: partner.must_change_password === true} : user;
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}
let currentContract = null;   // objeto da API; o hash do aceite sai daqui, não do DOM
let contractNotice = '';

/* Logout de verdade (decisão do Fábio, 22/12): clicou Sair, a sessão é
   revogada no servidor e cópia do token para de funcionar na hora.
   A limpeza local acontece SEMPRE e primeiro, mesmo se a chamada de
   revogação falhar/sem rede; a revogação vai com keepalive para sobreviver
   à troca de tela. Rota no padrão das outras de auth do parceiro
   (/api/partner/auth/login|forgot-password|reset-password|change-password). */
const LOGOUT_PATH = '/api/partner/auth/logout';
const isPartnerSessionKey = key =>
  key === TOKEN_KEY || key === USER_KEY || /^certus[_-].*partner/i.test(String(key || ''));
function clearSessionKeys(storages, isSessionKey) {
  const removed = [];
  for (const storage of storages || []) {
    if (!storage) continue;
    try {
      const keys = [];
      for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
      for (const key of keys) {
        if (key && isSessionKey(key)) { storage.removeItem(key); removed.push(key); }
      }
    } catch { /* armazenamento indisponível: segue para o próximo */ }
  }
  return removed;
}
async function revokeSession(fetchFn, path, tokenValue) {
  if (!tokenValue) return false;
  try {
    const r = await fetchFn(API + path, {
      method:'POST',
      headers:{Accept:'application/json', 'Content-Type':'application/json',
               Authorization:'Bearer ' + tokenValue},
      body:'{}', cache:'no-store', credentials:'omit', keepalive:true
    });
    return !!r?.ok;
  } catch { return false; }
}
function logout(note = '', {revoke = true} = {}) {
  const tokenToRevoke = token;
  token = ''; user = null; dash = null; currentContract = null; contractNotice = '';
  clearTimeout(idleTimer);
  let local = null;
  try { local = localStorage; } catch { local = null; }
  clearSessionKeys([sessionStorage, local], isPartnerSessionKey);
  showLogin(note);
  if (revoke && tokenToRevoke && !DEMO)
    revokeSession(fetch, LOGOUT_PATH, tokenToRevoke);
}

/* ---------- Login ---------- */
/* Sessão: token em sessionStorage (fecha a aba, some) + saída automática
   após 30 min sem uso. A expiração que vale é a do servidor (401 limpa tudo);
   isto só evita tela aberta esquecida no celular/computador. */
let idleTimer = null;
function armIdleLogout() {
  clearTimeout(idleTimer);
  if (!token) return;
  idleTimer = setTimeout(() => logout('Você saiu por inatividade. Entre novamente para continuar.'), 30 * 60 * 1000);
}
for (const ev of ['pointerdown', 'keydown', 'touchstart'])
  document.addEventListener?.(ev, armIdleLogout, {passive:true});

function showLogin(note = '') {
  viewRequest++;
  $('#app').innerHTML = `<main class="login"><form class="login-card" id="login-form" autocomplete="on" novalidate>
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    <h1>Portal do Parceiro</h1>
    <p>Acompanhe suas indicações e comissões.</p>
    <div id="login-error" class="notice" role="alert" aria-live="assertive" ${note ? '' : 'hidden'}>${esc(note)}</div>
    <label class="label">E-mail de acesso
      <input name="email" type="email" autocomplete="username" required placeholder="voce@empresa.com.br">
      <small>Use o mesmo e-mail que a Certus cadastrou para a sua parceria — não é o e-mail da empresa indicada nem o acesso de colaborador.</small></label>
    <label class="label">Senha<input name="password" type="password" autocomplete="current-password" required>
      <small>No primeiro acesso, é a senha temporária que a Certus te passou.</small></label>
    <button class="btn btn-primary" type="submit" id="login-submit">Entrar</button>
    <p class="center"><button class="link-btn" type="button" id="forgot">Esqueci minha senha</button></p>
    <div id="forgot-box" hidden>
      <label class="label">E-mail de acesso<input id="forgot-email" type="email" autocomplete="email"></label>
      <button class="btn" type="button" id="forgot-send">Enviar código para redefinir</button>
      <p class="sub" style="margin-top:10px">Se o e-mail estiver cadastrado como parceiro, você recebe um código
        (vale por 1 hora) para criar uma nova senha abaixo. Não recebeu? Peça à Certus para redefinir
        sua senha e te passar uma temporária nova.</p>
      <label class="label">Código recebido<input id="reset-token" type="text" autocomplete="one-time-code"></label>
      <label class="label">Nova senha (14 caracteres ou mais)<input id="reset-password" type="password" autocomplete="new-password" minlength="14"></label>
      <label class="label">Repita a nova senha<input id="reset-confirm" type="password" autocomplete="new-password"></label>
      <button class="btn btn-primary" type="button" id="reset-send">Salvar nova senha e entrar</button>
    </div>
  </form></main>`;
  $('#login-form').addEventListener('submit', login);
  $('#forgot').onclick = () => {
    const box = $('#forgot-box');
    box.hidden = !box.hidden;
    if (!box.hidden) $('#forgot-email').value = $('#login-form').elements.email.value || '';
  };
  const notice = $('#login-error');
  const showNotice = (msg, ok = false) => {
    notice.hidden = false; notice.className = 'notice' + (ok ? ' ok' : ''); notice.textContent = msg;
  };
  $('#forgot-send').onclick = async e => {
    const email = $('#forgot-email').value.trim().toLowerCase();
    if (!email) { showNotice('Informe seu e-mail de acesso de parceiro.'); return; }
    e.currentTarget.disabled = true;
    try {
      await apiWrite('/api/partner/auth/forgot-password', 'POST', {email});
      showNotice('Se esse e-mail estiver cadastrado como parceiro, o código foi enviado para ele. Confira também o spam.', true);
    } catch (err) { showNotice(err.message); }
    finally { e.currentTarget.disabled = false; }
  };
  $('#reset-send').onclick = async e => {
    const code = $('#reset-token').value.trim();
    const next = $('#reset-password').value;
    if (!code) { showNotice('Informe o código recebido por e-mail.'); return; }
    if (next.length < 14) { showNotice('A nova senha precisa ter pelo menos 14 caracteres.'); return; }
    if (next !== $('#reset-confirm').value) { showNotice('As senhas digitadas não coincidem.'); return; }
    e.currentTarget.disabled = true;
    try {
      const d = await apiWrite('/api/partner/auth/reset-password', 'POST', {token: code, new_password: next});
      if (!d.token) throw Error('Não foi possível redefinir. Peça um código novo.');
      saveSession(d.token, d.partner);
      await enter();
    } catch (err) { showNotice(err.message); e.currentTarget.disabled = false; }
  };
}

async function login(e) {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const b = $('#login-submit'), notice = $('#login-error');
  const email = String(f.get('email') || '').trim().toLowerCase();
  const password = String(f.get('password') || '');
  if (!email || !password) {
    notice.hidden = false; notice.textContent = 'Informe seu e-mail de acesso e sua senha.';
    return;
  }
  b.disabled = true; b.textContent = 'Validando…'; notice.hidden = true;
  try {
    const d = await apiWrite('/api/partner/auth/login', 'POST', {email, password});
    if (!d.token || !d.partner) throw Error('Não foi possível entrar. Tente novamente.');
    saveSession(d.token, d.partner);
    if (d.password_change_required || d.partner.must_change_password) { showChangePassword(true); return; }
    await enter();
  } catch (err) {
    notice.hidden = false;
    notice.textContent = err.status === 401
      ? 'E-mail ou senha não conferem. Confira se o e-mail é exatamente o cadastrado pela Certus para a sua parceria (outro e-mail não entra) e se a senha é a temporária recebida, sem espaços.'
      : err.message;
    b.disabled = false; b.textContent = 'Entrar';
  }
}

function showChangePassword(firstAccess = false) {
  $('#app').innerHTML = `<main class="login"><form class="login-card" id="pw-form" novalidate>
    <img class="logo" src="./certus-logo-color.png" alt="Certus by VagasIO">
    <h1>${firstAccess ? 'Crie sua senha' : 'Trocar senha'}</h1>
    <p>${firstAccess
      ? 'Primeiro acesso: confirme a senha temporária que a Certus te passou e crie uma senha só sua.'
      : 'Informe a senha atual e a nova.'}</p>
    <div id="pw-error" class="notice" role="alert" hidden></div>
    <label class="label">${firstAccess ? 'Senha temporária recebida' : 'Senha atual'}
      <input name="current_password" type="password" autocomplete="current-password" required></label>
    <label class="label">Nova senha (14 caracteres ou mais)
      <input name="new_password" type="password" autocomplete="new-password" minlength="14" required>
      <small>Dica: uma frase longa que só você sabe, ex.: três palavras juntas com um número.</small></label>
    <label class="label">Repita a nova senha<input name="confirm" type="password" autocomplete="new-password" required></label>
    <button class="btn btn-primary" type="submit" id="pw-submit">Salvar nova senha</button>
    ${firstAccess ? '' : '<p class="center"><button class="link-btn" type="button" id="pw-back">Voltar sem trocar</button></p>'}
  </form></main>`;
  const back = $('#pw-back');
  if (back) back.onclick = () => render();
  $('#pw-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), notice = $('#pw-error'), b = $('#pw-submit');
    const current = String(f.get('current_password') || '');
    const next = String(f.get('new_password') || '');
    try {
      if (!current) throw Error(firstAccess ? 'Informe a senha temporária recebida.' : 'Informe sua senha atual.');
      if (next.length < 14) throw Error('A nova senha precisa ter pelo menos 14 caracteres.');
      if (next === current) throw Error('A nova senha precisa ser diferente da atual.');
      if (next !== String(f.get('confirm') || '')) throw Error('As senhas digitadas não coincidem.');
      b.disabled = true; b.textContent = 'Salvando…';
      const d = await apiWrite('/api/partner/auth/change-password', 'POST',
        {current_password: current, new_password: next});
      saveSession(d.token, d.partner || {...user, must_change_password: false});
      await enter();
    } catch (err) {
      notice.hidden = false;
      notice.textContent = err.status === 401
        ? 'A senha atual (temporária) não confere. Confira exatamente como a Certus te passou, sem espaços.'
        : err.message;
      b.disabled = false; b.textContent = 'Salvar nova senha';
    }
  });
}

/* ---------- Shell ---------- */
const NAV = [
  ['inicio','⌂','Início'], ['indicacoes','▣','Indicações'], ['comissoes','$','Comissões'],
  ['link','⚑','Meu link'], ['contrato','§','Contrato'], ['conta','◉','Conta']
];
const partner = () => dash?.partner || {};

async function enter() {
  try {
    dash = await apiGet('/api/partner/dashboard');
  } catch (err) {
    if (err.code === 'password_change_required') { showChangePassword(true); return; }
    throw err;
  }
  if (dash.partner) saveSession(token, dash.partner);
  armIdleLogout();
  render();
}

function shell(content) {
  const p = partner();
  return `<div class="shell">
    <aside class="side" aria-label="Navegação do Portal do Parceiro">
      <div class="brand"><img src="./certus-logo-white.png" alt="Certus by VagasIO">
        <strong>Portal do Parceiro</strong><small>${esc(p.display_name || user?.display_name || '')}</small></div>
      <nav class="nav">${NAV.map(([id, ico, label]) =>
        `<button class="nav-item ${view === id ? 'active' : ''}" data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>
           <span class="nav-ico" aria-hidden="true">${ico}</span>${label}</button>`).join('')}
      </nav>
      <div class="side-bottom"><button class="nav-item" id="logout" type="button">⇥&nbsp; Sair</button></div>
    </aside>
    <main class="main">
      <div class="top"><div class="who"><b>${esc(p.contact_name || user?.contact_name || 'Parceiro')}</b>${esc(p.display_name || '')}</div>
      ${p.status && p.status !== 'active' ? `<span class="pill rosa">${esc(label(PARTNER_STATUS, p.status))}${p.status === 'suspended' ? ' — link pausado' : ''}</span>` : ''}</div>
      <section id="content">${content}</section>
    </main></div>`;
}

function bindShell() {
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
  const out = $('#logout');
  if (out) out.onclick = () => logout();
}

async function render() {
  const requestId = ++viewRequest;
  $('#app').innerHTML = shell('<article class="card" role="status">Carregando…</article>');
  bindShell();
  try {
    const html = view === 'inicio' ? viewInicio()
      : view === 'indicacoes' ? await viewIndicacoes()
      : view === 'comissoes' ? await viewComissoes()
      : view === 'link' ? viewLink()
      : view === 'contrato' ? await viewContrato()
      : viewConta();
    if (requestId !== viewRequest) return;
    $('#content').innerHTML = html;
    bindView();
  } catch (err) {
    if (requestId !== viewRequest || !$('#content')) return;
    if (err.code === 'password_change_required') { showChangePassword(true); return; }
    $('#content').innerHTML = `<article class="card" role="alert"><h2>Não foi possível carregar</h2>
      <p class="sub">${esc(err.message)}</p>
      <button class="btn btn-primary" type="button" id="retry">Tentar novamente</button></article>`;
    $('#retry').onclick = render;
  }
}

const heading = (title, sub) => `<h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p>`;
const stat = (label, value, note = '') =>
  `<article class="stat"><small>${esc(label)}</small><strong>${esc(value)}</strong>${note ? `<span>${esc(note)}</span>` : ''}</article>`;

function viewInicio() {
  const t = dash?.totals || {};
  const recent = dash?.movements || [];
  const pendingContract = partner().status === 'pending_contract';
  return heading('Início', 'Suas indicações e comissões, num olhar.')
    + (pendingContract ? `<article class="card contract-banner"><h2>Falta aceitar o contrato da parceria</h2>
        <p class="sub">Leia o texto completo e confirme o aceite aqui no portal. Depois, a Certus sela com o e-CNPJ dela.</p>
        <button class="btn btn-primary" type="button" data-goto="contrato">Ler e aceitar o contrato</button></article>` : '')
    + `<div class="stats">
        ${stat('Empresas indicadas', t.referrals ?? 0)}
        ${stat('Clientes ativos', t.active_clients ?? 0, 'vindos das suas indicações')}
        ${stat('Comissão a receber', moneyCents(t.receivable_cents), 'prevista + liberada')}
        ${stat('Comissão já paga', moneyCents(t.paid_cents), 'total histórico')}
      </div>`
    + linkCard(true)
    + `<article class="card"><h2>Últimas movimentações</h2>
        ${recent.length ? `<div class="list">${recent.map(a =>
          `<div class="list-item"><div>${esc(movementLabel(a))}<small>${dateTime(a.created_at)}</small></div></div>`).join('')}</div>`
        : '<div class="empty"><b>Nada por aqui ainda</b>Quando uma empresa entrar pelo seu link, aparece aqui.</div>'}
      </article>`;
}

let referralFilter = {q:'', status:''};
const filterReferrals = (items, {q, status}) => items.filter(r =>
  (!status || r.status === status)
  && (!q || String(r.company_name || '').toLowerCase().includes(q.toLowerCase())));

async function viewIndicacoes() {
  const d = await apiGet('/api/partner/referrals');
  const items = filterReferrals(d.items || [], referralFilter);
  return heading('Minhas indicações', 'Cada empresa que entrou por você e em que pé está.')
    + `<form class="toolbar" id="ref-filter">
        <input type="search" name="q" placeholder="Buscar empresa…" value="${esc(referralFilter.q)}" aria-label="Buscar empresa">
        <select name="status" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          ${Object.entries(REFERRAL_STATUS).map(([v, l]) =>
            `<option value="${v}" ${referralFilter.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button class="btn" type="submit">Filtrar</button>
      </form>`
    + (items.length ? `<div class="table-wrap"><table><thead><tr>
          <th>Empresa</th><th>Indicada em</th><th>Origem</th><th>Status</th><th>Plano</th><th>Comissão</th><th></th>
        </tr></thead><tbody>${items.map(r => `<tr>
          <td class="wrap" data-label="Empresa"><b>${esc(r.company_name)}</b>${r.city ? `<br><small>${esc(r.city)}</small>` : ''}</td>
          <td data-label="Indicada em">${date(r.created_at)}</td>
          <td data-label="Origem">${esc(label(ORIGIN, r.origin, 'Registro da Certus'))}</td>
          <td data-label="Status"><span class="pill ${r.status === 'active_client' ? 'dark' : ['not_closed','cancelled','conflict','expired'].includes(r.status) ? 'gray' : ''}">${esc(label(REFERRAL_STATUS, r.status))}</span></td>
          <td data-label="Plano">${esc(r.plan_name || '—')}</td>
          <td data-label="Comissão">${r.commission_cents != null ? `<span class="amount">${moneyCents(r.commission_cents)}</span><br><small>${esc(label(COMMISSION_STATUS, r.commission_status, ''))}</small>` : '—'}</td>
          <td data-label="Detalhe"><button class="btn" type="button" data-timeline="${esc(r.id)}">Detalhe</button></td>
        </tr><tr data-timeline-row="${esc(r.id)}" hidden><td colspan="7" class="wrap">
          <div class="timeline">
            <div class="done"><span class="dot"></span><div>Indicação registrada (${esc(label(ORIGIN, r.origin, 'Registro da Certus'))})<small>${dateTime(r.created_at)}</small></div></div>
            ${r.discount_percent != null ? `<div class="done"><span class="dot"></span><div>Benefício do indicado: primeiro mês gratuito + ${esc(Number(r.discount_percent))}% de desconto</div></div>` : ''}
            ${r.first_paid_at ? `<div class="done"><span class="dot"></span><div>Primeiro pagamento do cliente — comissão liberada<small>${date(r.first_paid_at)}</small></div></div>`
              : `<div><span class="dot"></span><div>Aguardando o primeiro pagamento do cliente para liberar a comissão</div></div>`}
          </div>
        </td></tr>`).join('')}</tbody></table></div>`
      : `<article class="card"><div class="empty"><b>Nenhuma indicação ${referralFilter.q || referralFilter.status ? 'com esse filtro' : 'ainda'}</b>
          Compartilhe seu link: a empresa que entrar por ele fica registrada como sua.</div>
          <p class="center"><button class="btn btn-primary" type="button" data-goto="link">Ver meu link</button></p></article>`);
}

function ruleText(rule, summary) {
  if (summary) return summary;
  if (!rule) return '';
  if (rule.commission_model === 'none') {
    return rule.free_system
      ? 'Sua contrapartida é o sistema Certus gratuito para uso da sua operação enquanto a parceria estiver ativa.'
      : 'Sua parceria não prevê comissão em dinheiro.';
  }
  const amount = rule.commission_model === 'fixed'
    ? `comissão única de ${moneyCents(rule.commission_fixed_cents)} por empresa indicada que fechar e pagar`
    : `comissão única de ${Number(rule.commission_percent)}% sobre a primeira mensalidade paga por cada empresa indicada que fechar`
      + (rule.commission_cap_cents != null ? `, limitada a ${moneyCents(rule.commission_cap_cents)} por empresa` : '');
  return `Você recebe ${amount}. Ela é liberada após esse pagamento — que vem depois do primeiro mês gratuito do cliente — e paga em até 5 dias úteis.`
    + (rule.free_system ? ' Você também usa o sistema Certus gratuitamente na sua operação enquanto a parceria estiver ativa.' : '');
}

async function viewComissoes() {
  const d = await apiGet('/api/partner/commissions');
  const items = d.items || [];
  const t = d.totals || {};
  const p = partner();
  const block = (status, title, totalCents, note, when) => {
    const statuses = Array.isArray(status) ? status : [status];
    const rows = items.filter(c => statuses.includes(c.status));
    return `<article class="card"><h2>${title} · ${moneyCents(totalCents)}</h2><p class="sub">${note}</p>
      ${rows.length ? `<div class="list">${rows.map(c =>
        `<div class="list-item"><div><b>${esc(c.company_name)}</b><small>${when(c)}</small></div>
         <span class="amount">${moneyCents(c.amount_cents)}</span></div>`).join('')}</div>`
      : '<p class="sub">Nenhuma comissão aqui.</p>'}</article>`;
  };
  return heading('Comissões', 'Prevista, liberada e paga — separadas, sem mistura.')
    + `<article class="card rule"><h2>Sua regra</h2><p>${esc(ruleText(p.rule, d.rule_summary || p.rule_summary))}</p>
        ${p.rule?.discount_percent ? `<p class="sub" style="margin-top:10px">Quem entra por você tem ${p.rule.first_month_free ? 'o primeiro mês gratuito e ' : ''}${esc(Number(p.rule.discount_percent))}% de desconto na mensalidade enquanto durar a parceria e enquanto for seu cliente.</p>` : ''}
      </article>`
    + block(['predicted','forecast'], 'Previstas', t.predicted_cents,
        'O cliente está em teste ou aguardando o primeiro pagamento. A comissão libera após o pagamento da primeira mensalidade dele.',
        c => `Prevista desde ${date(c.predicted_at)} · paga em até 5 dias úteis após o primeiro pagamento do cliente`)
    + block('released', 'Liberadas / a receber', t.released_cents,
        'Já pode ser paga. Aguardando o pagamento da Certus por Pix.',
        c => `Liberada em ${date(c.released_at)}${c.due_date ? ' · pagar até ' + date(c.due_date) : ''}`)
    + (items.some(c => c.status === 'held')
        ? block('held', 'Seguradas para conferência',
            items.filter(c => c.status === 'held').reduce((s, c) => s + Number(c.amount_cents || 0), 0),
            'A Certus segurou temporariamente para conferir. Não é cancelamento.',
            c => `Liberada em ${date(c.released_at)} · em conferência`)
        : '')
    + `<article class="card"><h2>Para onde a comissão é paga</h2>
        <p class="sub">Para a chave Pix cadastrada aqui no portal (aba Conta): <b>${esc(maskedPixOf(p))}</b>${p.pix_holder_name ? ' · ' + esc(p.pix_holder_name) : ''}.
        Se trocar de chave, atualize na aba Conta <b>antes</b> do pagamento — a Certus paga na chave que estiver cadastrada ali.</p>
        <button class="btn" type="button" data-goto="conta">Conferir minha chave Pix</button></article>`
    + block('paid', 'Pagas', t.paid_cents, 'Histórico do que já foi pago a você.',
        c => `Paga em ${date(c.paid_at)}${c.payment_reference ? ' · ' + esc(c.payment_reference) : ''}`)
    + (items.some(c => c.status === 'cancelled')
        ? block('cancelled', 'Canceladas',
            items.filter(c => c.status === 'cancelled').reduce((s, c) => s + Number(c.amount_cents || 0), 0),
            'A empresa indicada cancelou antes de pagar a primeira mensalidade, então esta comissão não é devida.',
            c => 'Cancelada — sem pagamento devido')
        : '');
}

function linkCard(compact = false) {
  const p = partner();
  const link = referralLink(p.referral_code);
  const shareText = 'Conheça a Certus, o sistema de ponto e jornada para a sua empresa. '
    + 'Entrando pelo meu link você ganha o primeiro mês gratuito e desconto na mensalidade: ' + link;
  return `<article class="card"><h2>Meu link de indicação</h2>
    <p class="sub">${p.status === 'suspended'
      ? 'Sua parceria está suspensa: o link está pausado e não gera indicação nova até a reativação.'
      : 'Envie este link para a empresa: ela confirma seu código e o benefício, e a indicação fica registrada como sua.'}</p>
    <div class="link-box">
      <input id="ref-link" readonly value="${esc(link)}" aria-label="Seu link de indicação">
      <button class="btn btn-primary" type="button" data-copy-link>Copiar link</button>
      <a class="btn" target="_blank" rel="noopener noreferrer"
         href="https://wa.me/?text=${encodeURIComponent(shareText)}">Compartilhar no WhatsApp</a>
      <button class="btn" type="button" data-share-link hidden>Compartilhar…</button>
    </div>
    ${compact ? '' : `<p class="sub" style="margin-top:16px">Seu código, para passar por telefone ou a empresa informar ao falar com a Certus:</p>
      <p class="code-big">${esc(p.referral_code || '—')}</p>
      <div class="actions"><button class="btn" type="button" data-copy-code="${esc(p.referral_code || '')}">Copiar código</button></div>
      <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        ${stat('Acessos ao link', p.referral_clicks ?? 0)}
        ${stat('Indicações registradas', dash?.totals?.referrals ?? 0)}</div>`}
  </article>`;
}
const viewLink = () => heading('Meu link e código', 'Divulgue: é assim que a indicação fica registrada como sua.') + linkCard();

/* Resumo das decisões do contrato — ajuda a ler, não substitui o texto:
   em caso de diferença, vale o texto completo abaixo. */
const CONTRACT_SUMMARY = [
  'A comissão é paga na chave Pix cadastrada aqui no portal (aba Conta). Confira a chave: é para ela que o dinheiro vai.',
  'Uso gratuito do sistema Certus até o plano Premium (até 30 colaboradores). Equipamento (tablet) é à parte.',
  'Quem você indica tem o primeiro mês gratuito e o desconto combinado; se a parceria terminar, o desconto do indicado continua por mais 3 meses.',
  'Cada indicação vale por 90 dias.',
  'Qualquer lado pode encerrar a parceria com aviso de 15 dias.'
];

function contractHtml(c) {
  const state = contractState(c);
  const accepted = c.accepted_at || c.signed_at;
  const canAccept = contractReady(c);
  return heading('Contrato da parceria', 'Leia com calma: é aqui que você aceita, sem papel e sem sair do portal.')
    + `<article class="card contract-status">
        <p><span class="pill ${state.key === 'sealed' ? 'dark' : state.key === 'awaiting_acceptance' ? 'rosa' : ''}">${esc(state.label)}</span></p>
        <p class="sub">${esc(state.detail)}</p>
        <div class="list">
          <div class="list-item"><div>Versão do contrato</div><b>${esc(c.version ?? '—')}${c.model_version ? ' · modelo ' + esc(c.model_version) : ''}</b></div>
          ${accepted ? `<div class="list-item"><div>Aceito em</div><b>${dateTime(accepted)}${c.accepted_by_email ? ' · ' + esc(c.accepted_by_email) : ''}</b></div>` : ''}
          <div class="list-item"><div>Selo da Certus (e-CNPJ)</div><b>${esc(label(CERTUS_SIGNATURE_STATUS, c.certus_signature_status, c.status === 'signed' ? 'Selado pela Certus (e-CNPJ)' : 'Ainda não aplicado'))}</b></div>
          ${c.sha256 ? `<div class="list-item"><div>Identificação do texto (hash)</div><b class="hash">${esc(String(c.sha256).slice(0, 16))}…</b></div>` : ''}
        </div>
        ${contractNotice ? `<div class="notice ok" role="status">${esc(contractNotice)}</div>` : ''}
        <div class="actions contract-actions">
          <button class="btn btn-primary" type="button" data-contract-download data-signed="${c.has_signed_pdf ? '1' : ''}">Baixar PDF${c.has_signed_pdf ? ' assinado/selado' : ''}</button>
          <button class="btn" type="button" data-contract-reload>Recarregar contrato</button>
        </div>
        <div id="contract-error" class="notice" role="alert" hidden></div>
      </article>`
    + `<article class="card"><h2>Resumo do que está no contrato</h2>
        <ul class="contract-summary">${CONTRACT_SUMMARY.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
        <p class="sub">Resumo para ajudar a leitura. O que vale é o texto completo abaixo.</p></article>`
    + `<article class="card"><h2>Texto completo do contrato</h2>
        ${String(c.body_text || '').trim()
          ? `<div id="contract-body" class="contract-body" tabindex="0">${esc(c.body_text)}</div>`
          : '<div class="notice" role="alert">O texto do contrato não carregou. Toque em “Recarregar contrato” — não aceite sem ler o texto completo.</div>'}
      </article>`
    + (state.canAccept ? `<article class="card contract-accept"><h2>Aceitar o contrato</h2>
        ${canAccept ? `<form id="contract-accept-form">
          <label class="accept-check"><input type="checkbox" id="contract-read">
            <span>Li o contrato completo acima e aceito as condições da parceria.</span></label>
          <div class="label">Sua selfie (obrigatória para aceitar)
            <small>Tire uma selfie sua, de frente, com o rosto bem visível — a foto é reduzida
              automaticamente aqui no aparelho, não precisa se preocupar com o tamanho.
              Ela faz parte da trilha de prova do aceite, visível só para a Certus, e não fica guardada neste aparelho.</small>
            <div class="actions">
              <label class="btn">Tirar selfie<input type="file" id="contract-selfie" accept="image/*" capture="user" hidden></label>
              <label class="btn">Enviar foto da galeria<input type="file" id="contract-selfie-gallery" accept="image/*" hidden></label>
            </div></div>
          <div id="contract-selfie-preview"></div>
          <p class="sub" id="contract-selfie-status" role="status"></p>
          <label class="label">Sua senha atual (para confirmar o aceite)
            <input type="password" id="contract-password" name="current_password"
              autocomplete="current-password" required>
            <small>É a mesma senha que você usa para entrar aqui. Ela confirma que é você aceitando e não fica guardada.</small></label>
          <p class="sub">Ao aceitar, ficam registrados seu login, data, hora, a versão exata do texto que você leu,
            o IP, o aparelho, o navegador e a selfie — assinatura eletrônica avançada (Lei nº 14.063/2020).
            Em seguida a Certus sela o contrato com o e-CNPJ dela (SafeID); se o selo entrar na fila manual,
            seu aceite continua valendo e o status aqui mostra “aguardando selo”.</p>
          <button class="btn btn-primary accept-btn" type="submit" id="contract-accept-btn" disabled>Li e aceito o contrato</button>
        </form>`
        : '<p class="sub">O aceite fica disponível quando o texto completo carregar. Recarregue o contrato para tentar de novo.</p>'}
      </article>` : '');
}

async function viewContrato() {
  let c = null;
  try {
    const d = await apiGet('/api/partner/contract');
    c = d.contract || null;
  } catch (err) {
    if (err.status !== 404) throw err;
  }
  currentContract = c;
  if (!c) {
    return heading('Contrato da parceria', 'Sua regra e condições, para consultar quando quiser.')
      + `<article class="card"><div class="empty"><b>Contrato ainda não gerado</b>
         Assim que a Certus gerar, ele aparece aqui para você ler e aceitar.</div></article>`;
  }
  return contractHtml(c);
}

async function downloadContract(signed) {
  const errBox = $('#contract-error');
  try {
    if (DEMO) throw Error('Demonstração local: o PDF real vem da API.');
    const r = await fetch(API + '/api/partner/contract.pdf' + (signed ? '?signed=1' : ''), {
      headers:{Accept:'application/pdf', Authorization:'Bearer ' + token},
      cache:'no-store', credentials:'omit', redirect:'error'
    });
    if (!r.ok) throw Error('Contrato ainda não disponível para baixar.');
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url; a.download = 'contrato-parceria-certus.pdf';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) { errBox.hidden = false; errBox.textContent = err.message; }
}

function pixCard(p) {
  return `<article class="card"><h2>Chave Pix para receber comissão</h2>
        <p class="sub">É para a chave cadastrada <b>aqui no portal</b> que a Certus paga suas comissões.
          Chave atual: <b>${esc(maskedPixOf(p))}</b>${p.pix_holder_name ? ' · ' + esc(p.pix_holder_name) : ''}
          (mostramos só o final, por segurança). Para trocar, preencha a chave nova completa
          e confirme com a sua senha atual. Toda troca fica registrada em auditoria.</p>
        <div id="pix-notice" class="notice" role="alert" hidden></div>
        <form id="pix-form"><div class="form-grid">
          <label class="label">Nova chave Pix (completa)<input name="pix_key" value="" maxlength="140" autocomplete="off" placeholder="Preencha só se for trocar" required></label>
          <label class="label">Nome do recebedor<input name="pix_holder_name" value="${esc(p.pix_holder_name || '')}" maxlength="160" required></label>
          <label class="label full">Sua senha atual (para confirmar a troca)<input name="current_password" type="password" autocomplete="current-password" required></label>
        </div><button class="btn btn-primary" type="submit">Salvar nova chave Pix</button></form></article>`;
}

function viewConta() {
  const p = partner();
  const address = [[p.street, p.street_number].filter(Boolean).join(', '), p.district,
    [p.city, p.state].filter(Boolean).join('/'), p.postal_code ? 'CEP ' + p.postal_code : '']
    .filter(Boolean).join(' · ');
  return heading('Minha conta', 'Seus dados de contato e de recebimento.')
    + `<article class="card"><h2>Dados da parceria</h2><div class="list">
        <div class="list-item"><div>Parceiro</div><b>${esc(p.display_name || '—')}</b></div>
        <div class="list-item"><div>CNPJ/CPF</div><b>${esc(maskedDocumentOf(p))}</b></div>
        <div class="list-item"><div>Contato</div><b>${esc(p.contact_name || '—')}</b></div>
        <div class="list-item"><div>E-mail de acesso</div><b>${esc(p.email || user?.email || '—')}</b></div>
        <div class="list-item"><div>Endereço</div><b>${esc(address || '—')}</b></div>
        <div class="list-item"><div>Código de indicação</div><b>${esc(p.referral_code || '—')}</b></div>
        <div class="list-item"><div>Situação da parceria</div><b>${esc(label(PARTNER_STATUS, p.status, 'Ativo'))}</b></div>
      </div>
      <p class="sub" style="margin-top:10px">CNPJ/CPF aparece mascarado por segurança. Para corrigir nome, documento, endereço, contato ou e-mail de acesso, fale com a Certus.</p></article>`
    + pixCard(p)
    + `<article class="card"><h2>Senha e suporte</h2>
        <div class="actions">
          <button class="btn" type="button" id="change-pw">Trocar senha</button>
          <button class="btn" type="button" id="logout-2">Sair da conta</button>
        </div>
        <p class="sub" style="margin-top:12px">Precisa falar com a Certus sobre a parceria? Use o canal de suporte combinado no seu contrato, identificando-se como parceiro.</p>
      </article>`;
}

async function copyText(text, button) {
  const original = button.textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  button.textContent = ok ? 'Copiado ✓' : 'Não copiou — toque e segure no texto';
  setTimeout(() => { button.textContent = original; }, 2600);
}

function bindView() {
  document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { view = b.dataset.goto; render(); });
  document.querySelectorAll('[data-copy-link]').forEach(b =>
    b.onclick = () => copyText(referralLink(partner().referral_code), b));
  document.querySelectorAll('[data-copy-code]').forEach(b =>
    b.onclick = () => copyText(b.dataset.copyCode || '', b));
  document.querySelectorAll('[data-share-link]').forEach(b => {
    if (!navigator.share) return;
    b.hidden = false;
    b.onclick = () => navigator.share({
      title: 'Certus by VagasIO',
      text: 'Conheça a Certus. Entrando pelo meu link você ganha o primeiro mês gratuito:',
      url: referralLink(partner().referral_code)
    }).catch(() => {});
  });
  document.querySelectorAll('[data-timeline]').forEach(b => b.onclick = () => {
    const row = findByData(document, 'data-timeline-row', b.dataset.timeline);
    if (row) row.hidden = !row.hidden;
  });
  const filter = $('#ref-filter');
  if (filter) filter.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(filter);
    referralFilter = {q: String(f.get('q') || '').trim(), status: String(f.get('status') || '')};
    render();
  });
  document.querySelector('[data-contract-reload]')?.addEventListener('click', () => { contractNotice = ''; render(); });
  const readBox = $('#contract-read');
  const acceptBtn = $('#contract-accept-btn');
  const passwordBox = $('#contract-password');
  const selfieInput = $('#contract-selfie');
  const selfieGalleryInput = $('#contract-selfie-gallery');
  const selfiePreview = $('#contract-selfie-preview');
  const selfieStatus = $('#contract-selfie-status');
  /* A selfie vive só nesta memória até o envio: nunca vai para
     localStorage/sessionStorage nem fica na tela depois do aceite.
     Só a versão reduzida (JPEG leve) fica guardada; o arquivo original
     da câmera/galeria é solto assim que a redução termina. */
  let contractSelfie = null;
  let selfiePreviewUrl = '';
  let selfiePreparing = false;
  let selfieToken = 0; // descarta resultado de foto trocada no meio
  const clearContractSelfie = () => {
    contractSelfie = null;
    if (selfieInput) selfieInput.value = '';
    if (selfieGalleryInput) selfieGalleryInput.value = '';
    if (selfiePreview) selfiePreview.innerHTML = '';
    if (selfiePreviewUrl) URL.revokeObjectURL(selfiePreviewUrl);
    selfiePreviewUrl = '';
  };
  const syncAcceptBtn = () => {
    if (acceptBtn) acceptBtn.disabled = selfiePreparing
      || !(readBox?.checked && passwordBox?.value && contractSelfie);
  };
  readBox?.addEventListener('change', syncAcceptBtn);
  passwordBox?.addEventListener('input', syncAcceptBtn);
  const handleSelfieFile = async input => {
    const file = input.files?.[0];
    if (!file) return; // cancelou a câmera/galeria: mantém a foto anterior
    const token = ++selfieToken;
    selfiePreparing = true;
    if (selfieStatus) selfieStatus.textContent = 'Preparando a foto…';
    syncAcceptBtn();
    try {
      const prepared = await prepareSelfie(file);
      if (token !== selfieToken) return; // trocou de foto enquanto preparava
      contractSelfie = {base64: prepared.base64, mime: prepared.mime};
      if (selfiePreviewUrl) URL.revokeObjectURL(selfiePreviewUrl);
      selfiePreviewUrl = URL.createObjectURL(prepared.blob); // prévia da versão leve
      if (selfiePreview) selfiePreview.innerHTML =
        `<img alt="Prévia da sua selfie" src="${esc(selfiePreviewUrl)}" `
        + 'style="max-width:180px;border-radius:12px;display:block;margin:8px 0">'
        + '<span class="sub">Confira se é você, de frente e com o rosto visível. '
        + 'Se não estiver boa, tire ou envie outra foto.</span>';
      if (selfieStatus) selfieStatus.textContent = '';
      const errBox = $('#contract-error');
      if (errBox) errBox.hidden = true;
    } catch (error) {
      if (token !== selfieToken) return;
      clearContractSelfie();
      if (selfieStatus) selfieStatus.textContent = selfieErrorText(error);
    } finally {
      input.value = ''; // solta o arquivo original; escolher o mesmo de novo funciona
      if (token === selfieToken) selfiePreparing = false;
      syncAcceptBtn();
    }
  };
  selfieInput?.addEventListener('change', () => handleSelfieFile(selfieInput));
  selfieGalleryInput?.addEventListener('change', () => handleSelfieFile(selfieGalleryInput));
  $('#contract-accept-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const errBox = $('#contract-error');
    if (!readBox?.checked) {
      errBox.hidden = false;
      errBox.textContent = 'Marque a confirmação de leitura para habilitar o aceite.';
      return;
    }
    if (!passwordBox?.value) {
      errBox.hidden = false;
      errBox.textContent = 'Informe sua senha atual para confirmar o aceite do contrato.';
      passwordBox?.focus();
      return;
    }
    if (selfiePreparing) {
      errBox.hidden = false;
      errBox.textContent = 'Aguarde a foto terminar de preparar e tente de novo.';
      return;
    }
    if (!contractSelfie) {
      errBox.hidden = false;
      errBox.textContent = 'Tire a selfie para aceitar o contrato — a foto é reduzida automaticamente neste aparelho.';
      selfieInput?.focus();
      return;
    }
    if (!await CertusDialog.confirm('Aceitar o contrato da parceria? Ficam registrados seu login, data, hora, a versão exata do texto lido e a sua selfie.')) return;
    acceptBtn.disabled = true; acceptBtn.textContent = 'Registrando aceite…';
    try {
      const d = await acceptContract(apiWrite, currentContract, readBox.checked, passwordBox.value,
        contractSelfie, await partnerDeviceModel());
      passwordBox.value = '';
      clearContractSelfie();
      currentContract = d.contract || currentContract;
      const seal = d.certus_signature_status || currentContract?.certus_signature_status;
      contractNotice = seal === 'sealed'
        ? 'Aceite registrado e contrato selado pela Certus (e-CNPJ).'
        : seal === 'pending_manual'
          ? 'Aceite registrado. O selo e-CNPJ da Certus entrou na fila manual — seu aceite já vale, você não precisa fazer nada.'
          : 'Aceite registrado. Falta só o selo e-CNPJ da Certus (SafeID).';
      if (dash?.partner?.status === 'pending_contract') dash.partner.status = 'active';
      render();
    } catch (err) {
      if (passwordBox) passwordBox.value = ''; // senha não fica na tela após a tentativa
      errBox.hidden = false;
      errBox.textContent = /senha atual não confere/i.test(err.message)
        ? 'A senha atual não confere. Confira a senha que você usa para entrar aqui e tente de novo — o contrato ainda não foi aceito.'
        : err.message + ' Se o texto tiver mudado, toque em “Recarregar contrato”, leia a versão atual e aceite de novo.';
      acceptBtn.textContent = 'Li e aceito o contrato';
      syncAcceptBtn();
    }
  });
  document.querySelector('[data-contract-download]')?.addEventListener('click', e =>
    downloadContract(e.currentTarget.dataset.signed === '1'));
  $('#change-pw')?.addEventListener('click', () => showChangePassword(false));
  $('#logout-2')?.addEventListener('click', () => logout());
  const pix = $('#pix-form');
  if (pix) pix.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(pix), notice = $('#pix-notice'), b = e.submitter;
    const pixKey = String(f.get('pix_key') || '').trim();
    const holder = String(f.get('pix_holder_name') || '').trim();
    if (!pixKey) { notice.hidden = false; notice.className = 'notice'; notice.textContent = 'Preencha a nova chave Pix completa para trocar. A chave atual continua valendo se você não trocar.'; return; }
    if (!await CertusDialog.confirm(`Salvar a nova chave Pix terminada em ${pixKey.slice(-4)} (${holder}) para receber suas comissões? A Certus passa a pagar nessa chave.`)) return;
    b.disabled = true;
    try {
      const currentPassword = String(f.get('current_password') || '');
      if (!currentPassword) throw Error('Informe sua senha atual para confirmar a troca da chave Pix.');
      const d = await apiWrite('/api/partner/account/pix', 'PATCH',
        {pix_key: pixKey, pix_holder_name: holder, current_password: currentPassword});
      if (d.partner && dash) dash.partner = d.partner;
      notice.hidden = false; notice.className = 'notice ok';
      notice.textContent = 'Chave Pix salva e registrada. Suas próximas comissões vão para a chave terminada em ' + pixKey.slice(-4) + '.';
    } catch (err) {
      notice.hidden = false; notice.className = 'notice'; notice.textContent = err.message;
    } finally { b.disabled = false; }
  });
}

function demoApi(path, method) {
  const p = {display_name:'Consultoria Exemplo RH', contact_name:'Parceiro Exemplo',
    email:'parceiro@exemplo.com.br', city:'Cidade Exemplo', state:'SP', status:'active',
    referral_code:'CERTUS-EXEMPLO', referral_clicks:42, must_change_password:false,
    pix_key_masked:'•••m.br', pix_holder_name:'Parceiro Exemplo',
    document_id_masked:'••.•••.•••/••••-81', street:'Rua Exemplo', street_number:'100',
    district:'Centro', postal_code:'01001000',
    rule:{commission_model:'percent_capped', commission_percent:20, commission_cap_cents:5000,
          commission_fixed_cents:null, discount_percent:40, first_month_free:true, free_system:true},
    rule_summary:'Você recebe comissão única de 20% sobre a primeira mensalidade paga por cada empresa indicada que fechar, limitada a R$ 50,00 por empresa. Ela é liberada após esse pagamento — que vem depois do primeiro mês gratuito do cliente — e paga em até 5 dias úteis.'};
  if (path.endsWith('/auth/login')) return {token:'demo', password_change_required:false, partner:p};
  if (path === '/api/partner/dashboard') return {partner:p,
    totals:{referrals:7, active_clients:3, receivable_cents:9000, paid_cents:12000},
    movements:[{action:'partner.referral.first_payment', created_at:'2026-12-20T13:00:00-03:00'},
               {action:'partner.commission.paid', created_at:'2026-12-18T10:00:00-03:00'}]};
  if (path.startsWith('/api/partner/referrals')) return {items:[
    {id:'1', company_name:'Empresa Exemplo A', city:'Cidade Exemplo', created_at:'2026-11-02T10:00:00-03:00', origin:'link', status:'active_client', plan_name:'Premium', discount_percent:40, first_paid_at:'2026-12-10T10:00:00-03:00', commission_cents:5000, commission_status:'paid'},
    {id:'2', company_name:'Empresa Exemplo B', city:'Outra Cidade', created_at:'2026-12-01T10:00:00-03:00', origin:'code', status:'trial', plan_name:null, discount_percent:40, commission_cents:3960, commission_status:'forecast'},
    {id:'3', company_name:'Empresa Exemplo C', city:'Cidade Exemplo', created_at:'2026-12-15T10:00:00-03:00', origin:'master', status:'in_conversation', plan_name:null, discount_percent:40, commission_cents:null, commission_status:null}]};
  if (path === '/api/partner/commissions') return {
    rule_summary:p.rule_summary,
    totals:{predicted_cents:3960, released_cents:5000, paid_cents:12000},
    items:[{id:'c1', company_name:'Empresa Exemplo B', status:'forecast', amount_cents:3960, predicted_at:'2026-12-05T10:00:00-03:00'},
           {id:'c2', company_name:'Empresa Exemplo D', status:'released', amount_cents:5000, released_at:'2026-12-18T10:00:00-03:00', due_date:'2026-12-28'},
           {id:'c3', company_name:'Empresa Exemplo A', status:'paid', amount_cents:5000, paid_at:'2026-12-15T10:00:00-03:00', payment_reference:'Pix •••1234'}]};
  if (path === '/api/partner/contract') return {contract:{id:'demo', status:'generated', version:2,
    model_version:2, sha256:'a'.repeat(64), signed_at:null, accepted_at:null, accepted_by_email:null,
    certus_signature_status:null, has_signed_pdf:false,
    body_text:'CONTRATO DE PARCERIA CERTUS (demonstração fictícia)\n\n1. Comissão paga na chave Pix cadastrada no portal.\n2. Uso gratuito até o plano Premium (30 colaboradores); equipamento à parte.'}};
  if (path === '/api/partner/contract/accept') return {ok:true, certus_signature_status:'pending_manual',
    contract:{id:'demo', status:'accepted', version:2, model_version:2, sha256:'a'.repeat(64),
      accepted_at:'2026-12-22T12:00:00-03:00', accepted_by_email:'parceiro@exemplo.com.br',
      certus_signature_status:'pending_manual', has_signed_pdf:false, body_text:'CONTRATO DE PARCERIA CERTUS (demonstração fictícia)'}};
  if (method !== 'GET') return {ok:true, token:'demo', partner:p};
  return {};
}

if (DEMO) {
  token = 'demo'; user = {display_name:'Parceiro Exemplo'};
  enter().catch(err => showLogin(err.message));
} else if (token) {
  enter().catch(err => { if (token) showLogin(err.message); });
} else {
  showLogin();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {ruleText, money, moneyCents, esc, referralLink, movementLabel, filterReferrals, label,
    contractState, buildAcceptPayload, acceptContract, contractHtml, pixCard, maskDocument, maskPix,
    selfieFileError, validSelfie, SELFIE_MAX_BYTES, prepareSelfie, selfieTargetSize,
    selfieErrorText, SELFIE_MAX_DIMENSION, SELFIE_TARGET_BYTES, SELFIE_INPUT_MAX_BYTES,
    maskedPixOf, maskedDocumentOf, isPartnerSessionKey, clearSessionKeys, revokeSession, LOGOUT_PATH,
    CONTRACT_STATUS, CERTUS_SIGNATURE_STATUS, COMMISSION_STATUS, REFERRAL_STATUS, PARTNER_STATUS};
}
})();

'use strict';
/*
 * Cofre local do terminal de ponto (item 2 de segurança, 2026-12-17).
 *
 * Os templates faciais offline continuam utilizáveis sem validade e sem
 * recadastro. O que muda é a custódia da chave: a chave de dados (DEK,
 * AES-GCM 256) nunca fica gravada em claro nem como CryptoKey utilizável
 * ao lado dos dados. Ela é embrulhada por uma KEK derivada da credencial
 * do terminal (PBKDF2-SHA256 sobre empresa + dispositivo + chave secreta).
 * Sem a credencial do terminal, uma cópia do IndexedDB não abre os
 * templates, a fila de marcações nem o contexto offline. A DEK só existe
 * em memória, não-extraível, depois do desbloqueio com a credencial.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CertusTerminalVault = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const VERSION = 2;
  const PBKDF2_ITERATIONS = 210000;
  const REVOKED_CODE = 'TERMINAL_REVOKED';
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function subtle() {
    const c = (typeof crypto !== 'undefined' && crypto) || null;
    if (!c || !c.subtle) throw Error('WebCrypto indisponível neste aparelho.');
    return c;
  }
  function validCredential(x) {
    return !!x && typeof x.company_slug === 'string' && x.company_slug.length > 0 &&
      typeof x.device_id === 'string' && x.device_id.length > 0 &&
      typeof x.device_key === 'string' && x.device_key.length >= 32;
  }
  function aadFor(deviceId, kind, id) {
    return enc.encode(`certus-terminal-vault-v2|${deviceId}|${kind}|${id}`);
  }
  async function deriveKek(credential, salt, iterations) {
    if (!validCredential(credential)) throw Error('Credencial do terminal inválida');
    const material = await subtle().subtle.importKey(
      'raw',
      enc.encode(`certus-terminal-vault-v2\n${credential.company_slug}\n${credential.device_id}\n${credential.device_key}`),
      'PBKDF2', false, ['deriveKey']);
    return subtle().subtle.deriveKey(
      { name: 'PBKDF2', salt: new Uint8Array(salt), iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey']);
  }
  function validRecord(record) {
    return !!record && record.v === VERSION &&
      Array.isArray(record.salt) && record.salt.length === 16 &&
      Array.isArray(record.wrap_iv) && record.wrap_iv.length === 12 &&
      Number.isInteger(record.iterations) && record.iterations >= 100000 &&
      record.wrapped_key && typeof record.wrapped_key.byteLength === 'number' &&
      record.wrapped_key.byteLength >= 32;
  }
  async function wrapDataKey(dataKey, credential) {
    const salt = [...subtle().getRandomValues(new Uint8Array(16))];
    const wrapIv = subtle().getRandomValues(new Uint8Array(12));
    const kek = await deriveKek(credential, salt, PBKDF2_ITERATIONS);
    const wrapped = await subtle().subtle.wrapKey('raw', dataKey, kek,
      { name: 'AES-GCM', iv: wrapIv, additionalData: aadFor(credential.device_id, 'vault', 'data-key'), tagLength: 128 });
    return { v: VERSION, salt, wrap_iv: [...wrapIv], iterations: PBKDF2_ITERATIONS, wrapped_key: wrapped };
  }
  async function createVault(credential) {
    if (!validCredential(credential)) throw Error('Credencial do terminal inválida');
    const generated = await subtle().subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const record = await wrapDataKey(generated, credential);
    const dataKey = await unlockVault(record, credential);
    return { record, dataKey };
  }
  async function unlockVault(record, credential) {
    if (!validRecord(record)) throw Error('Cofre local do terminal inválido');
    if (!validCredential(credential)) throw Error('Credencial do terminal inválida');
    const kek = await deriveKek(credential, record.salt, record.iterations);
    return subtle().subtle.unwrapKey('raw', record.wrapped_key, kek,
      { name: 'AES-GCM', iv: new Uint8Array(record.wrap_iv), additionalData: aadFor(credential.device_id, 'vault', 'data-key'), tagLength: 128 },
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  /* Rotação da chave do dispositivo: reembrulha a mesma DEK, sem tocar nos
   * templates nem na fila (ninguém recadastra facial, nenhuma marcação some). */
  async function rewrapVault(record, oldCredential, newCredential) {
    if (!validCredential(newCredential) || newCredential.device_id !== oldCredential?.device_id) {
      throw Error('Nova credencial não pertence a este terminal');
    }
    /* Para reembrulhar é preciso uma cópia extraível transitória da DEK,
     * obtida desembrulhando com a credencial antiga; ela não é persistida. */
    const kek = await deriveKek(oldCredential, record.salt, record.iterations);
    const extractable = await subtle().subtle.unwrapKey('raw', record.wrapped_key, kek,
      { name: 'AES-GCM', iv: new Uint8Array(record.wrap_iv), additionalData: aadFor(oldCredential.device_id, 'vault', 'data-key'), tagLength: 128 },
      { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    return wrapDataKey(extractable, newCredential);
  }
  async function sealJson(dataKey, aad, value) {
    const iv = subtle().getRandomValues(new Uint8Array(12));
    const cipher = await subtle().subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      dataKey, enc.encode(JSON.stringify(value)));
    return { v: VERSION, iv: [...iv], cipher };
  }
  async function openJson(dataKey, aad, row) {
    if (!row || row.v !== VERSION || !Array.isArray(row.iv) || row.iv.length !== 12 || !row.cipher) {
      throw Error('Registro local do terminal inválido');
    }
    const plain = await subtle().subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(row.iv), additionalData: aad, tagLength: 128 },
      dataKey, row.cipher);
    return JSON.parse(dec.decode(plain));
  }
  /* Minimização: só o necessário para reconhecer e confirmar offline.
   * Sem foto (nunca houve), sem matrícula, sem regras além do tipo de escala. */
  function minimizeTemplates(list) {
    return (Array.isArray(list) ? list : [])
      .filter(x => x && Array.isArray(x.descriptor) && x.descriptor.length === 128 && x.descriptor.every(Number.isFinite))
      .map(x => ({
        employee_id: String(x.employee_id || ''),
        full_name: String(x.full_name || 'Colaborador'),
        schedule_rules: {
          template_type: x.schedule_rules?.template_type || null,
          template_only: x.schedule_rules?.template_only === true
        },
        descriptor: x.descriptor.map(Number)
      }))
      .filter(x => x.employee_id);
  }
  /* A marcação offline já carrega a identidade reconhecida; o descritor
   * capturado não é persistido nem enviado na sincronização. */
  function minimizeMark(mark) {
    const copy = { ...(mark || {}) };
    delete copy.face_descriptor;
    return copy;
  }
  function isRevokedResponse(data) {
    return !!data && data.code === REVOKED_CODE;
  }
  return {
    VERSION, PBKDF2_ITERATIONS, REVOKED_CODE,
    validCredential, validRecord, aadFor,
    createVault, unlockVault, rewrapVault,
    sealJson, openJson, minimizeTemplates, minimizeMark, isRevokedResponse
  };
});

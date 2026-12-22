'use strict';
/* Fluxo do cofre do terminal com IndexedDB falso: migração transparente do
 * cache v1 (sem recadastro), minimização e apagamento total na revogação. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const vault = require('./terminal-vault.js');

const credential = {
  company_slug: 'empresa-exemplo',
  device_id: '11111111-2222-3333-4444-555555555555',
  device_key: 'chave-secreta-do-terminal-com-mais-de-32-caracteres'
};
const descriptor = Array.from({ length: 128 }, (_, i) => i / 1000);

function fakeIndexedDb() {
  const databases = new Map();
  const request = (produce) => {
    const req = {};
    queueMicrotask(() => { req.result = produce(); req.onsuccess && req.onsuccess(); });
    return req;
  };
  const makeDb = (entry) => ({
    objectStoreNames: { contains: (name) => entry.stores.has(name) },
    createObjectStore(name) { entry.stores.set(name, new Map()); },
    transaction(storeName) {
      const store = entry.stores.get(storeName);
      const tx = {};
      tx.objectStore = () => ({
        get: (key) => request(() => store.get(key)),
        getAll: () => request(() => [...store.values()]),
        put: (value, key) => { store.set(key !== undefined ? key : value.id, value); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); return {}; },
        delete: (key) => { store.delete(key); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); return {}; }
      });
      return tx;
    },
    close() {}
  });
  return {
    databases,
    open(name) {
      const req = {};
      queueMicrotask(() => {
        let entry = databases.get(name);
        const isNew = !entry;
        if (isNew) { entry = { stores: new Map() }; databases.set(name, entry); }
        req.result = makeDb(entry);
        if (isNew && req.onupgradeneeded) req.onupgradeneeded();
        req.onsuccess && req.onsuccess();
      });
      return req;
    },
    deleteDatabase(name) {
      const req = {};
      queueMicrotask(() => { databases.delete(name); req.onsuccess && req.onsuccess(); });
      return req;
    }
  };
}

function fakeLocalStorage(seed) {
  const data = { ...seed };
  const storage = {};
  for (const [k, v] of Object.entries(data)) storage[k] = v;
  Object.defineProperties(storage, {
    getItem: { value: (k) => (k in storage ? storage[k] : null) },
    setItem: { value: (k, v) => { storage[k] = String(v); } },
    removeItem: { value: (k) => { delete storage[k]; } }
  });
  return storage;
}

function fakeElement() {
  const el = {
    innerHTML: '', textContent: '', className: '', hidden: false, style: {},
    children: new Map(),
    querySelector(sel) {
      if (!el.children.has(sel)) el.children.set(sel, fakeElement());
      return el.children.get(sel);
    },
    addEventListener() {}, append() {}, appendChild() {}, remove() {},
    classList: { add() {}, remove() {}, toggle() {} }
  };
  return el;
}

async function seedLegacy(idb) {
  const legacyKey = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const sealLegacy = async (value) => {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const cipher = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, legacyKey, new TextEncoder().encode(JSON.stringify(value)));
    return { iv: [...iv], cipher };
  };
  const cache = {
    device_id: credential.device_id, company_id: 'empresa-id', time_zone: 'America/Sao_Paulo',
    saved_at: new Date().toISOString(),
    templates: [{ employee_id: 'e1', full_name: 'Pessoa Exemplo', employee_number: '123', schedule_rules: { template_type: '5x2', template_only: false }, descriptor }],
    recent_events: []
  };
  const mark = { id: 'mark-1', device_id: credential.device_id, face_descriptor: descriptor, expected_employee_id: 'e1', local_employee_id: 'e1', local_employee_name: 'Pessoa Exemplo', local_event_type: 'entry', client_captured_at: new Date().toISOString() };
  const stores = new Map([
    ['queue', new Map([[mark.id, { id: mark.id, device_id: credential.device_id, ...(await sealLegacy(mark)) }]])],
    ['keys', new Map([['aes-gcm', legacyKey]])],
    ['templates', new Map([[credential.device_id, { id: credential.device_id, ...(await sealLegacy(cache)) }]])]
  ]);
  idb.databases.set('certus-terminal-offline-v1', { stores });
}

function runTerminal({ idb, localStorage, fetchImpl }) {
  const root = fakeElement();
  const sandbox = {
    console, TextEncoder, TextDecoder, URL, Intl, Date, JSON, Math, Promise, Error,
    crypto: webcrypto,
    navigator: { onLine: true, storage: { persist: async () => true } },
    localStorage, indexedDB: idb,
    document: {
      querySelector: (sel) => (sel === '#terminal' ? root : fakeElement()),
      createElement: () => fakeElement(),
      head: fakeElement(), body: fakeElement(),
      addEventListener() {}
    },
    fetch: fetchImpl,
    setInterval: () => 0, clearInterval: () => {},
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref && t.unref(); return t; },
    clearTimeout,
    prompt: () => null
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('certus/terminal-vault.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('certus/terminal.js', 'utf8'), sandbox);
  return { root, sandbox };
}

const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
async function waitFor(check, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

test('migração v1->v2 transparente: sem recadastro, sem claro, chave antiga apagada', async () => {
  const idb = fakeIndexedDb();
  await seedLegacy(idb);
  const localStorage = fakeLocalStorage({
    'certus.kiosk.v1': JSON.stringify(credential),
    'certus.kiosk.v1.offline-device': JSON.stringify({ company_slug: credential.company_slug, device_id: credential.device_id, device: { id: credential.device_id, label: 'Terminal recepção', branch_name: 'Matriz' } }),
    [`certus.kiosk.v1.offline-context:${credential.device_id}`]: JSON.stringify({ device_id: credential.device_id, latitude: -12.9, longitude: -38.5 })
  });
  const syncedMarks = [];
  const fetchImpl = async (url, options) => {
    if (String(url).includes('/api/terminal/offline-clock-events')) { syncedMarks.push(JSON.parse(options.body)); return jsonResponse(200, { items: [{ id: 'mark-1', status: 'accepted' }] }); }
    if (String(url).includes('/api/terminal/session')) {
      return jsonResponse(200, { access_token: 'tok', expires_in: 14400, server_time: new Date().toISOString(), timezone: 'America/Sao_Paulo', company_slug: credential.company_slug, device: { id: credential.device_id, label: 'Terminal recepção', branch_id: 'b1', branch_name: 'Matriz' } });
    }
    if (String(url).includes('/api/terminal/offline-context')) {
      return jsonResponse(200, { context: { company_id: 'empresa-id', device_id: credential.device_id, latitude: -12.9, longitude: -38.5, timezone: 'America/Sao_Paulo', saved_at: new Date().toISOString() }, face_templates: [{ employee_id: 'e1', full_name: 'Pessoa Exemplo', employee_number: '123', schedule_rules: { template_type: '5x2', template_only: false }, descriptor }], recent_events: [], face_template_count: 1 });
    }
    return jsonResponse(200, { items: [] });
  };
  runTerminal({ idb, localStorage, fetchImpl });

  const stores = () => idb.databases.get('certus-terminal-offline-v1')?.stores;
  assert.ok(await waitFor(() => stores()?.get('templates')?.get(credential.device_id)?.v === 2), 'templates migrados para v2');
  assert.ok(await waitFor(() => !stores().get('keys').has('aes-gcm')), 'chave antiga co-localizada apagada');
  assert.ok(stores().get('keys').has('vault-v2'), 'cofre embrulhado presente');
  assert.equal(localStorage.getItem('certus.kiosk.v1.offline-device'), null);
  assert.equal(localStorage.getItem(`certus.kiosk.v1.offline-context:${credential.device_id}`), null);
  assert.equal(localStorage.getItem('certus.kiosk.v1'), null, 'credencial legada em claro removida');

  /* Templates continuam utilizáveis (mesmo descritor, sem recadastro) e
   * minimizados; só abrem com a credencial do terminal. */
  const record = stores().get('keys').get('vault-v2');
  const dataKey = await vault.unlockVault(record, credential);
  const cache = await vault.openJson(dataKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), stores().get('templates').get(credential.device_id));
  assert.equal(cache.templates.length, 1);
  assert.deepEqual(cache.templates[0].descriptor, descriptor);
  assert.equal(cache.templates[0].employee_number, undefined);
  assert.equal(cache.context.latitude, undefined);
  await assert.rejects(vault.unlockVault(record, { ...credential, device_key: 'chave-errada-com-mais-de-32-caracteres-ok' }));

  /* Fila migrada sem o descritor persistido. */
  const queueRow = stores().get('queue').get('mark-1');
  assert.equal(queueRow.v, 2);
  const mark = await vault.openJson(dataKey, vault.aadFor(credential.device_id, 'queue', 'mark-1'), queueRow);
  assert.equal(mark.face_descriptor, undefined);
  assert.equal(mark.expected_employee_id, 'e1');

  /* Marcação feita antes da migração segue na fila depois dela, sem perda
   * (sincroniza no próximo ciclo de reconexão do terminal). */
  assert.equal(mark.id, 'mark-1');

  /* Identidade do aparelho guardada cifrada, não em claro. */
  const metaRow = stores().get('templates').get(`meta:${credential.device_id}`);
  assert.equal(metaRow.v, 2);
  const meta = await vault.openJson(dataKey, vault.aadFor(credential.device_id, 'meta', credential.device_id), metaRow);
  assert.equal(meta.device.label, 'Terminal recepção');
});

test('revogação no servidor apaga tudo do aparelho e bloqueia na tela de vínculo', async () => {
  const idb = fakeIndexedDb();
  await seedLegacy(idb);
  const localStorage = fakeLocalStorage({
    'certus.kiosk.v1': JSON.stringify(credential),
    'certus.kiosk.v1.offline-device': JSON.stringify({ device_id: credential.device_id, device: { label: 'Terminal' } })
  });
  const fetchImpl = async (url) => {
    if (String(url).includes('/api/terminal/session')) {
      return jsonResponse(401, { error: 'Terminal revogado', code: 'TERMINAL_REVOKED' });
    }
    return jsonResponse(200, { items: [] });
  };
  const { root } = runTerminal({ idb, localStorage, fetchImpl });
  assert.ok(await waitFor(() => !idb.databases.has('certus-terminal-offline-v1')), 'banco offline apagado');
  assert.ok(await waitFor(() => /revogado/i.test(root.innerHTML)), 'tela de vínculo com aviso de revogação');
  assert.equal(localStorage.getItem('certus.kiosk.v1'), null);
  assert.equal(localStorage.getItem('certus.kiosk.v1.offline-device'), null);
});

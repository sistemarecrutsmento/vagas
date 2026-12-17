'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vault = require('./terminal-vault.js');

const credential = {
  company_slug: 'empresa-exemplo',
  device_id: '11111111-2222-3333-4444-555555555555',
  device_key: 'chave-secreta-do-terminal-com-mais-de-32-caracteres'
};
const descriptor = Array.from({ length: 128 }, (_, i) => i / 1000);

test('cofre: DEK embrulhada pela credencial, sem chave em claro persistida', async () => {
  const { record, dataKey } = await vault.createVault(credential);
  assert.equal(record.v, 2);
  assert.equal(dataKey.extractable, false);
  assert.ok(record.iterations >= 100000);
  /* O registro persistido não contém a credencial nem uma CryptoKey utilizável. */
  const persisted = JSON.stringify({ ...record, wrapped_key: [...new Uint8Array(record.wrapped_key)] });
  assert.doesNotMatch(persisted, /chave-secreta-do-terminal/);
  assert.equal(record.secret, undefined);
  const reopened = await vault.unlockVault(record, credential);
  assert.equal(reopened.extractable, false);
});

test('cofre: credencial errada ou de outro terminal não desbloqueia', async () => {
  const { record } = await vault.createVault(credential);
  await assert.rejects(vault.unlockVault(record, { ...credential, device_key: 'outra-chave-secreta-com-mais-de-32-caracteres' }));
  await assert.rejects(vault.unlockVault(record, { ...credential, device_id: '99999999-8888-7777-6666-555555555555' }));
  await assert.rejects(vault.unlockVault(record, { ...credential, company_slug: 'outra-empresa' }));
});

test('templates selados com AAD do terminal: ida e volta, adulteração falha', async () => {
  const { record, dataKey } = await vault.createVault(credential);
  const cache = { device_id: credential.device_id, templates: [{ employee_id: 'e1', full_name: 'Pessoa Exemplo', descriptor }] };
  const row = await vault.sealJson(dataKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), cache);
  assert.equal(row.v, 2);
  assert.doesNotMatch(JSON.stringify({ ...row, cipher: [...new Uint8Array(row.cipher)] }), /Pessoa Exemplo/);
  assert.deepEqual(await vault.openJson(dataKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), row), cache);
  /* Transplantar o registro para outro terminal/finalidade não abre. */
  await assert.rejects(vault.openJson(dataKey, vault.aadFor('outro-device', 'templates', credential.device_id), row));
  await assert.rejects(vault.openJson(dataKey, vault.aadFor(credential.device_id, 'queue', credential.device_id), row));
  const tampered = { ...row, cipher: new Uint8Array(row.cipher) };
  tampered.cipher[0] ^= 1;
  await assert.rejects(vault.openJson(dataKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), tampered));
  /* Sem a credencial (só o registro do cofre + ciphertext) não há abertura. */
  const wrongKey = (await vault.createVault({ ...credential, device_key: 'chave-diferente-com-mais-de-32-caracteres-ok' })).dataKey;
  await assert.rejects(vault.openJson(wrongKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), row));
  void record;
});

test('rotação da chave do terminal reembrulha a DEK sem recadastro nem perda da fila', async () => {
  const { record, dataKey } = await vault.createVault(credential);
  const row = await vault.sealJson(dataKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), { templates: [{ employee_id: 'e1', descriptor }] });
  const rotated = { ...credential, device_key: 'nova-chave-secreta-do-terminal-com-32-ou-mais' };
  const rewrapped = await vault.rewrapVault(record, credential, rotated);
  const newKey = await vault.unlockVault(rewrapped, rotated);
  assert.deepEqual(
    await vault.openJson(newKey, vault.aadFor(credential.device_id, 'templates', credential.device_id), row),
    { templates: [{ employee_id: 'e1', descriptor }] });
  await assert.rejects(vault.unlockVault(rewrapped, credential));
});

test('minimização: template sem matrícula/foto e marcação sem descritor persistido', () => {
  const [t] = vault.minimizeTemplates([{
    employee_id: 'e1', full_name: 'Pessoa Exemplo', employee_number: '123',
    photo: 'data:image/png;base64,xxx', cpf: '000',
    schedule_rules: { template_type: '5x2', template_only: false, rules: { big: true } },
    descriptor
  }]);
  assert.deepEqual(Object.keys(t).sort(), ['descriptor', 'employee_id', 'full_name', 'schedule_rules']);
  assert.deepEqual(t.schedule_rules, { template_type: '5x2', template_only: false });
  const mark = vault.minimizeMark({ id: 'm1', face_descriptor: descriptor, expected_employee_id: 'e1' });
  assert.deepEqual(mark, { id: 'm1', expected_employee_id: 'e1' });
});

test('revogação é reconhecida só pelo código explícito do servidor', () => {
  assert.equal(vault.isRevokedResponse({ code: 'TERMINAL_REVOKED' }), true);
  assert.equal(vault.isRevokedResponse({ error: 'Invalid or expired terminal session' }), false);
  assert.equal(vault.isRevokedResponse(null), false);
});

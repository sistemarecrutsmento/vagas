const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const file of ['operacao.js', 'operacao-schedules-v2.js']) {
  const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
  // Sem banner permanente de rosto já cadastrado ao entrar/recarregar.
  assert.ok(!src.includes("x.registered?'Rosto cadastrado.'"), file);
  assert.ok(src.includes('status.hidden=!!x.registered'), file);
  assert.ok(src.includes('id="face-status" class="worker-face-status" role="status" hidden'), file);
  // Quem ainda não cadastrou continua vendo a instrução e o botão.
  assert.ok(src.includes('No primeiro acesso, cadastre seu rosto uma vez sem PIN.'), file);
  // Sucesso do cadastro é confirmação passageira que some sozinha.
  assert.ok(src.includes("message('Rosto cadastrado com sucesso.')"), file);
  assert.ok(src.includes("n.textContent==='Rosto cadastrado com sucesso.')n.hidden=true},4000)"), file);
  // Erro de consulta continua visível.
  assert.ok(src.includes('status.hidden=false;status.textContent='), file);
}
const sw = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
assert.match(sw,/certus-static-v246-colaborador-terminal-visual-20261226-v1/);
console.log('face-status-transient: ok');

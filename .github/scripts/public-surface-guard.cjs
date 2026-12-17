'use strict';
// Guard da superfície pública (auditoria de segurança 2026-12-17, itens A3/M1/M2).
// Falha se código de backend/debug, backup ou nome de cliente em arquivo
// voltar para este repositório público. Não contém segredos: só padrões.
const fs = require('fs');
const path = require('path');

const FORBIDDEN_DIRS = ['recrutamento-api'];
const FORBIDDEN_CONTENT = [/DEBUG_API/, /_debug\b/, /reset-admin/];
const TEXT_EXT = new Set(['.js', '.cjs', '.mjs', '.html', '.md', '.yml', '.yaml', '.json', '.txt', '.py', '.sh']);
const SELF = path.join('.github', 'scripts', 'public-surface-guard.cjs');
const SELF_TEST = path.join('certus', 'public-surface.test.cjs');

function walk(root, dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '_site') continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full);
    if (entry.isDirectory()) walk(root, full, out);
    else out.push(rel);
  }
  return out;
}

function checkPublicSurface(root) {
  const problems = [];
  for (const dir of FORBIDDEN_DIRS) {
    if (fs.existsSync(path.join(root, dir))) problems.push(`diretório de backend no repo público: ${dir}/`);
  }
  for (const rel of walk(root, root, [])) {
    if (rel.includes('.bak')) problems.push(`arquivo de backup no repo público: ${rel}`);
    if (/the-goods/i.test(path.basename(rel))) problems.push(`nome de cliente em nome de arquivo: ${rel}`);
    if (rel === SELF || rel === SELF_TEST) continue;
    if (!TEXT_EXT.has(path.extname(rel))) continue;
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const pattern of FORBIDDEN_CONTENT) {
      if (pattern.test(text)) problems.push(`padrão de debug (${pattern}) em ${rel}`);
    }
  }
  return problems;
}

if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
  const problems = checkPublicSurface(root);
  if (problems.length) {
    console.error('Superfície pública reprovada:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
  console.log('Superfície pública OK: sem backend/debug/.bak/nome de cliente em arquivo.');
}

module.exports = { checkPublicSurface };

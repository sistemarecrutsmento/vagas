#!/usr/bin/env bash
# Monta o artefato do GitHub Pages só com o site (auditoria 2026-12-17, M1).
# Testes, notas, backend, backups e bundles legados ficam fora do que é
# servido em vagasio.com.br, mesmo enquanto existirem no repositório.
set -euo pipefail
rm -rf _site
mkdir -p _site
rsync -a \
  --exclude '.git/' \
  --exclude '.github/' \
  --exclude '_site/' \
  --exclude 'recrutamento-api/' \
  --exclude 'adminemdesuso/' \
  --exclude 'face-diagnostic-test/' \
  --exclude '_scripts/' \
  --exclude 'admin/tests/' \
  --exclude 'admin/_teste/' \
  --exclude 'admin/testes-seguranca/' \
  --exclude 'certus/tests/' \
  --exclude '*.test.cjs' \
  --exclude '*.test.js' \
  --exclude '*.bak' \
  --exclude '*.md' \
  --exclude '.gitleaksignore' \
  --exclude 'demo.html' \
  --exclude 'home2.0.html' \
  ./ _site/
# Sanidade: o site precisa continuar inteiro.
for required in index.html CNAME .nojekyll vagas.html certus/index.html admin/index.html candidato/index.html empresa/index.html; do
  test -f "_site/$required" || { echo "FALTA no artefato: $required" >&2; exit 1; }
done
# Sanidade inversa: nada interno pode ir para o artefato.
for forbidden in recrutamento-api adminemdesuso face-diagnostic-test _scripts; do
  test ! -e "_site/$forbidden" || { echo "VAZOU para o artefato: $forbidden" >&2; exit 1; }
done
if find _site -name '*.test.*' -o -name '*.bak' -o -name '*.md' | grep -q .; then
  echo 'VAZOU para o artefato: teste/.bak/nota' >&2
  exit 1
fi
echo "Artefato Pages OK: $(find _site -type f | wc -l) arquivos."

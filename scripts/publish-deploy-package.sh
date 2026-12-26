#!/usr/bin/env bash
# Grava o pacote na branch `deploy`, de onde o botão "Deploy to Cloudflare" copia.
# Uso: scripts/publish-deploy-package.sh <pasta do pacote>
set -euo pipefail

package=$(realpath "$1")
version=$(node -p 'require(process.argv[1]).version' "$package/app/package.json")
tree=$(mktemp -d)
trap 'git worktree remove --force "$tree"' EXIT

if git fetch --depth 1 origin deploy; then
  git worktree add --detach "$tree" FETCH_HEAD
else
  # Sem o histórico do código: a branch só tem o pacote.
  empty=$(git commit-tree "$(git mktree </dev/null)" -m 'chore: start package branch')
  git worktree add --detach "$tree" "$empty"
fi

rm -rf "$tree/andoriko" "$tree/app"
cp -r "$package/andoriko" "$package/app" "$tree"
cat >"$tree/README.md" <<TEXT
Gerado a cada versão pelo repositório. Não edite: veja a branch \`dev\`.

Generated from the repository for each version. Do not edit: see the \`dev\` branch.
TEXT

git -C "$tree" add --all
if git -C "$tree" diff --cached --quiet; then
  echo "O pacote $version já está publicado."
  exit 0
fi
git -C "$tree" commit -m "chore: package $version"
git -C "$tree" push origin HEAD:refs/heads/deploy

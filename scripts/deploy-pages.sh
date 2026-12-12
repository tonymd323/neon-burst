#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"

if [[ ! -d "$DIST_DIR" ]]; then
  echo "Error: $DIST_DIR does not exist. Run npm run build first." >&2
  exit 1
fi

REMOTE_URL="$(git -C "$ROOT_DIR" remote get-url origin)"
GIT_NAME="$(git -C "$ROOT_DIR" config user.name || echo "tonymd323")"
GIT_EMAIL="$(git -C "$ROOT_DIR" config user.email || echo "205888524+tonymd323@users.noreply.github.com")"

cleanup() {
  rm -rf "$DIST_DIR/.git"
}
trap cleanup EXIT

rm -rf "$DIST_DIR/.git"
touch "$DIST_DIR/.nojekyll"

cd "$DIST_DIR"
git init -b gh-pages >/dev/null
git config user.name "$GIT_NAME"
git config user.email "$GIT_EMAIL"
git add -A
git commit -m "Deploy Neon Burst to GitHub Pages" >/dev/null
git push --force "$REMOTE_URL" HEAD:gh-pages

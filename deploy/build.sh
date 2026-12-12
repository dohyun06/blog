#!/bin/sh
# Pull the vault, rebuild the blog if it changed, publish it by swapping the site symlink.
# Runs inside the blog builder container. Usage: build.sh [app-commit]  (CI passes the tested commit)
set -eu
BLOG=${BLOG:-$HOME/blog}
APP=$BLOG/app
VAULT=$BLOG/vault

exec 9>"$BLOG/.lock"
if [ -n "${1:-}" ]; then
  flock 9
  git -C "$APP" fetch -q origin
  git -C "$APP" merge -q --ff-only "$1"
else
  flock -n 9 || exit 0
fi

git -C "$VAULT" pull -q --ff-only
head="$(git -C "$VAULT" rev-parse HEAD) $(git -C "$APP" rev-parse HEAD)"
[ "$head" = "$(cat "$BLOG/.last-built" 2>/dev/null || true)" ] && exit 0
echo "$(date '+%F %T') building $head"

cd "$APP"
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund
node scripts/collect.mjs "$VAULT"
node quartz/bootstrap-cli.mjs build

# a new directory per build plus an atomic symlink swap, so readers never see a half-copied tree
next="site-$(date +%Y%m%d%H%M%S)"
cp -a public "$BLOG/$next"
ln -sfn "$next" "$BLOG/site.new"
mv -T "$BLOG/site.new" "$BLOG/site"
find "$BLOG" -maxdepth 1 -name 'site-*' ! -name "$next" -exec rm -rf {} +
echo "$head" > "$BLOG/.last-built"
echo "$(date '+%F %T') published $next"

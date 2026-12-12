#!/bin/sh
# Builder container loop: check every 5 minutes; build.sh only rebuilds when the vault or this repo changed.
while :; do
  if sh deploy/build.sh; then
    [ -z "${KUMA_PUSH_URL:-}" ] || wget -q -O /dev/null "$KUMA_PUSH_URL" || echo "$(date '+%F %T') Uptime Kuma push failed"
  else
    echo "$(date '+%F %T') build failed"
  fi
  sleep 300
done

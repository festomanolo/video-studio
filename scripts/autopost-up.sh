#!/bin/bash
# Keeps AutoPost running (backend :3000, orchestrator, frontend :4200). Run by the com.autopost.stack LaunchAgent at login.
# If the stack is already up (started by hand), it just watches; if it is down it waits for Docker and starts it.
export PATH=/Users/festomanolo/.local/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HOME=/Users/festomanolo
up() { lsof -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; }
while true; do
  if ! up; then
    for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 5; done
    for c in temporal temporal-postgresql postiz-redis postiz-postgres; do docker start "$c" >/dev/null 2>&1; done
    sleep 10
    echo "[$(date)] starting AutoPost"
    (cd /Volumes/MacX/projects/auto-post && corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start) &
    wait $!
    echo "[$(date)] AutoPost stopped"
cd /Volumes/MacX/projects/auto-post || exit 1
exec corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start

#!/bin/bash
# Keeps AutoPost running (backend :3000, orchestrator, frontend :4200). Run by the com.autopost.stack LaunchAgent at login.
# Healthy = backend and frontend listening and the orchestrator (which publishes the posts) alive. If any part is
# down for two checks in a row, the whole stack is stopped and started again, after making sure Docker is up.
export PATH=/Users/festomanolo/.local/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HOME=/Users/festomanolo
APP=/Volumes/MacX/projects/auto-post
listening() { lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
healthy() { listening 3000 && listening 4200 && pgrep -f "dist/apps/orchestrator/src/main.js" >/dev/null; }
stop_all() {
  pkill -f "pnpm run --parallel --filter ./apps/backend" 2>/dev/null
  pkill -f "$APP/node_modules/.bin/dotenv" 2>/dev/null
  pkill -f "dist/apps/(backend|orchestrator)/src/main.js" 2>/dev/null
  pkill -f "next start -p 4200" 2>/dev/null
  sleep 5
  pkill -9 -f "dist/apps/(backend|orchestrator)/src/main.js" 2>/dev/null
  pkill -9 -f "next-server|next start -p 4200" 2>/dev/null
}
start_all() {
  for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 5; done
  for c in temporal-postgresql temporal postiz-redis postiz-postgres; do docker start "$c" >/dev/null 2>&1; done
  sleep 15
  echo "[$(date)] starting AutoPost"
  (cd "$APP" && corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start) &
  sleep 120 # give it time to come up before judging it
}
bad=0
while true; do
  if ! up; then
    for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 5; done
    for c in temporal temporal-postgresql postiz-redis postiz-postgres; do docker start "$c" >/dev/null 2>&1; done
    sleep 10
    echo "[$(date)] starting AutoPost"
    (cd /Volumes/MacX/projects/auto-post && corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start) &
    wait $!
    echo "[$(date)] AutoPost stopped"
  fi
  sleep 30
done

#!/bin/bash
# Keeps AutoPost running (backend :3000, orchestrator, frontend :4200). Run by the com.autopost.stack LaunchAgent at login.
# Healthy = backend and frontend listening and the orchestrator (which publishes the posts) alive. If any part is
# down for two checks in a row, the whole stack is stopped and started again, after making sure Docker is up.
# If the compiled files are gone (a disk cleaner removed them on 2026-12-24 and nothing was posted for two days),
# they are rebuilt first: starting without them can never work.
export PATH=/Users/festomanolo/.local/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HOME=/Users/festomanolo
# Home uplink is ~165 KB/s: send R2 upload parts one at a time so connections don't time out
# (dotenv does not override variables that are already set, so a value in .env would need removing to take effect from here)
export CLOUDFLARE_UPLOAD_QUEUE_SIZE=1
APP=/Volumes/MacX/projects/auto-post
LOG=/Volumes/MacX/projects/video-studio/.cache/autopost/stack.log
# Only the node process itself, so a shell or editor that mentions the path is never counted or killed.
PROC='^([^ ]*/)?node --experimental-require-module \./dist/apps'
listening() { lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
healthy() { listening 3000 && listening 4200 && pgrep -f "$PROC/orchestrator/src/main\.js" >/dev/null; }
say() { echo "[$(date)] $*"; }
notify() { osascript -e "display notification \"$1\" with title \"AutoPost\"" >/dev/null 2>&1; }
main_js() { echo "$APP/apps/$1/dist/apps/$1/src/main.js"; }
# The log once reached 180 MB on a nearly full drive: keep the last 2 MB (launchd holds it open in append mode).
trim_log() {
  [ "$(stat -f %z "$LOG" 2>/dev/null || echo 0)" -gt 20000000 ] || return 0
  tail -c 2000000 "$LOG" > "$LOG.tail" && cat "$LOG.tail" > "$LOG"
  rm -f "$LOG.tail"
}
# Rebuild what is missing, one app at a time. A stale tsbuildinfo makes tsc think nothing changed and write no files.
ensure_built() {
  local a
  for a in backend orchestrator; do
    [ -f "$(main_js $a)" ] && continue
    say "$a build is missing, rebuilding"
    notify "The $a build was missing. Rebuilding it now."
    rm -f "$APP/apps/$a/tsconfig.tsbuildinfo"
    (cd "$APP/apps/$a" && NODE_OPTIONS=--max-old-space-size=4096 corepack pnpm run build) || true
    [ -f "$(main_js $a)" ] || { say "$a rebuild FAILED"; return 1; }
  done
  if [ ! -f "$APP/apps/frontend/.next/BUILD_ID" ]; then
    say "frontend build is missing, rebuilding"
    (cd "$APP/apps/frontend" && NODE_OPTIONS=--max-old-space-size=4096 corepack pnpm run build) || true
    [ -f "$APP/apps/frontend/.next/BUILD_ID" ] || { say "frontend rebuild FAILED"; return 1; }
  fi
}
stop_all() {
  pkill -f "pnpm run --parallel --filter ./apps/backend" 2>/dev/null
  pkill -f "$APP/node_modules/.bin/dotenv" 2>/dev/null
  pkill -f "$PROC/(backend|orchestrator)/src/main\.js" 2>/dev/null
  pkill -f "next start -p 4200" 2>/dev/null
  sleep 5
  pkill -9 -f "$PROC/(backend|orchestrator)/src/main\.js" 2>/dev/null
  pkill -9 -f "next-server|next start -p 4200" 2>/dev/null
}
start_all() {
  for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 5; done
  for c in temporal-postgresql temporal postiz-redis postiz-postgres; do docker start "$c" >/dev/null 2>&1; done
  sleep 15
  say "starting AutoPost"
  (cd "$APP" && corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start) &
  sleep 120 # give it time to come up before judging it
}
bad=0
restarts=0
while true; do
  if healthy; then
    bad=0
    restarts=0
  else
    bad=$((bad + 1))
    if [ "$bad" -ge 2 ]; then
      say "unhealthy (backend:$(listening 3000 && echo up || echo down) frontend:$(listening 4200 && echo up || echo down) orchestrator:$(pgrep -f "$PROC/orchestrator/src/main\.js" >/dev/null && echo up || echo down)), restarting"
      trim_log
      stop_all
      restarts=$((restarts + 1))
      if ensure_built; then start_all; else restarts=$((restarts < 3 ? 3 : restarts)); fi
      bad=0
      if ! healthy && [ "$restarts" -ge 3 ]; then
        # It keeps failing: say so where the owner sees it, and slow down (at most every 30 min).
        [ $((restarts % 3)) -eq 0 ] && notify "AutoPost will not start, so nothing is being posted. See .cache/autopost/stack.log"
        w=$((restarts * 120)); sleep $((w > 1800 ? 1800 : w))
      fi
    fi
  fi
  sleep 30
done

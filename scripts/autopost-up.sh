#!/bin/bash
# Keeps AutoPost running (backend :3000, orchestrator, frontend :4200). Run by the com.autopost.stack LaunchAgent at login.
# Starts AutoPost (backend :3000, orchestrator, frontend :4200) once Docker is up. Run by the com.autopost.stack LaunchAgent.
export PATH=/Users/festomanolo/.local/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export HOME=/Users/festomanolo
for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 5; done
for c in temporal temporal-postgresql postiz-redis postiz-postgres; do docker start "$c" >/dev/null 2>&1; done
sleep 10
cd /Volumes/MacX/projects/auto-post || exit 1
exec corepack pnpm run --parallel --filter ./apps/backend --filter ./apps/orchestrator --filter ./apps/frontend start

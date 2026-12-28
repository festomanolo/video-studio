#!/usr/bin/env bash
# Keeps `vs gui` (web app + overnight autopilot) running at login, restarting it if it stops.
#   scripts/autopilot-install.sh            install / reload
#   scripts/autopilot-install.sh remove     uninstall
# It also installs the standalone agy supervisor (com.videostudio.supervisor, `vs supervise`).
# Waking a sleeping Mac before the window needs admin rights once (optional):
#   sudo pmset repeat wakeorpoweron MTWRFSU 00:55:00
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL=com.videostudio.gui
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = remove ]; then
  launchctl bootout "gui/$(id -u)/com.videostudio.supervisor" 2>/dev/null || true
  rm -f "$PLIST" "$HOME/Library/LaunchAgents/com.videostudio.supervisor.plist"; echo "removed"; exit 0
fi
pkill -f "target/release/vs gui" 2>/dev/null || true
mkdir -p "$ROOT/.cache/gui" "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$ROOT/scripts/vs</string><string>gui</string><string>--no-open</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$HOME/.local/bin:$HOME/.cargo/bin:$HOME/.opencode/bin:/usr/local/bin:/opt/local/bin:/Library/Frameworks/Python.framework/Versions/3.12/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$HOME</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$ROOT/.cache/gui/server.log</string>
  <key>StandardErrorPath</key><string>$ROOT/.cache/gui/server.log</string>
</dict>
</plist>
PL
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 3
curl -s -m 5 http://127.0.0.1:4317/api/health >/dev/null && echo "Video Studio is running: http://127.0.0.1:4317 (Calendar tab)" || echo "started; check $ROOT/.cache/gui/server.log"

# The supervisor is its own agent, so it can restart the studio when that stops.
SUP=com.videostudio.supervisor
SUP_PLIST="$HOME/Library/LaunchAgents/$SUP.plist"
launchctl bootout "gui/$(id -u)/$SUP" 2>/dev/null || true
sed -e "s|$LABEL|$SUP|" -e "s|<string>gui</string><string>--no-open</string>|<string>supervise</string>|" \
  -e "s|gui/server.log|supervisor/service.log|g" -e "s|Interactive|Background|" "$PLIST" > "$SUP_PLIST"
mkdir -p "$ROOT/.cache/supervisor"
launchctl bootstrap "gui/$(id -u)" "$SUP_PLIST"

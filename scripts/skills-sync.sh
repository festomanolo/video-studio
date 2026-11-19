#!/bin/sh
# Vendor the external video skills listed in skills.json and link them where every agent looks.
#
#   scripts/skills-sync.sh                 clone missing repos into vendor/ext/<dir>, link .claude/skills/<skill>
#   scripts/skills-sync.sh update [id...]  also pull the latest main (shallow) of each repo
#   scripts/skills-sync.sh deps <engine>   install an engine's tools once (shared by every film it makes):
#                                          shotcraft | explainer2 | bang | lemo [voice] [music] | cinematic
#   scripts/skills-sync.sh status          one line per repo / engine
#
# vendor/ext is gitignored: two of these repos (anything2explainer, Lemo-Opuscar docs) are licensed for
# noncommercial sharing only, so this public repo carries only the links and the registry, never their files.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXT="$ROOT/vendor/ext"
SK="$ROOT/.claude/skills"
mkdir -p "$EXT" "$SK"

repos() { # id url dir skill path
  python3 -I -c 'import json,sys
for r in json.load(open(sys.argv[1]))["repos"]: print(r["id"], r["url"], r["dir"], r["skill"], r["path"] or ".")' "$ROOT/skills.json"
}

link() { # dir skill path
  target="../../vendor/ext/$1"; [ "$3" = "." ] || target="$target/$3"
  if [ -L "$SK/$2" ] || [ ! -e "$SK/$2" ]; then ln -sfn "$target" "$SK/$2"; else echo "  ! $SK/$2 exists and is not a link: left alone"; fi
}

sync() { # update? ids...
  upd=$1; shift
  repos | while read -r id url dir skill path; do
    if [ $# -gt 0 ]; then case " $* " in *" $id "*) ;; *) continue ;; esac; fi
    if [ ! -d "$EXT/$dir/.git" ]; then
      echo "↓ $id"; git clone --quiet --depth 1 "$url" "$EXT/$dir"
    elif [ "$upd" = 1 ]; then
      echo "↻ $id"; git -C "$EXT/$dir" pull --quiet --ff-only --depth 1 || echo "  ! could not update $id (offline or local changes)"
    fi
    link "$dir" "$skill" "$path"
    echo "✓ $id → .claude/skills/$skill"
  done
}

ffmpeg_env() { # bundled ffmpeg (VoxCPM2) and Remotion's ffprobe, as scripts/cine does
  export PATH="$ROOT/target/release:${VOXCPM_DIR:-/Volumes/MacX/Apps/VoxCPM2}:$ROOT/.cache/bin:$PATH"
}

deps() {
  e=$1; shift || true
  case "$e" in
    shotcraft)
      cd "$EXT/video-shotcraft/template" && npm ci --no-audit --no-fund
      npm install --no-audit --no-fund --no-save @remotion/motion-blur@4.0.484 ;;
    explainer2)
      cd "$EXT/anything2explainer/template" && npm install --no-audit --no-fund ;;
    bang)
      cd "$EXT/bang-motion" && [ -f package.json ] || echo '{"private":true}' > package.json
      npm install --no-audit --no-fund --no-save puppeteer ;;
    lemo)
      ffmpeg_env
      LEMO_OPUSCAR_HOME="$EXT/lemo-opuscar" sh "$EXT/lemo-opuscar/plugin/skills/lemo-opuscar/scripts/setup.sh" deps "$@" ;;
    workbench)
      cd "$EXT/video-shotcraft/workbench" && npm ci --no-audit --no-fund ;;
    cinematic)
      "$ROOT/scripts/cine" check_setup ;;
    *) echo "usage: $0 deps shotcraft|explainer2|bang|lemo [voice] [music]|workbench|cinematic" >&2; exit 2 ;;
  esac
  echo "✓ deps $e"
}

status() {
  repos | while read -r id url dir skill path; do
    if [ -d "$EXT/$dir/.git" ]; then rev=$(git -C "$EXT/$dir" log -1 --format=%h 2>/dev/null); echo "$id  installed @$rev"; else echo "$id  missing"; fi
  done
}

case "${1:-}" in
  "") sync 0 ;;
  update) shift; sync 1 "$@" ;;
  deps) shift; deps "$@" ;;
  status) status ;;
  -h|--help) sed -n 2,11p "$0" ;;
  *) echo "unknown command: $1 (try --help)" >&2; exit 2 ;;
esac

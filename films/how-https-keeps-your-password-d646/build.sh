#!/bin/sh
# How HTTPS keeps your password secret — rebuild the film from this folder.
#   sh build.sh [--vo] [--size 540x960]     --vo re-synthesises the narration (draft voice) first
set -e
LIB=${LIB:-/Volumes/MacX/projects/video-studio/vendor/ext/lemo-opuscar}
export LIB
HERE=$(cd "$(dirname "$0")" && pwd); NAME=$(basename "$HERE")
SIZE=540x960
[ "$1" = "--vo" ] && { vs say --file "$HERE/lines.json" --split "$HERE/voice" -o "$HERE/voice/all.wav" --draft; shift; }
[ "$1" = "--size" ] && SIZE=$2
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the library folder"; exit 1; }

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
cd "$LIB"
node core/render/events.mjs "$HERE" --size $SIZE
"$LIB/.venv/bin/python" "$HERE/mix.py"
node core/render/video.mjs "$HERE" --fps 24 --workers 1 --size $SIZE --out "$HERE/out/video.mp4"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/out/$NAME.mp4" 24
"$LIB/.venv/bin/python" -c "import json,sys; e=json.load(open(sys.argv[1]))['ev']; json.dump(next(x for x in e if x['type']=='cues')['subs'], open(sys.argv[2],'w'))" "$HERE/events.json" "$HERE/out/subs.json"
"$LIB/.venv/bin/python" core/render/srt.py "$HERE/out/subs.json" "$HERE/out/$NAME.srt"
cp "$HERE/out/$NAME.srt" "$HERE/subtitles_en.srt"
node core/render/still.mjs "$HERE" 25.2 --size $SIZE --q 'nosubs=1&nopens=1' --prefix po_ --out "$HERE/out/stills"
cp "$HERE/out/stills/po_25.2.jpg" "$HERE/poster.jpg"
rm -f "$HERE/out/video.mp4"
echo "built $HERE/out/$NAME.mp4"

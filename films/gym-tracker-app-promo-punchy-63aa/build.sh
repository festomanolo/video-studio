#!/bin/sh
# One-command build: draft-size renders (540x960) with and without music, loudness-normalised to -14 LUFS.
# Usage: ./build.sh [scale]   (scale 0.5 = draft 540x960, 1 = 1080x1920)
set -e
cd "$(dirname "$0")"
ID=gym-tracker-app-promo-punchy-63aa
SCALE=${1:-0.5}
mkdir -p out
norm() { # two-pass loudnorm, video copied
  J=$(ffmpeg -hide_banner -i "$1" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
  g() { echo "$J" | grep "\"$1\"" | sed 's/.*: "\(.*\)".*/\1/'; }
  ffmpeg -v error -y -i "$1" -c:v copy -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=48000" -c:a aac -b:a 192k "$2"
  rm -f "$1"
}
npx remotion render src/index.ts GymPromo out/raw.mp4 --scale=$SCALE --log=error
norm out/raw.mp4 out/$ID.mp4
npx remotion render src/index.ts GymPromo out/raw-nobgm.mp4 --scale=$SCALE --props=props-nobgm.json --log=error
norm out/raw-nobgm.mp4 out/$ID-nobgm.mp4

#!/usr/bin/env bash
# Procedural SFX kit for the studio (studio/public/sfx). Pure synthesis with ffmpeg, no downloads,
# so every sound is ours to use. Each file is peak-normalised to -3 dBFS, mono 48 kHz 16-bit.
# Usage: scripts/make-sfx.sh            (re-run any time; keeps the downloaded remotion.media files)
set -euo pipefail
cd "$(dirname "$0")/.."
FF="${FFMPEG:-$(command -v ffmpeg || echo /Volumes/MacX/Apps/VoxCPM2/ffmpeg)}"
OUT=studio/public/sfx
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

# gen <name> <seconds> <aevalsrc expression> [extra audio filters]
gen() {
  local name=$1 dur=$2 expr=$3 af=${4:-anull}
  "$FF" -nostdin -v error -y -f lavfi -i "aevalsrc='$expr':s=48000:d=$dur" -af "$af,afade=t=out:st=$(awk "BEGIN{print $dur-0.02}"):d=0.02" -ac 1 -ar 48000 -c:a pcm_f32le "$TMP/$name.wav"
  local peak
  peak=$("$FF" -nostdin -hide_banner -i "$TMP/$name.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-*[0-9.]*\) dB.*/\1/p')
  local gain
  gain=$(awk "BEGIN{print -3-($peak)}")
  "$FF" -nostdin -v error -y -i "$TMP/$name.wav" -af "volume=${gain}dB" -c:a pcm_s16le -ar 48000 -ac 1 "$OUT/$name.wav"
  printf '%-14s %4ss  peak %6s dB -> -3 dB\n' "$name" "$dur" "$peak"
}

N='(random(0)*2-1)' # white noise

# Bubble pop: fast upward chirp with a snappy decay.
gen pop 0.12 "sin(2*PI*(380*t+5200*t*t))*exp(-t*38)"
# Soft UI click: tiny noise tick + 2 kHz ping.
gen click 0.05 "$N*exp(-t*600)*0.6+sin(2*PI*2000*t)*exp(-t*160)*0.5" "highpass=f=900"
# Keyboard typing loop (2.4 s, seamless): two staggered key streams, noise clicks with a body thump.
gen typing 2.4 "(lt(mod(t,0.117),0.018)*exp(-mod(t,0.117)*320)+0.7*lt(mod(t+0.05,0.173),0.018)*exp(-mod(t+0.05,0.173)*320)+0.45*lt(mod(t+0.031,0.291),0.018)*exp(-mod(t+0.031,0.291)*320))*($N*0.8+sin(2*PI*190*t)*0.5)" "highpass=f=300,lowpass=f=6500"
# Riser (1.2 s): rising sine sweep + swelling filtered noise, ends at full level to hand off to an impact.
gen riser 1.2 "(sin(2*PI*(180*t+600*t*t))*0.6+$N*0.5*pow(t/1.2,1.5))*pow(t/1.2,2)" "highpass=f=150"
# Impact / bass hit: 120→40 Hz drop with a noise crack on top.
gen impact 0.9 "sin(2*PI*(40*t+4*(1-exp(-20*t))))*exp(-t*4.5)+$N*exp(-t*35)*0.45" "lowpass=f=3000"
# Swooshes: band-limited noise with asymmetric swells; three colours so cuts don't repeat.
gen swoosh-soft 0.55 "$N*pow(sin(PI*pow(t/0.55,0.75)),2)" "bandpass=f=900:width_type=o:w=1.4,lowpass=f=3000"
gen swoosh-air 0.42 "$N*pow(sin(PI*pow(t/0.42,0.6)),2)" "bandpass=f=2200:width_type=o:w=1.6"
gen swoosh-deep 0.7 "$N*pow(sin(PI*pow(t/0.7,0.85)),3)+sin(2*PI*(90*t+60*t*t))*pow(sin(PI*t/0.7),2)*0.4" "bandpass=f=500:width_type=o:w=2,lowpass=f=1800"
# Sparkle / shimmer: five quick high pings in a major arpeggio.
gen sparkle 1.0 "gte(t,0)*sin(2*PI*2093*t)*exp(-t*9)+gte(t,0.07)*sin(2*PI*2637*(t-0.07))*exp(-(t-0.07)*9)+gte(t,0.14)*sin(2*PI*3136*(t-0.14))*exp(-(t-0.14)*9)+gte(t,0.21)*sin(2*PI*4186*(t-0.21))*exp(-(t-0.21)*9)+gte(t,0.28)*sin(2*PI*5274*(t-0.28))*exp(-(t-0.28)*8)+$N*0.05*exp(-t*3)" "highpass=f=1200"
# Countdown tick: woodblock.
gen tick 0.09 "(sin(2*PI*1250*t)+0.5*sin(2*PI*2650*t))*exp(-t*85)"
# Success chime: C6 E6 G6 with an octave partial.
gen chime 1.3 "gte(t,0)*(sin(2*PI*1046.5*t)+0.3*sin(2*PI*2093*t))*exp(-t*4)+gte(t,0.09)*(sin(2*PI*1318.5*(t-0.09))+0.3*sin(2*PI*2637*(t-0.09)))*exp(-(t-0.09)*4)+gte(t,0.18)*(sin(2*PI*1568*(t-0.18))+0.3*sin(2*PI*3136*(t-0.18)))*exp(-(t-0.18)*3.5)"
# Digital glitch: stepped square tones and gated noise, bit-crushed.
gen glitch 0.38 "(sgn(sin(2*PI*t*(220+180*mod(floor(t*31),5))))*0.5+$N*0.5*lt(mod(t,0.047),0.022))*lt(mod(t,0.09),0.07)" "acrusher=bits=6:samples=6:mix=0.7,highpass=f=200"
# Camera shutter: two mechanical clicks.
gen shutter 0.2 "$N*(exp(-t*140)+gte(t,0.07)*exp(-(t-0.07)*110)*0.8)" "highpass=f=1500,lowpass=f=9000"
# Notification: two-tone ding.
gen notify 0.8 "gte(t,0)*(sin(2*PI*880*t)+0.25*sin(2*PI*1760*t))*exp(-t*7)+gte(t,0.12)*(sin(2*PI*1318.5*(t-0.12))+0.25*sin(2*PI*2637*(t-0.12)))*exp(-(t-0.12)*6)"

echo "sfx written to $OUT"

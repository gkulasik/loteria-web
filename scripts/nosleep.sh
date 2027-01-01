#!/usr/bin/env bash
# Regenerate the tiny looping "NoSleep" videos used as a Wake Lock fallback on
# insecure origins, and emit them as base64 data URIs in src/nosleepAssets.ts.
# Requires ffmpeg. Run from the repo root: bash scripts/nosleep.sh
set -euo pipefail

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

ffmpeg -y -f lavfi -i color=c=black:s=64x64:d=0.5 -an \
  -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$TMP/nosleep.mp4" >/dev/null 2>&1
ffmpeg -y -f lavfi -i color=c=black:s=64x64:d=0.5 -an \
  -c:v libvpx-vp9 -b:v 20k "$TMP/nosleep.webm" >/dev/null 2>&1

MP4="$(base64 -w0 "$TMP/nosleep.mp4")"
WEBM="$(base64 -w0 "$TMP/nosleep.webm")"

cat > src/nosleepAssets.ts <<EOF
// Tiny looping muted videos (generated, ~2KB) used as a Wake Lock fallback on
// insecure origins (plain-HTTP LAN IPs) where navigator.wakeLock is unavailable.
// Playing a muted inline video keeps mobile screens awake without HTTPS.
// Regenerate with scripts/nosleep.sh if ever needed.
export const NOSLEEP_MP4 =
  "data:video/mp4;base64,${MP4}";
export const NOSLEEP_WEBM =
  "data:video/webm;base64,${WEBM}";
EOF

echo "wrote src/nosleepAssets.ts (mp4 ${#MP4}b, webm ${#WEBM}b base64)"

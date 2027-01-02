#!/bin/bash
# start.sh WORKDIR : make a working folder for one reel. Run env.sh's installs first: it copies GSAP from there.
set -e; S="$(cd "$(dirname "$0")/.." && pwd)"; W="$1"; [ -n "$W" ] || { echo "usage: start.sh WORKDIR"; exit 1; }
G="${REEL_TOOLS:-$HOME/.cache/cutalike}/node_modules/gsap/dist/gsap.min.js"
[ -e "$G" ] || { echo "MISSING: GSAP. source \"$S/scripts/env.sh\" says how to install it"; exit 1; }
mkdir -p "$W"/{hf/assets/fonts,build,qa,ref}
cp "$S"/assets/fonts/* "$W/hf/assets/fonts/"; cp "$G" "$W/hf/assets/"
[ -e "$W/style.css" ] || cp "$S/assets/style.css" "$W/"
[ -e "$W/hf/package.json" ] || echo '{"name":"reel"}' > "$W/hf/package.json"
[ -e "$W/spec.json" ] || cp "$S/assets/example-spec.json" "$W/spec.example.json"
echo "ready: $W  (write spec.json there; spec.example.json shows a finished one)"

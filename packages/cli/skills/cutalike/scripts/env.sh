# source this first, in every new shell. Finds what the scripts need and says what is missing.
# Its own tools live in REEL_TOOLS (~/.cache/cutalike), so nothing is installed into the user's own Python or Node.
export REEL_TOOLS="${REEL_TOOLS:-$HOME/.cache/cutalike}"; mkdir -p "$REEL_TOOLS"
export PATH="$REEL_TOOLS/venv/bin:$PATH"
export DO_NOT_TRACK=1 HYPERFRAMES_NO_TELEMETRY=1
HF_BIN="${HF_BIN:-$REEL_TOOLS/node_modules/.bin/hyperframes}"; export HF_BIN
if [ -z "$HYPERFRAMES_BROWSER_PATH" ]; then
  for b in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Chromium.app/Contents/MacOS/Chromium" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" "$(command -v google-chrome)" "$(command -v google-chrome-stable)" "$(command -v chromium)" "$(command -v chromium-browser)"; do
    if [ -x "$b" ]; then export HYPERFRAMES_BROWSER_PATH="$b"; break; fi
  done
fi
for c in ffmpeg ffprobe node; do command -v $c >/dev/null || echo "MISSING: $c"; done
[ -n "$HYPERFRAMES_BROWSER_PATH" ] || echo "MISSING: a browser. Install Chrome, or set HYPERFRAMES_BROWSER_PATH to Chrome, Edge, Brave or Chromium"
if ! python -c "import cv2,scipy,librosa,numpy,PIL,faster_whisper" 2>/dev/null; then
  echo "MISSING: Python packages. Ask the user, then: python3 -m venv \"$REEL_TOOLS/venv\" && \"$REEL_TOOLS/venv/bin/pip\" install numpy scipy opencv-python-headless pillow librosa faster-whisper"
fi
[ -x "$HF_BIN" ] && [ -e "$REEL_TOOLS/node_modules/gsap/dist/gsap.min.js" ] || echo "MISSING: HyperFrames and GSAP. Ask the user, then: npm i --prefix \"$REEL_TOOLS\" hyperframes@0.10.84 gsap@3.15.1"
true

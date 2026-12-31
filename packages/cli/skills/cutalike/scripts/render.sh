#!/bin/bash
# render.sh [draft] : composes, checks, renders the picture, builds sound, exports. Run from the working folder.
set -e; S="$(cd "$(dirname "$0")" && pwd)"; source "$S/env.sh"
python "$S/compose.py"
(cd hf && "$HF_BIN" check --json 2>/dev/null > ../build/check.json) || true
python - <<'P'
import json
try:d=json.load(open('build/check.json'))
except Exception as e:raise SystemExit('HyperFrames check gave no result: '+str(e))
E=[]
def w(o):
    if isinstance(o,dict):
        if o.get('severity')=='error':E.append(f"{o.get('code') or o.get('rule')}: {str(o.get('message'))[:200]}")
        for v in o.values():w(v)
    elif isinstance(o,list):
        for v in o:w(v)
w(d);print('check:',E or 'no errors')
P
Q="--crf 11"; [ "$1" = draft ] && Q="-q draft"
rm -f build/picture.mp4 build/master.wav      # so a failed render can never pass off the last one as new
python "$S/mix.py" & MP=$!
(cd hf && "$HF_BIN" render . -o ../build/picture.mp4 -f 30 $Q -w 4 --quiet 2>&1 | grep -v 404 | tail -3) || true
wait $MP || { echo "SOUND FAILED: the reason is above. The picture is in build/picture.mp4"; exit 1; }
[ -s build/picture.mp4 ] || { echo "RENDER FAILED: no picture was made. Run: cd hf && \"\$HF_BIN\" render . -o ../build/picture.mp4 -f 30"; exit 1; }
if [ "$1" = draft ]; then
  ffmpeg -v error -y -i build/picture.mp4 -i build/master.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest build/draft.mp4 && echo build/draft.mp4
else python "$S/export.py"; fi

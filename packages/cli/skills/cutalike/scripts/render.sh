#!/bin/bash
# render.sh [draft|anyway] : composes, checks, renders the picture, builds sound, exports. Run from the working folder.
# It stops at the first thing that fails. A draft goes on past errors in the design, so they can be seen; `anyway` lets the
# final go past them too, once the draft shows they are meant.
set -e; S="$(cd "$(dirname "$0")" && pwd)"; source "$S/env.sh"
rm -f build/picture.mp4 build/master.wav build/check.json      # so a failed render can never pass off the last one as new
[ "$1" = draft ] || rm -rf build/new
python "$S/compose.py"
(cd hf && "$HF_BIN" check --json 2>../build/check.log > ../build/check.json) || true      # it fails on errors, which are read here
python - "$1" <<'P'
import json,sys
try:d=json.load(open('build/check.json'))
except Exception as e:raise SystemExit('CHECK FAILED: HyperFrames gave no result: '+str(e))
broken=[];design=[]
def w(o,part):
    if isinstance(o,dict):
        if o.get('severity')=='error':
            e=f"{o.get('code') or o.get('rule')}: {str(o.get('message'))[:200]}";a=design if part in('layout','motion','contrast','craft') else broken
            if e not in a:a.append(e)
        for k,v in o.items():w(v,part or k)
    elif isinstance(o,list):
        for v in o:w(v,part)
w(d,'')
if d.get('ok') is False and not broken+design:broken.append(str(d.get('error') or 'HyperFrames did not say why. Run: cd hf && "$HF_BIN" check')[:400])
print('check:',*(broken+design or ['no errors']),sep='\n  ' if broken+design else ' ')
if broken:raise SystemExit('CHECK FAILED: the picture would be wrong. Nothing was rendered')
if design and sys.argv[1]!='draft' and sys.argv[1]!='anyway':raise SystemExit('CHECK FAILED: nothing was rendered. Fix these, or look at a draft and run "render.sh anyway" if they are meant')
P
Q="--crf 11"; [ "$1" = draft ] && Q="-q draft"
python "$S/mix.py" & MP=$!
R=0; (cd hf && "$HF_BIN" render . -o ../build/picture.mp4 -f 30 $Q -w 4 --quiet) > build/render.log 2>&1 || R=$?
M=0; wait $MP || M=$?
[ $M = 0 ] || echo "SOUND FAILED: the reason is above"
[ $R = 0 ] || { grep -v 404 build/render.log | tail -12; echo "RENDER FAILED: the reason is above, and in build/render.log"; }
[ $M = 0 ] && [ $R = 0 ] || exit 1
if [ "$1" = draft ]; then python "$S/export.py" draft; else python "$S/export.py"; fi

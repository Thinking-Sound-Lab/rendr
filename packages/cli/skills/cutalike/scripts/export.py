"""export.py : picture + master -> build/new/'<name> - 9x16.mp4' and, when the picture is boxed, '<name> - 1x1.mp4'.
export.py draft : the same picture and sound as build/draft.mp4, to look at.
export.py deliver [anyway] : puts the new files in the working folder, over the last ones, once check.py has passed them. `anyway`: the user accepts what it found."""
import sys,glob,shutil
from reel import *
n=SPEC.get('name','Reel');how=sys.argv[1] if len(sys.argv)>1 else ''
if how not in('','draft','deliver'):raise SystemExit(__doc__)
if how=='deliver':
    new=sorted(glob.glob('build/new/*.mp4'))
    if not new:raise SystemExit('Nothing new to deliver. Run render.sh, or mix.py then export.py, first')
    try:
        with open('build/new/checked.json') as q:seen=json.load(q)
    except (OSError,ValueError):seen={}
    if seen.get('files')!=made(new):raise SystemExit("check.py hasn't checked these files. Run it and look at qa/ first")
    if seen['problems'] and 'anyway' not in sys.argv:raise SystemExit('Not delivered. check.py found:\n  '+'\n  '.join(seen['problems'])+'\nFix them, or run "export.py deliver anyway" if the user accepts them')
    for f in new:os.replace(f,os.path.basename(f));print(os.path.basename(f))
    for f in sorted(set(glob.glob(glob.escape(n)+' - *x*.mp4'))-set(map(os.path.basename,new))):print(f'{f} is still the earlier version: this one has no such shape')
    shutil.rmtree('build/new');raise SystemExit
k=frames('build/picture.mp4')
if k!=N:raise SystemExit(f'RENDER FAILED: build/picture.mp4 has {k} frames and the edit has {N}. Run render.sh again')
A=['-c:a','aac','-movflags','+faststart'];I=['ffmpeg','-v','error','-y','-i','build/picture.mp4','-i','build/master.wav','-map','0:v','-map','1:a']
if how=='draft':run([*I,'-c:v','copy',*A,'-b:a','192k','build/draft.mp4']);print('build/draft.mp4');raise SystemExit
T='build/new.part'      # becomes build/new only when every shape is there
for d in(T,'build/new'):shutil.rmtree(d,ignore_errors=True)
os.makedirs(T);A+=['-b:a','320k'];x,y,w,h=PIC
run([*I,'-c:v','copy',*A,f'{T}/{n} - 9x16.mp4'])
if [w,h]!=CANVAS:run([*I,'-vf',f'crop={w}:{h}:{x}:{y}',*X264,'-preset','slow','-crf','13',*A,f'{T}/{n} - 1x1.mp4'])
os.rename(T,'build/new');print(*sorted(glob.glob('build/new/*.mp4')),'Earlier exports are untouched. Run check.py, look at qa/, then: export.py deliver',sep='\n')

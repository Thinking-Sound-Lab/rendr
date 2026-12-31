"""media.py [shot ids...] : cut every shot in spec.json to exact-length, all-keyframe files in hf/assets."""
import sys,os,shutil
from concurrent.futures import ThreadPoolExecutor
from reel import *
from crt import crt
validate();only=sys.argv[1:]
G=SPEC.get('grade',"eq=contrast=1.06:saturation=1.06:gamma=1.07,curves=all='0/0 0.12/0.095 0.5/0.52 0.85/0.87 1/0.985',unsharp=5:5:.35,vignette=PI/9")
fs=[round(PIC[2]*2/3)*2,round(PIC[3]*2/3)*2]
def cut(s):
    a,b=s['at'];n=b-a;out=f"hf/assets/{s['id']}.mp4";raw=f"build/{s['id']}_raw.mp4"
    if s['type']=='page':
        d=s.get('page','page');run([os.environ['HF_BIN'],'render',os.path.abspath(d),'-o',os.path.abspath(raw),'-f',str(FPS),'--crf','10','-w','2','--quiet'],cwd='hf')
        c=s.get('crt',{'curve':.05,'fringe':.0016,'scan':.05});crt(raw,out,PIC[2],PIC[3],**c);return s['id']
    if s['type']=='face':
        f,ss,rate,play=path(SPEC['source']),src(a),RATE,n;vf=f"{s.get('crop',SPEC['crop'])},scale={fs[0]}:{fs[1]}:flags=lanczos,{G}"
    else:
        f,ss,rate,play=path(s['src']),s['from'],s.get('speed',1),s.get('play',n);vf=s['vf']
    tv=s['type']=='tv'
    run(['ffmpeg','-v','error','-y','-ss',f'{ss:.4f}','-t',f'{play/FPS*rate+.25:.3f}','-i',f,'-an','-vf',f'{"crop="+vf if s["type"]=="face" else vf},setpts=(PTS-STARTPTS)/{rate},fps={FPS},tpad=stop_mode=clone:stop_duration=4','-frames:v',str(n),'-threads','3',*X264,'-preset','fast','-crf','13','-g','1',raw if tv else out])
    if tv:crt(raw,out,1000,750,**s.get('crt',{}))
    return s['id']
todo=[s for s in SHOTS if not only or s['id'] in only]
first=[s for s in todo if s['type']!='page'];late=[s for s in todo if s['type']=='page']
with ThreadPoolExecutor(4) as ex:
    for r in ex.map(cut,first):print('ok',r)
for s in late:print('ok',cut(s))
for s in todo:
    k=run(['ffprobe','-v','error','-count_frames','-select_streams','v','-show_entries','stream=nb_read_frames','-of','csv=p=0',f"hf/assets/{s['id']}.mp4"]).strip().strip(',')
    if int(k)!=s['at'][1]-s['at'][0]:print('WRONG LENGTH',s['id'],k,'frames, wanted',s['at'][1]-s['at'][0])

"""Shared: loads ./spec.json (run every script from the reel's working folder)."""
import json,os,math,subprocess as sp
SPEC=json.load(open('spec.json')) if os.path.exists('spec.json') else {}
FPS=SPEC.get('fps',30);RATE=SPEC.get('rate',1.0)
SEG=[tuple(s) for s in SPEC.get('segments',[])]
ST=[0]
for _,n in SEG:ST.append(ST[-1]+n)
N=ST[-1]
CANVAS=SPEC.get('canvas',[1080,1920]);PIC=SPEC.get('picture',[0,420,1080,1080])
path=lambda p:os.path.expanduser(p)
SHOTS=SPEC.get('shots',[])
for i,s in enumerate(SHOTS):s.setdefault('id',f's{i}')
def src(f):
    """output frame -> second in the talking-head source"""
    for i,(s,n) in enumerate(SEG):
        if ST[i]<=f<ST[i+1]:return s+(f-ST[i])/FPS*RATE
    raise ValueError(f'frame {f} is outside the edit (0-{N-1})')
def validate():
    e=[];at=0
    for s in SHOTS:
        a,b=s['at']
        if a!=at:e.append(f"{s['id']}: starts at {a}, previous shot ended at {at} (gap or overlap = black or hidden frames)")
        if b<=a:e.append(f"{s['id']}: ends before it starts")
        if s['type']=='face' and a<N and next(j for j in range(len(SEG)) if ST[j]<=a<ST[j+1])!=next((j for j in range(len(SEG)) if ST[j]<b<=ST[j+1]),-1):
            e.append(f"{s['id']}: a face shot crosses a dialogue cut; split it at the cut or lips go out of sync")
        at=b
    if at!=N:e.append(f'shots end at {at}, dialogue ends at {N}')
    for t in SPEC.get('texts',[]):
        if t['end']>N:e.append(f'text ends at {t["end"]}, after the edit')
    if e:raise SystemExit('spec.json problems:\n  '+'\n  '.join(e))
def run(c,**k):
    r=sp.run(c,capture_output=True,text=True,**k)
    if r.returncode:raise SystemExit(' '.join(map(str,c))[:300]+'\n'+r.stderr[-800:])
    return r.stdout+r.stderr
def frames(f):
    k=run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',f]).strip().strip(',')
    return int(k) if k.isdigit() else 0
def made(files):
    """what tells one export from the next: check.py keeps it, and export.py delivers only the files it was kept for"""
    return {os.path.basename(f):[os.stat(f).st_size,os.stat(f).st_mtime_ns] for f in files}
X264=['-c:v','libx264','-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709']

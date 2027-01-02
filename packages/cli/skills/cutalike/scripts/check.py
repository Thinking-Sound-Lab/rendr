"""check.py [LANG] : proves the files in build/new are right (or the delivered ones, when nothing is new); writes stills to qa/. LANG re-transcribes their sound.
It exits with 1 when it finds a problem, and export.py delivers only what it has seen."""
import sys,re,cv2,numpy as np,glob
from reel import *
n=SPEC.get('name','Reel');bad=[];new=sorted(glob.glob('build/new/*.mp4'));files=new or sorted(glob.glob(glob.escape(n)+' - *x*.mp4'))
if not files:raise SystemExit('Nothing to check: run render.sh first')
for f in files:
    p=run(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_type,width,height,nb_read_frames,duration','-of','json',f]);p={s['codec_type']:s for s in json.loads(p)['streams']}
    if 'audio' not in p:bad.append(f+': no sound')
    if int(p['video']['nb_read_frames'])!=N:bad.append(f"{f}: {p['video']['nb_read_frames']} frames, wanted {N}")
    e=run(['ffmpeg','-hide_banner','-i',f,'-vf','freezedetect=n=0.0005:d=0.15,blackdetect=d=0.03:pix_th=0.03:pic_th=0.995','-af','ebur128=peak=true','-f','null','-'])
    i,k=re.findall(r'I:\s+(\S+) LUFS',e)[-1],re.findall(r'Peak:\s+(\S+) dBFS',e)[-1]
    print(f, f"{p['video']['width']}x{p['video']['height']} {p['video']['nb_read_frames']}f {i} LUFS peak {k}",'freeze',re.findall(r'freeze_start: (\S+)',e),'black',re.findall(r'black_start:(\S+)',e))
    if float(k)>-.8:bad.append(f+': peaks too hot')
for f in[f for k in('shots*','titles','opening') for f in glob.glob(f'qa/{k}.jpg')]:os.remove(f)      # an earlier edit's
look=next((f for f in files if f.endswith(' - 9x16.mp4')),files[0])      # the export itself: build/picture.mp4 and master.wav may be a later draft's
c=cv2.VideoCapture(look);fr={};want=set(range(7))
edges=[q for s in SHOTS for q in(s['at'][0],(s['at'][0]+s['at'][1])//2,s['at'][1]-1)];tx=[q for x in SPEC.get('texts',[]) for q in(max(w[0] for l in x['lines'] for w in l['words'])+6,x['end']-1)]
want|=set(edges)|set(tx);x,y,w,h=PIC;i=0
while True:
    k,f=c.read()
    if not k:break
    if i in want:
        q=cv2.resize(f[y:y+h,x:x+w],(420,round(420*h/w)),interpolation=cv2.INTER_AREA);cv2.putText(q,str(i),(8,26),0,.8,(0,0,0),5);cv2.putText(q,str(i),(8,26),0,.8,(0,255,255),2);fr[i]=q
    i+=1
def sheet(ix,name):
    t=[fr[j] for j in ix if j in fr]
    while len(t)%6:t.append(np.zeros_like(t[0]))
    cv2.imwrite(f'qa/{name}.jpg',np.vstack([np.hstack(t[j:j+6]) for j in range(0,len(t),6)]),[1,88])
for j in range(0,len(edges),24):sheet(edges[j:j+24],f'shots{j//24+1}')
if tx:sheet(tx,'titles')
sheet(range(6),'opening');print('look at qa/shots*.jpg (first, middle, last frame of every shot), qa/titles.jpg, qa/opening.jpg')
for x in SPEC.get('texts',[])[-1:]:
    d=(x['end']-max(w[0] for l in x['lines'] for w in l['words']))/FPS
    if d<1.8:bad.append(f'closing title is only fully on screen for {d:.1f}s; aim for 2')
if len(sys.argv)>1:
    import pathlib;print(run([sys.executable,str(pathlib.Path(__file__).parent/'transcribe.py'),look,'build/final_words.json',sys.argv[1],'--splits',','.join(f'{q/FPS:.2f}' for q in ST[1:-1]) or '0']).split('\nsilent')[0])
if new:
    with open('build/new/checked.json','w') as q:json.dump({'files':made(new),'problems':bad},q)
print('PROBLEMS:' if bad else 'no measured problems',*bad,sep='\n  ' if bad else ' ');sys.exit(bool(bad))

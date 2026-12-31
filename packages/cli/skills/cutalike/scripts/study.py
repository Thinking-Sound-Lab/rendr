"""study.py REF.mp4 OUTDIR : cuts, labelled contact sheets and sound profile of a reference video."""
import sys,os,cv2,json,glob,numpy as np,subprocess as sp,librosa,re
from scipy.signal import butter,sosfiltfilt
v,o=sys.argv[1:3];os.makedirs(o,exist_ok=True)
for f in [f'{o}/audio.wav',*(f for k in('opening','overview*','cuts*') for f in glob.glob(f'{glob.escape(o)}/{k}.jpg'))]:      # another reference's
    if os.path.exists(f):os.remove(f)
c=cv2.VideoCapture(v);fps=c.get(5);W,H=int(c.get(3)),int(c.get(4));fr=[];sm=[]
sw=300 if H>W else 420
while True:
    k,f=c.read()
    if not k:break
    fr.append(cv2.resize(f,(sw,round(sw*H/W/2)*2),interpolation=cv2.INTER_AREA));sm.append(cv2.resize(f,(48,48),interpolation=cv2.INTER_AREA).astype('f'))
n=len(fr);d=np.r_[0,[np.abs(sm[i]-sm[i-1]).mean() for i in range(1,n)]]
med=np.array([np.median(d[max(0,i-8):i+9]) for i in range(n)])
cuts=[i for i in range(1,n) if d[i]>14 and d[i]>4*med[i]+4 and d[i]==d[max(0,i-3):i+4].max()]
def sheet(ix,name,cols):
    t=[]
    for i in ix:
        f=fr[i].copy();cv2.putText(f,f'{i} {i/fps:.2f}s',(6,22),0,.6,(0,0,0),4);cv2.putText(f,f'{i} {i/fps:.2f}s',(6,22),0,.6,(0,255,255),1);t.append(f)
    while len(t)%cols:t.append(np.zeros_like(fr[0]))
    cv2.imwrite(f'{o}/{name}.jpg',np.vstack([np.hstack(t[i:i+cols]) for i in range(0,len(t),cols)]),[1,85])
sheet(range(min(12,n)),'opening',6)
step=max(1,round(fps/3));al=list(range(0,n,step))
for j in range(0,len(al),24):sheet(al[j:j+24],f'overview{j//24+1:02d}',8)
ed=[i for q in cuts for i in(q-1,q,min(n-1,q+2))]
for j in range(0,len(ed),24):sheet(ed[j:j+24],f'cuts{j//24+1:02d}',6)
L=np.diff([0]+cuts+[n])/fps
print(f'{W}x{H} {fps:.2f}fps {n} frames {n/fps:.2f}s | {len(cuts)} cuts, shot length median {np.median(L):.2f}s, range {L.min():.2f}-{L.max():.2f}')
print('cuts (frame):',cuts)
# black borders = the picture sits inside a frame
g=np.max([f.max(2) for f in fr[::max(1,n//40)]],0);r=np.where(np.median(g,1)>24)[0];q=np.where(np.median(g,0)>24)[0]
if len(r) and len(q):print('picture area in source px: x %d-%d, y %d-%d'%tuple(int(round(z*W/sw)) for z in(q[0],q[-1]+1,r[0],r[-1]+1)))
sp.run(['ffmpeg','-v','error','-y','-i',v,'-vn','-ac','2','-ar','48000',f'{o}/audio.wav'])
if os.path.exists(f'{o}/audio.wav'):
    e=sp.run(['ffmpeg','-hide_banner','-i',v,'-vn','-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr[-700:]
    print('loudness',re.findall(r'I:\s+(\S+) LUFS',e)[-1:],'peak',re.findall(r'Peak:\s+(\S+) dBFS',e)[-1:])
    y,sr=librosa.load(f'{o}/audio.wav',sr=24000);s=sosfiltfilt(butter(3,[25,100],btype='bandpass',fs=sr,output='sos'),y)
    q=[round(20*np.log10(np.sqrt((s[i:i+sr]**2).mean())+1e-6)) for i in range(0,len(s)-sr//2,sr)]
    print('bass level per second (shows where music drops in and out):',q)
    print('tempo guess',np.round(librosa.beat.beat_track(y=y,sr=sr)[0],1))
json.dump({'fps':fps,'frames':n,'cuts':cuts},open(f'{o}/study.json','w'))
print('sheets in',o,sorted(f for f in os.listdir(o) if f.endswith('.jpg')))

"""transcribe.py MEDIA OUT.json LANG [START END] : word times + silent gaps. LANG: hi, en ... or auto.
Hinglish: use hi (keeps the Hindi; English words come out in either script). Runs on this computer with faster-whisper,
which downloads its speech model the first time: `small` for English (about 0.5 GB), `large-v3-turbo` for the rest
(about 1.6 GB). REEL_WHISPER names another one, or a folder that has one."""
import sys,os,json,subprocess as sp,numpy as np,tempfile
from scipy.io import wavfile
cutat=[]
if '--splits' in sys.argv:                      # known safe places to split (e.g. dialogue cuts), for audio with music under it
    k=sys.argv.index('--splits');cutat=[float(x) for x in sys.argv[k+1].split(',')];del sys.argv[k:k+2]
m,out,lang=sys.argv[1:4];t=tempfile.mkdtemp()
wav=f'{t}/a.wav';sp.run(['ffmpeg','-v','error','-y','-i',m,'-vn','-ac','1','-ar','16000',wav],check=True)
y=wavfile.read(wav)[1].astype(float)/32768;D=len(y)/16000
a0,b0=(float(sys.argv[4]),float(sys.argv[5])) if len(sys.argv)>5 else (0,D);b0=min(b0,D)
h=160;e=20*np.log10(np.sqrt(np.convolve(y**2,np.ones(320)/320,'same')[::h])+1e-9);sp95=np.percentile(e,95);q=e<sp95-24
gaps=[];i=int(a0*100)
while i<min(len(q),int(b0*100)):
    if q[i]:
        j=i
        while j<len(q) and q[j]:j+=1
        if j-i>=5:gaps.append((round(i/100,2),round(j/100,2)))
        i=j
    else:i+=1
# split at silences: in long chunks the decoder is likelier to skip or repeat words, above all in Devanagari
sp_=[];a=a0
while b0-a>14:
    c=[(x,x) for x in cutat if a+4<x<a+14][-1:] or [g for g in gaps if a+6<(g[0]+g[1])/2<a+14];c=max(c,key=lambda g:g[1]-g[0]) if c else (a+13,a+13);x=(c[0]+c[1])/2;sp_.append((a,x));a=x
sp_.append((a,b0))
try:from faster_whisper import WhisperModel
except ImportError:raise SystemExit("faster-whisper isn't installed: source env.sh, which says how")
model=WhisperModel(os.environ.get('REEL_WHISPER') or ('small' if lang=='en' else 'large-v3-turbo'),compute_type='int8')
Y=y.astype(np.float32)
def go(spans):
    o=[]
    for a,b in spans:
        seg,_=model.transcribe(Y[int(a*16000):int(b*16000)],language=None if lang=='auto' else lang,word_timestamps=True,condition_on_previous_text=False)
        o.append([{'w':w.word.strip(),'s':round(a+float(w.start),2)} for g in seg for w in g.words or [] if w.word.strip()])
    return o
loop=lambda w:any(len({x['w'] for x in w[i:i+4]})==1 for i in range(len(w)-3))      # the decoder sometimes gets stuck on one word
def hole(k,w):
    """a stretch of 3 s or more with sound but no words: the decoder skipped it"""
    p=[k[0]]+[x['s'] for x in w]+[k[1]]
    return any(b-a>3 and (~q[int(a*100):int(b*100)]).mean()>.5 for a,b in zip(p,p[1:]))
R=dict(zip(sp_,go(sp_)))
for _ in range(3):
    bad=[k for k,w in R.items() if (loop(w) or hole(k,w)) and k[1]-k[0]>2.5]
    if not bad:break
    new=[]
    for a,b in bad:
        o=[x for x in cutat+[(g[0]+g[1])/2 for g in gaps] if a+1<x<b-1];x=min(o,key=lambda z:abs(z-(a+b)/2)) if o else (a+b)/2;new+=[(a,x),(x,b)];del R[(a,b)]
    R.update(zip(new,go(new)))
for k,w in R.items():
    if loop(w) or hole(k,w):print(f'UNRELIABLE between {k[0]:.1f} and {k[1]:.1f}s (decoder looped or skipped speech): check that part another way')
W=[x for k in sorted(R) for x in R[k]]
json.dump({'words':W,'gaps':gaps},open(out,'w'),ensure_ascii=False,indent=0)
print(' '.join(f"{w['w']}@{w['s']:.2f}" for w in W));print('\nsilent gaps (cut inside these):',' '.join(f'{a}-{b}' for a,b in gaps))

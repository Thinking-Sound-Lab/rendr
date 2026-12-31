"""mix.py : voice + music + effects from spec.json -> build/master.wav (and voice/music/fx stems)."""
import sys,re
from reel import *
import numpy as np
from scipy.signal import butter,sosfilt,sosfiltfilt
from scipy.io.wavfile import write
S=48000;L=N*S//FPS;rng=np.random.default_rng(7);pi=2*np.pi
T=lambda d:np.arange(round(d*S))/S
F=lambda f:f/FPS
bp=lambda y,a,b,o=2:sosfilt(butter(o,[a,b],fs=S,btype='bandpass',output='sos'),y)
db=lambda y:10*np.log10((y**2).mean()+1e-12)
phone=lambda y:sosfiltfilt(butter(3,[250,8000],fs=S,btype='bandpass',output='sos'),y)     # what a phone speaker really plays
def noise(t,a,b):
    y=bp(rng.normal(size=len(t)),a,b);return y/y.std()
def add(d,s,y,pan=0):
    k=int(s*S);e=min(k+len(y),L)
    if e>max(0,k):d[max(0,k):e]+=y[max(0,-k):e-k,None]*np.array([np.sqrt(1-pan),np.sqrt(1+pan)])
def rd(f,ch,af=None,ss=None,d=None):
    c=['ffmpeg','-v','error']+(['-ss',str(ss),'-t',str(d)] if ss is not None else [])+['-i',f,'-vn']+(['-af',af] if af else [])+['-f','f32le','-ac',str(ch),'-ar',str(S),'-']
    r=sp.run(c,capture_output=True)
    if not len(r.stdout):raise SystemExit(f'no audio from {f}: {r.stderr.decode()[-400:]}')
    y=np.frombuffer(r.stdout,np.float32).astype(float);return y.reshape(-1,ch) if ch>1 else y
# ---- voice: same cuts as the picture, tiny fades so joins don't click
V=np.zeros(L);mic=path(SPEC.get('mic') or SPEC['source'])
if not sp.run(['ffprobe','-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',mic],capture_output=True,text=True).stdout.strip():raise SystemExit(f'{mic} has no sound. Give the recording that has the voice as "mic" in spec.json')
# Decoded once for each recording, because seeking in the decoded one is sample-exact and in AAC it isn't. build/mic.json says which recording it is.
z=os.stat(mic);which=[os.path.realpath(mic),z.st_size,z.st_mtime_ns]
try:
    with open('build/mic.json') as q:same=json.load(q)==which and os.path.exists('build/mic.wav')
except (OSError,ValueError):same=False
if not same:
    if os.path.exists('build/mic.json'):os.remove('build/mic.json')
    run(['ffmpeg','-v','error','-y','-i',mic,'-vn','-ac','1','-ar',str(S),'-c:a','pcm_f32le','build/mic.wav'])
    with open('build/mic.json','w') as q:json.dump(which,q)
VF=SPEC.get('voice_filter','highpass=f=75,afftdn=nr=8:nf=-62,atempo={rate},equalizer=f=240:t=q:w=1:g=-1.5,equalizer=f=3600:t=q:w=.9:g=2,deesser=i=.25,acompressor=threshold=-24dB:ratio=3:attack=6:release=120:makeup=4dB').replace('{rate}',str(RATE))
for (s,n),o in zip(SEG,ST):
    y=rd('build/mic.wav',1,VF,s,n/FPS*RATE)[:n*S//FPS].copy();f=int(.008*S);y[:f]*=np.linspace(0,1,f);y[-f*3:]*=np.linspace(1,0,f*3);k=o*S//FPS;V[k:k+len(y)]+=y
V/=np.sqrt(np.mean(V[abs(V)>.02*abs(V).max()]**2));V=np.tanh(V*.155*1.25)/1.25
# ---- music
M=np.zeros((L,2));m=SPEC.get('music') or {}
if m.get('file'):
    from music import fit
    R=fit(rd(path(m['file']),2),L,S,m,FPS)
    env=np.sqrt(sosfiltfilt(butter(1,3.5,fs=S,output='sos'),V**2).clip(0));k=np.clip(env/.11,0,1)[:,None]
    lo=sosfiltfilt(butter(1,140,fs=S,output='sos'),R,axis=0);trim=10**(-m.get('bass_trim_db',5)/20)
    M=(R-lo)*(1-.22*k)+trim*lo*(1-.08*k)
    M*=10**((db(phone(V))-m.get('under_voice_db',10)-db(phone(M.mean(1))))/20)
# ---- effects: [name, frame, {options}]
X=np.zeros((L,2))
def whoosh(f,d=.42,g=.05,pan=0,lo=300,hi=4200,pk=.75):
    t=T(d);add(X,F(f)-d*pk,g*noise(t,lo,hi)*np.where(t<d*pk,(t/(d*pk))**2.4,np.exp(-(t-d*pk)*26)),pan)
def boom(f,g=.16,f0=46,dec=5):
    t=T(1.1);add(X,F(f),g*np.sin(pi*(f0*t+3.2*(1-np.exp(-28*t))))*np.exp(-dec*t))
def click(f,g=.06,hf=2600):
    t=T(.05);add(X,F(f),g*(noise(t,1200,8000)*np.exp(-t*190)*.6+np.sin(pi*hf*t)*np.exp(-t*160)*.6))
def shutter(f):
    for o,g in((0,.10),(.062,.08)):
        t=T(.07);add(X,F(f)+o,g*noise(t,900,9000)*np.exp(-t*75)+g*.8*np.sin(pi*310*t)*np.exp(-t*80))
def pop(f,g=.05):
    t=T(.16);add(X,F(f),g*np.sin(pi*(520*t+16*(1-np.exp(-t*30))))*np.exp(-t*26)*np.minimum(1,t/.003))
def zap(f,g=.085):
    t=T(.26);add(X,F(f),g*noise(t,1500,11000)*np.exp(-t*19)*(.55+.45*np.sign(np.sin(pi*61*t))));boom(f,.24,48,4.4)
def pen(f,d=.62):
    t=T(d);add(X,F(f),.016*noise(t,1800,5200)*(.5+.5*np.sin(pi*11*t)**2)*np.sin(np.pi*t/t[-1]),.25)
def chime(f,notes=(83,90,95),g=.03):
    for i,n in enumerate(notes):
        t=T(.8);add(X,F(f+i*2),g*np.sin(pi*440*2**((n-69)/12)*t)*np.exp(-7*t)*np.minimum(1,t/.002),.2*i-.2)
def static(f,n=30):
    t=T(n/FPS);h=.010*noise(t,2500,12000)+.006*np.sin(pi*100*t)+.0035*np.sin(pi*7800*t);h*=np.minimum(1,t/.01)*np.clip((t[-1]-t)/.04,0,1);q=min(3000,len(h));h[:q]*=np.linspace(7,1,q);add(X,F(f),h);click(f,.09,900)
def sweep(f,d=1.5):
    t=T(d);add(X,F(f),.007*noise(t,3000,7000)*np.sin(np.pi*t/t[-1])*(.7+.3*np.sign(np.sin(pi*15*t))))
def riser(f,d=1.0,g=.035):
    t=T(d);add(X,F(f)-d,g*noise(t,600,7000)*(t/d)**3)
KIND=dict(whoosh=whoosh,boom=boom,click=click,shutter=shutter,pop=pop,zap=zap,pen=pen,chime=chime,static=static,sweep=sweep,riser=riser)
for c in SPEC.get('sfx',[]):
    if c[0] not in KIND:raise SystemExit(f'unknown effect {c[0]}; use one of {sorted(KIND)}')
    KIND[c[0]](c[1],**(c[2] if len(c)>2 else {}))
tt=np.arange(L)/S;fade=np.clip(np.minimum(tt/.02,(L/S-tt)/.45),0,1)[:,None]
P={'voice':np.c_[V,V]*fade,'music':M*fade,'fx':X*fade}
for n,y in P.items():write(f'build/{n}.wav',S,y.astype(np.float32))
write('build/mix.wav',S,sum(P.values()).astype(np.float32))
lufs=lambda f:float(re.findall(r'I:\s+(-?[\d.]+) LUFS',run(['ffmpeg','-hide_banner','-i',f,'-af','ebur128','-f','null','-']))[-1])
g=SPEC.get('lufs',-14.2)-lufs('build/mix.wav')
run(['ffmpeg','-v','error','-y','-i','build/mix.wav','-af',f'volume={g:.2f}dB,aresample=192000,alimiter=limit=0.80:attack=3:release=70:level=disabled,aresample=48000','-c:a','pcm_s24le','build/master.wav'])
print('master',lufs('build/master.wav'),'LUFS | phone-band level: voice %.1f  music %.1f  effects %.1f dB'%(db(phone(V)),db(phone(M.mean(1))),db(phone(X.mean(1)))))

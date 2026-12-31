"""Fits a track to the edit. `music.py TRACK` prints its structure (bass in/out, key, tempo)."""
import numpy as np
from scipy.signal import butter,sosfiltfilt
BP=lambda y,a,b,S:sosfiltfilt(butter(3,[a,b],btype='bandpass',fs=S,output='sos'),y)
def bass(x,S):
    s=BP(x,25,100,S);w=S//10;e=np.sqrt([(s[i:i+w]**2).mean() for i in range(0,len(s)-w,w)]);on=e>.12*np.percentile(e,97)
    ok=[i for i in range(len(on)) if on[max(0,i-30):i+1].mean()>.35 and on[i]]          # ignore stray blips in a quiet ending
    st=[i for i in range(len(on)) if on[i] and on[i:i+30].mean()>.35]
    return (st[0]/10,(ok[-1]+1)/10) if ok and st else (None,None)
def fit(m,L,S,o,FPS=30):
    """o: start (s into the track), outro_at (output frame where the bass should be gone), bass_out (override, s)"""
    m=m[int(o.get('start',0)*S):];x=m.mean(1);f=int(.045*S);g=np.linspace(0,1,f)[:,None]*np.pi/2
    out=o.get('bass_out');out=out-o.get('start',0) if out else bass(x,S)[1]
    if o.get('outro_at') is None or out is None:
        if len(m)<L:raise SystemExit(f'track is {len(m)/S:.1f}s, edit is {L/S:.1f}s: pick another start or a longer track')
        return m[:L].copy()
    at=o['outro_at']/FPS;want=out-at
    # jump a musical distance: slide the 2 s before the splice along the track and take the best rhythmic match near it
    y=BP(x,300,9000,S);a=y[int((at-2)*S):int(at*S)];w0=int((at-2+want-1)*S);e=lambda q:np.sqrt(np.convolve(q**2,np.ones(480)/480,'same'))[::24]
    if w0<0:raise SystemExit('the track ends its bass before the edit needs it; set music.start lower or drop outro_at')
    A=e(a);B=e(y[w0:w0+len(a)+2*S]);A=(A-A.mean())/A.std()
    r=np.array([np.dot(A,(q-q.mean())/q.std())/len(A) for q in(B[i:i+len(A)] for i in range(len(B)-len(A)))])
    i=int((r-.10*np.abs(np.arange(len(r))*24/S-1)).argmax());J=want-1+i*24/S
    cut=min(at,out-J-.12);c=int(cut*S);z=np.zeros((L,2));z[:c+f]=m[:c+f];z[c:c+f]*=np.cos(g)
    t=m[c+int(J*S):][:L-c].copy();t[:f]*=np.sin(g);z[c:c+len(t)]+=t
    print(f'music: joins at {cut:.2f}s, jumping {J:.2f}s ahead (match {r[i]:.2f}; under 0.5 is worth a listen)')
    if len(t)<L-c:print(f'  WARNING: track runs out {(L-c-len(t))/S:.1f}s before the end')
    return z
if __name__=='__main__':
    import sys,librosa
    y,sr=librosa.load(sys.argv[1],sr=24000,mono=True);C=librosa.feature.chroma_cqt(y=y,sr=sr).mean(1)
    print('length %.1fs'%(len(y)/sr),'bass in/out',bass(y,sr),'tempo guess',np.round(librosa.beat.beat_track(y=y,sr=sr)[0],1),'strongest notes',[n for n,_ in sorted(zip('C C# D D# E F F# G G# A A# B'.split(),C),key=lambda q:-q[1])][:4])

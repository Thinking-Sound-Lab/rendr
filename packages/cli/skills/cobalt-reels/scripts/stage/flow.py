# Camera-speed check: p85 optical flow per 1/30 s, scaled to a 720-wide frame (the units used for the reference).
import cv2,sys,numpy as np
def curve(path,step=2,h=None):
    v=cv2.VideoCapture(path);p=None;out=[];i=0
    while True:
        ok,im=v.read()
        if not ok:break
        if i%step==0:
            g=cv2.cvtColor(cv2.resize(im,(240,round(240*im.shape[0]/im.shape[1]))),cv2.COLOR_BGR2GRAY)
            if p is not None:
                f=cv2.calcOpticalFlowFarneback(p,g,None,.5,4,25,4,7,1.5,0);out.append(float(np.percentile(np.linalg.norm(f,axis=2),85))*3)
            p=g
        i+=1
    return np.array(out)
for n in sys.argv[1:]:
    c=curve(f'build/prev/{n}.mp4');j=np.abs(np.diff(c));print(n,'peak',c.max().round(1),'min',c.min().round(2),'max frame-to-frame change',j.max().round(1),'@',int(j.argmax()));print(' '.join(str(int(round(x))) for x in c))

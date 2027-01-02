"""crt(src,dst,...) : glass curvature, colour fringe and scan lines."""
import cv2,numpy as np,subprocess as sp
from reel import X264
def crt(src,dst,w,h,curve=.09,fringe=.003,scan=.30):
    r=sp.Popen(['ffmpeg','-v','error','-i',src,'-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-'],stdout=sp.PIPE)
    o=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r','30','-i','-','-vf','scale=out_color_matrix=bt709',*X264,'-crf','12','-g','1',dst],stdin=sp.PIPE)
    X,Y=np.meshgrid(np.linspace(-1,1,w,dtype='f'),np.linspace(-1,1,h,dtype='f'));R=X*X+Y*Y;m=[]
    for c in(1+fringe,1,1-fringe):
        f=(1+curve*R)/(1+curve*.55)*c;m.append((((X*f+1)*(w-1)/2).astype('f'),((Y*f+1)*(h-1)/2).astype('f')))
    y=np.arange(h)[:,None,None];x=np.arange(w)[None,:,None]
    S=(1-scan*(.5+.5*np.cos(2*np.pi*y/5.)))*(1-scan*.45*(.5+.5*np.cos(2*np.pi*x/5.)))*(1+scan*.62)*(1-.16*np.clip(R-.5,0,2))[...,None];n=0
    while True:
        b=r.stdout.read(w*h*3)
        if len(b)<w*h*3:break
        a=np.frombuffer(b,np.uint8).reshape(h,w,3);a=np.dstack([cv2.remap(a[...,i],*m[i],cv2.INTER_CUBIC,borderValue=0) for i in range(3)]).astype('f')
        o.stdin.write(np.clip((a*.93+cv2.GaussianBlur(a,(0,0),9)*.17)*S*(1+.012*np.sin(n*2.1)),0,255).astype(np.uint8).tobytes());n+=1
    o.stdin.close();o.wait();return n

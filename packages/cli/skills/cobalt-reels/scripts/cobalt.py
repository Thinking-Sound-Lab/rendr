"""Typography, gradient, chapter and card primitives. Coordinates are in a 1080-wide frame."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageFilter,ImageOps
from functools import lru_cache
from math import pi,sin,cos
import os,numpy as np,cv2
cv2.setNumThreads(2)
fontfile=os.getenv('COBALT_FONT',str(Path(__file__).resolve().parents[1]/'assets'/'inter.ttf'))
def sat(x):return max(0,min(x,1))
def ease(x):
 t=sat(x);return t*t*(3-2*t)
def out(x):return 1-(1-sat(x))**4
def lerp(a,b,p):return a+(b-a)*p
def spring(x):
 x=sat(x)-1;return 1+2.2*x**3+1.2*x*x
@lru_cache(150)
def font(s,w=570,op=25):
 f=ImageFont.truetype(fontfile,s)
 f.set_variation_by_axes([op,w])
 return f
def txt(im,x,y,s,size,w=570,col='white',align='m',maxw=0):
 f=font(size,w)
 while maxw and f.getlength(s)>maxw:
  size-=1;f=font(size,w)
 # Optical center of the capitals rather than the descenders
 ImageDraw.Draw(im).text((round(x),round(y+(f.getbbox('H')[3]-f.getbbox('H')[1])/2)),s,fill=col,font=f,anchor=align+'s')
def rect(im,x,y,w,h,r,fill,stroke=None,lw=1):
 ImageDraw.Draw(im).rounded_rectangle((int(x),int(y),int(x+w-1),int(y+h-1)),int(r),fill=fill,outline=stroke,width=lw)
def line(im,pts,color,w):
 ImageDraw.Draw(im).line(pts,fill=color,width=w,joint='curve')
def place(im,img,x,y):
 pos=(round(x-img.width/2),round(y-img.height/2))
 if img.mode=='RGBA':
  if im.mode=='RGBA':im.alpha_composite(img,pos)
  else:im.paste(img,pos,img)
 else:im.paste(img,pos)
def scale(im,w,h=None):
 if not h:h=round(w*im.height/im.width)
 return im.resize((max(1,round(w)),max(1,round(h))),Image.Resampling.BICUBIC)
def layer(im,img,x,y,w=None,angle=0,alpha=1):
 if alpha<=0 or (w!=None and w<1):return
 if w:img=scale(img,w)
 if angle:img=img.rotate(angle,Image.Resampling.BICUBIC,expand=True)
 if alpha<1:
  img=img.convert('RGBA')
  img.putalpha(img.getchannel('A').point(lambda k:k*max(0,alpha)))
 place(im,img,x,y)
def crop(im,w,h,x=.5,y=.5):
 return ImageOps.fit(im,(int(w),int(h)),centering=(x,y),method=Image.Resampling.LANCZOS)
@lru_cache(80)
def mask(w,h,r):
 a=Image.new('L',(w*2,h*2))
 rect(a,0,0,w*2,h*2,r*2,255)
 return a.resize((w,h),Image.Resampling.LANCZOS)
def rounded(im,r):
 p=im.convert('RGBA');p.putalpha(mask(*im.size,r));return p
def shadow(im,pad=50,strength=145,dy=17,sigma=18,color=(3,9,42)):
 canvas=Image.new('RGBA',(im.width+pad*2,im.height+pad*2))
 m=Image.new('L',canvas.size)
 m.paste(im.getchannel('A'),(pad,pad+dy))
 m=m.filter(ImageFilter.GaussianBlur(sigma)).point(lambda p:p*strength/255)
 canvas.paste((*color,255),(0,0,*canvas.size),m)
 canvas.alpha_composite(im,(pad,pad));return canvas
@lru_cache(4)
def field(h):
 y,x=np.mgrid[0:h:4,0:1080:4].astype('f')
 z=y/1920
 glow=np.exp(-((x-558)/406)**2-((y-535)/1230)**2)
 c=np.stack([20-7*z+7*glow,56-26*z+16*glow,182-94*z+18*glow],-1)
 c=cv2.resize(c,(1080,h),interpolation=cv2.INTER_CUBIC)
 c+=np.random.default_rng(234).normal(0,1.3,(h,1080,1)).astype('f')
 return Image.fromarray(np.uint8(np.clip(c,0,255)))
def blue(h=960):return field(h).copy()
@lru_cache(25)
def numeral(num):
 f=font(930,538,24);bb=f.getbbox(str(num))
 m=Image.new('L',(bb[2]-bb[0],bb[3]-bb[1]))
 ImageDraw.Draw(m).text((-bb[0],-bb[1]),str(num),fill=255,font=f)
 m=m.crop(m.getbbox());m=scale(m,round(700*m.width/m.height),700)
 c=Image.new('RGBA',m.size,'white');c.putalpha(m)
 return shadow(c,78,88,0,25,(175,209,255))
@lru_cache(80)
def label(title,sz=149):
 f=font(sz,510)
 while f.getlength(title)>874:
  sz-=2;f=font(sz,510)
 c=Image.new('RGBA',(int(f.getlength(title))+15,sz*2))
 txt(c,c.width/2,c.height/2,title,sz,510)
 return shadow(c,30,64,1,10,(168,198,255))
def chapter(num,title,frame,frames,fps=30):
 """Measured on the reference: both left edges at 124 px, number rises 67 px and settles over about 1.3 s, no sideways drift."""
 im=blue(1920);n=numeral(num);s=label(title);t=frame/fps
 y=396+67.5*2.718281828**(-3.1*t)
 place(im,n,124+n.width/2-78,y+n.height/2-78)
 k=ease((t-min(.33,.2*frames/fps))/.35)
 if k>0:
  w=s.width;x=np.arange(w);e=k*(w+190);m=np.clip((e-x)/190,0,1)
  a=Image.fromarray(np.uint8(np.asarray(s.getchannel('A'))*m[None]));r=s.copy();r.putalpha(a)
  im.paste(r,(124+9-37,round(y+794-s.height/2)),r)
 return im
def subtitle(s,factor=1):
 f=font(46*factor,650,21)
 assert f.getlength(s)<=974*factor,s
 w=round((f.getlength(s)+20*factor)/2)*2
 a=Image.new('RGBA',(w,56*factor));rect(a,0,0,w,a.height,5*factor,(6,7,10,120))
 txt(a,w/2,28*factor,s,46*factor,650)
 return a
if __name__=='__main__':
 import sys
 chapter(sys.argv[1],sys.argv[2],17,36).save(sys.argv[3])

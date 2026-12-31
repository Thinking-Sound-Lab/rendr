"""export.py : picture + master -> '<name> - 9x16.mp4' and, when the picture is boxed, '<name> - 1x1.mp4'."""
from reel import *
n=SPEC.get('name','Reel');A=['-c:a','aac','-b:a','320k','-movflags','+faststart'];I=['ffmpeg','-v','error','-y','-i','build/picture.mp4','-i','build/master.wav','-map','0:v','-map','1:a']
run([*I,'-c:v','copy',*A,f'{n} - 9x16.mp4']);print(f'{n} - 9x16.mp4')
x,y,w,h=PIC
if [w,h]!=CANVAS:run([*I,'-vf',f'crop={w}:{h}:{x}:{y}',*X264,'-preset','slow','-crf','13',*A,f'{n} - 1x1.mp4']);print(f'{n} - 1x1.mp4')

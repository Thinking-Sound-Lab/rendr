"""compose.py : spec.json + style.css -> hf/index.html (HyperFrames)."""
from reel import *
from html import escape
validate()
t=lambda f:max(0,math.floor(f/FPS*1e5)/1e5);D=lambda a,b:round((b-a)/FPS,5)
html=[];js=[];J=json.dumps
def vid(s):
    a,b=s['at'];return f'<video id="v_{s["id"]}" class="clip" src="assets/{s["id"]}.mp4" muted playsinline data-start="{t(a)}" data-duration="{math.floor((b-a)/FPS*1e5)/1e5}" data-track-index="0"></video>'
def show(q,a,b):
    if a>0:js.append(f"tl.set('{q}',{{opacity:0}},0);tl.set('{q}',{{opacity:1}},{t(a)});")
    if b<N:js.append(f"tl.set('{q}',{{opacity:0}},{t(b)});")
def cam(q,keys):
    """keys: [[frame,{props}],[frame,{props},ease],...]"""
    for i in range(1,len(keys)):
        a,b=keys[i-1],keys[i];ease=b[2] if len(b)>2 else 'none';p={**b[1],'duration':D(a[0],b[0]),'ease':ease}
        js.append(f"tl.fromTo('{q}',{J(a[1])},{J(p)},{t(a[0])});" if i==1 else f"tl.to('{q}',{J(p)},{t(a[0])});")
for i,s in enumerate(SHOTS):
    a,b=s['at'];d=s['id'];k=s.get('cam') or [[a,{'scale':s.get('zoom',[1,1.06])[0]}],[b,{'scale':s.get('zoom',[1,1.06])[1]}]]
    og=f' style="transform-origin:{s["origin"]}"' if 'origin' in s else ''
    if s['type']=='panel':
        w,h=s.get('size',[1480,553]);wall=s.get('wall','wall.jpg')
        html.append(f'<div class="shot panel" id="p_{d}"><div class="wall" id="wl_{d}" style="background-image:url(assets/{wall})"></div><div class="cam" id="{d}" style="width:{w}px;height:{h}px;top:{s.get("top",150)}px"><div class="card">{vid(s)}</div></div></div>')
        show(f'#p_{d}',a,b);cam(f'#wl_{d}',[[a,{'scale':1.05,'x':0}],[b,{'scale':1.15,'x':-46}]]);cam(f'#{d}',k)
    elif s['type']=='tv':
        html.append(f'<div class="shot tv" id="p_{d}"><div class="tvc" id="{d}"><div class="tvsh"></div><div class="set"><div class="bez"><div class="scr">{vid(s)}<div class="gl"></div></div></div><div class="strip"></div><i class="k1"></i><i class="slots"></i><i class="k2"></i><i class="k3"></i></div></div></div>')
        show(f'#p_{d}',a,b);cam(f'#{d}',k)
    else:
        v=f'<div class="shot {s["type"]}" id="{d}"{og}>{vid(s)}</div>'
        if i==0 and SPEC.get('opening')=='flash':
            v=f'<div id="fx">{v}</div>'
            for f,(fl,y,z) in enumerate([("contrast(4.5) saturate(3.2) brightness(1.15) url(#vb1)",-34,1.09),("invert(1) contrast(2.6) brightness(2.1) url(#vb2)",-26,1.075),("contrast(2.4) brightness(3.0) url(#vb2)",-19,1.06),("brightness(1.12) url(#vb1)",-12,1.04),("url(#vb0)",-6,1.02),("none",-2,1.007),("none",0,1)]):
                js.append(f"tl.set('#fx',{{filter:'{fl}',y:{y},scale:{z}}},{t(f)});")
        html.append(v);cam(f'#{d}',k) if s['type']!='page' or 'cam' in s or 'zoom' in s else None
for i,f in enumerate(SPEC.get('flashes',[])):
    html.append(f'<div class="shot flash" id="fl{i}"></div>');js.append(f"tl.fromTo('#fl{i}',{{opacity:0}},{{opacity:.92,duration:.034,ease:'none'}},{t(f)});tl.to('#fl{i}',{{opacity:0,duration:.24,ease:'power2.out'}},{t(f+1.2)});")
tx=[]
for i,x in enumerate(SPEC.get('texts',[])):
    m=x.get('mode','diff');f0=min(w[0] for l in x['lines'] for w in l['words']);h=''
    for a,l in enumerate(x['lines']):
        h+=f'<div class="ln {l["style"]}" style="font-size:{l["size"]}px">'+' '.join(f'<span class="w" id="t{i}_{a}{c}">{escape(w)}</span>' for c,(_,w) in enumerate(l['words']))+'</div>'
        for c,(f,_) in enumerate(l['words']):js.append(f"tl.fromTo('#t{i}_{a}{c}',{{opacity:0,y:13}},{{opacity:1,y:0,duration:.19,ease:'power2.out'}},{t(f-1)});")
    tx.append(f'<div class="tx {m}" id="t{i}">{h}</div>');show(f'#t{i}',f0-2,x['end'])
    dm=x.get('dim',[f0-2,x['end'],1 if m=='diff' else .62])     # soft dark floor so type stays readable on busy footage
    if dm:
        html.append(f'<div class="shot dim" id="d{i}"></div>');js.append(f"tl.fromTo('#d{i}',{{opacity:0}},{{opacity:{dm[2]},duration:.3,ease:'sine.out'}},{t(dm[0])});")
        if dm[1] and dm[1]<N:js.append(f"tl.set('#d{i}',{{opacity:0}},{t(dm[1])});")
x,y,w,h=PIC;v=f':root{{--w:{w}px;--h:{h}px}}#root{{width:{CANVAS[0]}px;height:{CANVAS[1]}px}}#sq{{left:{x}px;top:{y}px;width:{w}px;height:{h}px}}.tx{{bottom:{SPEC.get("text_bottom",62)}px}}'
open('hf/index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><title>reel</title><script src="assets/gsap.min.js"></script><style>{open('style.css').read()}{v}</style></head><body>
<svg width="0" height="0" style="position:absolute"><filter id="vb0"><feGaussianBlur stdDeviation="0 3"/></filter><filter id="vb1"><feGaussianBlur stdDeviation="1 9"/></filter><filter id="vb2"><feGaussianBlur stdDeviation="2 14"/></filter></svg>
<div id="root" data-composition-id="main" data-start="0" data-duration="{N/FPS:.5f}" data-width="{CANVAS[0]}" data-height="{CANVAS[1]}"><div id="sq">{"".join(html)}{"".join(tx)}</div></div>
<script>const tl=gsap.timeline({{paused:true}});
{chr(10).join(js)}
window.__timelines={{main:tl}};</script></body></html>''')
print(f'{N} frames, {N/FPS:.2f}s, {len(SHOTS)} shots, {len(tx)} titles -> hf/index.html')

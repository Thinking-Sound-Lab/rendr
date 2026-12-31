// 3D card stage. 1 world unit = 1 px of a 1080-wide frame on the z=0 plane at zoom 1.
// Every output frame averages many sub-samples of time, lens position and pixel position,
// which gives real motion blur, depth of field and antialiasing together.
import * as THREE from './vendor/three.module.min.js';
THREE.ColorManagement.enabled=false;
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const lerp=(a,b,k)=>a+(b-a)*k;
// Bell-shaped velocity, peak at 40 percent of the move. Fitted to the reference's camera.
export const S=x=>{x=clamp(x);const y=1-x;return 20*x**3*y**3+15*x**4*y**2+6*x**5*y+x**6};
export const mv=(t,a,d)=>S((t-a)/d);
export const out=(t,a,d)=>1-(1-clamp((t-a)/d))**4;
// Overlapping moves: start value, then [start, duration, new value]. Velocity stays continuous.
export const track=(t,v,ms)=>{let p=v,r=v;for(const [a,d,n] of ms){r+=(n-p)*(.90*mv(t,a,d)+.10*tail((t-a)/(d*3)));p=n}return r};
// The last tenth of every camera move is spread over a long glide, so a hold never freezes.
const tail=x=>{x=clamp(x);return 1-(1-x)*(1-x)};
// Slow linear push that fades in from frame a.
export const push=(t,a,rate,ramp=24)=>{rate*=1.6;const x=t-a;return x<=0?0:x<ramp?rate*x*x/(2*ramp):rate*(x-ramp/2)};
// A push that belongs to one hold: it releases into the next camera move, starting at frame b.
export const hold=(t,a,b,rate,d=54)=>push(t,a,rate)*(1-mv(t,b,d));
export const D=2000;
const RAD=Math.PI/180;

const vert=`varying vec2 vP;varying float vD;uniform vec2 size;uniform float pad;
void main(){vP=position.xy*(size+2.*pad);vec4 m=modelViewMatrix*vec4(vP,0.,1.);vD=-m.z;gl_Position=projectionMatrix*m;}`;
const frag=`precision highp float;varying vec2 vP;varying float vD;
uniform sampler2D map;uniform sampler2D backdrop;uniform vec2 res;uniform vec2 size;uniform vec4 uvr;uniform vec2 jit;
uniform float mode,hasMap,radius,squircle,opacity,blur,F,ap,dpr,sheen,sheenAmt,strokeW,soft,bare,dim,dof;
uniform vec4 fillA,fillB,stroke;
float sdf(vec2 p,vec2 h){
 if(squircle>.5){vec2 q=abs(p)/h;float n=4.6;float f=pow(pow(q.x,n)+pow(q.y,n),1./n);return (f-1.)*min(h.x,h.y);}
 vec2 q=abs(p)-h+radius;return length(max(q,0.))+min(max(q.x,q.y),0.)-radius;}
void main(){
 vec2 h=size*.5;float coc=dof*ap*abs(vD-F)/vD*(${D}.0/F);
 float px=vD/${D}.0;                    // world units per 1080-frame pixel here
 float sp=coc*.24+blur*.24;
 vec2 p=vP+jit*blur*px;
 float d=sdf(p,h);
 if(mode>1.5){float a=opacity*(1.-smoothstep(-soft,soft,d));a*=a>0.?1.:0.;gl_FragColor=vec4(fillA.rgb*a*fillA.a,a*fillA.a);return;}
 float w=(.5/dpr+sp)*px;float shape=bare>.5?1.:1.-smoothstep(-w,w,d);
 if(shape*opacity<=.0005)discard;
 vec2 uv=p/size+.5;vec2 cu=mix(uvr.xy,uvr.zw,clamp(uv,0.,1.));
 float k=uv.y;vec4 fill=mix(fillB,fillA,k);vec4 c;
 if(mode>.5){vec3 b=texture2D(backdrop,gl_FragCoord.xy/res).rgb;c=vec4(mix(b,fill.rgb,fill.a),1.);}
 else c=vec4(fill.rgb*fill.a,fill.a);
 if(hasMap>.5){vec4 m=texture2D(map,cu,log2(1.+sp*dpr));if(bare>.5&&(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.))m=vec4(0.);c=m+c*(1.-m.a);}
 if(sheenAmt>0.){float q=(uv.x*size.x*.86+(1.-uv.y)*size.y*.5)/(size.x*.86+size.y*.5);float s=exp(-pow((q-sheen)/.085,2.))+.55*exp(-pow((q-sheen-.17)/.035,2.));c.rgb=mix(c.rgb,vec3(1.),s*sheenAmt*c.a);}
 if(sheenAmt<0.){float q=(uv.x*size.x*.86+(1.-uv.y)*size.y*.5)/(size.x*.86+size.y*.5);float s=exp(-pow((q-sheen)/.09,2.))+.5*exp(-pow((q-sheen-.2)/.04,2.));c.rgb=mix(c.rgb,vec3(.66,.75,.98),s*-sheenAmt*c.a);}
 if(strokeW>0.){float sw=1.-smoothstep(strokeW-w,strokeW+w,abs(d+strokeW));c.rgb=mix(c.rgb,stroke.rgb*c.a,sw*stroke.a);c.a=max(c.a,sw*stroke.a);}
 c.rgb*=1.-dim;
 gl_FragColor=c*shape*opacity;
}`;
const plane=new THREE.PlaneGeometry(1,1);
const white=new THREE.DataTexture(new Uint8Array([0,0,0,0]),1,1);white.needsUpdate=true;
const col=(c,a=1)=>{if(Array.isArray(c))return new THREE.Vector4(c[0]/255,c[1]/255,c[2]/255,c[3]??a);const k=new THREE.Color(c);return new THREE.Vector4(k.r,k.g,k.b,a)};
const shared={backdrop:{value:white},res:{value:new THREE.Vector2()},jit:{value:new THREE.Vector2()},F:{value:D},ap:{value:0},dpr:{value:2}};
function material(o){
 const u={map:{value:white},hasMap:{value:0},size:{value:new THREE.Vector2(o.w,o.h)},pad:{value:o.pad??44},uvr:{value:new THREE.Vector4(0,0,1,1)},
  mode:{value:o.mode||0},radius:{value:o.r??32},squircle:{value:o.squircle?1:0},opacity:{value:1},blur:{value:0},sheen:{value:-1},sheenAmt:{value:0},
  strokeW:{value:o.strokeW||0},stroke:{value:col(o.stroke||'#ffffff',o.strokeA??1)},soft:{value:o.soft||50},bare:{value:o.bare?1:0},dim:{value:0},dof:{value:o.screen?0:1},
  fillA:{value:col(o.fill?.[0]||[0,0,0,0])},fillB:{value:col(o.fill?.[1]||o.fill?.[0]||[0,0,0,0])}};
 for(const k in shared)u[k]=shared[k];
 return new THREE.ShaderMaterial({uniforms:u,vertexShader:vert,fragmentShader:frag,transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide,
  blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor});
}
let renderer;
function texFrom(src,mips=true){
 const t=new THREE.Texture(src);t.colorSpace=THREE.NoColorSpace;t.premultiplyAlpha=true;t.generateMipmaps=mips;
 t.minFilter=mips?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.needsUpdate=true;return t}
export function canvas(w,h,d){const c=document.createElement('canvas');c.width=Math.ceil(w*d);c.height=Math.ceil(h*d);const g=c.getContext('2d');g.scale(c.width/w,c.height/h);g.textBaseline='alphabetic';return g}

// A card: painted face, optional glass, thickness and shadow. `at(t)` returns its pose.
export class Card{
 constructor(o){
  this.o=o;this.children=[];this.group=new THREE.Group();this.meshes=[];const d=o.d||2;const sc=o.shadowColor||[3,10,58,1];
  if(o.shadow!==0&&!o.bare){
   const m=new THREE.Mesh(plane,material({w:o.w*(o.shadowScale||.97),h:o.h*(o.shadowScale||.97),r:o.r??32,squircle:o.squircle,mode:2,soft:o.soft||52,pad:120,fill:[sc]}));
   m.position.set(0,-(o.drop??26),-(o.lift??10)-(o.thick||0));this.shadow=m;this.group.add(m);this.meshes.push(m)}
  if(o.thick){const n=o.layers||16;for(let i=n;i>=1;i--){const f=i/n;const e=o.edge||[[214,220,244],[150,163,214]];
    const c=e[0].map((v,j)=>lerp(v,e[1][j],f));const m=new THREE.Mesh(plane,material({w:o.w,h:o.h,r:o.r??32,squircle:o.squircle,fill:[c]}));
    m.position.z=-o.thick*f;m.position.y=-(o.lip||0)*f;m.scale.setScalar(1+o.thick*f/D);this.group.add(m);this.meshes.push(m)}}
  const m=this.face=new THREE.Mesh(plane,material({...o,mode:o.glass?1:0}));this.group.add(m);this.meshes.push(m);
  for(const q of this.meshes)q.frustumCulled=false;
  if(o.paint){this.g=canvas(o.w,o.h,d);this.repaint(0)}
 }
 repaint(t){const o=this.o,g=this.g;const key=o.key?o.key(t):0;if(this.k===key)return;this.k=key;
  g.save();g.clearRect(0,0,o.w,o.h);o.paint(g,t);g.restore();
  const u=this.face.material.uniforms;if(!this.tex){this.tex=texFrom(g.canvas);u.map.value=this.tex;u.hasMap.value=1}else this.tex.needsUpdate=true}
 add(o){const c=o instanceof Card?o:new Card({shadowColor:[2,3,10,1],...o});c.parent=this;this.children.push(c);this.group.add(c.group);return c}
 pose(t){const p=this.p=this.o.at?this.o.at(t):{};const g=this.group;
  g.position.set(p.x||0,p.y||0,p.z||0);g.rotation.set((p.rx||0)*RAD,(p.ry||0)*RAD,(p.rz||0)*RAD);g.scale.setScalar(p.s??1);
  const o=(p.o??1)*(this.parent?.po??1);this.po=o;const vis=g.visible=o>.002;if(!vis)return;
  for(const m of this.meshes){const u=m.material.uniforms;u.opacity.value=m===this.shadow?o*(this.o.shadow??.42)*(p.sh??1):o;u.blur.value=p.blur||0;u.dim.value=m===this.shadow?0:p.dim||0}
  const u=this.face.material.uniforms;u.sheen.value=p.sheen??-1;u.sheenAmt.value=p.sheen===undefined?0:(this.o.sheenAmt??.3);
  if(p.strokeA!==undefined)u.stroke.value.w=p.strokeA;
  for(const c of this.children)c.pose(t)}
 order(n){for(const m of this.meshes)m.renderOrder=n++;for(const c of this.children)n=c.order(n);return n}
 all(f){f(this);for(const c of this.children)c.all(f)}
 dispose(){this.all(c=>{c.tex?.dispose();for(const m of c.meshes)m.material.dispose()})}
}
const vids=new Map();
async function frameTex(url){
 if(vids.has(url)){const v=vids.get(url);vids.delete(url);vids.set(url,v);return v}
 const b=await(await fetch(url)).blob();const bm=await createImageBitmap(b,{imageOrientation:'flipY',premultiplyAlpha:'none'});
 const t=texFrom(bm);t.flipY=false;vids.set(url,t);
 while(vids.size>14){const k=vids.keys().next().value;const o=vids.get(k);o.image.close?.();o.dispose();vids.delete(k)}
 return t}

const quad=(fs,u)=>{const m=new THREE.ShaderMaterial({uniforms:u,vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy*2.,0.,1.);}`,fragmentShader:'precision highp float;varying vec2 v;'+fs,depthTest:false,depthWrite:false});
 const s=new THREE.Scene();const q=new THREE.Mesh(plane,m);q.frustumCulled=false;s.add(q);return{s,u,m}};
const ortho=new THREE.Camera();
export class Stage{
 constructor(w,h,scale,samples){
  // The frame is read back four samples to a pixel, with quarter-height color, so both sides are multiples of 4.
  this.w=w;this.h=h;this.N=samples;const W=this.W=Math.round(w*scale/4)*4,H=this.H=Math.round(h*scale/4)*4;
  renderer=this.r=renderer||new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.LinearSRGBColorSpace;renderer.autoClear=false;renderer.setPixelRatio(1);renderer.setSize(16,16);
  shared.res.value.set(W,H);shared.dpr.value=scale;
  const rt=(a,b,t=THREE.UnsignedByteType)=>new THREE.WebGLRenderTarget(a,b,{type:t,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,generateMipmaps:false});
  this.one=rt(W,H);this.acc=rt(W,H,THREE.HalfFloatType);this.fin=rt(W/4,H*1.5);
  const bw=Math.round(w/2),bh=Math.round(h/2);this.b=[rt(bw,bh),rt(bw,bh)];
  this.add=quad(`uniform sampler2D t;uniform float k;void main(){gl_FragColor=vec4(texture2D(t,v).rgb*k,k);}`,{t:{value:this.one.texture},k:{value:1}});
  this.add.m.blending=THREE.CustomBlending;this.add.m.blendSrc=THREE.OneFactor;this.add.m.blendDst=THREE.OneFactor;this.add.m.transparent=true;
  // Planar 4:2:0 BT.709 written straight from the float buffer, so dithering happens at the final 8-bit step.
  this.end=quad(`uniform sampler2D t;uniform vec2 r;uniform float s;
   float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
   float n(vec2 p){return (h(p+s)+h(p+s+71.7)-1.)*.62;}
   vec3 at(float x,float y){return clamp(texture2D(t,vec2(x/r.x,1.-y/r.y)).rgb,0.,1.);}
   float Y(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
   float luma(vec2 p){return floor(16.5+219.*Y(at(p.x+.5,p.y+.5))+n(p))/255.;}
   float chroma(vec2 p,float v){vec3 c=at(2.*p.x+.5,2.*p.y+1.);float y=Y(c);return floor(128.5+224.*(v>.5?(c.r-y)/1.5748:(c.b-y)/1.8556)+n(p+v*37.))/255.;}
   // Two rows of color sit side by side in one row of the output, and four samples can cross from one to the next.
   float tint(float x,float q,float v){float cw=r.x*.5,row=q*2.;if(x>=cw){x-=cw;row+=1.;}return chroma(vec2(x,row),v);}
   void main(){vec2 f=floor(gl_FragCoord.xy);float x=f.x*4.;vec4 o;
    if(f.y<r.y)o=vec4(luma(vec2(x,f.y)),luma(vec2(x+1.,f.y)),luma(vec2(x+2.,f.y)),luma(vec2(x+3.,f.y)));
    else{float q=f.y-r.y;float v=q<r.y*.25?0.:1.;q-=v*r.y*.25;
     o=vec4(tint(x,q,v),tint(x+1.,q,v),tint(x+2.,q,v),tint(x+3.,q,v));}
    gl_FragColor=o;}`,{t:{value:this.acc.texture},s:{value:0},r:{value:new THREE.Vector2(W,H)}});
  this.gauss=quad(`uniform sampler2D t;uniform vec2 d;void main(){vec3 c=vec3(0.);float n=0.;for(int i=-14;i<=14;i++){float f=float(i);float w=exp(-f*f/72.);c+=texture2D(t,v+d*f).rgb*w;n+=w;}gl_FragColor=vec4(c/n,1.);}`,{t:{value:null},d:{value:new THREE.Vector2()}});
  // Cobalt field measured from the reference panel (split) and chapter card (full height).
  this.bg=quad(`uniform float t,full;uniform vec2 pan;float g(vec2 p,vec2 c,vec2 r){vec2 q=(p-c)/r;return exp(-dot(q,q));}
   void main(){float y=1.-v.y;vec3 a=vec3(23.,62.,188.),b=mix(vec3(17.,49.,152.),vec3(15.5,30.,104.),full);
   vec3 c=mix(a,b,pow(y,mix(1.25,.95,full)));float x=v.x-.5;
   c-=vec3(2.5,9.,8.)*pow(abs(x)*2.,2.2)*(1.-.6*y);
   float f=sin(v.x*5.1+pan.x*1.3+t*.006+.8*sin(y*2.4+t*.004));c*=1.+.032*f*(.35+y)+.02*sin(v.x*11.-y*3.+pan.x*2.1-t*.005);
   c+=vec3(2.,7.,12.)*g(vec2(v.x,y),vec2(.5+.1*sin(t*.007)-pan.x*.1,.16+pan.y*.1),vec2(.5,.34));
   gl_FragColor=vec4(c/255.,1.);}`,{t:{value:0},full:{value:h>w*1.2?1:0},pan:{value:new THREE.Vector2()}});
  this.scene=new THREE.Scene();this.cam=new THREE.PerspectiveCamera(2*Math.atan(h/2/D)/RAD,w/h,20,30000);this.scene.add(this.cam);
  
 }
 load(def){this.def=def;this.cards=def.cards;for(const c of this.cards)(c.o.screen?this.cam:this.scene).add(c.group)}
 unload(){for(const c of this.cards){c.group.removeFromParent();c.dispose()}this.cards=[]}
 // Frees what the stage itself draws on, when one of another size takes its place. unload() frees the cards.
 dispose(){for(const t of [this.one,this.acc,this.fin,...this.b])t.dispose();for(const q of [this.add,this.end,this.gauss,this.bg])q.m.dispose()}
 view(t,u=0,v=0,sx=0,sy=0){
  const c=this.def.cam(t),k=this.cam;const yaw=(c.yaw||0)*RAD,pit=(c.pitch||0)*RAD,dist=D/(c.zoom||1);
  k.position.set((c.x||0)+Math.sin(yaw)*Math.cos(pit)*dist,(c.y||0)+Math.sin(pit)*dist,(c.z||0)+Math.cos(yaw)*Math.cos(pit)*dist);
  k.up.set(Math.sin((c.roll||0)*RAD),Math.cos((c.roll||0)*RAD),0);k.lookAt(c.x||0,c.y||0,c.z||0);
  const F=dist-(c.focus||0),a=(c.ap??26)/2;k.updateMatrixWorld();
  k.translateX(u*a);k.translateY(v*a);k.updateMatrixWorld();k.updateProjectionMatrix();const e=k.projectionMatrix.elements;
  e[8]=-e[0]*u*a/F+sx*2/this.W;e[9]=-e[5]*v*a/F+sy*2/this.H;k.projectionMatrixInverse.copy(k.projectionMatrix).invert();
  shared.F.value=F;shared.ap.value=c.ap??26;this.bg.u.pan.value.set((c.x||0)/2400+(c.yaw||0)/60,(c.y||0)/2400);this.bg.u.t.value=t;
  for(const q of this.cards){q.pose(t);if(q.o.screen){q.group.position.z-=D;q.group.position.x-=u*a*D/F;q.group.position.y-=v*a*D/F}}
 }
 sort(){const v=new THREE.Vector3();const a=this.cards.map((c,i)=>{c.group.getWorldPosition(v);const z=c.o.screen?1e6:v.applyMatrix4(this.cam.matrixWorldInverse).z;return[c.o.over!==undefined?1e5+c.o.over:z+(c.o.bias||0),i,c]});
  a.sort((p,q)=>p[0]-q[0]||p[1]-q[1]);let n=1;for(const [,,c] of a)n=c.order(n)}
 draw(target){const r=this.r;r.setRenderTarget(target);r.render(this.bg.s,ortho);r.render(this.scene,this.cam)}
 // Largest on-screen travel of any card during one shutter, in output pixels.
 speed(t,sh){const pts=q=>{this.view(q);this.scene.updateMatrixWorld(true);const o=[];const v=new THREE.Vector3();for(const c of this.cards)for(const [a,b] of [[-.5,-.5],[.5,.5]]){if(!c.group.visible){o.push(null);continue}v.set(a*c.o.w,b*c.o.h,0).applyMatrix4(c.group.matrixWorld).project(this.cam);o.push(Math.abs(v.x)>1.6||Math.abs(v.y)>1.6?null:[v.x*this.W/2,v.y*this.H/2])}return o};
  const a=pts(t-sh/2),b=pts(t+sh/2);let m=0;a.forEach((p,i)=>{const q=b[i];if(p&&q)m=Math.max(m,Math.hypot(p[0]-q[0],p[1]-q[1]))});return m}
 async frame(t,shutter=1){
  const r=this.r;const jobs=[];
  for(const c of this.cards)c.all(q=>{if(q.o.video){const f=q.o.video(t);jobs.push(frameTex(f).then(x=>{const u=q.face.material.uniforms;u.map.value=x;u.hasMap.value=1;const im=x.image,A=q.o.w/q.o.h,B=im.width/im.height;
    if(A>B){const h=B/A,y=(1-h)*(1-(q.o.fy??.5));u.uvr.value.set(0,y,1,y+h)}else{const w=A/B,x0=(1-w)*(q.o.fx??.5);u.uvr.value.set(x0,0,x0+w,1)}}))}if(q.o.key)q.repaint(t)});
  await Promise.all(jobs);
  shared.jit.value.set(0,0);this.view(t);this.scene.updateMatrixWorld(true);this.sort();
  // Frosted glass sees a blurred copy of everything that is not glass or screen text.
  let glass=[];for(const c of this.cards)c.all(q=>{if((q.o.glass||q.o.screen)&&q.group.visible){glass.push(q);q.group.visible=false}});
  shared.backdrop.value=white;
  if(glass.some(q=>q.o.glass)){shared.dpr.value=.5;this.draw(this.b[0]);
   for(let i=0;i<2;i++){this.gauss.u.t.value=this.b[0].texture;this.gauss.u.d.value.set(1.3/this.b[0].width,0);r.setRenderTarget(this.b[1]);r.render(this.gauss.s,ortho);
    this.gauss.u.t.value=this.b[1].texture;this.gauss.u.d.value.set(0,1.3/this.b[0].height);r.setRenderTarget(this.b[0]);r.render(this.gauss.s,ortho)}
   shared.backdrop.value=this.b[0].texture;shared.dpr.value=this.W/this.w}
  for(const q of glass)q.group.visible=true;
  r.setRenderTarget(this.acc);r.setClearColor(0,0);r.clear();const sp=this.speed(t,shutter)*2/(this.W/1080);const lo=this.def.floor||.5;const N=Math.round(clamp(sp/2.2,this.N*lo,this.N));this.used=N;this.add.u.k.value=1/N;
  for(let i=0;i<N;i++){
   const j=(i*7+3)%N,a=(j+.5)/N,b=(i*.61803398875+.31)%1,e=(i*.7548776662+.5)%1,q=(i*.5698402910+.5)%1;
   const R=Math.sqrt(a),th=b*Math.PI*2;shared.jit.value.set(R*Math.cos(th+1.7),R*Math.sin(th+1.7));
   this.view(t+shutter*((i+.5)/N-.5),R*Math.cos(th),R*Math.sin(th),e-.5,q-.5);
   this.draw(this.one);r.setRenderTarget(this.acc);r.render(this.add.s,ortho)}
  this.end.u.s.value=(t*13.7)%997;r.setRenderTarget(this.fin);r.render(this.end.s,ortho);
  const out=new Uint8Array(this.W*this.H*1.5);r.readRenderTargetPixels(this.fin,0,0,this.W/4,this.H*1.5,out);r.setRenderTarget(null);return out}
}

// Reusable faces: dark windows, glass, app tiles, pills, titles and phones.
import {Card,canvas,out,mv,S,clamp,lerp,track,push,hold} from './engine.js';
export const T=(g,s,x,y,size,w=500,c='#fff',al='left',ls=-.012)=>{g.font=`${w} ${size}px Inter`;g.letterSpacing=`${(ls*size).toFixed(2)}px`;g.textAlign=al;g.fillStyle=c;g.fillText(s,x,y+size*.364)};
export const width=(s,size,w=500,ls=-.012)=>{const g=canvas(8,8,1);g.font=`${w} ${size}px Inter`;g.letterSpacing=`${(ls*size).toFixed(2)}px`;return g.measureText(s).width};
export const RR=(g,x,y,w,h,r,f,st,lw=1.5)=>{g.beginPath();g.roundRect(x,y,w,h,r);if(f){g.fillStyle=f;g.fill()}if(st){g.strokeStyle=st;g.lineWidth=lw;g.stroke()}};
export const L=(g,x1,y1,x2,y2,c,w=2)=>{g.strokeStyle=c;g.lineWidth=w;g.lineCap='round';g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke()};
const lib={};
const extra={bot:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
 eye:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>'};
export async function icon(name,c='#ffffff',sw=1.8){
 const k=name+c+sw;if(lib[k])return lib[k];
 let s=extra[name]||await(await fetch('/art/'+name+'.svg')).text();
 s=s.replaceAll('currentColor',c).replace(/stroke-width="2"/g,`stroke-width="${sw}"`).replace(/<svg([^>]*)>/,(m,a)=>`<svg${a.replace(/\s(width|height)="[^"]*"/g,'')} width="640" height="640">`);
 const im=new Image();im.src='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(s)));await im.decode();return lib[k]=im}
export const I=(g,name,x,y,w,c='#ffffff',sw=1.8)=>{const im=lib[name+c+sw];if(!im)throw Error('icon not loaded '+name+c+sw);g.drawImage(im,x-w/2,y-w/2,w,w)};
export const image=async u=>{const im=new Image();im.src=u;await im.decode();return im};

export const DARK=[[21,21,25,1],[12,12,15,1]];
export const GLASS=[[128,150,246,.46],[58,82,196,.40]];
// Dark window face with a hairline that catches light at the top.
export const dark=(o)=>({r:34,fill:DARK,stroke:'#c8d2ff',strokeA:.20,strokeW:1.3,shadow:.5,...o});
export const glass=(o)=>({r:40,glass:true,fill:GLASS,stroke:'#dbe4ff',strokeA:.5,strokeW:1.5,shadow:.3,sheenAmt:.34,...o});

// Squircle app tile with real thickness. 560 units square.
export function tile(name,o={}){
 const g=o.glassTile;const w=o.w||560;
 const c=new Card({w,h:w,d:o.d||2.4,squircle:true,r:100,thick:g?36:52,lip:g?8:13,layers:g?14:26,glass:g,shadow:.46,soft:70,drop:44,pad:50,
  fill:g?[[142,164,250,.62],[72,96,212,.52]]:o.fill||[[253,253,255,1],[226,231,250,1]],edge:g?[[120,142,232],[86,108,206]]:o.edge||[[205,211,235],[142,152,196]],
  stroke:'#ffffff',strokeW:g?2:1.6,strokeA:g?.62:.75,sheenAmt:g?.42:-.42,...o,
  paint:(q,t)=>{if(o.face)o.face(q,t);else I(q,name,w/2,w/2,w*(o.k||.60),o.c||'#0b0b0e',o.sw||1.8)}});
 return c}
export const caption=(s,o)=>{const sz=o.size||74;const w=width(s,sz,600)+60;return new Card({w,h:sz*1.7,d:2,bare:true,paint:g=>T(g,s,w/2,sz*.85,sz,600,o.c||'#fff','center'),...o})};
// Kinetic title. Each word resolves out of a soft blur on its spoken cue, then the line dims.
export function title(words,o){
 const sz=o.size||92,sp=sz*.27,ws=words.map(w=>width(w[0],sz,600,-.02));const tot=ws.reduce((a,b)=>a+b,0)+sp*(ws.length-1);let x=-tot/2;
 return words.map(([w,at],i)=>{const cx=x+ws[i]/2;x+=ws[i]+sp;const cw=ws[i]+120;
  return new Card({w:cw,h:sz*2,d:2.6,bare:true,screen:true,over:o.over||10,paint:g=>{g.shadowColor='rgba(150,180,255,.35)';g.shadowBlur=26;T(g,w,cw/2,sz,sz,600,'#fff','center',-.02)},
   at:t=>{const k=mv(t,at-5,24),e=mv(t,o.end-4,20);const dr=(t-at)*.045;
    return{x:cx+(1-k)*34-(o.cx||0),y:(o.y||320)+dr*.4-(e*26),s:1+(t-words[0][1])*.00022,o:Math.min(1,k*1.15)*(1-e),blur:(1-k)*30+e*26}}})})}
export const phone=(o)=>new Card({w:o.w,h:Math.round(o.w*16/9),r:o.r??o.w*.075,shadow:.5,soft:60,stroke:'#dfe6ff',strokeA:.35,strokeW:1.6,...o});
// Rounded node label used on the workflow line
export function pill(n,s,o){const w=width(s,38,560)+112;return new Card(glass({w,h:74,r:37,d:2,shadow:.25,soft:26,drop:10,paint:g=>{g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.arc(38,37,21,0,7);g.fill();T(g,String(n),38,37,27,700,'#173cae','center',0);T(g,s,72,37,38,560)},...o}))}
export function link(x1,y1,x2,y2,o={}){const l=Math.hypot(x2-x1,y2-y1),a=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
 return new Card({w:l,h:4,r:2,shadow:0,pad:10,fill:[[214,226,255,.8]],...o,at:t=>{const k=o.k?o.k(t):1;return{x:lerp(x1,(x1+x2)/2,k),y:lerp(y1,(y1+y2)/2,k),z:o.z||0,rz:a,o:k*(o.a??.85)}}})}
export {Card,canvas,out,mv,S,clamp,lerp,track,push,hold};

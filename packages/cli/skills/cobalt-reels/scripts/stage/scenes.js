// Template scenes. Replace names, text and cue frames with the job's own. All times are absolute 60 fps edit frames.
import {Card,T,I,L,RR,icon,dark,glass,tile,caption,title,phone,pill,link,out,mv,track,push,hold,clamp,lerp} from './kit.js';

// Tool row: the camera glides tile to tile on the spoken names, then pulls back while the result rises.
async function tools(){
 for(const a of [['file-text','#17181e'],['layers','#17181e'],['bot','#ffffff',1.6]])await icon(...a);
 const X=[0,740,1480],glide=(a)=>t=>({ry:track(t,-20,[[a,52,-3]]),rx:track(t,9,[[a,54,-12]]),sheen:track(t,-.4,[[a+6,62,1.5]])});
 const at=(i,a)=>t=>({x:X[i],y:0,...glide(a)(t)});
 const lab=(s,i)=>caption(s,{size:78,at:t=>({x:X[i],y:-366,z:10})});
 return{cards:[tile('file-text',{c:'#17181e',at:at(0,0)}),tile('layers',{c:'#17181e',at:at(1,60)}),tile('bot',{glassTile:true,c:'#ffffff',sw:1.6,k:.56,at:at(2,120)}),lab('First tool',0),lab('Second tool',1),lab('Agent',2)],
  cam:t=>({x:track(t,-160,[[-10,60,0],[60,54,X[1]],[120,58,X[2]],[186,66,X[1]]]),y:track(t,-58,[[186,66,60]]),zoom:track(t,1.3,[[-10,60,1],[74,30,.92],[92,30,1.02],[186,66,.42]])+hold(t,156,186,.001),
   yaw:track(t,-16,[[-10,60,-6],[60,54,6],[120,58,-6],[186,64,3]]),ap:track(t,60,[[186,60,24]]),focus:40})}}

// Numbered chapter. Number rises 67.5 px and settles over about 1.3 s, no sideways drift; label wipes on under it.
const chapter=(n,s,a,cue)=>async()=>{
 const size=1000*698/727.3,W=760,H=900;
 const num=new Card({w:W,h:H,d:2,bare:true,paint:g=>{g.font=`500 ${size}px Inter`;g.fillStyle='#fff';g.shadowColor='rgba(170,200,255,.30)';g.shadowBlur=54;const q=g.measureText(n);g.fillText(n,30+q.actualBoundingBoxLeft,805)},
  at:t=>({x:124.5-570+W/2,y:960-(1093.5+67.5*Math.exp(-(t-a)/60*3.1))+805-H/2,o:clamp((t-a+2.2)/5)})});
 const lw=900,lb=new Card({w:lw,h:240,d:2,bare:true,key:t=>Math.round(t*2),paint:(g,t)=>{const k=clamp((t-cue)/21),e=k*k*(3-2*k)*(lw+190);T(g,s,30,120,150,500);g.globalCompositeOperation='destination-in';const r=g.createLinearGradient(e-190,0,e,0);r.addColorStop(0,'rgba(0,0,0,1)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,lw,240)},
  at:t=>({x:124.5-561+lw/2,y:960-(1190+67.5*Math.exp(-(t-a)/60*3.1))})});
 return{h:1920,floor:.3,cards:[num,lb],cam:t=>({zoom:1+(t-a)*.00012,ap:0})}};

export const SCENES=[{id:'tools',from:0,to:290,make:tools},{id:'one',from:290,to:360,h:1920,make:chapter('1','First step',290,300)}];

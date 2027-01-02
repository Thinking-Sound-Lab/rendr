// Copy this folder to <edit>/motion, put inter.ttf and SVG icons in <edit>/art, then from <edit>:
// node motion/render.mjs still <scene> <t,t,...> | video <scene|all> [scale] [samples] [outdir]
// Uses the Chrome, Edge, Brave or Chromium on this computer (or CHROME), unseen, with an empty profile. Nothing leaves the computer.
import http from 'http';import fs from 'fs';import path from 'path';import {spawn} from 'child_process';import {createRequire} from 'module';
const root=path.resolve(import.meta.dirname,'..');
// PUPPETEER_ROOT points at any package.json whose node_modules has puppeteer-core.
const req=createRequire(process.env.PUPPETEER_ROOT||import.meta.url);const pp=req('puppeteer-core');
const find=()=>{const mac=['Google Chrome','Microsoft Edge','Brave Browser','Chromium','Google Chrome for Testing'].flatMap(n=>['',process.env.HOME].map(top=>`${top}/Applications/${n}.app/Contents/MacOS/${n}`));
 const names=['google-chrome','google-chrome-stable','chromium','chromium-browser','microsoft-edge','brave-browser'];
 const linux=(process.env.PATH||'').split(path.delimiter).flatMap(d=>names.map(n=>path.join(d,n)));return [...mac,...linux].find(f=>fs.existsSync(f))};
const exe=process.env.CHROME||find();if(!exe)throw Error('No browser found: install Chrome, Edge, Brave or Chromium, or set CHROME to one');
const FF=process.env.FFMPEG||'ffmpeg';const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'};
let sink=null;
const srv=http.createServer((q,r)=>{if(q.method=='POST'){const c=[];q.on('data',d=>c.push(d)).on('end',async()=>{await sink(Buffer.concat(c));r.end('ok')});return}
 const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('content-type',types[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(r)});
await new Promise(k=>srv.listen(0,'127.0.0.1',k));const url='http://127.0.0.1:'+srv.address().port;
const b=await pp.launch({executablePath:exe,headless:'shell',protocolTimeout:0,args:['--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-swiftshader',...(process.platform=='darwin'?['--use-angle=metal']:[]),...(process.getuid?.()===0?['--no-sandbox']:[])]});
const pg=await b.newPage();pg.on('console',m=>{if(!/GPU stall|GL Driver/.test(m.text()))console.log('page:',m.text())});pg.on('pageerror',e=>{console.log('ERR',e.message);process.exitCode=1});
await pg.goto(url+'/'+path.basename(import.meta.dirname)+'/stage.html');await pg.waitForFunction('window.ready',{timeout:20000});
const [mode,which,a3,a4,a5]=process.argv.slice(2);
const enc=(W,H,args)=>spawn(FF,['-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-colorspace','bt709','-color_range','tv','-s',`${W}x${H}`,'-framerate','60','-i','pipe:0',...args],{stdio:['pipe','inherit','inherit']});
if(mode=='still'){fs.mkdirSync('build/prev',{recursive:true});const o=await pg.evaluate((s,k,n)=>open_(s,k,n),which,+(process.env.SCALE||.5),+(process.env.N||12));
 for(const t of a3.split(',')){let made;sink=buf=>{made=new Promise((k,j)=>{const e=enc(o.W,o.H,['-vf','scale=in_color_matrix=bt709:in_range=tv:out_color_matrix=bt601:out_range=pc','-frames:v','1','-q:v','3',`build/prev/${which}-${String(t).padStart(4,'0')}.jpg`]);e.on('close',c=>c?j(Error('ffmpeg '+c)):k());e.stdin.on('error',()=>{}).end(buf)});return made.catch(()=>{})};await pg.evaluate(t=>shoot(t).then(flush_),+t);await made}}
else{const all=await pg.evaluate('list_');const scale=+(a3||1),n=+(a4||16),dir=a5||'build/prev';fs.mkdirSync(dir,{recursive:true});
 for(const s of all.filter(s=>which=='all'||which.split(',').includes(s.id))){const o=await pg.evaluate((s,k,n)=>open_(s,k,n),s.id,scale,n);const tmp=`${dir}/${s.id}.part.mp4`;
  const e=enc(o.W,o.H,['-c:v','libx264','-preset',scale>1?'veryfast':'ultrafast','-crf',scale>1?'9':'18','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',tmp]);
  const done=new Promise((k,j)=>e.on('close',c=>c?j(Error('ffmpeg '+c)):k()));sink=buf=>new Promise(k=>e.stdin.write(buf)?k():e.stdin.once('drain',k));
  const t0=Date.now();for(let t=o.from;t<Math.min(o.to,o.from+(+process.env.LIMIT||1e9));t++){const m=await pg.evaluate(t=>shoot(t),t);if((t-o.from)%30==0)console.log(s.id,t,'samples/draw ms/send ms',m.join('/'),((Date.now()-t0)/1000).toFixed(1)+'s')}
  await pg.evaluate(()=>flush_());e.stdin.end();await done;fs.renameSync(tmp,`${dir}/${s.id}.mp4`);console.log('done',s.id,o.to-o.from,((Date.now()-t0)/1000).toFixed(1)+'s')}}
await b.close();srv.close();

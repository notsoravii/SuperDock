/* SuperDock: the bridge to Windows. Loaded first. Everything that leaves the page goes through call() and put(). */
const HOST=window.__TAURI__;
const call=(name,args={})=>HOST.core.invoke('call',{name,args});
const put=async(name,blob,place='downloads')=>HOST.core.invoke('put',new Uint8Array(await blob.arrayBuffer()),{headers:{'x-name':encodeURIComponent(name),'x-place':place}});
const N={jobs:new Map()}; // what is true right now and never saved: jobs, answers from Windows, open requests
const ON={}; // what to do with each message from Rust, by its name
const why=e=>typeof e==='string'?e:e?.message||'That did not work';
// a call the person asked for: a failure is always said out loud
const ask=async(name,args,good)=>{try{const r=await call(name,args);if(good)status(good);return r??true}catch(e){status(why(e));return null}};
addEventListener('error',e=>call('log_page',{text:`${e.message} at ${e.filename}:${e.lineno}`}).catch(()=>{}));
addEventListener('unhandledrejection',e=>call('log_page',{text:'unhandled: '+(e.reason?.stack||why(e.reason))}).catch(()=>{}));

/* ---------- keeping settings and lists ---------- */
// what belongs to one moment, and starts fresh next time
const BRIEF=new Set('say bind clash rec recAt demo dev qa agOpen im au ve doc cols qr vbusy auPlay speaking nread tedit habAt habGone cueOpen cueNew cueImg idle lock mag dim cam awake evf paw soonWas batt cpuH cpuAt tele strokes editFile appq launch cueq cq opf peek mword toolq hashv runq pwq'.split(' '));
const KEPT={};let keepT,booted=false;
const slim=(k,v)=>k==='raw'||k==='url'||k==='src'||k==='asked'?undefined:v; // these only make sense while the page is open
function keep(){
  if(!booted)return;const out={},add=(k,v)=>{const j=JSON.stringify(v,slim)??'null';if(KEPT[k]!==j){KEPT[k]=j;out[k]=JSON.parse(j)}};
  for(const k in P)if(!BRIEF.has(k)&&!k.startsWith('d.')&&!k.startsWith('see'))add('p.'+k,P[k]);
  for(const k in S.set)add('s.'+k,S.set[k]);
  for(const k of ['clips','tray','events','focus','mins'])add('x.'+k,S[k]);
  if(Object.keys(out).length)call('save',{values:out}).catch(e=>{for(const k in out)delete KEPT[k];status('Could not save: '+why(e))});
}
const keepSoon=()=>{clearTimeout(keepT);keepT=setTimeout(keep,500)};
function restore(all){
  for(const [k,v] of Object.entries(all)){KEPT[k]=JSON.stringify(v);if(v==null)continue;const n=k.slice(2);if(k.startsWith('p.'))P[n]=v;else if(k.startsWith('s.'))S.set[n]=v;else if(k.startsWith('x.'))S[n]=v}
  for(const e of S.events)e.at=new Date(e.at);
  uid=Math.max(0,...[...S.clips,...S.tray].flatMap(x=>[x.id,...(x.files||[]).map(f=>f.id)]));booted=true;
}

/* ---------- files ---------- */
let askN=0;const asked=new Map();
ON.files=e=>{asked.get(e.id)?.(e.files);asked.delete(e.id)};
// a page cannot see where a file is. Rust can, and answers with its real place
const learn=files=>new Promise(ok=>{const id=++askN,none=[...files].map(()=>null);asked.set(id,ok);window.chrome.webview.postMessageWithAdditionalObjects({files:id},files);setTimeout(()=>{if(asked.delete(id))ok(none)},5000)});
// a file without a place, such as a picture dragged out of a web page, gets a copy of its own
const intake=async files=>{const fs=[...files],got=await learn(files);return Promise.all(fs.map((f,n)=>got[n]||put(f.name||'Picture.png',f,'work')))};
const urlOf=async x=>x.url??=(await call('serve',{path:x.path})).url;
const rawOf=async x=>x.raw??=new File([await (await fetch(await urlOf(x))).blob()],x.name);

/* ---------- long work, with progress and a way to stop ---------- */
let jobN=0;
async function work(label,name,args={}){
  const id=++jobN,job={id,label,part:0};N.jobs.set(id,job);jobPaint();
  try{return await call(name,{...args,job:id})}
  catch(e){status(job.stopped?'Cancelled':why(e));return null}
  finally{N.jobs.delete(id);jobPaint()}
}
const lastJob=()=>[...N.jobs.values()].at(-1);
const jobBar=()=>{const j=lastJob();return `<div class="job" data-jobs>${j?`<span role="status">${esc(j.label)}</span><div class="track"><i style="transform:scaleX(${j.part})"></i></div><button class="chip" data-act="stopJob" data-id="${j.id}">Cancel</button>`:''}</div>`};
function jobPaint(){const n=body.querySelector('[data-jobs]');if(n){n.outerHTML=jobBar();if(S.view==='feat')fitFeat()}else if(S.view==='closed')render()}
ON.progress=e=>{const j=N.jobs.get(e.job);if(!j)return;j.part=e.part;const i=body.querySelector('[data-jobs] .track i');if(i&&lastJob()===j)i.style.transform=`scaleX(${e.part})`;const c=body.querySelector('.lva [data-part]');if(c)c.textContent=Math.round(e.part*100)+'%'};

/* ---------- the window: only what is drawn exists for the mouse ---------- */
let shapeT,shapeWas='';
const px=k=>parseFloat(notch.style.getPropertyValue(k))||0;
const target=()=>{const w=Math.min(px('--w'),innerWidth-40);return [(N.x??innerWidth/2)-w/2,parseFloat(notch.style.top)||0,w,px('--h')]}; // where the notch is going, while it may still be moving
function shape(){
  clearTimeout(shapeT);const out=[],add=(r,m)=>r[2]>0&&r[3]>0&&out.push([r[0]-m,r[1]-m,r[2]+2*m,r[3]+2*m]),at=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
  if(N.whole)out.push([0,0,innerWidth,innerHeight]);
  else{
    if(!notch.classList.contains('gone')){const m=S.view==='closed'?16:30;if(notch.classList.contains('tuck')&&!notch.matches(':hover')){const t=target();add([t[0],0,t[2],3],0)}else{add(at(notch),m);add(target(),m)}}
    for(const n of layer.children)if(!n.inert)add(at(n),n.id==='pet'?26:n.classList.contains('float')?14:0);
    const r=$('#ring');if(!r.hidden){const d=parseFloat(r.style.getPropertyValue('--d'))/2;add([parseFloat(r.style.left)-d,parseFloat(r.style.top)-d,2*d,2*d],24)}
  }
  const k=devicePixelRatio,parts=out.map(r=>r.map(v=>Math.round(v*k))),j=JSON.stringify(parts);if(j!==shapeWas){shapeWas=j;call('shape',{parts}).catch(()=>{shapeWas=''})}
}
const shapeSoon=()=>{shape();shapeT=setTimeout(shape,520*(PACE[st('pace','Normal')]??1)+60)}; // again when the movement has ended
const wholeWindow=on=>{N.whole=on;shape()};

/* ---------- the glass: a picture of the desktop behind the panel, blurred by the theme ---------- */
let glassAt=0,glassT,glassKey='';
const SMALL=(navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4;
const glassy=()=>root.style.getPropertyValue('--filter').trim()!=='none';
function glassFit(){const b=$('#backdrop');b.hidden=!glassy()||notch.classList.contains('gone');if(b.hidden)return;b.className=notch.className;const [x,y,w,h]=target();for(const [k,v] of [['left',x],['top',y],['width',w],['height',h]])b.style[k]=v+'px';b.style.setProperty('--r',notch.style.getPropertyValue('--r'))}
async function glass(){
  clearTimeout(glassT);if(!booted||!glassy()||notch.classList.contains('gone'))return;glassFit();
  const k=devicePixelRatio,[tx,ty,tw,th]=target(),x=Math.max(0,tx-40),y=Math.max(0,ty-40),w=Math.min(tw+80,innerWidth-x),h=Math.min(th+80,innerHeight-y);
  try{const area={x:Math.round(N.screen.x+x*k),y:Math.round(N.screen.y+y*k),w:Math.round(w*k),h:Math.round(h*k)},key=JSON.stringify(area),u=await call('backdrop',{area,again:key===glassKey});
    if(u){const im=new Image();im.src=u;await im.decode();glassKey=key;const b=$('#backdrop');b.style.backgroundImage=`url("${u}")`;b.style.backgroundPosition=`${x}px ${y}px`;b.style.backgroundSize=`${w}px ${h}px`}}catch{glassKey=''}
  // what is behind can change at any time. An open panel follows it, a closed one only looks now and then
  glassT=setTimeout(glass,(S.view==='closed'?15e3:2500)*(SMALL?2:1));
}
const glassSoon=()=>{const now=Date.now();if(now-glassAt<150)return;glassAt=now;glass()};

/* ---------- effects drawn over every window, in a second window that takes no clicks ---------- */
function effects(){
  const f={halo:!!P.halo,trail:!!P.trail,spot:!!P.spot,ripple:!!P.ripple,keys:!!P.kshow,only:on_('konly'),colour:PCOL[st('pcol','Blue')],lyric:N.lyric||'',calm:calm()};
  localStorage.fx=JSON.stringify(f); // the other window hears about this by itself
  const on=f.halo||f.trail||f.spot||f.ripple||f.keys||!!f.lyric;if(on!==!!N.fx){N.fx=on;call('effects',{on}).catch(e=>{N.fx=!on;status(why(e))})}
  const want={keys:f.keys||!!P.sounds,clicks:f.ripple,moves:f.halo||f.trail||f.spot,hold:on_('khold','Off'),ctrl:on_('dbl','Off'),shake:on_('shake'),capsPopup:on_('kcaps'),caps:['Caps Lock','Escape','Ctrl Alt Shift'].indexOf(st('khyper','Caps Lock'))},j=JSON.stringify(want);
  if(j!==N.want){N.want=j;call('want',want).catch(e=>{N.want='';status(why(e))})}
}

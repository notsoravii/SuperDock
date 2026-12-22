/* The pretend Windows behind SuperDock. It answers the same requests as app/src/api.rs, with the files and windows of desk.js.
   What a browser cannot do says so, and is never faked as if it had worked. */
(()=>{
const pc=window.PC,{at,base,up,ext,kind,files,esc,HOME}=pc,wait=ms=>new Promise(r=>setTimeout(r,ms)),K=()=>devicePixelRatio;
let hear=()=>{};const tell=v=>hear({payload:structuredClone(v)});
const later=(f,ms=0)=>setTimeout(f,ms);
const only=what=>{throw `${what} needs the installed app. This practice PC runs in a browser`};
const nope=t=>{throw t};
const wobble=(v,by,lo,hi)=>Math.max(lo,Math.min(hi,v+(Math.random()-.5)*by));
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};

/* ---------- state of the PC ---------- */
const s=pc.state={dark:false,bar:false,wifi:true,bt:true,vol:46,muted:false,mic:false,bri:100,batt:82,plug:false,usb:false,call:false,dead:false,
  devices:[{name:'Earbuds',icon:'earbuds',on:false,battery:74,major:4,minor:1,id:'bt1'},{name:'Travel mouse',icon:'mouse-simple',on:true,battery:61,major:5,minor:32,id:'bt2'}]};
const logs={files:[],agent:[],docky:[],mcp:[],moves:[]};let logN=0;const log=(k,data)=>{logs[k].unshift({id:++logN,at:Date.now(),data});return logN};
pc.set=v=>{Object.assign(s,v);show();if('vol' in v||'bri' in v||'muted' in v)level()};
function show(){pc.desk.classList.toggle('dark',s.dark);pc.top.classList.toggle('dark',s.dark);pc.top.querySelector('.low').style.opacity=(1-s.bri/100)*.75;if(player.a)player.a.volume=vol();pc.paintBar();for(const w of pc.wins)if(w.app==='settings'||w.app==='events')w.fresh()}
const level=()=>tell({t:'level',v:{volume:{volume:s.vol,muted:s.muted},bright:s.bri}});
const devices=()=>tell({t:'devices',v:s.devices.map(d=>({id:d.id,name:d.name,on:s.bt&&d.on,major:d.major,minor:d.minor,look:null,battery:d.battery}))});
pc.device=n=>{s.devices[n].on=!s.devices[n].on;devices();show();done('device')};
const battery=()=>({level:s.batt,plugged:s.plug});
const drives=()=>[{root:'C:\\',name:'Windows',removable:false,free:178e9,total:512e9},...(s.usb?[{root:'E:\\',name:'Camera card',removable:true,free:21e9,total:64e9}]:[])];
const tellDrives=()=>tell({t:'drives',v:drives().map(d=>({root:d.root,name:d.name,removable:d.removable,low:false,free:d.removable?0:Math.round(d.free/2**30)}))});
const guard=()=>s.call?[{kind:'camera',app:'Web'},{kind:'microphone',app:'Web'}]:[];
pc.wallpaper=p=>{pc.wall.src=pc.url(p);s.wallpaper=p};

/* ---------- things to try, ticked when they really happened ---------- */
const feat=id=>()=>tell({t:'mcp_open',id});
const key=k=>`<span style="white-space:nowrap">${k.split('+').map(x=>`<kbd>${x}</kbd>`).join(' ')}</span>`;
pc.tries=[
  {id:'nook',html:'Point at the black notch at the top of the screen'},
  {id:'drop',html:'Drag a file from the desktop onto the notch'},
  {id:'clip',html:'Copy some text in Notes or Web, then open Clips'},
  {id:'shot',html:`Take a screenshot with ${key('Ctrl+Shift+S')}`,go:feat('shot')},
  {id:'ring',html:`Open the ring menu with ${key('Ctrl+Shift+E')}`,go:()=>tell({t:'shortcut',id:'ring'})},
  {id:'song',html:'Play a song and watch the lyrics',go:()=>{pc.on.play(SONGS()[0]);feat('lyrics')()}},
  {id:'dark',html:'Turn on dark mode in the control panel',go:feat('control')},
  {id:'device',html:'Connect the earbuds',go:()=>pc.open('settings')},
  {id:'pass',html:'Make a PIN and save a password',go:feat('logins')},
  {id:'agent',html:'Start the sample coding agent and answer it',go:()=>agent.start()}
];
const done=id=>{const t=pc.tries.find(t=>t.id===id);if(t&&!t.ok){t.ok=true;pc.wins.find(w=>w.app==='guide')?.fresh()}};

/* ---------- things that happen on a PC ---------- */
const NOTES=[{app:'Post',title:'Harbour Bakery',text:'Your order is ready to collect',at:Date.now()-36e5},{app:'Bank',title:'Sign in',text:'Your code is 482913. It works for ten minutes',at:Date.now()-9e5}].map((n,k)=>({...n,id:k+1,code:/\b\d{6}\b/.exec(n.text)?.[0]||null}));
const MAIL=[['Mail','Omar Reyes','Can we move the visit to Thursday?'],['Post','Harbour Bakery','Two loaves are set aside for you'],['Bank','Sign in','Your code is 731064. It works for ten minutes'],['Calendar','Design review','Starts in ten minutes']];let mailN=0,got=0;
const EV=()=>[['plug',s.plug?'battery-high':'battery-charging',s.plug?'Unplug the charger':'Plug in the charger','The battery popup',s.plug?'Unplug':'Plug in'],['low','battery-low','Run the battery down','A warning at 15%','Run down'],['usb','usb',s.usb?'Take the camera card out':'Put a camera card in','A drive connects',s.usb?'Take out':'Put in'],['buds','earbuds',s.devices[0].on?'Disconnect the earbuds':'Connect the earbuds','Bluetooth',s.devices[0].on?'Disconnect':'Connect'],['file','download-simple','Download a file','Watched folders put it in the Tray','Download'],['mail','bell','Get a notification','Turn it on under Notifications first','Send one'],['call','webcam',s.call?'End the video call':'Start a video call','An app uses the camera',s.call?'End':'Start'],['agent','robot','Start the coding agent','It works, then asks you something','Start'],['link','lightning','Run a script','A popup from a superdock: link','Run'],['lock','lock','Lock the PC','As if you walked away','Lock']];
pc.events=EV;
pc.event=k=>({
  plug(){s.plug=!s.plug;tell({t:'battery',v:battery()});show()},low(){s.batt=15;s.plug=false;tell({t:'battery',v:battery()});show()},
  usb(){s.usb=!s.usb;if(s.usb){pc.mkdir('E:');for(const n of ['Sunset','Night'])files.set(`E:\\${n==='Sunset'?'IMG_0412':'IMG_0413'}.jpg`,{...files.get(at('Pictures',n+'.jpg'))})}else for(const p of [...files.keys()])if(p.startsWith('E:'))files.delete(p);pc.changed();tellDrives()},
  buds(){pc.device(0)},file(){const p=pc.put(at('Downloads'),`Ferry timetable ${++got}.txt`,'Last ferry 21:40');if(watched.includes(at('Downloads')))tell({t:'new_file',file:pc.info(p),folder:up(p)});else{watched.push(at('Downloads'));tell({t:'new_file',file:pc.info(p),folder:up(p)})}},
  mail(){const [app,title,text]=MAIL[mailN++%MAIL.length],n={id:NOTES.length+1,app,title,text,at:Date.now(),code:/\b\d{6}\b/.exec(text)?.[0]||null};NOTES.push(n);if(on('notifpop',false))tell({t:'notes',n:NOTES.length,last:n});else feat('notif')()},
  call(){s.call=!s.call;tell({t:'guard',v:guard()})},agent(){agent.start()},link(){tell({t:'link',text:'superdock:popup?title=Backup&text=Finished in 4 minutes&progress=100&icon=check'})},lock(){lockPc()}
})[k]?.();
const saved={};const on=(k,usual)=>{const v=saved['p.'+k];return v==null?usual:v===true||v==='On'}; // a setting of SuperDock, as Windows' side sees it

/* ---------- music ---------- */
const player={a:null,path:null,open:0},apps=()=>[...(player.path?[{pid:1,name:'Music',volume:mix.Music.v,muted:mix.Music.m}]:[]),{pid:2,name:'Web',volume:mix.Web.v,muted:mix.Web.m},{pid:3,name:'Windows sounds',volume:mix['Windows sounds'].v,muted:mix['Windows sounds'].m}],mix={Music:{v:100,m:false},Web:{v:70,m:false},'Windows sounds':{v:40,m:false}};
const vol=()=>s.muted||mix.Music.m?0:s.vol/100*mix.Music.v/100;
const SONGS=()=>pc.ls(at('Music')).filter(p=>kind(p)==='audio');
const covers=new Map();
pc.song=()=>{if(!player.path)return null;const [artist,title]=base(player.path).replace(/\.\w+$/,'').split(' - '),t=pc.TRACKS[`${artist} - ${title}`];if(t&&!covers.has(t.pic))covers.set(t.pic,'data:image/jpeg;base64,'+pc.D.pics[t.pic]);return {title:title||artist,artist:title?artist:'',album:t?.album||'',cover:covers.get(t?.pic||'')||'data:image/jpeg;base64,'+pc.D.pics['Morning ridge'],playing:!!player.a&&!player.a.paused,at:player.a?.currentTime||0,length:player.a?.duration||t?.secs||0,canSeek:true,canNext:true,canBack:true}};
const songOut=()=>{tell({t:'song',v:pc.song()});pc.wins.find(w=>w.app==='music')?.song()};
function play(p,go=true){player.path=p;player.a??=Object.assign(new Audio(),{onended:()=>media('next'),onplay:songOut,onpause:songOut,ondurationchange:songOut});player.a.src=pc.url(p);player.a.volume=vol();if(go){done('song');player.a.play().catch(()=>songOut())}else songOut()}
function media(what,pos){const xs=SONGS(),n=xs.indexOf(player.path);if(!xs.length)nope('There are no songs in the Music folder');if(what==='toggle'){if(!player.a)return play(player.path||xs[0]);done('song');player.a.paused?player.a.play().catch(()=>{}):player.a.pause()}if(what==='next'||what==='back')play(xs[(n+(what==='next'?1:-1)+xs.length)%xs.length]);if(what==='seek'&&player.a){player.a.currentTime=pos;songOut()}}
setInterval(()=>{if(player.a&&!player.a.paused)tell({t:'song',v:pc.song()})},3000);

/* ---------- clipboard ---------- */
let clip=null,clipT;
const PRIVATE=/\b(?:sk|pk|ghp|xox[bp])[-_][\w-]{12,}|-----BEGIN|\b(?:\d[ -]?){15,16}\b|password\s*[:=]\s*\S+/i;
function setClip(v,{quiet=false,hidden=false}={}){clearTimeout(clipT);clip=v;
  if(!quiet&&v?.text!=null)navigator.clipboard?.writeText(v.text).catch(()=>{});
  if(hidden){clipT=later(()=>{if(clip===v){clip=null;navigator.clipboard?.writeText('').catch(()=>{})}},3e4);return}
  const from=pc.front?.name||'';if(v?.text!=null){done('clip');tell(on('csec',true)&&PRIVATE.test(v.text)?{t:'clip',private:true}:{t:'clip',text:v.text,from})}else if(v?.files)tell({t:'clip',files:v.files.filter(p=>files.has(p)).map(pc.info),from})}
let codes=[];
pc.on={tell,front:w=>{tell({t:'front',id:w?.id||0,full:false});if(w){usedNow();recent(w)}},opened:()=>{},shake:(x,y)=>tell({t:'shake',x:x*K(),y:y*K()}),copied:v=>v.files?setClip(v):setClip({text:v.text},{quiet:true}),play,media,
  typed:t=>{const c=codes.find(c=>t.endsWith(c));if(c)tell({t:'snippet',code:c})}};

/* ---------- keys, pointer and what is drawn over every window ---------- */
let want={},shortcuts=[],lockUntil=0,ctrlAt=0,ctrlAlone=false,capsWas=null;
const keyName=e=>e.code==='Space'?'Space':e.key.length===1?e.key.toUpperCase():({ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',Escape:'Esc'})[e.key]||e.key;
const comboOf=e=>[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Win',/^Key[A-Z]$/.test(e.code)?e.code[3]:/^Digit\d$/.test(e.code)?e.code[5]:keyName(e)].filter(Boolean).join('+').toLowerCase();
addEventListener('keydown',e=>{
  if(lockUntil>Date.now()){e.preventDefault();e.stopImmediatePropagation();return}
  const caps=e.getModifierState?.('CapsLock');if(want.capsPopup&&e.key==='CapsLock'&&!e.repeat)later(()=>tell({t:'caps',on:!capsWas}));capsWas=caps;
  if(e.key==='Control'&&!e.repeat){if(want.ctrl&&ctrlAlone&&Date.now()-ctrlAt<400){tell({t:'double_ctrl'});ctrlAlone=false}else ctrlAlone=true;ctrlAt=Date.now()}else ctrlAlone=false;
  const c=comboOf(e),hit=shortcuts.find(x=>x[1]===c);
  if(hit&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();if(hit[0]==='ring')done('ring');return tell({t:'shortcut',id:hit[0]})}
  if(want.keys&&!/^(Control|Alt|Shift|Meta|CapsLock)$/.test(e.key)){if(document.activeElement===pc.pcHost)tell({t:'typed'});fx({t:'key',text:keyName(e),ctrl:e.ctrlKey,alt:e.altKey,shift:e.shiftKey,win:e.metaKey})}
},true);
for(const t of ['keyup','keypress'])addEventListener(t,e=>{if(lockUntil>Date.now()){e.preventDefault();e.stopImmediatePropagation()}},true);
const fx=v=>{if(!pc.fx)return;try{pc.fx({payload:v})}catch{}};
addEventListener('pointermove',e=>{pointer=[e.clientX,e.clientY];if(want.moves)fx({t:'move',x:e.clientX*K(),y:e.clientY*K()});if(zoom)magnify()},true);
addEventListener('pointerdown',e=>{if(want.clicks)fx({t:'click',x:e.clientX*K(),y:e.clientY*K(),right:e.button===2});sessionAt=Date.now()},true);
let pointer=[0,0],zoom=null,fxFrame=null,fxT,sessionAt=Date.now();
const magnify=()=>{pc.desk.style.transformOrigin=`${pointer[0]}px ${pointer[1]}px`;pc.desk.style.transform=zoom?`scale(${zoom})`:''};
function effects(on){clearInterval(fxT);if(!on){fxFrame?.remove();fxFrame=null;pc.fx=null;return}if(fxFrame)return;fxFrame=document.createElement('iframe');fxFrame.className='fx';fxFrame.title='Pointer effects';fxFrame.srcdoc=pc.D.fx;pc.top.append(fxFrame);
  // its settings travel through localStorage, and a frame of the same page is not always told about a change
  let was='';fxT=setInterval(()=>{if(localStorage.fx!==was){was=localStorage.fx;fxFrame?.contentWindow?.dispatchEvent(new StorageEvent('storage',{key:'fx'}))}},200)}

/* ---------- screen ---------- */
const jpg=(c,type='image/jpeg')=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no('The picture could not be made'),type,.85));
const png=c=>jpg(c,'image/png');
const seen=[];const serveBlob=b=>{const u=URL.createObjectURL(b);seen.push(u);if(seen.length>200)URL.revokeObjectURL(seen.shift());return u};
const withUrl=p=>({...pc.info(p),url:pc.url(p)});
async function shot({what,area}){
  let c=await pc.picture(what==='window'?{only:pc.front||nope('Click in a window first')}:{}),a=area;if(what==='window'){const p=pc.front.p;a={x:p.x*K(),y:p.y*K(),w:p.w*K(),h:p.h*K()}}
  const text=pc.words(a||{x:0,y:0,w:c.width,h:c.height});if(a)c=pc.crop(c,a);const p=pc.put(at('AppData','clips'),`Screenshot ${Date.now()}.png`,await png(c),{words:text});done('shot');return {...withUrl(p),w:c.width,h:c.height}
}
function pickColour(){pc.picture().then(c=>{const x=c.getContext('2d',{willReadFrequently:true}),n=pc.make('<div class="dropper"><i></i></div>'),i=n.firstChild,hex=e=>{const [r,g,b]=x.getImageData(Math.round(e.clientX*K()),Math.round(e.clientY*K()),1,1).data;return '#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('')};
  const end=v=>{removeEventListener('keydown',k,true);n.remove();tell({t:'colour',...v})},k=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();end({})}};addEventListener('keydown',k,true);
  n.onpointermove=e=>{i.style.cssText=`left:${e.clientX}px;top:${e.clientY}px;color:${hex(e)}`};n.onpointerdown=e=>end(e.button?{}:{hex:hex(e)});pc.top.append(n)},()=>tell({t:'colour'}))}
let rec=null;
async function record(a){
  if(rec)nope('A recording is already running');let st;try{st=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:a.fps||30},audio:!!a.sound,preferCurrentTab:true})}catch{nope('The browser asks which tab to record. Nothing was chosen, so nothing was recorded')}
  const type=['video/mp4;codecs=avc1','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)),parts=[],r=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:8e6});r.ondataavailable=e=>parts.push(e.data);
  r.onstop=()=>{rec=null;st.getTracks().forEach(t=>t.stop());const b=new Blob(parts,{type:type.split(';')[0]});tell(b.size?{t:'recorded',file:pc.info(pc.put(at('Videos'),'SuperDock recording.'+(type.includes('mp4')?'mp4':'webm'),b))}:{t:'recorded',error:'Nothing was recorded'})};st.getVideoTracks()[0].onended=()=>r.state!=='inactive'&&r.stop();r.start(500);rec=r;return null}
function lockPc(sleep){
  const n=pc.make(`<button class="lockpc" aria-label="Unlock the PC">${sleep?'<p>The PC is asleep. Click to wake it</p>':`<img src="${pc.wall.src}" alt=""><b class="num">${new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</b><p>Click to unlock</p>`}</button>`);vault.lock();tell({t:'away',v:true});tell({t:'passlock'});n.onclick=()=>{n.remove();tell({t:'away',v:false})};pc.top.append(n);n.focus()}

/* ---------- files and jobs ---------- */
const jobs=new Map(),stop='Cancelled';
const tick=id=>{jobs.set(id,true);return part=>{if(jobs.get(id)===false)throw stop;tell({t:'progress',job:id,part})}};
const slow=async(id,ms=700)=>{const go=tick(id);for(let k=1;k<=8;k++){await wait(ms/8);go(k/8)}};
const down=(name,b,more)=>withUrl(pc.put(at('Downloads'),name,b,more));
const stem=p=>base(p).replace(/\.[^.]+$/,'');
const bitmap=async p=>{try{return await createImageBitmap(pc.blob(p))}catch{nope('The browser cannot open '+base(p))}};
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,Math.round(w)),height:Math.max(1,Math.round(h))});
async function convert({path,longest,how,job}){
  const im=await bitmap(path),turn=(how.turn===true?90:+how.turn||0)%360,side=turn%180!==0;let k=how.scale||1;if(longest)k=Math.min(1,longest/Math.max(im.width,im.height));tick(job)(.3);
  const w=im.width*k,h=im.height*k,c=canvas(side?h:w,side?w:h),x=c.getContext('2d'),type={JPG:'image/jpeg',PNG:'image/png',WebP:'image/webp'}[how.format]||nope('The browser cannot save that format');
  if(how.format==='JPG'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)}x.translate(c.width/2,c.height/2);x.rotate(turn*Math.PI/180);x.drawImage(im,-w/2,-h/2,w,h);
  let q=(how.quality||80)/100,out;do{out=await new Promise(r=>c.toBlob(r,type,q));q-=.1}while(how.max_bytes&&out.size>how.max_bytes&&q>.05&&how.format!=='PNG');if(how.max_bytes&&out.size>how.max_bytes)nope('It does not fit in that size. Choose a smaller longest side');
  return {...down(`${stem(path)}.${{JPG:'jpg',PNG:'png',WebP:'webp'}[how.format]}`,out),from:pc.info(path).size}}
async function cutOut({path,how,tolerance=24,job}){ // one colour, from the edges inwards
  const im=await bitmap(path),c=canvas(im.width,im.height),x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height),p=d.data,W=c.width,H=c.height,go=tick(job),far=how==='Flat colour'?tolerance:Math.max(tolerance,24),bg=[p[0],p[1],p[2]],near=i=>Math.max(Math.abs(p[i]-bg[0]),Math.abs(p[i+1]-bg[1]),Math.abs(p[i+2]-bg[2]))<=far;
  const edge=[0,W-1,(H-1)*W,H*W-1,W>>1,(H>>1)*W,(H>>1)*W+W-1,(H-1)*W+(W>>1)];if(edge.filter(k=>near(k*4)).length<6)only('Cutting a subject out of a busy picture');
  const seen=new Uint8Array(W*H),q=[];for(let k=0;k<W;k++)q.push(k,(H-1)*W+k);for(let k=0;k<H;k++)q.push(k*W,k*W+W-1);while(q.length){const k=q.pop();if(seen[k])continue;seen[k]=1;if(!near(k*4))continue;p[k*4+3]=0;const cx=k%W;if(cx)q.push(k-1);if(cx<W-1)q.push(k+1);if(k>=W)q.push(k-W);if(k<W*(H-1))q.push(k+W)}go(.9);x.putImageData(d,0,0);return down(stem(path)+' cut out.png',await png(c))}
const lib=src=>lib[src]??=new Promise((ok,no)=>{const n=document.createElement('script');n.src='lib/'+src;n.onload=ok;n.onerror=()=>{delete lib[src];no('A part of the playground did not load. Try again')};document.head.append(n)});
async function readQr(p){await lib('jsqr.js');const im=await bitmap(p),k=Math.min(1,1600/Math.max(im.width,im.height)),c=canvas(im.width*k,im.height*k),x=c.getContext('2d');x.drawImage(im,0,0,c.width,c.height);const d=x.getImageData(0,0,c.width,c.height),r=jsQR(d.data,d.width,d.height);return r?.data?[r.data]:[]}
const qr=t=>{const q=qrcode(0,'M');qrcode.stringToBytes=t=>[...new TextEncoder().encode(t)];try{q.addData(t);q.make()}catch{nope('That is too long for a QR code')}const n=q.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x+4} ${y+4}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+8} ${n+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`};
const undoOf=(did,moves)=>({undo:moves.length?log('moves',{did,moves}):0,n:moves.length,files:moves.map(m=>pc.info(m.to))});
const KINDS={image:'Pictures',video:'Videos',audio:'Music',pdf:'Documents',text:'Documents',zip:'Archives',other:'Other'};
const sorted=dir=>{const m={};for(const p of pc.ls(dir))if(!files.get(p).dir)(m[/^(docx|xlsx|pptx)$/.test(ext(p))?'Documents':KINDS[kind(p)]]??=[]).push(p);return m};
// the same signs as rename_plan in crates/core/src/files.rs: {n} to {nnnn} for a number, {name} for the old name
const plan=(paths,pattern)=>{let pat=pattern.trim();if(!pat)nope('Type the new name first');if(paths.length>1&&!pat.includes('{n'))pat+=' {n}';const names=new Set(),own=new Set(paths);return paths.map((p,k)=>{const e=ext(p),name=pat.replace(/\{(n{1,4})\}/g,(_,w)=>String(k+1).padStart(w.length,'0')).replaceAll('{name}',stem(p))+(e?'.'+e:''),to=up(p)+'\\'+name;if(/[\\/:*?"<>|]/.test(name))nope('A name cannot have any of these: \\ / : * ? " < > |');if(names.has(to.toLowerCase())||files.has(to)&&!own.has(to))nope(name+' already exists');names.add(to.toLowerCase());return {from:p,to}})};

/* ---------- PDF ---------- */
const pdfjs=async()=>{await lib('pdf.worker.min.js');await lib('pdf.min.js');return window.pdfjsLib};
const pdfOpen=async(b,password)=>{const L=await pdfjs();return L.getDocument({data:new Uint8Array(await b.arrayBuffer()),password:password||undefined,isEvalSupported:false,disableFontFace:false,standardFontDataUrl:undefined,verbosity:0}).promise};
pc.pdfPages=async(b,scale,password,go=()=>{})=>{const d=await pdfOpen(b,password),out=[];for(let n=1;n<=Math.min(d.numPages,200);n++){const p=await d.getPage(n),v=p.getViewport({scale}),c=canvas(v.width,v.height);await p.render({canvasContext:c.getContext('2d'),viewport:v,background:'#fff'}).promise;out.push(c);go(n/d.numPages)}return out};
const ranges=(t,count)=>{const out=[];for(const part of t.split(',')){const m=/^\s*(\d*)\s*(-?)\s*(\d*)\s*$/.exec(part);if(!m||!m[1]&&!m[3])nope('Type pages like 1-3, 5');const a=+m[1]||1,b=m[2]?+m[3]||count:a;if(a<1||a>count||b<1||b>count)nope(`This PDF has ${count} pages`);for(let k=a;a<=b?k<=b:k>=b;k+=a<=b?1:-1)out.push(k-1)}return out};
async function pdf(a){
  const {paths,text='',job}=a,go=tick(job),p=paths[0],did=a.do;go(.05);
  if(did==='Extract text'||did==='Pages to images'){let made;try{
    if(did==='Pages to images'){made=[];for(const [n,c] of (await pc.pdfPages(pc.blob(p),2,a.password,go)).entries())made.push(pc.info(pc.put(at('Downloads'),`${stem(p)} page ${n+1}.png`,await png(c))));return made}
    const d=await pdfOpen(pc.blob(p),a.password),out=[];for(let n=1;n<=d.numPages;n++){const t=await (await d.getPage(n)).getTextContent();out.push(t.items.map(x=>x.str+(x.hasEOL?'\n':'')).join(''));go(n/d.numPages)}return {text:out.join('\n\n')}}catch(e){if(e?.name==='PasswordException')nope('Type the password of this PDF first');throw e}}
  if(did==='Protect'||did==='Unlock')only('Putting a password on a PDF');if(did==='Searchable scan')only('Reading a scan');
  await lib('pdf-lib.min.js');const {PDFDocument,StandardFonts,rgb,degrees}=PDFLib,load=async p=>{try{return await PDFDocument.load(await pc.blob(p).arrayBuffer())}catch(e){nope(/encrypt/i.test(e?.message)?base(p)+' has a password. The playground cannot open it':base(p)+' is not a PDF the playground can read')}};
  const save=async(d,end)=>down(`${paths.length>1?'Files':stem(p)}${end}.pdf`,new Blob([await d.save()],{type:'application/pdf'})),pick=async(d,ns)=>{const o=await PDFDocument.create();for(const g of await o.copyPages(d,ns))o.addPage(g);return o};
  if(did==='Merge'){if(paths.length<2)nope('Choose two PDFs or more');const o=await PDFDocument.create();for(const [k,x] of paths.entries()){const d=await load(x);for(const g of await o.copyPages(d,d.getPageIndices()))o.addPage(g);go(k/paths.length)}return save(o,' merged')}
  if(did==='Images to PDF'){const o=await PDFDocument.create();for(const [k,x] of paths.entries()){const im=await bitmap(x),c=canvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);const e=await o.embedJpg(await (await jpg(c)).arrayBuffer()),z=Math.min(595/e.width,842/e.height),g=o.addPage([595,842]);g.drawImage(e,{x:(595-e.width*z)/2,y:(842-e.height*z)/2,width:e.width*z,height:e.height*z});go(k/paths.length)}return save(o,'')}
  const latin=t=>t.replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[^\x20-\x7e\xa0-\xff\u2022\u2013\u2014\u20ac]/g,'?');
  if(did==='To PDF'){const o=await PDFDocument.create(),f=await o.embedFont(StandardFonts.Helvetica),bold=await o.embedFont(StandardFonts.HelveticaBold);let g=o.addPage([595,842]),y=778;for(const q of a.paras){const z=q.h?[24,19,16][q.h-1]||14:11.5,font=q.h?bold:f;let l='';const out=l=>{if(y<70){g=o.addPage([595,842]);y=778}g.drawText(l,{x:q.li?80:64,y,size:z,font});y-=z*1.45};for(const w of latin((q.li?'\u2022 ':'')+q.t).split(/\s+/)){if(l&&font.widthOfTextAtSize(l+' '+w,z)>467){out(l);l=w}else l=l?l+' '+w:w}out(l);y-=z*.6}return save(o,'')}
  const d=await load(p),count=d.getPageCount(),pages=d.getPages();
  if(did==='Split'){const made=[];for(const [k,part] of (text.trim()?text.split(',').map(t=>ranges(t,count)):d.getPageIndices().map(n=>[n])).entries()){const o=await pick(d,part);made.push(pc.info(pc.put(at('Downloads'),`${stem(p)} part ${k+1}.pdf`,new Blob([await o.save()],{type:'application/pdf'}))))}return made}
  if(did==='Compress')return {...await save(d,' small'),from:pc.info(p).size};if(did==='Rotate'){pages.forEach(g=>g.setRotation(degrees((g.getRotation().angle+(a.turn||90))%360)));return save(d,' turned')}
  if(did==='Reorder')return save(await pick(d,ranges(text,count)),' new order');if(did==='Remove pages'){const gone=new Set(ranges(text,count)),stay=d.getPageIndices().filter(n=>!gone.has(n));if(!stay.length)nope('A PDF needs at least one page');return save(await pick(d,stay),' shorter')}
  const f=await d.embedFont(StandardFonts.HelveticaBold);if(/Watermark|Stamp/.test(did)&&!text.trim())nope('Type the text first');
  if(did==='Watermark'){const t=latin(text);for(const g of pages){const {width:w,height:h}=g.getSize(),z=Math.min(90,w*.9/f.widthOfTextAtSize(t,1)),l=f.widthOfTextAtSize(t,z);g.drawText(t,{x:w/2-l*.354,y:h/2-l*.354,size:z,font:f,rotate:degrees(45),opacity:.16,color:rgb(.2,.25,.35)})}return save(d,' marked')}
  if(did==='Page numbers'){pages.forEach((g,n)=>{const t=`${n+1} / ${count}`;g.drawText(t,{x:g.getWidth()/2-f.widthOfTextAtSize(t,10)/2,y:24,size:10,font:f})});return save(d,' numbered')}
  if(did==='Stamp'){const g=pages[0],t=latin(text),w=f.widthOfTextAtSize(t,20),x=g.getWidth()-w-60,y=g.getHeight()-70;g.drawRectangle({x:x-12,y:y-10,width:w+24,height:36,borderWidth:2,borderColor:rgb(.75,.15,.12)});g.drawText(t,{x,y,size:20,font:f,color:rgb(.75,.15,.12)});return save(d,' stamped')}
  if(did==='Crop'){const k=Math.max(0,Math.min(40,a.share))/100;for(const g of pages){const {x,y,width:w,height:h}=g.getMediaBox();g.setCropBox(x+w*k,y+h*k,w*(1-2*k),h*(1-2*k))}return save(d,' cropped')}
  if(did==='Sign'){const e=await d.embedPng(await pc.blob(a.sign).arrayBuffer()),g=pages.at(-1),w=Math.min(180,g.getWidth()/3),h=w*e.height/e.width;g.drawImage(e,{x:g.getWidth()-w-56,y:56,width:w,height:h});return save(d,' signed')}
  nope('SuperDock does not know that PDF tool')}

/* ---------- video: the browser plays the part and records it again ---------- */
const until=(n,t)=>new Promise((ok,no)=>{n.addEventListener(t,ok,{once:true});n.addEventListener('error',()=>no('The browser cannot play that video'),{once:true})});
const film=async p=>{const v=document.createElement('video');v.playsInline=true;v.preload='auto';const r=until(v,'loadeddata');v.src=pc.url(p);await r;return v};
async function video(a){
  const go=tick(a.job),{paths}=a,did=a.do,first=await film(paths[0]),long=first.duration,start=Math.max(0,a.start||0),end=Math.min(long,a.end>0?a.end:long);if(end-start<.1)nope('Choose a longer part');
  if(did==='GIF'){if(end-start>30)nope('A GIF can be 30 seconds long. Choose a shorter part');const k=Math.min(1,480/first.videoWidth),c=canvas(first.videoWidth*k,first.videoHeight*k),x=c.getContext('2d',{willReadFrequently:true}),fr=[],n=Math.max(1,Math.floor((end-start)*10));for(let i=0;i<n;i++){const r=until(first,'seeked');first.currentTime=start+i/10+.001;await r;x.drawImage(first,0,0,c.width,c.height);fr.push(gifFrame(x.getImageData(0,0,c.width,c.height).data));go((i+1)/n)}return down(stem(paths[0])+'.gif',gif(c.width,c.height,fr))}
  if(did==='Join'&&paths.length<2)nope('Choose two videos or more');
  const high={'1080p':1080,'720p':720,'Fit 25 MB':720}[did],sound=did!=='Mute',pic=did!=='Audio only',types=pic?['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm']:['audio/mp4','audio/webm;codecs=opus'],type=types.find(t=>MediaRecorder.isTypeSupported(t)),k=Math.min(1,(high||1e4)/first.videoHeight),c=canvas(Math.floor(first.videoWidth*k/2)*2,Math.floor(first.videoHeight*k/2)*2),x=c.getContext('2d'),ac=new AudioContext(),dest=ac.createMediaStreamDestination(),tracks=[...(pic?c.captureStream(30).getTracks():[]),...(sound||!pic?dest.stream.getTracks():[])];
  const clips=did==='Join'?paths:[paths[0]],total=did==='Join'?null:end-start,rate=did==='Fit 25 MB'?Math.min(6e6,25e6*8*.85/(end-start)):8e6,parts=[],r=new MediaRecorder(new MediaStream(tracks),{mimeType:type,videoBitsPerSecond:rate});r.ondataavailable=e=>parts.push(e.data);const over=new Promise(ok=>{r.onstop=ok});
  try{await ac.resume();for(const [n,p] of clips.entries()){const v=n?await film(p):first,from=total?start:0,to=total?end:v.duration;ac.createMediaElementSource(v).connect(dest);if(from){const s=until(v,'seeked');v.currentTime=from;await s}const draw=()=>{const z=Math.max(c.width/v.videoWidth,c.height/v.videoHeight);x.drawImage(v,(c.width-v.videoWidth*z)/2,(c.height-v.videoHeight*z)/2,v.videoWidth*z,v.videoHeight*z)};draw();r.state==='inactive'?r.start(250):r.resume();await v.play();let seen=-1,moved=Date.now();while(!v.ended&&v.currentTime<to){if(v.currentTime!==seen){seen=v.currentTime;moved=Date.now()}else if(Date.now()-moved>8e3)nope('The browser stopped playing that video. Try again');if(v.paused)await v.play();/* the browser may pause a video nobody sees */draw();go((n+(v.currentTime-from)/(to-from))/clips.length);await wait(16)}v.pause();r.pause()}}
  finally{if(r.state!=='inactive')r.stop();await over;ac.close()}
  const b=new Blob(parts,{type:type.split(';')[0]});if(b.size<500)nope('The browser recorded nothing. Try again, or use the installed app');const e=type.includes('mp4')?pic?'mp4':'m4a':pic?'webm':'ogg';
  return down(did==='Join'?'Joined.'+e:`${stem(paths[0])}${{MP4:' cut','1080p':' 1080p','720p':' 720p',Mute:' muted','Fit 25 MB':' small'}[did]||''}.${e}`,b)}
// 216 fixed colours with a small ordered pattern, so skies do not turn into bands
const gifFrame=d=>{const o=new Uint8Array(d.length/4);for(let i=0;i<o.length;i++){const q=(((i%4)*5+(i>>2)*3)%16)/16*51-25,c=v=>Math.max(0,Math.min(5,Math.round((v+q)/51)));o[i]=c(d[i*4])*36+c(d[i*4+1])*6+c(d[i*4+2])}return o};
function gif(w,h,frames){ // shortcut: codes keep nine bits, so files are large; write a full LZW if GIF size starts to matter
  const out=[],u16=v=>[v&255,v>>8];out.push(new Uint8Array([71,73,70,56,57,97,...u16(w),...u16(h),0xf7,0,0,...Array.from({length:256},(_,n)=>n<216?[Math.floor(n/36)*51,Math.floor(n/6)%6*51,n%6*51]:[0,0,0]).flat(),33,255,11,...[...'NETSCAPE2.0'].map(c=>c.charCodeAt(0)),3,1,0,0,0]));
  for(const f of frames){out.push(new Uint8Array([33,249,4,4,10,0,0,0,44,0,0,0,0,...u16(w),...u16(h),0,8]));const by=[];let acc=0,n=0;const put=v=>{acc|=v<<n;n+=9;while(n>=8){by.push(acc&255);acc>>>=8;n-=8}};for(let i=0;i<f.length;i++){if(i%250===0)put(256);put(f[i])}put(257);if(n)by.push(acc&255);for(let i=0;i<by.length;i+=255){const s=by.slice(i,i+255);out.push(new Uint8Array([s.length,...s]))}out.push(new Uint8Array([0]))}
  out.push(new Uint8Array([59]));return new Blob(out,{type:'image/gif'})}

/* ---------- passwords: in memory only, never written anywhere ---------- */
const vault={pin:null,open:false,list:[],tries:0,at:0,
  wait(){const p=this.tries<5?0:Math.min(3600,30*2**Math.min(this.tries-5,7));return Math.max(0,Math.ceil(p-(Date.now()-this.at)/1e3))},lock(){this.open=false},
  state(){return {made:this.pin!=null,open:this.open,wait:this.wait(),list:this.open?this.list.map(({password,...l})=>l).sort((a,b)=>a.site.localeCompare(b.site)):null}},
  good(p){if(p.length<6)nope('Use at least 6 numbers or letters');if([0,1,-1].some(d=>[...p].every((c,n)=>!n||c.charCodeAt(0)-p.charCodeAt(n-1)===d)))nope('That is too easy to guess. Mix the numbers')},
  enter(p){const w=this.wait();if(w)nope(`Too many wrong tries. Wait ${w} seconds`);if(this.pin==null)nope('Choose a PIN first');if(p!==this.pin){this.tries++;this.at=Date.now();const w=this.wait();nope(w?`Wrong PIN. Wait ${w} seconds`:'Wrong PIN')}this.tries=0}};
const sealKey=async(pw,salt)=>crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:6e5,hash:'SHA-256'},await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const pass={
  pass_state:()=>vault.state(),pass_lock(){vault.lock();return vault.state()},pass_new({pin}){if(vault.pin!=null)nope('There is a PIN already');vault.good(pin);vault.pin=pin;vault.open=true;return vault.state()},
  pass_open({pin}){vault.open=false;vault.enter(pin);vault.open=true;return vault.state()},pass_reset(){Object.assign(vault,{pin:null,open:false,list:[],tries:0});return vault.state()},
  pass_pin({old,pin}){vault.good(pin);vault.enter(old);vault.pin=pin;return vault.state()},pass_see:({id})=>one(id).password,pass_copy({id,what}){setClip({text:what==='user'?one(id).user:one(id).password},{hidden:true})},
  pass_save({id,site,user,password,note}){site=site.trim();if(!site)nope('Type the website or app first');if(id){const l=one(id);Object.assign(l,{site,user:user.trim(),note,at:Date.now()});if(password)l.password=password}else{if(!password)nope('Type a password, or make one');vault.list.push({id:Math.max(0,...vault.list.map(l=>l.id))+1,site,user:user.trim(),password,note,at:Date.now()})}done('pass');return vault.state()},
  pass_remove({id}){vault.list=vault.list.filter(l=>l.id!==id);return vault.state()},
  async pass_export({password}){if(password.length<12)nope('Use at least 12 letters for the file');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),d=await crypto.subtle.encrypt({name:'AES-GCM',iv},await sealKey(password,salt),new TextEncoder().encode(JSON.stringify(vault.list)));return pc.put(at('Documents'),`SuperDock passwords ${Math.floor(Date.now()/1e3)}.sdpass`,JSON.stringify({salt:[...salt],iv:[...iv],data:[...new Uint8Array(d)]}))},
  async pass_import({path,password}){let more;try{const f=JSON.parse(await pc.blob(path).text());more=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(f.iv)},await sealKey(password,new Uint8Array(f.salt)),new Uint8Array(f.data))))}catch{nope('Wrong password for this file, or it is not a copy made here')}let n=0;for(const l of more)if(!vault.list.some(x=>x.site===l.site&&x.user===l.user&&x.password===l.password)){vault.list.push({...l,id:Math.max(0,...vault.list.map(l=>l.id))+1});n++}return {n,state:vault.state()}}
};
const one=id=>vault.list.find(l=>l.id===id)||nope('That is not in the list anymore');

/* ---------- a sample coding agent. It follows a script, but it waits for real answers ---------- */
const SHOP=at('Projects','shop-site');
const agent={sessions:[],pending:[],linked:[{name:'Claude',file:at('.claude','settings.json'),on:true}],n:0,wait:new Map(),
  tell(){tell({t:'agents',v:{sessions:this.sessions,pending:this.pending}})},
  ask(p){const id='ask'+ ++this.n;this.now.state='waiting';this.pending.push({id,session:this.now.key,sub:'',agent:'Claude',name:'Claude',project:'shop-site',at:Date.now(),kind:'permission',fromSub:false,edits:false,questions:null,preview:null,tool:'',...p});this.tell();return new Promise(ok=>this.wait.set(id,ok))},
  async start(){
    if(this.busy){pc.focus(this.win);return}this.busy=true;const key='claude:'+Date.now(),w=this.win=pc.open('custom',{name:'Coding agent (sample)',icon:'robot',size:[560,330],html:'',start:(w,n)=>{n.innerHTML='<pre class="term" tabindex="0"></pre>'}}),out=w.main.querySelector('pre'),say=t=>{out.textContent+=t+'\n';out.scrollTop=out.scrollHeight};
    const me=this.now={key,agent:'Claude',name:'Claude',cwd:SHOP,project:'shop-site',state:'working',task:'Add a gift note to the checkout',doing:'Reading checkout.js',reply:'',model:'sample script',start:Date.now(),at:Date.now(),add:0,del:0,files:0,subs:0};this.sessions=[me,...this.sessions];const go=(d,m={})=>{Object.assign(me,{state:'working',doing:d,at:Date.now()},m);say('* '+d);this.tell()};
    say('This is a script that behaves like a coding agent. It has no model behind it.\n\n> Add a gift note to the checkout\n');go('Reading checkout.js');await wait(2600);
    let r=await this.ask({tool:'Edit',edits:true,preview:{kind:'diff',file:SHOP+'\\checkout.js',del:['  return {total,items:cart.items};'],add:["  const note=(cart.note||'').slice(0,200);",'  return {total,note,items:cart.items};'],more:0}});
    if(r.choice==='allow'||r.choice==='edits'){const p=SHOP+'\\checkout.js';if(files.has(p))files.set(p,{blob:new Blob([(await pc.blob(p).text()).replace('  return {total,items:cart.items};',"  const note=(cart.note||'').slice(0,200);\n  return {total,note,items:cart.items};")],{type:'text/plain'}),at:Date.now()});go('Changed checkout.js',{files:1,add:2,del:1})}else go('Left checkout.js as it was'+(r.message?': '+r.message:''));await wait(2200);
    r=await this.ask({kind:'question',tool:'AskUserQuestion',questions:[{q:'How long may a gift note be?',header:'Length',multi:false,options:[{label:'200 letters',info:'Fits on one card'},{label:'500 letters',info:'Needs a second card'}]}]});go('Using '+(r.answers?.[0]?.[0]||'200 letters'));await wait(1800);
    r=await this.ask({tool:'Bash',preview:{kind:'command',text:'npm test'}});if(r.choice==='allow'){go('Running npm test');await wait(1800);say('  12 checks passed')}else say('  Tests were not run');
    r=await this.ask({tool:'Bash',preview:{kind:'command',text:'rm -rf dist && npm run build'}});go(r.choice==='allow'?'Building the site again':'Kept the old build');await wait(1800);
    Object.assign(me,{state:'done',doing:'',at:Date.now(),reply:me.files?'The checkout now keeps a gift note.':'I changed nothing, as you asked.'});say('\n'+me.reply);this.tell();this.busy=false},
  usage(){const t=(a,b,c)=>({sent:a,written:b,cached:c});return [{name:'Claude',used:{today:t(42e4,118e3,51e5),week:t(19e5,52e4,22e6),hours5:t(21e4,64e3,19e5),days:[31e4,42e4,18e4,51e4,36e4,29e4,538e3],last:Date.now()-6e4,limits:[{percent:38,minutes:300,ends:Date.now()+96e5},{percent:21,minutes:10080,ends:Date.now()+3e8}]}}]}};

/* ---------- the assistant: fixed sample answers, so it is clear what it can ask for ---------- */
const DTOOLS=[['find','look for apps and files'],['open','open something'],['list_folder','see what is in a folder'],['read_file','read a file'],['write_file','save a new file in Downloads'],['read_clipboard','read your clipboard'],['copy','change your clipboard'],['open_windows','see your open windows'],['add_task','add a task'],['add_note','add to your note'],['set_volume','change the volume'],['run_command','run a command']];
const dk={messages:[],asks:new Map(),n:0,stop:false};
async function docky({text,context,tools}){
  dk.messages.push({role:'user',text});dk.stop=false;await wait(700);const t=text.toLowerCase();let m,say='The practice PC has no language model, so I answer from a short script. Try "add a task to buy lemons", "set the volume to 30", "which windows are open" or "find budget". In the installed app you connect a model of your own.';
  const may=async(tool,detail)=>{if(tools===false)return false;if((saved['docky.allow']||[]).includes(tool))return true;const id='d'+ ++dk.n;tell({t:'docky_ask',id,tool,wants:DTOOLS.find(x=>x[0]===tool)[1],detail,always:tool!=='run_command'});const yes=await new Promise(ok=>dk.asks.set(id,ok));tell({t:'docky_asked',id});return yes};
  if(m=/(?:add|make|new) (?:a )?task(?: to|:)? (.+)/i.exec(text)){if(await may('add_task',m[1])){tell({t:'add_task',text:m[1]});say=`Done. "${m[1]}" is on your task list.`}else say='All right, I left your tasks alone.'}
  else if(m=/volume\D+(\d+)/.exec(t)){const v=Math.min(100,+m[1]);if(await may('set_volume',v+'%')){pc.set({vol:v,muted:false});say=`The volume is ${v} now.`}else say='All right, the volume stays as it is.'}
  else if(/window|open now/.test(t)){if(await may('open_windows','')){say=pc.wins.map(w=>`- ${w.name}: ${w.title}`).join('\n')||'No windows are open.'}else say='All right, I did not look.'}
  else if(m=/(?:find|where is|open) (?:my |the )?(.+?)\??$/i.exec(text)){const r=find(m[1]);if(!await may('find',m[1]))say='All right, I did not look.';else if(!r.length)say=`I found nothing called "${m[1]}".`;else if(/^open/.test(t)&&await may('open',r[0].target)){start(r[0].target);say=`${r[0].name} is open.`}else say=r.slice(0,5).map(x=>'- '+x.name).join('\n')}
  else if(context)say=`I got this text from you, ${context.length} letters long. A real model could sum it up. I am only a sample.`;
  if(dk.stop)nope('Stopped');dk.messages.push({role:'assistant',text:say});return say}

/* ---------- apps, windows and programs ---------- */
const appIcon=n=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#2f6fd0"/><g transform="translate(10 10) scale(.109375)" fill="#fff">${document.querySelector('#i-'+n)?.innerHTML||''}</g></svg>`);
const used=new Map();
const find=text=>{const q=text.trim().toLowerCase(),A=Object.entries(pc.APPS).map(([k,a])=>({name:a.name,target:'app:'+k,source:'app'})),F_=[...files.keys()].filter(p=>p.startsWith(HOME)&&!p.includes('AppData')&&!files.get(p).dir).map(p=>({name:base(p),target:p,source:'file'}));const hit=x=>{const n=x.name.toLowerCase();return !q?0:n.startsWith(q)?3:n.includes(' '+q)?2:n.includes(q)?1:-1};return [...A,...(q?F_:[])].filter(x=>hit(x)>=0).sort((a,b)=>hit(b)-hit(a)||(used.get(b.target)||0)-(used.get(a.target)||0))};
const start=t=>{used.set(t,(used.get(t)||0)+1);t.startsWith('app:')?pc.open(t.slice(4)):pc.openPath(t)};
const recents=[];const recent=w=>{if(w.app==='custom'||w.app==='guide')return;const k='app:'+w.app,n=recents.findIndex(r=>r.path===k);if(n>=0)recents.splice(n,1);recents.unshift({name:pc.APPS[w.app].name,path:k});recents.length=Math.min(recents.length,8)};
const seconds={};let frontAt=Date.now(),frontWas='';const usedNow=()=>{if(frontWas)seconds[frontWas]=(seconds[frontWas]||0)+(Date.now()-frontAt)/1e3;frontAt=Date.now();frontWas=pc.front?.name||''};
const win=id=>pc.wins.find(w=>w.id===id)||nope('That window is closed');
const rect=w=>({x:Math.round(w.p.x*K()),y:Math.round(w.p.y*K()),w:Math.round(w.p.w*K()),h:Math.round(w.p.h*K())}),put=(w,r)=>{if(w.max){w.max=false;w.el.classList.remove('max')}pc.place(w,{x:r.x/K(),y:r.y/K(),w:r.w/K(),h:r.h/K()})};
const startup=[['Cloud backup','C:\\Program Files\\Backup\\backup.exe /quiet',true],['Chat','C:\\Program Files\\Chat\\chat.exe --hidden',true],['Printer helper','C:\\Program Files\\Printer\\helper.exe',false]].map(([name,command,on],n)=>({id:'s'+n,name,command,on,can:true}));
let installed=[['Photo editor','Blue Lamp',412e3,'4.2'],['Chat','Tern Software',288e3,'11.0'],['Old printer driver','Paper Works',96e3,'2.1'],['Map viewer','Compass Labs',154e3,'7.3'],['Chess','Quiet Games',61e3,'1.8']].map(([name,maker,size,version],n)=>({key:'k'+n,name,maker,size,version,folder:`C:\\Program Files\\${name}`}));
let background=[['Chat',4,612e6,.012,false],['Cloud backup',2,184e6,.031,false],['Windows Explorer',1,143e6,.006,true],['Security service',2,231e6,.009,true],['Printer helper',1,48e6,0,false]];
const running=()=>[...background.map(([name,processes,memory,cpu,keep])=>({name,processes,memory:wobble(memory,memory*.04,0,1e12),cpu:wobble(cpu,.008,0,1),keep})),...[...new Set(pc.wins.map(w=>w.name))].map(name=>({name,processes:1,memory:wobble(9e7,6e6,1e7,1e9),cpu:wobble(.01,.015,0,1),keep:false}))];
let ports=[[3000,4120,'Dev server',true],[5432,2208,'Database',false],[8080,6014,'Web preview',true]].map(([port,pid,app,open])=>({port,pid,app,open}));
let updates=[{name:'Photo editor',id:'BlueLamp.PhotoEditor',have:'4.2',new:'4.3'},{name:'Map viewer',id:'CompassLabs.MapViewer',have:'7.3',new:'7.4'}];
let junk=[{id:'temp',name:'Temporary files',info:'Left behind by apps that were closed',path:at('AppData','Temp'),bytes:1.42e9},{id:'thumbs',name:'Picture previews',info:'Windows makes them again',path:at('AppData','Previews'),bytes:236e6},{id:'web',name:'Web cache',info:'Pages load a little slower once',path:at('AppData','Web'),bytes:684e6}];
let keys=[],outs=[{id:'o1',name:'Speakers',on:true},{id:'o2',name:'Monitor (HDMI)',on:false}],vpn=[{name:'Office',on:false}],watched=[],screens=[{id:'d1',name:'Built-in screen',main:true,hz:60,rates:[48,60,120]}],tints={},shared=null,packs=[];
const live={cpu:.24,memory:.56,graphics:.12,busy:.08,down:9e5,up:12e4};
const stats=()=>{live.cpu=wobble(live.cpu,.12,.03,.9);live.memory=wobble(live.memory,.01,.45,.72);live.graphics=wobble(live.graphics,.1,.01,.7);live.busy=wobble(live.busy,.1,.01,.8);live.down=s.wifi?wobble(live.down,9e5,2e4,6e6):0;live.up=s.wifi?wobble(live.up,1e5,4e3,8e5):0;const total=16*2**30;return {cpu:live.cpu,memory:live.memory,memory_used:Math.round(total*live.memory),memory_total:total,graphics:live.graphics,disk:.65,disk_busy:live.busy,disk_read:live.busy*9e7,disk_write:live.busy*3e7,down:live.down,up:live.up,wifi:s.wifi?'Home':null,signal:s.wifi?86:null}};
const radios=()=>[{kind:'wifi',on:s.wifi,can:true},{kind:'bluetooth',on:s.bt,can:true}];
const lines=(n,f)=>Array.from({length:n},(_,k)=>f(k-n+1)).flat();

/* ---------- the command line ---------- */
pc.shell=async(cmd,cwd,say)=>{
  const [c,...r]=(cmd.match(/"[^"]*"|\S+/g)||[]).map(x=>x.replace(/^"|"$/g,'')),rest=r.join(' '),full=p=>!p?cwd:/^[a-z]:/i.test(p)?p:p==='~'?HOME:p.split(/[\\/]/).reduce((d,x)=>x==='..'?up(d)||d:x==='.'||!x?d:d+'\\'+x,cwd),real=p=>[...files.keys()].find(k=>k.toLowerCase()===full(p).toLowerCase().replace(/\\$/,'')),need=p=>real(p)||nope(`${p} was not found`);
  if(!c)return cwd;try{switch(c.toLowerCase()){
    case 'help':say('dir, cd, type, echo, mkdir, copy, move, del, start, tree, date, whoami, ipconfig, cls');break;
    case 'dir':case 'ls':{const d=rest?need(rest):cwd;for(const p of pc.ls(d))say(`${files.get(p).dir?'<folder>':String(pc.info(p).size).padStart(10)}  ${base(p)}`);say(`${pc.ls(d).length} items in ${d}`);break}
    case 'cd':{const p=rest?need(rest):cwd;if(!files.get(p)?.dir)nope('That is not a folder');return p}
    case 'type':case 'cat':{const p=need(rest);if(kind(p)!=='text')nope('That is not a text file');say(await pc.blob(p).text());break}
    case 'echo':{const m=/^echo\s+(.*?)\s*>\s*(.+)$/i.exec(cmd);if(m){const p=full(m[2].trim());files.delete(p);pc.put(up(p),base(p),m[1]);say('Written to '+base(p))}else say(rest);break}
    case 'mkdir':case 'md':if(!rest)nope('Type a name for the folder');pc.mkdir(full(rest));pc.changed();break;
    case 'copy':case 'cp':pc.copy(need(r[0]),real(r[1])||cwd);say('1 file copied');break;case 'move':case 'mv':{const a=need(r[0]),t=real(r[1]);pc.move(a,t&&files.get(t).dir?pc.free(t,base(a)):full(r[1]));say('1 file moved');break}
    case 'del':case 'rm':pc.recycle(need(r.filter(x=>x[0]!=='-').join(' ')));say('Moved to the Recycle Bin');break;case 'start':case 'open':pc.openPath(need(rest));break;
    case 'tree':for(const p of pc.under(cwd).sort())say('  '.repeat(p.slice(cwd.length).split('\\').length-1)+base(p));break;
    case 'date':say(new Date().toLocaleString());break;case 'whoami':say('desk-pc\\maya');break;case 'ipconfig':say(s.wifi?'Wi-Fi: Home\nIPv4 address: 192.168.1.24':'Not connected');break;case 'pwd':say(cwd);break;case 'cls':break;
    default:say(`The practice PC does not know "${c}". Type help to see what it knows.`)}}catch(e){say(typeof e==='string'?e:'That did not work')}return cwd};

/* ---------- the server for AI tools ---------- */
const mc={on:false,stdio:true,http:false,port:8765,folders:[{path:at('Documents'),write:false}],skip:['private'],paused:false,gentle:true,clients:[],n:0},MK=[['claude-code','Claude Code'],['cursor','Cursor'],['other','Another client']];
const MTOOLS=[['search','search','Finds files by name or by the words in them.'],['list_folder','read','Lists what is in a folder.'],['read_file','read','Reads a text file.'],['write_file','files','Saves a file. Replacing one asks you first.'],['open_windows','desktop','Lists the open windows.'],['copy','desktop','Puts text on the clipboard.'],['system','advanced','Shows memory, processor and disk.'],['status','','Says what this client may do.']];
const mcp={
  state(){const inside=mc.on?mc.folders.flatMap(f=>pc.under(f.path)).filter(p=>!files.get(p).dir):[];return {...mc,url:`http://127.0.0.1:${mc.port}/mcp`,running:{http:mc.on&&mc.http,stdio:mc.on&&mc.stdio},error:null,folders:mc.folders.map(f=>({...f,there:files.has(f.path),system:false})),always:['node_modules','target'],index:{doing:!mc.on?'off':mc.paused?'paused':'ready',files:inside.length,folders:mc.folders.length,read:inside.filter(p=>kind(p)==='text').length,waiting:0,bytes:inside.reduce((n,p)=>n+pc.info(p).size,0)},clients:mc.clients.map(c=>({...c,seen:null,live:[]})),asks:[],tools:MTOOLS.map(([name,can,about])=>({name,can:can||null,about})),kinds:MK.map(([id,name])=>({id,name})),suggest:['Downloads','Desktop','Pictures'].map(n=>({name:n,path:at(n)})).filter(x=>!mc.folders.some(f=>f.path===x.path))}},
  run(name,a){const c=mc.clients.find(c=>c.id===a.id);switch(name){case 'mcp_catalog':case 'mcp_reindex':case 'mcp_client_key':case 'mcp_answer':return null;
    case 'mcp_set':{const v={...mc};for(const k of ['on','stdio','http','paused','gentle'])if(k in a)v[k]=a[k];if('port' in a){if(a.port<1024||a.port>65535)nope('Choose a port from 1024 to 65535');v.port=a.port}if(!v.stdio&&!v.http)nope('Leave at least one way to connect on');Object.assign(mc,v);break}
    case 'mcp_folder':{mc.folders=a.remove?mc.folders.filter(f=>f.path!==a.path):mc.folders.some(f=>f.path===a.path)?mc.folders.map(f=>f.path===a.path?{...f,write:!!a.write}:f):[...mc.folders,{path:a.path,write:false}];break}case 'mcp_skip':mc.skip=a.list;break;
    case 'mcp_client_add':{const id='c'+ ++mc.n;mc.clients.push({id,name:MK.find(k=>k[0]===a.kind)[1],kind:a.kind,can:['read','search'],folders:null,set:false,file:a.kind==='other'?null:at('.'+a.kind,'mcp.json')});return id}
    case 'mcp_client_set':if('can' in a)c.can=a.can;if('folders' in a)c.folders=a.folders;break;case 'mcp_client_remove':mc.clients=mc.clients.filter(x=>x!==c);break;case 'mcp_write':c.set=!!a.on;break;
    case 'mcp_snippet':return {text:JSON.stringify({mcpServers:{superdock:a.way==='http'?{url:`http://127.0.0.1:${mc.port}/mcp`,headers:{Authorization:'Bearer sample-key'}}:{command:'C:/Program Files/SuperDock/superdock.exe',args:['--mcp',c.id]}}},null,2),file:c.file,then:'Then start the client again.'};
    case 'mcp_test':only('Connecting an AI tool')}return mcp.state()}};

/* ---------- every request, by its name ---------- */
const nothing=()=>null,open_=p=>{const f=files.get(p);if(!f)nope(base(String(p))+' is not there anymore');pc.openPath(p)};
const API={
  async boot(){await pc.fill();const first=!sessionStorage.sd;let kept={};try{kept=JSON.parse(sessionStorage.sd||'{}')}catch{}for(const k of ['x.tray','x.clips'])if(kept[k])kept[k]=kept[k].filter(x=>!(x.path&&!files.has(x.path)||x.files));
    const d=(n,h,m)=>{const x=new Date();x.setDate(x.getDate()+n);x.setHours(h,m,0,0);return x.toISOString()},h=new Date().getHours();
    if(first)kept={'x.events':[{at:d(0,Math.min(23,h+1),30),name:'Design review'},{at:d(1,10,0),name:'Team lunch'},{at:d(2,16,15),name:'Collect the keys'}],'p.agSeen':['Claude']};
    Object.assign(saved,kept);pc.wallpaper(at('Pictures','Golden hour.jpg'));pc.paint();show();later(()=>{devices();level();tellDrives();tell({t:'guard',v:[]});agent.tell()},400);pc.open(innerWidth>=1180?'guide':'notes');
    return {settings:kept,version:pc.D.version,user:'Maya',pc:'Desk PC',places:Object.fromEntries(['Downloads','Documents','Desktop','Pictures'].map(k=>[k,at(k)])),autostart:true,battery:battery(),screen:{x:0,y:0,w:Math.round(innerWidth*K()),h:Math.round(innerHeight*K())},crashed:false,signed:false,back:false,data:at('AppData','SuperDock')}},
  save({values}){Object.assign(saved,values);const keep=Object.fromEntries(Object.entries(saved).filter(([k])=>!/^docky\.key/.test(k)));try{sessionStorage.sd=JSON.stringify(keep)}catch{}}, // shortcut: settings last until the tab closes, and files start fresh on a reload
  shape:nothing,screen:()=>({x:0,y:0,w:Math.round(innerWidth*K()),h:Math.round(innerHeight*K())}),pointer:()=>pointer.map(v=>Math.round(v*K())),active:nothing,rest:nothing,awake:nothing,back(){pc.field?.isConnected&&pc.field.focus({preventScroll:true})},
  async backdrop({area,again}){const c=await pc.picture({same:again});return c?serveBlob(await jpg(pc.crop(c,area))):null},want(a){want=a},effects:({on})=>effects(on),shortcuts({list}){const bad=[],seen=new Set();shortcuts=list.flatMap(([id,k])=>{const c=k.toLowerCase().replace('escape','esc');if(seen.has(c)||/\bwin\b/.test(c)){bad.push(id);return []}seen.add(c);return [[id,c]]});return bad},codes(a){codes=a.codes.filter(c=>c.length>1)},cancel({job}){jobs.set(job,false)},
  autostart:nothing,desktop_shortcut(){if(!files.has(at('Desktop','SuperDock.lnk')))pc.put(at('Desktop'),'SuperDock.lnk',' ')},quit:()=>pc.quit(),restart:()=>location.reload(),log_page({text}){(pc.errors??=[]).push(text);console.warn(text)},
  copy:({text,private:hidden})=>setClip({text},{hidden}),copy_files:({paths})=>setClip({files:paths}),async copy_picture({path}){const im=await bitmap(path),c=canvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);const b=await png(c);clip={files:[path]};await navigator.clipboard?.write([new ClipboardItem({'image/png':b})]).catch(()=>{})},
  paste(){if(!clip)nope('Nothing is copied yet');if(clip.files){const d=pc.front?.dir||nope('Open a folder to paste files into');clip.files.forEach(p=>pc.copy(p,d));return}pc.type(clip.text)},expand:({erase,text})=>pc.type(text,undefined,erase),press:nothing,forget_clip({path}){if(path.includes('\\clips\\'))files.delete(path)},
  shot,pick_colour:pickColour,read_screen:({area})=>pc.words(area),async read_picture({path}){const w=files.get(path)?.words,c=await readQr(path).catch(()=>[]);if(w==null&&!c.length)only('Reading the words in this picture');return [w,...c].filter(Boolean).join('\n')},record,record_pause:({on})=>{rec&&(on?rec.pause():rec.resume())},record_stop:()=>{rec?.stop()},
  magnify({zoom:z}){zoom=z||null;magnify()},dim({percent}){pc.shade.style.opacity=(percent||0)/100;pc.shade.style.zIndex=(pc.front?.el.style.zIndex||1)-1},async peek({id}){const w=win(id),c=await pc.picture({only:w}),r=rect(w),o=canvas(360,360*r.h/r.w);o.getContext('2d').drawImage(c,r.x,r.y,r.w,r.h,0,0,o.width,o.height);return serveBlob(await jpg(o))},
  windows:()=>pc.wins.map(w=>({id:w.id,title:w.title,app:w.name,pid:100+w.id,minimized:w.min})),bring:({id})=>pc.focus(win(id)),close_window:({id})=>pc.close(win(id)),front:()=>pc.front?{app:pc.front.name,title:pc.front.title,pid:100+pc.front.id}:{app:'',title:'',pid:0},
  snap({to}){const w=pc.front||nope('Click in a window first'),old=rect(w),H=innerHeight-(s.bar?0:48);put(w,{x:to[0]*innerWidth*K(),y:to[1]*H*K(),w:to[2]*innerWidth*K(),h:to[3]*H*K()});return {id:w.id,app:w.name,old}},unsnap:({id,old})=>put(win(id),old),layout:()=>pc.wins.filter(pc.shown).map(w=>({app:w.name,title:w.title,...rect(w)})),set_layout({windows}){const open=[...pc.wins];let n=0;for(const x of windows){let k=open.findIndex(w=>w.name===x.app&&w.title===x.title);if(k<0)k=open.findIndex(w=>w.name===x.app);if(k<0)continue;const [w]=open.splice(k,1);w.min=false;put(w,x);w.el.hidden=!pc.shown(w);n++}return {n,of:windows.length}},
  async selection(){const f=pc.field,t=f?.isConnected?f.value.slice(f.selectionStart,f.selectionEnd):'';return t.trim()||String(getSelection()).trim()||nope('Select some text in a window first')},
  windows_do({what}){({dark(){pc.set({dark:!s.dark});done('dark')},desk(){const xs=pc.wins.filter(pc.shown);if(xs.length){this.hid=xs;xs.forEach(pc.minimise)}},wins:feat('peek'),sleep:()=>later(()=>lockPc(true),200),lockpc:()=>later(lockPc,200),cast:()=>only('Showing the screen on a TV'),bar:()=>pc.set({bar:!s.bar}),files:()=>pc.open('files',at('Downloads')),settings:()=>pc.open('settings'),emoji:()=>only('The emoji window of Windows')})[what]?.();return {dark:s.dark,bar:s.bar}},windows_state:()=>({dark:s.dark,bar:s.bar}),open_settings:()=>{pc.open('settings')},
  lock_keyboard({seconds}){lockUntil=seconds?Date.now()+seconds*1e3:0;clearTimeout(API.lockT);if(seconds)API.lockT=later(()=>tell({t:'lock_end'}),seconds*1e3)},stats,battery,displays:()=>screens.map(d=>({...d,brightness:s.bri,x:0,y:0,w:Math.round(innerWidth*K()),h:Math.round(innerHeight*K())})),brightness:({v})=>pc.set({bri:Math.max(10,v)}),
  tint({warmth,dim}){const w=pc.warm,k=warmth/100;w.hidden=!warmth&&!dim;w.style.background=`rgb(${[255,255-k*75,255-k*150].map(v=>v*(1-dim/100)).join(' ')})`},refresh_rate({hz}){screens[0].hz=hz},desktops:()=>({names:[...pc.desktops],at:pc.deskAt}),
  desktop(a){const D=pc.desktops;if(a.do==='go')pc.deskAt=Math.max(0,Math.min(D.length-1,pc.deskAt+a.by));if(a.do==='new'){D.push('');pc.deskAt=D.length-1}if(a.do==='name')D[a.n]=a.name;if(a.do==='close'){if(D.length<2)nope('This is the only desktop');const n=pc.deskAt;D.splice(n,1);for(const w of pc.wins)if(w.desk>=n&&w.desk)w.desk--;pc.deskAt=Math.max(0,n-1)}},guard,
  volume:({mic})=>mic?{volume:80,muted:s.mic}:{volume:s.vol,muted:s.muted},set_volume:({v})=>pc.set({vol:v,muted:false}),mute({mic,on}){if(mic)s.mic=on;else pc.set({muted:on})},outputs:()=>outs,set_output({id}){outs=outs.map(o=>({...o,on:o.id===id}))},app_volumes:apps,set_app_volume({name,v,muted}){const m=mix[name]||nope('That app is quiet now');if(v!=null)m.v=v;if(muted!=null)m.m=muted;if(player.a)player.a.volume=vol()},
  playing:()=>pc.song(),media:a=>media(a.do,a.at),async lyrics({title,artist}){const low=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]/g,''),p=pc.ls(at('Music')).find(p=>ext(p)==='lrc'&&low(base(p)).includes(low(title))&&low(title));return p?pc.blob(p).text():null},listen:({on})=>{if(on)only('Speech to text')},
  find:({text,limit})=>find(text).slice(0,limit||12),start:({target})=>start(target),icon({target}){if(target.startsWith('app:'))return appIcon(pc.APPS[target.slice(4)]?.icon||'app-window');if(kind(target)==='image'&&files.has(target)&&!files.get(target).dir)return pc.url(target);return appIcon(files.has(target)?pc.look(target)[0]:'app-window')},reindex:()=>find('').length+files.size,installed:()=>installed,
  uninstall({key}){const a=installed.find(a=>a.key===key);pc.open('custom',{name:'Uninstall '+a.name,icon:'trash-simple',size:[400,220],html:`<p>Remove ${esc(a.name)} from this PC?</p><div style="display:flex;gap:8px"><button class="b go" data-do="yes">Uninstall</button><button class="b" data-do="no">Keep it</button></div>`,do:{yes:w=>{installed=installed.filter(x=>x!==a);w.main.querySelector('.pad').innerHTML=`<p>${esc(a.name)} is gone.</p>`},no:w=>pc.close(w)}})},
  async leftovers({name,folder,job}){await slow(job);if(installed.some(a=>a.name===name))return [];const p=pc.put(at('AppData',name),'settings.json','{"left":"behind"}');return [{path:up(p),name,size:pc.info(p).size}]},
  open_link({url}){if(!/^(https?|mailto):/i.test(url))nope('SuperDock only opens web and mail links');window.open(url,'_blank','noopener')},open:({path})=>open_(path),open_with:({path})=>open_(path),reveal({path}){pc.get(path);pc.open('files',files.get(path).dir?path:up(path))},async choose(a){return (await pc.choose(a)).map(pc.info)},
  drag_out:({paths})=>pc.drag(paths,{clientX:pointer[0],clientY:pointer[1]},true),wallpaper:()=>pc.url(s.wallpaper),set_wallpaper({path}){if(kind(path)!=='image')nope('Choose a picture');pc.wallpaper(path)},
  radios,radio({kind:k,on}){pc.set(k==='wifi'?{wifi:on}:{bt:on});devices();return radios()},network:()=>s.wifi?{wifi:'Home',signal:86,speed:433,address:'192.168.1.24',adapter:'Wi-Fi'}:{wifi:null,signal:0,speed:0,address:'',adapter:''},wifi_password:()=>s.wifi?{name:'Home',key:'quay-street-12'}:nope('Wi-Fi is off'),ports:()=>ports,free_port({port}){ports=ports.filter(p=>p.port!==port)},
  running,end_app({name}){const n=background.filter(b=>b[0]===name).length;background=background.filter(b=>b[0]!==name);const w=pc.wins.filter(w=>w.name===name);w.forEach(pc.close);return n+w.length},startup:()=>startup,set_startup({id,on}){startup.find(x=>x.id===id).on=on},holders:({path})=>pc.wins.filter(w=>w.arg===path).map(w=>({pid:100+w.id,name:w.name,keep:false})),end_holder:({pid})=>pc.close(win(pid-100)),
  vpn({name,on}){if(name)vpn=vpn.map(v=>v.name===name?{...v,on:!!on}:v);return vpn},
  share({paths}){const id=Math.random().toString(36).slice(2,8);shared={url:`http://192.168.1.24:8123/${id}`,n:paths.length};shared.qr=qr(shared.url);shared.win=pc.open('custom',{name:'A phone on the same network',icon:'device-mobile',size:[360,420],html:`<p class="mute">This is what a phone would show at that address. The address itself only works in the installed app.</p><div>${paths.map((p,k)=>`<div class="row">${pc.icon(pc.look(p)[0])}<div>${esc(base(p))}</div><button class="b" data-do="take" data-v="${k}">Take it</button></div>`).join('')}</div>`,do:{take:(w,v)=>tell({t:'shared',name:base(paths[+v])})}});const {win,...r}=shared;return r},share_stop(){if(shared?.win)pc.close(shared.win);shared=null},
  notes:({after})=>NOTES.filter(n=>n.id>(after||0)),vault:()=>keys,set_vault({list}){keys=list},
  counted({kind:k}){usedNow();if(k==='net')return lines(30,n=>[[day(n),'down',Math.round(1.1e9+Math.sin(n*2.3)*7e8)],[day(n),'up',Math.round(1.6e8+Math.sin(n*1.7)*9e7)]]);return [...lines(6,n=>[[day(n-1),'Web',7200+Math.round(Math.sin(n)*2400)],[day(n-1),'Notes',3100+n*90],[day(n-1),'Files',900]]),...Object.entries(seconds).map(([a,t])=>[day(0),a,Math.round(t)]).sort((a,b)=>b[2]-a[2])]},log:({kind:k})=>logs[k]||[],
  packages:()=>packs,package_check:()=>only('Checking a package'),package_install:()=>only('Installing a package'),package_start:()=>only('Starting a package'),package_remove:nothing,update_check:()=>only('Updating'),update_apply:()=>only('Updating'),update_back:()=>only('Going back a version'),licence:({text})=>text?only('Adding a licence'):{state:'none'},
  drives,eject(){if(s.usb)pc.event('usb');show()},async storage({job}){await slow(job,1200);const d=drives()[0];return {drive:'C:',free:d.free,total:d.total,items:junk,bin:{n:pc.bin.length,bytes:pc.bin.reduce((n,b)=>n+b.all.reduce((m,[,f])=>m+(f.size||f.blob?.size||0),0),0)}}},storage_clear({id}){if(id==='bin'){pc.bin.length=0;pc.changed();return {freed:0}}const j=junk.find(j=>j.id===id);junk=junk.filter(x=>x!==j);return {freed:j.bytes}},
  async app_updates(){await wait(1200);return updates},async app_update({id}){await wait(1500);updates=updates.filter(u=>u.id!==id)},backup:()=>pc.put(at('Documents'),'SuperDock backup.json',JSON.stringify(saved)),open_data(){const d=pc.mkdir(at('AppData','SuperDock'));pc.open('files',d)},watch({folders}){watched=[...folders];return {failed:folders.filter(f=>!files.has(f))}},
  async terminal({command,folder,job}){tick(job);return {folder:await pc.shell(command,folder&&files.has(folder)?folder:HOME,text=>tell({t:'term',job,text}))}},
  recent_apps:()=>recents.map(r=>({...r,open:pc.wins.some(w=>'app:'+w.app===r.path)})),recent_icon:({path})=>appIcon(pc.APPS[path.slice(4)]?.icon||'app-window'),recent_open({path}){const w=pc.wins.find(w=>'app:'+w.app===path);w?pc.focus(w):pc.open(path.slice(4))},
  ...pass,
  agent_state:()=>({sessions:agent.sessions,pending:agent.pending}),agent_answer({answer:a}){const k=agent.pending.findIndex(p=>p.id===a.id);if(k<0)nope('That question is not waiting anymore');const [p]=agent.pending.splice(k,1);log('agent',{did:{allow:'Allowed',edits:'Edits allowed',deny:'Denied',skip:'Left to the agent'}[a.choice]||'Answered',agent:p.name,project:p.project,what:p.preview?.text||p.preview?.file||p.questions?.[0]?.q||p.tool});done('agent');agent.tell();agent.wait.get(a.id)?.(a);agent.wait.delete(a.id)},
  agent_forget({key}){agent.sessions=agent.sessions.filter(x=>x.key!==key)},agent_folder:()=>{pc.open('files',SHOP)},agent_list:()=>agent.linked,agent_found:()=>[{name:'Claude',command:at('bin','claude.cmd'),settings:at('.claude','settings.json'),sure:true}],agent_usage:()=>agent.usage(),agent_start:()=>{agent.start()},agent_join({name}){agent.linked=[...agent.linked.filter(a=>a.name!==name),{name,file:at('.claude','settings.json'),on:true}]},agent_connect({name,file}){agent.linked=[...agent.linked,{name,file,on:true}]},agent_disconnect({file}){agent.linked=agent.linked.filter(a=>a.file!==file)},
  docky_state:()=>({messages:dk.messages,busy:false,key:false,local:true,tools:DTOOLS}),docky_key:nothing,docky_models:()=>['sample-answers'],docky_clear(){dk.messages=[]},docky_answer({id,yes}){dk.asks.get(id)?.(yes);dk.asks.delete(id)},docky_stop(){dk.stop=true;for(const f of dk.asks.values())f(false);dk.asks.clear()},docky_say:docky,docky_once:()=>only('Translating with a model'),
  info:({paths})=>paths.map(pc.info),serve:({path})=>withUrl(path),convert,remove_background:cutOut,read_qr:({path})=>readQr(path),qr:({text})=>qr(text),async crop_shot({path,area}){const im=await bitmap(path),c=canvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);return withUrl(pc.put(at('AppData','clips'),'Screenshot.png',await png(pc.crop(c,area))))},
  async zip({paths,job}){const go=tick(job),list=[];for(const p of paths)for(const x of files.get(p)?.dir?pc.under(p).filter(x=>!files.get(x).dir):[p])list.push([files.get(p).dir?base(p)+x.slice(p.length):base(x),pc.blob(x)]);return down((paths.length>1?'Files':stem(paths[0]))+'.zip',await pc.zip(list,go))},
  async unzip({path,job}){const got=await pc.unzip(pc.blob(path),tick(job)),to=pc.free(at('Downloads'),stem(path));pc.mkdir(to);for(const [n,b] of got){const p=to+'\\'+n;pc.mkdir(up(p));pc.put(up(p),base(p),b)}return {...pc.info(to),url:''}},
  async duplicates({paths,job}){const go=tick(job),all=paths.flatMap(p=>files.get(p)?.dir?pc.under(p):[p]).filter(p=>!files.get(p).dir),by={};for(const [n,p] of all.entries()){const h=await sha(p);(by[h]??=[]).push(p);go((n+1)/all.length)}return Object.values(by).filter(g=>g.length>1).map(g=>g.map(pc.info))},
  async largest({path,job}){await slow(job,400);const all=pc.under(path).filter(p=>!files.get(p).dir),sz=p=>pc.info(p).size,sum=xs=>xs.reduce((n,p)=>n+sz(p),0);return {total:sum(all),inside:pc.ls(path).map(p=>({path:p,folder:!!files.get(p).dir,size:files.get(p).dir?sum(pc.under(p).filter(x=>!files.get(x).dir)):sz(p)})).sort((a,b)=>b.size-a.size),files:all.map(p=>({path:p,folder:false,size:sz(p)})).sort((a,b)=>b.size-a.size).slice(0,40)}},
  hash:({path})=>sha(path),recycle({paths}){paths.forEach(pc.recycle);log('files',{did:'Recycled',n:paths.length})},rename_plan:({paths,pattern})=>plan(paths,pattern),
  rename({paths,pattern}){const p=plan(paths,pattern);for(const m of p)if(files.has(m.to)&&!paths.includes(m.to))nope(base(m.to)+' is there already');const tmp=p.map(m=>{const t=m.from+'.renaming';pc.move(m.from,t);return [t,m.to]});tmp.forEach(([a,b])=>pc.move(a,b));return undoOf('Renamed',p)},
  tidy_plan:({path})=>Object.entries(sorted(path)).map(([k,v])=>[k,v.length]),async tidy({path,job}){await slow(job,500);const moves=[];for(const [k,v] of Object.entries(sorted(path))){const d=pc.mkdir(path+'\\'+k);for(const p of v)moves.push({from:p,to:pc.move(p,pc.free(d,base(p)))})}return {...undoOf('Tidied',moves),failed:[]}},
  move({paths,to}){if(!files.get(to)?.dir)nope('Choose a folder');return undoOf('Moved',paths.map(p=>({from:p,to:pc.move(p,pc.free(to,base(p)))})))},copy_to:({paths,to})=>({files:paths.map(p=>pc.info(pc.copy(p,to)))}),undo({id}){const k=logs.moves.findIndex(l=>l.id===id);if(k<0)nope('That can no longer be undone');const [l]=logs.moves.splice(k,1);let n=0;for(const m of [...l.data.moves].reverse())if(files.has(m.to)&&!files.has(m.from)){pc.move(m.to,m.from);n++}return {n,files:l.data.moves.filter(m=>files.has(m.from)).map(m=>pc.info(m.from))}},
  pdf,video,async video_length({path}){return (await film(path)).duration},transcribe:()=>only('Turning speech into text')
};
const sha=async p=>{const b=await pc.blob(p).arrayBuffer();if(!crypto.subtle)only('A checksum');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(v=>v.toString(16).padStart(2,'0')).join('')};
pc.quit=()=>{s.dead=true;player.a?.pause();for(const n of ['#notch','#backdrop','#ring','#layer'])document.querySelector(n)?.style.setProperty('display','none','important');shortcuts=[];hear=()=>{};show();pc.open('custom',{name:'SuperDock is closed',icon:'power',size:[380,190],html:'<p>The rest of the PC keeps working, as it would for real.</p><div><button class="b go" data-do="again">Start SuperDock again</button></div>',do:{again:()=>location.reload()}})};

window.__TAURI__={core:{async invoke(name,a,o){
  if(name==='put'){const place=o.headers['x-place'],n=decodeURIComponent(o.headers['x-name']),b=new Blob([a],{type:pc.TYPE[ext(n)]||''});const p=pc.put(place==='downloads'?at('Downloads'):at('AppData',place),n,b);return {...withUrl(p),name:base(p)}}
  const f=API[a.name]||(a.name.startsWith('mcp_')?v=>mcp.run(a.name,v):null);
  if(!f){(pc.errors??=[]).push('no answer for '+a.name);throw `SuperDock does not know ${a.name}`}
  if(a.name==='recent_apps')done('nook');
  const r=await f(a.args||{});return r===undefined?null:structuredClone(r)}},event:{listen:async(n,f)=>{hear=f}}};
// files dropped from outside get a copy on this PC, files of this PC keep their place
const learn=({files:id},list)=>{done('drop');later(()=>tell({t:'files',id,files:[...list].map(f=>pc.info(pc.real.get(f)||pc.put(at('Downloads'),f.name||'Picture.png',f)))}))};
window.chrome??={};try{window.chrome.webview={postMessageWithAdditionalObjects:learn}}catch{Object.defineProperty(window,'chrome',{value:{webview:{postMessageWithAdditionalObjects:learn}}})}
setInterval(()=>{if(s.dead)return;if(!s.plug&&s.batt>5)s.batt--;else if(s.plug&&s.batt<100)s.batt++;tell({t:'battery',v:battery()});show()},9e4);
if(new URLSearchParams(location.search).has('any')||innerWidth>=900&&innerHeight>=540);else{const n=pc.make('<div class="small"><h2>The practice PC needs a larger screen</h2><p>It is a whole Windows desktop with a mouse and a keyboard. Open this page on a computer, or make this window larger.</p><a class="b go" href="../index.html">Back to the website</a><button class="b">Open it anyway</button></div>');n.querySelector('button').onclick=()=>n.remove();pc.top.append(n);addEventListener('resize',()=>{if(innerWidth>=900&&innerHeight>=540)n.remove()})}
document.body.dataset.pc='ready';
})();

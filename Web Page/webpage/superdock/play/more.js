/* SuperDock: media, work, system and extra apps, and what floats outside the notch. Loaded after drop.js. */
const addForm=(k,ph,label)=>`<form class="wrap" data-form="add" data-k="${k}"><input class="field" name="v" placeholder="${ph}" aria-label="${ph}" autocomplete="off"><button class="chip go">${label}</button></form>`;
const onOff=(act,on,a,b)=>wrap(main(act,'',on?b:a));
const L=k=>P['l.'+k]??=[]; // short lists the person keeps: tasks, bookmarks, goals, ring actions

/* ---------- text and developer tools ---------- */
const lines=f=>t=>f(t.split('\n')).join('\n');
const utf=t=>btoa(String.fromCharCode(...new TextEncoder().encode(t))), unutf=t=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(t.trim().replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt()));
const TXT={
  'UPPERCASE':t=>t.toUpperCase(),'lowercase':t=>t.toLowerCase(),'Sentence case':t=>t.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu,(m,a,b)=>a+b.toUpperCase()),
  'Title Case':t=>t.toLowerCase().replace(/(^|\s)(\p{L})/gu,(m,a,b)=>a+b.toUpperCase()),'Trim spaces':lines(a=>a.map(l=>l.replace(/[ \t]+/g,' ').trim())),
  'Remove empty lines':lines(a=>a.filter(l=>l.trim())),'Remove repeats':lines(a=>[...new Set(a)]),'Sort lines':lines(a=>a.sort((x,y)=>x.localeCompare(y))),'Reverse lines':lines(a=>a.reverse()),
  'Find links':t=>(t.match(/https?:\/\/[^\s<>"]+/g)||[]).join('\n'),'Find emails':t=>(t.match(/[\w.+-]+@[\w-]+\.[\w.-]+\w/g)||[]).join('\n')
};
const DEV={
  'Format JSON':t=>JSON.stringify(JSON.parse(t),null,2),'Minify JSON':t=>JSON.stringify(JSON.parse(t)),'To Base64':utf,'From Base64':unutf,
  'Encode URL':encodeURIComponent,'Decode URL':decodeURIComponent,'Decode JWT':t=>{const p=t.trim().split('.');if(p.length!==3)throw 0;return p.slice(0,2).map(x=>JSON.stringify(JSON.parse(unutf(x)),null,2)).join('\n')},
  'SHA-256':async t=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),'New UUID':()=>crypto.randomUUID(),
  'Unix time':t=>/^\d{9,13}$/.test(t.trim())?new Date(+t.trim()*(t.trim().length>11?1:1e3)).toISOString():String(Math.floor(Date.now()/1e3))
};
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const tool=(k,set,ph)=>`<textarea class="field note" data-txt="${k}" aria-label="${ph}" placeholder="${ph}">${esc(st(k,''))}</textarea>`+wrap(...Object.keys(set).map(n=>chip('tool',k+'='+n,n)),chip('copyBox',k,'Copy result'));

OUT.ren=()=>{const xs=N.plan||[];return xs.length?xs.slice(0,4).map(m=>line(esc(base(m.from)),'becomes '+esc(base(m.to)))).join('')+(xs.length>4?`<p>and ${xs.length-4} more</p>`:''):`<p>${renFiles().length?'Type a new name to see the result.':'Add files to the Tray first.'}</p>`};
const base=p=>p.split(/[\\/]/).pop();
const renFiles=()=>S.tray.filter(x=>x.type==='file'&&x.path);
const renPlan=async()=>{try{N.plan=st('ren','').trim()&&renFiles().length?await call('rename_plan',{paths:renFiles().map(x=>x.path),pattern:st('ren','')}):[]}catch(e){N.plan=[];status(why(e))}const n=body.querySelector('[data-out=ren]');if(n){n.innerHTML=OUT.ren();fitFeat()}};

F.push(...[
['player','Floating player','picture-in-picture','Media','','A small player that floats over your windows. Drag it anywhere.',()=>pick('psize',['Mini','Player','Expanded'],'Player')+onOff('player',P.player,'Show player','Hide player')],
['queue','Play queue','queue','Media','','Plays your own music files, in the order you choose.',()=>queueBody()],
['output','Output device','headphones','Media','','Choose where sound plays.',()=>outputBody()],
['idle','Idle screen player','monitor-play','Media','','Fills the screen with the clock and the song. Any key or click closes it.',()=>wrap(main('idle','','Show idle screen'))],

['ftray','Floating tray','tray-arrow-down','Files','','Your Tray in a small window you can keep next to your work.',()=>onOff('ftray',P.ftray,'Show floating tray','Hide floating tray')],
['watch','Watched folders','folder-open','Files','','New files in these folders show up in the Tray.',()=>watchBody()],
['rename','Batch rename','textbox','Files','','Renames the real files behind the Tray. Use {n} for a number, {nn} or {nnn} for 01 or 001, and {name} for the old name.',()=>`<input class="field" data-live="ren" value="${esc(st('ren',''))}" placeholder="Trip {n}" aria-label="New name" autocomplete="off"><div data-out="ren">${OUT.ren()}</div>`+wrap(main('rename','','Rename files'),N.renUndo?chip('renUndo','','Undo'):'',chip('go','tray','Open Tray'))],
['dup','Duplicate finder','copy-simple','Files','','Compares the contents of files, not just their names.',()=>wrap(main('dupFolder','','Choose a folder'),chip('dupFiles','','Choose files'))+(N.dup?(N.dup.length?N.dup.slice(0,30).map((g,n)=>line(esc(g[0].name),`${g.length} copies, ${size(g[0].size)} each`,chip('revealPath',g[0].path,'Show')+chip('dupBin',n,'Recycle the others'))).join('')+(N.dup.length>30?`<p>and ${N.dup.length-30} more groups</p>`:''):'<p>No duplicates found.</p>'):'')],
['tidy','Folder tidy','broom','Files','','Sorts the files of one folder into Pictures, Documents and so on. You see the plan first.',()=>wrap(chip('tidyPick','','Choose folder'))+(N.tidy?`<h3>${esc(N.tidy.name)}</h3>`+(N.tidy.plan.length?N.tidy.plan.map(([k,n])=>line(esc(k),n+(n===1?' file':' files'))).join('')+wrap(main('tidyDo','','Tidy this folder')):'<p>Nothing to sort in there.</p>'):'')+(N.tidyUndo?line('Tidied',N.tidyUndo.n+' files moved',chip('tidyUndo','','Undo')):'')],
['share','Wi-Fi sharing','share-network','Files','','Sends files to a phone or PC on your own network. Scan the code to get them. No internet needed.',()=>shareBody()],

['mirror','Camera mirror','webcam','Capture','','Check yourself before a call. Nothing is recorded.',()=>(P.cam?'<video class="cam" data-cam autoplay muted playsinline></video>':'')+onOff('cam',P.cam,'Turn on camera','Turn off camera')],
['tele','Teleprompter','article','Capture','','Scrolls your script just under the camera.',()=>P.tele?`<div class="tele"><div style="animation-duration:${Math.max(8,st('script','').split(/\s+/).length*{Slow:.6,Normal:.4,Fast:.28}[st('tspeed','Normal')])}s">${esc(st('script','')).replace(/\n/g,'<br>')}</div></div>`+wrap(main('tog','tele','Stop')):`<textarea class="field note" data-txt="script" aria-label="Script" placeholder="Paste your script here">${esc(st('script',''))}</textarea>`+pick('tspeed',['Slow','Normal','Fast'],'Normal')+wrap(main('teleGo','','Start scrolling'))],
['mag','Magnifier','magnifying-glass-plus','Capture','','Enlarges what is around the pointer, over every window.',()=>range('zoom','Zoom',2,8,'x',2)+onOff('mag',P.mag,'Turn on magnifier','Turn off magnifier')],
['markup','Screenshot markup','pencil-simple','Capture','','Draw on your latest screenshot or copied picture.',()=>markItem()?`<div class="mk"><div class="paper"><img src="${esc(pic(markItem().path))}" alt="Picture to mark up"><canvas width="640" height="360" data-mark></canvas></div><div>${markTools()}${pick('mcol',['Red','Yellow','Blue'],'Red')}${wrap(chip('markUndo','','Undo'),main('markSave','','Save to Clips'))}</div></div>`:wrap(main('shot','','Take screenshot'))],

['tasks','Tasks','check-square','Work','','A short list for today.',()=>addForm('tasks','Add a task','Add task')+L('tasks').map((x,n)=>line(x.d?`<s>${esc(x.t)}</s>`:esc(x.t),'',chip('done',n,x.d?'Reopen':'Done')+chip('rm','tasks='+n,'Delete'))).join('')],
['marks','Bookmarks','bookmark-simple','Work','','Keep links close.',()=>addForm('marks','Paste a link','Add link')+L('marks').map((x,n)=>line(esc(x.t),'',chip('openUrl',x.t,'Open')+chip('copyT',x.t,'Copy')+chip('rm','marks='+n,'Delete'))).join('')],
['vault','Licence keys','key','Work','','Software keys in one place, encrypted for your Windows account.',()=>vaultBody()],
['meet','Meeting controls','video-camera','Work','','Mute yourself in every call at once, and see what is listening.',()=>meetBody()],
['notif','Notifications','bell','Work','','Recent notifications from every app, with codes ready to copy.',()=>notifBody()],
['translate','Translate','translate','Work','','Translates with the model you connected to Docky. A model on this PC keeps it offline.',()=>translateBody()],
['text','Text tools','text-aa','Work','','Paste text, then choose a change.',()=>tool('box',TXT,'Paste text here')],
['dev','Developer tools','code','Work','','Everyday conversions, done on this PC.',()=>tool('dbox',DEV,'Paste JSON, a token or text')],
['agents','Coding agents','robot','Work','','See what your coding agents are doing, and approve or answer them here.',()=>agBody()],

['clean','App uninstaller','trash-simple','System','','Removes an app, then finds the folders it leaves behind.',()=>cleanBody()],
['lock','Keyboard cleaning lock','hand','System','','Ignores the keyboard for 30 seconds while you wipe it. Ctrl+Alt+Del still works.',()=>wrap(main('lock','','Lock keyboard'))],
['batts','Devices','bluetooth','System','','Headphones, controllers and everything else paired with this PC.',()=>devBody()],
['peek','Open windows','app-window','System','','See every window before you switch to it.',()=>peekBody()],
['term','Mini terminal','terminal-window','System','','Runs commands on this PC, as you.',()=>termBody()],
['dim','Background dimming','moon','System','','Darkens everything behind the window you use.',()=>slide('dim','Strength',st('dimv',55),'','%',90,20)+onOff('dim',P.dim,'Dim the background','Stop dimming')],

['breaks','Break reminders','eye','Extras','','Small daily goals for your eyes, body and water.',()=>{dayTurn();return `<div class="gauges">${[['Eyes',8],['Stretch',4],['Water',6]].map(([n,g])=>gauge(n,Math.min(1,st('b.'+n,0)/g),st('b.'+n,0)+'/'+g)).join('')}</div>`+wrap(...['Eyes','Stretch','Water'].map(n=>chip('brk',n,'Log '+n.toLowerCase())))}],
['sounds','Keyboard sounds','keyboard','Extras','','Plays a key click while you type, in every app.',()=>pick('snd',['Soft','Clicky','Deep','Typewriter','Bubble','Wood'],'Soft')+onOff('sounds',P.sounds,'Turn on sounds','Turn off sounds')],
['pet','Desktop pet','cat','Extras','','A small companion that walks along the bottom of the screen. Click it to say hello.',()=>onOff('pet',P.pet,'Let it out','Call it back')],
['themes','Appearance','palette','Extras','','Looks for the whole of SuperDock. Every preview is the real Nook.',()=>APPEARANCE()]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
const toggle=(k,label,d)=>`<button class="chip" data-act="set" data-id="${k}=${st(k,d?'On':'Off')==='On'?'Off':'On'}" role="switch" aria-checked="${st(k,d?'On':'Off')==='On'}" aria-pressed="${st(k,d?'On':'Off')==='On'}" aria-label="${label}">${st(k,d?'On':'Off')}</button>`;
// the counts for today start again each morning
const dayTurn=()=>{const d=dayKey(new Date());if(P.day!==d){P.day=d;P.rounds=0;for(const n of ['Eyes','Stretch','Water'])P['b.'+n]=0}};

/* ---------- things that live outside the notch ---------- */
const layer=document.createElement('div');layer.id='layer';document.body.append(layer);
const el=(id,on,html,cls='')=>{let n=document.getElementById(id);if(n?.inert){n.remove();n=null}
  if(!on){if(!n)return;if(n.className==='float'&&motionOf(LOOK)==='on'){n.inert=true;n.animate({opacity:0,scale:.96},160).finished.then(()=>n.remove(),()=>{})}else n.remove();return void shapeSoon()}
  if(!n){n=document.createElement('div');n.id=id;n.className=cls;const at=P.fl?.[id];if(at&&cls.includes('float'))n.style.cssText=`left:${Math.min(innerWidth-60,at[0])}px;top:${Math.min(innerHeight-40,at[1])}px;right:auto;bottom:auto`;layer.append(n);shapeSoon()}
  if(html!=null&&n.dataset.h!==html){n.innerHTML=html;n.dataset.h=html;shapeSoon()}return n};
const btn=(act,id,icon,label)=>`<button data-act="${act}" data-id="${id}" aria-label="${label}">${i(icon)}</button>`;
let cam,audio;
function afterRender(){
  const t=S.song, ctl=btn('skip',-1,'skip-back','Previous')+btn('play','',S.playing?'pause':'play',S.playing?'Pause':'Play')+btn('skip',1,'skip-forward','Next');
  const p=el('player',P.player,`${cover(t)}<div class="pm"><b>${esc(t.t)}</b><small>${esc(t.ar)}</small></div><div class="pc">${ctl}${btn('player','','x-bold','Hide player')}</div>`,'float'); if(p&&p.dataset.size!==st('psize','Player')){p.dataset.size=st('psize','Player');shapeSoon()}
  el('ftray',P.ftray,`<div class="fh"><b>Tray</b>${btn('ftray','','x-bold','Hide floating tray')}</div>${S.tray.slice(0,5).map(x=>`<button class="frow" data-act="actions" data-id="${x.id}">${ficon(x.files?x.files[0]:x)}<div><b>${esc(x.files?x.files.length+' files':x.name)}</b></div></button>`).join('')||'<p>Drop files here</p>'}`,'float');
  el('pet',P.pet,`<button data-act="meow" aria-label="Desktop pet">${i(PETICON[pet()])}</button>`);
  if(P.idle)el('idle',true,idleHtml());
  const v=$('[data-cam]'); if(v&&cam){if(v.srcObject!==cam)v.srcObject=cam}else if(cam)stopCam();
  const c=$('[data-mark]'); if(c)initMark(c); const s=$('[data-sign]'); if(s)initSign(s);
  applyLook();seat();afterLuma();LENS.run();effects();
}
const idleHtml=()=>{const t=S.song;return `${t.img?`<img src="${esc(t.img)}" alt="">`:''}<b class="num" data-idle>${hm(new Date())}</b><span>${new Date().toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}</span><p>${t.none?'':esc(t.t)+', '+esc(t.ar)}</p>`};
const stopCam=()=>{cam?.getTracks().forEach(t=>t.stop());cam=null;P.cam=false};
// overlays that take over the screen; true when there was one to close
function closeOverlays(){const had=P.idle||P.lock;if(P.lock)call('lock_keyboard',{seconds:0}).catch(()=>{});P.lock=P.idle=false;clearInterval(lockT);for(const k of ['idle','lock'])el(k,false);return had}
let lockT;

/* ---------- markup ---------- */
const markItem=()=>S.clips.find(x=>x.type==='image')||N.shot;
const INK={Red:'#ff5a52',Yellow:'#ffd60a',Blue:'#3b8cff'};
function initMark(c){
  const x=c.getContext('2d'),all=P.strokes??=[],draw=()=>{x.clearRect(0,0,640,360);drawMarks(x,all)},at=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.x)/r.width*640,(e.clientY-r.y)/r.height*360]};
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);const t=st('mtool','Pen'),w=st('mword','').trim();if(t==='Text'&&!w)return status('Type the text first');all.push({t,c:st('mcol','Red'),p:[at(e)],w});draw();c.onpointermove=e=>{all.at(-1).p.push(at(e));draw()}};
  c.onpointerup=c.onpointercancel=()=>{c.onpointermove=null}; draw();
}
// the latest picture with the drawing on it, or null when there is none
async function markBlob(){const it=markItem();if(!it)return null;
    const im=await createImageBitmap(await (await fetch((await call('serve',{path:it.path})).url)).blob()),c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
    // the preview crops to 16:9 (object-fit: cover), so map its 640x360 space back onto the full picture
    const k=Math.min(im.width/640,im.height/360);x.translate((im.width-640*k)/2,(im.height-360*k)/2);x.scale(k,k);drawMarks(x,P.strokes||[]);
    return new Promise(r=>c.toBlob(r));
}
function initSign(c){const x=c.getContext('2d');x.lineWidth=4;x.lineCap=x.lineJoin='round';x.strokeStyle='#14213d';const at=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.x)/r.width*c.width,(e.clientY-r.y)/r.height*c.height]};
  if(N.ink)x.drawImage(N.ink,0,0); // a redraw of the panel must not wipe the signature
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);N.sign=null;x.beginPath();x.moveTo(...at(e));c.onpointermove=e=>{x.lineTo(...at(e));x.stroke()}};
  c.onpointerup=c.onpointercancel=()=>{c.onpointermove=null;const k=cv(c.width,c.height);k.getContext('2d').drawImage(c,0,0);N.ink=k}}
// a picture made here: kept with the clips, and shown there
async function keepPicture(blob,name){const f=await put(name,blob,'clips');addClip({type:'image',name,path:f.path,size:f.size,url:f.url});return f}

/* ---------- song position. Windows says where a song is, and the page counts on from there ---------- */
const song=()=>S.song;
const mmss=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60));
const scrub=()=>{const t=song(),p=Math.min(t.len,P.pos||0);return t.len?`<div class="scrub num"><span data-pos>${mmss(p)}</span><input type="range" min="0" max="${Math.round(t.len)}" value="${p}" data-seek aria-label="Song position" ${t.canSeek?'':'disabled'} style="--p:${p/t.len*100}%"><span>${mmss(t.len)}</span></div>`:''};
const showPos=()=>{const r=$('[data-seek]');if(!r||r.matches(':active'))return;r.value=P.pos;fillRange(r);$('[data-pos]').textContent=mmss(P.pos)};

/* ---------- actions ---------- */
const banner=(icon,text)=>note(icon,text,null,3000);
const flip=k=>()=>{P[k]=!P[k];render()};
Object.assign(FA,{
  more5(){const f=S.focus;f.len+=3e5;if(f.paused!=null)f.paused+=3e5;else f.end+=3e5;render()},
  player:flip('player'), ftray:flip('ftray'), pet:flip('pet'),
  async dim(){if(await ask('dim',{percent:P.dim?null:st('dimv',55)})){P.dim=!P.dim;render()}},
  idle(){go('closed');P.idle=true;el('idle',true,idleHtml());call('active').catch(()=>{})},
  async rename(){const plan=N.plan||[];if(!plan.length)return status('Type a new name first');const r=await ask('rename',{paths:renFiles().map(x=>x.path),pattern:st('ren','')});if(!r)return;moved(plan);N.renUndo={id:r.undo,plan};N.plan=[];P.ren='';status(r.n+(r.n===1?' file renamed':' files renamed'))},
  async renUndo(){const u=N.renUndo;if(!await ask('undo',{id:u.id}))return;moved(u.plan.map(m=>({from:m.to,to:m.from})));N.renUndo=null;status('The old names are back')},
  async dupFolder(){const [x]=await pickFile({folder:true});if(x)findDups([x])}, async dupFiles(){const xs=await pickFile({many:true});if(xs.length)findDups(xs)},
  async dupBin(n){const g=N.dup[n];if(await ask('recycle',{paths:g.slice(1).map(f=>f.path)})){N.dup.splice(n,1);status(`${g.length-1} moved to the Recycle Bin`)}},
  async tidyPick(){const [x]=await pickFile({folder:true});if(!x)return;const plan=await ask('tidy_plan',{path:x.path});if(Array.isArray(plan)){N.tidy={...x,plan};render()}},
  async tidyDo(){const r=await work('Tidying','tidy',{path:N.tidy.path});if(!r)return;N.tidy=null;N.tidyUndo=r;status(r.failed.length?`${r.n} moved. ${r.failed.length} could not be moved`:r.n+' files sorted')},
  async tidyUndo(){if(await ask('undo',{id:N.tidyUndo.undo})){N.tidyUndo=null;status('Everything is back where it was')}},
  async cam(){if(cam){stopCam();return render()}let s;try{s=await navigator.mediaDevices.getUserMedia({video:true})}catch{return status('No camera, or access was refused')}
    cam=s;P.cam=true;if(S.view!=='feat'||S.feat!=='mirror')return stopCam();render()},
  teleGo(){if(!st('script','').trim())return status('Paste your script first');P.tele=true;render()},
  async mag(){if(await ask('magnify',{zoom:P.mag?null:st('zoom',2)})){P.mag=!P.mag;render()}},
  markUndo(){P.strokes?.pop();render()},
  async markSave(){try{const b=await markBlob();P.strokes=[];await keepPicture(b,'Marked up.png')}catch(e){status(why(e))}},
  done:n=>{const x=L('tasks')[n];x.d=!x.d;render()}, rm:v=>{const [k,n]=v.split('=');L(k).splice(+n,1);render()},
  openUrl:t=>ask('open_link',{url:/^[a-z]+:/i.test(t)?t:'https://'+t}),
  copyT:t=>copyText(t).then(()=>status('Copied'),e=>status(why(e))), copyBox:k=>FA.copyT(st(k,'')),
  async tool(v){const n=v.indexOf('='),k=v.slice(0,n),name=v.slice(n+1);try{P[k]=await (k==='box'?TXT:DEV)[name](st(k,''));render()}catch{status('That text does not fit '+name)}},
  brk:n=>{dayTurn();P['b.'+n]=st('b.'+n,0)+1;render()},
  sounds(){P.sounds=!P.sounds;if(P.sounds)keyClick();render()},
  async lock(){go('closed');if(!await ask('lock_keyboard',{seconds:30}))return;P.lock=true;let s=30;const show=()=>el('lock',true,`<b>Keyboard is locked</b><p>Wipe it down. It unlocks in <span class="num">${s}</span> seconds.</p><button class="chip go" data-act="unlock">Unlock now</button>`);show();clearInterval(lockT);lockT=setInterval(()=>{if(--s<1)closeOverlays();else show()},1000)},
  unlock:()=>closeOverlays()
});
ON.lock_end=()=>{if(P.lock)closeOverlays()};
ON.typed=()=>{if(P.sounds)keyClick()};
SLIDE.dim=v=>{P.dimv=v;if(P.dim)late('dim',()=>call('dim',{percent:v}).catch(()=>{}))};
// the cards in the Tray follow their files to a new name
const moved=plan=>{for(const m of plan)for(const x of S.tray.flatMap(x=>x.files||[x]))if(x.path===m.from){x.path=m.to;x.name=base(m.to);x.url=null;x.asked=false}};
async function findDups(xs){N.dup=null;const r=await work('Comparing files','duplicates',{paths:xs.map(x=>x.path)});if(r){N.dup=r;render()}}
const FILES={drop(xs){S.tray=[...xs,...S.tray];S.undo=null;setDrop(xs.length>1?{files:xs}:xs[0]);go('drop')}};
const FORM={
  add(v,f){const k=f.dataset.k;if(!v)return;L(k).push({t:k==='marks'?v.replace(/^https?:\/\//,''):v,d:false});f.elements.v.value='';render();$(`[data-k="${k}"] input`)?.focus()}
};
function keyClick(){
  audio??=new AudioContext();audio.resume();const t=audio.currentTime,[f,d,v]={Soft:[900,.03,.12],Clicky:[2600,.02,.16],Deep:[320,.06,.28],Typewriter:[3400,.035,.22],Bubble:[620,.09,.2],Wood:[480,.04,.3]}[st('snd','Soft')],o=audio.createOscillator(),g=audio.createGain();
  o.type='triangle';o.frequency.setValueAtTime(f*(1+Math.random()*.1),t);o.frequency.exponentialRampToValueAtTime(f/3,t+d);g.gain.setValueAtTime(Math.max(.001,v*st('sndv',60)/60),t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+d);
}

/* ---------- events ---------- */
addEventListener('keydown',e=>{if(P.lock){e.preventDefault();e.stopImmediatePropagation();return}if(P.idle&&closeOverlays()){e.stopImmediatePropagation();call('back').catch(()=>{});render()}},true);
document.getElementById("body").addEventListener('input',e=>{if(e.target.dataset.live==='ren')late('ren',renPlan,150);if(e.target.dataset.rng==='zoom'&&P.mag)late('zoom',()=>call('magnify',{zoom:st('zoom',2)}).catch(()=>{}))});
layer.addEventListener('click',e=>{if(P.idle&&e.target.closest('#idle'))return closeOverlays();const b=e.target.closest('[data-act]');if(b)A[b.dataset.act](b.dataset.id,b)});
layer.addEventListener('pointerdown',e=>{const f=e.target.closest('.float');if(!f||e.target.closest('button'))return;e.preventDefault();
  const r=f.getBoundingClientRect(),dx=e.clientX-r.x,dy=e.clientY-r.y;f.setPointerCapture(e.pointerId);wholeWindow(true);
  f.onpointermove=e=>{const at=[Math.min(innerWidth-60,Math.max(60-r.width,e.clientX-dx)),Math.min(innerHeight-40,Math.max(0,e.clientY-dy))];(P.fl??={})[f.id]=at;f.style.left=at[0]+'px';f.style.top=at[1]+'px';f.style.right=f.style.bottom='auto'};
  f.onpointerup=f.onpointercancel=()=>{f.onpointermove=null;wholeWindow(false);keepSoon()}});
setInterval(()=>{if(P.pet&&!N.whole)shape()},250); // the pet walks, and its place in the window walks with it

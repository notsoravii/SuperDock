/* SuperDock prototype: media, work, system and extra features, plus the installer preview.
   Loaded after drop.js and before the main script in index.html. */
const fileBtn=(to,label,x='')=>`<label class="chip file go">${label}<input type="file" data-file-in="${to}" multiple ${x}></label>`;
const addForm=(k,ph,label)=>`<form class="wrap" data-form="add" data-k="${k}"><input class="field" name="v" placeholder="${ph}" aria-label="${ph}" autocomplete="off"><button class="chip go">${label}</button></form>`;
const onOff=(act,on,a,b)=>wrap(main(act,'',on?b:a));
const LISTS={
  tasks:[{t:'Send the signed contract',d:false},{t:'Book the Brighton train',d:true}],
  marks:[{t:'doc.rust-lang.org/book'},{t:'slint.dev'}],
  vault:[{t:'Photo editor',k:'SAMPLE-4F7K-22QX'}]
};
const L=k=>P['l.'+k]??=LISTS[k].map(x=>({...x}));

/* ---------- real text and developer tools ---------- */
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
const SAY={'Good morning':{Spanish:'Buenos días',French:'Bonjour',German:'Guten Morgen',Hindi:'सुप्रभात'},'Where is the station?':{Spanish:'¿Dónde está la estación?',French:'Où est la gare ?',German:'Wo ist der Bahnhof?',Hindi:'स्टेशन कहाँ है?'},'Thank you very much':{Spanish:'Muchas gracias',French:'Merci beaucoup',German:'Vielen Dank',Hindi:'बहुत धन्यवाद'}};
const SCRIPT='Hello, and thanks for joining.\nToday I want to show you SuperDock.\nIt sits at the top of your screen and stays out of the way until you need it.\nDrop a file on it and the right tools open.\nYour files, clips and notes stay on this PC.\nLet us take a look.';
const WINS={Edge:['Train times','Slint docs','Inbox'],Explorer:['Downloads','Brighton trip'],Terminal:['cargo build']};

OUT.ren=()=>{const xs=renamed();return xs.length?xs.slice(0,4).map(([a,b])=>line(esc(a),'becomes '+esc(b))).join('')+(xs.length>4?`<p>and ${xs.length-4} more</p>`:''):'<p>Add files to the Tray first.</p>'};
const renamed=()=>S.tray.filter(x=>x.type==='file').map((x,n)=>[x.name,(st('ren','')||'Trip {n}').replaceAll('{n}',pad(n+1)).replaceAll('{name}',x.name.replace(/\.[^.]+$/,'')).replace(/[\\/:*?"<>|]/g,'')+(x.name.includes('.')?'.'+x.name.split('.').pop():''),x]);

F.push(...[
['player','Floating player','picture-in-picture','Media','works','A small player that floats over your windows. Drag it anywhere.',()=>pick('psize',['Mini','Player','Expanded'],'Player')+onOff('player',P.player,'Show player','Hide player')],
['queue','Play queue','queue','Media','works','See what plays next and change the order.',()=>S.tracks.map((t,n)=>line(esc(t.t),esc(t.ar),(n===S.track?'<span class="tag">Playing</span>':chip('playAt',n,'Play'))+(n?chip('up',n,'Move up'):''))).join('')],
['output','Output device','headphones','Media','sample','Choose where sound plays.',()=>pick('out',['Speakers','Headphones','Monitor','Bluetooth speaker'],'Speakers')+range('vol','Volume',60)],
['idle','Idle screen player','monitor-play','Media','works','Fills the screen with the clock and the song. Any key or click closes it.',()=>wrap(main('idle','','Show idle screen'))],

['ftray','Floating tray','tray-arrow-down','Files','works','Your Tray in a small window you can keep next to your work.',()=>onOff('ftray',P.ftray,'Show floating tray','Hide floating tray')],
['watch','Watched folders','folder-open','Files','sample','New files in these folders show up in the Tray.',()=>['Downloads','Screenshots','Desktop'].map((n,k)=>line(n,'',toggle('watch'+k,n,!k))).join('')],
['rename','Batch rename','textbox','Files','works','Renames the files in the Tray. Use {n} for a number and {name} for the old name.',()=>`<input class="field" data-live="ren" value="${esc(st('ren',''))}" placeholder="Trip {n}" aria-label="New name" autocomplete="off"><div data-out="ren">${OUT.ren()}</div>`+wrap(main('rename','','Rename files'))],
['dup','Duplicate finder','copy-simple','Files','works','Compares the contents of files, not just their names.',()=>wrap(fileBtn('dup','Choose files'))+(P.dup?(P.dup.length?P.dup.map(g=>line(esc(g[0]),'same as '+esc(g.slice(1).join(', ')))).join(''):'<p>No duplicates found.</p>'):'')],
['tidy','Folder tidy','broom','Files','sample','Choose a folder to see how it would be sorted. Nothing is moved here.',()=>wrap(fileBtn('tidy','Choose folder','webkitdirectory'))+(P.tidy?P.tidy.map(([k,n])=>line(k,n+(n===1?' file':' files'))).join(''):'')],
['share','Wi-Fi sharing','share-network','Files','sample','Sends files straight to a device on your own network. No internet needed.',()=>['Pixel 9','Living room PC'].map(n=>line(n,'on this network',chip('say','Sent to '+n+' (sample)','Send Tray'))).join('')],

['mirror','Camera mirror','webcam','Capture','works','Check yourself before a call. Nothing is recorded.',()=>(P.cam?'<video class="cam" data-cam autoplay muted playsinline></video>':'')+onOff('cam',P.cam,'Turn on camera','Turn off camera')],
['tele','Teleprompter','article','Capture','works','Scrolls your script just under the camera.',()=>P.tele?`<div class="tele"><div style="animation-duration:${{Slow:40,Normal:26,Fast:16}[st('tspeed','Normal')]}s">${esc(st('script',SCRIPT)).replace(/\n/g,'<br>')}</div></div>`+wrap(main('tog','tele','Stop')):`<textarea class="field note" data-txt="script" aria-label="Script">${esc(st('script',SCRIPT))}</textarea>`+pick('tspeed',['Slow','Normal','Fast'],'Normal')+wrap(main('tog','tele','Start scrolling'))],
['mag','Magnifier','magnifying-glass-plus','Capture','sample','Enlarges what is under the pointer. Here it enlarges the wallpaper.',()=>range('zoom','Zoom',2,5,'x',2)+onOff('mag',P.mag,'Turn on magnifier','Turn off magnifier')],
['markup','Screenshot markup','pencil-simple','Capture','works','Draw on your latest screenshot.',()=>`<div class="mk"><div class="paper"><img src="${esc(markSrc())}" alt="Picture to mark up"><canvas width="640" height="360" data-mark></canvas></div><div>${markTools()}${pick('mcol',['Red','Yellow','Blue'],'Red')}${wrap(chip('markUndo','','Undo'),main('markSave','','Save to Clips'))}</div></div>`],

['tasks','Tasks','check-square','Work','works','A short list for today.',()=>addForm('tasks','Add a task','Add task')+L('tasks').map((x,n)=>line(x.d?`<s>${esc(x.t)}</s>`:esc(x.t),'',chip('done',n,x.d?'Reopen':'Done')+chip('rm','tasks='+n,'Delete'))).join('')],
['marks','Bookmarks','bookmark-simple','Work','works','Keep links close.',()=>addForm('marks','Paste a link','Add link')+L('marks').map((x,n)=>line(esc(x.t),'',chip('copyT',x.t,'Copy')+chip('rm','marks='+n,'Delete'))).join('')],
['vault','Licence keys','key','Work','sample','Software keys in one place. This preview does not encrypt them, so do not add real ones.',()=>addForm('vault','App name, then the key','Add key')+L('vault').map((x,n)=>line(esc(x.t),P['see'+n]?esc(x.k):'hidden',chip('tog','see'+n,P['see'+n]?'Hide':'Show')+chip('copyT',x.k,'Copy')+chip('rm','vault='+n,'Delete'))).join('')],
['meet','Meeting controls','video-camera','Work','sample','Control the call without finding its window.',()=>line('Weekly report','Teams, 12 min')+wrap(chip('tog','mute',P.mute?'Unmute':'Mute',!!P.mute),chip('tog','camoff',P.camoff?'Start camera':'Stop camera',!!P.camoff),chip('tog','sharing',P.sharing?'Stop sharing':'Share screen',!!P.sharing),chip('say','Call ended (sample)','End call'))],
['notif','Notifications','bell','Work','sample','Recent notifications, with quick replies.',()=>[['Asha','Are we still on for 3?'],['Mail','Your invoice is ready']].map(([a,b])=>line(a,P['quiet'+a]?'muted':P.hideMsg?'New message':b,(P['quiet'+a]?'':chip('say','Reply sent (sample)','Reply'))+chip('tog','quiet'+a,P['quiet'+a]?'Unmute':'Mute'))).join('')+wrap(main('banner','bell=Asha: '+(P.hideMsg?'new message':'are we still on for 3?'),'Show one in the notch'),chip('tog','hideMsg','Hide message text',!!P.hideMsg))],
['translate','Translate','translate','Work','sample','Translates selected text with an offline model. Three phrases here.',()=>pick('phrase',Object.keys(SAY),'Good morning')+pick('lang',['Spanish','French','German','Hindi'],'Spanish')+`<h3>${SAY[st('phrase','Good morning')][st('lang','Spanish')]}</h3>`],
['text','Text tools','text-aa','Work','works','Paste text, then choose a change.',()=>tool('box',TXT,'Paste text here')],
['dev','Developer tools','code','Work','works','Everyday conversions, done on this PC.',()=>tool('dbox',DEV,'Paste JSON, a token or text')],
['agents','Coding agents','robot','Work','sample','See what your coding agents are doing, and approve or answer them here.',()=>agBody()],

['clean','App uninstaller','trash-simple','System','sample','Removes an app and the files it leaves behind.',()=>[['Old photo editor','412 MB and 38 MB left behind'],['Trial antivirus','890 MB and 120 MB left behind']].map(([n,s])=>line(n,s,chip('say',n+' would be removed after you confirm (sample)','Review and remove'))).join('')],
['lock','Keyboard cleaning lock','hand','System','works','Ignores the keyboard for 30 seconds while you wipe it. Windows keys like Ctrl+Alt+Del still work.',()=>wrap(main('lock','','Lock keyboard'))],
['batts','Devices','bluetooth','System','sample','Headphones, controllers and everything else paired with this PC.',()=>devBody()],
['peek','Taskbar previews','app-window','System','sample','See an app\'s windows before you switch.',()=>pick('peek',Object.keys(WINS),'Edge')+`<div class="peeks">${WINS[st('peek','Edge')].map(w=>`<button data-act="say" data-id="${w} would open (sample)"><i></i>${w}</button>`).join('')}</div>`],
['term','Mini terminal','terminal-window','System','sample','Type help to see a few built-in commands. The desktop app will run real ones.',()=>`<pre class="term">${esc(st('term','SuperDock terminal'))}</pre><form class="wrap" data-form="term"><input class="field mono" name="v" aria-label="Command" placeholder="help" autocomplete="off" spellcheck="false"><button class="chip go">Run</button></form>`],
['dim','Background dimming','moon','System','sample','Darkens everything behind the window you use. Here it uses a sample window.',()=>range('dimv','Strength',55,90,'%',20)+onOff('dim',P.dim,'Dim the background','Stop dimming')],

['breaks','Break reminders','eye','Extras','works','Small daily goals for your eyes, body and water.',()=>`<div class="gauges">${[['Eyes',8],['Stretch',4],['Water',6]].map(([n,g])=>gauge(n,Math.min(1,st('b.'+n,0)/g),st('b.'+n,0)+'/'+g)).join('')}</div>`+wrap(...['Eyes','Stretch','Water'].map(n=>chip('brk',n,'Log '+n.toLowerCase())),main('banner','eye=Look away for 20 seconds','Show a reminder'))],
['sounds','Keyboard sounds','keyboard','Extras','works','Plays a key click while you type on this page.',()=>pick('snd',['Soft','Clicky','Deep','Typewriter','Bubble','Wood'],'Soft')+onOff('sounds',P.sounds,'Turn on sounds','Turn off sounds')],
['pet','Desktop pet','cat','Extras','works','A small companion that walks along the bottom of the screen. Click it to say hello.',()=>onOff('pet',P.pet,'Let it out','Call it back')],
['themes','Appearance','palette','Extras','works','Five looks for the whole of SuperDock. Every preview is the real Nook.',()=>APPEARANCE()]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
const toggle=(k,label,d)=>`<button class="chip" data-act="set" data-id="${k}=${st(k,d?'On':'Off')==='On'?'Off':'On'}" role="switch" aria-checked="${st(k,d?'On':'Off')==='On'}" aria-pressed="${st(k,d?'On':'Off')==='On'}" aria-label="${label}">${st(k,d?'On':'Off')}</button>`;

/* ---------- things that live outside the notch ---------- */
const layer=document.createElement('div');layer.id='layer';document.body.append(layer);
const el=(id,on,html,cls='')=>{let n=document.getElementById(id);if(n?.inert){n.remove();n=null}if(!on){if(n?.className==='float'&&motionOf(LOOK)==='on'){n.inert=true;n.animate({opacity:0,scale:.96},160).finished.then(()=>n.remove(),()=>{});return}return void n?.remove()}if(!n){n=document.createElement('div');n.id=id;n.className=cls;layer.append(n)}if(html!=null&&n.dataset.h!==html){n.innerHTML=html;n.dataset.h=html}return n};
const btn=(act,id,icon,label)=>`<button data-act="${act}" data-id="${id}" aria-label="${label}">${i(icon)}</button>`;
let cam,audio;
function afterRender(){
  notch.style.visibility=$('#setup')?'hidden':'';
  const t=S.tracks[S.track], ctl=btn('skip',-1,'skip-back','Previous')+btn('play','',S.playing?'pause':'play',S.playing?'Pause':'Play')+btn('skip',1,'skip-forward','Next');
  const z=st('psize','Player');
  const p=el('player',P.player,`<img src="${t.img}" alt=""><div class="pm"><b>${esc(t.t)}</b><small>${esc(t.ar)}</small></div><div class="pc">${ctl}${btn('player','','x-bold','Hide player')}</div>`,'float'); if(p)p.dataset.size=z;
  el('ftray',P.ftray,`<div class="fh"><b>Tray</b>${btn('ftray','','x-bold','Hide floating tray')}</div>${S.tray.slice(0,5).map(x=>`<button class="frow" data-act="actions" data-id="${x.id}">${ficon(x.files?x.files[0]:x)}<div><b>${esc(x.files?x.files.length+' files':x.name)}</b></div></button>`).join('')||'<p>Drop files here</p>'}`,'float');
  el('dim',P.dim,'')?.style.setProperty('opacity',st('dimv',55)/100); const w=$('#win'); if(P.dim&&w.hidden)FA.dimWin(); else if(!P.dim&&P.dimWin){P.dimWin=0;w.hidden=true}
  el('pet',P.pet,`<button data-act="meow" aria-label="Desktop pet">${i(PETICON[pet()])}</button>`);
  const v=$('[data-cam]'); if(v&&cam){if(v.srcObject!==cam)v.srcObject=cam}else if(cam)stopCam();
  const c=$('[data-mark]'); if(c)initMark(c);
  applyLook();afterLuma();LENS.run();
}
const stopCam=()=>{cam?.getTracks().forEach(t=>t.stop());cam=null;P.cam=false};
// overlays that take over the screen; true when there was one to close
function closeOverlays(){const had=['idle','lock','mag'].some(k=>P[k]);P.mag=P.lock=P.idle=false;clearInterval(lockT);for(const k of ['idle','lock','mag','magr'])el(k,false);return had}
let lockT;

/* ---------- markup ---------- */
const markSrc=()=>S.clips.find(x=>x.type==='image'&&x.src.startsWith('blob:'))?.src||PIC+'Theme1/img1.jpg';
const INK={Red:'#ff5a52',Yellow:'#ffd60a',Blue:'#3b8cff'};
function initMark(c){
  const x=c.getContext('2d'),all=P.strokes??=[],draw=()=>{x.clearRect(0,0,640,360);drawMarks(x,all)},at=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.x)/r.width*640,(e.clientY-r.y)/r.height*360]};
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);const t=st('mtool','Pen'),w=st('mword','').trim();if(t==='Text'&&!w)return status('Type the text first');all.push({t,c:st('mcol','Red'),p:[at(e)],w});draw();c.onpointermove=e=>{all.at(-1).p.push(at(e));draw()}};
  c.onpointerup=c.onpointercancel=()=>{c.onpointermove=null}; draw();
}

// the latest screenshot with the drawing on it, or null while only the sample picture is there
async function markBlob(){const src=markSrc();if(!src.startsWith('blob:'))return null;
    const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
    // the preview crops to 16:9 (object-fit: cover), so map its 640x360 space back onto the full picture
    const k=Math.min(im.width/640,im.height/360);x.translate((im.width-640*k)/2,(im.height-360*k)/2);x.scale(k,k);drawMarks(x,P.strokes||[]);
    return new Promise(r=>c.toBlob(r));
}

/* ---------- song position (simulated: the desktop app reads it from the player) ---------- */
const song=()=>{const t=S.tracks[S.track];if(P.posOf!==t){P.posOf=t;P.pos=P.pos==null?48:0}return t};
const mmss=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60));
const scrub=()=>{const t=song();return `<div class="scrub num"><span data-pos>${mmss(P.pos)}</span><input type="range" min="0" max="${t.len}" value="${P.pos}" data-seek aria-label="Song position" style="--p:${P.pos/t.len*100}%"><span>${mmss(t.len)}</span></div>`};
const showPos=()=>{const r=$('[data-seek]');if(!r)return;r.value=P.pos;fillRange(r);$('[data-pos]').textContent=mmss(P.pos)};

/* ---------- actions ---------- */
const banner=(icon,text)=>{S.hud=[icon,text,null];go('closed');clearTimeout(hudT);hudT=setTimeout(()=>{S.hud=null;if(S.view==='closed')render(true)},3000)};
const flip=k=>()=>{P[k]=!P[k];render()};
Object.assign(FA,{
  more5(){const f=S.focus;f.len+=3e5;if(f.paused!=null)f.paused+=3e5;else f.end+=3e5;render()},
  player:flip('player'), ftray:flip('ftray'), dim:flip('dim'), pet:flip('pet'),
  dimWin(){P.dimWin=1;const w=$('#win');w.hidden=false;w.style.cssText='left:25%;top:45%;width:50%;height:38%'},
  playAt:n=>{S.track=+n;S.playing=true;render()}, up:n=>{n=+n;const cur=S.tracks[S.track];[S.tracks[n-1],S.tracks[n]]=[S.tracks[n],S.tracks[n-1]];S.track=S.tracks.indexOf(cur);render()},
  idle(){const t=S.tracks[S.track];go('closed');P.idle=true;el('idle',true,`<img src="${t.img}" alt=""><b class="num" data-idle>${hm(new Date())}</b><span>${new Date().toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}</span><p>${esc(t.t)}, ${esc(t.ar)}</p>`)},
  rename(){const xs=renamed();xs.forEach(([,b,x])=>x.name=b);status(xs.length?xs.length+' renamed in the Tray':'No files to rename')},
  async cam(){if(cam){stopCam();return render()}let s;try{s=await navigator.mediaDevices.getUserMedia({video:true})}catch{return status('No camera, or access was refused')}
    cam=s;P.cam=true;if(S.view!=='feat'||S.feat!=='mirror')return stopCam();render()},
  mag(){P.mag=!P.mag;el('mag',P.mag,'');el('magr',P.mag,'');render()},
  markUndo(){P.strokes?.pop();render()},
  async markSave(){const b=await markBlob();if(!b)return status('Take a screenshot first, then mark it up');P.strokes=[];addClip({type:'image',name:'Marked up.png',raw:b,src:URL.createObjectURL(b)})},
  done:n=>{const x=L('tasks')[n];x.d=!x.d;render()}, rm:v=>{const [k,n]=v.split('=');L(k).splice(+n,1);if(k==='vault')for(const s in P)if(s.startsWith('see'))delete P[s];render()},
  copyT:t=>copyText(t).then(()=>status('Copied'),()=>status('Copy blocked')), copyBox:k=>FA.copyT(st(k,'')),
  async tool(v){const n=v.indexOf('='),k=v.slice(0,n),name=v.slice(n+1);try{P[k]=await (k==='box'?TXT:DEV)[name](st(k,''));render()}catch{status('That text does not fit '+name)}},
  banner:v=>{const n=v.indexOf('=');banner(v.slice(0,n),v.slice(n+1))},
  brk:n=>{P['b.'+n]=st('b.'+n,0)+1;render()},
  sounds(){P.sounds=!P.sounds;if(P.sounds)keyClick();render()},
  meow:()=>banner('cat','The cat says hello'),
  lock(){go('closed');P.lock=true;let s=30;const show=()=>el('lock',true,`<b>Keyboard is locked</b><p>Wipe it down. It unlocks in <span class="num">${s}</span> seconds.</p><button class="chip go" data-act="unlock">Unlock now</button>`);show();clearInterval(lockT);lockT=setInterval(()=>{if(--s<1)closeOverlays();else show()},1000)},
  unlock:()=>closeOverlays()
});
const FILES={
  drop:fs=>takeDrop({files:fs}),
  async dup(fs){ // only files of equal size can match, so only those are read
    const by=new Map();for(const f of fs){const k=f.size;by.set(k,[...(by.get(k)||[]),f])}
    const out=new Map();for(const g of by.values())if(g.length>1)for(const f of g){const h=hex(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()));out.set(h,[...(out.get(h)||[]),f.name])}
    P.dup=[...out.values()].filter(g=>g.length>1);render()},
  tidy(fs){const n={};for(const f of fs){const k=({image:'Pictures',pdf:'Documents',doc:'Documents',video:'Videos',audio:'Music',archive:'Archives'})[match(KINDS,ext(f.name))]||'Other';n[k]=(n[k]||0)+1}P.tidy=Object.entries(n);P.tidied=false;render()}
};
const FORM={
  add(v,f){const k=f.dataset.k;if(!v)return;
    if(k==='vault'){const n=v.lastIndexOf(' ');if(n<1)return status('Type the app name, a space, then the key');L(k).push({t:v.slice(0,n).replace(/,$/,''),k:v.slice(n+1)})}
    else L(k).push({t:v.replace(/^https?:\/\//,''),d:false}); render();$(`[data-k="${k}"] input`)?.focus()},
  term(v){const [c,...r]=v.split(' '),a=r.join(' ');
    const o={help:()=>'help, date, calc 2+2, echo hi, tray, clips, clear',date:()=>new Date().toString(),calc:()=>tryCalc(a)||'Not a sum',echo:()=>a,tray:()=>S.tray.map(x=>x.name||x.files.length+' files').join('\n')||'empty',clips:()=>S.clips.length+' clips'};
    P.term=c==='clear'?'':(st('term','SuperDock terminal')+'\n> '+v+'\n'+(Object.hasOwn(o,c)?o[c]():c?`${c}: not found. Type help.`:'')).split('\n').slice(-60).join('\n').trimStart();
    render();const t=$('.term');t.scrollTop=t.scrollHeight;$('[data-form=term] input').focus()}
};
function keyClick(){
  audio??=new AudioContext();audio.resume();const t=audio.currentTime,[f,d,v]={Soft:[900,.03,.12],Clicky:[2600,.02,.16],Deep:[320,.06,.28],Typewriter:[3400,.035,.22],Bubble:[620,.09,.2],Wood:[480,.04,.3]}[st('snd','Soft')],o=audio.createOscillator(),g=audio.createGain();
  o.type='triangle';o.frequency.setValueAtTime(f*(1+Math.random()*.1),t);o.frequency.exponentialRampToValueAtTime(f/3,t+d);g.gain.setValueAtTime(Math.max(.001,v*st('sndv',60)/60),t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+d);
}

/* ---------- installer preview ---------- */
let setupT;
function openSetup(step='start'){
  clearTimeout(setupT);go('closed');
  const opt=(k,n)=>`<label>${n}<input type="checkbox" role="switch" ${st(k,true)?'checked':''} data-opt="${k}"></label>`;
  const part={
    start:`<h2>Install SuperDock</h2><p>Everything runs on this PC. Only Lyrics can go online, and only if you turn it on.</p><div class="set one">${opt('i.start','Start with Windows')}${opt('i.desk','Add a desktop shortcut')}</div><p>Installs for your account only, so no administrator password is needed.</p><div class="wrap">${chip('setup','close','Cancel')}${main('setup','busy','Install SuperDock')}</div>`,
    busy:`<h2>Installing SuperDock</h2><p role="status">Copying files</p><div class="track"><i class="fill"></i></div>`,
    done:`<h2>SuperDock is ready</h2><p>Look at the top of your screen. Point at the notch to open it, or drop a file on it.</p><div class="wrap">${main('setup','open','Open SuperDock')}</div>`
  }[step];
  el('setup',true,`<div class="logo">${logo()}</div><div>${part}</div>`);
  render(); // highlights Installer in the prototype bar
  if(step==='busy')setupT=setTimeout(()=>openSetup('done'),2200);
}
const closeSetup=()=>{clearTimeout(setupT);el('setup',false);el('logos',false)};
FA.setup=s=>{if(s==='close'||s==='open'){closeSetup();go(s==='open'?'nook':'closed')}else openSetup(s)};

/* ---------- events ---------- */
// registered first and in the capture phase, so a locked keyboard reaches nothing else on the page
addEventListener('keydown',e=>{
  if(P.lock){e.preventDefault();e.stopImmediatePropagation();return}
  if((P.idle||P.mag&&e.key==='Escape')&&closeOverlays()){e.stopImmediatePropagation();render();return}
  if(P.sounds&&!e.repeat)keyClick();
},true);
addEventListener('pointermove',e=>{if(!P.mag)return;const m=$('#mag'),r=$('#magr'),z=st('zoom',2);if(!m)return;m.style.transformOrigin=`${e.clientX}px ${e.clientY}px`;m.style.transform=`scale(${z})`;m.style.clipPath=`circle(${90/z}px at ${e.clientX}px ${e.clientY}px)`;r.style.transform=`translate(${e.clientX-92}px,${e.clientY-92}px)`});
layer.addEventListener('click',e=>{if(P.idle&&e.target.closest('#idle'))return closeOverlays();const b=e.target.closest('[data-act]');if(b)A[b.dataset.act](b.dataset.id,b)});
layer.addEventListener('change',e=>{if(e.target.dataset.opt)P[e.target.dataset.opt]=e.target.checked});
layer.addEventListener('pointerdown',e=>{const f=e.target.closest('.float');if(!f||e.target.closest('button'))return;e.preventDefault();
  const r=f.getBoundingClientRect(),dx=e.clientX-r.x,dy=e.clientY-r.y;f.setPointerCapture(e.pointerId);
  f.onpointermove=e=>{f.style.left=Math.min(innerWidth-60,Math.max(60-r.width,e.clientX-dx))+'px';f.style.top=Math.min(innerHeight-40,Math.max(0,e.clientY-dy))+'px';f.style.right=f.style.bottom='auto'};
  f.onpointerup=f.onpointercancel=()=>{f.onpointermove=null}});

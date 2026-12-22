/* SuperDock prototype: everything in the Apps tab. Loaded before the main script in index.html,
   so helpers from there (S, i, esc, ib, go, render, A ...) are only used inside functions. */
const P={}; // per-feature state
const st=(k,d)=>P[k]??d;
const WALL='file:///C:/Windows/Web/4K/Wallpaper/Windows/img0_1920x1200.jpg', PIC='file:///C:/Windows/Web/Wallpaper/';

/* ---------- small building blocks ---------- */
const chip=(act,id,label,on)=>`<button class="chip" data-act="${act}" data-id="${esc(id)}" ${on==null?'':`aria-pressed="${on}"`}>${label}</button>`;
const main=(act,id,label)=>chip(act,id,label).replace('"chip"','"chip go"');
const say=(label,msg)=>chip('say',msg,label);
const pick=(k,opts,d)=>`<div class="wrap" role="group">${opts.map(o=>chip('set',k+'='+o,o,st(k,d)===o)).join('')}</div>`;
const range=(k,label,d,max=100,unit='%',min=0)=>`<label class="rng"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${st(k,d)}" data-rng="${k}" data-unit="${unit}" style="--p:${(st(k,d)-min)/(max-min)*100}%"><output>${st(k,d)}${unit}</output></label>`;
const wrap=(...x)=>`<div class="wrap">${x.join('')}</div>`;
const line=(a,b='',c='')=>`<div class="line"><b>${a}</b><small>${b}</small>${c}</div>`;
const two=(a,b)=>`<div class="two"><div>${a}</div><div>${b}</div></div>`;
const gauge=(name,v,txt)=>`<div class="gauge"><div class="ring">${ring(v)}<span class="num">${txt}</span></div><small>${name}</small></div>`;

const fillRange=r=>r.style.setProperty('--p',(r.value-r.min)/(r.max-r.min)*100+'%');

/* ---------- calculator (a parser, never eval) ---------- */
function calc(src){
  const s=src.toLowerCase().replace(/\s|,/g,'').replace(/×/g,'*').replace(/÷/g,'/'), t=s.match(/\d+\.?\d*|\.\d+|[a-z]+|[-+*/^()%]/g)||[]; let p=0;
  if(!s||t.join('')!==s) throw Error('syntax');
  const fn={sqrt:Math.sqrt,sin:Math.sin,cos:Math.cos,tan:Math.tan,log:Math.log10,ln:Math.log};
  const prim=()=>{const x=t[p++];
    if(x==='('){const v=sum();if(t[p++]!==')')throw Error('bracket');return v}
    if(x==='-')return -pow(); if(x==='pi')return Math.PI; if(x&&Object.hasOwn(fn,x))return fn[x](prim());
    if(x===undefined||isNaN(x))throw Error('syntax'); return +x};
  const post=()=>{let v=prim();while(t[p]==='%'){p++;v/=100}return v};
  const pow=()=>{const b=post();return t[p]==='^'?(p++,b**pow()):b};
  const mul=()=>{let v=pow();while(t[p]==='*'||t[p]==='/')v=t[p++]==='*'?v*pow():v/pow();return v};
  const sum=()=>{let v=mul();while(t[p]==='+'||t[p]==='-')v=t[p++]==='+'?v+mul():v-mul();return v};
  const r=sum(); if(p<t.length||!isFinite(r))throw Error('syntax'); return +r.toPrecision(12);
}
const tryCalc=s=>{try{return String(calc(s))}catch{return ''}};

const entry=(t,s,act='')=>`<div class="entry"><div><b>${t}</b><small>${s}</small></div>${act}</div>`;
const shortDate=d=>new Date(d).toLocaleDateString('en',{weekday:'short',day:'numeric',month:'short'});

/* ---------- the features. tag: works = really runs here, sample = simulated ---------- */
const F=[
['launch','App launcher','rocket-launch','Tools','works','Find apps and features, or type a sum.',()=>`<input class="field" data-live="launch" value="${esc(st('launch',''))}" placeholder="Search, or try 18*4.5" aria-label="Search apps" autocomplete="off"><div data-out="launch" class="outs">${OUT.launch()}</div>`],
['shot','Screenshot','camera','Capture','works','Pick a screen or window. The picture lands in Clips.',()=>wrap(main('shot','','Take screenshot'))],
['record','Screen recording','record','Capture','works','Records the screen you pick and saves a video file.',()=>wrap(P.rec?main('record','','Stop and save'):main('record','','Start recording'))+`<p>${P.rec?'Recording now. Use Stop and save when you are done.':'The video is saved to your Downloads folder.'}</p>`],
['ocr','Text capture','scan','Capture','sample','Select part of the screen and copy the words in it.',()=>two(`<img class="pic" src="${PIC}Theme1/img1.jpg" alt="Sample screen area">`,`<p>Found text</p><h3>Platform 4, 09:42 to Brighton</h3>${wrap(chip('clipText','Platform 4, 09:42 to Brighton','Send to Clips'))}`)],
['color','Colour picker','eyedropper','Capture','works','Pick any colour on screen. It is saved to Clips.',()=>wrap(main('color','','Pick a colour'))+(P.color?`<div class="line"><i class="sw" style="background:${esc(P.color)}"></i><b>${esc(P.color)}</b><small>rgb(${P.color.match(/\w\w/g).map(h=>parseInt(h,16)).join(', ')})</small></div>`:'')],
['voice','Voice transcription','microphone','Capture','sample','Speak and get text. The speech model runs on this PC.',()=>wrap(main('voice','',P.voice?'Stop':'Start talking'))+(P.voice!=null?`<h3>${P.voice?'Listening':'Remind me to send the signed contract after lunch.'}</h3>`:'')+(P.voice===false?wrap(chip('clipText','Remind me to send the signed contract after lunch.','Send to Clips'),chip('noteText','Remind me to send the signed contract after lunch.','Add to Notes')):'')],
['bg','Background removal','user-focus','Files','sample','Cuts the subject out of a photo with an offline model.',()=>two(`<div class="pic ${st('bg',false)?'check':''}"><img src="${PIC}Theme2/img10.jpg" alt="Tulip photo" ${st('bg',false)?'style="clip-path:ellipse(17% 46% at 70% 42%)"':''}></div>`,`<p>${st('bg',false)?'Background removed. This cutout is a stand-in for the real model.':'Tulip.jpg'}</p>${wrap(main('tog','bg',st('bg',false)?'Show original':'Remove background'))}`)],
['convert','Convert and compress','swap','Files','works','Images convert here. Other formats arrive with the desktop app.',()=>pick('fmt',['JPG','WebP','PNG'],'JPG')+range('q','Quality',80,100,'%',10)+`<p>Make it smaller than</p>`+pick('under',Object.keys(UNDER),'Any size')+(P.rawName?`<p>${esc(P.rawName)}${P.raw?'':' is a sample file. Choose a real image to convert it.'}</p>`:'')+wrap(P.raw?main('reconvert','','Convert image'):'',`<label class="chip file ${P.raw?'':'go'}">Choose image<input type="file" accept="image/*" data-file-in="convert"></label>`)+(P.conv?line(esc(P.conv.name),`${size(P.conv.from)} to ${size(P.conv.to)}`,`<a class="chip" href="${P.conv.url}" download="${esc(P.conv.name)}">Save file</a>`):'')],
['zip','Zip','file-zip','Files','sample','Packs everything in the Tray into one archive.',()=>line('In the Tray',S.tray.length+(S.tray.length===1?' item':' items'))+wrap(S.tray.length?main('zip','','Zip the Tray'):'',chip('go','tray','Open Tray'))],
['pdf','PDF tools','file-pdf','Files','sample','Work on PDFs without uploading them.',()=>pick('pdf',['Merge','Split','Compress','Rotate','Reorder','Protect','Unlock','Sign','Watermark','Page numbers','Extract text','Images to PDF','Pages to images','Searchable scan','Crop','Stamp','To PDF'],'Merge')+line(esc(st('pdfFile','Contract signed.pdf')),'',main('say',st('pdf','Merge')+' finished (sample)','Run: '+st('pdf','Merge')))],
['video','Video tools','film-strip','Files','sample','Trim, shrink and convert clips on this PC.',()=>`<p>${esc(st('clip','Holiday clip.mp4'))}</p>`+range('v0','Start',5,60,' s')+range('v1','End',42,60,' s')+pick('vid',['MP4','GIF','Audio only','Mute','1080p','720p','Fit 25 MB'],'MP4')+wrap(main('say','Clip exported (sample)','Export clip'))],
['hud','Volume and brightness','speaker-high','System','sample','Previews the volume, brightness and battery popups. Your real volume and brightness stay as they are.',()=>range('vol','Volume',60)+range('bri','Brightness',80)+wrap(chip('hud','vol','Show volume'),chip('hud','bri','Show brightness'),chip('hud','bat','Show battery'))],
['mixer','Per-app volume','sliders-horizontal','System','sample','Set each app on its own.',()=>range('m1','Spotify',70)+range('m2','Chrome',45)+range('m3','Teams',90)+range('m4','Games',30)+wrap(chip('tog','micOff',P.micOff?'Unmute microphone':'Mute microphone',!!P.micOff),chip('mixReset','','Reset all'))],
['awake','Keep awake','coffee','System','works','Stops this PC from sleeping.',()=>pick('awakeFor',['30 min','1 hour','3 hours','Until off'],'1 hour')+wrap(main('awake','',P.awake?'Let it sleep':'Keep awake'))+(P.awake?`<p>Awake${P.awake===1?' until you turn it off':' until '+hm(new Date(P.awake))}.</p>`:'')],
['stats','System stats','cpu','System','sample','Processor, memory, graphics and disk at a glance.',()=>`<div class="gauges" data-tick="stats">${OUT.stats()}</div>`],
['snap','Window snapping','layout','System','sample','Choose a layout, or drag the sample window to the notch and drop it on one.',()=>`<div class="wrap">${Object.keys(SNAP).map(k=>`<button class="lay" data-act="snap" data-id="${k}" aria-label="${k}" title="${k}" aria-pressed="${P.snap===k}"><i style="left:${SNAP[k][0]}%;top:${SNAP[k][1]}%;width:${SNAP[k][2]}%;height:${SNAP[k][3]}%"></i></button>`).join('')}</div>`+wrap(P.snap?chip('snap','','Close sample window'):'')],
['notes','Notes','note-pencil','Tools','works','A quick scratchpad.',()=>`<textarea class="field note" data-txt="note" aria-label="Note" placeholder="Write something">${esc(st('note',''))}</textarea>`],
['calc','Calculator','calculator','Tools','works','Type a sum. Also knows sqrt, sin, log, pi and %.',()=>`<input class="field" data-live="calc" value="${esc(st('calc',''))}" placeholder="(1200 + 340) * 18%" aria-label="Sum" autocomplete="off"><div class="res num" data-out="calc">${OUT.calc()}</div>`],
['ring','Ring menu','circle-dashed','Tools','works','Right-click the desktop to open tools around the pointer.',()=>wrap(main('ring','','Open ring'))],
['keys','Global shortcuts','keyboard','Tools','works','Choose one, then press the new keys. Here they work while this page is in front.',()=>Object.entries(KEYS).map(([k,[n]])=>line(n,'',chip('bind',k,P.bind===k?'Press keys':esc(combo(k)),P.bind===k))).join('')+(P.clash?`<p role="alert">${esc(P.clash)}</p>`:'')],
['widgets','Custom widgets','puzzle-piece','Tools','works','Choose what the Nook shows on each side.',()=>two(`<p>Left</p>${pick('w0',['Music','Stats','Clock','Devices'],'Music')}`,`<p>Right</p>${pick('w1',['Calendar','Notes','Stats','Devices'],'Calendar')}`)+wrap(chip('go','nook','See it in the Nook'))]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body}));
const TAG={works:'Works here',sample:'Sample'};

const SNAP={'Left half':[0,0,50,100],'Right half':[50,0,50,100],'Left two thirds':[0,0,66.6,100],'Right third':[66.6,0,33.4,100],'Top left':[0,0,50,50],'Top right':[50,0,50,50],'Bottom left':[0,50,50,50],'Bottom right':[50,50,50,50],'Full screen':[0,0,100,100]};
const KEYS={launch:['App launcher','Ctrl+Space'],clips:['Clipboard history','Ctrl+Shift+V'],tray:['Tray','Ctrl+Shift+Y'],shot:['Screenshot','Ctrl+Shift+S'],ring:['Ring menu','Ctrl+Shift+E']};
const combo=k=>st('key.'+k,KEYS[k][1]);
const APPS=['Notepad','File Explorer','Windows Terminal','Photos','Microsoft Edge','Settings for Windows'];

const HUE={Capture:350,Files:212,Media:322,Work:264,System:228,Tools:190,Extras:24};
const plate=f=>`<em class="plate" style="--hue:${HUE[f.cat]??212}">${i(f.icon)}</em>`;
const CATS=['Capture','Files','Media','Work','System','Tools','Extras'];
const pins=()=>P.pins??=['shot','record','color','ocr','convert','pdf','notes','tasks','calc','launch','awake','hud'];
const appRow=f=>`<button class="app" data-act="feat" data-id="${f.id}">${plate(f)}<span>${f.name}</span></button>`;

/* ---------- pieces refreshed without a full redraw ---------- */
const OUT={
  calc:()=>st('calc','')?esc(tryCalc(P.calc))||'<small>Keep typing</small>':'',
  launch(){const q=st('launch','').trim().toLowerCase(), n=/[-+*/^%(]/.test(q)&&tryCalc(q);
    const f=F.filter(f=>f.id!=='launch'&&(f.name+' '+f.desc).toLowerCase().includes(q)), a=APPS.filter(x=>x.toLowerCase().includes(q));
    return (n?line(esc(n),'Result',chip('clipText',n,'Send to Clips')):'')+wrap(...a.map(x=>say(x,x+' would open (sample)')),...f.map(x=>chip('feat',x.id,x.name)))||'<p>Nothing found</p>'},
  stats(){const s=P.hist??=[.23,.58,.11,.41]; P.hist=s.map((v,n)=>n===3?v:Math.min(.95,Math.max(.04,v+(Math.random()-.5)*.1)));return ['Processor','Memory','Graphics','Disk'].map((n,k)=>gauge(n,P.hist[k],Math.round(P.hist[k]*100))).join('')},
  // a search always covers every app, whichever tab is selected
  apps(){const q=st('appq','').trim().toLowerCase(), c=st('cat','Pinned');
    if(q){const name=f=>f.name.toLowerCase().includes(q), xs=F.filter(f=>(f.name+f.cat+f.desc).toLowerCase().includes(q)).sort((a,b)=>name(b)-name(a));return xs.map(appRow).join('')||`<p>No app matches "${esc(q)}"</p>`}
    if(c==='Pinned')return pins().length?`<div class="tiles">${pins().map(id=>F.find(f=>f.id===id)).map(appRow).join('')}</div>`:'<p>Nothing pinned. Open an app and press its pin to keep it here.</p>';
    if(c==='All')return CATS.map(c=>`<h3>${c}</h3>`+F.filter(f=>f.cat===c).map(appRow).join('')).join('');
    return F.filter(f=>f.cat===c).map(appRow).join('')}
};

const appSearch=()=>`<label class="search solo">${i('magnifying-glass-bold')}<input data-live="appq" data-to="apps" value="${esc(st('appq',''))}" placeholder="Search ${F.length} apps" aria-label="Search apps" autocomplete="off"></label>`;

/* ---------- views ---------- */
const FV={
  apps:()=>tabs()+`<div class="afind">${pick('cat',['Pinned','All',...CATS],'Pinned')}</div><div class="apps" data-out="apps">${OUT.apps()}</div>`,
  feat(){const f=F.find(f=>f.id===S.feat);
    return `<div class="bar">${ib('go','caret-left-bold','Back',`data-id="${S.back||'apps'}"`)}${plate(f)}<b class="ttl">${f.name}</b><span class="tag">${TAG[f.tag]}</span><span class="grow"></span><span role="status" class="stat">${esc(P.say||'')}</span>${ib('pinApp','push-pin-bold',pins().includes(f.id)?'Unpin from Apps':'Pin to Apps',`data-id="${f.id}" aria-pressed="${pins().includes(f.id)}"`)}${ib('go','gear-six','Settings','data-id="settings"')}</div>
      <div class="fx"><p>${f.desc}</p>${f.body()}</div>`}
};
const WID={
  Devices:()=>devWidget(),
  Stats:()=>`<div class="gauges" data-tick="stats">${OUT.stats()}</div>`,
  Clock:()=>`<div class="clockw"><b class="num" data-clock>${clk()}</b><span>${new Date().toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}</span></div>`,
  Notes:()=>`<textarea class="field note" data-txt="note" aria-label="Note" placeholder="Write something">${esc(st('note',''))}</textarea>`
};

/* ---------- actions ---------- */
let sayT,stream,recorder,lock,awakeT;
const status=m=>{P.say=m;render();clearTimeout(sayT);sayT=setTimeout(()=>{P.say='';const s=$('.stat');if(s)s.textContent=''},2600)};
const addClip=o=>{if(!S.set.clips)return status('Clipboard history is off in Settings');S.clips.unshift(item(o));status('Sent to Clips')};
const grab=()=>navigator.mediaDevices.getDisplayMedia({video:true});
const stopAwake=()=>{clearTimeout(awakeT);P.awake=0;lock?.release();lock=null};
async function holdAwake(){try{lock=await navigator.wakeLock.request('screen');return true}catch{return false}}
const FA={
  feat:id=>{S.back=null;S.feat=id;P.say='';go('feat')}, say:status,
  set:v=>{const n=v.indexOf('=');P[v.slice(0,n)]=v.slice(n+1);render()}, tog:k=>{P[k]=!P[k];render()},
  pinApp:id=>{P.pins=pins().includes(id)?pins().filter(x=>x!==id):[...pins(),id];status(pins().includes(id)?'Pinned':'Unpinned')},
  clipText:t=>addClip({type:'text',text:t}), noteText:t=>{P.note=(P.note?P.note+'\n':'')+t;status('Added to Notes')},
  hud:k=>showHud(k),
  voice:()=>{P.voice=!P.voice;render()},
  zip:()=>{const n=S.tray.reduce((a,x)=>a+(x.files?x.files.reduce((b,f)=>b+f.size,0):x.size),0);S.tray=[file('Tray.zip',Math.round(n*.9)),...S.tray];status('Tray.zip added to the Tray (sample)')},
  snap:k=>{P.snap=k;const w=$('#win');w.hidden=!k;if(k){const [x,y,a,b]=SNAP[k];w.style.cssText=`left:${x}%;top:${y}%;width:${a}%;height:${b}%`}render()},
  bind:k=>{P.bind=P.bind===k?null:k;P.clash='';render()},
  ring:()=>openRing(innerWidth/2,innerHeight/2+40),
  async color(){if(!window.EyeDropper)return status('Not available in this browser');try{P.color=(await new EyeDropper().open()).sRGBHex.toUpperCase()}catch{return}addClip({type:'color',text:P.color})},
  async shot(){let s;try{s=await grab()}catch{return status('Screenshot cancelled')}
    const v=document.createElement('video');v.srcObject=s;v.muted=true;await v.play();await new Promise(r=>v.requestVideoFrameCallback(r));
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);s.getTracks().forEach(t=>t.stop());
    c.toBlob(b=>addClip({type:'image',name:`Screenshot ${hm(new Date()).replace(':','.')}.png`,raw:b,src:URL.createObjectURL(b)}))},
  async record(){if(P.rec)return recorder.stop();
    try{stream=await grab()}catch{return status('Recording cancelled')}
    const parts=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>parts.push(e.data);
    recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());P.rec=false;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(parts,{type:recorder.mimeType}));a.download='SuperDock recording.webm';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);status('Recording saved')};
    stream.getVideoTracks()[0].onended=()=>recorder.state!=='inactive'&&recorder.stop();recorder.start();P.rec=true;P.recAt=Date.now();render()},
  async awake(){if(P.awake){stopAwake();return render()}
    if(!await holdAwake())return status('Windows did not allow it. Try again.');
    const m={'30 min':30,'1 hour':60,'3 hours':180}[st('awakeFor','1 hour')];P.awake=m?Date.now()+m*6e4:1;if(m)awakeT=setTimeout(()=>{stopAwake();render()},m*6e4);render()}
};
FA.reconvert=()=>convert(P.raw);
const UNDER={'Any size':0,'200 KB':2e5,'500 KB':5e5,'1 MB':1e6};
// the best quality that fits the limit; when even the lowest quality is too big, the picture gets smaller
async function squeeze(c,type,max){
  const enc=(c,q)=>new Promise(r=>c.toBlob(r,type,q)),top=st('q',80)/100;let out=await enc(c,top);if(!max||out.size<=max)return out;
  for(let turn=0;turn<14;turn++){
    if(type!=='image/png'){let a=.3,b=Math.max(.35,top),best=null;for(let k=0;k<6;k++){const q=(a+b)/2,t=await enc(c,q);if(t.size<=max){best=t;a=q}else b=q}if(best)return best}
    const n=document.createElement('canvas');n.width=Math.max(1,Math.round(c.width*.75));n.height=Math.max(1,Math.round(c.height*.75));const x=n.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,n.width,n.height);c=n;out=await enc(c,top);if(out.size<=max)return out}
  return out}
async function convert(f,{scale=1,turn=false}={}){
  const type={JPG:'image/jpeg',WebP:'image/webp',PNG:'image/png'}[st('fmt','JPG')];
  try{const b=await createImageBitmap(f),c=document.createElement('canvas');const w=Math.max(1,Math.round(b.width*scale)),h=Math.max(1,Math.round(b.height*scale));c.width=turn?h:w;c.height=turn?w:h;const x=c.getContext('2d');
    if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)} if(turn){x.translate(h,0);x.rotate(Math.PI/2)} x.drawImage(b,0,0,w,h);
    const out=await squeeze(c,type,UNDER[st('under','Any size')]); if(P.conv)URL.revokeObjectURL(P.conv.url);
    P.conv={name:f.name.replace(/\.[^.]+$/,'')+'.'+st('fmt','JPG').toLowerCase(),from:f.size,to:out.size,url:URL.createObjectURL(out)};status('Converted')
  }catch{status('That file is not an image this browser can read')}
}

/* ---------- popups in the closed notch ---------- */
let hudT;
async function showHud(k){
  let h={vol:['speaker-high','Volume',st('vol',60)],bri:['sun','Brightness',st('bri',80)]}[k];
  if(!h){const b=await navigator.getBattery?.().catch(()=>null);h=['battery-high',b?.charging?'Charging':'Battery',b?Math.round(b.level*100):82]}
  S.hud=h;go('closed');clearTimeout(hudT);hudT=setTimeout(()=>{S.hud=null;if(S.view==='closed')render(true)},2200);
}

/* ---------- ring menu ---------- */
const RING=[['shot','camera'],['color','eyedropper'],['ocr','scan'],['notes','note-pencil'],['calc','calculator'],['snap','layout'],['awake','coffee'],['launch','rocket-launch']];
const closeRing=()=>{$('#ring').hidden=true};

/* ---------- events ---------- */
function initFeatures(){
  const ringEl=$('#ring');
  addEventListener('contextmenu',e=>{const items=ringFor(e);if(items===null)return;e.preventDefault();openRing(e.clientX,e.clientY,items)});
  for(const t of ['pointerover','focusin'])ringEl.addEventListener(t,e=>{const b=e.target.closest('button');if(b)ringEl.querySelector('output').textContent=b.ariaLabel});
  ringEl.addEventListener('click',e=>{const b=e.target.closest('button');if(b){closeRing();ringItems[b.dataset.ring].run?.()}});
  addEventListener('pointerdown',e=>{if(!e.target.closest('#ring'))closeRing()});
  body.addEventListener('input',e=>{const d=e.target.dataset;
    if(d.txt)P[d.txt]=e.target.value;
    if(d.live){P[d.live]=e.target.value;const k=d.to||d.live,n=body.querySelector(`[data-out="${k}"]`);if(n)n.innerHTML=OUT[k]()}
    if(d.rng){P[d.rng]=+e.target.value;e.target.nextElementSibling.textContent=e.target.value+d.unit;
      if(d.rng==='v0'||d.rng==='v1'){const other=d.rng==='v0'?'v1':'v0',v=P[d.rng],o=st(other,other==='v1'?42:5);if(d.rng==='v0'?v>=o:v<=o){P[d.rng]=d.rng==='v0'?Math.max(0,o-1):o+1;e.target.value=P[d.rng];e.target.nextElementSibling.textContent=P[d.rng]+d.unit}}}
    if(e.target.type==='range')fillRange(e.target);
    if('seek' in d){P.pos=+e.target.value;showPos();lyTick()}});
  body.addEventListener('change',e=>{const to=e.target.dataset.fileIn,f=e.target.files?.[0];if(!to||!f)return;if(FILES[to])return FILES[to]([...e.target.files]);P.raw=f;P.rawName=f.name;convert(f)});
  addEventListener('keydown',e=>{
    if(e.key==='Escape'){closeRing();if(P.bind){P.bind=null;e.stopImmediatePropagation();render()}return}
    if(['Control','Shift','Alt','Meta'].includes(e.key))return;
    const c=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.code==='Space'?'Space':e.key.length===1?e.key.toUpperCase():e.key].filter(Boolean).join('+');
    if(P.bind){if(e.key==='Tab')return;e.preventDefault();const o=Object.keys(KEYS).find(k=>k!==P.bind&&combo(k)===c);
      if(!e.ctrlKey&&!e.altKey)P.clash='Include Ctrl or Alt so it does not block normal typing.';
      else if(o)P.clash=`${c} is already used by ${KEYS[o][0]}.`;
      else{P['key.'+P.bind]=c;P.bind=null;P.clash=''}
      return render()}
    const typing=e.target.matches?.('input:not([type=checkbox],[type=range]),textarea');
    if(e.key==='Enter'&&e.target.dataset?.live==='appq'){e.preventDefault();return body.querySelector('.app')?.click()}
    if(!typing&&S.view!=='closed'&&/^[1-6]$/.test(c)){e.preventDefault();return go(['nook','tray','clips','focus','apps','board'][c-1])}
    const k=Object.keys(KEYS).find(k=>combo(k)===c);if(!k)return;e.preventDefault();
    if(k==='ring')FA.ring();else if(k==='next')FA.cqNext();else if(k==='clips'||k==='tray')go(k);else FA.feat(k);
  },true);
  // the browser drops the wake lock when the tab is hidden, so take it again on return
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&P.awake)holdAwake()});
  setInterval(()=>{if(S.playing){const {len}=song();P.pos=(P.pos+1)%len;showPos();lyTick()}},1000);
  setInterval(()=>{const c=$('[data-idle]');if(c)c.textContent=hm(new Date())},1000);
  setInterval(()=>body.querySelectorAll('[data-tick]').forEach(n=>n.innerHTML=OUT[n.dataset.tick]()),1500);
}

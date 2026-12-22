/* SuperDock: the first group of apps, and the building blocks every app is made of. Loaded after host.js.
   Helpers from app.js (S, i, esc, ib, go, render, A ...) are only used inside functions, because it loads last. */
const P={}; // what each app remembers. host.js saves it, except for the names in BRIEF
const st=(k,d)=>P[k]??d;

/* ---------- small building blocks ---------- */
const chip=(act,id,label,on)=>`<button class="chip" data-act="${act}" data-id="${esc(id)}" ${on==null?'':`aria-pressed="${on}"`}>${label}</button>`;
const main=(act,id,label)=>chip(act,id,label).replace('"chip"','"chip go"');
const pick=(k,opts,d)=>`<div class="wrap" role="group">${opts.map(o=>chip('set',k+'='+o,esc(o),st(k,d)===o)).join('')}</div>`;
const range=(k,label,d,max=100,unit='%',min=0)=>`<label class="rng"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${st(k,d)}" data-rng="${k}" data-unit="${unit}" style="--p:${(st(k,d)-min)/(max-min)*100}%"><output>${st(k,d)}${unit}</output></label>`;
// a slider for something outside SuperDock. SLIDE[k] is told each new value
const slide=(k,label,v,id='',unit='%',max=100,min=0)=>`<label class="rng"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${v}" data-sl="${k}" data-id="${esc(id)}" data-unit="${unit}" style="--p:${(v-min)/(max-min)*100}%"><output>${v}${unit}</output></label>`;
const wrap=(...x)=>`<div class="wrap">${x.join('')}</div>`;
const line=(a,b='',c='')=>`<div class="line"><b>${a}</b><small>${b}</small>${c}</div>`;
const two=(a,b)=>`<div class="two"><div>${a}</div><div>${b}</div></div>`;
const gauge=(name,v,txt)=>`<div class="gauge"><div class="ring">${ring(v)}<span class="num">${txt}</span></div><small>${name}</small></div>`;
const entry=(t,s,act='')=>`<div class="entry"><div><b>${t}</b><small>${s}</small></div>${act}</div>`;
const shortDate=d=>new Date(d).toLocaleDateString('en',{weekday:'short',day:'numeric',month:'short'});
const fillRange=r=>r.style.setProperty('--p',(r.value-r.min)/(r.max-r.min)*100+'%');
const input=(k,ph,x='')=>`<input class="field" data-txt="${k}" value="${esc(st(k,''))}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" ${x}>`;
const wait='<div class="skel"></div>';
// runs the last of many quick calls, such as while a slider moves
const lateT={};const late=(k,f,ms=60)=>{const busy=k in lateT;lateT[k]=f;if(!busy)setTimeout(()=>{const g=lateT[k];delete lateT[k];g()},ms)};
async function pickFile(o={}){N.choosing=true;try{return (await call('choose',o)).filter(Boolean)}catch(e){status(why(e));return []}finally{N.choosing=false}}
// a small copy of any picture on disk, by its path
const PICS=new Map();
const pic=path=>{if(!path)return '';if(!PICS.has(path)){PICS.set(path,'');call('serve',{path}).then(f=>{PICS.set(path,f.url);paintSoon()},()=>{})}return PICS.get(path)};
const ICONS=new Map();
const appIcon=t=>{if(!ICONS.has(t)){ICONS.set(t,'');call('icon',{target:t,size:32}).then(u=>{ICONS.set(t,u);const o=body.querySelector('[data-out=launch]');if(o)o.innerHTML=OUT.launch()},()=>{})}const u=ICONS.get(t);return u?`<img class="ai" src="${u}" alt="">`:''};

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

/* ---------- PDF and video ---------- */
const PDFS=['Merge','Split','Compress','Rotate','Reorder','Protect','Unlock','Sign','Watermark','Page numbers','Extract text','Remove pages','Images to PDF','Pages to images','Searchable scan','Crop','Stamp','To PDF'];
const PDFASK={'Remove pages':()=>input('pdfr','Pages to take out, such as 2, 5-7'),Split:()=>input('pdfr','Pages for each part, such as 1-3, 4-. Empty means one file a page'),Reorder:()=>input('pdfr','New order, such as 3, 1, 2'),Rotate:()=>pick('pdft',['90','180','270'],'90'),Protect:()=>pwField('pdfp','New password'),Unlock:()=>pwField('pdfp','Its password'),
  Watermark:()=>input('pdfw','Text across each page'),Stamp:()=>input('pdfw','Stamp, such as Approved'),Crop:()=>range('pdfc','Cut from each side',10,40),
  Sign:()=>`<p>Draw your signature, or choose a picture of it.</p><canvas class="wave signpad" data-sign width="560" height="140" role="img" aria-label="Draw your signature here"></canvas>`+wrap(chip('signClear','','Clear'),chip('signPick','','Choose picture'),N.sign?`<small>${esc(N.sign.name)}</small>`:'')};
const pwField=(k,ph)=>`<input class="field" type="password" data-pw="${k}" value="${esc(N[k]||'')}" placeholder="${ph}" aria-label="${ph}" autocomplete="off">`;
const pdfTakes=m=>m==='Images to PDF'?['Pictures','*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif']:m==='To PDF'?['Documents','*.docx;*.pptx;*.epub;*.html;*.htm;*.md;*.txt']:['PDF files','*.pdf'];
const fileLines=xs=>xs.slice(0,4).map(x=>line(esc(x.name),size(x.size||0))).join('')+(xs.length>4?`<p>and ${xs.length-4} more</p>`:'');
const pdfBody=()=>{const m=st('pdf','Merge'),xs=N.pdfs||[];return pick('pdf',PDFS,'Merge')+fileLines(xs)+(PDFASK[m]?.()||'')+(xs.length&&!/^(Protect|Unlock|Merge|Images to PDF|To PDF)$/.test(m)?pwField('pdfo','Password, only if the PDF has one'):'')
  +wrap(xs.length?main('pdfGo','',m):'',chip('pdfPick','',xs.length?'Choose other files':'Choose files'))+madeRow()+(N.text?`<pre class="code">${esc(N.text.slice(0,4000))}</pre>`+wrap(chip('copyT',N.text,'Copy all'),chip('clipText',N.text,'Send to Clips')):'')};
const VIDS=['MP4','GIF','Audio only','Mute','1080p','720p','Fit 25 MB','Join'];
const vidLen=()=>Math.max(1,Math.ceil(N.vlen||1));
const videoBody=()=>{const xs=N.clip||[],n=vidLen();return fileLines(xs)+(xs.length?(st('vid','MP4')==='Join'?'':range('v0','Start',0,n,' s')+range('v1','End',n,n,' s'))+pick('vid',VIDS,'MP4'):'')
  +wrap(xs.length?main('vidGo','',st('vid','MP4')==='Join'?'Join videos':'Export'):'',xs.length?chip('vidPick','','Choose another'):main('vidPick','','Choose video'))+madeRow()};

/* ---------- the apps ---------- */
const F=[
['launch','App launcher','rocket-launch','Tools','','Find apps, files and features, or type a sum.',()=>`<input class="field" data-live="launch" value="${esc(st('launch',''))}" placeholder="Search, or try 18*4.5" aria-label="Search apps" autocomplete="off"><div data-out="launch" class="outs">${OUT.launch()}</div>`+wrap(chip('reindex','','Look for new apps'))],
['shot','Screenshot','camera','Capture','','The picture lands in Clips, and on the clipboard.',()=>pick('shotOf',['Area','Window','Full screen'],'Area')+line('Wait first','so you can open a menu',pick('shotIn',['No','3 s','5 s','10 s'],'No'))+wrap(main('shot','','Take screenshot'),chip('feat','markup','Mark it up'))+(N.shot?`<img class="pic tall" src="${N.shot.url}" alt="Your latest screenshot">`+wrap(chip('openPath',N.shot.path,'Open'),chip('revealPath',N.shot.path,'Show in folder'),chip('pinNew','','Pin to screen'),chip('shotRead','','Copy its text')):'')],
['record','Screen recording','record','Capture','','Records the screen with sound and saves an MP4 to Videos.',()=>P.rec?wrap(main('record','','Stop and save'),chip('recPause','',N.recPause?'Resume':'Pause'))+`<p>Recording <span class="num" data-rec>${recText()}</span></p>`:pick('recOf',['Full screen','Window','Area'],'Full screen')+pick('fps',['15 fps','30 fps','60 fps'],SLOW?'15 fps':'30 fps')+line('Sound','',pick('recSnd',Object.keys(RECSND),'This PC'))+line('Show the mouse pointer','',toggle('recPtr','Show the mouse pointer',true))+wrap(main('record','','Start recording'))+madeRow()],
['ocr','Text capture','scan','Capture','','Select part of the screen and copy the words in it. Windows reads them on this PC.',()=>wrap(main('ocr','','Select an area'),chip('ocrPick','','Read a picture'))+(N.ocr==null?'':N.ocr?`<pre class="code">${esc(N.ocr)}</pre>`+wrap(chip('copyT',N.ocr,'Copy'),chip('clipText',N.ocr,'Send to Clips'),chip('noteText',N.ocr,'Add to Notes')):'<p>No text found there.</p>')],
['color','Colour picker','eyedropper','Capture','','Pick any colour on screen. It is copied and saved to Clips.',()=>wrap(main('color','','Pick a colour'))+(P.color?`<div class="line"><i class="sw" style="background:${esc(P.color)}"></i><b>${esc(P.color)}</b><small>rgb(${P.color.match(/\w\w/g).map(h=>parseInt(h,16)).join(', ')})</small></div>`:'')],
['voice','Voice transcription','microphone','Capture','','Speak and get text. The speech recogniser in Windows does the work on this PC.',()=>wrap(main('voice','',N.listen?'Stop':'Start talking'),chip('voicePick','','Read a sound file'))+(N.listen?'<p role="status">Listening. Pause between sentences.</p>':'')+(N.said?`<textarea class="field note" data-said aria-label="What you said">${esc(N.said)}</textarea>`+wrap(chip('saidCopy','','Copy'),chip('saidPaste','','Type into my app'),chip('saidNote','','Add to Notes'),chip('saidNew','','Clear')):'')+line('Clean up what I say','removes ums and turns “comma” into ,',toggle('saytidy','Clean up what I say',true))],
['bg','Background removal','user-focus','Files','','Cuts the subject out of any picture, on this PC. A photo takes a few seconds.',()=>{const x=N.pics?.[0],m=N.made?.[0];return (x?`<div class="two"><div class="pic check"><img src="${pic(m?m.path:x.path)}" alt="${m?'Without its background':'Your picture'}"></div><div>${pick('bghow',['Automatic','Photo','Flat colour'],'Automatic')}${st('bghow','Automatic')==='Flat colour'?range('bgt','How much to remove',24,90,'',4):''}${wrap(main('bgGo','','Remove background'),chip('picPick','','Choose another'))}${m?wrap(chip('openPath',m.path,'Open'),chip('revealPath',m.path,'Show in folder')):''}</div></div>`:wrap(main('picPick','','Choose picture')))}],
['convert','Convert and compress','swap','Files','','Changes the format or the size of pictures, phone photos too. Copies carry no location or camera details.',()=>pick('fmt',['JPG','WebP','PNG'],'JPG')+range('q','Quality',80,100,'%',10)+`<p>Longest side</p>`+pick('cvl',Object.keys(SIDES),'As it is')+`<p>Make it smaller than</p>`+pick('under',Object.keys(UNDER),'Any size')+fileLines(N.pics||[])+wrap(N.pics?.length?main('convert','',N.pics.length>1?`Convert ${N.pics.length} pictures`:'Convert picture'):'',chip('picPick','',N.pics?.length?'Choose others':'Choose pictures'))+madeRow()],
['zip','Zip','file-zip','Files','','Packs files into one archive, or unpacks one.',()=>line('In the Tray',S.tray.length+(S.tray.length===1?' item':' items'),S.tray.length?chip('zipTray','','Zip the Tray'):'')+wrap(main('zipPick','','Choose files to zip'),chip('unzipPick','','Unpack a zip'))+madeRow()],
['pdf','PDF tools','file-pdf','Files','','Work on PDFs without uploading them. Your own file is never changed.',()=>pdfBody()],
['video','Video tools','film-strip','Files','','Trim, shrink and convert clips on this PC.',()=>videoBody()],
['hud','Volume and brightness','speaker-high','System','','Changes both for the whole PC, and shows them in the notch when they change.',()=>slide('vol','Volume',N.vol??0)+(N.bri==null?'<p>No screen here lets Windows change its brightness.</p>':slide('bri','Brightness',N.bri))+wrap(chip('muteAll','',N.muted?'Unmute':'Mute',!!N.muted))+line('Show changes in the notch','',toggle('volpop','Show changes in the notch',true))],
['mixer','Per-app volume','sliders-horizontal','System','','Set each app that plays sound on its own.',()=>mixerBody()],
['awake','Keep awake','coffee','System','','Stops this PC from sleeping.',()=>pick('awakeFor',['30 min','1 hour','3 hours','Until off'],'1 hour')+wrap(main('awake','',P.awake?'Let it sleep':'Keep awake'))+(P.awake?`<p>Awake${P.awake===1?' until you turn it off':' until '+hm(new Date(P.awake))}.</p>`:'')],
['stats','System stats','cpu','System','','Processor, memory, graphics and disk at a glance.',()=>`<div class="gauges" data-tick="stats">${OUT.stats()}</div>`],
['snap','Window snapping','layout','System','','Moves the window you used last. Choose a layout.',()=>`<p>${N.front?.app?`${esc(N.front.app)}: ${esc(N.front.title.slice(0,80))}`:'Click in a window first, then come back here.'}</p><div class="wrap">${Object.keys(SNAP).map(k=>`<button class="lay" data-act="snap" data-id="${k}" aria-label="${k}" title="${k}"><i style="left:${SNAP[k][0]}%;top:${SNAP[k][1]}%;width:${SNAP[k][2]}%;height:${SNAP[k][3]}%"></i></button>`).join('')}</div>`+(N.snap?wrap(chip('unsnap','','Put it back')):'')],
['notes','Notes','note-pencil','Tools','','A quick scratchpad.',()=>''],
['calc','Calculator','calculator','Tools','','Type a sum. Also knows sqrt, sin, log, pi and %.',()=>`<input class="field" data-live="calc" value="${esc(st('calc',''))}" placeholder="(1200 + 340) * 18%" aria-label="Sum" autocomplete="off"><div class="res num" data-out="calc">${OUT.calc()}</div>`],
['ring','Ring menu','circle-dashed','Tools','','',()=>''],
['keys','Global shortcuts','keyboard','Tools','','Choose one, then press the new keys. They work in every app.',()=>Object.entries(KEYS).map(([k,[n]])=>line(n,N.badKeys?.includes(k)?'another app already uses it':'',chip('bind',k,P.bind===k?'Press keys':esc(combo(k)||'None'),P.bind===k)+(combo(k)?chip('unbind',k,'Turn off'):''))).join('')+(P.clash?`<p role="alert">${esc(P.clash)}</p>`:'')],
['widgets','Nook editor','puzzle-piece','Tools','','Choose what the Nook shows, how wide each part is and in which order.',()=>'']
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body}));

const SNAP={'Left half':[0,0,50,100],'Right half':[50,0,50,100],'Left two thirds':[0,0,66.6,100],'Right third':[66.6,0,33.4,100],'Left third':[0,0,33.4,100],'Centre third':[33.3,0,33.4,100],'Centre half':[25,0,50,100],'Top left':[0,0,50,50],'Top right':[50,0,50,50],'Bottom left':[0,50,50,50],'Bottom right':[50,50,50,50],'Full screen':[0,0,100,100]};
const RECSND={'This PC':[true,false],Microphone:[false,true],Both:[true,true],None:[false,false]};
const KEYS={launch:['App launcher','Ctrl+Space'],clips:['Clipboard history','Ctrl+Shift+V'],tray:['Tray','Ctrl+Shift+Y'],shot:['Screenshot','Ctrl+Shift+S'],ring:['Ring menu','Ctrl+Shift+E']};
const combo=k=>st('key.'+k,KEYS[k][1]);
const syncKeys=()=>call('shortcuts',{list:Object.keys(KEYS).filter(combo).map(k=>[k,combo(k)])}).then(x=>{N.badKeys=x;if(S.view==='feat'&&S.feat==='keys')render()},e=>status(why(e)));

const HUE={Capture:350,Files:212,Media:322,Work:264,System:228,Tools:190,Extras:24};
const plate=f=>`<em class="plate" style="--hue:${HUE[f.cat]??212}">${i(f.icon)}</em>`;
const CATS=['Capture','Files','Media','Work','System','Tools','Extras'];
const pins=()=>P.pins??=['shot','record','color','ocr','convert','pdf','notes','tasks','calc','launch','awake','docky'];
const appRow=f=>`<button class="app" data-act="feat" data-id="${f.id}">${plate(f)}<span>${f.name}</span></button>`;

/* ---------- pieces refreshed without a full redraw ---------- */
const OUT={
  calc:()=>st('calc','')?esc(tryCalc(P.calc))||'<small>Keep typing</small>':'',
  launch(){const q=st('launch','').trim().toLowerCase(), n=/[-+*/^%(]/.test(q)&&tryCalc(q), f=q?seekApps(q).filter(f=>f.id!=='launch').slice(0,12):[];
    return (n?line(esc(n),'Result',chip('copyT',n,'Copy')):'')+wrap(...(N.hits||[]).map(x=>chip('start',x.target,appIcon(x.target)+esc(x.name))),...f.map(x=>chip('feat',x.id,x.name)))||'<p>Nothing found</p>'},
  stats(){const s=N.stats;return ['Processor','Memory','Graphics','Disk',...(s?.signal==null?[]:['Wi-Fi'])].map((n,k)=>{const v=s&&[s.cpu,s.memory,s.graphics,s.disk,s.signal/100][k];return gauge(n,v||0,v==null?'–':Math.round(v*100))}).join('')},
  // a search always covers every app, whichever tab is selected
  apps(){const q=st('appq','').trim().toLowerCase(), c=st('cat','Pinned');
    if(q){const xs=seekApps(q);return xs.map(appRow).join('')||`<p>No app matches "${esc(q)}"</p>`}
    if(c==='Pinned')return pins().length?`<div class="tiles">${pins().map(id=>F.find(f=>f.id===id)).filter(Boolean).map(appRow).join('')}</div>`:'<p>Nothing pinned. Open an app and press its pin to keep it here.</p>';
    if(c==='All')return CATS.map(c=>`<h3>${c}</h3>`+F.filter(f=>f.cat===c).map(appRow).join('')).join('');
    return F.filter(f=>f.cat===c).map(appRow).join('')}
};
let lookN=0;
async function lookUp(){const n=++lookN;try{const r=await call('find',{text:st('launch','').trim(),limit:12});if(n!==lookN)return;N.hits=r;const o=body.querySelector('[data-out=launch]');if(o){o.innerHTML=OUT.launch();fitFeat()}}catch(e){status(why(e))}}
const appSearch=()=>`<label class="search solo">${i('magnifying-glass-bold')}<input data-live="appq" data-to="apps" value="${esc(st('appq',''))}" placeholder="Search" aria-label="Search apps" autocomplete="off"></label>`;

/* ---------- views ---------- */
const FV={
  apps:()=>tabs()+`<div class="afind">${pick('cat',['Pinned','All',...CATS],'Pinned')}</div><div class="apps" data-out="apps">${OUT.apps()}</div>`,
  feat(){const f=F.find(f=>f.id===S.feat);
    return `<div class="bar">${ib('go','caret-left-bold','Back',`data-id="${S.back||'apps'}"`)}${plate(f)}<b class="ttl">${f.name}</b><span class="grow"></span><span role="status" class="stat">${esc(P.say||'')}</span>${ib('pinApp','push-pin-bold',pins().includes(f.id)?'Unpin from Apps':'Pin to Apps',`data-id="${f.id}" aria-pressed="${pins().includes(f.id)}"`)}${ib('go','gear-six','Settings','data-id="settings"')}</div>
      ${jobBar()}<div class="fx"><p>${f.desc}</p>${f.body()}</div>`}
};
const WID={
  Devices:()=>devWidget(),
  Stats:()=>`<div class="gauges" data-tick="stats">${OUT.stats()}</div>`,
  Clock:()=>`<div class="clockw"><b class="num" data-clock>${clk()}</b><span>${new Date().toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}</span></div>`,
  Notes:()=>`<textarea class="field note" data-txt="note" aria-label="Note" placeholder="Write something">${esc(st('note',''))}</textarea>`
};

/* ---------- choosing a part of the screen ---------- */
// answers with real screen pixels, or null when it was cancelled. Our own drawing is gone before the picture is taken
function pickArea(){
  go('closed');notch.classList.add('gone');glassFit();wholeWindow(true);call('active').catch(()=>{});
  return new Promise(ok=>{const n=el('area',true,'<p>Drag over the part you want. Escape cancels.</p><i hidden></i>'),box=n.lastChild;let a=null;
    const end=r=>{removeEventListener('keydown',esc_,true);el('area',false);notch.classList.toggle('gone',!!N.off);wholeWindow(false);call('back').catch(()=>{});setTimeout(()=>ok(r),r?160:0)};
    const esc_=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();end(null)}};addEventListener('keydown',esc_,true);
    n.onpointerdown=e=>{if(e.button)return end(null);n.setPointerCapture(e.pointerId);a=[e.clientX,e.clientY];n.firstChild.hidden=true;box.hidden=false};
    n.onpointermove=e=>{if(a){const r=boxOf(a,[e.clientX,e.clientY]);box.dataset.size=`${Math.round(r.w*devicePixelRatio)} x ${Math.round(r.h*devicePixelRatio)}`;box.style.cssText=`left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`}};
    n.onpointercancel=()=>end(null);
    n.onpointerup=e=>{if(!a)return;const r=boxOf(a,[e.clientX,e.clientY]),k=devicePixelRatio;end(r.w<4||r.h<4?null:{x:Math.round(N.screen.x+r.x*k),y:Math.round(N.screen.y+r.y*k),w:Math.round(r.w*k),h:Math.round(r.h*k)})}});
}
// the notch steps aside for a moment, so it is not in the picture
const aside=async f=>{go('closed');notch.classList.add('gone');glassFit();shape();await new Promise(r=>setTimeout(r,200));try{return await f()}finally{notch.classList.toggle('gone',!!N.off);glassFit();shape()}};

/* ---------- actions ---------- */
let sayT,awakeT;
const status=m=>{if(!/^(feat|drop)$/.test(S.view))return note('lamp',m,null,3000);P.say=m;const s=body.querySelector('.stat');if(s)s.textContent=m;render();clearTimeout(sayT);sayT=setTimeout(()=>{P.say='';const s=$('.stat');if(s)s.textContent=''},4000)};
const addClip=o=>{if(!S.set.clips)return status('Clipboard history is off in Settings');S.clips.unshift(item(o));status('Sent to Clips')};
const stopAwake=()=>{clearTimeout(awakeT);P.awake=0;call('awake',{on:false}).catch(()=>{})};
async function holdAwake(until){if(!await ask('awake',{on:true}))return;P.awake=until;clearTimeout(awakeT);if(until>1)awakeT=setTimeout(()=>{stopAwake();render()},until-Date.now());render()}
const allPaths=xs=>xs.flatMap(x=>x.files||[x]).map(f=>f.path).filter(Boolean);
async function readPicture(x){N.ocr=null;render();const t=await ask('read_picture',{path:x.path});if(t==null)return;N.ocr=t===true?'':t;render()}
// Windows reads WAV files, so other sounds are unpacked here first
async function transcribe(x){N.said='';status('Reading the sound');try{const c=new OfflineAudioContext(1,1,16000),b=await c.decodeAudioData(await (await rawOf(x)).arrayBuffer()),f=await put(stem(x.name)+'.wav',wavOf(oneChannel(b)),'work');const t=await work('Turning speech into text','transcribe',{path:f.path});if(t!=null){N.said=cleaned(t);if(!t)status('No words found')}}catch(e){status(why(e))}render()}
const cleaned=t=>on_('saytidy')?tidySpeech(t,fixes()).t:t;
async function convert(how={}){
  const out=[];for(const x of N.pics||[]){const r=await work('Converting '+x.name,'convert',{path:x.path,...(SIDES[st('cvl','As it is')]&&how.scale==null&&{longest:SIDES[P.cvl]}),how:{format:st('fmt','JPG'),quality:st('q',80),max_bytes:UNDER[st('under','Any size')],...how}});if(!r)break;out.push(r)}
  if(out.length)made(out,'Saved to Downloads')}
const SIDES={'As it is':0,'3840 px':3840,'1920 px':1920,'1280 px':1280,'800 px':800};
const UNDER={'Any size':0,'200 KB':2e5,'500 KB':5e5,'1 MB':1e6};
const setPdfs=xs=>{N.pdfs=xs;N.made=null;N.text='';render()};
async function setClip(xs){N.clip=xs;N.vlen=0;P.v0=0;P.v1=null;render();try{N.vlen=await call('video_length',{path:xs[0].path});P.v1=vidLen()}catch(e){status(why(e))}render()}
const recText=()=>hms(((N.recPause||Date.now())-P.recAt)/1e3);
const FA={
  feat:id=>{if(id==='control')return go(id);S.back=null;S.feat=id;P.say='';N.made=null;go('feat');nativeOpen(id)}, say:status,
  set:v=>{const n=v.indexOf('=');P[v.slice(0,n)]=v.slice(n+1);render()}, tog:k=>{P[k]=!P[k];render()},
  pinApp:id=>{P.pins=pins().includes(id)?pins().filter(x=>x!==id):[...pins(),id];status(pins().includes(id)?'Pinned':'Unpinned')},
  clipText:t=>addClip({type:textKind(t),text:t}), noteText:t=>{P.note=(P.note?P.note+'\n':'')+t;status('Added to Notes')},
  start:t=>ask('start',{target:t}).then(ok=>{if(ok&&S.view==='feat')go('closed')}), async reindex(){status('Looking');const n=await ask('reindex');if(n!=null){status(n+' apps and files found');lookUp()}},
  async shot(kind){const w=kind||st('shotOf','Area'),secs=parseInt(st('shotIn','No'))||0;let f;
    const wait_=async()=>{for(let k=secs;k;k--){note('timer','Picture in '+k,null,1100);await new Promise(r=>setTimeout(r,1000))}};
    try{if(w==='Area'){const area=await pickArea();if(!area)return;await wait_();const take=()=>call('shot',{what:'area',area});f=await(secs?aside(take):take())}else{go('closed');await wait_();f=await aside(()=>call('shot',{what:w==='Window'?'window':'screen'}))}}catch(e){return note('camera',why(e))}
    N.shot=f;P.strokes=[];N.pictureAt=Date.now();if(S.set.clips)S.clips.unshift(Object.assign(item({type:'image',name:'Screenshot '+hm(new Date()).replace(':','.')+'.png',path:f.path,size:f.size}),{url:f.url}));call('copy_picture',{path:f.path}).catch(()=>{});FA.feat('shot')},
  shotRead:()=>{const x=N.shot;FA.feat('ocr');readPicture(x)},
  async record(){if(P.rec){N.recPause=0;return ask('record_stop')}
    const w=st('recOf','Full screen');let a={what:w==='Window'?'window':'screen'};if(w==='Area'){const area=await pickArea();if(!area)return;a={area}}
    const [sound,mic]=RECSND[st('recSnd','This PC')]||[];
    if(!await ask('record',{...a,sound,mic,pointer:on_('recPtr'),fps:parseInt(st('fps',SLOW?'15 fps':'30 fps'))}))return;P.rec=true;P.recAt=Date.now();N.recPause=0;go('closed')},
  async recPause(){const on=!N.recPause;if(!await ask('record_pause',{on}))return;if(on)N.recPause=Date.now();else{P.recAt+=Date.now()-N.recPause;N.recPause=0}render()},
  async ocr(){const area=await pickArea();if(!area)return;let t;try{t=await call('read_screen',{area})}catch(e){return note('scan',why(e))}N.ocr=t;if(t)copyText(t).catch(()=>{});FA.feat('ocr');status(t?'Copied':'No text found')},
  async ocrPick(){const [x]=await pickFile({kinds:['Pictures','*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif;*.heic;*.heif;*.avif']});if(x)readPicture(x)},
  async color(){go('closed');if(await ask('pick_colour'))note('eyedropper','Click a colour. Escape cancels',null,15000)},
  async voice(){N.listen=!N.listen;if(!await ask('listen',{on:N.listen}))N.listen=false;render()},
  async voicePick(){const [x]=await pickFile({kinds:['Sounds','*.wav;*.mp3;*.m4a;*.flac;*.ogg;*.wma']});if(x)transcribe(x)},
  saidCopy:()=>FA.copyT(N.said), saidNote:()=>FA.noteText(N.said), saidNew:()=>{N.said='';render()}, saidPaste:async()=>{const t=N.said;try{await call('copy',{text:t});go('closed');await call('paste')}catch(e){note('microphone',why(e))}},
  async picPick(){const xs=await pickFile({many:S.feat==='convert',kinds:['Pictures','*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif;*.ico;*.tif;*.tiff;*.heic;*.heif;*.avif;*.jxl']});if(xs.length){N.pics=xs;N.made=null;render()}},
  async bgGo(){made(await work('Removing the background','remove_background',{path:N.pics[0].path,how:st('bghow','Automatic'),tolerance:st('bgt',24)}))}, convert:()=>convert(),
  async zipTray(){made(await work('Zipping','zip',{paths:allPaths(S.tray)}))}, async zipPick(){const xs=await pickFile({many:true});if(xs.length)made(await work('Zipping','zip',{paths:xs.map(x=>x.path)}))},
  async unzipPick(){const [x]=await pickFile({kinds:['Zip files','*.zip']});if(x)made(await work('Unpacking','unzip',{path:x.path}))},
  async pdfPick(){const m=st('pdf','Merge'),xs=await pickFile({many:/^(Merge|Images to PDF)$/.test(m),kinds:pdfTakes(m)});if(xs.length)setPdfs(xs)},
  async pdfGo(){const m=st('pdf','Merge'),a={do:m,paths:N.pdfs.map(x=>x.path)};N.made=null;N.text='';
    if(/^(Split|Reorder|Remove pages)$/.test(m))a.text=st('pdfr','');if(/^(Protect|Unlock)$/.test(m))a.text=N.pdfp||'';if(/^(Watermark|Stamp)$/.test(m))a.text=st('pdfw','');if(m==='Rotate')a.turn=+st('pdft','90');if(m==='Crop')a.share=st('pdfc',10);if(N.pdfo)a.password=N.pdfo;
    if((/^(Reorder|Remove pages|Protect|Unlock|Watermark|Stamp)$/.test(m))&&!a.text.trim())return status('Fill in the box first');
    try{if(m==='Sign'){if(!N.sign&&!N.ink)return status('Draw or choose a signature first');if(N.ink)N.sign=await put('Signature.png',await new Promise(r=>body.querySelector('[data-sign]').toBlob(r)),'work');N.ink=false;a.sign=N.sign.path}
      if(m==='To PDF'){const d=await readDoc(N.pdfs[0].name,await rawOf(N.pdfs[0]));a.paras=d.paras||(d.rows||[]).map(r=>({h:0,t:r.join('   ')})).concat((d.cues||[]).map(c=>({h:0,t:c.t})))}}catch(e){return status(docWhy(e))}
    const r=await work(m,'pdf',a);if(!r)return;N.pdfp=N.pdfo='';if(r.text!=null){N.text=r.text;return status(r.text.trim()?'Done':'This PDF has no text in it. Try Searchable scan')}made(r)},
  signClear:()=>{N.sign=null;N.ink=false;render()}, async signPick(){const [x]=await pickFile({kinds:['Pictures','*.png;*.jpg;*.jpeg']});if(x){N.sign=x;N.ink=false;render()}},
  async vidPick(){const xs=await pickFile({many:true,kinds:['Videos','*.mp4;*.mov;*.mkv;*.webm;*.avi;*.m4v;*.wmv']});if(xs.length){N.made=null;setClip(xs)}},
  async vidGo(){const m=st('vid','MP4'),n=vidLen(),a=st('v0',0),z=st('v1',n);made(await work('Exporting','video',{do:m,paths:N.clip.map(x=>x.path),...(m!=='Join'&&{start:a,...(z<n&&{end:z})})}))},
  muteAll:()=>ask('mute',{mic:false,on:!N.muted}).then(ok=>{if(ok){N.muted=!N.muted;render()}}),
  async awake(){if(P.awake){stopAwake();return render()}const m={'30 min':30,'1 hour':60,'3 hours':180}[st('awakeFor','1 hour')];holdAwake(m?Date.now()+m*6e4:1)},
  async snap(k){const r=await ask('snap',{to:SNAP[k].map(v=>Math.min(1,v/100))});if(r){N.snap=r;status(r.app+' moved')}}, async unsnap(){const s=N.snap;if(await ask('unsnap',{id:s.id,old:s.old})){N.snap=null;render()}},
  // while new keys are chosen no shortcut may fire, so all of them rest
  bind:k=>{P.bind=P.bind===k?null:k;P.clash='';N.take=null;if(P.bind){call('shortcuts',{list:[]}).catch(()=>{});call('active').catch(()=>{})}else syncKeys();render()}, unbind:k=>{P['key.'+k]='';P.bind=null;syncKeys();render()},
  async ring(){try{const [x,y]=await call('pointer');openRing(x/devicePixelRatio,y/devicePixelRatio);call('active').catch(()=>{})}catch(e){status(why(e))}}
};
const SLIDE={vol:v=>{N.vol=v;N.volAt=Date.now();late('vol',()=>call('set_volume',{v}).catch(e=>status(why(e))))},bri:v=>{N.bri=v;N.volAt=Date.now();late('bri',()=>call('brightness',{v}).catch(e=>status(why(e))),120)}};

ON.recorded=e=>{P.rec=false;N.recPause=0;if(e.error){render();return note('record',e.error)}if(S.view==='feat'&&S.feat==='record')made(e.file,'Saved to Videos');else{S.tray=[file(e.file),...S.tray];render();note('record','Recording saved to Videos')}};
ON.colour=e=>{clearTimeout(hudT);S.hud=null;if(!e.hex)return render();P.color=e.hex.toUpperCase();if(S.set.clips)S.clips.unshift(item({type:'color',text:P.color}));N.quietClip=P.color;copyText(P.color).catch(()=>{});FA.feat('color')};
ON.said=e=>{if(e.file)return;const t=cleaned(e.text);if(!t)return;N.said=(N.said?N.said+(/\n$/.test(N.said)?'':' '):'')+t;P.said=[t,...(P.said||[])].slice(0,5);P.saidWords=st('saidWords',0)+t.split(/\s+/).length;if(S.view==='feat'&&S.feat==='voice')render()};
ON.said_end=e=>{N.listen=false;if(e.error)status(e.error);else render()};
ON.shortcut=({id})=>{if(id==='ring')return FA.ring();if(id==='next')return FA.cqNext();if(id==='shot')return FA.shot();
  const here=S.view===id||S.view==='feat'&&S.feat===id;if(here)return go('closed');id==='clips'||id==='tray'?go(id):FA.feat(id);typeHere()};

/* ---------- popups in the closed notch ---------- */
let hudT;
function showHud(k){hudKeep();S.hud=k==='vol'?[N.muted||!N.vol?'speaker-slash':'speaker-high',N.muted?'Muted':'Volume',N.muted?0:N.vol]:['sun','Brightness',N.bri];if(S.view==='closed')render(true);clearTimeout(hudT);hudT=setTimeout(hudNext,2200)}

/* ---------- ring menu ---------- */
const RING=[['shot','camera'],['color','eyedropper'],['ocr','scan'],['notes','note-pencil'],['calc','calculator'],['snap','layout'],['awake','coffee'],['launch','rocket-launch']];
const ringTools=()=>{const xs=(Array.isArray(P.ringt)?P.ringt:[]).filter(id=>appOf(id));return xs.length>1?xs:RING.map(r=>r[0])};
const closeRing=()=>{const r=$('#ring');if(!r.hidden){r.hidden=true;shape()}};

// Print Screen and the high function keys type nothing, so they work without Ctrl or Alt
function bindTo(c){
  const o=Object.keys(KEYS).find(k=>k!==P.bind&&combo(k)===c);N.take=null;
  if(!/(^|\+)(Ctrl|Alt|Win)\+|^(Shift\+)?(PrintScreen|Pause|F1[3-9]|F2[0-4])$/.test(c))P.clash='Include Ctrl, Alt or the Windows key, so normal typing still works.';
  else if(o){P.clash=`${c} is already used by ${KEYS[o][0]}.`;N.take=[P.bind,c,o]}
  else{P['key.'+P.bind]=c;P.bind=null;P.clash='';syncKeys()}
  render()}

/* ---------- events ---------- */
function initFeatures(){
  const ringEl=$('#ring');
  addEventListener('contextmenu',e=>{const items=ringFor(e);if(items===null){if(!e.target.matches?.('input,textarea'))e.preventDefault();return}e.preventDefault();openRing(e.clientX,e.clientY,items)});
  for(const t of ['pointerover','focusin'])ringEl.addEventListener(t,e=>{const b=e.target.closest('button');if(b)ringEl.querySelector('output').textContent=b.ariaLabel});
  ringEl.addEventListener('click',e=>{const b=e.target.closest('button');if(b){closeRing();ringItems[b.dataset.ring].run?.()}});
  ringEl.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;e.preventDefault();const b=[...ringEl.querySelectorAll('button')];b[(b.indexOf(document.activeElement)+d+b.length)%b.length].focus()});
  addEventListener('pointerdown',e=>{if(!e.target.closest('#ring'))closeRing()});
  addEventListener('blur',closeRing);
  body.addEventListener('input',e=>{const d=e.target.dataset;
    if(d.txt)P[d.txt]=e.target.value;if(d.pw)N[d.pw]=e.target.value;if('said' in d)N.said=e.target.value;
    if(d.live){P[d.live]=e.target.value;if(d.live==='launch')late('look',lookUp,90);const k=d.to||d.live,n=body.querySelector(`[data-out="${k}"]`);if(n)n.innerHTML=OUT[k]()}
    if(d.sl){SLIDE[d.sl](+e.target.value,d.id);e.target.nextElementSibling.textContent=e.target.value+d.unit}
    if(d.rng){P[d.rng]=+e.target.value;e.target.nextElementSibling.textContent=e.target.value+d.unit;
      if(d.rng==='v0'||d.rng==='v1'){const n=vidLen(),o=d.rng==='v0'?st('v1',n):st('v0',0),v=P[d.rng];if(d.rng==='v0'?v>=o:v<=o){P[d.rng]=d.rng==='v0'?Math.max(0,o-1):o+1;e.target.value=P[d.rng];e.target.nextElementSibling.textContent=P[d.rng]+d.unit}}}
    if(e.target.type==='range')fillRange(e.target);
    if('seek' in d){const at=+e.target.value;P.pos=at;showPos();lyTick();late('seek',()=>call('media',{do:'seek',at}).catch(e=>status(why(e))),150)}});
  body.addEventListener('change',async e=>{const to=e.target.dataset.fileIn,fs=e.target.files;if(!to||!fs?.length)return;try{FILES[to]((await intake(fs)).map(file))}catch(x){status(why(x))}e.target.value=''});
  addEventListener('keydown',e=>{
    if(e.key==='Escape'){closeRing();if(P.bind){P.bind=null;e.stopImmediatePropagation();syncKeys();render()}return}
    if(['Control','Shift','Alt','Meta'].includes(e.key))return;
    const c=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Win',e.code==='Space'?'Space':/^(Key|Digit)/.test(e.code)?e.code.slice(-1):e.key].filter(Boolean).join('+');
    if(P.bind){if(e.key==='Tab')return;e.preventDefault();return bindTo(c)}
    const typing=e.target.matches?.('input:not([type=checkbox],[type=range]),textarea');
    if(!typing&&S.view!=='closed'&&/^[1-6]$/.test(c)){e.preventDefault();return go(['nook','tray','clips','focus','apps','board'][c-1])}
  },true);
  setInterval(()=>{if(S.playing){P.pos=Math.min(song().len,(P.pos||0)+1);showPos();lyTick()}},1000);
  setInterval(()=>{const c=$('[data-idle]');if(c)c.textContent=hm(new Date())},1000);
  // measuring costs time, so it only happens while something shows the answer
  setInterval(async()=>{const seen=document.querySelector('[data-tick^=stat],[data-tile=cpu]');if(!seen&&!body.querySelector('[data-tick]'))return;
    if(seen)try{N.stats=await call('stats');(N.cpu??=[]).push(N.stats.cpu);N.cpu=N.cpu.slice(-32);N.hist=[...N.hist||[],N.stats].slice(-60)}catch{}
    body.querySelectorAll('[data-tick]').forEach(n=>n.innerHTML=OUT[n.dataset.tick]())},1500);
  syncKeys();
}

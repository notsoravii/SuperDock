/* SuperDock: the notch itself. Loaded last, after every tool has added itself. */
const $=s=>document.querySelector(s), notch=$('#notch'), body=$('#body');
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt()};`);
const i=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pad=n=>String(n).padStart(2,'0'), hm=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayAt=(n,h=0,m=0)=>{const d=new Date();d.setDate(d.getDate()+n);d.setHours(h,m,0,0);return d};

let uid=0; const item=o=>({id:++uid,at:Date.now(),...o});
const file=f=>item({type:'file',name:f.name,size:f.size,path:f.path,dir:f.dir});
const QUIET={t:'Nothing is playing',al:'',ar:'Play a song in any app',img:'',len:0,none:true};
const S={
  view:'closed', filter:'all', q:'', emoji:false, open:{}, undo:null, day:0, adding:false,
  set:{hover:true,music:true,clock:true,clips:true}, feat:null, back:null, hud:null, drop:null,
  song:QUIET, playing:false, mins:25, focus:null, done:null, events:[], clips:[], tray:[]
};

/* ---------- helpers ---------- */
const size=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?(b/1e6).toFixed(1)+' MB':(b/1e3).toFixed(1)+' KB';
const ago=t=>{const m=Math.floor((Date.now()-t)/6e4);return m<1?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h ago':Math.floor(m/1440)+' d ago'};
const ext=n=>n.includes('.')?n.split('.').pop().toLowerCase():'file';
const EXT={pdf:['file-pdf','#ff7a7a'],xlsx:['file-xls','#4cc38a'],xls:['file-xls','#4cc38a'],csv:['file-xls','#4cc38a'],pptx:['file-ppt','#ff9257'],
  docx:['file-doc','#6aa8ff'],zip:['file-zip','#e3c15a'],mp4:['file-video','#b79cff'],mov:['file-video','#b79cff'],mp3:['file-audio','#e09ad8'],wav:['file-audio','#e09ad8'],m4a:['file-audio','#e09ad8'],jpg:['file-image','#4cc9d8'],jpeg:['file-image','#4cc9d8'],png:['file-image','#4cc9d8'],webp:['file-image','#4cc9d8'],gif:['file-image','#4cc9d8']};
const kindOf=f=>f.dir?['folder-open','#e3c15a']:EXT[ext(f.name)]||['file','#a1a1a6'];
const ficon=f=>{const [n,c]=kindOf(f);return `<svg aria-hidden="true" class="tone" style="--c:${c}"><use href="#i-${n}"/></svg>`};
const key=()=>S.view==='tray'?'tray':'clips', list=()=>S[key()], setList=xs=>{S[key()]=xs};
const total=s=>size(s.files.reduce((a,f)=>a+f.size,0));
const left=()=>S.focus?Math.max(0,S.focus.paused??S.focus.end-Date.now()):0;
const clock=ms=>{const s=Math.ceil(ms/1e3);return `${pad(Math.floor(s/60))}:${pad(s%60)}`};
const nextEv=()=>S.events.filter(e=>e.at>Date.now()).sort((a,b)=>a.at-b.at)[0];
const dayName=d=>{const n=Math.round((new Date(d).setHours(0,0,0,0)-dayAt(0))/864e5);return n===0?'today':n===1?'tomorrow':d.toLocaleDateString('en',{weekday:'long'})};
const ring=f=>`<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="100" data-ring style="stroke-dashoffset:${100-f*100}"/></svg>`;
const ib=(act,icon,label,x='')=>`<button class="ic" data-act="${act}" aria-label="${label}" title="${label}" ${x}>${i(icon)}</button>`;
const cover=(t,alt='')=>t.img?`<img src="${esc(t.img)}" alt="${alt}">`:`<span class="noart">${i('music-notes')}</span>`;

/* ---------- views ---------- */
const gear=()=>ib('go','sliders-horizontal','Control panel','data-id="control"')+ib('go','gear-six','Settings','data-id="settings"');
const clearBtns=()=>S.undo?.key===S.view?`<button class="pill" data-act="undo">${i('arrow-u-up-left-bold')}Undo</button>`
  :list().length?`<span class="pill num" title="${list().length} items">${list().length}</span><button class="pill" data-act="clear">${i('trash-bold')}Clear</button>`:'';
const tabs=()=>`<div class="bar">${[['nook','lamp','Nook'],['tray','tray','Tray'],['clips','clipboard-text','Clips'],['focus','timer','Focus'],['apps','squares-four','Apps'],['board','cards','Widgets']]
  .map(([v,ic,n],k)=>`<button class="tab" data-act="go" data-id="${v}" title="${n} (${k+1})" aria-pressed="${S.view===v}">${i(ic)}${n}</button>`).join('')}<span class="grow"></span>${S.view==='tray'?clearBtns():S.view==='apps'?appSearch():S.view==='board'?`<button class="pill" data-act="tileEdit" aria-pressed="${!!P.tedit}">${P.tedit?'Done':'Edit'}</button>`:S.view==='nook'?`<button class="pill" data-act="nkEdit" aria-pressed="${!!N.ned}">${N.ned?'Done':'Edit'}</button>${ib('islHide','eye-slash',`Hide the island. ${hideKey()||'The taskbar icon'} brings it back`)}`:''}${gear()}</div>`;

const V={...FV,
  closed(){
    const btn=(to,inner,label='')=>`<button class="closed" data-act="go" data-id="${to}" ${label&&`aria-label="${label}"`}>${inner}</button>`;
    if(round()) return btn(S.focus?'focus':'nook',roundFace(),'Open SuperDock');
    if(P.dev) return devClosed();
    if(S.hud) return hudClosed(S.hud);
    if(agClosed('ask')||mcClosed()) return agClosed('ask')||mcClosed();
    if(P.rec||P.demo) return plusClosed();
    if(S.done) return lvBtn('focus',LV.done(esc(S.done)),'go');
    if(S.focus) return lvBtn('focus',[S.focus.rest||(S.focus.pomo?.phase??'Focus')!=='Focus'?'teal':'orange',`<span class="lead"><span class="ring">${ring(left()/S.focus.len)}</span><span class="name">${esc(S.focus.name)}</span></span>${S.playing&&S.set.music&&on_('both')?'<span class="eq"><i></i><i></i><i></i><i></i></span>':''}<span class="num val" data-left>${clock(left())}</span>`],'go');
    const p=plusClosed(),w=p?'':agClosed('work');if(p||w) return p||w;
    if(S.set.music&&S.playing){const t=S.song;return btn('nook',`${cover(t)}<span class="eq"><i></i><i></i><i></i><i></i></span>`,`Playing ${esc(t.t)}. Open SuperDock`)}
    return btn('nook',S.set.clock?`<span>${new Date().toLocaleDateString('en',{weekday:'short'})} ${new Date().getDate()}</span><span class="num" data-clock>${clk()}</span>`:'','Open SuperDock');
  },
  tray(){return tabs()+`<div class="strip" id="strip">${strip()}</div>`},
  clips(){
    const f=[['all','clock-counter-clockwise-bold','All'],['text','text-t-bold','Text'],['link','link-bold','Links'],['image','image-bold','Images'],['file','files-bold','Files'],['color','palette-bold','Colors'],['fav','star-bold','Favourites']];
    return `<div class="bar">${ib('go','caret-left-bold','Back to Nook','data-id="nook"')}<div class="seg">${f.map(([k,ic,n])=>ib('filter',ic,n,`data-id="${k}" aria-pressed="${!S.emoji&&S.filter===k}"`)).join('')}</div>
      <div class="seg">${ib('emoji','smiley-bold','Emoji',`aria-pressed="${S.emoji}"`)}</div>
      <label class="search">${i('magnifying-glass-bold')}<input id="q" value="${esc(S.q)}" placeholder="${S.emoji?'Search emoji':'Search history'}" aria-label="${S.emoji?'Search emoji':'Search history'}" autocomplete="off"></label>
      ${clearBtns()}${gear()}</div>`+(S.emoji?`<div class="emo" id="emo">${emojiList()}</div>`:`<div class="strip" id="strip">${strip()}</div>`);
  },
  focus(){
    if(!S.focus) return tabs()+`<form class="fset" data-form="focus"><div class="setup"><input class="field" name="v" aria-label="What are you working on?" placeholder="What are you working on?" autocomplete="off">${[15,25,50].map(m=>`<button type="button" class="chip" data-act="mins" data-id="${m}" aria-pressed="${S.mins===m}">${m} min</button>`).join('')}<button class="go">Start focus</button></div><label class="rng"><span>Length</span><input type="range" min="5" max="180" step="5" value="${S.mins}" data-rng="fmin" data-unit=" min" style="--p:${(S.mins-5)/1.75}%"><output>${S.mins} min</output></label></form>`;
    const f=S.focus,p=f.paused!=null,n=nextEv();
    return tabs()+`<div class="focus"><div class="ring">${ring(left()/f.len)}<span class="num" data-min>${Math.ceil(left()/6e4)}</span></div>
      <div class="fmid"><div class="lab">${p?'Paused':'Focus'}<i class="dot ${p?'off':''}"></i></div><h2>${esc(f.name)}</h2><div class="track"><i data-bar style="transform:scaleX(${1-left()/f.len})"></i></div>
      <div class="row"><div class="num"><b class="time" data-left>${clock(left())}</b> left${p?'':`<span class="ends">ends ${hm(new Date(f.end))}</span>`}</div>${n?`<span class="name">Next: ${esc(n.name)}, ${dayName(n.at)} ${hm(n.at)}</span>`:''}</div></div>
      <button class="big more" data-act="more5" aria-label="Add 5 minutes">+5</button><button class="big" data-act="pause" aria-label="${p?'Resume focus':'Pause focus'}">${i(p?'play':'pause')}</button><button class="big go" data-act="finish" aria-label="Finish focus">${i('check-bold')}</button></div>`;
  },
  settings(){return tabs()+`<div class="set">${[['hover','Open on hover','cursor-click'],['music','Show music when closed','music-notes'],['clock','Show clock when closed','clock'],['clips','Save clipboard history','clipboard-text']].map(([k,n,ic])=>`<label>${i(ic)}<span>${n}</span><input type="checkbox" role="switch" data-set="${k}" ${S.set[k]?'checked':''}></label>`).join('')}${[['themes','palette','Appearance'],['keys','keyboard','Global shortcuts'],['look','frame-corners','Notch layout'],['about','shield-check','About, startup and updates'],['mcp','terminal-window','Developer: MCP server']].map(([k,ic,n])=>`<button class="srow" data-act="feat" data-id="${k}">${i(ic)}<span>${n}</span>${i('caret-right-bold')}</button>`).join('')}<p>${logo()}SuperDock works offline and keeps everything on this PC.</p></div>`}
};

const emojiList=()=>emojiFind(S.q).map(([e,n])=>`<button data-act="copyEmoji" data-id="${e}" aria-label="${n}" title="${n}">${e}</button>`).join('')||'<p>No emoji matches</p>';
function strip(){
  const tray=S.view==='tray', q=S.q.toLowerCase();
  const hit=x=>tray||((S.filter==='all'||S.filter==='fav'&&x.pin||x.type===S.filter||(S.filter==='file'&&x.type==='stack'))&&[x.name,x.text,x.words,x.group,...(x.files||[]).map(f=>f.name)].join(' ').toLowerCase().includes(q));
  const xs=list().filter(hit).sort((a,b)=>!!b.pin-!!a.pin);
  if(tray) return xs.map(card).join('')+`<label class="card add">${i('tray-arrow-down')}<span>Drop files or choose</span><input type="file" multiple data-file-in="drop"></label>`;
  if(!xs.length) return `<div class="empty">${i('clipboard-text')}<span>${q||S.filter!=='all'?'No matching clips':S.set.clips?'Copy something and it shows up here':'Clipboard history is off in Settings'}</span></div>`;
  return xs.map(card).join('');
}
const pinAs=x=>S.view==='tray'?['push-pin-bold',x.pin?'Unpin':'Pin']:['star-bold',x.pin?'Remove from favourites':'Add to favourites'];
function card(x){
  const id=`data-id="${x.id}"`;
  if(x.type==='stack'&&S.open[key()]===x.id) return `<article class="card stack" data-card="${x.id}"><div class="bar">${ib('stack','caret-left-bold','Close stack',id)}<b>${x.files.length} files</b><small>${total(x)}</small>
    <div class="seg">${ib('actions','squares-four','Show features',id)}${ib('pin',...pinAs(x),`${id} aria-pressed="${!!x.pin}"`)}${ib('unstack','arrows-out-simple-bold','Unstack files',id)}${ib('copy','copy-bold','Copy files',id)}${ib('del','trash-bold','Delete stack',id)}</div></div>
    <div class="files">${x.files.map(f=>`<div class="frow" draggable="true" data-file="${f.id}" data-from="${x.id}">${ficon(f)}<div><b>${esc(f.name)}</b><small><span class="tone" style="--c:${kindOf(f)[1]};font-weight:600">${f.dir?'folder':esc(ext(f.name))}</span>&ensp;${f.dir?'':size(f.size)}</small></div></div>`).join('')}</div></article>`;
  const [pv,kind,color,name,meta]={
    image:()=>[thumb(x)?`<img src="${thumb(x)}" alt="">`:ficon(x),'Image','#4cc9d8',x.name,ago(x.at)],
    file:()=>[thumb(x)?`<img src="${thumb(x)}" alt="">`:ficon(x),x.dir?'folder':ext(x.name),kindOf(x)[1],x.name,x.dir?ago(x.at):size(x.size)],
    text:()=>[`<span class="txt">${esc(x.text.slice(0,600))}</span>`,'Text','#a1a1a6',x.text.length+' characters',ago(x.at)],
    link:()=>[`<span class="txt">${esc(x.text.slice(0,600))}</span>`,'Link','#6aa8ff',x.text.replace(/^https?:\/\//,'').split('/')[0],ago(x.at)],
    color:()=>[`<i style="background:${esc(x.text)}"></i>`,'Color','#e09ad8',x.text,ago(x.at)],
    stack:()=>[`<span class="fan">${x.files.slice(0,3).map(ficon).join('')}</span>`,'Stack','#e3c15a',x.files.length+' files',total(x)]}[x.type]();
  const st=x.type==='stack', act=st?'stack':S.view==='tray'?'actions':'copy';
  return `<article class="card" draggable="true" data-card="${x.id}"><button class="hit" data-act="${act}" ${id} aria-label="${{stack:'Open stack of',actions:'Show features for',copy:'Copy'}[act]} ${esc(name)}"><span class="pv">${pv}</span><span class="kind tone" style="--c:${color}">${esc(kind)}</span><span class="row"><b>${esc(name)}</b><small>${meta}</small></span></button>
    ${x.pin?`<span class="pinmark">${i(pinAs(x)[0])}</span>`:''}<div class="acts">${ib('actions','squares-four','Show features',id)}${ib('pin',...pinAs(x),id)}${ib('del','trash-bold','Delete',id)}</div></article>`;
}

/* ---------- render ---------- */
const SIZE={nook:[720,190],tray:[780,204],clips:[780,222],focus:[660,152],settings:[640,300],apps:[760,300],board:[780,480],feat:[680,270]};
const SHORT=/^(launch|calc|dim|mag|awake|lock|pet|sounds|widgets|idle|player|ftray)$/; // panels that never need more than 300 px
// fit the panel to its content, at its final width because the notch may still be opening
function fitFeat(){const x=$('.fx');if(!x)return;x.style.flex='none';x.style.width='min(var(--w) - 28px,100vw - 68px)';
  const max=SHORT.test(S.feat)?300:Math.min(/^(themes|docky)$/.test(S.feat)?520:460,Math.max(300,innerHeight-90));
  notch.style.setProperty('--h',Math.min(max,Math.max(150,x.offsetHeight+66+($('[data-jobs]')?.offsetHeight||0)))+'px');x.style.flex=x.style.width='';seat()}
// the island's own place, kept inside the screen. It opens upwards when it sits low
function seat(){
  const fl=st('place',themePlace())==='Floating',w=Math.min(px('--w'),innerWidth-40),h=px('--h');notch.classList.toggle('floating',fl);
  if(fl){const at=P.at||{x:.5,y:0},gap=st('gap',8);N.x=Math.min(innerWidth-w/2-8,Math.max(w/2+8,at.x*innerWidth));notch.style.top=Math.min(innerHeight-h-8,Math.max(gap,at.y*innerHeight))+'px'}else{N.x=innerWidth/2;notch.style.top=''}
  notch.style.left=N.x+'px';glassFit();shapeSoon();
}
function render(fresh){
  if(N.off)notch.classList.toggle('gone',S.view==='closed'); // hidden by the person: only an open panel shows
  let [w,h]=SIZE[S.view]||(P.dev?[356,64]:S.focus||S.done||S.hud||plusClosed()||agClosed('ask')||mcClosed()||agClosed('work')?[340,34]:[210,32]);
  const small=S.view==='closed'&&round();if(small) [w,h]=[56,56];
  if(S.view==='focus'&&!S.focus) h=146;
  if(S.view==='nook') [w,h]=nkSize();
  if(S.view==='board') h=Math.max(204,Math.min(h,innerHeight-90));
  if(S.view==='feat'&&S.feat==='themes') w=860;
  if(S.view==='drop') [w,h]=[680,dropHeight()];
  const top=notch.style.top,lft=notch.style.left;notch.style.cssText=`--w:${w}px;--h:${h}px;--r:${S.view==='closed'?small?28:14:28}px;top:${top};left:${lft}`;
  notch.classList.toggle('open',S.view!=='closed');notch.classList.toggle('round',small);
  // innerHTML drops focus, typing and scroll, so carry them across
  const a=document.activeElement, here=body.contains(a), sel=here&&a.dataset.act&&`[data-act="${a.dataset.act}"]`+(a.dataset.id?`[data-id="${CSS.escape(a.dataset.id)}"]`:''), sx=$('#strip')?.scrollLeft||0, sy=!fresh&&($('.fx')||$('.apps'))?.scrollTop||0;
  const typed=here&&!fresh&&a.matches('input:not([type=checkbox],[type=range],[type=file],[type=color]),textarea')&&{name:a.name,live:a.dataset.live||a.dataset.txt,id:a.id,v:a.value,s:a.selectionStart,form:a.form?.dataset.form,k:a.form?.dataset.k};
  body.classList.toggle('fresh',!!fresh);
  body.innerHTML=S.view==='closed'?V.closed():`<div class="view">${V[S.view]()}</div>`;
  if(S.view==='feat') fitFeat();
  if(S.view==='apps'){const x=$('.apps');x.style.flex='none';notch.style.setProperty('--h',Math.min(300,Math.max(204,x.offsetHeight+112))+'px');x.style.flex=''}
  if(!fresh&&$('#strip')) $('#strip').scrollLeft=sx;
  if(sy) ($('.fx')||$('.apps'))?.scrollTo(0,sy);
  if(sel) body.querySelector(sel)?.focus({preventScroll:true});
  if(typed){const n=typed.id?$('#'+typed.id):typed.live?body.querySelector(`[data-live="${typed.live}"],[data-txt="${typed.live}"]`):typed.form&&[...body.querySelectorAll(`[data-form="${typed.form}"]`)].find(f=>f.dataset.k===typed.k)?.elements[typed.name];
    if(n){if(!N.sent)n.value=typed.v;n.focus({preventScroll:true});try{n.setSelectionRange(typed.s,typed.s)}catch{}}}
  N.sent=false;afterRender();keepSoon();
}
let restT;
// a panel that stays closed for a while lets the web view give its memory back, which a small PC needs
const restSoon=v=>{clearTimeout(restT);if(v==='closed')restT=setTimeout(()=>{N.rest=true;call('rest',{on:true}).catch(()=>{})},12e4);else if(N.rest){N.rest=false;call('rest',{on:false}).catch(()=>{})}};
function go(v){const was=S.view;if(was==='closed'||v==='closed')clearTimeout(timer);restSoon(v);lookClose();if(v!=='nook')N.ned=false;S.view=v;S.adding=false;S.undo=null;if(v!=='closed')S.done=null;render(true);
  if(v==='closed'&&was!=='closed'&&document.hasFocus()&&!P.idle&&!P.lock)call('back').catch(()=>{});if(v!=='closed'&&was==='closed')glassSoon()}
// opened from the keyboard, so the keys must come here
const typeHere=()=>call('active').then(()=>body.querySelector('input:not([type=checkbox],[type=range],[type=file]),textarea')?.focus(),()=>{});
function remember(){S.undo={key:S.view,items:list().map(x=>({...x,files:x.files&&[...x.files]}))}}
const copyText=t=>call('copy',{text:t});
function flash(el,msg){const s=el.closest('.card')?.querySelector('small');if(!s)return status(msg);const o=s.textContent;s.textContent=msg;s.style.color='var(--green)';setTimeout(()=>{s.textContent=o;s.style.color=''},1200)}
// puts any card back on the clipboard as what it is: text, a picture or real files
const copyItem=x=>x.text!=null?copyText(x.text):x.type==='image'?call('copy_picture',{path:x.path}):call('copy_files',{paths:(x.files||[x]).map(f=>f.path)});

const A={...FA,
  go, day:id=>{S.day=+id;S.adding=false;render()}, add:()=>{S.adding=true;render();typeHere()}, evDel:n=>{S.events.splice(+n,1);render()},
  filter:id=>{S.filter=id;S.emoji=false;render()}, emoji:()=>{S.emoji=!S.emoji;S.q='';render();$('#q')?.focus()},
  copyEmoji:(id,el)=>copyText(id).then(()=>{el.style.background='var(--accent)';setTimeout(()=>el.style.background='',500)},e=>status(why(e))),
  stack:id=>{S.open[key()]=S.open[key()]===+id?null:+id;render()},
  pin:id=>{const x=list().find(x=>x.id==id);x.pin=!x.pin;render()},
  del:id=>{remember();setList(list().filter(x=>x.id!=id));render()},
  clear:()=>{remember();setList(list().filter(x=>x.pin));render()},
  undo:()=>{setList(S.undo.items);S.undo=null;render()},
  unstack:id=>{remember();setList(list().flatMap(x=>x.id==id?x.files:[x]));render()},
  copy:async(id,el)=>{const x=list().find(x=>x.id==id);try{await copyItem(x)}catch(e){return flash(el,why(e))}
    if(!on_('cpaste','Off'))return flash(el,'Copied');go('closed');call('paste').catch(e=>banner('warning',why(e)))},
  mins:id=>{const v=$('input[name=v]').value;S.mins=+id;render();$('input[name=v]').value=v},
  pause:()=>{const f=S.focus;if(f.paused!=null){f.end=Date.now()+f.paused;f.paused=null}else f.paused=left();render()},
  finish(){const name=S.focus.name;missedNote(S.focus);roundDone(S.focus);S.focus=null;S.view='closed';S.done=name;render(true);setTimeout(()=>{if(S.done===name){S.done=null;render(true)}},4000)},
  stopJob:id=>{const j=N.jobs.get(+id);if(j)j.stopped=true;call('cancel',{job:+id}).catch(()=>{})}
};
function startFocus(name,len,gone=0){S.done=null;S.focus={name,len,end:Date.now()+len-gone,paused:null}}

// the closed island always opens the Nook, whatever it shows. The View buttons there open the rest
body.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b||N.moved)return;if(S.view==='closed')return go('nook');A[b.dataset.act](b.dataset.id,b);
  const [x,y,w,h]=target();N.far=e.clientX<x||e.clientX>x+w||e.clientY<y||e.clientY>y+h?Date.now():0});
body.addEventListener('input',e=>{keepSoon();if(e.target.id!=='q')return;S.q=e.target.value;
  if(S.emoji)$('#emo').innerHTML=emojiList();else $('#strip').innerHTML=strip()});
body.addEventListener('change',e=>{const k=e.target.dataset.set;if(!k)return;S.set[k]=e.target.checked;keepSoon()});
body.addEventListener('submit',e=>{e.preventDefault();N.sent=true;const v=e.target.elements.v.value.trim();
  if(e.target.dataset.form==='focus'){startFocus(v||'Deep work',S.mins*6e4);return render(true)}
  if(FORM[e.target.dataset.form])return FORM[e.target.dataset.form](v,e.target);
  S.adding=false;
  if(v){const e=whenOf(v,dayAt(S.day)),d=Math.round((new Date(e.at).setHours(0,0,0,0)-dayAt(0))/864e5);S.events.push(e);if(Math.abs(d)<=3)S.day=d;else note('calendar-check',`${e.name} is on ${e.at.toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}`)}
  render()});
body.addEventListener('wheel',e=>{const s=e.target.closest('.strip');if(s)s.scrollLeft+=e.deltaY},{passive:true});

/* ---------- open and close ---------- */
let timer,drag=null;
const typingHere=()=>document.hasFocus()&&body.querySelector('input:not([type=checkbox],[type=range]):focus,textarea:focus,select:focus');
const held=()=>N.look||N.ned||P.hold||P.bind||N.choosing||N.asks?.length||agWaiting();
notch.addEventListener('pointerenter',()=>{clearTimeout(timer);if(notch.classList.contains('tuck'))shape();if(S.view==='closed'&&S.set.hover&&!N.moving)timer=setTimeout(()=>{if(!N.moving)go('nook')},st('openMs',120))});
notch.addEventListener('pointerleave',()=>{clearTimeout(timer);if(notch.classList.contains('tuck'))shapeSoon();timer=setTimeout(()=>{if(S.view!=='closed'&&!drag&&!held()&&!typingHere())go('closed')},Date.now()-(N.far||0)<1000?4000:st('shutMs',450))}); // 4 seconds to follow a panel that shrank away from the pointer
addEventListener('pointerdown',e=>{if(e.target.closest?.('input:not([type=checkbox],[type=range]),textarea,select'))call('active').catch(()=>{});if(S.view!=='closed'&&!e.target.closest('#notch'))go('closed')});
addEventListener('keydown',e=>{if(e.key==='Escape'&&S.view!=='closed')go('closed')});
// Windows' own file window takes the pointer away, and the panel has to wait for its answer
body.addEventListener('click',e=>{if(e.target.matches?.('input[type=file]'))N.choosing=true},true);
for(const t of ['change','cancel'])body.addEventListener(t,e=>{if(e.target.matches?.('input[type=file]'))N.choosing=false},true);
// another window came to the front: that was a click outside
ON.front=e=>{ON.full({v:e.full});if(S.view!=='closed'&&!notch.matches(':hover')&&!held())go('closed');glassSoon()};
ON.full=e=>{const hide=N.off?S.view==='closed':!!e.v&&on_('fsh');if(notch.classList.contains('gone')===hide)return;notch.classList.toggle('gone',hide);if(hide&&S.view!=='closed')go('closed');glassFit();shape();if(!hide)glassSoon()};

// dragging the closed island moves it. Near the top it goes back to being a notch
notch.addEventListener('pointerdown',e=>{if(S.view!=='closed'||e.button)return;const x0=e.screenX,y0=e.screenY,w=px('--w'),h=px('--h'),r=notch.getBoundingClientRect(),dx=r.x+r.width/2-e.clientX,dy=r.y-e.clientY;
  const move=e=>{if(!N.moving){if(Math.hypot(e.screenX-x0,e.screenY-y0)<7)return;N.moving=true;clearTimeout(timer);notch.setPointerCapture(e.pointerId);notch.classList.add('moving');wholeWindow(true)}
      const free=e.clientY+dy>14;P.place=free?'Floating':'Notch';P.at={x:Math.min(1,Math.max(0,(e.clientX+dx)/innerWidth)),y:Math.min(1,Math.max(0,(e.clientY+dy)/innerHeight))};
      // the middle and the sides pull a little, so the island lines up without effort
      if(Math.abs(P.at.x-.5)<.02)P.at.x=.5;if(P.at.x*innerWidth-w/2<20)P.at.x=0;if(P.at.x*innerWidth+w/2>innerWidth-20)P.at.x=1;if(P.at.y*innerHeight+h>innerHeight-20)P.at.y=1;seat()},
    up=e=>{notch.removeEventListener('pointermove',move);for(const t of ['pointerup','pointercancel'])notch.removeEventListener(t,up);if(!N.moving)return;
      N.moving=false;N.moved=true;setTimeout(()=>{N.moved=false});notch.classList.remove('moving');wholeWindow(false);
      // let go over another screen: the island moves there
      if(e.clientX<0||e.clientX>innerWidth||e.clientY<0||e.clientY>innerHeight)call('screen',{to:'pointer'}).then(()=>{P.screen='pointer'},()=>{});render();glassSoon()};
  notch.addEventListener('pointermove',move);for(const t of ['pointerup','pointercancel'])notch.addEventListener(t,up)});
ON.screen=e=>{N.screen=e.screen;setTimeout(()=>{render();glassSoon()},200)};

/* ---------- drag and drop ---------- */
const isFile=x=>x&&(x.type==='file'||x.type==='stack');
const cardAt=e=>{const c=e.target.closest?.('[data-card]');return c&&list().find(x=>x.id==c.dataset.card)};
function canStack(x){ // x is the card under the pointer
  if(!isFile(x)||(!drag&&S.view!=='tray')) return false;
  if(drag?.from===x.id||drag?.card===x.id) return false;
  return !drag?.card||isFile(list().find(y=>y.id===drag.card));
}
body.addEventListener('dragstart',e=>{const f=e.target.closest?.('[data-file]'),c=e.target.closest?.('[data-card]');if(!c)return;
  const x=list().find(x=>x.id==c.dataset.card);drag=f?{file:+f.dataset.file,from:+f.dataset.from}:{card:+c.dataset.card};
  const paths=(f?x.files.filter(y=>y.id==f.dataset.file):x.files||(x.path?[x]:[])).map(y=>y.path).filter(Boolean);(f||c).classList.add('drag');
  if(!paths.length)return e.dataTransfer.setData('text/plain',x.text||'');
  // Windows does the dragging, so the real files can land in any folder or app, and on another card here
  e.preventDefault();call('drag_out',{paths}).catch(e=>status(why(e))).finally(()=>setTimeout(()=>{drag=null;if(S.view!=='closed')render()},60))});
body.addEventListener('dragend',()=>{drag=null;render()});
addEventListener('dragover',e=>{e.preventDefault();const on=!!e.target.closest?.('#notch');
  if(!drag&&dragOutside(e,on)) return;
  body.querySelector('.over')?.classList.remove('over');
  if(on&&canStack(cardAt(e))) e.target.closest('[data-card]').classList.add('over');
  notch.classList.toggle('dropping',on&&!drag)});
addEventListener('drop',async e=>{e.preventDefault();notch.classList.remove('dropping');if(!e.target.closest?.('#notch')){if(!drag&&e.target.closest?.('#ftray')&&e.dataTransfer.files.length)return trayDrop(e.dataTransfer);if(!drag)dragEnded();return}
  const under=cardAt(e), t=canStack(under)?under:null; let moved;
  if(drag?.file){
    if(under?.id===drag.from) return;
    const s=list().find(x=>x.id===drag.from); moved=s.files.filter(f=>f.id===drag.file); s.files=s.files.filter(f=>f.id!==drag.file);
    setList(list().flatMap(x=>x!==s?[x]:s.files.length>1?[s]:s.files));
  }else if(drag){
    if(!t) return; const x=list().find(x=>x.id===drag.card); moved=x.files||[x]; setList(list().filter(y=>y!==x));
  }else{
    if(!t||!e.dataTransfer.files.length) return takeDrop(e.dataTransfer,e.target.closest('.do')?.dataset.id);
    clearTimeout(dropT); try{moved=(await intake(e.dataTransfer.files)).map(file)}catch(x){return status(why(x))}
  }
  if(!moved.length) return;
  if(!t) setList([...moved,...list()]);
  else if(t.type==='stack') t.files.push(...moved);
  else setList(list().map(x=>x===t?item({type:'stack',files:[t,...moved]}):x));
  drag=null;S.undo=null;render()});

/* ---------- what was copied anywhere in Windows ---------- */
ON.clip=e=>{
  if(e.private){P.skipped=st('skipped',0)+1;return note('shield-check','Looks private, so it was not saved',null,3000)}
  if(!S.set.clips)return;let x;const same=f=>{const old=S.clips.find(f);if(old){old.at=Date.now();S.clips=[old,...S.clips.filter(c=>c!==old)]}return old};
  if(e.text!=null){const t=tidyClip(e.text.trim());if(!t)return;if(!same(c=>c.text===t))x={type:textKind(t),text:t,from:e.from}}
  else if(e.files?.length){const names=e.files.map(f=>f.path).join('|');if(!same(c=>c.type!=='image'&&(c.files||[c]).map(f=>f.path).join('|')===names))x=e.files.length>1?{type:'stack',files:e.files.map(file)}:file(e.files[0])}
  else if(e.picture&&Date.now()-(N.pictureAt||0)>1500)x={type:'image',name:e.picture.name,path:e.picture.path,size:e.picture.size};
  if(x){S.clips.unshift(item({...x,id:++uid}));if(x.type==='image')readClip(S.clips[0]);if(on_('csnd','Off'))keyClick()}
  if(S.view==='clips'&&!drag)render();else keepSoon()};

/* ---------- live values: patched in place so typing is never interrupted ---------- */
setInterval(()=>{
  const set=(s,f)=>{const n=body.querySelector(s);if(n)f(n)};
  set('[data-clock]',n=>{const t=clk();if(n.textContent!==t)n.textContent=t});
  if(!S.focus||S.focus.paused!=null)return; const l=left(); if(!l)return A.finish();
  set('[data-left]',n=>n.textContent=clock(l));set('[data-min]',n=>n.textContent=Math.ceil(l/6e4));
  set('[data-ring]',n=>n.style.strokeDashoffset=100-l/S.focus.len*100);set('[data-bar]',n=>n.style.transform=`scaleX(${1-l/S.focus.len})`);
},500);

/* ---------- start ---------- */
(async()=>{
  await HOST.event.listen('sd',e=>ON[e.payload.t]?.(e.payload));
  const B=await call('boot');N.boot=B;N.screen=B.screen;restore(B.settings);LOOK=cleanLook(P.look);
  initFeatures();initAgents();initIsland();initStudio();initThemes();initDevices();initPlus();initLive();initComfort();initNook();initExtra();initPanel();await initNative(B);initMcp();
  go('closed');glass();addEventListener('resize',()=>{render();glassSoon()});
  if(!P.seen){P.seen=true;FA.feat('about')}else if(B.crashed)note('warning','SuperDock closed unexpectedly. Your things are still here');
})().catch(e=>{body.innerHTML='<button class="closed">SuperDock could not start. The log has the details</button>';notch.style.cssText='--w:340px;--h:34px;--r:14px';shape();call('log_page',{text:'start: '+(e?.stack||why(e))})});

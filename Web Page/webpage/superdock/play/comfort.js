/* SuperDock: the small things that make it quick to use. Forgiving search, keys for lists, a large look at a clip,
   side activities, the shake tray, selected text, window layouts and the welcome page. Loaded after native.js. */

/* ---------- search that forgives: extra words, other names for a thing, one wrong letter ---------- */
const STOP=new Set('a an the to for of my me i is it in on with and or do does can how where what which want make turn set get open change use show please mode'.split(' '));
const SAME=['dark light theme look appearance style','colour color accent','sound audio volume loud quiet mute speaker','music song track player playing media','shortcut hotkey keybind keyboard keys combination',
  'sleep awake caffeine standby','notification alert popup banner message','battery power charge charging','screenshot capture snip grab','ocr read words extract scan','speech voice dictate dictation transcribe talk microphone mic',
  'uninstall remove delete clean','timer countdown alarm stopwatch','calendar event meeting agenda reminder','password licence license key vault serial','terminal shell command console prompt','assistant chat model ai agent',
  'space storage disk size folder full big','process task manager running memory ram','unlock locked busy use','checksum hash verify sha','ruler measure pixel','compare diff difference','usage tokens limit agent','control center panel quick settings toggles','passwords manager login logins pin accounts','wifi wireless network internet vpn','monitor display screen brightness','startup autostart boot begin','backup restore recover export','picture image photo','movie clip video film','compress shrink smaller reduce resize','convert change format export',
  'split tile snap arrange window layout','magnify zoom enlarge loupe','bookmark link favourite favorite url','todo task list checklist','note memo scratchpad','translate language','share send transfer','emoji smiley symbol'].map(l=>l.split(' '));
const wordsOf=t=>t.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
// one letter added, missing, wrong or swapped with its neighbour
function near(a,b){if(a===b)return true;const n=a.length,m=b.length;if(Math.abs(n-m)>1)return false;let i=0;while(i<n&&i<m&&a[i]===b[i])i++;
  return n===m?a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2):n>m?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1)}
function wordScore(w,name,more){
  if(name.some(x=>x===w))return 6;if(name.some(x=>x.startsWith(w)))return 5;if(w.length>2&&name.some(x=>x.includes(w)))return 3.5;if(more.some(x=>x.startsWith(w)))return 2.5;
  const alt=w.length>1?SAME.filter(g=>g.some(x=>x===w||w.length>3&&x.startsWith(w))).flat():[],like=x=>alt.some(a=>x===a||a.length>3&&x.startsWith(a));
  if(name.some(like))return 2;if(more.some(like))return 1;
  if(w.length<4)return 0;const close=x=>near(w,x)||x.length>w.length+1&&near(w,x.slice(0,w.length));return name.some(close)?1.5:more.some(close)?.5:0}
// every word has to match something. The best come first, and equal ones keep their order
function findBest(q,xs,nameOf,moreOf=()=>''){
  const all=wordsOf(q),ws=all.filter(w=>!STOP.has(w)),use=ws.length?ws:all;if(!use.length)return [];
  return xs.map((x,n)=>{const name=wordsOf(nameOf(x)),more=wordsOf(moreOf(x)),s=use.map(w=>wordScore(w,name,more));return {x,n,s:s.every(Boolean)?s.reduce((a,b)=>a+b,0)/use.length+(nameOf(x).toLowerCase().startsWith(q.trim().toLowerCase())?2:0):0}}).filter(r=>r.s).sort((a,b)=>b.s-a.s||a.n-b.n).map(r=>r.x)}
const seekApps=q=>findBest(q,F,f=>f.name,f=>f.desc+' '+f.cat);
const emojiFind=q=>{const xs=q.trim()?[...FACE.filter(x=>wordsOf(q).every(w=>x[1].includes(w))),...EMOJI.filter(x=>wordsOf(q).every(w=>x[1].includes(w)))]:EMOJI,seen=new Set;return xs.filter(x=>{const k=x[0].replace('\ufe0f','');return !seen.has(k)&&seen.add(k)})};

/* ---------- the launcher also finds windows, bookmarks and copied text ---------- */
const launchMore=OUT.launch;
OUT.launch=()=>{const base=launchMore(),q=st('launch','').trim();if(q.length<2||q[0]===':')return base;
  const w=findBest(q,N.open||[],x=>x.app,x=>x.title).slice(0,4).map(x=>chip('winGo',x.id,i('app-window')+esc(x.title.slice(0,40)))),
    m=findBest(q,L('marks'),x=>x.t).slice(0,4).map(x=>chip('openUrl',x.t,i('bookmark-simple')+esc(x.t.slice(0,40)))),
    c=S.clips.filter(x=>x.text&&x.text.toLowerCase().includes(q.toLowerCase())).slice(0,3).map(x=>chip('copyT',x.text,i('copy')+esc(x.text.trim().replace(/\s+/g,' ').slice(0,40)))),xs=[...w,...m,...c];
  return xs.length?(base.includes('Nothing found')?'':base)+wrap(...xs):base};

/* ---------- arrow keys: results, apps and cards ---------- */
const listed=()=>[...body.querySelectorAll('[data-out=launch] .chip,[data-out=apps] .app')];
function pointAt(n){const xs=listed();xs.forEach(x=>x.removeAttribute('data-at'));if(!xs.length)return;N.at=(n+xs.length)%xs.length;const x=xs[N.at];x.setAttribute('data-at','');x.scrollIntoView({block:'nearest'})}
// up and down move by what is drawn above and below, because results wrap onto lines
function pointBy(key){const xs=listed(),at=xs.findIndex(x=>x.hasAttribute('data-at'));if(at<0)return pointAt(key==='ArrowUp'?-1:0);if(key==='ArrowRight'||key==='ArrowLeft')return pointAt(at+(key==='ArrowRight'?1:-1));
  const r=xs[at].getBoundingClientRect(),mid=r.x+r.width/2,way=key==='ArrowDown'?1:-1,rows=xs.map((x,n)=>({n,r:x.getBoundingClientRect()})).filter(o=>(o.r.y-r.y)*way>4);if(!rows.length)return pointAt(way>0?0:-1);
  const y=rows.reduce((a,o)=>way>0?Math.min(a,o.r.y):Math.max(a,o.r.y),way>0?1e9:-1e9);pointAt(rows.filter(o=>Math.abs(o.r.y-y)<4).sort((a,b)=>Math.abs(a.r.x+a.r.width/2-mid)-Math.abs(b.r.x+b.r.width/2-mid))[0].n)}
const cardKey=e=>{
  const c=e.target.closest?.('[data-card]'),hits=[...body.querySelectorAll('#strip .hit')];
  if(e.target.id==='q'&&(e.key==='ArrowDown'||e.key==='Enter')&&hits.length){e.preventDefault();return e.key==='Enter'?hits[0].click():hits[0].focus()}
  if(!c||e.ctrlKey||e.altKey||e.metaKey)return;const at=hits.indexOf(e.target),id=c.dataset.card;
  if(at>=0&&/^Arrow(Left|Right)$|^Home$|^End$/.test(e.key)){e.preventDefault();const n=hits[e.key==='Home'?0:e.key==='End'?hits.length-1:Math.min(hits.length-1,Math.max(0,at+(e.key==='ArrowRight'?1:-1)))];n.focus();return n.scrollIntoView({block:'nearest',inline:'nearest'})}
  if(e.key==='ArrowUp'){e.preventDefault();return $('#q')?.focus()}
  if(e.key==='Delete'){e.preventDefault();A.del(id);return [...body.querySelectorAll('#strip .hit')][Math.max(0,Math.min(at,hits.length-2))]?.focus()}
  if(e.key==='p'||e.key==='P'){e.preventDefault();return A.pin(id)}
  if(e.key===' '&&at>=0){e.preventDefault();FA.look(id)}};

/* ---------- a large look at a clip or a file ---------- */
const lookClose=()=>{if(!N.look)return false;N.look=null;el('look',false);return true};
const lookHtml=x=>{const f=x.files?.[0]||x,src=x.text==null&&pic(f.path)&&/^(png|jpe?g|webp|gif|bmp)$/.test(ext(f.name))?pic(f.path):'',n=x.text!=null?`${x.text.length} characters, ${wordsOf(x.text).length} words`:x.files?`${x.files.length} files, ${total(x)}`:x.dir?'Folder':size(x.size||0);
  return `<div class="lkb">${x.type==='color'?`<i style="background:${esc(x.text)}"></i>`:src?`<img src="${esc(src)}" alt="${esc(f.name)}">`:x.text!=null?`<pre>${esc(x.text.slice(0,50000))}</pre>`:`<ul>${(x.files||[x]).slice(0,200).map(f=>`<li>${ficon(f)}<span>${esc(f.name)}</span></li>`).join('')}</ul>`}</div>
  <div class="lkf"><b class="name">${esc(x.text!=null?x.type==='color'?x.text:'':x.files?'Stack':x.name)}</b><small>${n}${x.from?', from '+esc(x.from):''}</small>${chip('lookCopy',x.id,'Copy')}${x.text==null&&!x.files?chip('openPath',f.path,'Open'):x.type==='link'?chip('openUrl',x.text,'Open'):''}${chip('lookEnd','','Close')}</div>`};

/* ---------- up to two more activities beside the closed notch ---------- */
function goingOn(){
  const xs=[],f=S.focus,t=firstTm(),j=lastJob(),e=soonEv(),r=lvOn('trip')&&tripSoon(),w=swMs()&&P.sw?.t0;
  if(P.rec)xs.push(['record','red','record',null,'Recording']);
  if(j)xs.push([S.feat||'convert','blue','arrows-clockwise',j.part,j.label]);
  if(f)xs.push(['focus','orange','target',left()/f.len,f.name+', '+clock(left()),'go']);
  if(t)xs.push(['timer','orange','hourglass',tmLeft(t)/t.len,t.name+', '+hms(Math.ceil(tmLeft(t)/1e3))]);else if(w)xs.push(['timer','orange','timer',null,'Stopwatch, '+hms(swMs()/1e3)]);
  if(e)xs.push(['evalert','blue','calendar-check',null,e.name+' '+soonText(e)]);
  if(r)xs.push(['trips','teal',TRIPIC[r.m],tripAt(r),r.a+' to '+r.b]);
  if(S.playing&&S.set.music&&!body.querySelector('.closed .eq'))xs.push(['nook','green','music-notes',S.song.len?Math.min(1,(P.pos||0)/S.song.len):null,S.song.t,'go']);
  if(P.awake)xs.push(['awake','yellow','coffee',null,'Keep awake is on']);
  return xs}
function sideDraw(){
  const show=S.view==='closed'&&on_('sides')&&!notch.classList.contains('gone')&&!notch.classList.contains('tuck')&&!N.moving&&!N.whole&&!P.dev&&!P.idle, main_=body.querySelector('.closed')?.dataset.id;
  const xs=show?goingOn().filter(x=>x[0]!==main_).slice(0,2):[],w=px('--w'),h=px('--h'),top=(parseFloat(notch.style.top)||0)+Math.max(0,(h-32)/2),off=w/2+(notch.classList.contains('floating')?8:20);
  for(const n of [0,1]){const x=xs[n],d=el('side'+n,!!x,x?`<button ${hued(x[1])} data-act="${x[5]||'feat'}" data-id="${x[0]}" aria-label="${esc(x[4])}" title="${esc(x[4])}">${x[3]==null?'':`<span class="ring">${still(x[3])}</span>`}${i(x[2])}</button>`:null,'bub');
    if(d){const at=(N.x??innerWidth/2)+(n?off:-off-32);d.style.left=at+'px';d.style.top=top+(top?0:1)+'px'}}
  if(show&&xs.length)shape()}

/* ---------- battery saver look, session lock, words inside pictures ---------- */
function saverCheck(){const b=P.batt,on=!!b&&!b.on&&b.p<=st('blow',20)&&on_('bsave');if(on===!!N.saver)return;N.saver=on;paintTheme(true);glassSoon()}
const battBefore=ON.battery;ON.battery=e=>{battBefore(e);saverCheck()};
ON.away=({v})=>{if(v&&on_('clockc','Off')&&S.clips.some(x=>!x.pin)){S.clips=S.clips.filter(x=>x.pin);keepSoon();if(S.view==='clips')render()}if(v&&S.view!=='closed'&&!held())go('closed')};
let reading=Promise.resolve();
// one picture at a time, after the copy itself is finished
function readClip(x){if(!on_('cocr'))return;reading=reading.then(()=>new Promise(ok=>setTimeout(ok,1200))).then(()=>S.clips.includes(x)?call('read_picture',{path:x.path}):'').then(t=>{if(typeof t==='string'&&t.trim()){x.words=t.slice(0,5000);keepSoon()}}).catch(()=>{})}

/* ---------- popups wait while you focus ---------- */
const notesBefore=ON.notes;ON.notes=e=>{if(S.focus&&S.focus.paused==null&&!S.focus.rest&&on_('fhush')){S.focus.missed=(S.focus.missed||0)+(e.n||1);if(S.view==='feat'&&S.feat==='notif')nativeOpen('notif');return}notesBefore(e)};
const missedNote=f=>{if(f?.missed)setTimeout(()=>note('bell',`${f.missed} ${f.missed===1?'notification':'notifications'} came in while you focused`,null,6000),4200)};

/* ---------- the tray that comes to the pointer when you shake a file ---------- */
let shakeT;
const trayGone=()=>{if(N.trayBrief){N.trayBrief=false;P.ftray=false;render()}};
ON.shake=e=>{if(!on_('shake')||P.ftray||P.lock||P.idle||N.whole||S.view!=='closed')return;const k=devicePixelRatio,x=(e.x-N.screen.x)/k,y=(e.y-N.screen.y)/k;if(x<0||y<0||x>innerWidth||y>innerHeight)return;
  N.trayBrief=true;P.ftray=true;(P.fl??={}).ftray=[Math.min(innerWidth-240,Math.max(8,x-115)),Math.min(innerHeight-260,Math.max(44,y+28))];render();clearTimeout(shakeT);shakeT=setTimeout(trayGone,5000)};
async function trayDrop(dt){clearTimeout(shakeT);try{const xs=(await intake(dt.files)).map(file);S.tray=[...xs,...S.tray];N.trayBrief=false;render();keepSoon()}catch(e){note('warning',why(e))}}

/* ---------- "tomorrow 3pm call Sam" ---------- */
const DAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'],MONS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function whenOf(text,base,now=new Date()){
  let t=' '+text.trim()+' ',m,day=null,h=null,min=0;const cut=()=>{t=t.replace(m[0],' ')};
  if(m=t.match(/\sin\s+(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|days?|weeks?)\s/i)){const u=m[2][0].toLowerCase(),at=new Date(+now+m[1]*{m:6e4,h:36e5,d:864e5,w:6048e5}[u]);cut();if(u==='m'||u==='h')return {at,name:tidyName(t)};day=at}
  else if(m=t.match(/\s(today|tonight|tomorrow)\s/i)){day=new Date(now);if(/tom/i.test(m[1]))day.setDate(day.getDate()+1);if(/ton/i.test(m[1]))h=20;cut()}
  else if(m=t.match(/\s(?:on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s/i)||t.match(/(?:^\s|\son\s+|\snext\s+)(sun|mon|tue|wed|thu|fri|sat)\s/i)){const n=DAYS.findIndex(d=>d.startsWith(m[1].toLowerCase()));day=new Date(now);day.setDate(day.getDate()+((n-day.getDay()+7)%7||7));cut()}
  else if(m=t.match(/\s(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s/i)||t.match(/\s(?:on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\s/i)){
    const mon=MONS.indexOf((isNaN(m[1])?m[1]:m[2]).toLowerCase()),d=+(isNaN(m[1])?m[2]:m[1]),at=new Date(now.getFullYear(),mon,d);if(at.getMonth()===mon){if(+at<new Date(now).setHours(0,0,0,0))at.setFullYear(at.getFullYear()+1);day=at;cut()}}
  if(m=t.match(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?\s/i)||t.match(/^\s([01]?\d|2[0-3])\.([0-5]\d)\s*(am|pm)?\s/i)||t.match(/\s(?:at\s+)?(1[0-2]|0?[1-9])()\s*(am|pm)\s/i)||t.match(/\sat\s+(1\d|2[0-3]|0?\d)()()\s/i)){h=+m[1];min=+m[2]||0;const p=m[3]?.toLowerCase();if(p&&h<13)h=h%12+(p==='pm'?12:0);else if(!p&&!m[2]&&h>0&&h<8)h+=12;cut()}
  else if(m=t.match(/\s(?:at\s+)?noon\s/i)){h=12;cut()}
  const at=new Date(day||base);at.setHours(h??9,min,0,0);return {at,name:tidyName(t)}}
const tidyName=t=>t.replace(/\s+/g,' ').replace(/^[\s,.:-]+|[\s,:-]+$/g,'')||'Event';

/* ---------- selected text ---------- */
const PICKT=['Copy','UPPERCASE','lowercase','Sentence case','Title Case','Trim spaces','Remove link tracking'];
const pickTextBody=()=>N.sel==null?`<p>Select text in any app and press ${combo('select')?`<b>${esc(combo('select'))}</b>`:'the shortcut'}. It opens here, ready to change.</p>`+wrap(combo('select')?'':main('keyUse','select','Use '+KEYS.select[2]),chip('selGet','','Read my selection now'))
  :`<textarea class="field note" data-sel-text aria-label="Selected text">${esc(N.sel)}</textarea>`+wrap(main('selPut','','Replace in my app'),chip('selTo','copy','Copy'),chip('selTo','translate','Translate'),chip('selTo','docky','Ask Docky'),chip('selTo','note','Add to Notes'),chip('selTo','task','Make a task'),chip('selTo','clip','Keep in Clips'),/^\s*https?:\/\/\S+\s*$/.test(N.sel)?chip('openUrl',N.sel.trim(),'Open link'):'')+wrap(...PICKT.slice(1).map(k=>chip('selTool',k,k)));
F.push({id:'select',name:'Selected text',icon:'cursor',cat:'Tools',tag:'',desc:'Change, translate or save the text you selected in any app.',body:pickTextBody});

/* ---------- more shortcuts, each with a combination that is ready to use ---------- */
for(const [k,n,c] of [['select','Selected text','X'],['plain','Paste without formatting','P'],['ocr','Text capture','T'],['color','Colour picker','C'],['record','Start or stop recording','R'],['mic','Microphone on or off','M'],['notes','Notes','N'],['tasks','Tasks','J'],['docky','Docky','D'],['board','Widgets','W'],['ftray','Floating tray','Y'],['snap','Window snapping','S']])KEYS[k]=[n,'','Ctrl+Alt+'+c];
const RUN={select:()=>FA.selGet(),ocr:()=>FA.ocr(),color:()=>FA.color(),record:()=>FA.record(),ftray:()=>FA.ftray(),
  plain(){const x=S.clips.find(x=>x.text!=null);if(!x)return note('clipboard-text','Copy some text first');call('expand',{erase:0,text:x.text}).catch(e=>note('clipboard-text',why(e)))},
  async mic(){try{const v=await call('volume',{mic:true}),on=!v.muted;await call('mute',{mic:true,on});N.mic={...v,muted:on};note('microphone',on?'Microphone is off':'Microphone is on',null,2500)}catch(e){note('microphone',why(e))}}};
const shortcutBefore=ON.shortcut;
ON.shortcut=e=>RUN[e.id]?RUN[e.id]():e.id==='board'?(S.view==='board'?go('closed'):go('board')):shortcutBefore(e);
const freeKeys=()=>Object.keys(KEYS).filter(k=>KEYS[k][2]&&!combo(k)&&!Object.keys(KEYS).some(o=>combo(o)===KEYS[k][2]));
appOf('keys').body=()=>(freeKeys().length?wrap(main('keyAll','','Turn on every suggestion')):'')+Object.entries(KEYS).map(([k,[n,,sug]])=>{const c=combo(k);return line(n,N.badKeys?.includes(k)?'another app already uses it':'',!c&&sug&&P.bind!==k&&freeKeys().includes(k)?chip('keyUse',k,'Use '+sug)+chip('bind',k,'Choose'):chip('bind',k,P.bind===k?'Press keys':esc(c||'None'),P.bind===k)+(c?chip('unbind',k,'Turn off'):''))}).join('')+(P.clash?`<p role="alert">${esc(P.clash)}</p>`:'');

/* ---------- saved window layouts ---------- */
const layouts=()=>P.wlay??=[];
extend('snap',()=>`<h3>Saved layouts</h3>`+layouts().map((l,n)=>line(esc(l.n),`${l.w.length} ${l.w.length===1?'window':'windows'}`,chip('layGo',n,'Put back')+chip('layDel',n,'Delete'))).join('')+`<form class="wrap" data-form="lay"><input class="field" name="v" maxlength="40" placeholder="Name for how your windows are now" aria-label="Name for this layout" autocomplete="off"><button class="chip">Save layout</button></form>`);

/* ---------- settings for all of this ---------- */
const PACE={Relaxed:1.35,Normal:1,Quick:.6};
const paceSet=()=>root.style.setProperty('--pace',PACE[st('pace','Normal')]??1);
extend('behave',()=>`<p>Opening speed</p>`+pick('pace',Object.keys(PACE),'Normal')+line('Show two more activities beside the notch','',toggle('sides','Show two more activities beside the notch',true)));
extend('ftray',()=>line('Bring it to the pointer','when you shake a file while dragging it',toggle('shake','Bring the tray to the pointer when you shake a file',true)));
extend('power',()=>line('Simple look when the battery is low','solid panels, which use less power',toggle('bsave','Simple look when the battery is low',true)));
extend('notif',()=>line('Hold popups while you focus','they still land in this list',toggle('fhush','Hold popups while you focus',true)));
const rulesBefore=CK.Rules;CK.Rules=()=>rulesBefore()+line('Find words inside copied pictures','Windows reads them on this PC',toggle('cocr','Find words inside copied pictures',true))+line('Clear clips when you lock this PC','favourites stay',toggle('clockc','Clear clips when you lock this PC',false));

/* ---------- the first page a new person sees ---------- */
const welcome=()=>P.met?'':`<div class="hello">${logo()}<div><h3>Welcome to SuperDock</h3><p>Point at the top of your screen to open it. Drop a file on it to work with it. Everything stays on this PC.</p></div></div>
  <p>Choose a look. You can change it later.</p><div class="wrap" role="group" aria-label="Look">${Object.entries(THEMES).map(([k,t])=>chip('useTheme',k,t.name,k===LOOK.theme)).join('')}</div>`+line('Start with Windows','so it is always there',chip('autoSet','',N.boot.autostart?'On':'Off',N.boot.autostart))+line('Open when you point at it','',chip('hoverSet','',S.set.hover?'On':'Off',S.set.hover))+wrap(main('metGo','','Show me the apps'),chip('feat','keys','See the shortcuts'));
const aboutRest=appOf('about').body;appOf('about').body=()=>P.met?aboutRest():welcome();

/* ---------- actions ---------- */
Object.assign(FA,{
  look:id=>{const x=list().find(x=>x.id==id);if(!x)return;if(N.look==id)return lookClose();N.look=id;el('look',true,lookHtml(x))}, lookEnd:()=>lookClose(), lookCopy:id=>{const x=[...S.clips,...S.tray].find(x=>x.id==id);if(x)copyItem(x).then(()=>{lookClose();status('Copied')},e=>status(why(e)))},
  async selGet(){try{N.sel=await call('selection');FA.feat('select');call('active').catch(()=>{})}catch(e){note('cursor',why(e))}},
  selTool:k=>{N.sel=TXT[k](N.sel);render()},
  async selPut(){const t=N.sel;try{go('closed');await call('back').catch(()=>{});await new Promise(ok=>setTimeout(ok,120));await call('expand',{erase:0,text:t})}catch(e){note('cursor',why(e))}},
  selTo(k){const t=N.sel;({copy:()=>FA.copyT(t),note:()=>FA.noteText(t),clip:()=>{FA.clipText(t);status('Kept in Clips')},task:()=>{L('tasks').push({t:t.trim().replace(/\s+/g,' ').slice(0,200),d:false});keepSoon();status('Added to Tasks')},translate:()=>{P.trtext=t;N.tr='';FA.feat('translate')},docky:()=>{N.ctx=t;FA.feat('docky');status('Docky will see this text with your next message')}})[k]()},
  keyUse:k=>{P['key.'+k]=KEYS[k][2];P.clash='';syncKeys();render()}, keyAll(){for(const k of freeKeys())P['key.'+k]=KEYS[k][2];syncKeys();render()},
  async layGo(n){const l=layouts()[n],r=await ask('set_layout',{windows:l.w});if(r)status(r.n===r.of?'Your windows are back in place':`${r.n} of ${r.of} windows found and placed`)}, layDel:nth(layouts,(x,n)=>x.splice(n,1)),
  hoverSet(){S.set.hover=!S.set.hover;render()}
});
FORM.lay=async(v,f)=>{const w=await ask('layout');if(!Array.isArray(w))return;if(!w.length)return status('Open some windows first');layouts().push({n:v||'Layout '+(layouts().length+1),w});f.reset();render()};

/* ---------- pinned apps can be put in any order ---------- */
function initComfort(){
  const drawBefore=afterRender;afterRender=()=>{drawBefore();paceSet();sideDraw();
    for(const n of body.querySelectorAll('.tiles .app'))n.draggable=true;
    if(st('launch','')&&S.view==='feat'&&S.feat==='launch'||st('appq','').trim()&&S.view==='apps')pointAt(0)};
  setInterval(()=>{if(S.view==='closed')sideDraw()},1000);
  addEventListener('keydown',e=>{
    if(N.look&&(e.key==='Escape'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();return lookClose()}
    if(e.target.dataset?.live==='launch'||e.target.dataset?.live==='appq'){const box=e.target,mid=box.selectionStart<box.value.length;
      if(/^Arrow(Up|Down)$/.test(e.key)||/^Arrow(Left|Right)$/.test(e.key)&&!mid&&listed().some(x=>x.hasAttribute('data-at'))&&e.key==='ArrowRight'){e.preventDefault();return pointBy(e.key)}
      if(e.key==='Enter'){const x=body.querySelector('[data-at]');if(x){e.preventDefault();e.stopImmediatePropagation();x.click()}}return}
    cardKey(e)},true);
  body.addEventListener('input',e=>{const d=e.target.dataset;if(d.live==='launch'||d.live==='appq')setTimeout(()=>e.target.value.trim()&&pointAt(0));if('selText' in d)N.sel=e.target.value;if(d.rng==='fmin'){S.mins=+e.target.value;for(const c of body.querySelectorAll('[data-act=mins]'))c.setAttribute('aria-pressed',+c.dataset.id===S.mins)}});
  layer.addEventListener('pointerdown',e=>{if(e.target.closest('#look'))e.stopPropagation()});
  let from=null;
  body.addEventListener('dragstart',e=>{const a=e.target.closest?.('.tiles .app');if(!a)return;from=a.dataset.id;drag={app:from};e.dataTransfer.setData('text/plain',from);e.dataTransfer.effectAllowed='move';a.classList.add('drag')});
  body.addEventListener('dragover',e=>{const a=from&&e.target.closest?.('.tiles .app');for(const n of body.querySelectorAll('.app.over'))if(n!==a)n.classList.remove('over');if(a&&a.dataset.id!==from)a.classList.add('over')});
  body.addEventListener('drop',e=>{const a=from&&e.target.closest?.('.tiles .app');if(!a||a.dataset.id===from)return;const xs=pins(),to=xs.indexOf(a.dataset.id);xs.splice(to,0,...xs.splice(xs.indexOf(from),1));keepSoon()});
  body.addEventListener('dragend',()=>{from=null});
  const open=nativeOpen;nativeOpen=id=>{open(id);if(id==='launch')call('windows').then(w=>{N.open=w},()=>{})};
  saverCheck();
}

/* SuperDock: space, programs, startup, checksums and other small tools, agent usage, recent apps, and shortcuts for
   every tool. Loaded after nook.js. */

/* ---------- finding a tool by name, for the shortcuts and for the ring ---------- */
OUT.toolq=()=>{const ring=S.feat==='ring',has=ring?ringTools():P.keyApps||[],q=st('toolq','').trim();
  return q?wrap(...seekApps(q).filter(f=>!has.includes(f.id)).slice(0,8).map(f=>chip(ring?'ringAdd':'keyAdd',f.id,i('plus-bold')+f.name))):''};
const toolFinder=ph=>`<input class="field" data-live="toolq" value="${esc(st('toolq',''))}" placeholder="${ph}" aria-label="${ph}" autocomplete="off"><div data-out="toolq">${OUT.toolq()}</div>`;

/* ---------- shortcuts: every kind of screenshot, and any tool the person adds ---------- */
Object.assign(KEYS,{shotArea:['Screenshot of an area','','Ctrl+Alt+1'],shotWin:['Screenshot of the window','','Ctrl+Alt+2'],shotFull:['Screenshot of the full screen','','Ctrl+Alt+3'],recPause:['Pause or resume recording','','Ctrl+Alt+0']});
Object.assign(RUN,{shotArea:()=>FA.shot('Area'),shotWin:()=>FA.shot('Window'),shotFull:()=>FA.shot('Full screen'),recPause:()=>P.rec?FA.recPause():note('record','Nothing is being recorded',null,2500)});
const ownKeys=()=>{P.keyApps=(Array.isArray(P.keyApps)?P.keyApps:[]).filter(appOf);for(const id of P.keyApps)KEYS['app:'+id]=[appOf(id).name,'','']};
{const before=ON.shortcut;ON.shortcut=e=>{const id=e.id.startsWith('app:')&&e.id.slice(4);if(!id)return before(e);if(S.view===id||S.view==='feat'&&S.feat===id)return go('closed');FA.feat(id);typeHere()}}
const keyCaps=c=>c.split('+').map(k=>`<kbd>${esc(k)}</kbd>`).join('');
const keyRow=k=>{const [n,usual,sug]=KEYS[k],c=combo(k);return line(n,N.badKeys?.includes(k)?'another app already uses it':'',
  (!c&&sug&&P.bind!==k&&freeKeys().includes(k)?chip('keyUse',k,'Use '+sug):'')+chip('bind',k,P.bind===k?'Press keys':c?keyCaps(c):'Choose',P.bind===k)
  +(k.startsWith('app:')?chip('keyDrop',k,'Remove'):c?chip('unbind',k,'Turn off'):usual&&P.bind!==k?chip('keyBack',k,'Use '+usual):''))};
const own=k=>k.startsWith('app:');
appOf('keys').desc='Press the keys beside a name, then press the new ones. They work in every app.';
appOf('keys').body=()=>(P.clash?`<p role="alert">${esc(P.clash)}</p>${N.take?wrap(main('keyTake','',`Use ${esc(N.take[1])} here instead`)):''}`:'')
  +Object.keys(KEYS).filter(k=>!own(k)).map(keyRow).join('')+'<h3>Any other tool</h3>'+Object.keys(KEYS).filter(own).map(keyRow).join('')+toolFinder('Find a tool to give it a shortcut')
  +wrap(freeKeys().length?chip('keyAll','','Turn on every suggestion'):'',chip('keyReset','',N.sure==='keys'?'Press again to reset all':'Reset all shortcuts'));

/* ---------- agent usage: only numbers, from the files the agents keep on this PC ---------- */
const tok=n=>n<1e3?String(n):n<1e4?(n/1e3).toFixed(1)+'k':n<1e6?Math.round(n/1e3)+'k':(n/1e6).toFixed(1)+'M';
const tokSum=t=>t.sent+t.written, spanOf=m=>m%1440===0?m/1440+(m===1440?' day':' days'):m%60===0?m/60+(m===60?' hour':' hours'):m+' min';
let useBusy;
const useLoad=()=>useBusy??=call('agent_usage',{days:[-6,-5,-4,-3,-2,-1,0].map(n=>+dayAt(n))}).then(v=>{N.use=v},()=>{N.use??=[]}).finally(()=>{useBusy=null;agPaint()});
const useBars=(u,cap)=>bars(u.days.map((n,k)=>({day:k===6?'Today':dayAt(k-6).toLocaleDateString('en',{weekday:'short'}),n})),n=>tok(n)+' tokens',cap);
const topLimit=u=>u.limits.reduce((a,l)=>!a||l.percent>a.percent?l:a,null);
function agUsage(){
  if(!N.use){useLoad();return '<p>Reading the session files. The first time takes a moment.</p>'+wait}
  if(!N.use.length)return '<p>No agent here keeps session files SuperDock can count. Use one, then look again.</p>';
  return N.use.map(({name,used:u})=>`<section class="agu"><h3>${esc(name)}</h3>${u.limits.map(l=>part('Plan, '+spanOf(l.minutes),`${Math.round(l.percent)}% used, starts again in ${ago2(l.ends-Date.now())}`,l.percent/100)).join('')}
    <div class="agn">${[['Last 5 hours',u.hours5],['Today',u.today],['Last 7 days',u.week]].map(([n,t])=>`<div><b class="num">${tok(tokSum(t))}</b><small>${n}</small></div>`).join('')}</div>${useBars(u,'Tokens by day')}
    ${line('Today',`${tok(u.today.sent)} sent, ${tok(u.today.written)} written, and ${tok(u.today.cached)} read again from its cache`)}</section>`).join('')
    +`<p>Tokens, counted on this PC from the files each agent keeps. What it read again from its cache is not in the totals.${N.use.some(x=>!x.used.limits.length)?' How much of a plan is left only shows for agents that write it down there.':''}</p>`}
const useRow=({name,used:u})=>{const l=topLimit(u);return `<button class="nkr" ${hued('purple')} data-act="agUse" data-id="" aria-label="Usage of ${esc(name)}">${l?dotRing(l.percent/100,'',Math.round(l.percent)+'% of the plan used'):i('robot')}<span class="name">${esc(name)}</span><small class="num">${l?Math.round(l.percent)+'% used':tok(tokSum(u.today))+' today'}</small></button>`};

/* ---------- beside the Nook: what is going on, agent usage and recent apps ---------- */
const agentsOn=()=>AG.sessions.filter(s=>AG.pending.some(p=>p.session===s.key)||/working|waiting/.test(s.state)&&Date.now()-s.at<15*6e4).map(s=>['agents',s.state==='waiting'?'orange':'purple','robot',null,s.name+(s.state==='waiting'?' needs you':s.project?' in '+s.project:' is working'),'agSee']);
// whoever waits for an answer comes first, because the side column has room for two
const liveRows=()=>{const ag=agentsOn(),asks=x=>x[1]==='orange';return [...MC.asks.slice(0,1).map(a=>['mcp','orange','terminal-window',null,a.client+' needs you']),...ag.filter(asks),...goingOn().filter(x=>x[0]!=='nook'),...ag.filter(x=>!asks(x))].map(x=>`<button class="nkr" ${hued(x[1])} data-act="${x[5]||'feat'}" data-id="${x[0]}" title="${esc(x[4])}">${x[3]==null?i(x[2]):`<span class="ring">${still(x[3])}</span>`}<span class="name">${esc(x[4])}</span><span class="vw">View</span></button>`)};
const RECICON=new Map();
const recIcon=p=>{if(!RECICON.has(p)){RECICON.set(p,'');call('recent_icon',{path:p}).then(u=>{RECICON.set(p,u);sidePaint()},()=>{})}const u=RECICON.get(p);return u?`<img src="${u}" alt="">`:i('app-window')};
const recentRow=n=>(N.recent||[]).slice(0,n).map(r=>`<button class="recb ${r.open?'on':''}" data-act="recGo" data-id="${esc(r.path)}" aria-label="${r.open?'Switch to':'Open'} ${esc(r.name)}" title="${esc(r.name)}">${recIcon(r.path)}</button>`).join('')||'<p>Apps you use show here.</p>';
const nkSide=()=>{const rows=[...liveRows().slice(0,2),...(N.use||[]).map(useRow)].slice(0,st('nkh','Normal')==='Tall'?5:3);
  return `<div class="nkl"><div class="nks">${rows.join('')||'<p>Nothing is going on right now.</p>'}</div></div><div class="recs" role="group" aria-label="Recent apps">${recentRow(5)}</div>`};
const SIDEOF={side:nkSide,
  live:()=>`<div class="nks">${liveRows().join('')||'<p>Timers, recordings, trips and working agents show here.</p>'}</div>`,
  agents:()=>`<div class="nks">${N.use?N.use.map(x=>useRow(x)+useBars(x.used,`${tok(tokSum(x.used.hours5))} in 5 hours, ${tok(tokSum(x.used.week))} in 7 days`)).join('')||'<p>Use a coding agent, and its tokens show here.</p>':wait}</div>`,
  recent:()=>recentRow(12)};
Object.assign(WID,{Live:()=>`<div class="nkl" data-side="live">${SIDEOF.live()}</div>`,Agents:()=>`<div class="nkl" data-side="agents">${SIDEOF.agents()}</div>`,Recent:()=>`<div class="recs big" data-side="recent">${SIDEOF.recent()}</div>`});
Object.assign(NKNAME,{Live:'Live activity',Agents:'Agent usage',Recent:'Recent apps'});NKORDER.push('Live','Agents','Recent');
TILES.agents=['Agent usage',2,'feat:agents','purple',()=>{const x=N.use?.[0];if(!x)return `${i('robot')}<small>${N.use?'No agent usage yet':'Counting'}</small>`;const u=x.used,m=Math.max(1,...u.days);
  return `<div class="tx"><b class="num xl">${tok(tokSum(u.today))}</b><small>${esc(x.name)} today</small></div><div class="colsb" role="img" aria-label="Tokens, last seven days">${u.days.map(n=>`<i style="height:${Math.max(8,n/m*100)}%"${n?'':' class="off"'}></i>`).join('')}</div>`}];
// repaints in place, so nothing under the pointer or the keyboard jumps
function sidePaint(){
  for(const n of body.querySelectorAll('[data-side]')){
    const h=SIDEOF[n.dataset.side]();if(n.was===h||n.matches(':active'))continue;
    const a=document.activeElement,had=n.contains(a)&&a.dataset.act&&`[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id||'')}"]`,top=n.querySelector('.nks')?.scrollTop||0;
    n.was=h;n.innerHTML=h;if(top)n.querySelector('.nks').scrollTop=top;if(had)n.querySelector(had)?.focus({preventScroll:true})}}
let sideAt=0;
const usageSeen=()=>S.view==='nook'||S.view==='board'&&!!body.querySelector('[data-tile=agents]')||S.view==='feat'&&S.feat==='agents'&&st('atab','Activity')==='Usage';
function sideTick(){
  if(!usageSeen()){sideAt=0;return}
  if(S.view==='nook')sidePaint();if(Date.now()-sideAt<6e4)return;sideAt=Date.now();
  if(S.view==='nook')call('recent_apps').then(v=>{N.recent=v;sidePaint()},()=>{});
  useLoad().then(sidePaint)}

/* ---------- space, programs, startup, files in use ---------- */
const spaceBody=()=>{const s=N.sp;if(!s)return wrap(main('spPick','','Choose a folder'));
  const d=s.data,byDir=st('spv','Folders')==='Folders',xs=byDir?d.inside.slice(0,14):d.files,row=(x,n)=>`<div class="spr">${part(esc(base(x.path)),amount(x.size),x.size/(xs[0].size||1))}${byDir&&x.folder?chip('spIn',n,'Look inside'):chip('revealPath',x.path,'Show in folder')}${byDir?'':chip('spBin',n,N.sure==='sp'+x.path?'Press again to recycle':'Recycle')}</div>`;
  return line(esc(base(s.dir)||s.dir),`${amount(d.total)} in ${esc(s.dir)}`,(s.up?chip('spUp','','Back'):'')+chip('spPick','','Another folder'))+pick('spv',['Folders','Largest files'],'Folders')
    +(xs.map(row).join('')||'<p>This folder is empty, or Windows keeps it closed.</p>')+(byDir&&d.inside.length>14?`<p>and ${d.inside.length-14} smaller</p>`:'')};
async function spaceLook(dir,up=null){const d=await work('Measuring '+(base(dir)||dir),'largest',{path:dir});if(d){N.sp={dir,data:d,up};if(S.view==='feat'&&S.feat==='space')render()}}
const runBody=()=>{if(!N.run)return wait;const q=st('runq','').toLowerCase(),k=st('runs','Memory')==='Memory'?'memory':'cpu',xs=N.run.filter(r=>r.name.toLowerCase().includes(q)).sort((a,b)=>b[k]-a[k]);
  return input('runq','Search running apps','data-again')+pick('runs',['Memory','Processor'],'Memory')+xs.slice(0,30).map(r=>line(esc(r.name),r.processes>1?r.processes+' parts':'',`<span class="num">${amount(r.memory)}</span><span class="num cpuv">${(r.cpu*100).toFixed(r.cpu<.1?1:0)}%</span>${r.keep?'':chip('runEnd',r.name,N.sure==='run'+r.name?'Press again to end it':'End')}`)).join('')
    +(xs.length>30?`<p>and ${xs.length-30} more. Search to find them</p>`:xs.length?'':'<p>No running app has that name.</p>')+'<p>Ending an app closes it at once, and work that is not saved is lost.</p>'};
const startBody=()=>(N.starts?N.starts.map((s,n)=>line(esc(s.name),esc(s.command.slice(0,90)),s.can?chip('startSet',n,s.on?'On':'Off',s.on):`<span class="num">${s.on?'On':'Off'}</span>`)).join('')||'<p>No app starts with Windows.</p>':wait)
  +(N.starts?.some(s=>!s.can)?'<p>Entries without a button are for every account on this PC, and Windows changes those itself.</p>':'')+wrap(chip('winPage','startupapps','Startup settings in Windows'))+'<p>Fewer apps here make Windows start faster. Turning one off does not remove it.</p>';
const heldBody=()=>{const l=N.held;return wrap(main('heldPick','','Choose a file'),chip('heldPick','folder','Choose a folder'))+(l?`<h3>${esc(base(l.path))}</h3>`+(l.who?l.who.map(w=>line(esc(w.name),w.keep?'belongs to Windows or SuperDock':'keeps it open',w.keep?'':chip('heldEnd',w.pid,N.sure==='held'+w.pid?'Press again to end it':'End it'))).join('')||'<p>No app keeps it open.</p>':wait)+wrap(chip('heldLook','','Look again')):'<p>For when Windows says a file is in use and will not move or delete it.</p>')};
async function heldLook(path){N.held={path};render();const who=await ask('holders',{path});N.held=Array.isArray(who)?{path,who}:null;if(S.view==='feat'&&S.feat==='held')render()}

/* ---------- checksum and compare ---------- */
OUT.hashv=()=>{const v=st('hashv','').trim().toLowerCase().replace(/^sha-?256:\s*/,'');if(!N.hash||!v)return '';const ok=v===N.hash.sum;return `<p role="status" class="${ok?'good':'bad'}">${ok?'They are the same. This is the file you expect.':!/^[\da-f]{64}$/.test(v)?'That is not a SHA-256 checksum. It has 64 letters and numbers.':'They are different. Do not trust this file.'}</p>`};
async function hashFile(x){const sum=await work('Reading '+x.name,'hash',{path:x.path});if(sum){N.hash={name:x.name,sum};render()}}
// the longest common part, line by line. Equal lines at both ends are set aside first, which keeps long files quick
function textDiff(a,b){
  a=a.split(/\r?\n/);b=b.split(/\r?\n/);let s=0,e=0;while(s<a.length&&s<b.length&&a[s]===b[s])s++;while(e<a.length-s&&e<b.length-s&&a[a.length-1-e]===b[b.length-1-e])e++;
  const x=a.slice(s,a.length-e),y=b.slice(s,b.length-e),n=x.length,m=y.length,out=a.slice(0,s).map(t=>[' ',t]);
  // shortcut: parts larger than 4 million pairs show as replaced, use a linear space method if people compare such files
  if(n*m>4e6){for(const t of x)out.push(['-',t]);for(const t of y)out.push(['+',t])}
  else{const w=m+1,len=new Uint32Array((n+1)*w);for(let r=n-1;r>=0;r--)for(let c=m-1;c>=0;c--)len[r*w+c]=x[r]===y[c]?len[(r+1)*w+c+1]+1:Math.max(len[(r+1)*w+c],len[r*w+c+1]);
    let r=0,c=0;while(r<n||c<m)if(r<n&&c<m&&x[r]===y[c]){out.push([' ',x[r]]);r++;c++}else if(c>=m||r<n&&len[(r+1)*w+c]>=len[r*w+c+1])out.push(['-',x[r++]]);else out.push(['+',y[c++]])}
  return out.concat(a.slice(a.length-e).map(t=>[' ',t]))}
// only the changes and two lines around each are drawn
// shortcut: the first 3,000 lines, draw the rest while scrolling if people need them
function diffHtml(d){const near=new Uint8Array(d.length);d.forEach(([k],n)=>{if(k!==' ')near.fill(1,Math.max(0,n-2),n+3)});let h='',gap=0,drawn=0;const skip=()=>{if(gap)h+=`<i>${gap} equal ${gap===1?'line':'lines'}</i>\n`;gap=0};
  for(let n=0;n<d.length;n++){if(!near[n]){gap++;continue}if(++drawn>3000){gap=0;h+='<i>More changes follow</i>';break}skip();const [k,t]=d[n];h+=k==='-'?`<del>- ${esc(t)}</del>`:k==='+'?`<ins>+ ${esc(t)}</ins>`:`  ${esc(t)}\n`}skip();return h}
const cmpBox=(k,n)=>`<textarea class="field note" data-pw="${k}" aria-label="${n}" placeholder="${n}">${esc(N[k]||'')}</textarea>`+wrap(chip('cmpPick',k,'Open a text file'));
const cmpBody=()=>two(cmpBox('cmpA','First text'),cmpBox('cmpB','Second text'))+wrap(main('cmpGo','','Compare'),chip('cmpSwap','','Swap'),chip('cmpNew','','Clear'))+(N.diff?N.diff.some(r=>r[0]!==' ')?`<p>${N.diff.filter(r=>r[0]==='-').length} taken away, ${N.diff.filter(r=>r[0]==='+').length} added</p><pre class="code">${diffHtml(N.diff)}</pre>`:'<p>Both are the same.</p>':'');

/* ---------- ruler, QR codes, passwords, contrast ---------- */
const rulerBody=()=>wrap(main('ruler','','Measure something'))+(N.rul?.length?N.rul.map(r=>line(`<span class="num">${r.w} x ${r.h}</span>`,`pixels, from ${r.x}, ${r.y}`,chip('copyT',`${r.w} x ${r.h}`,'Copy'))).join(''):'<p>Drag over a part of the screen to see its size in real pixels.</p>');
const wifiText=(n,p)=>{const e=t=>t.replace(/[\\;,:"]/g,c=>'\\'+c);return `WIFI:T:${p?'WPA':'nopass'};S:${e(n)};${p?`P:${e(p)};`:''};`};
const qrBody=()=>{const w=st('qrk','Text or link')==='Wi-Fi';return pick('qrk',['Text or link','Wi-Fi'],'Text or link')
  +(w?`<input class="field" data-pw="qrn" value="${esc(N.qrn||'')}" placeholder="Network name" aria-label="Network name" autocomplete="off">`+pwField('qrp','Network password'):`<textarea class="field note" data-pw="qrt" aria-label="Text or link" placeholder="Text or link">${esc(N.qrt||'')}</textarea>`)
  +wrap(main('qrGo','','Make the code'),chip('qrRead','','Read one from the screen'))+(N.qrs?two(`<div class="qr">${N.qrs}</div>`,`<p>Point a phone camera at it.</p>`+wrap(chip('qrSave','','Save as picture'))):'')+(N.qrf?line('It says',esc(N.qrf),chip('copyT',N.qrf,'Copy')+(/^https?:\/\/\S+$/.test(N.qrf)?chip('openUrl',N.qrf,'Open'):'')):'')};
const PWSETS={pwl:['Small letters','abcdefghijklmnopqrstuvwxyz'],pwu:['Large letters','ABCDEFGHIJKLMNOPQRSTUVWXYZ'],pwd:['Numbers','0123456789'],pws:['Symbols','!#$%&*+-=?@^_~']};
function passOf(len,sets){
  // numbers that would favour some letters are thrown away, so every letter is equally likely
  const any=n=>{const b=new Uint32Array(1),top=2**32-2**32%n;do crypto.getRandomValues(b);while(b[0]>=top);return b[0]%n},all=sets.join('');
  for(;;){const p=Array.from({length:len},()=>all[any(all.length)]).join('');if(sets.every(s=>[...p].some(c=>s.includes(c))))return p}}
const passSets=()=>Object.entries(PWSETS).filter(([k])=>on_(k)).map(([,[,s]])=>on_('pwx','Off')?s.replace(/[Il1O0o]/g,''):s);
const passBody=()=>{const n=st('pwn',20),size=passSets().join('').length,bits=Math.round(n*Math.log2(size||1));return (N.pass?`<pre class="code pass" aria-label="New password">${esc(N.pass)}</pre>`:'')+wrap(main('passGo','',N.pass?'Another one':'Make a password'),N.pass?chip('passCopy','','Copy'):'')
  +range('pwn','Length',20,64,'',8)+Object.entries(PWSETS).map(([k,[n]])=>line(n,'',toggle(k,n,true))).join('')+line('Leave out look-alikes','I, l, 1, O, o and 0',toggle('pwx','Leave out look-alikes',false))
  +`<p>${size?`${bits} bits of strength. ${bits<70?'Make it longer for anything important.':'Strong enough for anything.'} `:''}It is not saved, and it stays out of Clips.</p>`};
const hexIn=k=>HEX.test(P[k])?P[k].toLowerCase():{cta:'#1d1d1f',ctb:'#ffffff'}[k];
const ctBody=()=>{const a=rgbOf(hexIn('cta')),b=rgbOf(hexIn('ctb')),r=contrast(a,b),fix=r<4.5&&towards(a,contrast([0,0,0],b)>contrast([255,255,255],b)?[0,0,0]:[255,255,255],b),yes=ok=>`<b class="${ok?'good':'bad'}">${ok?'Good':'Too weak'}</b>`,col=(k,n)=>`<label class="line"><b>${n}</b><small></small><input type="color" data-txt="${k}" data-again value="${hexIn(k)}" aria-label="${n}"><span class="num">${hexIn(k).toUpperCase()}</span></label>`;
  return two(col('cta','Text')+col('ctb','Background')+wrap(chip('ctSwap','','Swap'),HEX.test(P.color)?chip('ctUse','',`Use ${P.color} as text`):''),`<div class="ctx" style="background:${hexIn('ctb')};color:${hexIn('cta')}"><b>Large text</b><span>Normal text is harder to read.</span></div>`)
    +line('Contrast','',`<b class="num">${r.toFixed(2)} to 1</b>`)+line('Normal text','needs 4.5',yes(r>=4.5))+line('Large text and icons','needs 3',yes(r>=3))+line('Best for everyone','needs 7',yes(r>=7))+(fix?line('Nearest text colour that works',fix.toUpperCase(),`<i class="sw" style="background:${fix}"></i>`+chip('ctFix',fix,'Use it')):'')};

F.push(...[
  ['space','Space finder','chart-bar','Files','','Shows what fills a folder: its largest folders and files, all in one look.',()=>spaceBody()],
  ['held','File in use','lock','Files','','Finds the app that keeps a file or folder open.',()=>heldBody()],
  ['hash','File checksum','shield-check','Files','','Checks that a download is the file its maker published.',()=>wrap(main('hashPick','','Choose a file'))+(N.hash?`<h3>${esc(N.hash.name)}</h3><pre class="code">${N.hash.sum}</pre>`+wrap(chip('copyT',N.hash.sum,'Copy'))+`<input class="field" data-live="hashv" value="${esc(st('hashv',''))}" placeholder="Paste the published SHA-256 here" aria-label="Published SHA-256" autocomplete="off" spellcheck="false"><div data-out="hashv">${OUT.hashv()}</div>`:'')],
  ['running','Running apps','gauge','System','','What uses your memory and processor now.',()=>runBody()],
  ['startup','Startup apps','power','System','','Choose what starts together with Windows.',()=>startBody()],
  ['ruler','Screen ruler','frame-corners','Capture','','Measures any part of the screen.',()=>rulerBody()],
  ['qrs','QR codes','squares-four','Tools','','Makes a code for a link or for your Wi-Fi, and reads codes on the screen.',()=>qrBody()],
  ['compare','Compare text','article','Tools','','Shows what changed between two texts.',()=>cmpBody()],
  ['pass','Password maker','key','Tools','','Makes strong random passwords on this PC.',()=>passBody()],
  ['contrast','Contrast checker','palette','Tools','','Tells you whether text is easy to read on its background.',()=>ctBody()]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
Object.assign(LOAD,{running:again('running',2500,async()=>{N.run=await call('running')}),startup:again('startup',0,async()=>{N.starts=await call('startup')})});

/* ---------- more for text and data ---------- */
const wordsIn=t=>t.replace(/([\p{Ll}\d])(\p{Lu})/gu,'$1 $2').match(/[\p{L}\d]+/gu)||[], perLine=f=>lines(a=>a.map(l=>f(wordsIn(l).map(w=>w.toLowerCase()))));
Object.assign(TXT,{'Number lines':lines(a=>a.map((l,n)=>`${n+1}. ${l}`)),'Join lines':t=>t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).join(' '),
  'camelCase':perLine(w=>w.map((x,n)=>n?x[0].toUpperCase()+x.slice(1):x).join('')),'snake_case':perLine(w=>w.join('_')),'kebab-case':perLine(w=>w.join('-'))});
const digest=k=>async t=>hex(await crypto.subtle.digest(k,new TextEncoder().encode(t)));
Object.assign(DEV,{'SHA-1':digest('SHA-1'),'SHA-512':digest('SHA-512'),
  'JSON to CSV':t=>{let v=JSON.parse(t);if(!Array.isArray(v))v=[v];if(v.some(o=>!o||typeof o!=='object'))throw 0;const ks=[...new Set(v.flatMap(o=>Object.keys(o)))];if(!ks.length)throw 0;return csvOf([ks,...v.map(o=>ks.map(k=>o[k]==null?'':typeof o[k]==='object'?JSON.stringify(o[k]):String(o[k])))],',')},
  'CSV to JSON':t=>{const [h,...rows]=csvRows(t.trim(),t.split('\n')[0].includes('\t')?'\t':',');if(!rows.length)throw 0;return JSON.stringify(rows.map(r=>Object.fromEntries(h.map((k,n)=>[k,r[n]??'']))),null,2)}});

/* ---------- dropped files ---------- */
Object.assign(ACT,{who:['Who uses it?','lock',()=>{const p=first().path;openF('held');heldLook(p)}],sum:['Checksum','shield-check',()=>{const x=first();openF('hash',{hashv:''},{hash:null});hashFile(x)}]});
FITS.other.splice(3,0,'who','sum');FITS.archive.splice(2,0,'sum');

/* ---------- actions ---------- */
Object.assign(FA,{
  keyAdd:id=>{P.keyApps=[...new Set([...P.keyApps||[],id])];P.toolq='';ownKeys();FA.bind('app:'+id)},
  keyDrop:k=>{P.keyApps=P.keyApps.filter(x=>'app:'+x!==k);delete KEYS[k];P['key.'+k]=null;P.bind=null;syncKeys();render()},
  keyTake(){const [k,c,old]=N.take||[];if(!k)return;P['key.'+old]='';P['key.'+k]=c;P.bind=N.take=null;P.clash='';syncKeys();render()},
  keyBack:k=>{const c=KEYS[k][1],o=Object.keys(KEYS).find(x=>x!==k&&combo(x)===c);if(o)return status(`${c} is used by ${KEYS[o][0]}`);P['key.'+k]=c;syncKeys();render()},
  keyReset:()=>sure('keys',()=>{for(const k in KEYS)P['key.'+k]=KEYS[k][1];P.bind=N.take=null;P.clash='';syncKeys();status('Shortcuts are back to how they were')}),
  ringAdd:id=>{P.ringt=[...ringTools(),id].slice(0,8);P.toolq='';render()}, ringOff:id=>{if(ringTools().length<3)return status('Keep at least two');P.ringt=ringTools().filter(x=>x!==id);render()}, ringReset:()=>{P.ringt=null;render()}, ringKeys:()=>{FA.feat('keys');FA.bind('ring')},
  agUse:()=>{P.atab='Usage';FA.feat('agents')}, agSee:()=>{P.atab='Activity';FA.feat('agents')}, recGo:path=>{go('closed');call('recent_open',{path}).catch(e=>note('app-window',why(e)))},
  async spPick(){const [f]=await pickFile({folder:true});if(f)spaceLook(f.path)}, spIn:n=>spaceLook(N.sp.data.inside[n].path,N.sp), spUp:()=>{N.sp=N.sp.up;render()},
  spBin:n=>{const d=N.sp.data,x=d.files[n];sure('sp'+x.path,async()=>{if(!await ask('recycle',{paths:[x.path]},'Moved to the Recycle Bin'))return;d.files=d.files.filter(f=>f!==x);d.total-=x.size;render()})},
  runEnd:name=>sure('run'+name,()=>act('end_app',{name},name+' was ended')), startSet:n=>{const s=N.starts[n];return act('set_startup',{id:s.id,on:!s.on},s.name+(s.on?' will not start with Windows':' will start with Windows'))},
  async heldPick(k){const [f]=await pickFile({folder:k==='folder'});if(f)heldLook(f.path)}, heldLook:()=>heldLook(N.held.path), heldEnd:pid=>sure('held'+pid,async()=>{const path=N.held.path;if(await ask('end_holder',{path,pid:+pid},'It was ended')){await new Promise(r=>setTimeout(r,400));heldLook(path)}}),
  async hashPick(){const [f]=await pickFile();if(f){N.hash=null;P.hashv='';hashFile(f)}},
  async cmpPick(k){const [f]=await pickFile({kinds:['Text files','*.txt;*.md;*.csv;*.json;*.html;*.css;*.js;*.ts;*.py;*.rs;*.log;*.xml;*.yml;*.yaml;*.ini']});if(!f)return;if(f.size>5e6)return status('Choose a file under 5 MB');try{N[k]=await (await fetch((await call('serve',{path:f.path})).url)).text();N.diff=null;render()}catch(e){status(why(e))}},
  cmpGo:()=>{N.diff=textDiff(N.cmpA||'',N.cmpB||'');render()}, cmpSwap:()=>{[N.cmpA,N.cmpB]=[N.cmpB,N.cmpA];N.diff=null;render()}, cmpNew:()=>{N.cmpA=N.cmpB='';N.diff=null;render()},
  async ruler(){const r=await pickArea();if(!r)return;N.rul=[r,...N.rul||[]].slice(0,5);FA.feat('ruler');copyText(`${r.w} x ${r.h}`).then(()=>status('Copied'),()=>{})},
  async qrGo(){const w=st('qrk','Text or link')==='Wi-Fi',t=w?N.qrn?.trim()&&wifiText(N.qrn.trim(),N.qrp||''):N.qrt?.trim();if(!t)return status(w?'Type the network name first':'Type something first');const s=await ask('qr',{text:t});if(typeof s==='string'){N.qrs=s;N.qrf='';render()}},
  async qrSave(){const im=new Image(),u=URL.createObjectURL(new Blob([N.qrs],{type:'image/svg+xml'}));try{im.src=u;await im.decode();const c=cv(800,800),x=c.getContext('2d');x.imageSmoothingEnabled=false;x.fillStyle='#fff';x.fillRect(0,0,800,800);x.drawImage(im,0,0,800,800);await dl('QR code.png',await new Promise(r=>c.toBlob(r)))}catch(e){status(why(e))}finally{URL.revokeObjectURL(u)}},
  async qrRead(){const area=await pickArea();if(!area)return;let t;try{const f=await call('shot',{what:'area',area});try{t=await call('read_qr',{path:f.path})}finally{call('forget_clip',{path:f.path}).catch(()=>{})}}catch(e){return note('scan',why(e))}N.qrf=t||'';N.qrs='';FA.feat('qrs');status(t?'Found a code':'No code found there')},
  passGo:()=>{const s=passSets();if(!s.length)return status('Turn on at least one kind of letter');N.pass=passOf(st('pwn',20),s);render()}, passCopy:()=>ask('copy',{text:N.pass,private:true},'Copied, and kept out of Clips'),
  ctSwap:()=>{[P.cta,P.ctb]=[hexIn('ctb'),hexIn('cta')];render()}, ctUse:()=>{P.cta=P.color;render()}, ctFix:c=>{P.cta=c;render()}
});

function initExtra(){
  ownKeys();if(P.keyApps.length)syncKeys();
  const drawn=afterRender;afterRender=()=>{drawn();if(!sideAt)sideTick()};setInterval(sideTick,1000);
  // Print Screen only reaches a page when it is let go
  addEventListener('keyup',e=>{if(P.bind&&e.key==='PrintScreen'){e.preventDefault();bindTo([e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift','PrintScreen'].filter(Boolean).join('+'))}},true);
}

/* The Nook: sections the person chooses, with their width and order, and the page that changes them. */
const NKW={Small:200,Medium:284,Large:336};
Object.assign(WID,{
  Music(){const t=S.song;return `<section class="music" aria-label="Now playing">
    ${st('nkart','Rounded')==='Hidden'?'':`<div class="art ${st('nkart','Rounded')==='Round'?'disc0':''}">${cover(t,t.al?'Cover of '+esc(t.al):'')}</div>`}
    <div class="meta"><p class="t1">${esc(t.t)}</p><p class="t2" data-lyline>${esc(t.al)}</p><p class="t3">${esc(t.ar)}</p>${t.none?'':scrub()}
    <div class="play"><button data-act="skip" data-id="-1" aria-label="Previous">${i('skip-back')}</button><button data-act="play" aria-label="${S.playing?'Pause':'Play'}">${i(S.playing?'pause':'play')}</button><button data-act="skip" data-id="1" aria-label="Next">${i('skip-forward')}</button></div></div></section>`},
  Calendar(){
    const sel=dayAt(S.day),evs=S.events.filter(e=>e.at.toDateString()===sel.toDateString()).sort((a,b)=>a.at-b.at),show=st('nkh','Normal')==='Tall'?4:2;
    const days=[-3,-2,-1,0,1,2,3].map(n=>{const d=dayAt(n);return `<button class="day ${n?'':'today'} ${d.getDay()%6?'':'we'} ${S.events.some(e=>e.at.toDateString()===d.toDateString())?'has':''}" data-act="day" data-id="${n}" aria-pressed="${S.day===n}" aria-label="${d.toDateString()}"><small>${d.toLocaleDateString('en',{weekday:n?'narrow':'short'}).toUpperCase()}</small><b class="num">${d.getDate()}</b></button>`}).join('');
    return `<section class="cal" aria-label="Calendar"><div class="week"><span class="month">${sel.toLocaleDateString('en',{month:'short'})}</span>${days}</div>
    <div class="agenda">${S.adding?`<form data-form="event"><input class="field" name="v" aria-label="Event, with its day and time" placeholder="Tomorrow 3pm weekly report" autocomplete="off"><button class="pill">Add event</button></form>`
      :evs.length?evs.slice(0,show).map(e=>`<div class="ev"><span class="num">${hm(e.at)}</span><b class="name">${esc(e.name)}</b><button class="link" data-act="evDel" data-id="${S.events.indexOf(e)}" aria-label="Delete ${esc(e.name)}">${i('x-bold')}</button></div>`).join('')+`<button class="link" data-act="add">${evs.length>show?evs.length-show+' more. ':''}Add event</button>`
      :`${i('calendar-check')}<span>Nothing for ${dayName(sel)}</span><button class="link" data-act="add">Add event</button>`}</div></section>`},
  Tasks:()=>`<div class="nkl"><div class="nks">${L('tasks').map((x,n)=>`<button class="nkr" data-act="done" data-id="${n}" aria-pressed="${!!x.d}" aria-label="${x.d?'Reopen':'Finish'} ${esc(x.t)}"><span class="tick">${x.d?i('check-bold'):''}</span><span class="name">${esc(x.t)}</span></button>`).join('')||'<p>Nothing to do. Add a task below.</p>'}</div>${addForm('tasks','Add a task','Add')}</div>`,
  Clips(){const xs=S.clips.filter(x=>x.text).slice(0,12);return `<div class="nkl"><div class="nks">${xs.map(x=>`<button class="nkr" data-act="nkCopy" data-id="${x.id}" aria-label="Copy ${esc(x.text.slice(0,60))}">${x.type==='color'?`<i class="dot0" style="background:${esc(x.text)}"></i>`:i(x.type==='link'?'link-bold':'text-t-bold')}<span class="name">${esc(x.text.trim().replace(/\s+/g,' ').slice(0,80))}</span></button>`).join('')||'<p>Text you copy shows here.</p>'}</div></div>`},
  Timers:()=>`<div class="nkl"><div class="nks">${tms().map(t=>`<div class="nkr"><b class="num" data-tmid="${t.id}">${hms(Math.ceil(tmLeft(t)/1e3))}</b><span class="name">${esc(t.name)}</span><button class="link" data-act="tmStop" data-id="${t.id}" aria-label="Stop ${esc(t.name)}">${i('x-bold')}</button></div>`).join('')||'<p>No timer is running.</p>'}</div>${wrap(...[5,10,25].map(m=>chip('tmGo',m,m+' min')))}</div>`,
  Apps:()=>`<div class="tilew">${nkApps().map(appOf).filter(Boolean).map(f=>`<button class="app" data-act="feat" data-id="${f.id}">${i(f.icon)}<span>${f.name}</span></button>`).join('')||'<p>Choose apps with Edit.</p>'}</div>`,
  Widgets:()=>`<div class="nkt">${nkTiles().filter(k=>TILES[k]).map(k=>liveTile(k)).join('')||'<p>Choose widgets with Edit.</p>'}</div>`
});
const NKNAME={Tiles:'Switches',Stats:'PC stats',Cities:'World clock'}, NKORDER=['Music','Calendar','Widgets','Apps','Tasks','Notes','Clips','Timers','Clock','Cities','Stats','Tiles','Devices'], nkName=n=>NKNAME[n]||n;
// an app that an update took away must not keep one of the six places
const nkApps=()=>P.nka=(P.nka??pins().slice(0,6)).filter(appOf), nkTiles=()=>P.nkt??=['flip','vol'];
// arrangements made before this page existed kept a name for the left and the right side
const nkSecs=()=>{const ok=(Array.isArray(P.nk)?P.nk:[]).filter(x=>WID[x?.[0]]&&NKW[x[1]]).slice(0,4);return P.nk=ok.length?ok:[[WID[P.w0]?P.w0:'Music','Medium'],[WID[P.w1]?P.w1:'Calendar','Large']]};
const NKSETS={Everyday:[['Music','Medium'],['Calendar','Large']],Music:[['Music','Large'],['Widgets','Medium']],Work:[['Calendar','Large'],['Tasks','Medium'],['Clips','Medium']],Focus:[['Timers','Medium'],['Tasks','Medium'],['Notes','Medium']],'This PC':[['Stats','Large'],['Tiles','Medium'],['Devices','Medium']],Simple:[['Clock','Medium'],['Music','Medium']]};
// the width follows the sections, and the row of tabs needs 720
function nkSize(){const s=nkSecs(),tall=st('nkh','Normal')==='Tall'?250:190,w=28+s.reduce((a,[,x])=>a+NKW[x],0)+(s.length-1)*33+(on_('nks')?NKSIDE+33:0);
  return [Math.min(innerWidth-40,Math.max(720,w)),N.ned?Math.min(innerHeight-60,tall+280):tall]}
const NKSIDE=208;
const nkAt=()=>N.nks=Math.min(N.nks||0,nkSecs().length-1);
const nkMany=(act,all,on,name)=>`<div class="wrap" role="group">${all.map(k=>chip(act,k,name(k),on.includes(k))).join('')}</div>`;
const nkSets=()=>wrap(...Object.keys(NKSETS).map(k=>chip('nkSet',k,k)),...Object.keys(P.nksv||{}).map(k=>chip('nkOwn',k,esc(k))));
function nkEditor(){
  const s=nkSecs(),k=nkAt(),[n,w]=s[k],used=s.map(x=>x[0]);
  return `<div class="fx nked"><div class="line"><b>${nkName(n)}</b><small>Section ${k+1} of ${s.length}</small>${ib('nkMove','caret-left-bold','Move left',`data-id="-1" ${k?'':'disabled'}`)}${ib('nkMove','caret-right-bold','Move right',`data-id="1" ${k<s.length-1?'':'disabled'}`)}${ib('nkDel','trash-bold','Remove this section',s.length>1?'':'disabled')}<button class="chip go" data-act="nkAdd" ${s.length>3?'disabled title="Four sections fit"':''}>${i('plus-bold')}Add section</button></div>
    <div class="wrap" role="group" aria-label="What this section shows">${NKORDER.map(x=>`<button class="chip" data-act="nkKind" data-id="${x}" aria-pressed="${x===n}" ${x!==n&&used.includes(x)?'disabled title="Already in the Nook"':''}>${nkName(x)}</button>`).join('')}</div>
    ${line('Width','',`<div class="wrap" role="group" aria-label="Width">${Object.keys(NKW).map(x=>chip('nkWide',x,x,x===w)).join('')}</div>`)}
    ${n==='Music'?line('Cover','',pick('nkart',['Rounded','Round','Hidden'],'Rounded')):''}
    ${n==='Apps'?`<p>Apps to show, up to six</p>${nkMany('nkApp',F.map(f=>f.id),nkApps(),x=>appOf(x).name)}`:''}
    ${n==='Widgets'?`<p>Widgets to show, up to six</p>${nkMany('nkTile',Object.keys(TILES),nkTiles(),x=>TILES[x][0])}`:''}
    <h3>Whole Nook</h3>${line('Height','',pick('nkh',['Normal','Tall'],'Normal'))}${line('Side column','live activity, agent usage and recent apps',toggle('nks','Side column',true))}${line('Background','',pick('nkbg',['Plain','Cards'],'Plain'))}${st('nkbg','Plain')==='Plain'?line('Lines between sections','',toggle('nkr','Lines between sections',true)):''}
    <h3>Arrangements</h3>${nkSets()}${N.nkwas?wrap(chip('nkUndo','','Bring back the last one')):''}
    <form class="wrap" data-form="nks"><input class="field" name="v" maxlength="24" placeholder="Name for this arrangement" aria-label="Name for this arrangement" autocomplete="off"><button class="chip">Save arrangement</button></form>
    ${wrap(...Object.keys(P.nksv||{}).map(x=>chip('nkOwnDel',x,'Delete '+esc(x))))}</div>`}
FV.nook=()=>{
  const s=nkSecs(),ed=N.ned,k=nkAt(),cards=st('nkbg','Plain')==='Cards',rule=!cards&&on_('nkr');
  if(P.tedit)P.tedit=false; // the marks of the Widgets page must not show on tiles here
  return tabs()+`<div class="nook ${cards?'cards':''}" style="grid-template-columns:${s.map(([,w])=>`minmax(0,${NKW[w]}fr)`).join(rule?' 1px ':' ')}${on_('nks')?(rule?' 1px ':' ')+NKSIDE+'px':''}">${s.map(([n],x)=>`${x&&rule?'<div class="rule"></div>':''}<div class="nsec" ${ed?`data-sec="${x}" draggable="true"`:''}>${ed?`<button class="cover" data-act="nkSel" data-id="${x}" aria-pressed="${x===k}" aria-label="Change ${nkName(n)}"></button>`:''}<div class="nin" ${ed?'inert':''}>${WID[n]()}</div></div>`).join('')}${on_('nks')?`${rule?'<div class="rule"></div>':''}<aside class="nsec nkside" data-side="side" aria-label="Live activity and recent apps" ${ed?'inert':''}>${nkSide()}</aside>`:''}</div>`+(ed?nkEditor():'')};
appOf('widgets').body=()=>nkSets()+wrap(main('nkOpen','','Edit the Nook'),chip('go','nook','Open the Nook'))+'<p>You can also press Edit in the Nook. Up to four sections fit side by side.</p>';

const nkSave=s=>{P.nk=s;render()}, nkCopyOf=s=>s.map(x=>[...x]);
const nkFlip=(xs,id)=>{if(xs.includes(id))xs.splice(xs.indexOf(id),1);else if(xs.length<6)xs.push(id);else note('puzzle-piece','Six fit. Take one away first',null,2500);render()};
const nkUse=s=>{N.nkwas=nkCopyOf(nkSecs());N.nks=0;nkSave(nkCopyOf(s))};
Object.assign(FA,{
  nkEdit:()=>{N.ned=!N.ned;render()}, nkOpen:()=>{go('nook');N.ned=true;render()}, nkSel:k=>{N.nks=+k;render()},
  nkMove:d=>nkShift(nkAt(),nkAt()+ +d),
  nkDel:()=>{const s=nkSecs();if(s.length<2)return;N.nkwas=nkCopyOf(s);s.splice(nkAt(),1);nkSave(s)},
  nkAdd:()=>{const s=nkSecs(),n=NKORDER.find(x=>!s.some(y=>y[0]===x));if(s.length>3)return;s.push([n,'Medium']);N.nks=s.length-1;nkSave(s)},
  nkKind:n=>{const s=nkSecs();if(WID[n]&&!s.some(x=>x[0]===n)){s[nkAt()][0]=n;nkSave(s)}},
  nkWide:w=>{const s=nkSecs();s[nkAt()][1]=w;nkSave(s)},
  nkApp:id=>nkFlip(nkApps(),id), nkTile:k=>nkFlip(nkTiles(),k), nkCopy:id=>FA.copyT(S.clips.find(x=>x.id==id)?.text||''),
  nkSet:k=>nkUse(NKSETS[k]), nkOwn:k=>nkUse(P.nksv[k]), nkOwnDel:k=>{delete P.nksv[k];render()},
  nkUndo:()=>{const s=N.nkwas;N.nkwas=null;nkSave(s)}
});
function nkShift(a,b){const s=nkSecs();if(b<0||b>=s.length||a===b)return;s.splice(b,0,s.splice(a,1)[0]);N.nks=b;nkSave(s)}
FORM.nks=(v,f)=>{v=v.trim();if(!v)return;const all=P.nksv??={};if(Object.keys(all).length>7&&!Object.hasOwn(all,v))return note('puzzle-piece','Eight are saved. Delete one first',null,2500);
  P.nksv={...all,[v]:nkCopyOf(nkSecs())};f.reset();render()};
function initNook(){let from=-1;const at=e=>from>=0?e.target.closest?.('[data-sec]'):null,clear=()=>body.querySelectorAll('.nsec.over').forEach(n=>n.classList.remove('over'));
  body.addEventListener('dragstart',e=>{const n=e.target.closest?.('[data-sec]');if(!n)return;from=+n.dataset.sec;drag={app:'nook'};e.dataTransfer.setData('text/plain','section');e.dataTransfer.effectAllowed='move'});
  body.addEventListener('dragover',e=>{const n=at(e);clear();if(n&&+n.dataset.sec!==from)n.classList.add('over')});
  body.addEventListener('drop',e=>{const n=at(e);if(!n)return;e.preventDefault();e.stopPropagation();const a=from;from=-1;drag=null;nkShift(a,+n.dataset.sec)});
  body.addEventListener('dragend',()=>{from=-1;clear()})}

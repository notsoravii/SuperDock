/* SuperDock prototype: live activities in the closed notch, the Widgets tab, Habits and Trips. Loaded after plus.js.
   Colours come from HUES in themes/tokens.js. One colour per kind of thing: orange is time, red is recording or low, green is on, blue is the calendar, teal is travel. */
const hued=c=>`style="--c:var(--h-${c});--deep:var(--d-${c});--m:var(--g-${c})"`;
const deepHue=c=>`style="--c:var(--b-${c});--m:var(--b-${c});--deep:var(--d-${c})"`; // for cards that bring their own dark background
const still=f=>ring(Math.min(1,f)).replace(' data-ring',''); // the focus timer moves every [data-ring], so other rings must not carry it
const dotRing=(f,inner,label)=>`<span class="ring" role="img" aria-label="${label}">${still(f)}${inner}</span>`;
const dots=(n,done,cols,label)=>`<div class="dots" style="--n:${cols}" role="img" aria-label="${label}">${Array.from({length:n},(_,k)=>`<i${k<done?' class="on"':''}></i>`).join('')}</div>`;
const battery=p=>`<span class="bat ${p<=20?'low':''}"><i style="width:${p}%"></i></span>`;
const ago2=ms=>{const m=Math.max(0,Math.ceil(ms/6e4));return m<60?m+' min':`${Math.floor(m/60)} h ${m%60} min`};

/* ---------- live activities: one set of drawings for the notch and for the page that previews them ---------- */
const LV={
  timer:(n,f,t)=>['orange',`<span class="lead">${dotRing(f,'',Math.round(f*100)+'% left')}<span class="name">${n}</span></span><span class="num val" data-tm>${t}</span>`],
  watch:t=>['orange',`<span class="lead">${i('timer')}<span class="name">Stopwatch</span></span><span class="num val" data-sw>${t}</span>`],
  rec:t=>['red',`<span class="lead"><i class="pulse"></i><span class="name">Recording</span></span><span class="num val" data-rec>${t}</span>`],
  event:(n,t)=>['blue',`<span class="lead">${i('calendar-check')}<span class="name">${n}</span></span><span class="num val" data-soon>${t}</span>`],
  trip:(a,b,f,t,ic)=>['teal',`<span class="name stop">${a}</span><span class="route"><i style="width:${f*100}%"></i><b style="left:${f*100}%">${i(ic)}</b></span><span class="name stop">${b}</span><span class="num val" data-trip>${t}</span>`],
  low:p=>['red',`<span class="lead">${i('battery-low')}<span class="name">Battery is low</span></span><span class="lead"><span class="num val">${p}%</span>${battery(p)}</span>`],
  quiet:n=>['purple',`<span class="lead">${i('moon')}<span class="name">${n}</span></span><span class="val">On</span>`],
  done:n=>['green',`<span class="lead">${i('check-bold')}<span class="name">${n}</span></span><span class="val">Finished</span>`]
};
const lvBtn=(to,[c,inner],act='feat')=>`<button class="closed lva" ${hued(c)} data-act="${act}" data-id="${to}">${inner}</button>`;
const HUD_HUE={'battery-low':'red','battery-charging':'green','battery-high':'green',bell:'orange',timer:'orange',sun:'yellow','calendar-check':'blue',eye:'teal',coffee:'orange',lightning:'yellow'};
const hudClosed=([icon,text,p])=>lvBtn('nook',[HUD_HUE[icon]||'plain',`<span class="lead">${i(icon)}<span class="name">${text}</span></span>${p==null?'':`<span class="lead">${icon.startsWith('battery')?battery(p):hudLevel(p)}<span class="num val">${p}%</span></span>`}`],'go');
const recText=()=>hms((Date.now()-P.recAt)/1e3);
const lvOn=k=>on_('lv.'+k);
const tripMsLeft=t=>(Date.now()<t.t0?t.t0:t.t1)-Date.now(), tripAt=t=>Math.min(1,Math.max(0,(Date.now()-t.t0)/(t.t1-t.t0)));
const TRIPIC={Flight:'airplane-tilt',Train:'train-simple',Car:'car-simple'};
const myTrip=()=>P.trip===undefined?P.trip=cleanTrip(load('trip',null)):P.trip;
const cleanTrip=t=>t&&typeof t.a==='string'&&typeof t.b==='string'&&Number.isFinite(t.t0)&&t.t1>t.t0&&Object.hasOwn(TRIPIC,t.m)?t:null;
const tripSoon=()=>{const t=myTrip();return t&&Date.now()>t.t0-3*36e5&&Date.now()<t.t1?t:null};
// what the closed notch shows, most urgent first. A recording is never hidden: you should always know the screen is being saved
function plusClosed(){
  if(P.demo)return lvBtn('live',LIVE[P.demo][1]());
  if(P.rec)return lvBtn('record',LV.rec(recText()));
  const t=lvOn('timer')&&firstTm();if(t)return lvBtn('timer',LV.timer(esc(t.name),tmLeft(t)/t.len,hms(Math.ceil(tmLeft(t)/1e3))));
  if(P.sw?.t0&&lvOn('watch'))return lvBtn('timer',LV.watch(hms(swMs()/1e3)));
  const e=soonEv();if(e)return lvBtn('evalert',LV.event(esc(e.name),soonText(e)));
  const r=lvOn('trip')&&tripSoon();if(r)return lvBtn('trips',LV.trip(esc(r.a),esc(r.b),tripAt(r),ago2(tripMsLeft(r)),TRIPIC[r.m]));
}
const LIVE={
  timer:['Timer',()=>LV.timer('Tea',.62,'3:06')],trip:['Trip',()=>LV.trip('SFO','YEG',.58,'47 min','airplane-tilt')],
  rec:['Recording',()=>LV.rec('0:42')],low:['Low battery',()=>LV.low(20)],
  event:['Next event',()=>LV.event('Weekly report','in 9 min')],watch:['Stopwatch',()=>LV.watch('0:21')],
  quiet:['Quiet time',()=>LV.quiet('Quiet while focusing')],done:['Finished',()=>LV.done('Focus session')]
};
let demoT;

/* ---------- widgets: small tiles that repaint themselves once a second, and only while you can see them ---------- */
const yearDay=d=>Math.round((new Date(d).setHours(0,0,0,0)-new Date(d.getFullYear(),0,1))/864e5)+1;
const monthLen=d=>new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
const spark=(d,label)=>{const p=d.map((v,k)=>[k/(d.length-1)*100,30-v*28]),l=p.map(([x,y],k)=>(k?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join('');return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label="${label}"><path class="area" d="${l}L100 30L0 30Z"/><path class="ln" d="${l}"/></svg>`};
const face=(d=new Date())=>{const h=(x,l,c)=>`<line class="${c}" x1="50" y1="50" x2="${(50+Math.sin(x)*l).toFixed(1)}" y2="${(50-Math.cos(x)*l).toFixed(1)}"/>`,m=d.getMinutes()+d.getSeconds()/60;
  return `<svg class="face" viewBox="0 0 100 100" role="img" aria-label="${hm(d)}"><circle cx="50" cy="50" r="48"/>${Array.from({length:12},(_,k)=>{const a=k*Math.PI/6;return `<line class="tk" x1="${50+Math.sin(a)*43}" y1="${50-Math.cos(a)*43}" x2="${50+Math.sin(a)*(k%3?39:35)}" y2="${50-Math.cos(a)*(k%3?39:35)}"/>`}).join('')}${h((d.getHours()%12+m/60)*Math.PI/6,24,'hh')}${h(m*Math.PI/30,35,'mh')}${h(d.getSeconds()*Math.PI/30,38,'sh')}<circle class="hub" cx="50" cy="50" r="3"/></svg>`};
let flipWas='';
const flipClock=()=>{const t=hm(new Date()).replace(':',''),h=`<div class="flip num" role="img" aria-label="${hm(new Date())}">${[...t].map((c,k)=>`<b${flipWas&&flipWas[k]!==c?' class="ch"':''}>${c}</b>`).join('')}</div>`;flipWas=t;return h};
const cpu=()=>{const h=P.cpuH??=Array.from({length:32},(_,k)=>.3+.18*Math.sin(k/3)+.1*Math.sin(k*1.7)),now=Math.floor(Date.now()/1e3);if(P.cpuAt!==now){P.cpuAt=now;h.push(Math.min(.95,Math.max(.06,h.at(-1)+(Math.random()-.5)*.16)));h.shift()}return h};
const rb=(act,id,icon,label,c='')=>`<button class="rb ${c?'tinted':''}" ${c?hued(c):''} data-act="${act}" data-id="${id}" aria-label="${label}" title="${label}">${i(icon)}</button>`;
const pair=(a,b)=>`<div class="tx"><b>${a}</b><small>${b}</small></div>`;
// name, how many columns, what a click opens, colour, the drawing
const TILES={
  music:['Now playing',2,'go:nook','green',()=>{const t=S.tracks[S.track];return `<img src="${t.img}" alt="">${pair(esc(t.t),esc(t.ar))}${rb('play','',S.playing?'pause':'play',S.playing?'Pause':'Play')}${rb('skip','1','skip-forward','Next')}`}],
  month:['This month',1,'go:nook','plain',()=>{const d=new Date(),n=monthLen(d);return `<div class="col">${dots(n,d.getDate(),11,`Day ${d.getDate()} of ${n}`)}<div class="cap"><span>${d.toLocaleDateString('en',{month:'long'})}</span><b class="num">${Math.round(d.getDate()/n*100)}%</b></div></div>`}],
  year:['This year',1,'go:nook','plain',()=>{const d=new Date(),n=yearDay(new Date(d.getFullYear(),11,31)),y=yearDay(d);return `<div class="col">${dots(36,Math.floor(y/n*36),12,`Day ${y} of ${n}`)}<div class="cap"><span class="num">${d.getFullYear()}</span><b class="num">${Math.round(y/n*100)}%</b></div></div>`}],
  week:['Week',2,'go:nook','blue',()=>`<div class="wk">${[-1,0,1,2,3,4,5].map(n=>{const d=dayAt(n),ev=S.events.some(e=>e.at.toDateString()===d.toDateString());return `<span class="${n?'':'now'} ${ev?'has':''}"><small>${d.toLocaleDateString('en',{weekday:'short'})}</small><b class="num">${d.getDate()}</b></span>`}).join('')}</div>`],
  events:['Coming up',2,'feat:evalert','blue',()=>{const xs=S.events.filter(e=>e.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,2),d=xs[0]?.at||new Date();return `<div class="date"><b class="num">${d.getDate()}</b><small>${d.toLocaleDateString('en',{month:'short'})}</small></div><div class="evs">${xs.map(e=>`<div><span class="name">${esc(e.name)}</span><small class="num">${dayName(e.at)===dayName(d)?'':e.at.toLocaleDateString('en',{weekday:'short'})+' '}${hm(e.at)}</small></div>`).join('')||'<small>Nothing planned</small>'}</div>`}],
  face:['Clock face',1,'feat:world','orange',()=>face()],
  time:['Time',1,'feat:world','plain',()=>`<div class="col mid"><b class="num xl">${clk()}</b><small>${new Date().toLocaleDateString('en',{weekday:'short',day:'numeric',month:'short'})}</small></div>`],
  cpu:['Processor',2,'feat:stats','teal',()=>{const h=cpu();return `<div class="over"><span class="val">${i('cpu')}Processor</span><small>sample</small><b class="num">${Math.round(h.at(-1)*100)}%</b></div>${spark(h,'Processor use, last 32 seconds')}`}],
  timer:['Timer',2,'feat:timer','orange',()=>{const t=firstTm();return t?`${dotRing(tmLeft(t)/t.len,i('hourglass'),'Time left')}<div class="tx"><b class="num xl val">${hms(Math.ceil(tmLeft(t)/1e3))}</b><small>${esc(t.name)}</small></div>${rb('tmStop',t.id,'x-bold','Stop timer')}`:`${pair('Timer','minutes')}${[5,10,25].map(m=>`<button class="rb num" data-act="tmGo" data-id="${m}" aria-label="Start a ${m} minute timer">${m}</button>`).join('')}`}],
  watch:['Stopwatch',2,'feat:timer','orange',()=>`<div class="tx"><b class="num xl">${hms(swMs()/1e3)}</b><small>Stopwatch</small></div>${swMs()?rb('swZero','','arrow-clockwise','Reset stopwatch'):''}${rb('swGo','',P.sw?.t0?'pause':'play',P.sw?.t0?'Pause stopwatch':'Start stopwatch','orange')}`],
  focus:['Focus',2,'go:focus','purple',()=>{const f=S.focus;if(f)return `${dotRing(left()/f.len,i('target'),'Time left')}<div class="tx"><b class="num xl val">${clock(left())}</b><small>${esc(f.name)}</small></div>${rb('pause','',f.paused!=null?'play':'pause',f.paused!=null?'Resume focus':'Pause focus')}${rb('finish','','check-bold','Finish focus','purple')}`;
    const w=week(),m=Math.max(1,...w.map(x=>x.n));return `<div class="tx"><b class="num xl">${w.at(-1).n}<em>min</em></b><small>Focus today</small></div><div class="colsb" role="img" aria-label="Focus minutes, last seven days">${w.map(x=>`<i style="height:${Math.max(8,x.n/m*100)}%"${x.n?'':' class="off"'}></i>`).join('')}</div>`}],
  habits:['Habits',2,'feat:habits','green',()=>habits().slice(0,4).map(h=>`<span class="hb" ${hued(h.c)} title="${esc(h.n)}">${dotRing(hVal(h)/h.goal,i(h.ic),`${esc(h.n)}: ${hVal(h)} of ${h.goal}`)}</span>`).join('')||'<small>Add a habit</small>'],
  batt:['Battery',1,'feat:power','green',()=>{const b=P.batt,p=b?b.p:82;return `<div class="col mid"><span class="row2">${battery(p)}${b?.on?i('lightning'):''}</span><b class="num">${p}%</b>${b?'':'<small>sample</small>'}</div>`}],
  flip:['Flip clock',2,'feat:world','plain',()=>flipClock()],
  rec:['Record',1,'feat:record','red',()=>`<div class="col mid">${rb('record','',P.rec?'check-bold':'record',P.rec?'Stop and save the recording':'Record the screen','red')}${P.rec?`<small class="num">${recText()}</small>`:''}</div>`],
  notes:['Note',2,'feat:notes','yellow',()=>`<span class="disc">${i('note')}</span><div class="tx"><b>Note</b><small class="two2">${esc(st('note','').trim().slice(0,90))||'Write something to keep it here'}</small></div>`],
  devs:['Devices',2,'feat:batts','green',()=>{const l=devList().filter(d=>d.on).slice(0,2);return l.map(d=>`<span class="dv">${devIcon(d)}<span class="tx"><b>${esc(d.name)}</b><small>${d.battery==null?'Connected':d.battery+'%'}${BT.list||d.id.startsWith('pad')?'':' sample'}</small></span></span>`).join('')||'<small>No devices connected</small>'}],
  vol:['Volume',2,'feat:mixer','plain',()=>`${i(st('vol',60)?'speaker-high':'speaker-slash')}<input type="range" min="0" max="100" value="${st('vol',60)}" data-rng="vol" data-unit="%" style="--p:${st('vol',60)}%" aria-label="Volume"><output class="num">${st('vol',60)}%</output>`],
  world:['World clock',2,'feat:world','plain',()=>zones().slice(0,2).map(({z,n})=>`<div class="tx"><small>${esc(n)}</small><b class="num xl">${zoneAt(z).t}</b></div>`).join('')||'<small>Add a city</small>'],
  find:['Find',2,'feat:launch','plain',()=>`${i('magnifying-glass-bold')}<small class="hint">Find apps and features</small>`],
  grab:['Capture',2,'feat:shot','plain',()=>rb('feat','shot','camera','Screenshot','blue')+rb('feat','ocr','scan','Copy text from the screen','green')+rb('feat','color','eyedropper','Pick a colour','purple')+rb('feat','voice','microphone','Voice transcription','orange')],
  trip:['Trip',2,'feat:trips','teal',()=>{const t=myTrip();return t&&t.t1>Date.now()?`<div class="col"><div class="cap"><b>${esc(t.a)}</b><span class="val num">${Date.now()<t.t0?'leaves in ':''}${ago2(tripMsLeft(t))}</span><b>${esc(t.b)}</b></div><span class="route"><i style="width:${tripAt(t)*100}%"></i><b style="left:${tripAt(t)*100}%">${i(TRIPIC[t.m])}</b></span><div class="cap"><small class="num">${hm(new Date(t.t0))}</small><small class="num">${hm(new Date(t.t1))}</small></div></div>`:`<span class="disc">${i('airplane-tilt')}</span>${pair('No trip','Add one to follow it here')}`}]
};
const hiddenTiles=()=>{if(P.tileOff)return P.tileOff;const x=load('tiles',['trip']);return P.tileOff=Array.isArray(x)?x.filter(k=>Object.hasOwn(TILES,k)):['trip']};
const liveTile=k=>{const [n,w,to,c,html]=TILES[k],[act,id]=to.split(':'),off=hiddenTiles().includes(k),ed=P.tedit;
  return `<section class="tile t-${k} ${w>1?'w2':''} ${ed?'ed':''} ${ed&&off?'off':''}" ${hued(c)} aria-label="${n}"><button class="cover" data-act="${ed?'tileFlip':act}" data-id="${ed?k:id}" aria-label="${ed?(off?'Show ':'Hide ')+n:'Open '+n}" ${ed?`aria-pressed="${!off}"`:''}></button><div class="in" data-tile="${k}" ${ed?'inert':''}>${html()}</div>${ed?`<span class="mark">${i(off?'plus-bold':'check-bold')}</span>`:''}</section>`};
FV.board=()=>tabs()+`<div class="board">${Object.keys(TILES).filter(k=>P.tedit||!hiddenTiles().includes(k)).map(liveTile).join('')||'<p>Every widget is hidden. Press Edit to bring some back.</p>'}</div>`;
// a tile under the pointer's press keeps its buttons, and keyboard focus survives the repaint
function livePaint(){
  for(const n of body.querySelectorAll('[data-tile]')){
    if(n.matches(':active')||n.closest('.peek'))continue;const h=TILES[n.dataset.tile][4](),a=document.activeElement,had=n.contains(a);
    if(n.was===h||had&&a.type==='range')continue;n.was=h;n.innerHTML=h;
    if(had)n.querySelector(`[data-act="${a.dataset.act}"]`)?.focus({preventScroll:true});
  }
  const set=(s,t)=>{const n=body.querySelector(s);if(n&&n.textContent!==t)n.textContent=t};
  if(S.view!=='closed'||P.demo)return;
  if(P.rec)set('.lva [data-rec]',recText());
  const t=firstTm(),c=t&&body.querySelector('.lva [data-tm]')&&body.querySelector('.lva circle+circle');if(c)c.style.strokeDashoffset=100-tmLeft(t)/t.len*100;
  const r=tripSoon();if(r){set('.lva [data-trip]',ago2(tripMsLeft(r)));const x=tripAt(r)*100+'%',w=body.querySelector('.lva .route');if(w){w.firstChild.style.width=x;w.lastChild.style.left=x}}
}

/* ---------- habits ---------- */
const HABIT0=[['Drink water',8,'glasses','blue','drop'],['Walk',8000,'steps','green','sneaker-move'],['Sleep',8,'hours','purple','moon'],['Mindful',10,'min','teal','flower-lotus']];
const stepOf=g=>g>=1000?500:g>60?10:g>20?5:1;
const HUE_LIST=['blue','green','purple','teal','orange','red','pink','yellow'];
const cleanHabits=x=>Array.isArray(x)?x.filter(h=>h&&typeof h.n==='string'&&h.goal>0&&Number.isFinite(h.goal)&&HUE_LIST.includes(h.c)&&/^[a-z-]+$/.test(h.ic)&&h.log&&typeof h.log==='object').map((h,k)=>({...h,id:k,u:String(h.u??'')})):null;
const habits=()=>P.hab??=cleanHabits(load('habits',null))||HABIT0.map(([n,goal,u,c,ic],id)=>({id,n,goal,u,c,ic,log:{}}));
const hVal=(h,d=new Date())=>{const v=+h.log[dayKey(d)];return v>0?v:0};
const cnt=n=>Number(n).toLocaleString('en',{maximumFractionDigits:n<100?1:0});
const hStats=h=>{const ds=Object.keys(h.log).filter(k=>h.log[k]>0).sort(),full=ds.filter(k=>h.log[k]>=h.goal),sum=ds.reduce((a,k)=>a+h.log[k],0),span=ds.length?Math.round((dayAt(0)-new Date(ds[0]+'T00:00'))/864e5)+1:0;return {full:full.length,rate:span?Math.round(full.length/span*100):0,sum,avg:span?Math.round(sum/span*10)/10:0,run:streak(Object.fromEntries(full.map(k=>[k,1])))}};
const hDay=(h,d,txt)=>{const v=hVal(h,d),ok=v>=h.goal;return `<span class="hd ${ok?'ok':''}">${dotRing(v/h.goal,i(h.ic),`${txt}: ${cnt(v)} of ${cnt(h.goal)}`)}</span>`};
function habitCard(h){
  const v=hVal(h),ok=v>=h.goal;
  return `<article class="hc" ${deepHue(h.c)}><button class="cover" data-act="habOpen" data-id="${h.id}" aria-label="Open ${esc(h.n)}"></button><div class="hh"><div><b class="num">${cnt(v)}</b><small>of ${cnt(h.goal)} ${esc(h.u)}</small></div>${rb('habAdd',h.id,ok?'check-bold':'plus-bold',`Add ${stepOf(h.goal)} ${esc(h.u)} to ${esc(h.n)}`)}</div>
    <div class="hs">${[-3,-2,-1,0].map(n=>{const d=dayAt(n);return `<div${n?'':' class="now"'}><small>${d.toLocaleDateString('en',{weekday:'short'})}</small>${hDay(h,d,d.toLocaleDateString('en',{weekday:'long'}))}</div>`}).join('')}</div><p class="name">${esc(h.n)}</p></article>`}
function habitPage(h){
  const s=hStats(h),now=new Date(),first=(new Date(now.getFullYear(),now.getMonth(),1).getDay()+6)%7,row=(ic,a,b)=>`<div><span class="disc">${i(ic)}</span><div class="tx"><b class="num">${a}</b><small>${b}</small></div></div>`;
  return `<div class="hp" ${deepHue(h.c)}><div class="hl">${row('check-bold',`${s.full} ${s.full===1?'day':'days'}`,'Goal reached')}${row('fire',`${s.run} ${s.run===1?'day':'days'}`,'In a row')}${row('percent',s.rate+'%','Completion rate')}${row('chart-bar',`${cnt(s.avg)} ${esc(h.u)}`,'Average a day')}</div>
    <div class="hm"><b>${esc(h.n)} in ${now.toLocaleDateString('en',{month:'long'})}</b><div class="hg">${'MTWTFSS'.split('').map(x=>`<small>${x}</small>`).join('')}${'<i></i>'.repeat(first)}${Array.from({length:monthLen(now)},(_,k)=>{const d=new Date(now.getFullYear(),now.getMonth(),k+1);return hVal(h,d)?hDay(h,d,d.toLocaleDateString('en',{day:'numeric',month:'long'})):`<span class="num${k+1===now.getDate()?' today':''}">${k+1}</span>`}).join('')}</div></div></div>`
    +wrap(main('habAdd',h.id,`Add ${cnt(stepOf(h.goal))} ${esc(h.u)}`),chip('habLess',h.id,'Take one back'),chip('habOpen','','All habits'),chip('habDel',h.id,'Delete habit'))}

F.push(...[
  ['habits','Habits','flower-lotus','Extras','works','Count what matters each day. You add it yourself, and it stays on this PC.',()=>{const h=habits().find(x=>x.id===P.habAt);return h?habitPage(h):`<div class="hcs">${habits().map(habitCard).join('')}</div><form class="wrap" data-form="habit"><input class="field" name="v" placeholder="Read 20 min" aria-label="New habit with its daily goal" autocomplete="off"><button class="chip go">Add habit</button></form>`}],
  ['trips','Trips','airplane-tilt','Extras','works','Type in a journey and follow it in the notch, from three hours before you leave.',()=>{const t=myTrip(),m=st('tripm','Flight');return (t?`<section class="tile tripc" ${hued('teal')}><div class="in" data-tile="trip">${TILES.trip[4]()}</div></section>`:'')
    +pick('tripm',Object.keys(TRIPIC),'Flight')+`<form class="tf" data-form="trip"><label>From<input class="field" name="v" maxlength="24" placeholder="${m==='Flight'?'SFO':'Home'}" autocomplete="off" required></label><label>To<input class="field" name="b" maxlength="24" placeholder="${m==='Flight'?'YEG':'Office'}" autocomplete="off" required></label><label>Leaves<input class="field" type="time" name="t0" required></label><label>Arrives<input class="field" type="time" name="t1" required></label><button class="chip go">Follow trip</button></form>`
    +(t?wrap(chip('tripNone','','Remove trip')):'<p>Use your own clock for both times. Delays are not looked up, because SuperDock stays offline.</p>')}],
  ['live','Live activities','cards','Extras','works','What the closed notch shows while something is going on. Press one to see it in the notch.',()=>`<div class="lvs">${Object.entries(LIVE).map(([k,[n,f]])=>{const [c,inner]=f();return `<button class="closed lva lvp" ${hued(c)} data-act="liveTry" data-id="${k}" aria-label="Show ${n} in the notch">${inner.replace(/ data-(tm|sw|soon|rec|trip)(?=>)/g,'')}</button>`}).join('')}</div>`
    +line('Timers','',toggle('lv.timer','Show timers in the notch',true))+line('Stopwatch','',toggle('lv.watch','Show the stopwatch in the notch',true))+line('Trips','',toggle('lv.trip','Show trips in the notch',true))+line('Event countdown','',toggle('eva','Show the event countdown',true))+'<p>A screen recording always shows, so you never forget it is on.</p>']
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));

/* ---------- desktop cards in the same drawings ---------- */
Object.assign(DW,{
  Face:['Clock face',()=>face()],
  Year:['This year',()=>TILES.year[4]()],
  Habits:['Habits',()=>`<b>Habits</b><div class="dwh">${TILES.habits[4]()}</div>`]
});
appOf('dwidgets').desc='Small cards on your desktop. Drag them where you like. The Widgets tab has many more.';

/* ---------- actions ---------- */
const saveHabits=()=>save('habits',habits());
const habAt=(id,f)=>{const h=habits().find(x=>x.id==id);if(h){f(h);saveHabits()}render()};
Object.assign(FA,{
  tileEdit:()=>{P.tedit=!P.tedit;render()},
  tileFlip:k=>{const x=hiddenTiles();P.tileOff=x.includes(k)?x.filter(y=>y!==k):[...x,k];save('tiles',P.tileOff);render()},
  liveTry:k=>{S.hud=null;P.demo=k;go('closed');clearTimeout(demoT);demoT=setTimeout(()=>{P.demo=null;if(S.view==='closed')render(true)},5000)},
  habAdd:id=>habAt(id,h=>{h.log[dayKey(new Date())]=hVal(h)+stepOf(h.goal)}),
  habLess:id=>habAt(id,h=>{h.log[dayKey(new Date())]=Math.max(0,hVal(h)-stepOf(h.goal))}),
  habOpen:id=>{P.habAt=id===''?null:+id;render()},
  habDel:id=>{const x=habits(),at=x.findIndex(h=>h.id==id);if(at<0)return;P.habGone=[at,x.splice(at,1)[0]];P.habAt=null;saveHabits();status('Habit deleted')},
  habBack:()=>{const [at,h]=P.habGone;habits().splice(at,0,h);P.habGone=null;saveHabits();render()},
  tripNone:()=>{P.trip=null;save('trip',null);render()}
});
{ const b=appOf('habits').body;appOf('habits').body=()=>b()+(P.habGone&&P.habAt==null?wrap(chip('habBack','',`Bring back ${esc(P.habGone[1].n)}`)):'') }
Object.assign(FORM,{
  habit(v){const m=v.match(/^(.+?)\s+(\d{1,6})\s*([^\d]*)$/);if(!m||!+m[2])return status('End with a daily goal, such as Read 20 min');const x=habits();x.push({id:Math.max(-1,...x.map(h=>h.id))+1,n:m[1].slice(0,40),goal:+m[2],u:m[3].trim().slice(0,12)||'times',c:HUE_LIST[x.length%HUE_LIST.length],ic:'target',log:{}});saveHabits();render()},
  trip(v,f){const at=n=>f.elements[n].value.split(':').map(Number),b=f.elements.b.value.trim();if(!v||!b)return status('Fill in both places');
    let t0=+dayAt(0,...at('t0')),t1=+dayAt(0,...at('t1'));if(t1===t0)return status('The two times are the same');if(t1<t0)t1=+dayAt(1,...at('t1'));
    const now=Date.now(),back=[+dayAt(-1,...at('t0')),+dayAt(0,...at('t1'))];
    if(back[1]>now&&back[0]<now&&back[1]-back[0]<864e5&&t0>now)[t0,t1]=back; // left yesterday evening and not there yet
    else if(t1<=now){t0=+dayAt(1,...at('t0'));t1+=864e5}
    P.trip={a:v,b,t0,t1,m:st('tripm','Flight')};save('trip',P.trip);status('Following your trip')}
});

function initLive(){
  setInterval(()=>{livePaint();const t=myTrip();if(t&&Date.now()>=t.t1){P.trip=null;save('trip',null);note('flag','Arrived in '+t.b)}},1000);
}

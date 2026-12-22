/* SuperDock prototype: the offline features found in the Notchy research, rebuilt for Windows. Loaded after devices.js. */
const save=(k,v)=>{try{localStorage.setItem('superdock.'+k,JSON.stringify(v))}catch{}};
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('superdock.'+k))??d}catch{return d}};
const hms=s=>(s>=3600?Math.floor(s/3600)+':'+pad(Math.floor(s/60)%60):Math.floor(s/60))+':'+pad(Math.floor(s%60));
const typingIn=()=>!!document.activeElement?.matches?.('input:not([type=checkbox],[type=range]),textarea,select');
const calm=()=>motionOf(LOOK)!=='on';
const clk=(d=new Date())=>{const f=st('clk','24 hour'),t=f==='12 hour'?`${d.getHours()%12||12}:${pad(d.getMinutes())} ${d.getHours()<12?'AM':'PM'}`:hm(d);return f==='With seconds'?t+':'+pad(d.getSeconds()):t};
// a popup that never closes a panel somebody is using
const note=(icon,t,p=null,ms=5000)=>{S.hud=[icon,esc(t),p];clearTimeout(hudT);hudT=setTimeout(()=>{S.hud=null;if(S.view==='closed')render(true)},ms);if(S.view==='closed')render(true);else{const s=$('.stat');if(s)s.textContent=t}};
const beep=()=>{if(!on_('bell'))return;audio??=new AudioContext();audio.resume();const t=audio.currentTime;for(const [k,f] of [[0,660],[.18,880]]){const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.setValueAtTime(.001,t+k);g.gain.exponentialRampToValueAtTime(.16,t+k+.02);g.gain.exponentialRampToValueAtTime(.001,t+k+.4);o.connect(g).connect(audio.destination);o.start(t+k);o.stop(t+k+.42)}};
const bars=(d,fmt,cap)=>{const max=Math.max(1,...d.map(x=>x.n));return `<figure class="days" aria-label="${cap}"><div>${d.map(x=>`<button class="day1" data-tip="${x.day}: ${fmt(x.n)}" aria-label="${x.day}: ${fmt(x.n)}"><i style="height:${x.n?Math.max(3,x.n/max*100):0}%"></i></button>`).join('')}</div><figcaption><span>${d[0].day}</span><output>${cap}</output><span>${d.at(-1).day}</span></figcaption></figure>`};
const part=(n,txt,f)=>`<div class="lim"><b>${n}</b><span class="num">${txt}</span><div class="track"><i style="transform:scaleX(${f})"></i></div></div>`;
const later='<p>These start working in the desktop app.</p>';

/* ---------- Pomodoro ---------- */
const dayKey=d=>d.toLocaleDateString('sv');
const focusLog=()=>P.flog??=load('focus',{});
function logFocus(f){const m=Math.round((f.len-left())/6e4);if(m<1)return;const l=focusLog(),k=dayKey(new Date());l[k]=(l[k]||0)+m;save('focus',l)}
const week=()=>[6,5,4,3,2,1,0].map(n=>{const d=dayAt(-n);return {day:n?d.toLocaleDateString('en',{weekday:'short'}):'Today',n:focusLog()[dayKey(d)]||0}});
function streak(l=focusLog()){let n=0,d=0;if(!l[dayKey(dayAt(0))])d=1;while(l[dayKey(dayAt(-d))]){n++;d++}return n}
const pomoNext=({phase,n},rounds)=>phase!=='Focus'?{phase:'Focus',n:phase==='Long break'?1:n+1}:{phase:n>=rounds?'Long break':'Short break',n};
const pomoLen=p=>st({Focus:'pf','Short break':'ps','Long break':'pl'}[p],{Focus:25,'Short break':5,'Long break':15}[p])*6e4;
const pomoGo=p=>{startFocus(p.phase==='Focus'?`Focus, round ${p.n}`:p.phase,pomoLen(p.phase));S.focus.pomo=p;P.pomo=null;render(true)};
// called from roundDone for every finished session
function plusRound(f){
  if(!f.rest&&(!f.pomo||f.pomo.phase==='Focus'))logFocus(f);
  if(!f.pomo)return false;
  const p=P.pomo=pomoNext(f.pomo,st('pr',4));beep();
  if(on_('pauto','Off'))setTimeout(()=>{if(P.pomo===p&&!S.focus){S.done=null;pomoGo(p)}},1500);
  return true;
}

/* ---------- stopwatch and timers ---------- */
const sw=()=>P.sw??={acc:0,t0:0,laps:[]}, swMs=()=>{const s=sw();return s.acc+(s.t0?Date.now()-s.t0:0)}, swText=()=>{const m=swMs();return hms(m/1e3)+'.'+Math.floor(m/100)%10};
const tms=()=>P.tms??=[], tmLeft=t=>Math.max(0,t.end-Date.now()), firstTm=()=>[...tms()].sort((a,b)=>a.end-b.end)[0];
let swT;
const swTick=()=>{const n=body.querySelector('.res [data-sw]');if(n)n.textContent=swText()};
const soonEv=()=>S.events.filter(e=>on_('eva')&&e.at>Date.now()&&e.at-Date.now()<=st('evl',10)*6e4).sort((a,b)=>a.at-b.at)[0];
const soonText=e=>`in ${Math.ceil((e.at-Date.now())/6e4)} min`;

/* ---------- focus sounds, made on this PC ---------- */
const NZ={Rain:['highpass',900],'Brown noise':['lowpass',500],Wind:['bandpass',450],Waves:['lowpass',900]};
let nz=null;
const nzStop=()=>{if(!nz)return;for(const n of nz.all)n.stop();nz=null};
function nzStart(kind){
  nzStop();audio??=new AudioContext();audio.resume();const sr=audio.sampleRate,n=sr*5,m=sr/10|0,buf=audio.createBuffer(1,n,sr),d=buf.getChannelData(0);let v=0;
  for(let k=0;k<n;k++){const w=Math.random()*2-1;v=(v+.02*w)/1.02;d[k]=kind==='Brown noise'?v*3.5:w*.35}
  for(let k=0;k<m;k++)d[n-m+k]=d[n-m+k]*(1-k/m)+d[k]*k/m; // blend the end into the start, or the loop clicks
  const s=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain(),out=audio.createGain(),all=[s];s.buffer=buf;s.loop=true;s.loopStart=m/sr;s.loopEnd=n/sr;[f.type,f.frequency.value]=NZ[kind];out.gain.value=st('nzv',40)/100;
  const sway=(hz,by,to)=>{const o=audio.createOscillator(),a=audio.createGain();o.frequency.value=hz;a.gain.value=by;o.connect(a).connect(to);o.start();all.push(o)};
  if(kind==='Wind')sway(.13,250,f.frequency);if(kind==='Waves'){g.gain.value=.55;sway(.1,.4,g.gain)}
  s.connect(f).connect(g).connect(out).connect(audio.destination);s.start();nz={kind,all,out};
}
const nzWant=()=>P.nz&&(!on_('nzf','Off')||S.focus&&S.focus.paused==null)?P.nz:null;
const nzSync=()=>{const k=nzWant();if(k!==(nz?.kind||null))k?nzStart(k):nzStop()};

/* ---------- world clock ---------- */
const CITY={'san francisco':'America/Los_Angeles',delhi:'Asia/Kolkata',mumbai:'Asia/Kolkata',bengaluru:'Asia/Kolkata',india:'Asia/Kolkata',beijing:'Asia/Shanghai',uk:'Europe/London',boston:'America/New_York',washington:'America/New_York',seattle:'America/Los_Angeles',utc:'UTC'};
const titled=t=>t.replace(/(^|\s)(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
function findZone(q){q=q.trim().toLowerCase();if(!q)return null;if(Object.hasOwn(CITY,q))return {z:CITY[q],n:q.length<4?q.toUpperCase():titled(q)};
  const u=q.replace(/\s+/g,'_'),xs=Intl.supportedValuesOf('timeZone'),last=x=>x.toLowerCase().split('/').pop(),z=xs.find(x=>last(x)===u)||xs.find(x=>last(x).startsWith(u));return z?{z,n:z.split('/').pop().replace(/_/g,' ')}:null}
const zones=()=>P.zones??=[{z:'Europe/London',n:'London'},{z:'America/New_York',n:'New York'},{z:'Asia/Tokyo',n:'Tokyo'}];
function zoneAt(z,d=new Date()){const t=new Date(d.toLocaleString('en-US',{timeZone:z})),mins=Math.round((t-new Date(d.toLocaleString('en-US')))/6e4),days=Math.round((new Date(t).setHours(0,0,0,0)-new Date(d).setHours(0,0,0,0))/864e5);
  return {t:hm(t),off:mins?`${+(Math.abs(mins)/60).toFixed(2)} h ${mins>0?'ahead':'behind'}`:'same time',day:days>0?'tomorrow':days<0?'yesterday':''}}
OUT.world=()=>{const d=new Date(Date.now()+st('wshift',0)*36e5);return `<div class="zones"><div><small>Here</small><b class="num">${hm(d)}</b><small>${st('wshift',0)?'shifted':'now'}</small></div>${zones().map(({z,n},k)=>{const x=zoneAt(z,d);return `<div><small>${esc(n)}</small><b class="num">${x.t}</b><small>${[x.off,x.day].filter(Boolean).join(', ')}</small>${chip('zoneDel',k,'Remove')}</div>`}).join('')}</div>`};
OUT.cities=()=>zones().slice(0,3).map(({z,n})=>`<div><span>${esc(n)}</span><b class="num">${zoneAt(z).t}</b></div>`).join('')||'<p>Add a city in World clock</p>';

/* ---------- snippets ---------- */
const snips=()=>P.snips??=load('snips',[{k:';date',t:'{date}'},{k:';mail',t:'Hello,\n\nThank you for your message. '}]);
const fillSnip=t=>t.replace(/\{(date|time|clip)\}/g,(m,k)=>k==='date'?new Date().toLocaleDateString():k==='time'?hm(new Date()):textClips()[0]?.text||'');
function expand(n){const at=n.selectionStart;if(at==null)return;const s=snips().find(s=>n.value.slice(0,at).endsWith(s.k));if(!s)return;
  n.setRangeText(fillSnip(s.t),at-s.k.length,at,'end');n.dispatchEvent(new Event('input',{bubbles:true}))}

/* ---------- launcher extras: tips, units, time zones, emoji ---------- */
const UNIT={mm:['l',.001],cm:['l',.01],m:['l',1],km:['l',1e3],in:['l',.0254],inch:['l',.0254],inches:['l',.0254],ft:['l',.3048],feet:['l',.3048],yd:['l',.9144],mi:['l',1609.344],miles:['l',1609.344],g:['w',1],kg:['w',1e3],oz:['w',28.349523125],lb:['w',453.59237],lbs:['w',453.59237],ml:['v',1],l:['v',1e3],cup:['v',236.5882365],cups:['v',236.5882365],mb:['b',1],gb:['b',1e3],tb:['b',1e6],min:['t',60],h:['t',3600],hours:['t',3600],days:['t',86400]};
function convertUnit(v,a,b){[a,b]=[a,b].map(x=>x.toLowerCase().replace('°','').replace(/^celsius$/,'c').replace(/^fahrenheit$/,'f'));
  if(a==='c'&&b==='f')return v*9/5+32;if(a==='f'&&b==='c')return (v-32)*5/9;const x=Object.hasOwn(UNIT,a)&&UNIT[a],y=Object.hasOwn(UNIT,b)&&UNIT[b];return x&&y&&x[0]===y[0]?v*x[1]/y[1]:null}
const FACE='😀 smile happy,😂 laugh joy,😍 love eyes,😎 cool,🤔 think,😴 sleep,😭 cry,😡 angry,🥳 party,👍 yes thumbs up,👎 no thumbs down,👏 clap,🙏 thanks please,💪 strong,👀 look eyes,🔥 fire,✨ sparkle,🎉 celebrate party,💯 hundred,✅ check done,❌ cross no,⚡ fast bolt,💡 idea,📌 pin,📅 calendar,🚀 rocket launch,🌍 earth world,☕ coffee,🍕 pizza,🎧 headphones music,🏆 trophy win,💙 blue heart love'.split(',').map(x=>[x.slice(0,x.indexOf(' ')),x.slice(x.indexOf(' ')+1)]);
function quick(q){let m;const ans=(v,s)=>line(esc(v),s,chip('copyT',v,'Copy'));
  if(q[0]===':'){const k=q.slice(1).toLowerCase(),xs=FACE.filter(x=>x[1].includes(k));return xs.length?wrap(...xs.map(x=>chip('copyT',x[0],`${x[0]} ${x[1].split(' ')[0]}`))):'<p>No emoji matches</p>'}
  if(m=q.match(/^tip\s+(\d+(?:\.\d+)?)\s*%?\s+(?:on|of)\s+(\d+(?:\.\d+)?)$/i)){const t=m[1]*m[2]/100;return ans(t.toFixed(2),'Tip')+ans((+m[2]+t).toFixed(2),'Total')}
  if(m=q.match(/^(?:time\s+)?in\s+(.+)$/i)){const z=findZone(m[1]);if(z){const x=zoneAt(z.z);return ans(x.t,esc([z.n,x.off,x.day].filter(Boolean).join(', ')))}}
  if(m=q.match(/^(-?\d+(?:\.\d+)?)\s*([a-z°]+)\s+(?:to|in)\s+([a-z°]+)$/i)){const r=convertUnit(+m[1],m[2],m[3]);if(r!=null)return ans(String(+r.toPrecision(7))+' '+m[3],esc(m[1]+' '+m[2]))}
  if(m=q.match(/^(?:free )?port\s+(\d{1,5})$/i))return line('Port '+m[1],'node.exe is using it (sample)',say('Free this port','The program would be closed after you confirm (sample)'));
  return ''}
const launchBase=OUT.launch;
OUT.launch=()=>{const q=st('launch','').trim(),a=quick(q);if(a)return a;const l=q.toLowerCase(),r=launchBase(),x=l?[...SYS.filter(s=>s[2].toLowerCase().includes(l)).map(s=>chip('sysDo',s[0],s[2])),...snips().filter(s=>s.k.toLowerCase().includes(l)).map(s=>chip('copyT',fillSnip(s.t),'Copy '+esc(s.k)))]:[];return x.length?(r.includes('Nothing found')?'':r)+wrap(...x):r};

/* ---------- links and clipboard rules ---------- */
const TRACK=/^(utm_\w+|fbclid|gclid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|yclid|vero_id|ref_src|s_cid)$/i;
function cleanUrl(u){let x;try{x=new URL(u)}catch{return u}const bad=[...x.searchParams.keys()].filter(k=>TRACK.test(k)||k==='si'&&/(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/.test(x.hostname));if(!bad.length)return u;for(const k of bad)x.searchParams.delete(k);return x.href}
const cleanLinks=t=>t.replace(/https?:\/\/[^\s<>"]+/g,cleanUrl);
TXT['Remove link tracking']=cleanLinks;
const tidyClip=t=>on_('cclean')?cleanLinks(t):t;
const AGE={Never:0,'1 hour':36e5,'1 day':864e5,'1 week':6048e5};
const expire=(xs,age)=>age?xs.filter(x=>x.pin||Date.now()-x.at<age):xs;
CK.Rules=()=>line('Remove tracking from links','such as utm and fbclid',toggle('cclean','Remove tracking from links',true))+line('Click sound when a clip is saved','',toggle('csnd','Click sound when a clip is saved',false))+`<p>Clear clips after. Favourites stay.</p>`+pick('cage',Object.keys(AGE),'Never')+range('cmax','Keep at most',100,500,'',10);

/* ---------- notes ---------- */
function noteHtml(t){const inl=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/(^|\W)\*([^*]+)\*/g,'$1<em>$2</em>');
  return t.split('\n').map((l,n)=>{let m;if(m=l.match(/^\s*- \[([ x])\] ?(.*)/i)){const d=m[1]!==' ';return `<label class="todo"><input type="checkbox" data-todo="${n}" ${d?'checked':''}><span>${d?`<s>${inl(m[2])}</s>`:inl(m[2])}</span></label>`}
    if(m=l.match(/^#{1,3} (.*)/))return `<h3>${inl(m[1])}</h3>`;if(m=l.match(/^\s*[-*] (.*)/))return `<p class="li">${inl(m[1])}</p>`;return l.trim()?`<p>${inl(l)}</p>`:''}).join('')}

/* ---------- popups from links ---------- */
function readLink(u){const m=String(u).trim().match(/^superdock:\/\/(show|progress)\/?\?(.*)$/i);if(!m)return null;const q=new URLSearchParams(m[2]),g=(k,n)=>(q.get(k)||'').replace(/\s+/g,' ').trim().slice(0,n),num=(k,d,a,b)=>{const v=parseFloat(q.get(k));return Number.isFinite(v)?Math.min(b,Math.max(a,v)):d};
  const title=g('title',120);if(!title)return null;return m[1].toLowerCase()==='show'?{title,text:g('message',300),ms:num('seconds',5,1,10)*1e3}:{title,pct:Math.round(num('percent',0,0,100)),ms:8e3}}

/* ---------- pictures pinned over everything ---------- */
const pinf=()=>P.pinf??=[];
const pinDraw=()=>{for(const p of pinf())el('pin'+p.id,true,`<img src="${esc(p.src)}" alt="Pinned picture" style="width:${p.w}px"><div class="pc">${btn('pinBy',p.id+'=-60','minus-bold','Smaller')}${btn('pinBy',p.id+'=60','plus-bold','Bigger')}${btn('pinOff',p.id,'x-bold','Close pinned picture')}</div>`,'float pinf')};

/* ---------- window watch ---------- */
const AREA={Whole:[0,0,1,1],Top:[0,0,1,.5],Bottom:[0,.5,1,.5],Middle:[.25,.25,.5,.5]};
const diffOf=(a,b)=>{let s=0;for(let k=0;k<a.length;k+=4)s+=Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2]);return s/(a.length/4*3)};
let ww=null;
const wwStop=()=>{if(!ww)return;clearInterval(ww.t);ww.s.getTracks().forEach(t=>t.stop());ww=null;P.ww=null};
function wwLook(){const area=st('wwa','Whole'),[x,y,w,h]=AREA[area],v=ww.v;if(!v.videoWidth)return;const c=ww.c??=new OffscreenCanvas(96,54),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(v,x*v.videoWidth,y*v.videoHeight,w*v.videoWidth,h*v.videoHeight,0,0,96,54);
  const d=g.getImageData(0,0,96,54).data;if(ww.last&&ww.area===area&&diffOf(ww.last,d)>{High:.4,Medium:1.5,Low:6}[st('wws','Medium')]){P.ww.hits=[hm(new Date()),...P.ww.hits].slice(0,5);note('eye','The window you are watching changed');beep();if(S.view==='feat'&&S.feat==='winwatch')render()}
  ww.last=d;ww.area=area}

/* ---------- desktop widgets ---------- */
const DW={
  Clock:['Clock',()=>`<b class="huge num">${hm(new Date())}</b><small>${new Date().toLocaleDateString('en',{weekday:'long',day:'numeric',month:'long'})}</small>`],
  Month:['Calendar',()=>{const d=new Date(),first=(new Date(d.getFullYear(),d.getMonth(),1).getDay()+6)%7,n=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return `<b>${d.toLocaleDateString('en',{month:'long'})}</b><div class="mon num">${'MTWTFSS'.split('').map(x=>`<small>${x}</small>`).join('')}${'<i></i>'.repeat(first)}${Array.from({length:n},(_,k)=>`<span${k+1===d.getDate()?' class="now"':''}>${k+1}</span>`).join('')}</div>`}],
  Photo:['Photo',()=>`<img src="${esc(S.clips.find(x=>x.type==='image')?.src||PIC+'Theme1/img1.jpg')}" alt="Latest picture from Clips">`],
  Note:['Note',()=>`<b>Note</b><p>${esc(st('note','').slice(0,180))||'Your note from Notes shows here.'}</p>`],
  Battery:['Battery',()=>`<b class="huge num">${P.batt?P.batt.p:82}%</b><small>${P.batt?P.batt.on?'Plugged in':'On battery':'Sample'}</small>`],
  Event:['Next event',()=>{const e=nextEv();return `<b>${e?esc(e.name):'Nothing planned'}</b><small>${e?`${dayName(e.at)}, ${hm(e.at)}`:'Add an event in the Nook'}</small>`}],
  Focus:['Focus today',()=>`<b class="huge num">${focusLog()[dayKey(new Date())]||0} min</b><small>${streak()} day streak</small>`]
};
const dwOn=k=>!!P.dw?.[k], dwPaint=()=>{for(const k in DW)el('dw'+k,dwOn(k),dwOn(k)?DW[k][1]():null,'float dw')};

/* ---------- reminders ---------- */
const brs=()=>P.brs??=[{t:'Look away for 20 seconds',m:20},{t:'Stand up and stretch',m:45},{t:'Drink some water',m:60}];
const evShow=(e,test)=>{const mins=Math.max(0,Math.ceil((e.at-Date.now())/6e4)),when=mins?`in ${mins} min`:'now';beep();
  if(st('evs','Notch popup')==='Full screen'){go('closed');P.evf=e;el('evfull',true,`<b>${esc(e.name)}</b><p>Starts ${when}, at ${hm(new Date(e.at))}${test?' (sample)':''}</p><div class="wrap">${chip('evBye','','Dismiss')}${main('evBye','5','Remind me in 5 min')}</div>`)}else{if(test)go('closed');note('calendar-check',`${e.name} starts ${when}${test?' (sample)':''}`)}};

/* ---------- pointer effects ---------- */
const PTR=[['ripple','Ring on every click'],['halo','Circle around the pointer'],['trail','Trail behind the pointer'],['spot','Spotlight, dims the rest'],['ptrhide','Hide the pointer when it rests']];
const PCOL={Blue:'#3b8cff',Yellow:'#ffd60a',Red:'#ff5a52',Green:'#4cc38a',White:'#ffffff'};
let ptrT,trailAt=0;
const puff=(x,y,cls,from,to,ms)=>{const n=document.createElement('i');n.className='fxp '+cls;n.style.cssText=`left:${x}px;top:${y}px;--pc:${PCOL[st('pcol','Blue')]}`;layer.append(n);n.animate([from,to],{duration:ms,easing:'cubic-bezier(.22,1,.36,1)'}).finished.then(()=>n.remove(),()=>n.remove())};
const ptrSync=()=>{el('phalo',P.halo,'');el('pspot',P.spot,'');if(!P.ptrhide)document.documentElement.classList.remove('nocur')};

/* ---------- keys on screen ---------- */
const KNAME={' ':'Space',ArrowLeft:'Left',ArrowRight:'Right',ArrowUp:'Up',ArrowDown:'Down',Escape:'Esc'};
let kT;
function showKey(e){
  if(!P.kshow||e.repeat||e.target.matches?.('input[type=password]')||['Control','Shift','Alt','Meta'].includes(e.key))return;
  const m=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.metaKey&&'Win',e.shiftKey&&'Shift'].filter(Boolean);if(on_('konly')&&!m.some(x=>x!=='Shift')&&e.key.length===1)return;
  el('kshow',true,[...m,KNAME[e.key]||(e.key.length===1?e.key.toUpperCase():e.key)].map(k=>`<kbd>${esc(k)}</kbd>`).join(''));clearTimeout(kT);kT=setTimeout(()=>el('kshow',false),1600)}

/* ---------- pet ---------- */
const PETICON={Cat:'cat',Dog:'dog',Rabbit:'rabbit',Bird:'bird',Cow:'cow'}, pet=()=>st('petk','Cat');
const petMove=()=>{const n=$('#pet');if(n)n.style.animationPlayState=S.focus&&S.focus.paused==null?'paused':''};
function pawNext(){const g=P.paw;if(!g)return;if(Date.now()>g.end){P.paw=null;el('paw',false);P.pawBest=Math.max(st('pawBest',0),g.n);return note(PETICON[pet()],`You caught ${g.n}. Best ${P.pawBest}`)}
  const n=el('paw',true,`<button data-act="pawHit" aria-label="Catch the ${pet().toLowerCase()}, ${g.n} so far">${i(PETICON[pet()])}</button>`);n.style.left=10+Math.random()*75+'%';n.style.top=30+Math.random()*45+'%'}

const EQS={Flat:[0,0,0],Bass:[7,0,1],Voice:[-4,6,2],Night:[-6,2,-3]};
const NETS={
  'Wi-Fi':()=>part('Signal','Strong',.82)+line('Network','Home, 5 GHz')+line('Link speed','866 Mbps')+line('Password',P.wpw?'sunny-harbour-42 (sample)':'hidden',chip('tog','wpw',P.wpw?'Hide':'Show')),
  'Data used':()=>bars([['Mon',2.1],['Tue',3.4],['Wed',1.2],['Thu',4.8],['Fri',2.9],['Sat',6.1],['Today',1.7]].map(([day,n])=>({day,n})),n=>n+' GB','Data by day, sample')+line('This month','41 GB down, 6 GB up'),
  VPN:()=>line('Work VPN',P.vpn?'connected':'not connected',chip('vpn','',P.vpn?'Disconnect':'Connect',!!P.vpn))+line('Show the VPN in the notch','',toggle('vpnn','Show the VPN in the notch',true)),
  Ports:()=>[['3000','node.exe'],['5432','postgres.exe'],['8080','python.exe']].map(([p,n])=>line('Port '+p,n,say('Free port',`${n} would be closed after you confirm (sample)`))).join('')
};

/* ---------- the apps ---------- */
const LINK0='superdock://show?title=Build finished&message=No errors';
F.push(...[
['pomo','Pomodoro','hourglass','Work','works','Focus and break rounds that follow each other, with your last seven days.',()=>{const f=S.focus,p=f?.pomo||P.pomo||{phase:'Focus',n:1},t=focusLog()[dayKey(new Date())]||0;
  return line(f?esc(f.name):`Next: ${p.phase.toLowerCase()}${p.phase==='Focus'?', round '+p.n+' of '+st('pr',4):''}`,f?'':pomoLen(p.phase)/6e4+' min',f?`<b class="num" data-left>${clock(left())}</b>`+chip('go','focus','Open Focus'):main('pomoGo','','Start '+p.phase.toLowerCase())+(P.pomo?chip('pomoReset','','Start over'):''))
  +two(range('pf','Focus',25,90,' min',5)+range('ps','Short break',5,30,' min',1),range('pl','Long break',15,60,' min',5)+range('pr','Rounds',4,8,'',2))
  +line('Start the next part by itself','',toggle('pauto','Start the next part by itself',false))+bars(week(),n=>n+' min',`${t} min today, ${streak()} day streak`)+line('Quiet distracting apps while focusing','starts working in the desktop app',toggle('pquiet','Quiet distracting apps while focusing',false))}],
['timer','Stopwatch and timers','clock-countdown','Work','works','Time anything, or count down. A running timer shows in the notch.',()=>{const s=sw();return two(`<div class="res num"><span data-sw>${swText()}</span></div>`+wrap(main('swGo','',s.t0?'Pause':s.acc?'Resume':'Start'),s.t0?chip('swLap','','Lap'):s.acc?chip('swZero','','Reset'):'')+s.laps.map((l,n)=>line('Lap '+(s.laps.length-n),'',`<span class="num">${l}</span>`)).slice(0,5).join(''),
    wrap(...[1,3,5,10,20].map(m=>chip('tmGo',m,m+' min')))+`<form class="wrap" data-form="tm"><input class="field" name="v" placeholder="12 min tea" aria-label="Minutes and a name" autocomplete="off"><button class="chip">Start timer</button></form>`+line('Repeat until stopped','',toggle('tmrep','Repeat until stopped',false))+tms().map(t=>line(esc(t.name),t.rep?'repeats':'',`<span class="num" data-tmid="${t.id}">${hms(Math.ceil(tmLeft(t)/1e3))}</span>`+chip('tmStop',t.id,'Stop'))).join(''))+line('Sound when time is up','',toggle('bell','Sound when time is up',true))}],
['noise','Focus sounds','cloud-rain','Work','works','Steady background sound, made on this PC. No files and no streaming.',()=>wrap(...Object.keys(NZ).map(k=>chip('nzGo',k,k,P.nz===k)),P.nz?chip('nzGo','','Stop sound'):'')+range('nzv','Volume',40)+line('Only while a focus session runs','',toggle('nzf','Only while a focus session runs',false))],
['evalert','Event alerts','alarm','Work','works','Counts down to your next event in the notch, then tells you.',()=>{const e=nextEv();return line('Alert me before events','',toggle('eva','Alert me before events',true))+range('evl','How early',10,60,' min',1)+pick('evs',['Notch popup','Full screen'],'Notch popup')+line(e?esc(e.name):'No events yet',e?`${dayName(e.at)}, ${hm(e.at)}`:'add one in the Nook',chip('evTry','','Try the alert'))+line('Show a button to join the call','starts working in the desktop app',toggle('evj','Show a button to join the call',true))}],
['snips','Text snippets','quotes','Work','works','Type a short code in any box on this page and it becomes the full text.',()=>snips().map((s,n)=>line(esc(s.k),esc(s.t.replace(/\s+/g,' ').slice(0,60)),chip('copyT',fillSnip(s.t),'Copy')+chip('snipDel',n,'Delete'))).join('')+`<form class="wrap" data-form="snip"><input class="field short" name="v" maxlength="20" placeholder=";addr" aria-label="Short code" autocomplete="off"><input class="field" name="w" placeholder="12 Harbour Road, Brighton" aria-label="Full text" autocomplete="off"><button class="chip go">Add snippet</button></form><p>You can use {date}, {time} and {clip} in the text.</p><textarea class="field note" data-txt="sniptry" aria-label="Try a snippet" placeholder="Try it here: type ;date">${esc(st('sniptry',''))}</textarea>`],
['world','World clock','globe-hemisphere-west','Tools','works','Times in other cities. Move the slider to plan a call.',()=>`<div data-out="world">${OUT.world()}</div>`+range('wshift','Shift time',0,12,' h',-12)+`<form class="wrap" data-form="zone"><input class="field" name="v" placeholder="City, such as Sydney" aria-label="City" autocomplete="off"><button class="chip go">Add city</button></form>`],
['pointer','Pointer effects','cursor-click','Tools','works','Makes your pointer easy to follow in demos and lessons.',()=>PTR.map(([k,n])=>line(n,'',chip('ptr',k,P[k]?'On':'Off',!!P[k]))).join('')+pick('pcol',Object.keys(PCOL),'Blue')],
['kbd','Keyboard helpers','arrow-fat-up','Tools','works','Show the keys you press, and know when Caps Lock is on.',()=>line('Show keys at the bottom of the screen','',chip('tog','kshow',P.kshow?'On':'Off',!!P.kshow))+line('Only shortcuts and special keys','normal typing stays hidden',toggle('konly','Only shortcuts and special keys',true))+line('Popup for Caps Lock','',toggle('kcaps','Popup for Caps Lock',true))+later+`<p>Caps Lock works as</p>`+pick('khyper',['Caps Lock','Escape','Ctrl Alt Shift'],'Caps Lock')+line('Hold Alt+F4 to close apps','stops accidents',toggle('khold','Hold Alt+F4 to close apps',false))],
['pinpic','Pin to screen','push-pin','Capture','works','Keeps your latest picture on top of everything, at any size.',()=>wrap(main('pinNew','','Pin latest picture'),pinf().length?chip('pinClear','','Close all '+pinf().length):'')+'<p>Drag a pinned picture to move it. It takes the newest picture in Clips.</p>'],
['winwatch','Window watch','binoculars','Capture','works','Tells you when something changes in a window, such as a finished export.',()=>wrap(main('wwGo','',P.ww?'Stop watching':'Choose a window'))+`<p>Part to watch</p>`+pick('wwa',Object.keys(AREA),'Whole')+`<p>How easily it alerts</p>`+pick('wws',['High','Medium','Low'],'Medium')+(P.ww?line('Watching',P.ww.hits.length?'changed at '+P.ww.hits.join(', '):'no change yet'):'<p>It looks every two seconds. No pictures are kept.</p>')],
['heard','Listening history','clock-counter-clockwise','Media','works','Songs you played, and moments you saved. Kept on this PC.',()=>{const t=song();return line(esc(t.t),`<span class="num">${mmss(P.pos)}</span>`,chip('jump','-15','Back 15 s')+chip('jump','15','Forward 15 s')+chip('hMark','','Save this moment'))+(P.hmarks?.length?`<h3>Moments</h3>`+P.hmarks.map((m,n)=>line(esc(m.t),mmss(m.pos),chip('hGo',n,'Play from here')+chip('hDel',n,'Delete'))).join(''):'')+`<h3>Played</h3>`+((P.heard||[]).map(h=>line(esc(h.t),esc(h.ar)+', '+ago(h.at))).join('')||'<p>Play a song and it shows up here.</p>')+(P.heard?.length?wrap(chip('hClear','','Clear history')):'')}],
['eq','Equaliser','equalizer','Media','sample','Shape the sound of each app and choose where it plays.',()=>{const a=st('eqa','Spotify'),v=k=>range('eq'+a+k,k,0,12,' dB',-12);return pick('eqa',['Spotify','Chrome','Teams','Games'],'Spotify')+wrap(...Object.keys(EQS).map(k=>chip('eqSet',k,k)))+v('Bass')+v('Mids')+v('Treble')+`<p>Play ${a} on</p>`+pick('eqo'+a,['Same as Windows','Headphones','Monitor'],'Same as Windows')}],
['behave','Opening and closing','hand-tap','System','works','How the notch reacts to your pointer, keys and full screen apps.',()=>range('openMs','Open after',120,800,' ms')+range('shutMs','Close after',450,3000,' ms',200)+line('Keep the panel open','until you click outside it',chip('tog','hold',P.hold?'On':'Off',!!P.hold))+line('Press Ctrl twice to open','',toggle('dbl','Press Ctrl twice to open',false))+`<p>Scroll on the closed notch to change</p>`+pick('scr',['Nothing','Volume','Songs'],'Nothing')+line('Hide in full screen','',chip('fsTry','','Try full screen')+toggle('fsh','Hide in full screen',true))+later+line('Hide from screen sharing and recordings','',toggle('nocap','Hide from screen sharing and recordings',false))+line('Hide while a game is open','',toggle('nogame','Hide while a game is open',true))],
['netw','Network','wifi-high','System','sample','Signal, data used, VPN and the programs that hold a port.',()=>pick('net',Object.keys(NETS),'Wi-Fi')+NETS[st('net','Wi-Fi')]()],
['power','Battery and fans','battery-charging','System','sample','Battery level and alerts are real. Charge limit and fans need support from your PC maker.',()=>{const b=P.batt;return part('Battery',(b?b.p:82)+'%',(b?b.p:82)/100)+`<p>${b?b.on?'Plugged in':'On battery':'This PC did not report a battery, so 82% is a sample.'}</p>`+range('blow','Alert when low',20,50,'%',5)+line('Popup when you plug in or unplug','',toggle('bpop','Popup when you plug in or unplug',true))+wrap(chip('batTry','in','Try plugged in'),chip('batTry','low','Try low battery'))+later+range('blim','Charge up to',80,100,'%',50)+`<p>Fans</p>`+pick('fan',['Automatic','Quiet','Full speed'],'Automatic')}],
['displays','Displays','monitor','System','sample','Brightness and colour for each monitor, including external ones.',()=>{const m=st('mon','Laptop screen');return pick('mon',['Laptop screen','Monitor'],'Laptop screen')+range('b'+m,'Brightness',80)+range('w'+m,'Warmth',20)+range('x'+m,'Extra dim',0)+`<p>Refresh rate</p>`+pick('hz'+m,['60 Hz','120 Hz','144 Hz'],'60 Hz')+line('Brightness keys control every monitor','',toggle('bkeys','Brightness keys control every monitor',true))}],
['guard','Camera and mic guard','shield-check','System','sample','Shows which app uses your camera or microphone, and can block it.',()=>wrap(main('guardTry','','Show the alert'))+[['Teams','Camera and microphone'],['Chrome','Microphone'],['Unknown app','Camera']].map(([n,w],k)=>line(n,w,chip('tog','gd'+k,P['gd'+k]?'Blocked':'Allowed',!!P['gd'+k]))).join('')+line('Ask before a new app uses the camera','',toggle('gask','Ask before a new app uses the camera',true))],
['drives','Drives and downloads','usb','System','sample','Popups for USB drives, finished downloads and low space.',()=>line('Travel drive','64 GB, 21 GB free',chip('drv','eject','Eject'))+wrap(chip('drv','in','Try drive connected'),chip('drv','down','Try download finished'),chip('drv','low','Try low space'))+line('Popup when a download finishes','',toggle('dpop','Popup when a download finishes',true))+line('Popup when a drive connects','',toggle('upop','Popup when a drive connects',true))],
['updates','App updates','arrows-clockwise','System','sample','One list of updates from winget and the Microsoft Store. Checks only when you open it.',()=>{const u=P.ups??=[['7-Zip','24.08 to 24.09','winget'],['Notepad++','8.7.1 to 8.7.4','winget'],['PowerToys','0.86 to 0.87','Microsoft Store']];return u.length?u.map(([n,v,s],k)=>line(n,v+', '+s,chip('upd',k,'Update'))).join('')+wrap(main('upd','all','Update all '+u.length)):'<p>Everything is up to date (sample).</p>'+wrap(chip('updBack','','Show the samples again'))}],
['desktops','Desktops','cards','System','sample','Name your virtual desktops and switch from the notch.',()=>L('desks').map((x,n)=>line(`${n+1}. ${esc(x.t)}`,st('desk',0)===n?'you are here':'',(st('desk',0)===n?'':chip('deskGo',n,'Switch'))+(L('desks').length>1?chip('deskDel',n,'Delete'):''))).join('')+addForm('desks','Name, such as Studio','Add desktop')+line('Move windows with Alt and drag','from any part of the window',toggle('wdrag','Move windows with Alt and drag',true))+line('Show the name when you switch','',toggle('dname','Show the name when you switch',true))],
['usage','Screen time','chart-bar','Extras','sample','Where your day went. Counted and kept on this PC.',()=>`<div class="gauges">${gauge('Screen',.62,'3.1 h')}${gauge('Focus',.5,'50 m')}${gauge('Breaks',.75,'6')}</div>`+part('VS Code','1 h 24',1)+part('Edge','52 min',.62)+part('Teams','31 min',.37)+part('Spotify','19 min',.23)+line('Count my screen time','',toggle('ucount','Count my screen time',false))],
['dwidgets','Desktop widgets','squares-four','Extras','works','Small cards on your desktop. Drag them where you like.',()=>wrap(...Object.entries(DW).map(([k,[n]])=>chip('dw',k,n,dwOn(k))))+(Object.values(P.dw||{}).some(Boolean)?wrap(chip('dwNone','','Remove all')):'')],
['auto','Popups from scripts','lightning','Extras','works','A script or app can show a message in the notch with a link.',()=>`<form class="wrap" data-form="auto"><input class="field mono" name="v" value="${esc(st('autol',LINK0))}" aria-label="Link" autocomplete="off" spellcheck="false"><button class="chip go">Run link</button></form>`+wrap(chip('autoEx',LINK0,'Message'),chip('autoEx','superdock://progress?title=Export&percent=40','Progress'))+`<p>In the desktop app these links work from PowerShell, Task Scheduler or any program:</p><pre class="code">start "${esc(st('autol',LINK0))}"</pre>`+line('Popup when a long command finishes','starts working in the desktop app',toggle('longc','Popup when a long command finishes',true))]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
LISTS.desks=[{t:'Work'},{t:'Personal'}];

/* ---------- more for apps that already exist ---------- */
const appOf=id=>F.find(f=>f.id===id), extend=(id,fn)=>{const f=appOf(id),b=f.body;f.body=()=>b()+fn()};
const otpOf=t=>/\b(code|otp|passcode|pin)\b/i.test(t)?(t.match(/\b\d{3}[ -]?\d{3}\b|\b\d{4,8}\b/)||[''])[0].replace(/\D/g,''):'';
extend('breaks',()=>`<h3>Reminders</h3>`+brs().map((b,n)=>line(esc(b.t),`every ${b.m} min`,chip('brOn',n,b.next?'On':'Off',!!b.next)+(n>2?chip('brDel',n,'Delete'):''))).join('')+`<form class="wrap" data-form="br"><input class="field" name="v" placeholder="30 min check posture" aria-label="Minutes and a reminder" autocomplete="off"><button class="chip">Add reminder</button></form>`);
extend('awake',()=>`<form class="wrap" data-form="awake"><input class="field" type="time" name="v" aria-label="Keep awake until" required><button class="chip">Keep awake until then</button></form>`+line('Remind me every hour that it is on','',toggle('awnag','Remind me every hour that it is on',false)));
extend('hud',()=>`<p>Style</p>`+pick('hudst',['Bar','Steps','Number'],'Bar'));
extend('ftray',()=>`<p>Remove files from the Tray after. Pinned files stay, and the real file is never touched.</p>`+pick('tage',Object.keys(AGE),'Never'));
extend('look',()=>`<p>Clock</p>`+pick('clk',['24 hour','12 hour','With seconds'],'24 hour')+line('Show music beside a focus session','',toggle('both','Show music beside a focus session',true))+line('Tab names','turn off for icons only',toggle('tabn','Tab names',true))+line('Black and white','',toggle('mono','Black and white',false)));
extend('pet',()=>pick('petk',Object.keys(PETICON),'Cat')+line('Friendship',`${st('petf',0)} ${st('petf',0)===1?'treat':'treats'}`,chip('petFeed','','Give a treat')+chip('pawGo','','Play catch'))+'<p>It sits still while you focus.</p>');
extend('color',()=>{const xs=[...new Set(S.clips.filter(x=>x.type==='color').map(x=>x.text))].slice(0,12);return xs.length?`<p>Recent colours</p>`+wrap(...xs.map(c=>`<button class="sw" style="background:${esc(c)}" data-act="copyT" data-id="${esc(c)}" aria-label="Copy ${esc(c)}" title="${esc(c)}"></button>`)):''});
extend('lyrics',()=>range('lyoff','Timing',0,5,' s',-5)+line('Lyrics at the bottom of the screen','',toggle('lydesk','Lyrics at the bottom of the screen',false)));
extend('sounds',()=>range('sndv','Volume',60));
extend('notif',()=>{const t='Your code is 481 920. It ends in 10 minutes.';return line('Bank',t,chip('copyT',otpOf(t),'Copy code'))});
appOf('notes').body=()=>(P.nread?`<div class="read">${noteHtml(st('note',''))||'<p>Nothing written yet.</p>'}</div>`:`<textarea class="field note" data-txt="note" aria-label="Note" placeholder="Write something">${esc(st('note',''))}</textarea>`)+wrap(chip('tog','nread',P.nread?'Edit':'Read'),...(P.nread?[]:[['bold','Bold'],['# ','Heading'],['- ','List'],['- [ ] ','To-do']].map(([k,n])=>chip('noteIn',k,n))),chip('noteSave','','Save as file'));
appOf('widgets').body=()=>two(`<p>Left</p>${pick('w0',['Music','Stats','Clock','Devices','Cities','Tiles'],'Music')}`,`<p>Right</p>${pick('w1',['Calendar','Notes','Stats','Devices','Cities','Tiles'],'Calendar')}`)+wrap(chip('go','nook','See it in the Nook'));
const TILE=[['awake','coffee','Awake',()=>P.awake],['tileNz','cloud-rain','Rain',()=>P.nz],['ftray','tray-arrow-down','Tray',()=>P.ftray],['player','picture-in-picture','Player',()=>P.player],['tileKey','keyboard','Keys',()=>P.kshow],['pet','cat','Pet',()=>P.pet]];
Object.assign(WID,{
  Cities:()=>`<div class="cities" data-tick="cities">${OUT.cities()}</div>`,
  Tiles:()=>`<div class="tilew">${TILE.map(([a,ic,n,on])=>`<button class="app" data-act="${a}" data-id="" aria-pressed="${!!on()}">${i(ic)}<span>${n}</span></button>`).join('')}</div>`
});
const hudLevel=v=>({Bar:`<span class="level"><i style="width:${v}%"></i></span>`,Steps:`<span class="steps">${Array.from({length:16},(_,k)=>`<i${k<Math.round(v/100*16)?' class="on"':''}></i>`).join('')}</span>`,Number:''})[st('hudst','Bar')];

/* ---------- actions ---------- */
const minsOf=v=>{const m=v.match(/^(\d{1,3})\s*(?:m|min|mins|minutes)?\b\s*(.*)$/i);return m&&+m[1]?[Math.min(600,+m[1]),m[2].trim()]:null};
const tmAdd=(m,name)=>{tms().push({id:++uid,name:name||m+' min timer',len:m*6e4,end:Date.now()+m*6e4,rep:on_('tmrep','Off')});render()};
const nth=(get,f)=>n=>{f(get(),+n);render()};
Object.assign(FA,{
  pomoGo:()=>pomoGo(P.pomo||{phase:'Focus',n:1}), pomoReset:()=>{P.pomo=null;render()},
  swGo(){const s=sw();clearInterval(swT);if(s.t0){s.acc=swMs();s.t0=0}else{s.t0=Date.now();swT=setInterval(swTick,100)}render()}, swLap(){sw().laps.unshift(swText());render()}, swZero(){P.sw=null;render()},
  tmGo:m=>tmAdd(+m), tmStop:id=>{P.tms=tms().filter(t=>t.id!=id);render()},
  nzGo:k=>{P.nz=k&&P.nz!==k?k:null;nzSync();render();if(P.nz&&!nz)status('It starts with your next focus session')}, tileNz:()=>FA.nzGo(P.nz||'Rain'), tileKey:()=>FA.tog('kshow'),
  evTry:()=>evShow({name:'Weekly report',at:Date.now()+st('evl',10)*6e4},true), evBye:v=>{const e=P.evf;if(v&&e){e.again=Date.now()+v*6e4;if(!S.events.includes(e)&&e.at instanceof Date)S.events.push(e)}P.evf=null;el('evfull',false)},
  snipDel:nth(snips,(x,n)=>{x.splice(n,1);save('snips',x)}), zoneDel:nth(zones,(x,n)=>x.splice(n,1)),
  ptr:k=>{P[k]=!P[k];ptrSync();render()},
  pinNew(){const c=S.clips.find(x=>x.type==='image'),n=pinf().length;if(!c)return status('Copy a picture or take a screenshot first');if(n>7)return status('Close a pinned picture first');pinf().push({id:++uid,src:c.src,w:260});pinDraw();const e=$('#pin'+uid);e.style.left=60+n*36+'px';e.style.top=330+n*24+'px';status('Pinned')},
  pinBy:v=>{const [id,d]=v.split('='),p=pinf().find(p=>p.id==id);if(p){p.w=Math.min(900,Math.max(120,p.w+ +d));pinDraw()}}, pinOff:id=>{P.pinf=pinf().filter(p=>p.id!=id);el('pin'+id,false);if(S.view==='feat')render()}, pinClear(){for(const p of [...pinf()])FA.pinOff(p.id)},
  async wwGo(){if(ww){wwStop();return render()}let s;try{s=await grab()}catch{return status('Nothing was chosen')}const v=document.createElement('video');v.muted=true;v.srcObject=s;await v.play();ww={s,v};P.ww={hits:[]};s.getVideoTracks()[0].onended=()=>{wwStop();note('eye','Stopped watching')};ww.t=setInterval(wwLook,2000);wwLook();render()},
  jump:d=>{const t=song();P.pos=Math.min(t.len-1,Math.max(0,P.pos+ +d));render()}, hMark(){const t=song();(P.hmarks??=[]).unshift({t:t.t,pos:P.pos});status('Moment saved')},
  hGo:n=>{const m=P.hmarks[n],k=S.tracks.findIndex(t=>t.t===m.t);if(k<0)return status('That song is not in the queue');S.track=k;S.playing=true;song();P.pos=m.pos;render()}, hDel:nth(()=>P.hmarks,(x,n)=>x.splice(n,1)), hClear:()=>{P.heard=[];render()},
  eqSet:k=>{const a=st('eqa','Spotify');['Bass','Mids','Treble'].forEach((b,n)=>P['eq'+a+b]=EQS[k][n]);render()},
  async fsTry(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{status('The browser did not allow full screen')}},
  vpn(){P.vpn=!P.vpn;render();if(on_('vpnn'))note('shield-check',`Work VPN ${P.vpn?'connected':'disconnected'} (sample)`)},
  batTry:k=>{go('closed');k==='in'?note('battery-charging','Charging (sample)',64):note('battery-low','Battery is low (sample)',st('blow',20))},
  guardTry:()=>{go('closed');note('webcam','Unknown app is using the camera (sample)')},
  drv:k=>{go('closed');note(...{eject:['usb','Safe to remove Travel drive (sample)'],in:['usb','Travel drive connected (sample)'],down:['download-simple','Invoice.pdf has downloaded (sample)'],low:['hard-drives','Only 6 GB left on C: (sample)']}[k])},
  upd:k=>{P.ups=k==='all'?[]:P.ups.filter((_,n)=>n!=k);status('Updated (sample)')}, updBack:()=>{P.ups=null;render()},
  deskGo:n=>{P.desk=+n;render();if(on_('dname')){go('closed');note('cards',`Desktop ${+n+1}: ${L('desks')[n].t}`)}}, deskDel:n=>{n=+n;L('desks').splice(n,1);const c=st('desk',0);P.desk=c>n||c===n&&c>0?c-1:c;render()},
  dw:k=>{(P.dw??={})[k]=!P.dw[k];dwPaint();render()}, dwNone:()=>{P.dw={};dwPaint();render()},
  autoEx:v=>{P.autol=v;render()},
  brOn:nth(brs,(x,n)=>{x[n].next=x[n].next?0:Date.now()+x[n].m*6e4}), brDel:nth(brs,(x,n)=>x.splice(n,1)),
  petFeed(){P.petf=st('petf',0)+1;P.pet=true;status(`The ${pet().toLowerCase()} liked that`)}, pawGo(){go('closed');P.paw={n:0,end:Date.now()+1e4};pawNext()}, pawHit(){if(P.paw)P.paw.n++;pawNext()}, meow:()=>banner(PETICON[pet()],`The ${pet().toLowerCase()} says hello`),
  noteIn(k){const n=body.querySelector('textarea[data-txt=note]');if(!n)return;const a=n.selectionStart,b=n.selectionEnd;if(k==='bold')n.setRangeText(`**${n.value.slice(a,b)||'bold'}**`,a,b,'end');else{const at=a?n.value.lastIndexOf('\n',a-1)+1:0;n.setRangeText(k,at,at,'end');n.selectionStart=n.selectionEnd=b+k.length}P.note=n.value;n.focus()},
  noteSave(){if(!st('note','').trim())return status('Write something first');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([P.note],{type:'text/markdown'}));a.download='Notes.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);status('Saved to Downloads')}
});
Object.assign(FORM,{
  tm(v){const m=minsOf(v);if(!m)return status('Start with the minutes, such as 12 min tea');tmAdd(...m)},
  zone(v){const z=findZone(v);if(!z)return status('No city by that name');if(zones().some(x=>x.n===z.n))return status('Already in the list');zones().push(z);render()},
  snip(v,f){const t=f.elements.w.value;if(v.length<2||!t.trim())return status('Add a short code of 2 letters or more, and the text');const s=snips().filter(x=>x.k!==v);if([...s,{k:v}].some(x=>t.endsWith(x.k)))return status('The text must not end with a short code');s.push({k:v,t});P.snips=s;save('snips',s);render()},
  br(v){const m=minsOf(v);if(!m||!m[1])return status('Start with the minutes, such as 30 min check posture');brs().push({t:m[1],m:m[0],next:Date.now()+m[0]*6e4});render()},
  async awake(v){const m=v.match(/^(\d\d):(\d\d)$/);if(!m)return;let t=dayAt(0,+m[1],+m[2]);if(t<=Date.now())t=dayAt(1,+m[1],+m[2]);stopAwake();if(!await holdAwake())return status('Windows did not allow it. Try again.');P.awake=+t;awakeT=setTimeout(()=>{stopAwake();render()},t-Date.now());render()},
  auto(v){P.autol=v;const r=readLink(v);if(!r)return status('Use superdock://show or superdock://progress with a title');go('closed');note('lightning',r.text?r.title+': '+r.text:r.title,r.pct??null,r.ms)}
});

/* ---------- once a second ---------- */
let nagAt=0;
function plusTick(){
  const now=Date.now(),set=(s,t)=>{const n=body.querySelector(s);if(n&&n.textContent!==t)n.textContent=t};
  const ended=tms().filter(t=>t.end<=now);
  if(ended.length){for(const t of ended){if(t.rep)t.end+=Math.ceil((now-t.end+1)/t.len)*t.len;note('bell',t.name+' is done')}P.tms=tms().filter(t=>t.end>now);beep();if(S.view==='feat'&&S.feat==='timer'&&!typingIn())render()}
  const t=firstTm();if(t)set('[data-tm]',hms(Math.ceil(tmLeft(t)/1e3)));for(const t of tms())set(`[data-tmid="${t.id}"]`,hms(Math.ceil(tmLeft(t)/1e3)));if(P.sw?.t0)set('.closed:not(.lvp) [data-sw]',hms(swMs()/1e3));
  for(const b of brs())if(b.next&&b.next<=now){b.next=now+b.m*6e4;note('eye',b.t)}
  if(on_('eva'))for(const e of S.events)if(e.again?now>=e.again:!e.told&&e.at>now&&e.at-now<=st('evl',10)*6e4){e.again=0;e.told=true;evShow(e)}
  const soon=soonEv()||null;if(soon)set('[data-soon]',soonText(soon));if(soon!==(P.soonWas||null)){P.soonWas=soon;if(S.view==='closed')render()}
  for(const [k,a] of [['clips','cage'],['tray','tage']]){const n=S[k].length;S[k]=expire(S[k],AGE[st(a,'Never')]);if(k==='clips'){let room=st('cmax',100);S.clips=S.clips.filter(x=>x.pin||room-->0)}if(S[k].length<n&&S.view===k&&!drag&&!typingIn())render()}
  if(S.playing){const s=song();if(P.heard?.[0]?.t!==s.t)P.heard=[{t:s.t,ar:s.ar,at:now},...(P.heard||[])].slice(0,50)}
  if(P.awake&&on_('awnag','Off')){nagAt||=now+36e5;if(now>=nagAt){nagAt=now+36e5;note('coffee','Keep awake is still on')}}else nagAt=0;
  const ly=on_('lydesk','Off')&&online()&&S.tracks[S.track].web,k=ly?lyNow(ly):-1,words=k>=0&&ly.lines[k].t;el('lydesk',!!words,words?esc(words):null);
  nzSync();petMove();dwPaint();
}
function initPlus(){
  setInterval(plusTick,1000);
  body.addEventListener('input',e=>{const k=e.target.dataset.rng;if(k==='nzv'&&nz)nz.out.gain.value=e.target.value/100;if(k==='wshift'){const n=body.querySelector('[data-out=world]');if(n)n.innerHTML=OUT.world()}});
  body.addEventListener('change',e=>{const n=e.target.dataset.todo;if(n==null)return;const l=st('note','').split('\n');l[n]=l[n].replace(/\[[ x]\]/i,e.target.checked?'[x]':'[ ]');P.note=l.join('\n');render()});
  document.addEventListener('input',e=>{const n=e.target;if(n.matches?.('textarea,input:not([type]),input[type=text]')&&!n.closest('[data-form=snip]'))expand(n)});
  addEventListener('pointermove',e=>{const h=$('#phalo'),s=$('#pspot');if(h){h.style.setProperty('--pc',PCOL[st('pcol','Blue')]);h.style.transform=`translate(${e.clientX-30}px,${e.clientY-30}px)`}if(s)s.style.background=`radial-gradient(circle 130px at ${e.clientX}px ${e.clientY}px,transparent 92%,rgb(5 7 12/.72))`;
    if(P.trail&&!calm()&&e.timeStamp-trailAt>24){trailAt=e.timeStamp;puff(e.clientX,e.clientY,'dot',{opacity:.7,transform:'scale(1)'},{opacity:0,transform:'scale(.4)'},420)}
    if(P.ptrhide){const c=document.documentElement.classList;c.remove('nocur');clearTimeout(ptrT);ptrT=setTimeout(()=>P.ptrhide&&c.add('nocur'),2000)}});
  addEventListener('pointerdown',e=>{if(P.ripple)for(let k=0;k<(e.button===2?2:1);k++)puff(e.clientX,e.clientY,'rip',{opacity:.9,transform:calm()?'none':`scale(${.3+k*.3})`},{opacity:0,transform:calm()?'none':'scale(1)'},450)},true);
  addEventListener('keydown',showKey,true);
  let caps=null,tap=0,only=false;
  addEventListener('keydown',e=>{const c=e.getModifierState?.('CapsLock');only=e.key==='Control'&&!e.altKey&&!e.shiftKey;if(e.key!=='Control')tap=0;if(caps===null&&e.key!=='CapsLock')caps=c;if(e.key==='Escape'&&P.evf)FA.evBye()});
  addEventListener('keyup',e=>{const c=e.getModifierState?.('CapsLock');if((caps===null?e.key==='CapsLock':c!==caps)&&on_('kcaps')&&S.view==='closed')note('arrow-fat-up',c?'Caps Lock is on':'Caps Lock is off',null,1800);caps=c;
    if(e.key!=='Control'||!only||!on_('dbl','Off'))return;if(tap&&e.timeStamp-tap<400){tap=0;go(S.view==='closed'?S.focus?'focus':'nook':'closed')}else tap=e.timeStamp});
  let wheelAt=0;notch.addEventListener('wheel',e=>{const m=st('scr','Nothing');if(S.view!=='closed'||m==='Nothing'||e.ctrlKey)return;clearTimeout(timer);if(m==='Volume'){P.vol=Math.min(100,Math.max(0,st('vol',60)-Math.sign(e.deltaY)*5));showHud('vol')}else if(e.timeStamp-wheelAt>400){wheelAt=e.timeStamp;A.skip(e.deltaY>0?1:-1)}},{passive:true});
  document.addEventListener('fullscreenchange',()=>notch.classList.toggle('gone',!!document.fullscreenElement&&on_('fsh')));
  navigator.getBattery?.().then(b=>{let told=false;const up=()=>{const was=P.batt;P.batt={p:Math.round(b.level*100),on:b.charging};if(was&&was.on!==b.charging&&on_('bpop'))note(b.charging?'battery-charging':'battery-high',b.charging?'Plugged in':'On battery',P.batt.p);const low=!b.charging&&P.batt.p<=st('blow',20);if(low&&!told)note('battery-low','Battery is low',P.batt.p);told=low};up();b.onlevelchange=b.onchargingchange=up}).catch(()=>{});
}

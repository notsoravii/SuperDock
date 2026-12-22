/* SuperDock prototype: coding agent activity. Loaded after more.js.
   The page cannot see other programs, so agents/bridge.mjs (started by "Start agents.cmd") serves this page and sends
   live state over 127.0.0.1. Opened as a plain file there is no helper, and everything here is a labelled sample. */
const BR=window.BRIDGE;
const AG=BR?{agents:[],sessions:[],pending:[],limits:{}}:{};
function sampleAgents(){
  const t=Date.now(), s=(key,name,project,state,task,doing,x)=>({key,agent:key,name,project,cwd:'',state,task,doing,reply:'',start:t-4*6e4,at:t-2e4,add:0,del:0,files:0,subs:0,...x});
  Object.assign(AG,{hook:'~/.superdock/hook.mjs',statusLine:false,limits:{claude:{first:{name:'5 hour',used:42,resets:t+2*36e5},second:{name:'Weekly',used:63,resets:t+3*864e5}}},
    agents:[['claude','Claude Code',1,'Activity, approvals and questions'],['codex','Codex',1,'Activity and approvals'],['opencode','OpenCode',0,'Activity, approvals and questions'],['cursor','Cursor',0,'Activity and finished turns']].map(([id,name,on,can])=>({id,name,on:!!on,can,found:true,hooks:true,note:'',file:'its settings file'})),
    sessions:[s('a','Claude Code','superdock','waiting','Add tests for the file tray','Needs your approval',{files:3,add:84,del:12}),s('b','Codex','website','working','Fix the broken menu on phones','Editing menu.css',{subs:1,files:1,add:9,del:4}),s('c','OpenCode','notes-app','done','Explain the sync code','',{reply:'The sync code saves each note to disk first, then updates the list.'})],
    pending:[{id:'p1',session:'a',agent:'claude',name:'Claude Code',project:'superdock',tool:'Bash',kind:'permission',edits:true,preview:{kind:'command',text:'cargo test --workspace'}}]});
}
if(!BR)sampleAgents();

async function bridge(path,data={}){
  const r=await fetch(path,{method:'POST',headers:{'x-superdock':BR},body:JSON.stringify(data)}), j=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(j.error||'The helper did not answer'); return j;
}

/* ---------- which commands deserve a second look. A hint for the reader, not a verdict ---------- */
const RISKS=[[/(^|[\s;&|("'])(rm\s+(-\S*[rf]|--recursive|--force)|rmdir\s+\/s|rd\s+\/s|del\s+\/|remove-item\b|find\b.*-delete\b|git\s+rm\b)/i,'Deletes files'],[/git\s+push\b.*(\s-f\b|--force|\s\+\w)/i,'Overwrites shared history'],[/git\s+(reset\s+--hard|clean\s+-\S*f|checkout\s+(--\s|\.)|restore\s|stash\s+(drop|clear)|branch\s+-D)/i,'Discards changes'],
  [/(^|[\s;&|(])(sudo|runas|gsudo)\s|-verb\s+runas/i,'Runs as administrator'],[/(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|]*\|\s*\S*(sh|bash|zsh|iex|invoke-expression|python\d?|node)\b/i,'Runs a download straight away'],[/\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i,'Deletes data'],
  [/(^|[\s;&|(])(mkfs|dd\s+if=|diskpart|format(\.com)?\s+[a-z]:|format-volume|clear-disk)/i,'Erases a disk'],[/chmod\s+(-R\s+)?777|icacls\b.*everyone/i,'Opens up permissions'],[/(^|[\s;&|(])(reg\s+(add|delete)|set-itemproperty\s+hk|shutdown|stop-computer|npm\s+publish|cargo\s+publish)\b/i,'Changes more than this project'],
  [/\$\(|`|<\(|\beval\b|\biex\b|invoke-expression|-enc(odedcommand)?\b|\b(python\d?|node|ruby|perl|php|bash|sh|zsh|pwsh|powershell|cmd)(\.exe)?\s+(-\w+\s+)*(-c|-e|\/c|--eval|-command)\b/i,'Runs code inside the command']];
const risk=p=>p.preview?.kind==='command'?p.preview.cut?'Too long to show in full':RISKS.find(([r])=>r.test(p.preview.text))?.[1]||'':'';

/* ---------- views ---------- */
const span=ms=>{const m=Math.floor(ms/6e4);return m<1?'under a minute':m<60?m+' min':Math.floor(m/60)+' h '+m%60+' min'};
const big=n=>new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n);
const on_=(k,d='On')=>st(k,d)==='On';
const STATE={working:'Working',waiting:'Waiting for you',done:'Finished',error:'Stopped on an error',idle:'Quiet'};
const agRow=s=>{const open=P.agOpen===s.key;
  return `<div class="agr"><i class="st ${s.state}"></i><div><b>${esc(s.name)}${s.project?` <span>${esc(s.project)}</span>`:''}</b>${s.task?`<small>${esc(s.task)}</small>`:''}
    <small>${s.state==='working'&&s.doing?esc(s.doing):STATE[s.state]||''}${s.state==='working'&&s.start?', '+span(Date.now()-s.start):s.state==='working'?'':', '+ago(s.at)}${s.files?`. ${s.files} ${s.files===1?'file':'files'}, <em class="plus">+${s.add}</em> <em class="minus">-${s.del}</em>`:''}${s.subs?`. ${s.subs} ${s.subs===1?'helper':'helpers'}`:''}</small></div>
    ${chip('agMore',s.key,open?'Less':'More',open)}</div>`+(open?`<div class="agx">${s.reply?`<p>${esc(s.reply)}</p>`:''}${s.model?`<p>Model: ${esc(s.model)}</p>`:''}${wrap(s.reply?chip('copyT',s.reply,'Copy reply'):'',s.cwd?chip('agFolder',s.cwd,'Open folder'):'',chip('agHide',s.key,'Hide'))}</div>`:'')};
const agTitle=p=>{const v=p.preview||{};return p.kind==='question'?'has a question':v.kind==='plan'?'has a plan ready':v.kind==='command'?'wants to run a command':v.kind==='diff'?'wants to change '+esc(v.file.split('/').pop()||'a file'):'wants to use '+esc(p.tool.replace(/^mcp__/,'').replaceAll('_',' '))};
const agView=v=>v.kind==='diff'?`<small>${esc(v.file)}</small><pre class="code">${v.del.map(l=>`<del>- ${esc(l)}</del>`).join('')}${v.add.map(l=>`<ins>+ ${esc(l)}</ins>`).join('')}${v.more?`<i>${v.more} more lines</i>`:''}</pre>`:`<pre class="${v.kind==='plan'?'plan':'code'}">${esc(v.text)}</pre>`;
function agCard(p){
  const head=`<h3>${esc(p.name)} ${agTitle(p)}</h3><small>${esc(p.project)}${p.fromSub?', from a helper':''}</small>`, there=chip('agAns','skip='+p.id,'Answer in the agent');
  if(p.kind==='question'){const got=qa(p);
    return `<section class="agc">${head}${p.questions.map((q,n)=>`<p class="q">${esc(q.q)}</p><div class="wrap" role="group">${q.options.map((o,k)=>`<button class="chip" data-act="agPick" data-id="${p.id}|${n}|${k}" aria-pressed="${got[n].includes(o.label)}" title="${esc(o.info)}">${esc(o.label)}</button>`).join('')}</div>`).join('')}${wrap(main('agSend',p.id,'Send answer'),there)}</section>`}
  const r=risk(p), hold=r&&on_('agHold');
  return `<section class="agc">${head}${agView(p.preview)}${r?`<p class="risk">${i('warning')}${r}</p>`:''}
    <div class="wrap">${hold?`<button class="chip go hold" data-hold="${p.id}">Hold to allow</button>`:`<button class="chip go" data-act="agAns" data-id="allow=${p.id}" title="Alt+1">${p.preview.kind==='plan'?'Approve plan':'Allow'}</button>`}${p.edits?`<button class="chip" data-act="agAns" data-id="edits=${p.id}" title="Until this session ends it can create, change and delete files in this project without asking">Allow edits this session</button>`:''}<button class="chip" data-act="agAns" data-id="deny=${p.id}" title="Alt+2">Deny</button>${there}</div>
    <form class="wrap" data-form="agNo" data-k="${p.id}"><input class="field" name="v" placeholder="Or tell it what to do instead" aria-label="Deny and tell it what to do instead" autocomplete="off"><button class="chip">Send</button></form></section>`;
}
const qa=p=>(P.qa??={})[p.id]??=p.questions.map(()=>[]);
const limitRows=()=>Object.entries(AG.limits).flatMap(([a,l])=>Object.values(l).map(w=>`<div class="lim"><b>${esc(AG.agents.find(x=>x.id===a)?.name||a)}</b><span>${esc(w.name)}</span><div class="track"><i style="transform:scaleX(${Math.min(1,w.used/100)})"></i></div><span class="num">${Math.round(w.used)}% used${w.resets>Date.now()?', resets '+(w.resets-Date.now()<864e5?hm(new Date(w.resets)):shortDate(w.resets)):''}</span></div>`)).join('');
function agUsage(){
  const u=BR?P.agUse:sampleUse(); if(!u){if(!P.agBusy){P.agBusy=1;bridge('/usage').then(d=>{P.agUse=d},e=>{P.agUse={err:e.message}}).finally(()=>{P.agBusy=0;agPaint()})}return '<p role="status">Counting tokens in your agents\' logs</p><div class="skel"></div>'}
  if(u.err)return `<p>${esc(u.err)}</p>`;
  const d=u.days, sum=n=>d.slice(-n).reduce((a,x)=>a+x.n,0), max=Math.max(1,...d.map(x=>x.n)), top=d.reduce((a,x)=>x.n>a.n?x:a,d[0]), all=u.fresh+u.cached;
  let run=0;for(let k=d.length-1-(d.at(-1).n?0:1);k>=0&&d[k].n;k--)run++;
  if(!sum(30))return limitRows()+'<p>No tokens in the last 30 days.</p>';
  return limitRows()+`<div class="stats4">${[['Today',big(sum(1))],['7 days',big(sum(7))],['30 days',big(sum(30))],['Read from cache',Math.round(all?u.cached/all*100:0)+'%']].map(([n,v])=>`<div><small>${n}</small><b>${v}</b></div>`).join('')}</div>
    <figure class="days" aria-label="Tokens by day, last 30 days. Busiest: ${shortDate(top.day+'T00:00')}, ${big(top.n)}"><div>${d.map(x=>`<button class="day1" data-tip="${shortDate(x.day+'T00:00')}: ${big(x.n)} tokens" aria-label="${shortDate(x.day+'T00:00')}: ${big(x.n)} tokens"><i style="height:${x.n?Math.max(3,x.n/max*100):0}%"></i></button>`).join('')}</div><figcaption><span>${shortDate(d[0].day+'T00:00')}</span><output>Tokens by day. Busiest ${shortDate(top.day+'T00:00')}, ${big(top.n)}</output><span>Today</span></figcaption></figure>
    ${u.agents.map(([n,v])=>line(esc(n),'agent',`<span class="num">${big(v)}</span>`)).join('')}${u.models.map(([n,v])=>line(esc(n),'model',`<span class="num">${big(v)}</span>`)).join('')}
    <p>${run} ${run===1?'day':'days'} in a row. Counted from Claude Code, Codex and OpenCode logs on this PC.${u.cost?` OpenCode reports $${u.cost.toFixed(2)} spent.`:''}</p>`;
}
const sampleUse=()=>P.sampleUse??={days:Array.from({length:30},(_,n)=>{const d=new Date();d.setDate(d.getDate()-29+n);return {day:`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,n:d.getDay()%6?Math.round(2e6+1.6e6*Math.sin(n*1.7)):n%4?3e5:0}}),agents:[['Claude Code',31e6],['Codex',9e6]],models:[],fresh:4e6,cached:34e6,out:2e6,cost:0};
const agConnect=()=>{const found=AG.agents.filter(a=>a.found), off=AG.agents.filter(a=>!a.found);
  return `<p>Connect adds a small hook to the agent's own settings, next to yours. A backup is saved first, and Disconnect takes it out again.</p>`+found.map(a=>a.hooks?entry(esc(a.name),a.on?'Connected. Restart sessions that are already open. '+esc(a.note):esc(a.can),a.on?chip('agLink',a.id+'=','Disconnect'):main('agLink',a.id+'=1','Connect')):entry(esc(a.name),'Shows when it is active, from its log files. For more, start it with the command below.')).join('')
    +(found.some(a=>a.id==='claude')?entry('Claude usage limits','Reads them from Claude Code\'s status line and shows them under Usage.',chip('agLimits',AG.statusLine?'':'1',AG.statusLine?'Turn off':'Turn on')):'')
    +`<h3>Any other agent</h3><p>Put this in front of the command you normally type. SuperDock then shows when it starts, ends or fails.</p><pre class="code">${esc(runCmd())}</pre>${wrap(chip('copyT',runCmd(),'Copy command'))}`
    +(off.length?`<p>Not found on this PC: ${off.map(a=>esc(a.name)).join(', ')}.</p>`:'')};
const runCmd=()=>`node "${AG.hook}" run "Aider" aider`;
const agAlerts=()=>[['agSound','Sound when an agent needs you'],['agShow','Show working agents when closed'],['agHold','Hold to allow risky commands'],['agDone','Say when a turn finishes']].map(([k,n])=>line(n,'',toggle(k,n,true))).join('')+`<p>Warn me when a usage limit passes</p>`+pick('agWarn',['50%','70%','80%','90%','Never'],'80%');
function agLog(){
  if(!BR)return line('Allowed','Claude Code, superdock: cargo build','<small>10:42</small>')+line('Denied','Codex, website: git push --force','<small>10:15</small>');
  if(!P.agLog||P.agLogAt!==AG.pending.length+'|'+AG.sessions[0]?.at){P.agLogAt=AG.pending.length+'|'+AG.sessions[0]?.at;bridge('/log').then(d=>{P.agLog=d;agPaint()},()=>{})}
  return (P.agLog||[]).map(x=>entry(esc(x.did),`${esc(x.agent)}, ${esc(x.project)}: ${esc(x.what)}`,`<small>${ago(x.at)}</small>`)).join('')||'<p>Your answers will be listed here.</p>';
}
const agHtml=()=>({Activity:()=>AG.pending.map(agCard).join('')+(AG.sessions.map(agRow).join('')||'<p>No agents right now. Start Claude Code, Codex or another agent and it shows up here.</p>'),Connect:agConnect,Usage:agUsage,Log:agLog,Alerts:agAlerts})[st('atab','Activity')]();
const agBody=()=>pick('atab',['Activity','Connect','Usage','Log','Alerts'],'Activity')+(BR?AG.lost?'<p role="alert">The helper stopped. Run Start agents.cmd again.</p>':'':'<p>These are samples. To see your own agents, double-click "Start agents.cmd" in the prototype folder.</p>')+`<div class="ag">${agHtml()}</div>`;

// redraws only this panel, and never under someone who is typing or holding a button
let holding=0;
function agPaint(){
  if(S.view!=='feat'||S.feat!=='agents')return; const n=body.querySelector('.ag'), a=document.activeElement;
  if(!n||holding||n.contains(a)&&a.matches('input')&&a.value)return;
  const h=agHtml(); if(n.was===h)return;
  const sel=n.contains(a)&&a.dataset.act&&`[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id||'')}"]`, tops=[...n.querySelectorAll('pre')].map(p=>p.scrollTop);
  n.innerHTML=h;n.was=h;n.querySelectorAll('pre').forEach((p,k)=>p.scrollTop=tops[k]||0);fitFeat();if(sel)n.querySelector(sel)?.focus({preventScroll:true});
}

/* ---------- the closed notch ---------- */
function agClosed(kind){
  if(!BR&&!P.agDemo)return ''; const p=AG.pending[0], w=AG.sessions.filter(s=>s.state==='working'&&Date.now()-s.at<15*6e4);
  const b=(icon,l,r)=>`<button class="closed ${kind}" data-act="feat" data-id="agents"><span class="lead">${icon}<span class="name">${l}</span></span><span class="name r">${r}</span></button>`;
  if(kind==='ask')return p?b(i('robot'),esc(p.name)+(p.kind==='question'?' has a question':' needs you'),esc(p.project)):'';
  return w.length&&on_('agShow')?b('<i class="orb"></i>',w.length>1?w.length+' agents working':esc(w[0].name),w.length>1?esc([...new Set(w.map(s=>s.name))].join(', ')):esc(w[0].project||'Working')):'';
}
function chime(){try{audio??=new AudioContext();audio.resume();[660,880].forEach((f,k)=>{const t=audio.currentTime+k*.12,o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.25);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.25)})}catch{}}
// a waiting request keeps the panel open when the pointer leaves. Escape or a click outside still closes it
const agWaiting=()=>!!BR&&AG.pending.length>0&&S.view==='feat'&&S.feat==='agents'&&st('atab','Activity')==='Activity';
const warned={};
function agUpdate(next){
  const waited=agWaiting(), before=new Map((AG.sessions||[]).map(s=>[s.key,s.state])), known=new Set(AG.pending.map(p=>p.id)), first=!AG.ready; Object.assign(AG,next,{ready:true,lost:false});
  const fresh=AG.pending.filter(p=>!known.has(p.id)), busy=$('#setup')||$('#logos')||P.lock||P.idle;
  if(fresh.length){if(on_('agSound'))chime();if(S.view==='closed'&&!busy){P.atab='Activity';return FA.feat('agents')}}
  const ended=!first&&on_('agDone')&&AG.sessions.find(s=>/done|error/.test(s.state)&&/working|waiting/.test(before.get(s.key)||''));
  const tell=(icon,text)=>{S.hud=[icon,esc(text),null];render(true);clearTimeout(hudT);hudT=setTimeout(()=>{S.hud=null;if(S.view==='closed')render(true)},6000)};
  if(S.view==='closed'&&!busy){
    if(ended)return tell(ended.state==='done'?'check-bold':'warning',`${ended.name} ${ended.state==='done'?'finished':'stopped'}${ended.project?' in '+ended.project:''}`);
    const max=parseInt(st('agWarn','80%')); // once for each limit until it resets
    for(const [a,l] of Object.entries(AG.limits))for(const w of Object.values(l)){const k=a+w.name;if(w.used<max-10)warned[k]=0;if(w.used>=max&&!(warned[k]>Date.now())){warned[k]=w.resets||Infinity;return tell('gauge',`${AG.agents.find(x=>x.id===a)?.name||a}: ${Math.round(w.used)}% of the ${w.name.toLowerCase()} limit used`)}}
    if(!S.hud)render();
  }
  agPaint();
  if(waited&&!AG.pending.length&&!notch.matches(':hover'))notch.dispatchEvent(new Event('pointerleave'));
}
const agAnswer=async(id,a)=>{
  if(!BR){const p=AG.pending.find(p=>p.id===id),s=AG.sessions.find(s=>s.key===p?.session);AG.pending=AG.pending.filter(p=>p.id!==id);if(s)Object.assign(s,{state:a.choice==='deny'?'done':'working',doing:'Running cargo test --workspace'});return status('Sample answered')}
  try{await bridge('/answer',{id,...a});status({allow:'Allowed',edits:'Edits allowed this session',deny:'Denied',skip:'Left to the agent'}[a.choice]||'Answer sent')}catch(e){status(e.message)}
};
const split=v=>{const n=v.indexOf('=');return [v.slice(0,n),v.slice(n+1)]};
const nope=()=>status('Start the helper to use this');
Object.assign(FA,{
  agMore:k=>{P.agOpen=P.agOpen===k?null:k;render()}, agAns:v=>{const [choice,id]=split(v);agAnswer(id,{choice})},
  agPick:v=>{const [id,n,k]=v.split('|'),p=AG.pending.find(p=>p.id===id);if(!p)return;const q=p.questions[n],l=q.options[k].label,g=qa(p);g[n]=q.many?(g[n].includes(l)?g[n].filter(x=>x!==l):[...g[n],l]):[l];agPaint()},
  agSend:id=>{const p=AG.pending.find(p=>p.id===id);if(!p)return;if(qa(p).some(x=>!x.length))return status('Pick an answer first');agAnswer(id,{answers:qa(p)})},
  agFolder:path=>BR?bridge('/reveal',{path}).catch(e=>status(e.message)):nope(), agHide:key=>{P.agOpen=null;AG.sessions=AG.sessions.filter(s=>s.key!==key);if(BR)bridge('/forget',{key}).catch(()=>{});render()},
  async agLink(v){if(!BR)return nope();const [agent,on]=split(v);try{await bridge('/connect',{agent,on:!!on});status(on?'Connected':'Disconnected')}catch(e){status(e.message)}},
  async agLimits(on){if(!BR)return nope();try{await bridge('/statusline',{on:!!on});status(on?'On. They appear after your next Claude message':'Off')}catch(e){status(e.message)}}
});
FORM.agNo=(v,f)=>{if(!v)return status('Type what it should do instead');f.elements.v.value='';agAnswer(f.dataset.k,{choice:'deny',message:v})};

function initAgents(){
  const f=F.find(f=>f.id==='agents');f.tag=BR?'works':'sample';
  // a risky command needs a steady press, with the pointer or with Enter or Space
  let t;const start=b=>{holding=1;b.classList.add('on');t=setTimeout(()=>{stop();agAnswer(b.dataset.hold,{choice:'allow'})},900)},stop=()=>{clearTimeout(t);if(!holding)return;holding=0;body.querySelector('.hold.on')?.classList.remove('on');setTimeout(agPaint)};
  // a repaint between press and release would swap the button and lose the click, so every press pauses it
  body.addEventListener('pointerdown',e=>{if(e.target.closest('.ag'))holding=1;const b=e.target.closest('[data-hold]');if(b&&e.button===0)start(b)});
  body.addEventListener('keydown',e=>{const b=e.target.closest('[data-hold]');if(b&&/^(Enter| )$/.test(e.key)){e.preventDefault();if(!e.repeat&&!holding)start(b)}});
  for(const ev of ['pointerup','pointercancel','keyup','blur'])addEventListener(ev,stop);
  body.addEventListener('focusout',e=>{if(e.target.closest('.ag'))setTimeout(agPaint)});
  for(const ev of ['pointerover','focusin'])body.addEventListener(ev,e=>{const d=e.target.closest('.day1');if(d)d.closest('figure').querySelector('output').textContent=d.dataset.tip});
  addEventListener('keydown',e=>{if(!e.altKey||!/^[12]$/.test(e.key)||S.view!=='feat'||S.feat!=='agents'||st('atab','Activity')!=='Activity')return;const p=AG.pending[0];if(!p||p.kind!=='permission')return;e.preventDefault();
    if(e.key==='1'&&risk(p)&&on_('agHold'))return status('Hold the button for this one');agAnswer(p.id,{choice:e.key==='1'?'allow':'deny'})});
  if(!BR)return;
  addEventListener('pointerdown',e=>{if(agWaiting()&&!notch.contains(e.target)&&!e.target.closest('#states'))go('closed')});
  const es=new EventSource('/events?t='+BR);es.onmessage=e=>agUpdate(JSON.parse(e.data));es.addEventListener('devices',e=>devUpdate(JSON.parse(e.data)));
  es.onerror=()=>{AG.lost=true;AG.pending=[];AG.sessions=[];if(S.view==='closed'||S.feat==='agents')render();
    // a restarted helper has a new key, and only a fresh page carries it
    if(es.readyState===2)setTimeout(async function again(){try{if((await fetch('/')).ok)return location.reload()}catch{}setTimeout(again,3000)},3000)};
  setInterval(agPaint,3e4);
}

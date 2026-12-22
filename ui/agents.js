/* SuperDock: coding agent activity. Loaded after more.js.
   SuperDock knows no agent by name. The person adds one with a name and its settings file, and Rust passes on what its hooks say. */
const AG={sessions:[],pending:[]};

/* ---------- which commands deserve a second look. A hint for the reader, not a verdict ---------- */
const RISKS=[[/(^|[\s;&|("'])(rm\s+(-\S*[rf]|--recursive|--force)|rmdir\s+\/s|rd\s+\/s|del\s+\/|remove-item\b|find\b.*-delete\b|git\s+rm\b)/i,'Deletes files'],[/git\s+push\b.*(\s-f\b|--force|\s\+\w)/i,'Overwrites shared history'],[/git\s+(reset\s+--hard|clean\s+-\S*f|checkout\s+(--\s|\.)|restore\s|stash\s+(drop|clear)|branch\s+-D)/i,'Discards changes'],
  [/(^|[\s;&|(])(sudo|runas|gsudo)\s|-verb\s+runas/i,'Runs as administrator'],[/(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|]*\|\s*\S*(sh|bash|zsh|iex|invoke-expression|python\d?|node)\b/i,'Runs a download straight away'],[/\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i,'Deletes data'],
  [/(^|[\s;&|(])(mkfs|dd\s+if=|diskpart|format(\.com)?\s+[a-z]:|format-volume|clear-disk)/i,'Erases a disk'],[/chmod\s+(-R\s+)?777|icacls\b.*everyone/i,'Opens up permissions'],[/(^|[\s;&|(])(reg\s+(add|delete)|set-itemproperty\s+hk|shutdown|stop-computer|\w+\s+publish)\b/i,'Changes more than this project'],
  [/\$\(|`|<\(|\beval\b|\biex\b|invoke-expression|-enc(odedcommand)?\b|\b(python\d?|node|ruby|perl|php|bash|sh|zsh|pwsh|powershell|cmd)(\.exe)?\s+(-\w+\s+)*(-c|-e|\/c|--eval|-command)\b/i,'Runs code inside the command']];
const risk=p=>p.preview?.kind==='command'?p.preview.cut?'Too long to show in full':RISKS.find(([r])=>r.test(p.preview.text))?.[1]||'':'';

/* ---------- views ---------- */
const span=ms=>{const m=Math.floor(ms/6e4);return m<1?'under a minute':m<60?m+' min':Math.floor(m/60)+' h '+m%60+' min'};
const on_=(k,d='On')=>st(k,d)==='On';
const STATE={working:'Working',waiting:'Waiting for you',done:'Finished',error:'Stopped on an error',idle:'Quiet'};
const agRow=s=>{const open=P.agOpen===s.key;
  return `<div class="agr"><i class="st ${s.state}"></i><div><b>${esc(s.name)}${s.project?` <span>${esc(s.project)}</span>`:''}</b>${s.task?`<small>${esc(s.task)}</small>`:''}
    <small>${s.state==='working'&&s.doing?esc(s.doing):STATE[s.state]||''}${s.state==='working'&&s.start?', '+span(Date.now()-s.start):s.state==='working'?'':', '+ago(s.at)}${s.files?`. ${s.files} ${s.files===1?'file':'files'}, <em class="plus">+${s.add}</em> <em class="minus">-${s.del}</em>`:''}${s.subs?`. ${s.subs} ${s.subs===1?'helper':'helpers'}`:''}</small></div>
    ${chip('agMore',s.key,open?'Less':'More',open)}</div>`+(open?`<div class="agx">${s.reply?`<p>${esc(s.reply)}</p>`:''}${s.model?`<p>Model: ${esc(s.model)}</p>`:''}${wrap(s.reply?chip('copyT',s.reply,'Copy reply'):'',s.cwd?chip('agFolder',s.cwd,'Open folder'):'',chip('agHide',s.key,'Hide'))}</div>`:'')};
const agTitle=p=>{const v=p.preview||{};return p.kind==='question'?'has a question':v.kind==='plan'?'has a plan ready':v.kind==='command'?'wants to run a command':v.kind==='diff'?'wants to change '+esc(v.file.split(/[\\/]/).pop()||'a file'):'wants to use '+esc(p.tool.replace(/^mcp__/,'').replaceAll('_',' '))};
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
// what SuperDock found on this PC. It recognises agents by their folders, so the names are the names of those folders
const agJoined=f=>f.settings&&(N.agList||[]).some(a=>a.on&&a.file.toLowerCase()===f.settings.toLowerCase());
const agFound=()=>N.agHere?.length?`<h3>On this PC</h3>${line('Start in',esc(P.agDir||'your home folder'),chip('agDir','','Choose folder'))}`+N.agHere.map(f=>{const on=agJoined(f);
  return entry(esc(f.name),(f.command?'':'Its command was not found, so start it yourself. ')+(on?'Connected.':f.settings?f.sure?'Ready to connect.':'It may not support this. A backup is saved first.':'It has no settings SuperDock can connect to.'),(f.command?main('agStart',f.name,'Open'):'')+(!on&&f.settings?chip('agJoin',f.name,'Connect'):''))}).join(''):N.agHere?'<p>No coding agents were found on this PC. You can still add one below.</p>':'<p>Looking for coding agents...</p>';
const agConnect=()=>agFound()+`<h3>Connected</h3><p>Connect adds a small hook to the agent's own settings file, next to yours. A backup is saved first, and Disconnect takes it out again.</p>`
  +(N.agList||[]).map((a,n)=>entry(esc(a.name),(a.on?'Connected. Restart sessions that are already open. ':'Not connected. ')+esc(a.file),chip('agUnlink',n,'Disconnect'))).join('')
  +`<form class="wrap" data-form="agLink"><input class="field" name="v" maxlength="40" value="${esc(N.agName||'')}" placeholder="Agent name" aria-label="Agent name" autocomplete="off"><button class="chip go">Choose its settings file</button></form><p>This works with any agent that can run a command on its events and reads JSON settings. The user guide has the details.</p>`;
const agAlerts=()=>[['agSound','Sound when an agent needs you'],['agShow','Show working agents when closed'],['agHold','Hold to allow risky commands'],['agDone','Say when a turn finishes']].map(([k,n])=>line(n,'',toggle(k,n,true))).join('');
const agLog=()=>(N.agLog||[]).map(x=>entry(esc(x.data.did),`${esc(x.data.agent)}, ${esc(x.data.project)}: ${esc(x.data.what)}`,`<small>${ago(x.at)}</small>`)).join('')||'<p>Your answers will be listed here.</p>';
const agHtml=()=>({Activity:()=>AG.pending.map(agCard).join('')+(AG.sessions.map(agRow).join('')||(N.agHere?.length?'<p>Nothing is running. Open one below.</p>'+agFound():'<p>No agents right now. Connect one, start it, and it shows up here.</p>')),Usage:agUsage,Connect:agConnect,Log:agLog,Alerts:agAlerts})[st('atab','Activity')]();
const agBody=()=>pick('atab',['Activity','Usage','Connect','Log','Alerts'],'Activity')+`<div class="ag">${agHtml()}</div>`;
async function agLoad(){try{[N.agList,N.agLog,N.agHere]=await Promise.all([call('agent_list'),call('log',{kind:'agent'}),call('agent_found')])}catch(e){status(why(e))}agPaint()}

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
  const p=AG.pending[0], w=AG.sessions.filter(s=>s.state==='working'&&Date.now()-s.at<15*6e4);
  const b=(icon,l,r)=>`<button class="closed ${kind}" data-act="feat" data-id="agents"><span class="lead">${icon}<span class="name">${l}</span></span><span class="name r">${r}</span></button>`;
  if(kind==='ask')return p?b(i('robot'),esc(p.name)+(p.kind==='question'?' has a question':' needs you'),esc(p.project)):'';
  return w.length&&on_('agShow')?b('<i class="orb"></i>',w.length>1?w.length+' agents working':esc(w[0].name),w.length>1?esc([...new Set(w.map(s=>s.name))].join(', ')):esc(w[0].project||'Working')):'';
}
function chime(){try{audio??=new AudioContext();audio.resume();[660,880].forEach((f,k)=>{const t=audio.currentTime+k*.12,o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.25);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.25)})}catch{}}
// a waiting request keeps the panel open when the pointer leaves. Escape or its own buttons still close it
const agWaiting=()=>mcWaiting()||AG.pending.length>0&&S.view==='feat'&&S.feat==='agents'&&st('atab','Activity')==='Activity';
ON.agents=({v})=>{
  const waited=agWaiting(), before=new Map(AG.sessions.map(s=>[s.key,s.state])), known=new Set(AG.pending.map(p=>p.id)); Object.assign(AG,v);
  const fresh=AG.pending.some(p=>!known.has(p.id)), busy=P.lock||P.idle;
  if(fresh){if(on_('agSound'))chime();if(S.view==='closed'&&!busy){P.atab='Activity';return FA.feat('agents')}}
  const ended=on_('agDone')&&AG.sessions.find(s=>/done|error/.test(s.state)&&/working|waiting/.test(before.get(s.key)||''));
  if(S.view==='closed'&&!busy){if(ended)note(ended.state==='done'?'check-bold':'warning',`${ended.name} ${ended.state==='done'?'finished':'stopped'}${ended.project?' in '+ended.project:''}`,null,6000);else if(!S.hud)render()}
  agPaint();
  if(waited&&!AG.pending.length&&!notch.matches(':hover'))notch.dispatchEvent(new Event('pointerleave'));
};
const agAnswer=async(id,a)=>{if(await ask('agent_answer',{answer:{id,...a}}))status({allow:'Allowed',edits:'Edits allowed this session',deny:'Denied',skip:'Left to the agent'}[a.choice]||'Answer sent');agLoad()};
const split=v=>{const n=v.indexOf('=');return [v.slice(0,n),v.slice(n+1)]};
Object.assign(FA,{
  agMore:k=>{P.agOpen=P.agOpen===k?null:k;render()}, agAns:v=>{const [choice,id]=split(v);agAnswer(id,{choice})},
  agPick:v=>{const [id,n,k]=v.split('|'),p=AG.pending.find(p=>p.id===id);if(!p)return;const q=p.questions[n],l=q.options[k].label,g=qa(p);g[n]=q.many?(g[n].includes(l)?g[n].filter(x=>x!==l):[...g[n],l]):[l];agPaint()},
  agSend:id=>{const p=AG.pending.find(p=>p.id===id);if(!p)return;if(qa(p).some(x=>!x.length))return status('Pick an answer first');agAnswer(id,{answers:qa(p)})},
  agFolder:path=>ask('agent_folder',{path}), agHide:key=>{P.agOpen=null;AG.sessions=AG.sessions.filter(s=>s.key!==key);call('agent_forget',{key}).catch(()=>{});render()},
  async agDir(){const f=(await pickFile({folder:true}))[0];if(f){P.agDir=f.path;keepSoon();agPaint();render()}},
  async agStart(name){if(await ask('agent_start',{name,folder:P.agDir||''},'Opened in a new window'))go('closed')},
  async agJoin(name){if(await ask('agent_join',{name},'Connected. Restart sessions that are already open'))agLoad()},
  async agUnlink(n){const a=N.agList[n];if(await ask('agent_disconnect',{name:a.name,file:a.file},'Disconnected'))agLoad()}
});
FORM.agNo=(v,f)=>{if(!v)return status('Type what it should do instead');agAnswer(f.dataset.k,{choice:'deny',message:v})};
FORM.agLink=async v=>{if(!v)return status('Type a name for the agent first');N.agName=v;const f=(await pickFile({kinds:['Settings','*.json']}))[0];if(!f)return;if(await ask('agent_connect',{name:v,file:f.path},'Connected')){N.agName='';agLoad()}};

function initAgents(){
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
  call('agent_state').then(v=>ON.agents({v}),()=>{});setInterval(agPaint,3e4);
  // says once when a new agent has appeared on this PC
  setTimeout(()=>call('agent_found').then(xs=>{N.agHere=xs;const seen=P.agSeen||[],fresh=xs.map(x=>x.name).filter(n=>!seen.includes(n));if(!fresh.length)return;P.agSeen=[...seen,...fresh];keepSoon();
    note('robot',fresh.length>1?fresh.length+' coding agents found':fresh[0]+' found',null,5000)},()=>{}),9e3);
}

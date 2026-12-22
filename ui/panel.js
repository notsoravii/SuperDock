/* SuperDock: the control panel, the password manager and the graphs of System stats. Loaded after extra.js. */

/* ---------- graphs ---------- */
const graphed=(f,top)=>{const h=(N.hist||[]).map(s=>f(s)??0),max=top||Math.max(1,...h);return [...Array(Math.max(0,60-h.length)).fill(0),...h].map(v=>Math.min(1,v/max))};
const rate=b=>amount(Math.max(0,b))+'/s';
OUT.statg=()=>{const s=N.stats;if(!s)return wait;const card=(hue,icon,name,val,sub,data)=>`<section class="stg" ${hued(hue)}><div class="cap"><span class="val">${i(icon)}${name}</span><b class="num">${val}</b></div><small class="num">${sub}</small>${spark(data,name+', last 90 seconds')}</section>`,pc=v=>v==null?'–':Math.round(v*100)+'%';
  return card('teal','cpu','Processor',pc(s.cpu),'of all cores',graphed(x=>x.cpu,1))
    +card('purple','gauge','Memory',pc(s.memory),`${amount(s.memory_used)} of ${amount(s.memory_total)}`,graphed(x=>x.memory,1))
    +card('orange','monitor','Graphics',pc(s.graphics),s.graphics==null?'Windows gives no numbers for it':'3D work of all apps',graphed(x=>x.graphics,1))
    +card('yellow','hard-drive','Disk',pc(s.disk_busy),`Read ${rate(s.disk_read)}, write ${rate(s.disk_write)}. C: is ${pc(s.disk)} full`,graphed(x=>x.disk_busy,1))
    +card('blue','wifi-high',s.wifi?'Wi-Fi':'Network',s.signal==null?'–':s.signal+'%',`${s.wifi?esc(s.wifi)+'. ':''}Down ${rate(s.down)}, up ${rate(s.up)}`,graphed(x=>x.down+x.up))};
Object.assign(appOf('stats'),{desc:'Processor, memory, graphics, disk and Wi-Fi, with a graph of the last minute and a half.',body:()=>`<div class="stgs" data-tick="statg">${OUT.statg()}</div>`+wrap(chip('feat','running','What uses it?'))});

/* ---------- control panel ---------- */
const radioOf=k=>N.radios?.find(r=>r.kind===k);
const ctlRow=(act,id,on,icon,a,b,can=true)=>`<button class="ctr" data-act="${act}" data-id="${id}" aria-pressed="${!!on}" ${can?'':'disabled'}><span class="ctd">${i(icon)}</span><span class="who"><b class="name">${a}</b><small class="name">${b}</small></span></button>`;
const ctlSlide=(k,icon,label,v)=>`<label class="cts">${i(icon)}<input type="range" min="0" max="100" value="${v}" data-sl="${k}" data-unit="%" style="--p:${v}%" aria-label="${label}"><output class="num">${v}%</output></label>`;
function ctlHtml(){
  const w=radioOf('wifi'),b=radioOf('bluetooth'),m=radioOf('mobile'),d=devList().filter(d=>d.on)[0],n=N.net,t=S.song;
  return `<div class="ctop"><span class="cav" aria-hidden="true">${esc((N.boot.user||'S')[0].toUpperCase())}</span><span class="who"><b class="name">${esc(N.boot.user||'SuperDock')}</b><small class="name">${esc(N.boot.pc||'This PC')}${P.batt?', battery '+P.batt.p+'%':''}</small></span><div class="seg">${ib('go','gear-six','SuperDock settings','data-id="settings"')}${ib('ctlPower','power','Lock or sleep',`aria-expanded="${!!N.ctlp}"`)}</div></div>
    ${N.ctlp?wrap(chip('sysDo','lockpc',i('lock')+'Lock'),chip('sysDo','sleep',i('moon')+'Sleep'),chip('ctlQuit','','Quit SuperDock')):''}
    <div class="ctg"><div class="ctc two">${w?ctlRow('radio','wifi',w.on,'wifi-high',w.on&&n?.wifi?esc(n.wifi):'Wi-Fi',!w.can?'Not available':!w.on?'Off':n?.wifi?n.signal>=70?'Strong':n.signal>=40?'Good':'Weak':'Not connected',w.can):ctlRow('winPage','network',true,'globe-hemisphere-west','Network','Settings')}
      ${b?ctlRow('radio','bluetooth',b.on,b.on&&d?DEV_ICON[devKind(d)]:'bluetooth',b.on&&d?esc(d.name):'Bluetooth',!b.can?'Not available':!b.on?'Off':d?'Bluetooth, connected':'On',b.can):ctlRow('winPage','bluetooth',false,'bluetooth','Bluetooth','Not on this PC')}</div>
      ${[m?ctlRow('radio','mobile',m.on,'device-mobile','Mobile data',m.on?'On':'Off',m.can):ctlRow('ctlDark','',N.win?.dark,'moon','Dark mode',N.win?.dark?'On':'Off'),
        ctlRow('ctlDnd','',on_('dnd','Off'),'bell','Do not disturb',on_('dnd','Off')?N.held0?N.held0+' waiting':'On':'Off'),
        ctlRow('awake','',P.awake,'coffee','Keep awake',P.awake?P.awake>1?'Until '+hm(new Date(P.awake)):'On':'Off'),
        ctlRow('ctlCast','',false,'monitor-play','Cast screen','Find a TV')].map(x=>`<div class="ctc">${x}</div>`).join('')}</div>
    <div class="rule0"></div>
    ${N.bri==null?'':ctlSlide('bri','sun','Brightness',N.bri)}
    <div class="ctv">${ctlSlide('vol',N.muted||!N.vol?'speaker-slash':'speaker-high','Volume',N.vol??0)}${ib('feat','speaker-hifi','Choose where sound plays','data-id="output"')}</div>
    <div class="ctm">${cover(t,'')}<span class="who"><b class="name">${esc(t.t)}</b><small class="name">${esc([t.ar,t.al].filter(Boolean).join(' - '))}</small></span>${t.none?'':`<button data-act="play" aria-label="${S.playing?'Pause':'Play'}">${i(S.playing?'pause':'play')}</button><button data-act="skip" data-id="1" aria-label="Next">${i('skip-forward')}</button>`}</div>`}
FV.control=()=>`<div class="ctl" role="group" aria-label="Control panel">${ctlHtml()}</div>`;
// drawn again in place, never under a finger or while a slider moves
function ctlPaint(){const n=$('.ctl');if(!n||n.querySelector('input:active,button:active')||Date.now()-(N.volAt||0)<1500)return;const h=ctlHtml();if(n.was===h)return;
  const a=document.activeElement,k=n.contains(a)&&(a.dataset.act?`[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id||'')}"]`:a.dataset.sl&&`[data-sl="${a.dataset.sl}"]`);n.was=h;n.innerHTML=h;if(k)n.querySelector(k)?.focus({preventScroll:true});ctlFit()}
function ctlFit(){const n=$('.ctl');if(n){notch.style.setProperty('--h',Math.min(innerHeight-60,n.scrollHeight+28)+'px');seat()}}
let ctlBusy=false;
async function ctlLoad(){if(ctlBusy)return;ctlBusy=true;const get=(name,k)=>call(name).then(v=>{N[k]=v},()=>{});
  await Promise.all([get('radios','radios'),get('network','net'),N.win?0:get('windows_state','win'),call('volume').then(v=>{if(v&&Date.now()-(N.volAt||0)>1500){N.vol=v.volume;N.muted=v.muted}},()=>{}),
    N.bri==null&&!N.briAsked?call('displays').then(d=>{N.briAsked=true;N.bri=d.find(d=>d.brightness!=null)?.brightness},()=>{}):0]);ctlBusy=false;ctlPaint()}
KEYS.control=['Control panel','','Ctrl+Alt+A'];RUN.control=()=>S.view==='control'?go('closed'):go('control');
KEYS.hide=['Hide or show the island','Ctrl+Alt+H'];RUN.hide=hideIsland;FA.islHide=hideIsland;
const hideKey=()=>N.badKeys?.includes('hide')?'':combo('hide');
Object.assign(FA,{
  ctlQuit:()=>call('quit'), ctlPower:()=>{N.ctlp=!N.ctlp;ctlPaint()}, ctlCast:()=>{go('closed');ask('windows_do',{what:'cast'})},
  async ctlDark(){const r=await ask('windows_do',{what:'dark'});if(r){N.win=r;ctlPaint()}},
  ctlDnd:()=>{const on=!on_('dnd','Off');P.dnd=on?'On':'Off';keepSoon();ctlPaint();if(!on&&N.held0){const n=N.held0;N.held0=0;note('bell',`${n} ${n===1?'notification':'notifications'} came in`,null,5000)}},
  async radio(kind){const r=radioOf(kind),on=!r.on;r.on=on;ctlPaint();const v=await call('radio',{kind,on}).catch(e=>{r.on=!on;note('warning',why(e))});if(v)N.radios=v;ctlPaint();setTimeout(ctlLoad,2500)}
});

/* ---------- password manager ---------- */
const pwIn=(name,ph,x='')=>`<input class="field" type="password" name="${name}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" ${x}>`;
const pwPad=()=>`<div class="pad" role="group" aria-label="Number keys">${[1,2,3,4,5,6,7,8,9,'',0].map(n=>n===''?'<span></span>':`<button type="button" data-act="pwKey" data-id="${n}">${n}</button>`).join('')}<button type="button" data-act="pwKey" data-id="back" aria-label="Delete the last one">${i('caret-left-bold')}</button></div>`;
const pwLeft=()=>Math.max(0,Math.ceil(((N.pwWait||0)-Date.now())/1e3));
function pwEdit(){const l=N.pwed;return `<form class="pwf" data-form="pwsave"><input class="field" name="v" value="${esc(l.site||'')}" placeholder="Website or app" aria-label="Website or app" autocomplete="off"><input class="field" name="w" value="${esc(l.user||'')}" placeholder="User name or email" aria-label="User name or email" autocomplete="off">
  <div class="wrap">${pwIn('x',l.id?'New password, empty keeps the old one':'Password')}${chip('pwMake','','Make one').replace('<button','<button type="button"')}</div><input class="field" name="y" value="${esc(l.note||'')}" placeholder="Note" aria-label="Note" autocomplete="off">
  <div class="wrap"><button class="chip go">Save</button>${chip('pwEdit','','Cancel').replace('<button','<button type="button"')}</div></form>`}
const pwRow=l=>line(esc(l.site),esc(l.user),(N.pwsee?.id===l.id?`<code class="pws">${esc(N.pwsee.text)}</code>`:'')+chip('pwCopy',l.id,'Copy password')+(l.user?chip('pwUser',l.id,'Copy name'):'')+chip('pwSee',l.id,N.pwsee?.id===l.id?'Hide':'Show')+chip('pwEdit',l.id,'Change')+chip('pwDel',l.id,N.sure==='pw'+l.id?'Press again to delete':'Delete'))+(l.note?`<p>${esc(l.note)}</p>`:'');
function pwBody(){
  const s=N.pw;if(!s)return wait;
  if(!s.made)return `<div class="pwl">${i('vault')}<h3>Choose a PIN</h3><form class="pwf" data-form="pwnew">${pwIn('v','At least 6 numbers or letters')}${pwIn('w','The same again')}<button class="chip go">Make my password list</button></form><p>It opens your passwords here, and nothing else can. <b>SuperDock cannot bring back a forgotten PIN.</b> Nothing leaves this PC.</p></div>`;
  if(!s.open){const w=pwLeft();return `<div class="pwl">${i('lock')}<h3>Locked</h3><form class="pwf" data-form="pwopen"><div class="wrap">${pwIn('v','PIN',w?'disabled':'')}<button class="chip go" ${w?'disabled':''}>Unlock</button></div></form>${pwPad()}<p role="alert" data-pwmsg>${w?`Too many wrong tries. Wait ${w} seconds.`:esc(N.pwmsg||'')}</p>${chip('pwReset','',N.sure==='pwreset'?'Press again to delete every password':'I forgot my PIN')}</div>`}
  if(N.pwed)return pwEdit();
  if(N.pwset)return `<h3>Lock by itself</h3>${pick('pwlock',['1 min','5 min','15 min'],'5 min')}<p>It also locks when the PC locks and when SuperDock closes.</p><h3>Change the PIN</h3><form class="wrap" data-form="pwpin">${pwIn('v','PIN now')}${pwIn('w','New PIN')}<button class="chip">Change</button></form>
    <h3>Keep a copy</h3><p>Windows encrypts this list for your account, so it is lost when Windows is installed again. A copy with its own password can be brought back.</p><form class="wrap" data-form="pwout">${pwIn('v','Password for the file, 12 letters or more')}<button class="chip">Save a copy to Documents</button></form><form class="wrap" data-form="pwin">${pwIn('v','Password of the file')}<button class="chip">Bring back a copy</button></form>${wrap(chip('pwSet','','Back'))}`;
  const q=st('pwq','').trim().toLowerCase(),xs=s.list.filter(l=>(l.site+' '+l.user+' '+l.note).toLowerCase().includes(q));
  return wrap(main('pwEdit','new',i('plus-bold')+'Add'),chip('pwLock','',i('lock')+'Lock'),chip('pwSet','',i('gear-six')+'PIN and copies'))+(s.list.length>5?input('pwq','Search passwords','data-again'):'')
    +(xs.map(pwRow).join('')||`<p>${s.list.length?'Nothing has that name.':'No passwords yet. Add the first one.'}</p>`)+(s.list.length?'<p>A copied password stays out of Clips and leaves the clipboard after 30 seconds.</p>':'')}
const pwSeen=()=>S.view==='feat'&&S.feat==='logins';
function pwTake(s){N.pw=s;N.pwWait=s.wait?Date.now()+s.wait*1e3:0;if(!s.open)N.pwsee=N.pwed=N.pwset=null;if(pwSeen())render()}
const pwDo=async(name,args,good)=>{const r=await ask(name,args,good);if(r?.made!=null)pwTake(r);return r};
ON.passlock=()=>{N.pwsee=N.pwed=N.pwset=null;N.pw&&pwTake({made:true,open:false,wait:0,list:null})};
LOAD.logins=again('logins',0,async()=>{const s=await call('pass_state');N.pw=s;N.pwWait=s.wait?Date.now()+s.wait*1e3:0});
Object.assign(FORM,{
  async pwnew(_,f){const pin=f.elements.v.value;if(pin!==f.elements.w.value)return status('The two are not the same');await pwDo('pass_new',{pin},'Your list is ready')},
  async pwopen(_,f){const pin=f.elements.v.value;if(!pin)return;f.elements.v.value='';N.pwmsg='Checking';const m=$('[data-pwmsg]');if(m)m.textContent=N.pwmsg;
    try{const s=await call('pass_open',{pin});N.pwmsg='';pwTake(s)}catch(e){N.pwmsg=why(e);const s=await call('pass_state').catch(()=>null);if(s)pwTake(s);body.querySelector('[data-form=pwopen] input')?.focus()}},
  async pwsave(_,f){const e=f.elements,id=N.pwed?.id,r=await ask('pass_save',{...(id&&{id}),site:e.v.value,user:e.w.value,password:e.x.value,note:e.y.value},'Saved');if(r){N.pwed=N.pwsee=null;pwTake(r)}},
  async pwpin(_,f){const r=await pwDo('pass_pin',{old:f.elements.v.value,pin:f.elements.w.value},'The PIN was changed');if(r)f.reset()},
  async pwout(_,f){const p=await ask('pass_export',{password:f.elements.v.value},'Saved to Documents');if(p){f.reset();call('reveal',{path:p}).catch(()=>{})}},
  async pwin(_,f){const password=f.elements.v.value,[x]=await pickFile({kinds:['Password copies','*.sdpass']});if(!x)return;const r=await ask('pass_import',{path:x.path,password});if(r){N.pwset=null;pwTake(r.state);status(`${r.n} added`)}}
});
Object.assign(FA,{
  pwKey:k=>{const n=body.querySelector('[data-form=pwopen] input');if(n&&!n.disabled)n.value=k==='back'?n.value.slice(0,-1):n.value+k},
  pwLock:()=>pwDo('pass_lock'), pwReset:()=>sure('pwreset',()=>{N.pwmsg='';return pwDo('pass_reset',{},'The list was deleted')}), pwSet:()=>{N.pwset=!N.pwset;render()},
  pwEdit:id=>{N.pwed=id==='new'?{}:id?N.pw.list.find(l=>l.id==id):null;render();if(id)body.querySelector('[data-form=pwsave] input')?.focus()},
  pwMake:()=>{const n=body.querySelector('[data-form=pwsave] [name=x]'),s=passSets();n.value=passOf(20,s.length?s:Object.values(PWSETS).map(x=>x[1]));n.type='text'},
  pwCopy:id=>ask('pass_copy',{id:+id,what:'password'},'Copied for 30 seconds'), pwUser:id=>ask('pass_copy',{id:+id,what:'user'},'Copied for 30 seconds'),
  async pwSee(id){if(N.pwsee?.id==id){N.pwsee=null;return render()}const text=await ask('pass_see',{id:+id});if(text==null)return;const mine=N.pwsee={id:+id,text};render();setTimeout(()=>{if(N.pwsee===mine){N.pwsee=null;if(pwSeen())render()}},15e3)},
  pwDel:id=>sure('pw'+id,()=>pwDo('pass_remove',{id:+id},'Deleted'))
});

F.push(...[
  ['control','Control panel','sliders-horizontal','System','','Wi-Fi, Bluetooth, brightness, volume and music in one place.',()=>''],
  ['logins','Password manager','vault','Tools','','Your passwords, encrypted on this PC and opened with a PIN.',()=>pwBody()]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));

function initPanel(){
  SIZE.control=[372,480];
  const quietly=ON.notes;ON.notes=e=>{if(on_('dnd','Off')){N.held0=(N.held0||0)+(e.n||1);return}quietly(e)};
  const pop=devPop;devPop=(d,src)=>{if(!on_('dnd','Off'))pop(d,src)};
  const drawn=afterRender;let was='';afterRender=()=>{drawn();if(S.view==='control'){ctlFit();if(was!=='control'){N.ctlp=false;ctlLoad()}}else if(S.view==='closed')N.pwsee=null;was=S.view};
  setInterval(()=>{if(S.view==='control')ctlLoad()},4000);
  setInterval(()=>{if(!N.pwWait||!pwSeen()||N.pw?.open)return;const w=pwLeft(),m=$('[data-pwmsg]');if(!w){N.pwWait=0;N.pwmsg='';render()}else if(m)m.textContent=`Too many wrong tries. Wait ${w} seconds.`},1000);
}

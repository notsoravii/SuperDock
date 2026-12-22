/* SuperDock prototype: the other offline features found in Nano (MIT, valenxi), rebuilt for SuperDock. Loaded after agents.js. */
const cue=()=>P.cue??={at:'Inbox',folders:['Inbox','SuperDock','Website'],items:[{t:'Reply to the design notes',f:'Inbox'},{t:'Add tests for the file tray. Keep them small, and run them before you say it is finished. Do not add any new packages.',f:'SuperDock',k:'Prompt'},{t:'Try a lighter blue',f:'Website',k:'Idea'}]};
const KIND=['To-do','Prompt','Idea','Link'];
const guess=t=>/^(https?:\/\/\S+|[\w-]+(\.[\w-]+)+\/\S*)$/i.test(t)?'Link':t.length>=120||t.includes('\n')?'Prompt':'To-do';
const brk=min=>min<40?5:min<80?10:15;

/* ---------- dictation clean-up: plain rules, no model ---------- */
const rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function tidySpeech(t,words=[]){
  let enter=false; t=' '+t+' ';
  t=t.replace(/[\s,.]*\bpress enter[\s.]*$/i,()=>{enter=true;return ' '});
  t=t.replace(/\b(um+|uh+|erm+|hmm+)\b[,.]?\s*/gi,'').replace(/\b(the|a|to|i|and|of|in|it|is|we)(\s+\1\b)+/gi,'$1');
  for(const [said,want] of words)t=t.replace(new RegExp(`(?<![\\p{L}\\d])${rx(said)}(?![\\p{L}\\d])`,'giu'),()=>want);
  for(const [r,p] of [[/\s*\bnew paragraph\b[\s,.]*/gi,'\n\n'],[/\s*\bnew line\b[\s,.]*/gi,'\n'],[/\s*\bquestion mark\b/gi,'?'],[/\s*\bexclamation mark\b/gi,'!'],[/\s*\bfull stop\b/gi,'.'],[/\s*\bcomma\b/gi,',']])t=t.replace(r,p);
  t=t.replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim().replace(/(^|[.!?]\s+|\n)(\p{Ll})/gu,(m,a,b)=>a+b.toUpperCase());
  return {t,enter};
}
const fixes=()=>P.fixes??=[['cloud code','Claude Code'],['super dock','SuperDock']];
const SPEECH='um so ask cloud code to to check super dock comma then run the tests full stop new line can it finish today question mark press enter';

OUT.cue=()=>{const c=cue(),q=st('cueq','').toLowerCase(),xs=c.items.filter(x=>q?x.t.toLowerCase().includes(q):x.f===c.at).sort((a,b)=>!!a.d-!!b.d);
  return xs.map(x=>{const n=c.items.indexOf(x),open=P.cueOpen===n,k=x.k||guess(x.t);
    return `<div class="agr">${x.img?`<img src="${esc(x.img)}" alt="">`:''}<div><b class="${x.d?'done':''}">${esc(x.t)}</b><small>${k}${q?', '+esc(x.f):''}</small></div>${chip('cueDo',n,x.d?'Reopen':'Done')}${chip('cueCopy',n,'Copy')}${chip('cueMore',n,open?'Less':'More',open)}</div>`
      +(open?wrap(chip('cueCopy',n+'=done','Copy and finish'),chip('cueFocus',n,'Focus 25 min'),chip('cueUp',n,'Move to top'),chip('cueKind',n,'Make it '+(k==='To-do'?'a prompt':k==='Prompt'?'an idea':k==='Idea'?'a link':'a to-do')),...c.folders.filter(f=>f!==x.f).map(f=>chip('cueMove',n+'='+f,'Move to '+esc(f))),chip('cueDel',n,'Delete')):'')}).join('')||`<p>${q?'Nothing matches.':'Nothing here yet.'}</p>`};
OUT.speech=()=>{const r=tidySpeech(st('speech',SPEECH),fixes());return `<pre>${esc(r.t)}</pre>${r.enter?'<p>Then presses Enter to send it.</p>':''}`};
const gb=b=>(b/1e9).toFixed(b<1e10?1:0)+' GB';

F.push(...[
['cue','Project queue','kanban','Work','works','To-dos, prompts and pictures for each project, in the order you need them. Paste a picture into the box to attach it.',()=>{const c=cue(),open=f=>c.items.filter(x=>x.f===f&&!x.d).length;
  return `<div class="wrap" role="group">${c.folders.map(f=>chip('cueAt',f,esc(f)+(open(f)?' '+open(f):''),c.at===f)).join('')}${chip('tog','cueNew',P.cueNew?'Cancel':'New project')}${c.at!=='Inbox'?chip('cueDrop',c.at,'Remove project'):''}</div>`
  +(P.cueNew?`<form class="wrap" data-form="cueFolder"><input class="field" name="v" maxlength="40" placeholder="Project name" aria-label="Project name" autocomplete="off"><button class="chip go">Add project</button></form>`:`<form class="wrap" data-form="cue"><input class="field" name="v" data-cue placeholder="${P.cueImg?'Picture attached. Say what it is':'Add to '+esc(c.at)}" aria-label="Add to ${esc(c.at)}" autocomplete="off"><button class="chip go">Add</button></form>`)
  +`<input class="field" data-live="cueq" data-to="cue" value="${esc(st('cueq',''))}" placeholder="Search every project" aria-label="Search every project" autocomplete="off"><div data-out="cue" class="live">${OUT.cue()}</div>`}],
['sketch','Sketch for agents','scribble-loop','Work','works','Draw on your latest screenshot, say what should change, and paste both into your coding agent.',()=>`<div class="mk"><div class="paper"><img src="${esc(markSrc())}" alt="Picture to draw on"><canvas width="640" height="360" data-mark></canvas></div><div>${markTools()}<textarea class="field note" data-txt="sknote" aria-label="What should change" placeholder="Make this button line up with the text">${esc(st('sknote',''))}</textarea>${wrap(chip('shot','','Take screenshot'),chip('markUndo','','Undo'),main('sketchCopy','','Copy both'))}${wrap(chip('sketchCue','','Add to Project queue'))}</div></div>`],
['dictate','Dictation rules','waveform','Capture','works','Cleans up spoken text: removes ums, fixes names, and turns spoken punctuation into real punctuation.',()=>two(`<textarea class="field note" data-live="speech" aria-label="Spoken text">${esc(st('speech',SPEECH))}</textarea>`,`<div data-out="speech">${OUT.speech()}</div>`)+wrap(main('speechCopy','','Copy clean text'))
  +`<h3>Words to fix</h3>`+fixes().map(([a,b],n)=>line(esc(a),'becomes '+esc(b),chip('fixDel',n,'Delete'))).join('')+`<form class="wrap" data-form="fix"><input class="field" name="v" placeholder="heard = written" aria-label="Heard, equals sign, written" autocomplete="off"><button class="chip">Add word</button></form>`
  +(P.said?.length?`<h3>History</h3><p>${P.saidWords} words, about ${Math.max(1,Math.round(P.saidWords*(1/40-1/150)))} min of typing saved.</p>`+P.said.map(t=>line(esc(t),'',chip('copyT',t,'Copy'))).join('')+wrap(chip('saidClear','','Clear history')):'')],
['goals','Focus goals','target','Work','works','Goals for one focus session, and a break that fits its length.',()=>{const g=L('goals'),done=g.filter(x=>x.d).length,f=S.focus;
  return (f?line(esc(f.name),'',`<b class="num" data-left>${clock(left())}</b>`)+wrap(chip('more15','','Keep going +15'),chip('finish','',f.rest?'End break':'Finish early')):P.last?line('Session complete',esc(P.last.name))+wrap(main('rest','',`Take a ${brk(P.last.len/6e4)} min break`),chip('again','','Back to '+esc(P.last.name))):'')
  +addForm('goals','Add a goal','Add goal')+g.map((x,n)=>line(x.d?`<s>${esc(x.t)}</s>`:esc(x.t),'',chip('goalDo',n,x.d?'Not done yet':'Cross off')+chip('rm','goals='+n,'Delete'))).join('')+(g.length?`<p>${done} of ${g.length} done. ${st('rounds',0)} ${st('rounds',0)===1?'session':'sessions'} finished today.</p>`:'')+(f||P.last?'':wrap(main('goalGo','','Start 25 min')))}],
['storage','Storage cleanup','hard-drive','System','sample','Finds caches that are safe to clear because their app rebuilds or downloads them again. It measures and never deletes.',()=>{const s=BR?P.sto:{drive:'C:',free:84e9,total:512e9,items:[{name:'npm cache',info:'Downloaded again when needed',bytes:3.1e9},{name:'Gradle',info:'Downloaded again when needed',bytes:2.2e9}]};
  if(!s)return wrap(P.stoBusy?'<p role="status">Measuring. This can take a minute.</p>':main('stoScan','','Measure this PC'));
  return `<h3>${gb(s.free)} free of ${gb(s.total)} on ${esc(s.drive)}</h3><p>${gb(s.items.reduce((a,x)=>a+x.bytes,0))} could be cleared.</p>`+s.items.map(x=>entry(esc(x.name),esc(x.info),`<span class="num">${size(x.bytes).replace(/(\d+)\.\d MB/,(m,n)=>n>999?(n/1e3).toFixed(1)+' GB':n+' MB')}</span>`+(x.path?chip('agFolder',x.path,'Open folder'):''))).join('')+(BR?wrap(chip('stoScan','','Measure again')):'')}],
['look','Notch layout','frame-corners','Extras','works','Where the notch sits and how much room it takes.',()=>pick('place',['Notch','Floating'],themePlace())+pick('bulk',['Regular','Mini'],'Regular')+range('wide','Extra width when closed',0,160,' px')+(st('place',themePlace())==='Floating'?range('gap','Distance from the top',8,24,' px'):'')+line('Hide when nothing is happening','point at the top edge to bring it back',toggle('tuck','Hide when nothing is happening',false))]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
LISTS.goals=[{t:'Write the outline',d:false}];
KEYS.cue=['Project queue','Ctrl+Shift+K'];
Object.assign(SNAP,{'Left third':[0,0,33.4,100],'Centre third':[33.3,0,33.4,100],'Centre half':[25,0,50,100]});

/* ---------- actions ---------- */
const cueAt=n=>cue().items[n], cueSet=f=>(n,b)=>{f(n,b);render()};
const cuePrompt=x=>copyText(x.t);
const rest=(name,len,isRest)=>{startFocus(name,len);S.focus.rest=isRest;P.last=null;render()};
Object.assign(FA,{
  cueAt:cueSet(f=>{cue().at=f;P.cueOpen=null;P.cueq=''}), cueMore:cueSet(n=>{P.cueOpen=P.cueOpen===+n?null:+n}), cueDo:cueSet(n=>{const x=cueAt(n);x.d=!x.d;P.cueOpen=null}),
  cueCopy:v=>{const [n,fin]=v.split('='),x=cueAt(n);copyText(x.t).then(()=>{if(fin){x.d=true;P.cueOpen=null}status('Copied')},()=>status('Copy blocked'))},
  cueFocus:n=>{startFocus(cueAt(n).t.split('\n')[0].slice(0,60),25*6e4);go('focus')}, cueUp:cueSet(n=>{const c=cue();c.items.unshift(...c.items.splice(n,1));P.cueOpen=null}),
  cueKind:cueSet(n=>{const x=cueAt(n);x.k=KIND[(KIND.indexOf(x.k||guess(x.t))+1)%4]}), cueMove:cueSet(v=>{const [n,f]=split(v);cueAt(n).f=f;P.cueOpen=null}), cueDel:cueSet(n=>{cue().items.splice(n,1);P.cueOpen=null}),
  cueDrop:f=>{const c=cue();c.items.forEach(x=>{if(x.f===f)x.f='Inbox'});c.folders=c.folders.filter(x=>x!==f);c.at='Inbox';status('Project removed. Its items are in the Inbox')},
  async sketchCopy(){const b=await markBlob();if(!b)return status('Take a screenshot first, then draw on it');const t=st('sknote','').trim();
    try{await navigator.clipboard.write([new ClipboardItem({'image/png':b,...(t&&{'text/plain':new Blob([t],{type:'text/plain'})})})]);status('Copied. Paste it into your agent')}catch{status('Copy blocked')}},
  async sketchCue(){const b=await markBlob();if(!b)return status('Take a screenshot first, then draw on it');cue().items.unshift({t:st('sknote','').trim()||'Screenshot',k:'Prompt',f:cue().at,img:URL.createObjectURL(b)});P.sknote='';P.strokes=[];status('Added to '+cue().at)},
  speechCopy(){const t=tidySpeech(st('speech',SPEECH),fixes()).t;if(!t)return;P.said=[t,...(P.said||[])].slice(0,5);P.saidWords=st('saidWords',0)+t.split(/\s+/).length;FA.copyT(t)}, saidClear:()=>{P.said=[];P.saidWords=0;render()}, fixDel:n=>{fixes().splice(n,1);render()},
  goalDo:n=>{const x=L('goals')[n];x.d=!x.d;render()}, goalGo:()=>{const x=L('goals').find(x=>!x.d);rest(x?.t||'Deep work',25*6e4)}, more15(){for(let k=0;k<3;k++)FA.more5()}, rest:()=>{const l=P.last;rest('Break',brk(l.len/6e4)*6e4,l)}, again:()=>rest(P.last.name,P.last.len),
  async stoScan(){P.sto=null;P.stoBusy=1;render();try{P.sto=await bridge('/storage')}catch(e){status(e.message)}P.stoBusy=0;if(S.feat==='storage'&&S.view==='feat')render()},
  mixReset:()=>{for(const k of ['m1','m2','m3','m4'])P[k]=100;render()}
});
FORM.cue=v=>{if(!v&&!P.cueImg)return;const c=cue();c.items.push({t:v||'Picture',f:c.at,img:P.cueImg});P.cueImg=null;P.cueq='';render();body.querySelector('[data-cue]')?.focus()};
FORM.cueFolder=v=>{const c=cue();if(!v)return;if(!c.folders.includes(v))c.folders.push(v);c.at=v;P.cueNew=false;render()};
FORM.fix=v=>{const [a,b]=split(v).map(x=>x.trim());if(!a||!b)return status('Type: heard = written');fixes().push([a,b]);render()};
// called when a focus session ends, so Focus goals can offer the right break
function roundDone(f){if(plusRound(f))return;if(f.rest){P.last=f.rest;return}P.last={name:f.name,len:f.len};P.rounds=st('rounds',0)+1}

function applyLook(){
  const c=S.view==='closed', fl=st('place',themePlace())==='Floating', quiet=c&&!S.hint&&!P.dev&&!S.hud&&!S.done&&!S.focus&&!S.playing&&!AG.pending?.some(()=>BR)&&!agClosed('work')&&!plusClosed();
  notch.classList.toggle('floating',fl);notch.classList.toggle('mini',c&&st('bulk','Regular')==='Mini');notch.classList.toggle('tuck',quiet&&st('tuck','Off')==='On');
  notch.classList.toggle('mono',on_('mono','Off'));notch.classList.toggle('nolab',!on_('tabn'));
  notch.style.top=fl?st('gap',8)+'px':'';
  if(c){const v=k=>parseFloat(notch.style.getPropertyValue(k));notch.style.setProperty('--w',v('--w')+ +st('wide',0)+'px');if(st('bulk','Regular')==='Mini'&&!S.hint&&!P.dev)notch.style.setProperty('--h','26px')}
}
function initNano(){
  if(BR)F.find(f=>f.id==='storage').tag='works';
  body.addEventListener('paste',e=>{const f=e.target.matches('[data-cue]')&&[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));if(!f)return;e.preventDefault();P.cueImg=URL.createObjectURL(f);const v=e.target.value;render();const n=body.querySelector('[data-cue]');n.value=v;n.focus()});
  // drag the sample window to the notch, then drop it on a layout
  const w=$('#win');let d=null;const lay=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest('.lay');
  w.addEventListener('pointerdown',e=>{if(e.button||e.target.closest('button'))return;const r=w.getBoundingClientRect();d=[e.clientX-r.x,e.clientY-r.y];w.setPointerCapture(e.pointerId);w.style.transition='none'});
  w.addEventListener('pointermove',e=>{if(!d)return;w.style.left=e.clientX-d[0]+'px';w.style.top=Math.max(0,e.clientY-d[1])+'px';
    if(e.clientY<24&&S.feat+S.view!=='snapfeat')FA.feat('snap');for(const b of body.querySelectorAll('.lay'))b.classList.toggle('over',b===lay(e))});
  for(const ev of ['pointerup','pointercancel'])w.addEventListener(ev,e=>{if(!d)return;d=null;w.style.transition='';const b=ev==='pointerup'&&lay(e);if(b)FA.snap(b.dataset.id)});
}

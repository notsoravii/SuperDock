/* SuperDock: project queue, sketches, dictation rules, focus goals, storage and the notch layout. Loaded after agents.js. */
const cue=()=>P.cue??={at:'Inbox',folders:['Inbox'],items:[]};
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
const fixes=()=>P.fixes??=[['super dock','SuperDock']];

OUT.cue=()=>{const c=cue(),q=st('cueq','').toLowerCase(),xs=c.items.filter(x=>q?x.t.toLowerCase().includes(q):x.f===c.at).sort((a,b)=>!!a.d-!!b.d);
  return xs.map(x=>{const n=c.items.indexOf(x),open=P.cueOpen===n,k=x.k||guess(x.t);
    return `<div class="agr">${x.img?`<img src="${esc(pic(x.img))}" alt="">`:''}<div><b class="${x.d?'done':''}">${esc(x.t)}</b><small>${k}${q?', '+esc(x.f):''}</small></div>${chip('cueDo',n,x.d?'Reopen':'Done')}${chip('cueCopy',n,'Copy')}${chip('cueMore',n,open?'Less':'More',open)}</div>`
      +(open?wrap(chip('cueCopy',n+'=done','Copy and finish'),chip('cueFocus',n,'Focus 25 min'),chip('cueUp',n,'Move to top'),chip('cueKind',n,'Make it '+(k==='To-do'?'a prompt':k==='Prompt'?'an idea':k==='Idea'?'a link':'a to-do')),...c.folders.filter(f=>f!==x.f).map(f=>chip('cueMove',n+'='+f,'Move to '+esc(f))),chip('cueDel',n,'Delete')):'')}).join('')||`<p>${q?'Nothing matches.':'Nothing here yet.'}</p>`};
OUT.speech=()=>{const r=tidySpeech(st('speech',''),fixes());return `<pre>${esc(r.t)}</pre>${r.enter?'<p>Then presses Enter to send it.</p>':''}`};
const gb=b=>(b/1e9).toFixed(b<1e10?1:0)+' GB';

F.push(...[
['cue','Project queue','kanban','Work','','To-dos, prompts and pictures for each project, in the order you need them. Paste a picture into the box to attach it.',()=>{const c=cue(),open=f=>c.items.filter(x=>x.f===f&&!x.d).length;
  return `<div class="wrap" role="group">${c.folders.map(f=>chip('cueAt',f,esc(f)+(open(f)?' '+open(f):''),c.at===f)).join('')}${chip('tog','cueNew',P.cueNew?'Cancel':'New project')}${c.at!=='Inbox'?chip('cueDrop',c.at,'Remove project'):''}</div>`
  +(P.cueNew?`<form class="wrap" data-form="cueFolder"><input class="field" name="v" maxlength="40" placeholder="Project name" aria-label="Project name" autocomplete="off"><button class="chip go">Add project</button></form>`:`<form class="wrap" data-form="cue"><input class="field" name="v" data-cue placeholder="${P.cueImg?'Picture attached. Say what it is':'Add to '+esc(c.at)}" aria-label="Add to ${esc(c.at)}" autocomplete="off"><button class="chip go">Add</button></form>`)
  +`<input class="field" data-live="cueq" data-to="cue" value="${esc(st('cueq',''))}" placeholder="Search every project" aria-label="Search every project" autocomplete="off"><div data-out="cue" class="live">${OUT.cue()}</div>`}],
['sketch','Sketch for agents','scribble-loop','Work','','Draw on your latest screenshot, say what should change, and paste both into your coding agent.',()=>!markItem()?wrap(main('shot','','Take screenshot')):`<div class="mk"><div class="paper"><img src="${esc(pic(markItem()?.path))}" alt="Picture to draw on"><canvas width="640" height="360" data-mark></canvas></div><div>${markTools()}<textarea class="field note" data-txt="sknote" aria-label="What should change" placeholder="Make this button line up with the text">${esc(st('sknote',''))}</textarea>${wrap(chip('shot','','Take screenshot'),chip('markUndo','','Undo'),main('sketchCopy','','Copy both'))}${wrap(chip('sketchCue','','Add to Project queue'))}</div></div>`],
['dictate','Dictation rules','waveform','Capture','','Cleans up spoken text: removes ums, fixes names, and turns spoken punctuation into real punctuation.',()=>two(`<textarea class="field note" data-live="speech" aria-label="Spoken text" placeholder="Paste or type spoken text, such as: um so call the office full stop">${esc(st('speech',''))}</textarea>`,`<div data-out="speech">${OUT.speech()}</div>`)+wrap(main('speechCopy','','Copy clean text'))
  +`<h3>Words to fix</h3>`+fixes().map(([a,b],n)=>line(esc(a),'becomes '+esc(b),chip('fixDel',n,'Delete'))).join('')+`<form class="wrap" data-form="fix"><input class="field" name="v" placeholder="heard = written" aria-label="Heard, equals sign, written" autocomplete="off"><button class="chip">Add word</button></form>`
  +(P.said?.length?`<h3>History</h3><p>${P.saidWords} words, about ${Math.max(1,Math.round(P.saidWords*(1/40-1/150)))} min of typing saved.</p>`+P.said.map(t=>line(esc(t),'',chip('copyT',t,'Copy'))).join('')+wrap(chip('saidClear','','Clear history')):'')],
['goals','Focus goals','target','Work','','Goals for one focus session, and a break that fits its length.',()=>{const g=L('goals'),done=g.filter(x=>x.d).length,f=S.focus;
  return (f?line(esc(f.name),'',`<b class="num" data-left>${clock(left())}</b>`)+wrap(chip('more15','','Keep going +15'),chip('finish','',f.rest?'End break':'Finish early')):P.last?line('Session complete',esc(P.last.name))+wrap(main('rest','',`Take a ${brk(P.last.len/6e4)} min break`),chip('again','','Back to '+esc(P.last.name))):'')
  +(dayTurn(),addForm('goals','Add a goal','Add goal'))+g.map((x,n)=>line(x.d?`<s>${esc(x.t)}</s>`:esc(x.t),'',chip('goalDo',n,x.d?'Not done yet':'Cross off')+chip('rm','goals='+n,'Delete'))).join('')+(g.length?`<p>${done} of ${g.length} done. ${st('rounds',0)} ${st('rounds',0)===1?'session':'sessions'} finished today.</p>`:'')+(f||P.last?'':wrap(main('goalGo','','Start 25 min')))}],
['storage','Storage cleanup','hard-drive','System','','Finds caches and temporary files that apps make again by themselves. You choose what goes.',()=>storageBody()],
['look','Notch layout','frame-corners','Extras','','Where the notch sits and how much room it takes. You can also drag the closed notch anywhere.',()=>pick('place',['Notch','Floating'],themePlace())+pick('bulk',['Regular','Mini','Circle'],'Regular')+(st('bulk','Regular')==='Circle'?'':range('wide','Extra width when closed',0,160,' px'))+(st('place',themePlace())==='Floating'?range('gap','Distance from the top',8,24,' px')+wrap(chip('placeBack','','Back to the middle')):'')+line('Hide when nothing is happening','point at the top edge to bring it back',toggle('tuck','Hide when nothing is happening',false))+line('Screen','',chip('toScreen','pointer','Move to the screen with the pointer')+chip('toScreen','main','Main screen'))]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));
KEYS.cue=['Project queue','Ctrl+Shift+K'];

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
  async sketchCopy(){try{const b=await markBlob();if(!b)return status('Take a screenshot first, then draw on it');const t=st('sknote','').trim();await call('active');
    try{await navigator.clipboard.write([new ClipboardItem({'image/png':b,...(t&&{'text/plain':new Blob([t],{type:'text/plain'})})})]);status('Copied. Paste it into your agent')}
    catch{await call('copy_picture',{path:(await put('Sketch.png',b,'work')).path});status('The picture is copied. Copy your text as a second step')}}catch(e){status(why(e))}},
  async sketchCue(){try{const b=await markBlob();if(!b)return status('Take a screenshot first, then draw on it');const f=await put('Sketch.png',b,'clips');cue().items.unshift({t:st('sknote','').trim()||'Screenshot',k:'Prompt',f:cue().at,img:f.path});P.sknote='';P.strokes=[];status('Added to '+cue().at)}catch(e){status(why(e))}},
  speechCopy(){const t=tidySpeech(st('speech',''),fixes()).t;if(!t)return;P.said=[t,...(P.said||[])].slice(0,5);P.saidWords=st('saidWords',0)+t.split(/\s+/).length;FA.copyT(t)}, saidClear:()=>{P.said=[];P.saidWords=0;render()}, fixDel:n=>{fixes().splice(n,1);render()},
  goalDo:n=>{const x=L('goals')[n];x.d=!x.d;render()}, goalGo:()=>{const x=L('goals').find(x=>!x.d);rest(x?.t||'Deep work',25*6e4)}, more15(){for(let k=0;k<3;k++)FA.more5()}, rest:()=>{const l=P.last;rest('Break',brk(l.len/6e4)*6e4,l)}, again:()=>rest(P.last.name,P.last.len),
  placeBack(){P.at=null;P.place='Floating';render()}, toScreen:async to=>{if(await ask('screen',{to}))P.screen=to}
});
FORM.cue=v=>{if(!v&&!P.cueImg)return;const c=cue();c.items.push({t:v||'Picture',f:c.at,img:P.cueImg});P.cueImg=null;P.cueq='';render();body.querySelector('[data-cue]')?.focus()};
FORM.cueFolder=v=>{const c=cue();if(!v)return;if(!c.folders.includes(v))c.folders.push(v);c.at=v;P.cueNew=false;render()};
FORM.fix=v=>{const [a,b]=split(v).map(x=>x.trim());if(!a||!b)return status('Type: heard = written');fixes().push([a,b]);render()};
// called when a focus session ends, so Focus goals can offer the right break
function roundDone(f){if(plusRound(f))return;if(f.rest){P.last=f.rest;return}P.last={name:f.name,len:f.len};P.rounds=st('rounds',0)+1}

const round=()=>st('bulk','Regular')==='Circle';
const roundFace=()=>{const p=AG.pending.length,t=firstTm();return p?i('robot'):N.jobs.size?`<span class="ring">${ring(lastJob().part)}</span>`:S.hud?i(S.hud[0]):P.rec?'<i class="pulse"></i>':S.focus?`<span class="ring">${ring(left()/S.focus.len)}</span>`:t?`<span class="ring">${still(tmLeft(t)/t.len)}</span>`:S.playing&&S.set.music?cover(S.song):`<span class="num rclock">${hm(new Date())}</span>`};
function applyLook(){
  const c=S.view==='closed',small=c&&st('bulk','Regular')==='Mini',quiet=c&&!P.dev&&!S.hud&&!S.done&&!S.focus&&!S.playing&&!AG.pending.length&&!N.jobs.size&&!agClosed('work')&&!plusClosed();
  notch.classList.toggle('compact',small);notch.classList.toggle('tuck',quiet&&on_('tuck','Off')&&st('place',themePlace())!=='Floating');
  notch.classList.toggle('mono',on_('mono','Off'));notch.classList.toggle('nolab',!on_('tabn'));
  if(c&&!round()){notch.style.setProperty('--w',px('--w')+ +st('wide',0)+'px');if(small&&!P.dev)notch.style.setProperty('--h','26px')}
}
function initIsland(){
  body.addEventListener('paste',e=>{const f=e.target.matches('[data-cue]')&&[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));if(!f)return;e.preventDefault();put('Picture.png',f,'clips').then(x=>{P.cueImg=x.path;const v=e.target.value;render();const n=body.querySelector('[data-cue]');if(n){n.value=v;n.focus()}},x=>status(why(x)))});
}

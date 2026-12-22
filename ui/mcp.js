/* SuperDock: the page of the MCP server, which lets AI tools on this PC search and act through SuperDock. Loaded after native.js.
   Rust decides everything. This page shows the state and passes on what the person chooses. */
const MC={asks:[]};
const mcCan={read:'Read files',search:'Search',files:'Change files',desktop:'Use the desktop',advanced:'Close apps and see system details'};
const mcDoing={off:'Off',paused:'Paused',scanning:'Looking through your folders',updating:'Adding changes',reading:'Reading files',ready:'Up to date'};
const count=(n,one)=>`${n.toLocaleString('en')} ${one}${n===1?'':'s'}`;
const mcSw=(a,id,label,on)=>`<button class="chip" data-act="${a}" data-id="${esc(id)}" role="switch" aria-checked="${on}" aria-pressed="${on}" aria-label="${label}">${on?'On':'Off'}</button>`;
const mcAsk=a=>`<section class="agc"><h3>${esc(a.client)} wants to ${esc(a.title)}</h3><pre class="code">${esc(a.detail)}</pre>${wrap(main('mcYes',a.id,'Allow'),chip('mcNo',a.id,'Do not allow'))}<small>No answer within 50 seconds means no.</small></section>`;

const MCV={
  Status(m){const x=m.index,live=m.clients.flatMap(c=>c.live.map(l=>({...l,c:c.name})));
    return line('MCP server',m.on?(m.running.http||m.running.stdio?'running, only on this PC':'starting'):'off',mcSw('mcSet','on','MCP server',m.on))
      +(m.error?`<p class="risk" role="alert">${i('warning')}${esc(m.error)}</p>`:'')
      +(m.on?'':'<p>Turn it on to let AI tools such as Claude Code or Cursor use this PC through SuperDock. They reach only the folders you add, and each one gets only what you allow.</p>')
      +line('STDIO','the client starts the connection',mcSw('mcSet','stdio','STDIO',m.stdio))
      +line('HTTP',m.http?esc(m.url):'off',(m.http?chip('copyT',m.url,'Copy address'):'')+mcSw('mcSet','http','HTTP',m.http))
      +(m.http?`<form class="wrap" data-form="mcPort"><input class="field" name="v" inputmode="numeric" maxlength="5" value="${m.port}" aria-label="Port" autocomplete="off"><button class="chip">Change port</button></form>`:'')
      +`<h3>Connected now</h3>`+(live.map(l=>entry(esc(l.c),`${esc(l.as)} over ${l.via}, since ${hm(new Date(l.since))}`)).join('')||'<p>Nothing is connected.</p>')
      +`<h3>File index</h3>`+line(mcDoing[x.doing]||'',`${count(x.files,'file')}, ${count(x.read,'file')} with searchable text, ${size(x.bytes)}`,'')
      +(x.waiting?`<p>${count(x.waiting,'file')} still to read.</p>`:'')
      +wrap(chip('mcSet','paused',m.paused?'Resume':'Pause',m.paused),chip('mcSet','gentle',m.gentle?'Works gently':'Works at full speed',m.gentle),chip('mcAgain','','Make it again'))},
  Folders(m){
    return '<p>Clients reach only these folders. Windows, installed programs and files with keys stay closed.</p>'
      +m.folders.map(f=>entry(esc(f.path),!f.there?'Not here right now':f.system?'A protected folder. It can only be read':f.write?'Clients with permission can change files here':'Can only be read',(f.system?'':chip('mcWrite',f.path,f.write?'Changes allowed':'Read only',f.write))+chip('mcOut',f.path,'Remove'))).join('')
      +wrap(main('mcIn','','Choose folder'),...m.suggest.map(s=>chip('mcIn',s.path,esc(s.name))))
      +`<h3>Left out</h3><p>A name such as private, or a full path. Folders that tools fill, such as node_modules and target, are always left out.</p>`
      +(m.skip.length?wrap(...m.skip.map(s=>chip('mcUnskip',s,esc(s)+' &times;'))):'')
      +`<form class="wrap" data-form="mcSkip"><input class="field" name="v" maxlength="260" placeholder="Name or path" aria-label="Name or path to leave out" autocomplete="off"><button class="chip">Leave out</button></form>`},
  Clients(m){
    return (m.clients.map(c=>{const open=P.mcOpen===c.id;
      return entry(esc(c.name),`${c.live.length?'Connected':c.seen?'Last used '+ago(c.seen):'Not used since SuperDock started'}. ${c.can.length?c.can.map(k=>mcCan[k]).join(', '):'No permissions'}`,chip('mcOpen',c.id,open?'Close':'Open',open))+(open?mcOne(m,c):'')}).join('')||'<p>Add the AI tool you use. It starts with permission to read and search, nothing more.</p>')
      +`<h3>Add a client</h3>`+wrap(...m.kinds.map(k=>chip('mcAdd',k.id,esc(k.name))))},
  Tools(m){
    return Object.entries({'':'Always',...mcCan}).map(([k,n])=>`<h3>${n}</h3>`+m.tools.filter(t=>(t.can||'')===k).map(t=>entry(`<span class="mono">${t.name}</span>`,esc(t.about))).join('')).join('')},
  Log(){
    return (N.mcLog||[]).map(({at,data:d})=>entry(`${esc(d.client)}: <span class="mono">${esc(d.tool)}</span>`,esc(d.ok?d.about:d.why||'Did not work'),`<small>${d.ok?'':'<em class="minus">failed</em> '}${ago(at)}</small>`)).join('')||'<p>Everything clients do will be listed here.</p>'}
};
const mcWay=m=>{const w=st('mcway','STDIO');return w==='STDIO'&&!m.stdio?'HTTP':w==='HTTP'&&!m.http?'STDIO':w};
function mcOne(m,c){
  const s=N.mcSnip?.id===c.id&&N.mcSnip.way===mcWay(m)?N.mcSnip:null;
  return `<section class="agc"><p class="q">What it may do</p>${wrap(...Object.entries(mcCan).map(([k,n])=>chip('mcCan',c.id+'|'+k,n,c.can.includes(k))))}<small>Replacing or deleting a file and closing an app always ask you first.</small>
    <p class="q">Folders</p>${wrap(chip('mcAll',c.id,'All folders',!c.folders),...m.folders.map(f=>chip('mcDir',c.id+'|'+f.path,esc(f.path),!!c.folders?.includes(f.path))))}
    <p class="q">Connect</p>${wrap(...['STDIO','HTTP'].filter(w=>m[w.toLowerCase()]).map(w=>chip('set','mcway='+w,w,mcWay(m)===w)))}
    ${wrap(c.file?main('mcWrite1',c.id,c.set?'Update its settings':'Add to its settings'):'',c.file&&c.set?chip('mcUnset',c.id,'Take out'):'',chip('mcShow',c.id,s?'Hide the text':'Show the text'),s?chip('mcCopy',c.id,'Copy'):'',chip('mcTest',c.id,N.mcBusy?'Testing':'Test'))}
    ${s?`<pre class="code">${esc(s.text)}</pre>${s.file?`<small>It belongs in ${esc(s.file)}. ${esc(s.then)}</small>`:`<small>${esc(s.then)}</small>`}`:c.file?`<small>${c.set?'SuperDock is in ':'SuperDock can add itself to '}${esc(c.file)}</small>`:''}
    ${wrap(chip('mcKey',c.id,'New key'),chip('mcDel',c.id,'Remove client'))}</section>`}
const mcBody=()=>MC.asks.map(mcAsk).join('')+(N.mcp?pick('mctab',Object.keys(MCV),'Status')+`<div class="ag">${MCV[st('mctab','Status')](N.mcp)}</div>`:wait);

F.push({id:'mcp',name:'MCP server',icon:'terminal-window',cat:'Work',tag:'',desc:'Lets the AI tools you choose search this PC and use SuperDock.',body:mcBody});
LOAD.mcp=again('mcp',3000,async()=>{N.mcp=await call('mcp_state');MC.asks=N.mcp.asks;if(st('mctab','Status')==='Log')N.mcLog=await call('log',{kind:'mcp'})});

/* ---------- a client asks for something that cannot be undone easily ---------- */
const mcWaiting=()=>MC.asks.length>0&&S.view==='feat'&&S.feat==='mcp';
const mcClosed=()=>{const a=MC.asks[0];return a?`<button class="closed ask" data-act="feat" data-id="mcp"><span class="lead">${i('terminal-window')}<span class="name">${esc(a.client)} needs you</span></span><span class="name r">${esc(a.title)}</span></button>`:''};
ON.mcp=({asks})=>{const known=new Set(MC.asks.map(a=>a.id)),fresh=asks.some(a=>!known.has(a.id));MC.asks=asks;
  if(fresh){if(on_('agSound'))chime();if(!P.lock&&!P.idle&&!(S.view==='feat'&&S.feat==='mcp')){if(S.view==='closed'||!typingIn())return FA.feat('mcp');status(`${asks[0].client} needs you. Open MCP server`)}}
  if(S.view==='feat'&&S.feat==='mcp')reload();else if(S.view==='closed')render()};
ON.mcp_open=({id})=>{if(appOf(id)&&!P.lock)FA.feat(id)};

/* ---------- what the buttons do ---------- */
const mcTake=async(name,args,good)=>{const r=await ask(name,args,good);if(r?.clients){N.mcp=r;MC.asks=r.asks;render()}else if(r!=null)await reload();return r};
const mcFind=id=>N.mcp.clients.find(c=>c.id===id);
const mcWayId=()=>mcWay(N.mcp).toLowerCase();
Object.assign(FA,{
  mcSet:k=>mcTake('mcp_set',{[k]:!N.mcp[k]}), mcAgain:()=>ask('mcp_reindex',{},'The index is being made again'),
  mcYes:id=>act('mcp_answer',{id:+id,yes:true}), mcNo:id=>act('mcp_answer',{id:+id,yes:false}),
  async mcIn(path){path||=(await pickFile({folder:true}))[0]?.path;if(path)mcTake('mcp_folder',{path},'Added. It is read only until you allow changes')},
  mcOut:path=>mcTake('mcp_folder',{path,remove:true}), mcWrite:path=>mcTake('mcp_folder',{path,write:!N.mcp.folders.find(f=>f.path===path).write}),
  mcUnskip:t=>mcTake('mcp_skip',{list:N.mcp.skip.filter(s=>s!==t)}),
  async mcAdd(kind){const id=await ask('mcp_client_add',{kind});if(id){P.mcOpen=id;await reload()}},
  mcOpen:id=>{P.mcOpen=P.mcOpen===id?null:id;N.mcSnip=null;render()},
  mcCan:v=>{const [id,k]=v.split('|'),can=mcFind(id).can;mcTake('mcp_client_set',{id,can:can.includes(k)?can.filter(x=>x!==k):[...can,k]})},
  mcAll:id=>mcTake('mcp_client_set',{id,folders:mcFind(id).folders?null:N.mcp.folders.map(f=>f.path)}),
  mcDir:v=>{const n=v.indexOf('|'),id=v.slice(0,n),p=v.slice(n+1),f=mcFind(id).folders||[];mcTake('mcp_client_set',{id,folders:f.includes(p)?f.filter(x=>x!==p):[...f,p]})},
  mcWrite1:id=>mcTake('mcp_write',{id,way:mcWayId(),on:true},'Added. A copy of its old settings is next to them'), mcUnset:id=>mcTake('mcp_write',{id,on:false},'Taken out'),
  async mcShow(id){if(N.mcSnip?.id===id&&N.mcSnip.way===mcWay(N.mcp)){N.mcSnip=null;return render()}const s=await ask('mcp_snippet',{id,way:mcWayId()});if(s){N.mcSnip={...s,id,way:mcWay(N.mcp)};render()}},
  mcCopy:()=>ask('copy',{text:N.mcSnip.text,private:true},'Copied'),
  async mcTest(id){if(N.mcBusy)return;N.mcBusy=true;render();const r=await ask('mcp_test',{id,way:mcWayId()});N.mcBusy=false;if(r)status(`It works. ${count(r.tools,'tool')}, ${r.ms} ms`);render()},
  mcKey:async id=>{if(await ask('mcp_client_key',{id},'New key made. HTTP settings with the old one no longer work'))N.mcSnip=null;reload()},
  mcDel:id=>{P.mcOpen=null;N.mcSnip=null;mcTake('mcp_client_remove',{id},'Removed')}
});
Object.assign(FORM,{
  mcPort:v=>mcTake('mcp_set',{port:+v||0},'Port changed. Update the settings of clients that use HTTP'),
  mcSkip:v=>v&&mcTake('mcp_skip',{list:[...N.mcp.skip,v]})
});
// Rust answers clients that look for SuperDock's own tools
const initMcp=()=>call('mcp_catalog',{list:F.map(f=>({id:f.id,name:f.name,group:f.cat,about:f.desc||''}))}).catch(e=>console.warn(why(e)));

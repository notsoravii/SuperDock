/* SuperDock: drag something onto the notch and the tools that fit it open. Loaded after features.js. */
const KINDS={image:/^(png|jpe?g|webp|gif|bmp|ico|tiff?)$/,pdf:/^pdf$/,video:/^(mp4|mov|mkv|webm|avi|m4v|wmv)$/,audio:/^(mp3|wav|m4a|flac|ogg|aac|wma)$/,doc:/^(docx?|xlsx?|csv|tsv|pptx?|txt|md|html?|epub|srt|vtt)$/,archive:/^zip$/};
const MIMES={image:/^image\//,pdf:/^application\/pdf/,video:/^video\//,audio:/^audio\//,doc:/word|sheet|excel|presentation|powerpoint|^text\//,archive:/zip/};
const match=(table,s)=>Object.keys(table).find(k=>table[k].test(s))||'other';
const kindFor=x=>x.dir?'other':match(KINDS,ext(x.name));
const same=ks=>ks.every(k=>k===ks[0])?ks[0]:'mixed';
const textKind=t=>/^https?:\/\/\S+$/.test(t)?'link':/^#([\da-f]{3}|[\da-f]{6})$/i.test(t)?'color':'text';

const FITS={
  image:['edit','hidden','convert','shrink','half','turn','clean','bg','ocr','topdf','zip','tray'],
  pdf:['split','pdfmin','rotate','protect','sign','pdftext','copyname','zip','tray'],
  video:['vedit','trim','fit','gif','audio','mute','zip','tray'], audio:['aedit','transcribe','zip','tray'],
  doc:['docs','topdf','copyname','zip','tray'], archive:['unzip','copyname','tray'], other:['open','zip','copyname','tray'],
  text:['clips','notes','copy'], link:['openlink','clips','notes','copy'], color:['clips','copy']
};
const fits=(kind,n)=>n>1?[...(kind==='pdf'?['merge']:kind==='image'?['topdf','convert','shrink']:kind==='video'?['join']:[]),'zip','stack','tray']:FITS[kind];

const first=()=>S.drop.items[0], dropPaths=()=>S.drop.items.map(x=>x.path);
const openF=(id,set,now)=>{Object.assign(P,set);Object.assign(N,now);P.say='';N.made=null;S.back=S.drop?'drop':null;S.feat=id;go('feat');nativeOpen(id)};
const onPdf=mode=>()=>openF('pdf',{pdf:mode},{pdfs:S.drop.items,text:''});
const onClip=mode=>()=>{const xs=S.drop.items;openF('video',{vid:mode});setClip(xs)};
const onImage=(run,set)=>()=>{openF('convert',set,{pics:S.drop.items});if(run)convert(run)};
const ACT={
  edit:['Edit picture','crop',()=>openImage(first(),'Crop')], hidden:['Hide details','eye-slash',()=>openImage(first(),'Hide')],
  convert:['Convert format','swap',onImage()],
  shrink:['Compress','arrows-in-simple',onImage({},{fmt:'JPG',q:60})], half:['Resize to half','resize',onImage({scale:.5})],
  turn:['Rotate right','arrow-clockwise',onImage({turn:true})], clean:['Remove photo info','shield-check',onImage({},{q:95})],
  bg:['Remove background','user-focus',()=>openF('bg',{},{pics:[first()]})],
  ocr:['Copy its text','scan',()=>{openF('ocr');readPicture(first())}],
  topdf:['Turn into PDF','file-pdf',()=>S.drop.kind==='image'?onPdf('Images to PDF')():(openF('docs'),openDoc(first()))], merge:['Merge into one','stack',onPdf('Merge')], split:['Split pages','scissors',onPdf('Split')],
  pdfmin:['Compress','arrows-in-simple',onPdf('Compress')], rotate:['Rotate pages','arrow-clockwise',onPdf('Rotate')], protect:['Add password','lock',onPdf('Protect')],
  sign:['Sign','signature',onPdf('Sign')], pdftext:['Extract text','text-t',onPdf('Extract text')],
  vedit:['Edit video','film-slate',()=>{openF('vedit');setVideo([first()])}], aedit:['Edit sound','waveform',()=>{openF('aedit');openSound(first())}], docs:['Convert document','swap',()=>{openF('docs');openDoc(first())}],
  trim:['Trim','scissors',onClip('MP4')], fit:['Shrink to 25 MB','arrows-in-simple',onClip('Fit 25 MB')], gif:['Make a GIF','gif',onClip('GIF')], audio:['Keep audio only','music-notes',onClip('Audio only')], mute:['Remove sound','speaker-slash',onClip('Mute')], join:['Join videos','film-strip',onClip('Join')],
  transcribe:['Turn into text','microphone',()=>{openF('voice');transcribe(first())}],
  unzip:['Unpack','folder-open',async()=>made(await work('Unpacking','unzip',{path:first().path}),'Unpacked to Downloads')],
  zip:['Zip','file-zip',async()=>made(await work('Zipping','zip',{paths:dropPaths()}),'Saved to Downloads')],
  stack:['Make a stack','stack',()=>{const xs=S.drop.items;S.tray=[item({type:'stack',files:xs}),...S.tray.filter(x=>!xs.includes(x))];go('tray')}],
  copyname:['Copy name','copy',()=>FA.copyT(first().name)],
  open:['Open','arrows-out-simple-bold',()=>ask('open',{path:first().path},'Opened')],
  tray:['Open in Tray','tray',()=>go('tray')],
  clips:['Save to Clips','clipboard-text',()=>addClip({type:S.drop.kind,text:S.drop.text})],
  notes:['Add to Notes','note-pencil',()=>FA.noteText(S.drop.text)],
  copy:['Copy','copy',()=>FA.copyT(S.drop.text)],
  openlink:['Open link','share',()=>ask('open_link',{url:S.drop.text},'Opened')]
};
// every tool that makes a file ends here: the file goes to the Tray and the tool shows what can be done with it
function made(got,msg){
  if(!got)return null;const fs=(Array.isArray(got)?got:[got]).map(f=>Object.assign(file(f),{url:f.url}));if(!fs.length){status('Nothing was made');return null}
  N.made=fs;S.tray=[fs.length>1?item({type:'stack',files:fs}):fs[0],...S.tray];status(msg||'Saved to Downloads');return fs;
}
const madeRow=()=>N.made?.length?N.made.slice(0,3).map(f=>line(esc(f.name),f.dir?'folder':f.from?`${size(f.from)} to ${size(f.size)}`:size(f.size),chip('openPath',f.path,'Open')+chip('revealPath',f.path,'Show in folder'))).join('')+(N.made.length>3?`<p>and ${N.made.length-3} more, together in the Tray</p>`:''):'';

/* ---------- pictures of files ---------- */
// asks Windows once for a small picture, then draws again. Returns nothing until it is there
function thumb(x){
  if(!x.path||x.dir||!/^(image|video)$/.test(x.type==='image'?'image':kindFor(x)))return x.url&&x.type==='image'?x.url:'';
  if(x.url)return x.url;if(!x.asked){x.asked=true;call('icon',{target:x.path,size:192,thumb:true}).then(u=>{x.url=u;paintSoon()},()=>{})}return '';
}
let paintT;const paintSoon=()=>{clearTimeout(paintT);paintT=setTimeout(()=>{if(!drag&&!typingIn()&&/^(tray|clips|drop|feat)$/.test(S.view))render();dwPaint()},60)};

/* ---------- the list ---------- */
const dropFits=()=>fits(S.drop.kind,S.drop.n||1);
const dropCols=()=>{const n=dropFits().length;return n>5?Math.ceil(n/2):n}; // one full row, or two even ones
const dropHeight=()=>80+Math.ceil(dropFits().length/dropCols())*80+(N.jobs.size||N.made?.length?46:0);
const NAMES={image:'image',pdf:'PDF',video:'video',audio:'audio file',doc:'document',archive:'archive',other:'file',mixed:'files',text:'text',link:'link',color:'colour'};
FV.drop=()=>{
  const d=S.drop, n=d.n||1, x=d.items?.[0];
  const icon=x?(thumb(x)?`<img src="${thumb(x)}" alt="">`:ficon(x)):i(d.pending?'tray-arrow-down':{text:'text-t',link:'link',color:'palette'}[d.kind]);
  const title=d.pending?`Drop on a feature for ${n>1?`these ${n} files`:`this ${NAMES[d.kind]}`}`:n>1?`${n} files`:esc(x?x.name:d.text.slice(0,300));
  const total=x&&d.items.reduce((a,f)=>a+(f.size||0),0);
  const sub=d.pending?(['text','link','color'].includes(d.kind)?'Or drop anywhere here to choose after':'Or drop anywhere here to keep it in the Tray'):x&&total?size(total):'';
  return `<div class="dhead"><span class="dicon">${icon}</span><div><b>${title}</b><small>${sub}</small></div><span role="status" class="stat">${esc(P.say||'')}</span>${ib('go','x-bold','Close','data-id="closed"')}</div>${N.jobs.size?jobBar():madeRow()&&`<div class="fx madefx">${madeRow()}</div>`}
    <div class="dgrid" style="--n:${dropCols()}">${dropFits().map(k=>`<button class="do" data-act="do" data-id="${k}">${i(ACT[k][1])}<span>${ACT[k][0]}</span></button>`).join('')}</div>`;
};
const setDrop=x=>{P.say='';N.made=null;const items=x.files||(x.path?[x]:null);S.drop=items?{items,n:items.length,kind:same(items.map(kindFor))}:{text:x.text,kind:x.type}};
// right after a drop the files are still being looked up, so a tool pressed then runs as soon as they are here
FA.do=k=>{if(S.drop.pending)S.drop.want=k;else ACT[k][2]()};
FA.actions=id=>{const x=[...S.tray,...S.clips].find(x=>x.id==id);if(x){setDrop(x);go('drop')}};
FA.openPath=path=>ask('open',{path});FA.revealPath=path=>ask('reveal',{path});

/* ---------- drag handling, called from the main script ---------- */
let dropT;
function dragKind(dt){
  const fs=[...dt.items].filter(x=>x.kind==='file');
  if(fs.length)return {n:fs.length,kind:same(fs.map(f=>match(MIMES,f.type)))};
  return {n:1,kind:dt.types.includes('text/uri-list')?'link':'text'};
}
function dragEnded(){notch.classList.remove('dropping');if($('#ring').classList.contains('dropping'))closeRing();if(S.view==='drop'&&S.drop.pending)go('closed')}
// returns true when it has handled the event. The Tray keeps its own behaviour so files can still land on a stack
function dragOutside(e,on){
  clearTimeout(dropT);dropT=setTimeout(dragEnded,700); // dragover repeats while a drag is alive, so silence means it left or was cancelled
  if(!$('#ring').hidden)return true; // the ring shows the same tools, so the panel stays closed under it
  if(!on||S.view==='tray')return !on;
  const k=dragKind(e.dataTransfer);
  if(S.view!=='drop'||!S.drop.pending||S.drop.kind!==k.kind||S.drop.n!==k.n){P.say='';N.made=null;S.drop={...k,pending:true};go('drop');return true}
  body.querySelector('.do.over')?.classList.remove('over');e.target.closest?.('.do')?.classList.add('over');
  return true;
}
async function takeDrop(dt,key){
  clearTimeout(dropT);P.say='';const was=S.drop;
  if(dt.files.length){let items;try{items=(await intake(dt.files)).map(file)}catch(e){return note('warning',why(e))}S.tray=[...items,...S.tray];S.undo=null;setDrop({files:items})}
  else{const t=(dt.getData('text/uri-list').split(/\r?\n/).find(l=>l&&l[0]!=='#')||dt.getData('text/plain')).trim();if(!t)return go('closed');setDrop({text:t,type:textKind(t)})}
  key??=was?.want;go('drop');if(key&&dropFits().includes(key))FA.do(key);
}

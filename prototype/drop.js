/* SuperDock prototype: drag something onto the notch and the features that fit it open.
   Loaded after features.js and before the main script in index.html. */
const KINDS={image:/^(png|jpe?g|webp|gif|bmp|heic|avif)$/,pdf:/^pdf$/,video:/^(mp4|mov|mkv|webm|avi)$/,audio:/^(mp3|wav|m4a|flac|ogg)$/,doc:/^(docx?|xlsx?|csv|pptx?|txt|md)$/,archive:/^(zip|rar|7z|tar|gz)$/};
const MIMES={image:/^image\//,pdf:/^application\/pdf/,video:/^video\//,audio:/^audio\//,doc:/word|sheet|excel|presentation|powerpoint|^text\//,archive:/zip|compressed|x-tar/};
const match=(table,s)=>Object.keys(table).find(k=>table[k].test(s))||'other';
const same=ks=>ks.every(k=>k===ks[0])?ks[0]:'mixed';
const textKind=t=>/^https?:\/\/\S+$/.test(t)?'link':/^#([\da-f]{3}|[\da-f]{6})$/i.test(t)?'color':'text';

const FITS={
  image:['convert','shrink','half','turn','clean','bg','ocr','topdf','zip','tray'],
  pdf:['split','pdfmin','rotate','protect','sign','pdftext','copyname','zip','tray'],
  video:['trim','fit','gif','audio','mute','zip','tray'], audio:['trim','transcribe','zip','tray'],
  doc:['topdf','copyname','zip','tray'], archive:['unzip','copyname','tray'], other:['zip','copyname','tray'],
  text:['clips','notes','copy'], link:['clips','notes','copy'], color:['clips','copy']
};
const fits=(kind,n)=>n>1?[...(kind==='pdf'?['merge']:kind==='image'?['topdf']:[]),'zip','stack','tray']:FITS[kind];

const first=()=>S.drop.items[0];
const openF=(id,set)=>{Object.assign(P,set);P.say='';S.back='drop';S.feat=id;go('feat')};
const onPdf=mode=>()=>openF('pdf',{pdf:mode,pdfFile:S.drop.items.length>1?S.drop.items.length+' files':first().name});
const onClip=mode=>()=>openF('video',{...(mode&&{vid:mode}),clip:first().name});
const onImage=o=>()=>{openF('convert',{raw:first().raw||null,rawName:first().name,...o.set});if(o.run&&P.raw)convert(P.raw,o)};
const ACT={
  convert:['Convert format','swap',onImage({})],
  shrink:['Compress','arrows-in-simple',onImage({run:true,set:{fmt:'JPG',q:60}})],
  half:['Resize to half','resize',onImage({run:true,scale:.5})],
  turn:['Rotate right','arrow-clockwise',onImage({run:true,turn:true})],
  clean:['Remove photo info','shield-check',onImage({run:true,set:{q:95}})],
  bg:['Remove background','user-focus',()=>openF('bg',{bg:false})],
  ocr:['Copy its text','scan',()=>openF('ocr')],
  topdf:['Turn into PDF','file-pdf',onPdf('To PDF')], merge:['Merge into one','stack',onPdf('Merge')], split:['Split pages','scissors',onPdf('Split')],
  pdfmin:['Compress','arrows-in-simple',onPdf('Compress')], rotate:['Rotate pages','arrow-clockwise',onPdf('Rotate')], protect:['Add password','lock',onPdf('Protect')],
  sign:['Sign','signature',onPdf('Sign')], pdftext:['Extract text','text-t',onPdf('Extract text')],
  trim:['Trim','scissors',onClip()], fit:['Shrink to 25 MB','arrows-in-simple',onClip('Fit 25 MB')], gif:['Make a GIF','gif',onClip('GIF')], audio:['Keep audio only','music-notes',onClip('Audio only')], mute:['Remove sound','speaker-slash',onClip('Mute')],
  transcribe:['Turn into text','microphone',()=>openF('voice',{voice:false})],
  unzip:['Unpack','folder-open',()=>status('Unpacked (sample)')],
  zip:['Zip','file-zip',()=>{const xs=S.drop.items,name=(xs.length>1?'Files':xs[0].name.replace(/\.[^.]+$/,''))+'.zip';S.tray.unshift(file(name,Math.round(xs.reduce((a,x)=>a+(x.size||0),0)*.9)));status(name+' added to the Tray (sample)')}],
  stack:['Make a stack','stack',()=>{const xs=S.drop.items;S.tray=[item({type:'stack',files:xs}),...S.tray.filter(x=>!xs.includes(x))];go('tray')}],
  copyname:['Copy name','copy',()=>copyText(first().name).then(()=>status('Name copied'),()=>status('Copy blocked'))],
  tray:['Open in Tray','tray',()=>go('tray')],
  clips:['Save to Clips','clipboard-text',()=>addClip({type:S.drop.kind,text:S.drop.text})],
  notes:['Add to Notes','note-pencil',()=>FA.noteText(S.drop.text)],
  copy:['Copy','copy',()=>copyText(S.drop.text).then(()=>status('Copied'),()=>status('Copy blocked'))]
};

/* ---------- the list ---------- */
const thumb=x=>x.raw&&/^(png|jpe?g|webp|gif|bmp|avif)$/.test(ext(x.name))&&(x.url??=URL.createObjectURL(x.raw));
const dropFits=()=>fits(S.drop.kind,S.drop.n||1);
const dropCols=()=>{const n=dropFits().length;return n>5?Math.ceil(n/2):n}; // one full row, or two even ones
const dropHeight=()=>80+Math.ceil(dropFits().length/dropCols())*80;
const NAMES={image:'image',pdf:'PDF',video:'video',audio:'audio file',doc:'document',archive:'archive',other:'file',mixed:'files',text:'text',link:'link',color:'colour'};
FV.drop=()=>{
  const d=S.drop, n=d.n||1, x=d.items?.[0];
  const icon=x?(thumb(x)?`<img src="${thumb(x)}" alt="">`:ficon(x)):i(d.pending?'tray-arrow-down':{text:'text-t',link:'link',color:'palette'}[d.kind]);
  const title=d.pending?`Drop on a feature for ${n>1?`these ${n} files`:`this ${NAMES[d.kind]}`}`:n>1?`${n} files`:esc(x?x.name:d.text);
  const total=x&&d.items.reduce((a,f)=>a+(f.size||0),0);
  const sub=d.pending?(FITS.text.includes('copy')&&['text','link','color'].includes(d.kind)?'Or drop anywhere here to choose after':'Or drop anywhere here to keep it in the Tray'):x?(total?size(total):''):'';
  return `<div class="dhead"><span class="dicon">${icon}</span><div><b>${title}</b><small>${sub}</small></div><span role="status" class="stat">${esc(P.say||'')}</span>${ib('go','x-bold','Close','data-id="closed"')}</div>
    <div class="dgrid" style="--n:${dropCols()}">${dropFits().map(k=>`<button class="do" data-act="do" data-id="${k}">${i(ACT[k][1])}<span>${ACT[k][0]}</span></button>`).join('')}</div>`;
};
FA.do=k=>ACT[k][2]();
FA.actions=id=>{const x=[...S.tray,...S.clips].find(x=>x.id==id);P.say='';
  const items=x.files||(x.name?[x]:null);
  S.drop=items?{items,n:items.length,kind:same(items.map(f=>match(KINDS,ext(f.name))))}:{text:x.text,kind:x.type};go('drop')};

/* ---------- drag handling, called from the main script ---------- */
let dropT;
function dragKind(dt){
  if(desk)return {n:1,kind:match(KINDS,ext(desk.name))};
  const fs=[...dt.items].filter(x=>x.kind==='file');
  if(fs.length)return {n:fs.length,kind:same(fs.map(f=>match(MIMES,f.type)))};
  return {n:1,kind:dt.types.includes('text/uri-list')?'link':'text'};
}
function dragEnded(){S.hint=false;notch.classList.remove('dropping');if(S.view==='drop'&&S.drop.pending||S.view==='closed')go('closed')}
// returns true when it has handled the event. The Tray keeps its own behaviour so files can still land on a stack.
function dragOutside(e,on){
  clearTimeout(dropT);dropT=setTimeout(dragEnded,700); // dragover repeats while a drag is alive, so silence means it left or was cancelled
  if(!on){
    if(S.view==='drop'&&S.drop.pending||S.view==='closed'&&!S.hint){S.hint=true;go('closed')}
    return true;
  }
  if(S.view==='tray')return false;
  const k=dragKind(e.dataTransfer);
  if(S.view!=='drop'||!S.drop.pending||S.drop.kind!==k.kind||S.drop.n!==k.n){S.hint=false;P.say='';S.drop={...k,pending:true};go('drop');return true}
  body.querySelector('.do.over')?.classList.remove('over');e.target.closest?.('.do')?.classList.add('over');
  return true;
}
function takeDrop(dt,key){
  clearTimeout(dropT);S.hint=false;P.say='';
  const fs=desk?[desk]:[...dt.files];desk=null;
  if(fs.length){const items=fs.map(f=>Object.assign(file(f.name,f.size),{raw:f}));S.tray=[...items,...S.tray];S.undo=null;S.drop={items,n:items.length,kind:same(items.map(f=>match(KINDS,ext(f.name))))}}
  else{const t=(dt.getData('text/uri-list').split(/\r?\n/).find(l=>l&&l[0]!=='#')||dt.getData('text/plain')).trim();if(!t)return go('closed');S.drop={text:t,kind:textKind(t)}}
  go('drop');if(key&&dropFits().includes(key))FA.do(key);
}

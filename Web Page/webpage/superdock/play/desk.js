/* The practice PC: its files, its windows and its desktop. SuperDock itself is the real interface, loaded after this and pc.js.
   Everything lives in this page's memory. Nothing is uploaded, and closing the tab removes it. */
window.PC=(()=>{
const D=window.PC_DATA,HOME='C:\\Users\\Maya',at=(...p)=>[HOME,...p].join('\\');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const base=p=>p.slice(p.lastIndexOf('\\')+1),up=p=>p.slice(0,p.lastIndexOf('\\')),ext=n=>(/\.([^.\\]+)$/.exec(n)||[])[1]?.toLowerCase()||'';
const icon=n=>`<svg viewBox="${document.querySelector('#i-'+n)?.getAttribute('viewBox')||'0 0 256 256'}" aria-hidden="true">${document.querySelector('#i-'+n)?.innerHTML||''}</svg>`; // drawn in full, so a picture of the desktop has them too
const bytes=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
const TYPE={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',txt:'text/plain',md:'text/plain',csv:'text/csv',lrc:'text/plain',js:'text/plain',json:'text/plain',html:'text/html',mp4:'video/mp4',webm:'video/webm',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',zip:'application/zip'};
const kind=n=>{const e=ext(n);return /^(jpe?g|png|webp|gif|bmp|avif|svg)$/.test(e)?'image':/^(mp4|webm|mov|m4v)$/.test(e)?'video':/^(wav|mp3|m4a|ogg|flac)$/.test(e)?'audio':e==='pdf'?'pdf':e==='zip'?'zip':/^(txt|md|csv|tsv|lrc|js|json|html|srt|vtt|log|sdpass)$/.test(e)?'text':'other'};
const LOOKS={image:['file-image','#1b7f5c'],video:['file-video','#7a4bd0'],audio:['file-audio','#b8500f'],pdf:['file-pdf','#c5342b'],zip:['file-zip','#8a6a12'],text:['file-text','#3d6da8'],doc:['file-doc','#2563c9'],xls:['file-xls','#187a43'],ppt:['file-ppt','#c04a1c'],dir:['folder-open','#c98a12'],other:['file','#5a6677']};
const look=p=>{const f=files.get(p);return f?.dir?LOOKS.dir:LOOKS[{docx:'doc',xlsx:'xls',csv:'xls',pptx:'ppt'}[ext(p)]||kind(p)]};

/* ---------- files ---------- */
const files=new Map(),urls=new Map(),bin=[]; // path -> {dir,blob or make,at}
const mkdir=p=>{if(!files.has(p)){if(p.length>3&&!files.has(up(p)))mkdir(up(p));files.set(p,{dir:true,at:Date.now()})}return p};
const free=(dir,name)=>{let p=dir+'\\'+name,n=2;const e=ext(name),s=e?name.slice(0,-e.length-1):name;while(files.has(p))p=`${dir}\\${s} (${n++})${e?'.'+e:''}`;return p};
const get=p=>{const f=files.get(p);if(!f)throw base(String(p))+' is not there anymore';return f};
const blob=p=>{const f=get(p);if(f.dir)throw 'Choose a file, not a folder';return f.blob??=f.make()};
const put=(dir,name,b,more)=>{mkdir(dir);const p=free(dir,name.replace(/[\\/:*?"<>|]/g,'_')||'File');files.set(p,{blob:typeof b==='string'?new Blob([b],{type:TYPE[ext(name)]||''}):b.type?b:new Blob([b],{type:TYPE[ext(name)]||''}),at:Date.now(),...more});changed();return p};
const ls=dir=>[...files.keys()].filter(p=>up(p)===dir).sort((a,b)=>(files.get(b).dir?1:0)-(files.get(a).dir?1:0)||base(a).localeCompare(base(b),'en',{numeric:true}));
const under=dir=>[...files.keys()].filter(p=>p.startsWith(dir+'\\'));
const info=p=>{const f=get(p);return {path:p,name:base(p),size:f.dir?0:f.size??blob(p).size,dir:!!f.dir}};
const url=p=>{const b=blob(p);if(urls.get(p)?.b!==b)urls.set(p,{b,u:URL.createObjectURL(b)});return urls.get(p).u};
function move(from,to){if(to.startsWith(from+'\\'))throw 'A folder cannot go inside itself';for(const p of [...under(from),from]){files.set(to+p.slice(from.length),files.get(p));files.delete(p)}changed();return to}
const copy=(p,dir)=>{const to=free(dir,base(p));for(const x of [p,...under(p)])files.set(to+x.slice(p.length),{...files.get(x),at:Date.now()});changed();return to};
const recycle=p=>{const all=[p,...under(p)].map(x=>[x,files.get(x)]);get(p);all.forEach(([x])=>files.delete(x));bin.unshift({path:p,all,at:Date.now()});changed()};
const restore=n=>{const [b]=bin.splice(n,1);mkdir(up(b.path));for(const [p,f] of b.all)files.set(p,f);changed()};
let late;const changed=()=>{clearTimeout(late);late=setTimeout(()=>{paint();for(const w of wins)w.fresh?.()},20)};

/* ---------- the files it starts with. All of them are made here, and all of them are real files ---------- */
// a small PDF written by hand, so the PDF tools have something true to work on
function pdf(pages){
  const o=['<</Type/Catalog/Pages 2 0 R>>',`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,n)=>`${4+n*2} 0 R`).join(' ')}]>>`,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  for(const t of pages){const s='BT /F1 24 Tf 64 760 Td 30 TL '+t.map((l,n)=>`${n===1?'/F1 13 Tf 22 TL ':''}(${l.replace(/[()\\]/g,'\\$&')}) Tj T*`).join(' ')+' ET';
    o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${o.length+2} 0 R>>`,`<</Length ${s.length}>>\nstream\n${s}\nendstream`)}
  let out='%PDF-1.4\n';const x=o.map((t,n)=>{const p=out.length;out+=`${n+1} 0 obj\n${t}\nendobj\n`;return p}),e=out.length;
  return new Blob([out+`xref\n0 ${o.length+1}\n0000000000 65535 f \n${x.map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${o.length+1}/Root 1 0 R>>\nstartxref\n${e}\n%%EOF`],{type:'application/pdf'});
}
// three short tunes, worked out from a few numbers
const RATE=22050;
function tune({secs,beat,chords,wave}){
  const n=secs*RATE,d=new DataView(new ArrayBuffer(44+n*2)),w=(p,s)=>[...s].forEach((c,k)=>d.setUint8(p+k,c.charCodeAt(0)));
  w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,RATE,true);d.setUint32(28,RATE*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);
  const step=beat*RATE,f=m=>440*2**((m-69)/12),TAU=Math.PI*2;
  for(let k=0;k<n;k++){const b=Math.floor(k/step),c=chords[Math.floor(b/8)%chords.length],m=c[[0,1,2,1,3,2,1,2][b%8]],t=(k%step)/RATE,s=k/RATE,end=Math.min(1,s*2,(secs-s)/2);
    const lead=Math.sin(TAU*f(m+12)*t)+wave*Math.sin(TAU*2*f(m+12)*t),low=Math.sin(TAU*f(c[0]-12)*s)*.5,pad=(Math.sin(TAU*f(c[1])*s)+Math.sin(TAU*f(c[2])*s))*.13;
    d.setInt16(44+k*2,Math.max(-1,Math.min(1,(lead*Math.exp(-t*4.5)*.34+low*.3+pad)*end))*26000,true)}
  return new Blob([d],{type:'audio/wav'});
}
const TRACKS={
  'North Pier - Paper Boats':{secs:72,beat:.28,wave:.3,chords:[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]],album:'Low Tide',pic:'Golden hour'},
  'North Pier - Slow Ferry':{secs:60,beat:.36,wave:.15,chords:[[50,57,62,65],[46,53,58,62],[53,57,60,65],[48,55,60,64]],album:'Low Tide',pic:'Dusk'},
  'Ines Aldana - Window Seat':{secs:54,beat:.22,wave:.45,chords:[[60,64,67,71],[57,60,64,67],[62,65,69,72],[55,59,62,65]],album:'Window Seat',pic:'Blue hour'}
};
const LRC='[00:02.00]Fold the morning into paper\n[00:09.00]Set it on the water line\n[00:16.00]All the harbour lights are sleeping\n[00:23.00]All the little boats are mine\n[00:31.00]Out beyond the northern pier\n[00:38.00]Every wave is going home\n[00:46.00]Paper boats can sail for ever\n[00:54.00]If you never sail alone\n[01:03.00]Fold the evening into paper';
// a receipt drawn as a picture. The practice PC has no text reader, so the words are kept next to it
const RECEIPT=['Harbour Bakery','12 Quay Street','2 sourdough loaves   9.60','1 oat milk   2.40','4 lemons   2.00','Total   14.00','Thank you, see you soon'];
async function receipt(){const c=new OffscreenCanvas(520,560),x=c.getContext('2d');x.fillStyle='#fbfbf8';x.fillRect(0,0,520,560);x.fillStyle='#1b1e24';RECEIPT.forEach((t,n)=>{x.font=(n===0||n===5?'600 34px':'26px')+' "Segoe UI",sans-serif';x.fillText(t,48,90+n*66)});return c.convertToBlob({type:'image/png'})}
async function fill(){ // runs when SuperDock's own document writer has loaded
  for(const d of ['Desktop','Documents','Downloads','Pictures','Music','Videos'])mkdir(at(d));
  for(const [n,b] of Object.entries(D.pics))files.set(at('Pictures',n+'.jpg'),{blob:new Blob([bytes(b)],{type:'image/jpeg'}),at:Date.now()});
  for(const [n,t] of Object.entries(TRACKS))files.set(at('Music',n+'.wav'),{size:44+t.secs*RATE*2,make:()=>tune(t),at:Date.now()});
  put(at('Music'),'North Pier - Paper Boats.lrc',LRC);
  const lease=pdf([['Lease, flat 4','12 Quay Street','','This is a sample document made for the practice PC.','The rent is 820 a month, paid on the first day.','Either side can end the lease with two months of notice.'],['Rules of the house','','Bins go out on Tuesday evening.','Bikes stay in the yard.','Quiet hours are from 22:00 to 7:00.'],['Signatures','','Tenant:','','Landlord:']]);
  const notes='# Meeting notes\n\nWe agreed on the new opening hours.\n\n- Ask for two quotes\n- Book the hall\n- Send the plan by Friday';
  const doc={paras:[{h:1,t:'Meeting notes'},{t:'We agreed on the new opening hours.'},{li:true,t:'Ask for two quotes'},{li:true,t:'Book the hall'},{li:true,t:'Send the plan by Friday'}]};
  const rows=[['Item','Planned','Spent'],['Rent','820','820'],['Food','340','291'],['Travel','120','86'],['Books','40','52']];
  put(at('Desktop'),'Lease.pdf',lease);put(at('Desktop'),'Meeting notes.docx',WRITE.DOCX(doc));put(at('Desktop'),'Budget.xlsx',WRITE.XLSX({rows}));
  copy(at('Pictures','Golden hour.jpg'),at('Desktop'));put(at('Desktop'),'Shopping.txt','Oat milk\nLemons\nCoffee\nTwo loaves of bread');
  files.set(at('Desktop','Harbour clip.mp4'),{blob:new Blob([bytes(D.clip)],{type:'video/mp4'}),at:Date.now()});copy(at('Desktop','Harbour clip.mp4'),at('Videos'));
  put(at('Documents'),'Meeting notes.md',notes);put(at('Documents'),'Budget.csv',rows.map(r=>r.join(',')).join('\n'));put(at('Documents'),'Invoice.pdf',pdf([['Invoice 1042','Studio visit, two hours   180.00','Prints, set of six   64.00','Total   244.00']]));
  put(at('Downloads'),'Receipt.png',await receipt(),{words:RECEIPT.join('\n')});copy(at('Pictures','Sunset.jpg'),at('Downloads'));copy(at('Pictures','Golden hour.jpg'),at('Downloads'));
  put(at('Downloads'),'Photos.zip',await zip([['Sunset.jpg',blob(at('Pictures','Sunset.jpg'))],['Dusk.jpg',blob(at('Pictures','Dusk.jpg'))],['Read me.txt',new Blob(['Two drawings of the harbour.'])]]));
  const shop=mkdir(at('Projects','shop-site'));put(shop,'checkout.js','export function checkout(cart){\n  const total=cart.items.reduce((sum,x)=>sum+x.price*x.count,0);\n  return {total,items:cart.items};\n}\n');put(shop,'package.json','{\n  "name": "shop-site",\n  "scripts": { "test": "node --test" }\n}\n');
}

/* ---------- zip files, squeezed and unpacked by the browser itself ---------- */
const flow=async(b,s)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
async function zip(list,tick=()=>{}){ // [name, Blob][]
  const E=new TextEncoder(),out=[],dir=[];let pos=0,len=0;
  for(const [k,[name,b]] of list.entries()){
    tick(k/list.length);const raw=new Uint8Array(await b.arrayBuffer()),z=await flow(raw,new CompressionStream('deflate-raw')),n=E.encode(name.replaceAll('\\','/')),c=crc(raw),h=new DataView(new ArrayBuffer(30)),e=new DataView(new ArrayBuffer(46));
    h.setUint32(0,0x04034b50,true);e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);
    for(const [v,o] of [[h,4],[e,6]]){v.setUint16(o,20,true);v.setUint16(o+2,2048,true);v.setUint16(o+4,8,true);v.setUint16(o+8,33,true);v.setUint32(o+10,c,true);v.setUint32(o+14,z.length,true);v.setUint32(o+18,raw.length,true);v.setUint16(o+22,n.length,true)}
    e.setUint32(42,pos,true);out.push(h,n,z);dir.push(e,n);pos+=30+n.length+z.length;len+=46+n.length}
  const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,list.length,true);e.setUint16(10,list.length,true);e.setUint32(12,len,true);e.setUint32(16,pos,true);return new Blob([...out,...dir,e],{type:'application/zip'});
}
async function unzip(b,tick=()=>{}){
  const buf=await b.arrayBuffer(),d=new DataView(buf);let e=buf.byteLength-22;while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw 'That is not a zip file';
  const out=[],count=d.getUint16(e+10,true);let p=d.getUint32(e+16,true),all=0;
  for(let k=0;k<count;k++){const how=d.getUint16(p+10,true),len=d.getUint32(p+20,true),full=d.getUint32(p+24,true),n=d.getUint16(p+28,true),a=d.getUint32(p+42,true),name=new TextDecoder().decode(new Uint8Array(buf,p+46,n));
    if(d.getUint16(p+8,true)&1)throw 'That zip has a password. The practice PC cannot open it';if((all+=full)>5e8)throw 'That zip is too large for the practice PC';
    p+=46+n+d.getUint16(p+30,true)+d.getUint16(p+32,true);tick(k/count);if(name.endsWith('/'))continue;
    const data=new Uint8Array(buf,a+30+d.getUint16(a+26,true)+d.getUint16(a+28,true),len);if(how&&how!==8)throw 'That zip uses a method the browser cannot read';
    out.push([name.split('/').filter(x=>x&&x!=='..'&&x!=='.').join('\\'),new Blob([how?await flow(data,new DecompressionStream('deflate-raw')):data],{type:TYPE[ext(name)]||''})])}
  return out;
}

/* ---------- the desktop ---------- */
const host=(id,z)=>{const n=document.createElement('div');n.id=id;n.style.cssText=`position:fixed;inset:0;z-index:${z};${z?'pointer-events:none':''}`;document.body.prepend(n);const r=n.attachShadow({mode:'open'});r.innerHTML=`<style>${D.css}</style>`;return [n,r]};
const [pcHost,root]=host('pc',0),[,over]=host('pctop',40);
const make=(html)=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild};
const desk=make(`<div class="desk"><img class="wall" alt=""><div class="icons" role="listbox" aria-label="Desktop"></div><div class="wins"><div class="shade" style="opacity:0"></div></div><nav class="bar" aria-label="Taskbar"></nav></div>`),top=make('<div class="top"><div class="low" style="opacity:0"></div></div>');
root.append(desk);over.append(top);
const warm=document.createElement('div');warm.style.cssText='position:fixed;inset:0;z-index:39;pointer-events:none;mix-blend-mode:multiply';warm.hidden=true;document.body.prepend(warm); // straight in the page, because it has to blend with everything under it
const $=s=>desk.querySelector(s),wall=$('.wall'),shade=$('.shade'),bar=$('.bar');
// on a real PC other windows do not send their clicks and keys to SuperDock
for(const t of ['keydown','keyup','keypress','pointerdown','pointerup','pointermove','pointerover','mousedown','mouseup','mousemove','click','dblclick','contextmenu','wheel','input','change','submit','paste','copy','cut'])pcHost.addEventListener(t,e=>e.stopPropagation());

const wins=[];let nextWin=1,front=null,z=10,field=null,deskAt=0,desktops=[''];
const APPS={
  files:{name:'Files',icon:'folder-open'},notes:{name:'Notes',icon:'note-pencil'},web:{name:'Web',icon:'globe-hemisphere-west'},photos:{name:'Photos',icon:'image'},music:{name:'Music',icon:'music-notes'},video:{name:'Videos',icon:'film-strip'},pdf:{name:'Documents',icon:'file-pdf'},term:{name:'Terminal',icon:'terminal-window'},settings:{name:'Settings',icon:'gear-six'},events:{name:'Try events',icon:'lightning'},bin:{name:'Recycle Bin',icon:'trash-simple'},guide:{name:'Things to try',icon:'list-checks'}
};
const PIN=['guide','files','notes','web','music','term','events','settings'];
let ON={}; // what pc.js wants to hear: front, opened, copied, typed

function open(app,arg){
  const same=wins.find(w=>w.app===app&&w.arg===arg);if(same){focus(same);return same}
  const {name,icon:pic}=APPS[app]||{name:arg.name,icon:arg.icon},V=VIEW[app]||VIEW.custom,W=innerWidth,H=innerHeight-48,[w0,h0]=V.size||[620,440],w=Math.min(w0,W-24,V.side?Math.max(340,W/2-364):W),h=Math.min(h0,H-60),n=wins.length;
  const w_={id:nextWin++,app,arg,name,icon:pic,title:name,desk:deskAt,min:false,max:false},el=w_.el=make(`<section class="w" role="dialog" aria-label="${esc(name)}"><header>${icon(pic)}<span>${esc(name)}</span><button data-w="min" aria-label="Minimise">${icon('minus-bold')}</button><button data-w="max" aria-label="Make larger or smaller">${icon('frame-corners')}</button><button class="x" data-w="close" aria-label="Close">${icon('x-bold')}</button></header><div class="main"></div><div class="grip"></div></section>`);
  const x=V.side?W-w-24:Math.max(130,(W-w)/2-130+n%5*34),y=V.side?64:Math.min(H-h-8,110+n%5*30);
  place(w_,{x,y,w,h});w_.main=el.querySelector('.main');w_.name_=t=>{w_.title=t;el.querySelector('header span').textContent=t;el.setAttribute('aria-label',t)};
  $('.wins').append(el);wins.push(w_);V.start(w_,w_.main,arg);
  el.addEventListener('pointerdown',()=>focus(w_),true);
  el.querySelector('header').addEventListener('dblclick',e=>{if(!e.target.closest('button'))larger(w_)});
  el.addEventListener('click',e=>{const d=e.target.closest('[data-w]')?.dataset.w;if(d==='close')close(w_);if(d==='min')minimise(w_);if(d==='max')larger(w_)});
  hold(el.querySelector('header'),e=>{if(e.target.closest('button'))return;const p={...w_.p},x0=e.clientX,y0=e.clientY;return e=>{if(w_.max){if(Math.hypot(e.clientX-x0,e.clientY-y0)<6)return;larger(w_);p.w=w_.p.w;p.h=w_.p.h;p.x=x0-p.w/2;p.y=0}place(w_,{...w_.p,x:Math.max(80-w_.p.w,Math.min(innerWidth-80,p.x+e.clientX-x0)),y:Math.max(0,Math.min(innerHeight-90,p.y+e.clientY-y0))})}});
  hold(el.querySelector('.grip'),e=>{const p={...w_.p},x0=e.clientX,y0=e.clientY;return e=>place(w_,{...p,w:Math.max(280,p.w+e.clientX-x0),h:Math.max(160,p.h+e.clientY-y0)})});
  focus(w_);ON.opened?.(w_);return w_;
}
const place=(w,p)=>{w.p=p;Object.assign(w.el.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'})};
// follows a pointer that was pressed on n until it lets go
function hold(n,down){n.addEventListener('pointerdown',e=>{if(e.button)return;const go=down(e);if(!go)return;n.setPointerCapture(e.pointerId);const up=()=>{for(const t of ['pointerup','pointercancel'])n.removeEventListener(t,up);n.removeEventListener('pointermove',go)};n.addEventListener('pointermove',go);for(const t of ['pointerup','pointercancel'])n.addEventListener(t,up)})}
const shown=w=>!w.min&&w.desk===deskAt;
function focus(w){
  if(w){if(w.desk!==deskAt){deskAt=w.desk}w.min=false;if(front!==w)w.el.style.zIndex=++z;shade.style.zIndex=z-1;w.el.style.zIndex=z}
  const news=front!==w;front=w;for(const x of wins){x.el.hidden=!shown(x);x.el.classList.toggle('front',x===w)}
  if(news){paintBar();ON.front?.(w)}
}
const next=()=>focus(wins.filter(shown).sort((a,b)=>b.el.style.zIndex-a.el.style.zIndex)[0]||null);
function close(w){const n=wins.indexOf(w);if(n<0)return;wins.splice(n,1);w.gone?.();w.el.remove();if(front===w){front=undefined;next()}paintBar()}
function minimise(w){w.min=true;w.el.hidden=true;front=undefined;next();paintBar()}
function larger(w){w.max=!w.max;w.el.classList.toggle('max',w.max);if(w.max){w.was=w.p;place(w,{x:0,y:0,w:innerWidth,h:innerHeight-48})}else place(w,w.was)}
function openPath(p){const f=get(p);ON.used?.(p);if(f.dir)return open('files',p);const k=kind(p);
  if(k==='image')return open('photos',p);if(k==='video')return open('video',p);if(k==='text')return open('notes',p);if(k==='pdf')return open('pdf',p);if(k==='audio'){ON.play?.(p);return open('music')}
  return open('custom',{name:base(p),icon:k==='zip'?'file-zip':look(p)[0],path:p,size:[430,230],html:k==='zip'?`<p>This is a zip file, ${Math.max(1,Math.round(info(p).size/1e3))} KB.</p><p class="mute">Drop it on SuperDock and press Unpack, or unpack it here.</p><div><button class="b go" data-do="unpack">Unpack to Downloads</button></div>`:`<p>This PC has no program for this kind of file.</p><p class="mute">Drop it on SuperDock. Convert document can read it and turn it into other formats.</p>`,
    do:{unpack:async w=>{try{for(const [n,b] of await unzip(blob(p))){const to=at('Downloads',base(p).slice(0,-4),...n.split('\\'));mkdir(up(to));put(up(to),base(to),b)}close(w);open('files',at('Downloads',base(p).slice(0,-4)))}catch(e){w.main.querySelector('p').textContent=String(e?.message||e)}}}});
}

/* ---------- icons, and dragging them ---------- */
const real=new WeakMap(); // a File made here -> its place on this PC
const itemHtml=(p,sel)=>{const [i,c]=look(p),k=kind(p),f=files.get(p);return `<button class="item" role="option" aria-selected="${!!sel}" data-path="${esc(p)}" ${f.dir?`data-dir="${esc(p)}"`:''} style="--c:${c}"><div class="pic">${k==='image'&&!f.dir?`<img src="${url(p)}" alt="" draggable="false">`:icon(i)}</div><span>${esc(base(p))}</span></button>`};
let picked=new Set();
function listFiles(n,dirOf){ // clicks, keys and drags for a place that shows files
  n.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-path]');if(!b){picked.clear();mark();return}if(e.button)return;const p=b.dataset.path;if(!picked.has(p)){if(!e.ctrlKey)picked.clear();picked.add(p);mark()}
    const x0=e.clientX,y0=e.clientY,mv=e=>{if(Math.hypot(e.clientX-x0,e.clientY-y0)<6)return;end();drag([...picked],e)},end=()=>{removeEventListener('pointermove',mv,true);removeEventListener('pointerup',end,true)};addEventListener('pointermove',mv,true);addEventListener('pointerup',end,true)});
  const mark=()=>{for(const b of root.querySelectorAll('[data-path]'))b.setAttribute('aria-selected',picked.has(b.dataset.path))};
  n.addEventListener('dblclick',e=>{const p=e.target.closest('[data-path]')?.dataset.path;if(p)go(p)});
  const go=p=>{const w=front;files.get(p)?.dir&&w?.app==='files'&&w.main.contains(n)?w.goto(p):openPath(p)};
  n.addEventListener('keydown',e=>{const p=e.target.closest('[data-path]')?.dataset.path;if(!p)return;if(!picked.has(p)){picked.clear();picked.add(p)}
    if(e.key==='Enter'){e.preventDefault();go(p)}if(e.key==='Delete'){[...picked].forEach(recycle);picked.clear()}if(e.ctrlKey&&e.key==='c')ON.copied?.({files:[...picked]})});
  n.addEventListener('contextmenu',e=>{e.preventDefault();const p=e.target.closest('[data-path]')?.dataset.path;menu(e,p?[['Open','arrows-out-simple-bold',()=>go(p)],['Copy','copy',()=>ON.copied?.({files:[p]})],['Save to my computer','download-simple',()=>save(p)],['Move to the Recycle Bin','trash-simple',()=>recycle(p)]]:[['Add a file from my computer','file-plus',()=>upload(dirOf())],['New note','note-pencil',()=>openPath(put(dirOf(),'New note.txt',''))],['Change wallpaper','image',()=>open('settings')]])});
}
function save(p){if(files.get(p).dir)return;const a=document.createElement('a');a.href=url(p);a.download=base(p);a.click()}
const upload=(dir,many=true)=>new Promise(ok=>{const i=document.createElement('input');i.type='file';i.multiple=many;i.onchange=()=>ok([...i.files].map(f=>put(dir,f.name,f)));i.oncancel=()=>ok([]);i.click()});
let shut=()=>{};
function menu(e,list){shut();const n=make(`<div class="menu" role="menu" style="left:${Math.min(e.clientX,innerWidth-250)}px;top:${Math.max(8,Math.min(e.clientY,innerHeight-60-list.length*42))}px">${list.map(([t,i,,href],k)=>href?`<a role="menuitem" href="${href}">${icon(i)}${esc(t)}</a>`:`<button role="menuitem" data-k="${k}">${icon(i)}${esc(t)}</button>`).join('')}</div>`);n.style.zIndex=99999;desk.append(n);
  const out=e=>{if(!e.composedPath().includes(n))shut()};setTimeout(()=>addEventListener('pointerdown',out,true));shut=()=>{removeEventListener('pointerdown',out,true);n.remove();shut=()=>{}};
  n.addEventListener('click',e=>{const k=e.target.closest('[data-k]')?.dataset.k;if(k!=null){shut();list[k][2]()}});n.querySelector('button,a').focus()}

// A browser lets no page put a file into its own drag, so this one follows the pointer and tells SuperDock with ordinary drag events
function drag(paths,e,fromDock=false){
  const dt=new DataTransfer();for(const p of paths){if(files.get(p)?.dir){const f=new File([],base(p));real.set(f,p);dt.items.add(f)}else{const f=new File([blob(p)],base(p),{type:blob(p).type});dt.items.add(f)}}
  [...dt.files].forEach((f,n)=>real.set(f,paths[n]));const ghost=make(`<div class="ghost">${icon(look(paths[0])[0])}${esc(paths.length>1?paths.length+' files':base(paths[0]))}</div>`);top.append(ghost);
  let x=e.clientX,y=e.clientY,over=null,spot=null,turns=[],lastX=x,dir=0;
  const send=(t,n)=>n.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,dataTransfer:dt}));
  const look_=()=>{ghost.style.transform=`translate(${x+12}px,${y+10}px)`;const n=document.elementFromPoint(x,y)||document.body;if(n!==over){if(over?.isConnected)send('dragleave',over);send('dragenter',n)}over=n;send('dragover',n);
    const s=n===pcHost?root.elementFromPoint(x,y)?.closest?.('[data-dir]'):null;if(s!==spot){spot?.classList.remove('over');spot=s&&!paths.includes(s.dataset.dir)?s:null;spot?.classList.add('over')}};
  const mv=e=>{x=e.clientX;y=e.clientY;const d=Math.sign(x-lastX);if(Math.abs(x-lastX)>24){if(d!==dir){dir=d;turns=[...turns,Date.now()].filter(t=>Date.now()-t<900);if(turns.length>4){turns=[];ON.shake?.(x,y)}}lastX=x}look_()};
  return new Promise(ok=>{const beat=setInterval(look_,200),end=e=>{clearInterval(beat);removeEventListener('pointermove',mv,true);for(const t of ['pointerup','pointercancel'])removeEventListener(t,end,true);removeEventListener('keydown',esc_,true);ghost.remove();const to=spot;spot?.classList.remove('over');
      if(!e){send('dragleave',over||document.body);return ok(false)}look_();spot?.classList.remove('over');send('drop',over);
      if(over===pcHost){const el=root.elementFromPoint(x,y),area=el?.closest?.('.w')?.querySelector('[data-place]')||null,dir=to?.dataset.dir||area?.dataset.place||(el?.closest?.('.w')?null:at('Desktop'));
        if(el?.closest?.('textarea')&&kind(paths[0])==='text')blob(paths[0]).text().then(t=>type(t,el.closest('textarea')));
        else if(dir)try{for(const p of paths)if(up(p)!==dir)fromDock?copy(p,dir):move(p,free(dir,base(p)))}catch{}}
      ok(true)},esc_=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();end(null)}};
    addEventListener('pointermove',mv,true);for(const t of ['pointerup','pointercancel'])addEventListener(t,end,true);addEventListener('keydown',esc_,true);look_()});
}
// puts text where the person was typing last
function type(t,n=field,erase=0){if(!n?.isConnected)throw 'Click in a window where you can type first';const a=Math.max(0,n.selectionStart-erase);n.focus();n.setRangeText(t,a,n.selectionEnd,'end');n.dispatchEvent(new Event('input',{bubbles:true}))}
root.addEventListener('focusin',e=>{if(e.target.matches('textarea,input:not([type=range])'))field=e.target});
root.addEventListener('input',e=>{const n=e.target;if(n.matches('textarea'))ON.typed?.(n.value.slice(0,n.selectionStart))});
root.addEventListener('copy',()=>{const n=root.activeElement,t=n?.matches?.('textarea,input')?n.value.slice(n.selectionStart,n.selectionEnd):String(getSelection());if(t.trim())ON.copied?.({text:t,quiet:true})});

/* ---------- what is in each window ---------- */
const acts=(w,n,map)=>n.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b)map[b.dataset.do]?.(b.dataset.v,b)});
const sw=(k,on,label)=>`<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" data-do="${k}"></button>`;
const VIEW={
  files:{size:[660,440],start(w,n,dir=at('Documents')){
    n.innerHTML=`<div class="tools"><button class="b" data-do="up" aria-label="Up one folder">${icon('arrow-u-up-left-bold')}</button><div class="path"></div><button class="b" data-do="add">${icon('file-plus')}Add from my computer</button></div><div class="split"><div class="side">${['Desktop','Documents','Downloads','Pictures','Music','Videos','Projects'].map(d=>`<button data-do="to" data-v="${esc(at(d))}" data-dir="${esc(at(d))}">${icon('folder-open')}${d}</button>`).join('')}</div><div class="grid" role="listbox" aria-label="Files"></div></div>`;
    const g=n.querySelector('.grid');w.goto=d=>{dir=d;w.fresh()};w.fresh=()=>{while(!files.has(dir))dir=up(dir);w.dir=dir;g.dataset.place=dir;w.name_(base(dir)||dir);n.querySelector('.path').textContent=dir;for(const b of n.querySelectorAll('.side button'))b.setAttribute('aria-current',b.dataset.v===dir);const xs=ls(dir);g.innerHTML=xs.map(p=>itemHtml(p,picked.has(p))).join('')||'<p class="mute">This folder is empty.</p>'};
    listFiles(g,()=>dir);acts(w,n,{up:()=>{if(dir.length>HOME.length)w.goto(up(dir))},to:d=>w.goto(d),add:()=>upload(dir)});w.fresh()}},
  notes:{size:[520,400],start(w,n,path){
    n.innerHTML=`<div class="tools"><button class="b" data-do="save">${icon('file-text')}Save</button><span class="mute" role="status"></span></div><textarea aria-label="Note" spellcheck="false" placeholder="Type or paste here"></textarea>`;const t=n.querySelector('textarea'),say=n.querySelector('[role=status]');w.name_(path?base(path):'New note');
    if(path)blob(path).text().then(x=>{t.value=x});else t.value='The hall is free on Friday. Ask for the small room, because it has the better light.\n\nCall the office on Monday about the keys.';
    t.addEventListener('input',()=>{say.textContent='Not saved yet'});acts(w,n,{save(){if(!path){path=put(at('Documents'),'New note.txt',t.value);w.arg=path;w.name_(base(path))}else files.set(path,{blob:new Blob([t.value],{type:'text/plain'}),at:Date.now()});say.textContent='Saved in '+base(up(path));changed()}});setTimeout(()=>t.focus(),60)}},
  photos:{size:[640,460],start(w,n,path=at('Pictures','Golden hour.jpg')){n.innerHTML=`<div class="show"><img alt=""></div><div class="tools" style="padding-top:8px"><button class="b" data-do="go" data-v="-1">${icon('caret-left-bold')}Back</button><button class="b" data-do="go" data-v="1">Next${icon('caret-right-bold')}</button><button class="b" data-do="wall">${icon('desktop')}Use as wallpaper</button></div>`;
    w.fresh=()=>{if(!files.has(path))return close(w);n.querySelector('img').src=url(path);w.name_(base(path))};acts(w,n,{go(v){const xs=ls(up(path)).filter(p=>kind(p)==='image');path=xs[(xs.indexOf(path)+ +v+xs.length)%xs.length];w.fresh()},wall:()=>PC.wallpaper(path)});w.fresh()}},
  video:{size:[640,430],start(w,n,path=at('Videos','Harbour clip.mp4')){w.name_(base(path));n.innerHTML=`<div class="show"><video controls src="${url(path)}"></video></div>`}},
  pdf:{size:[560,520],start(w,n,path=at('Documents','Invoice.pdf')){w.name_(base(path));n.innerHTML='<div class="show pages"><p class="mute">Opening the pages</p></div>';const box=n.firstChild;PC.pdfPages(blob(path),1.4).then(cs=>box.replaceChildren(...cs),e=>{box.textContent=e?.name==='PasswordException'?'This PDF has a password.':'This PDF could not be shown.'})}},
  web:{size:[640,460],start(w,n){w.name_('The harbour at night');n.innerHTML=`<div class="tools"><div class="path">A page saved on this PC</div></div><div class="pad sel" style="background:var(--field);padding-top:18px"><h2>The harbour at night</h2><p>The last ferry leaves at 21:40. After that the water is quiet, and the lamps along the northern pier turn on one by one.</p><p>The keeper, Ines Aldana, has walked the same path for eleven years. "You learn the sound of every boat," she says.</p><h3>Plan a visit</h3><p>Open from 9:00 to 18:00. Tickets cost 6.50. Write to visit@example.com or see https://example.com/harbour for the timetable.</p><p class="mute">Select some of this text and press <kbd>Ctrl</kbd> <kbd>C</kbd>. SuperDock keeps it in Clips.</p></div>`}},
  music:{size:[460,440],start(w,n){n.innerHTML='<div class="pad"></div>';const box=n.firstChild;const draw=()=>{const s=PC.song(),xs=ls(at('Music')).filter(p=>kind(p)==='audio');box.innerHTML=`<div class="row" style="gap:18px;align-items:center">${s?`<img class="art" src="${s.cover}" alt="">`:''}<div><h2>${esc(s?.title||'Nothing is playing')}</h2><p class="mute">${esc(s?.artist||'Choose a song below')}</p><div class="tools" style="padding:10px 0 0"><button class="b" data-do="skip" data-v="-1" aria-label="Song before">${icon('skip-back')}</button><button class="b go" data-do="play">${icon(s?.playing?'pause':'play')}${s?.playing?'Pause':'Play'}</button><button class="b" data-do="skip" data-v="1" aria-label="Next song">${icon('skip-forward')}</button></div></div></div><div>${xs.map(p=>{const [a,t]=base(p).replace(/\.\w+$/,'').split(' - ');return `<div class="row">${icon('music-notes')}<div>${esc(t||a)}<small>${esc(t?a:'')}</small></div><button class="b" data-do="play" data-v="${esc(p)}">Play</button></div>`}).join('')}</div>`};
    acts(w,n,{play:p=>p?ON.play(p):ON.media('toggle'),skip:v=>ON.media(+v>0?'next':'back')});w.song=w.fresh=draw;draw()}},
  term:{size:[600,380],start(w,n){n.innerHTML=`<pre class="term" tabindex="0">A small command line for the practice PC. Type help to see what it knows.\n</pre><form class="line"><label for="c${w.id}" class="cwd"></label><input id="c${w.id}" autocomplete="off" spellcheck="false" aria-label="Command"></form>`;let cwd=HOME;const out=n.querySelector('.term'),i=n.querySelector('input'),p=n.querySelector('.cwd'),say=t=>{out.textContent+=t+'\n';out.scrollTop=out.scrollHeight};p.textContent=cwd+'>';
    n.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const c=i.value;i.value='';say(cwd+'> '+c);if(/^cls$/i.test(c.trim()))out.textContent='';else cwd=await PC.shell(c,cwd,say);p.textContent=cwd+'>'});n.addEventListener('click',()=>{if(!String(getSelection()))i.focus()});setTimeout(()=>i.focus(),60)}},
  bin:{size:[520,360],start(w,n){n.innerHTML='<div class="pad"></div>';w.fresh=()=>{n.firstChild.innerHTML=bin.length?`<div><button class="b" data-do="empty">Empty the Recycle Bin</button></div><div>${bin.map((b,k)=>`<div class="row"><div>${esc(base(b.path))}<small>from ${esc(up(b.path))}</small></div><button class="b" data-do="back" data-v="${k}">Put back</button></div>`).join('')}</div>`:'<p class="mute">The Recycle Bin is empty.</p>'};acts(w,n,{back:k=>restore(+k),empty(){bin.length=0;changed()}});w.fresh()}},
  settings:{size:[560,500],start(w,n){n.innerHTML='<div class="pad"></div>';w.fresh=()=>{const s=PC.state,r=(i,t,m,c)=>`<div class="row">${icon(i)}<div>${t}<small>${m}</small></div>${c}</div>`;if(n.querySelector('input:active'))return;n.firstChild.innerHTML=r('moon','Dark mode','For the windows and the taskbar',sw('dark',s.dark,'Dark mode'))+r('wifi-high','Wi-Fi',s.wifi?'Connected to Home':'Off',sw('wifi',s.wifi,'Wi-Fi'))+r('bluetooth','Bluetooth',s.bt?'On':'Off',sw('bt',s.bt,'Bluetooth'))+s.devices.map((d,k)=>r(d.icon,esc(d.name),d.on?'Connected':'Not connected',`<button class="b" data-do="dev" data-v="${k}" ${s.bt?'':'disabled'}>${d.on?'Disconnect':'Connect'}</button>`)).join('')+r('desktop','Hide the taskbar','It comes back when you point at the bottom',sw('bar',s.bar,'Hide the taskbar'))+`<div class="row">${icon('speaker-high')}<div>Volume<input type="range" min="0" max="100" value="${s.vol}" data-r="vol" aria-label="Volume"></div></div><div class="row">${icon('sun')}<div>Brightness<input type="range" min="10" max="100" value="${s.bri}" data-r="bri" aria-label="Brightness"></div></div><h3>Wallpaper</h3><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${ls(at('Pictures')).filter(p=>kind(p)==='image').slice(0,9).map(p=>`<button data-do="wall" data-v="${esc(p)}" aria-label="${esc(base(p))}"><img src="${url(p)}" alt="" style="width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:8px;display:block"></button>`).join('')}</div>`};
    n.addEventListener('input',e=>{const k=e.target.dataset.r;if(k)PC.set({[k]:+e.target.value})});acts(w,n,{dark:()=>PC.set({dark:!PC.state.dark}),wifi:()=>PC.set({wifi:!PC.state.wifi}),bt:()=>PC.set({bt:!PC.state.bt}),bar:()=>PC.set({bar:!PC.state.bar}),dev:k=>PC.device(+k),wall:p=>PC.wallpaper(p)});w.fresh()}},
  events:{size:[430,690],side:true,start(w,n){n.innerHTML='<div class="pad"><p class="mute">Things that happen on a real PC. SuperDock hears about each one from Windows.</p><div></div></div>';w.fresh=()=>{n.querySelector('.pad>div').innerHTML=PC.events().map(([k,i,t,m,b])=>`<div class="row">${icon(i)}<div>${t}<small>${m}</small></div><button class="b" data-do="ev" data-v="${k}">${b}</button></div>`).join('')};acts(w,n,{ev:k=>{PC.event(k);w.fresh()}});w.fresh()}},
  guide:{size:[440,740],side:true,start(w,n){n.innerHTML='<div class="pad"></div>';w.fresh=()=>{const T=PC.tries;n.firstChild.innerHTML=`<h2>This is the real SuperDock, on a practice PC</h2><p class="mute">The files, windows and Wi-Fi are pretend. Nothing you do here is uploaded, and it is gone when you close the tab.</p><ul class="try">${T.map(t=>`<li class="${t.ok?'ok':''}"><i>${t.ok?icon('check-bold'):''}</i><span>${t.html}${t.ok?'<span style="position:absolute;clip-path:inset(50%)"> Done</span>':''}</span>${t.go&&!t.ok?`<button class="b" data-do="go" data-v="${t.id}">Open</button>`:''}</li>`).join('')}</ul><p class="mute">${T.filter(t=>t.ok).length} of ${T.length} tried</p>`};acts(w,n,{go:id=>PC.tries.find(t=>t.id===id).go()});w.fresh()}},
  custom:{size:[460,300],start(w,n,o){w.name_(o.name);n.innerHTML=`<div class="pad">${o.html}</div>`;if(o.size)Object.assign(w.p,{w:o.size[0],h:o.size[1]}),place(w,w.p);acts(w,n,Object.fromEntries(Object.entries(o.do||{}).map(([k,f])=>[k,v=>f(w,v)])));o.start?.(w,n)}}
};

/* ---------- taskbar, start menu and clock ---------- */
function paint(){$('.icons').innerHTML=ls(at('Desktop')).map(p=>itemHtml(p,picked.has(p))).join('')+`<button class="item" data-app="bin" style="--c:#dfe7f2"><div class="pic">${icon('trash-simple')}</div><span>Recycle Bin</span></button>`}
const clock=()=>{const d=new Date();return `${d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}<br>${d.toLocaleDateString([],{day:'numeric',month:'short',year:'numeric'})}`};
function paintBar(){
  const s=PC.state,ids=[...PIN,...new Set(wins.map(w=>w.app).filter(a=>!PIN.includes(a)&&a!=='custom'))],one=(id,w,i,name)=>`<button data-app="${id}" ${w&&id==='custom'?`data-id="${w.id}"`:''} class="${w?'run':''} ${w&&w===front?'front':''}" title="${esc(name)}" aria-label="${esc(name)}${w?', open':''}">${icon(i)}</button>`;
  bar.innerHTML=`<div class="sys" style="width:170px"><button data-t="site" title="Back to the website">${icon('arrow-u-up-left-bold')}Website</button></div><div class="apps"><button data-t="start" title="Start" aria-label="Start">${icon('squares-four')}</button>${ids.map(id=>one(id,front?.app===id?front:wins.find(w=>w.app===id),APPS[id].icon,APPS[id].name)).join('')}${wins.filter(w=>w.app==='custom').map(w=>one('custom',w,w.icon,w.title)).join('')}</div><div class="sys" style="display:flex"><button class="logo" data-t="dock" title="SuperDock" aria-label="SuperDock in the tray">${s.dead?icon('arrow-clockwise'):typeof logo==='function'?logo():''}</button><button data-t="net" title="${s.wifi?'Wi-Fi: Home':'Wi-Fi is off'}, volume ${s.vol}%, battery ${s.batt}%" aria-label="Quick settings">${icon(s.wifi?'wifi-high':'airplane-tilt')}${icon(s.muted||!s.vol?'speaker-slash':'speaker-high')}${icon(s.plug?'battery-charging':s.batt<=20?'battery-low':'battery-high')}</button><button class="clock num" data-t="clock" aria-label="Date and time">${clock()}</button></div>`;
  bar.classList.toggle('hides',!!s.bar);
}
setInterval(()=>{const n=bar.querySelector('.clock'),t=clock();if(n&&n.innerHTML!==t)n.innerHTML=t},5e3);
bar.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.app;
  if(a){const xs=wins.filter(w=>a==='custom'?w.id==b.dataset.id:w.app===a);if(!xs.length)open(a);else if(xs.includes(front)&&xs.length===1)minimise(front);else focus(xs[(xs.indexOf(front)+1)%xs.length])}
  const t=b.dataset.t,r=b.getBoundingClientRect();if(t==='net')open('settings');if(t==='clock')ON.tell({t:'mcp_open',id:'world'});if(t==='site')location.href='../index.html';
  if(t==='dock'){if(PC.state.dead)return location.reload();menu({clientX:r.x-60,clientY:r.y-180},[['Open SuperDock','app-window',()=>ON.tell({t:'tray',do:'open'})],['Hide or show','eye-slash',()=>ON.tell({t:'tray',do:'hide'})],['Settings','gear-six',()=>ON.tell({t:'tray',do:'settings'})],['Quit SuperDock','power',()=>PC.quit()]])}
  if(t==='start')start()});
bar.addEventListener('contextmenu',e=>e.preventDefault());
function start(){
  if(desk.querySelector('.start'))return shut();shut();const n=make(`<div class="menu start" role="dialog" aria-label="Start"><div class="grid">${Object.entries(APPS).map(([k,a])=>`<button class="item" data-app="${k}"><div class="pic">${icon(a.icon)}</div><span>${esc(a.name)}</span></button>`).join('')}</div><div class="foot"><a class="b go" href="../index.html#download">${icon('download-simple')}Get SuperDock</a><button class="b" data-t="fresh">${icon('arrow-clockwise')}Start the PC again</button></div></div>`);n.style.zIndex=99999;desk.append(n);
  const out=e=>{if(!e.composedPath().includes(n)&&!e.composedPath().includes(bar))shut()};addEventListener('pointerdown',out,true);shut=()=>{removeEventListener('pointerdown',out,true);n.remove();shut=()=>{}};
  n.addEventListener('click',e=>{const a=e.target.closest('[data-app]')?.dataset.app;if(a){shut();open(a)}if(e.target.closest('[data-t=fresh]')){sessionStorage.clear();location.reload()}});n.querySelector('button').focus();
}
root.addEventListener('keydown',e=>{if(e.key==='Escape')shut()});
$('.icons').addEventListener('dblclick',e=>{if(e.target.closest('[data-app]'))open('bin')});$('.icons').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('[data-app]'))open('bin')});
listFiles($('.icons'),()=>at('Desktop'));
desk.addEventListener('pointerdown',e=>{if(e.target===desk||e.target.closest('.icons')||e.target===wall)focus(null)});
desk.addEventListener('contextmenu',e=>{if(!e.target.closest('.w,.menu,textarea'))e.preventDefault()});
addEventListener('resize',()=>{for(const w of wins){if(w.max)place(w,{x:0,y:0,w:innerWidth,h:innerHeight-48});else place(w,{...w.p,x:Math.max(80-w.p.w,Math.min(w.p.x,innerWidth-120)),y:Math.max(0,Math.min(w.p.y,innerHeight-100))})}});

/* ---------- the window that asks for a file ---------- */
function choose({folder,many,kinds}){
  const ok_=(kinds?.[1]||'').split(';').map(k=>k.replace(/^\*\.?/,'').toLowerCase()).filter(Boolean),fits=p=>files.get(p).dir||!folder&&(!ok_.length||ok_.includes(ext(p)));
  return new Promise(done=>{let dir=at(folder?'Downloads':/pdf/.test(ok_)?'Desktop':/wav|mp3/.test(ok_)?'Music':/mp4/.test(ok_)?'Videos':/png|jpg/.test(ok_)?'Pictures':'Desktop'),sel=new Set();const was=document.activeElement;
    const n=make(`<div class="back"><div class="dlg" role="dialog" aria-modal="true" aria-label="Choose"><h2>${folder?'Choose a folder':kinds?'Choose: '+esc(kinds[0]):'Choose a file'}</h2><div class="split"><div class="side">${['Desktop','Documents','Downloads','Pictures','Music','Videos'].map(d=>`<button data-do="to" data-v="${esc(at(d))}">${icon('folder-open')}${d}</button>`).join('')}</div><div class="grid" role="listbox" aria-label="Files" aria-multiselectable="${!!many}"></div></div><div class="foot">${folder?'<p></p>':`<p>${many?'Click every file you want.':''}</p><button class="b" data-do="mine">${icon('file-plus')}From my computer</button>`}<button class="b" data-do="no">Cancel</button><button class="b go" data-do="yes">${folder?'Choose this folder':'Open'}</button></div></div></div>`);
    const g=n.querySelector('.grid'),go=n.querySelector('[data-do=yes]'),draw=()=>{for(const b of n.querySelectorAll('.side button'))b.setAttribute('aria-current',b.dataset.v===dir);g.innerHTML=ls(dir).filter(fits).map(p=>itemHtml(p,sel.has(p))).join('')||`<p class="mute">${folder?'No folders inside this one.':'No file here fits. Look in another folder.'}</p>`;go.disabled=!folder&&!sel.size;n.querySelector('.foot p').textContent=folder?dir:many?`${sel.size} chosen. Click every file you want`:''};
    const end=r=>{removeEventListener('keydown',esc_,true);n.remove();was?.focus?.();done(r)},esc_=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();end([])}};addEventListener('keydown',esc_,true);
    const pick=p=>{if(files.get(p).dir){dir=p;sel.clear()}else{if(!many)sel=new Set([p]);else sel.has(p)?sel.delete(p):sel.add(p)}draw();[...g.querySelectorAll('[data-path]')].find(b=>b.dataset.path===p)?.focus()};
    n.addEventListener('click',async e=>{const p=e.target.closest('[data-path]')?.dataset.path;if(p)return pick(p);const b=e.target.closest('[data-do]');if(!b)return;const k=b.dataset.do;if(k==='to'){dir=b.dataset.v;sel.clear();draw()}if(k==='no')end([]);if(k==='yes')end(folder?[dir]:[...sel]);if(k==='mine'){const xs=await upload(at('Downloads'),!!many);if(xs.length)end(xs)}});
    n.addEventListener('dblclick',e=>{const p=e.target.closest('[data-path]')?.dataset.path;if(p&&!files.get(p).dir&&!many)end([p])});
    top.append(n);draw();n.querySelector('.side button').focus()});
}

/* ---------- a picture of the desktop, for screenshots, the glass themes and window previews ---------- */
const shots=new WeakMap();
const small=img=>{const w=img.clientWidth,h=img.clientHeight,k=img.src+w+'x'+h;if(shots.get(img)?.k===k)return shots.get(img).u;if(!w||!h||!(img.naturalWidth||img.videoWidth))return '';const c=document.createElement('canvas'),d=devicePixelRatio;c.width=w*d;c.height=h*d;const x=c.getContext('2d'),iw=img.naturalWidth||img.videoWidth,ih=img.naturalHeight||img.videoHeight,s=Math.max(c.width/iw,c.height/ih);x.drawImage(img,(c.width-iw*s)/2,(c.height-ih*s)/2,iw*s,ih*s);const u=c.toDataURL(/\.png/.test(img.src)?'image/png':'image/jpeg',.85);if(img.tagName==='IMG')shots.set(img,{k,u});return u};
let lastDesk='';
async function picture({only,same}={}){
  const W=innerWidth,H=innerHeight,k=devicePixelRatio,copy=desk.cloneNode(true),a=[...desk.querySelectorAll('*')],b=[...copy.querySelectorAll('*')];
  a.forEach((n,i)=>{const m=b[i];if(n===wall)return m.remove();
    if(n.tagName==='IMG')m.setAttribute('src',small(n));else if(n.tagName==='CANVAS'||n.tagName==='VIDEO'){const g=document.createElement('img');g.src=n.tagName==='VIDEO'?small(n):n.toDataURL('image/jpeg',.85);g.style.cssText=`width:${n.clientWidth}px;height:${n.clientHeight}px`;m.replaceWith(g)}
    else if(n.tagName==='TEXTAREA'){const g=document.createElement('div');g.textContent=n.value||n.placeholder;g.style.cssText=`flex:1;min-height:0;overflow:hidden;white-space:pre-wrap;padding:14px 16px;font-size:15px;line-height:1.6;background:var(--field)`;m.replaceWith(g)}
    else if(n.tagName==='INPUT')m.setAttribute('value',n.value);
    if(n.scrollTop&&m.firstElementChild)m.firstElementChild.style.marginTop=-n.scrollTop+'px'});
  if(only){for(const w of copy.querySelectorAll('.w'))if(w.style.zIndex!==only.el.style.zIndex)w.remove();else w.hidden=false;for(const s of ['.icons','.bar','.shade','.menu'])copy.querySelector(s)?.remove()}
  const xml=new XMLSerializer().serializeToString(copy);if(same&&!only&&xml+wall.src===lastDesk)return null;if(!only)lastDesk=xml+wall.src;
  const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${D.css.replace(/&/g,'&amp;').replace(/</g,'&lt;')}*{animation:none!important;transition:none!important}</style>${xml}</div></foreignObject></svg>`);await im.decode();
  const c=document.createElement('canvas');c.width=Math.round(W*k);c.height=Math.round(H*k);const x=c.getContext('2d');if(wall.naturalWidth){const s=Math.max(c.width/wall.naturalWidth,c.height/wall.naturalHeight),w=wall.naturalWidth*s,h=wall.naturalHeight*s;x.drawImage(wall,(c.width-w)/2,(c.height-h)/2,w,h)}
  x.drawImage(im,0,0,c.width,c.height);return c;
}
const crop=(c,{x,y,w,h})=>{const o=document.createElement('canvas');o.width=Math.max(1,Math.round(w));o.height=Math.max(1,Math.round(h));o.getContext('2d').drawImage(c,-Math.round(x),-Math.round(y));return o};
// the words inside a part of the screen, read from the page itself and not guessed from pixels
function words(a){
  const k=devicePixelRatio,x0=a.x/k,y0=a.y/k,x1=x0+a.w/k,y1=y0+a.h/k,got=[],zOf=n=>+(n?.style.zIndex||0),tops=wins.filter(shown).map(w=>({n:w.el,r:w.el.getBoundingClientRect()}));
  const add=(t,r,n)=>{const cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;if(!t.trim()||!r.width||cx<x0||cx>x1||cy<y0||cy>y1)return;const w=n.closest('.w');if(tops.some(o=>o.n!==w&&zOf(o.n)>zOf(w)&&cx>o.r.left&&cx<o.r.right&&cy>o.r.top&&cy<o.r.bottom)&&!n.closest('.bar,.menu'))return;got.push({t:t.trim(),x:r.left,y:cy})};
  const walk=document.createTreeWalker(desk,NodeFilter.SHOW_TEXT),r=document.createRange();
  for(let n;n=walk.nextNode();){if(!n.data.trim()||n.parentElement.closest('[hidden],svg'))continue;let line='',was=null,box=null;for(const m of n.data.matchAll(/\S+/g)){r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);const q=r.getBoundingClientRect();if(was!=null&&Math.abs(q.top-was)<4){line+=' '+m[0];box=new DOMRect(box.x,box.y,q.right-box.x,box.height)}else{if(box)add(line,box,n.parentElement);line=m[0];box=q}was=q.top}if(box)add(line,box,n.parentElement)}
  for(const t of desk.querySelectorAll('textarea')){const q=t.getBoundingClientRect();if(q.width&&q.left<x1&&q.right>x0&&q.top<y1&&q.bottom>y0)got.push({t:t.value,x:q.left,y:Math.max(q.top,y0)})} // shortcut: a text box counts whole, measure its lines if a part of it must be read
  got.sort((a,b)=>Math.abs(a.y-b.y)<7?a.x-b.x:a.y-b.y);let out='',y=null;for(const g of got){out+=y==null?g.t:Math.abs(g.y-y)<7?'  '+g.t:'\n'+g.t;y=g.y}return out;
}

return {D,HOME,at,esc,base,up,ext,kind,icon,look,files,bin,mkdir,free,get,blob,put,ls,under,info,url,move,copy,recycle,restore,changed,fill,zip,unzip,TRACKS,TYPE,wins,open,openPath,close,focus,minimise,place,shown,drag,type,real,choose,picture,crop,words,paint,paintBar,make,desk,top,root,pcHost,wall,shade,warm,APPS,menu,save,
  get front(){return front},get field(){return field},get on(){return ON},set on(v){ON=v},get deskAt(){return deskAt},set deskAt(v){deskAt=v;for(const w of wins)w.el.hidden=!shown(w);front=undefined;focus(wins.filter(shown).sort((a,b)=>b.el.style.zIndex-a.el.style.zIndex)[0]||null)},desktops};
})();

/* SuperDock prototype: the tools found in Luma Ring that were still missing. Loaded after nano.js.
   Sections: files and zip, images, sound, video, documents, clipboard, system, ring, lyrics (the only online part). */
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const stem=n=>n.replace(/\.[^.]+$/,'');
function dl(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);status(name+' saved')}
const choose=(to,label,accept,many)=>`<label class="chip file">${label}<input type="file" data-file-in="${to}" accept="${accept}" ${many?'multiple':''}></label>`;

/* ---------- images ---------- */
const LOOKS={None:'',Vivid:'saturate(1.45) contrast(1.08)',Warm:'sepia(.28) saturate(1.2)',Cool:'hue-rotate(-12deg) saturate(.95) brightness(1.04)',Fade:'contrast(.82) brightness(1.1) saturate(.8)',Mono:'grayscale(1)',Noir:'grayscale(1) contrast(1.45) brightness(.9)'};
const BACK={None:null,Blue:['#9cc9ff','#1a62f0'],Sunset:['#ffd08a','#f0568c'],Dark:['#3a3a3d','#161617'],White:['#fff','#fff']};
const RATIO={Square:1,'4:3':4/3,'16:9':16/9,'9:16':9/16};
const freshIm=x=>({name:x?.raw?x.name:'Beach.jpg',raw:x?.raw||photo(),note:x&&!x.raw?x.name+' is only a sample name, so this is a sample picture.':'',turn:0,fx:false,fy:false,crop:null,boxes:[]});
const IM=()=>P.im??=freshIm();
const IMDEF={imlook:'None',imb:100,imc:100,ims:100,imwm:'',imback:'None',imsize:'Original'};
// boxes and the crop are fractions of the turned picture, so they have to turn and flip with it
const turnBox=b=>({...b,x:1-b.y-b.h,y:b.x,w:b.h,h:b.w}), flipBox=b=>({...b,x:1-b.x-b.w}), flopBox=b=>({...b,y:1-b.y-b.h});
const moveBoxes=f=>{const m=IM();m.boxes=m.boxes.map(f);if(m.crop)m.crop=f(m.crop)};
function orient(b,m){const t=m.turn%2,c=cv(t?b.height:b.width,t?b.width:b.height),x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.scale(m.fx?-1:1,m.fy?-1:1);x.rotate(m.turn*Math.PI/2);x.drawImage(b,-b.width/2,-b.height/2);x.resetTransform();return c}
function hideBoxes(c,boxes){const x=c.getContext('2d');for(const b of boxes){const X=b.x*c.width,Y=b.y*c.height,W=b.w*c.width,H=b.h*c.height;if(W<1||H<1)continue;
  if(b.s==='Blackout'){x.fillStyle='#000';x.fillRect(X,Y,W,H);continue}
  // both styles throw the detail away first, because a plain blur can be undone
  const k=Math.max(W,H)/9,s=cv(W/k,H/k);s.getContext('2d').drawImage(c,X,Y,W,H,0,0,s.width,s.height);x.imageSmoothingEnabled=b.s==='Blur';x.imageSmoothingQuality='high';x.drawImage(s,X,Y,W,H);x.imageSmoothingEnabled=true}}
function buildImage(b,m,whole){
  let c=orient(b,m);hideBoxes(c,m.boxes);if(whole)return c;
  const r=m.crop||{x:0,y:0,w:1,h:1},w=r.w*c.width,h=r.h*c.height,long=Math.max(w,h),size=st('imsize','Original'),k=size==='Half'?.5:Math.min(1,(parseInt(size)||long)/long);
  const o=cv(w*k,h*k),x=o.getContext('2d');x.filter=[LOOKS[st('imlook','None')],`brightness(${st('imb',100)}%) contrast(${st('imc',100)}%) saturate(${st('ims',100)}%)`].join(' ').trim();x.drawImage(c,r.x*c.width,r.y*c.height,w,h,0,0,o.width,o.height);x.filter='none';
  const t=st('imwm','').trim();if(t){const f=Math.max(12,o.width/22),left=/left/.test(st('imwc','Bottom right')),top=/Top/.test(st('imwc','Bottom right'));x.font=`600 ${f}px "Segoe UI",sans-serif`;x.textAlign=left?'left':'right';x.textBaseline=top?'top':'bottom';x.shadowColor='rgb(0 0 0/.6)';x.shadowBlur=f/3;x.fillStyle='rgb(255 255 255/.85)';x.fillText(t,left?f*.7:o.width-f*.7,top?f*.6:o.height-f*.6,o.width-f*1.4)}
  const g=BACK[st('imback','None')];if(!g)return o;
  const p=Math.max(o.width,o.height)*.08,z=cv(o.width+2*p,o.height+2*p),y=z.getContext('2d'),q=y.createLinearGradient(0,0,z.width,z.height);q.addColorStop(0,g[0]);q.addColorStop(1,g[1]);y.fillStyle=q;y.fillRect(0,0,z.width,z.height);
  y.save();y.beginPath();y.roundRect(p,p,o.width,o.height,p/3);y.clip();y.drawImage(o,p,p);y.restore();return z;
}
const SHEET={Square:[1080,1080],Story:[1080,1920],Wide:[1920,1080]};
async function buildCollage(){
  const fs=P.cols?.length?P.cols:[IM().raw],[W,H]=SHEET[st('imsheet','Square')],n=fs.length,cols=Math.max(1,Math.min(n,Math.round(Math.sqrt(n*W/H)))),rows=Math.ceil(n/cols),g=W/90,c=cv(W,H),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
  for(let k=0;k<n;k++){const b=await createImageBitmap(fs[k]),r=Math.floor(k/cols),inRow=Math.min(cols,n-r*cols),w=(W-g*(inRow+1))/inRow,h=(H-g*(rows+1))/rows,z=Math.max(w/b.width,h/b.height);
    x.drawImage(b,(b.width-w/z)/2,(b.height-h/z)/2,w/z,h/z,g+(k%cols)*(w+g),g+r*(h+g),w,h);b.close()}
  return c;
}
const imTab=()=>st('imtab','Crop'), wholeTab=()=>/Crop|Hide|QR/.test(imTab());
const imResult=async()=>imTab()==='Collage'?buildCollage():buildImage(IM().bmp??=await createImageBitmap(IM().raw),IM());
let imRun=0;
async function paintIm(){
  const n=body.querySelector('[data-im]');if(!n)return;const m=IM(),run=++imRun;let c;
  try{if(!m.small){const b=m.bmp??=await createImageBitmap(m.raw),k=Math.min(1,900/Math.max(b.width,b.height));m.small=await createImageBitmap(b,{resizeWidth:Math.max(1,Math.round(b.width*k)),resizeHeight:Math.max(1,Math.round(b.height*k)),resizeQuality:'high'})}
    c=imTab()==='Collage'?await buildCollage():buildImage(m.small,m,wholeTab())}
  catch{P.im=null;return status('That file is not an image this browser can read')}
  if(run!==imRun||!n.isConnected)return; n.width=c.width;n.height=c.height;const x=n.getContext('2d');x.drawImage(c,0,0);
  const box=m.drag||(imTab()==='Crop'&&m.crop);if(box){const [X,Y,W,H]=[box.x*n.width,box.y*n.height,box.w*n.width,box.h*n.height];x.fillStyle='rgb(0 0 0/.55)';x.beginPath();x.rect(0,0,n.width,n.height);x.rect(X,Y,W,H);x.fill('evenodd');x.strokeStyle='#fff';x.lineWidth=Math.max(2,n.width/250);x.strokeRect(X,Y,W,H)}
}
const boxOf=(a,b)=>({x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])});
function initIm(n){const at=e=>{const r=n.getBoundingClientRect();return [(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height].map(v=>Math.min(1,Math.max(0,v)))};let a;
  n.onpointerdown=e=>{if(!/Crop|Hide/.test(imTab()))return;n.setPointerCapture(e.pointerId);a=at(e)};
  n.onpointermove=e=>{if(a){IM().drag=boxOf(a,at(e));paintIm()}};
  n.onpointerup=n.onpointercancel=()=>{const m=IM(),b=m.drag;a=null;m.drag=null;if(b&&b.w>.01&&b.h>.01){if(imTab()==='Crop')m.crop=b;else m.boxes.push({...b,s:st('imhide','Pixelate')})}render()};paintIm()}
const IMSIDE={
  Crop:()=>`<p>Drag on the picture to crop it.</p>`+wrap(...Object.keys(RATIO).map(r=>chip('imRatio',r,r)),chip('imWhole','','Whole picture'))+wrap(chip('imTurn','','Rotate right'),chip('imFlip','fx','Flip sideways'),chip('imFlip','fy','Flip upside down'))+`<p>Size</p>`+pick('imsize',['Original','Half','1920 px','256 px'],'Original'),
  Look:()=>pick('imlook',Object.keys(LOOKS),'None')+range('imb','Brightness',100,200,'%',20)+range('imc','Contrast',100,200,'%',20)+range('ims','Colour',100,200,'%'),
  Watermark:()=>`<input class="field" data-txt="imwm" value="${esc(st('imwm',''))}" placeholder="Your name" aria-label="Watermark text" autocomplete="off">`+pick('imwc',['Top left','Top right','Bottom left','Bottom right'],'Bottom right'),
  Backdrop:()=>`<p>A frame around the picture, for posts and slides.</p>`+pick('imback',Object.keys(BACK),'None'),
  Hide:()=>`<p>Drag over faces, names or numbers. The detail is really removed.</p>`+pick('imhide',['Pixelate','Blur','Blackout'],'Pixelate')+wrap(chip('imUnhide','','Undo last'))+`<p>The desktop app will also find faces and card numbers for you.</p>`,
  Collage:()=>wrap(choose('cols','Choose pictures','image/*',true))+pick('imsheet',Object.keys(SHEET),'Square')+`<p>${P.cols?.length?P.cols.length+(P.cols.length===1?' picture':' pictures'):'Choose two or more pictures.'}</p>`,
  QR:()=>wrap(chip('imQr','','Read QR code'))+(P.qr?`<h3>${esc(P.qr)}</h3>`+wrap(chip('copyT',P.qr,'Copy'),chip('clipText',P.qr,'Send to Clips')):'<p>Choose a picture with a QR code in it.</p>')
};
let qrLib;
const loadQr=()=>qrLib??=new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/jsqr.js';s.onload=ok;s.onerror=()=>{qrLib=null;no()};document.head.append(s)});
async function readQr(b){await loadQr();for(const max of [1000,2000,500]){const k=Math.min(1,max/Math.max(b.width,b.height)),c=cv(b.width*k,b.height*k),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);const d=x.getImageData(0,0,c.width,c.height),r=window.jsQR(d.data,d.width,d.height);if(r?.data)return r.data}return ''}

/* ---------- markup ---------- */
const MT=['Pen','Highlighter','Arrow','Box','Circle','Number','Text','Blackout'];
function drawMarks(x,list){
  x.lineCap=x.lineJoin='round';let n=0;
  for(const {t,c,p,w} of list){const a=p[0],b=p[p.length-1],W=b[0]-a[0],H=b[1]-a[1];x.save();x.lineWidth=5;x.strokeStyle=x.fillStyle=INK[c];x.beginPath();
    if(t==='Text'){x.font='600 26px "Segoe UI",sans-serif';x.textBaseline='middle';x.shadowColor='rgb(0 0 0/.55)';x.shadowBlur=6;x.fillText(w,...b)}
    else if(t==='Number'){x.arc(...b,17,0,7);x.fill();x.fillStyle=c==='Yellow'?'#000':'#fff';x.font='700 20px "Segoe UI",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(++n,b[0],b[1]+1)}
    else if(t==='Blackout'){x.fillStyle='#000';x.fillRect(...a,W,H)}
    else{
      if(t==='Box')x.rect(...a,W,H);
      else if(t==='Circle')x.ellipse(a[0]+W/2,a[1]+H/2,Math.abs(W/2),Math.abs(H/2),0,0,7);
      else if(t==='Arrow'){const g=Math.atan2(H,W);x.moveTo(...a);x.lineTo(...b);for(const s of [-.5,.5]){x.moveTo(...b);x.lineTo(b[0]-24*Math.cos(g+s),b[1]-24*Math.sin(g+s))}}
      else{if(t==='Highlighter'){x.lineWidth=22;x.globalAlpha=.4}x.moveTo(...a);p.forEach(q=>x.lineTo(...q))}
      x.stroke()}
    x.restore()}
}
const markTools=()=>pick('mtool',MT,'Pen')+(st('mtool','Pen')==='Text'?`<input class="field" data-txt="mword" value="${esc(st('mword',''))}" placeholder="Type, then click the picture" aria-label="Text to place" autocomplete="off">`:'');

/* ---------- sound ---------- */
const RATE=44100;
const chan=(b,c)=>b.getChannelData(Math.min(c,b.numberOfChannels-1));
function mkBuf(chs){const b=new AudioBuffer({length:Math.max(1,chs[0].length),numberOfChannels:chs.length,sampleRate:RATE});chs.forEach((d,c)=>b.copyToChannel(d,c));return b}
const each=(b,f)=>mkBuf(Array.from({length:b.numberOfChannels},(_,c)=>f(b.getChannelData(c))));
const cutBuf=(b,s,e)=>each(b,d=>d.slice(s,Math.max(s+1,e)));
function joinBuf(a,b,gap){
  const n=Math.max(a.numberOfChannels,b.numberOfChannels),x=gap==='Crossfade'?Math.min(RATE,a.length,b.length):0,p=gap==='Pause'?RATE:0;
  return mkBuf(Array.from({length:n},(_,c)=>{const A=chan(a,c),B=chan(b,c),o=new Float32Array(A.length+B.length+p-x);o.set(A);const at=A.length+p-x;
    for(let k=0;k<B.length;k++){const f=k<x?k/x:1;o[at+k]=(x&&k<x?o[at+k]*(1-f):0)+B[k]*f}return o}));
}
// WSOLA: overlapping slices, each nudged to line up with the last one, so speed changes and pitch does not
function stretchBuf(b,r){
  const N=2048,H=N/2,src=chan(b,0),len=Math.ceil(b.length/r),at=[];let prev=0;
  for(let o=0;o<len;o+=H){let a=Math.round(o*r);if(o){let best=-Infinity,to=a;for(let d=-512;d<=512;d+=8){const p=a+d;if(p<0)continue;let s=0;for(let k=0;k<H;k+=8)s+=(src[p+k]||0)*(src[prev+H+k]||0);if(s>best){best=s;to=p}}a=to}at.push(a);prev=a}
  return each(b,d=>{const out=new Float32Array(len);at.forEach((a,n)=>{for(let k=0;k<N&&n*H+k<len;k++){const w=!n&&k<H?1:.5-.5*Math.cos(2*Math.PI*k/N);out[n*H+k]+=(d[a+k]||0)*w}});return out});
}
function evenBuf(b){let sum=0,peak=0;for(let c=0;c<b.numberOfChannels;c++)for(const v of b.getChannelData(c)){sum+=v*v;peak=Math.max(peak,Math.abs(v))}if(!peak)return b;const g=Math.min(.126/Math.sqrt(sum/b.length/b.numberOfChannels),.97/peak);return each(b,d=>d.map(v=>v*g))}
const monoBuf=b=>mkBuf([chan(b,0).map((v,k)=>(v+chan(b,1)[k])/2)]);
function wavOf(b){const n=b.numberOfChannels,d=new DataView(new ArrayBuffer(44+b.length*n*2)),s=(o,t)=>[...t].forEach((c,k)=>d.setUint8(o+k,c.charCodeAt(0)));
  s(0,'RIFF');d.setUint32(4,36+b.length*n*2,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,n,true);d.setUint32(24,RATE,true);d.setUint32(28,RATE*n*2,true);d.setUint16(32,n*2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,b.length*n*2,true);
  const ch=Array.from({length:n},(_,c)=>b.getChannelData(c));let o=44;for(let k=0;k<b.length;k++)for(const c of ch){d.setInt16(o,Math.max(-1,Math.min(1,c[k]))*32767,true);o+=2}return new Blob([d],{type:'audio/wav'})}
const tune=()=>mkBuf([Float32Array.from({length:RATE*6},(_,k)=>{const t=k/RATE,n=[262,330,392,523,392,330][Math.floor(t)%6],f=t%1;return Math.sin(2*Math.PI*n*t)*.3*Math.min(1,f*40)*Math.exp(-2*f)})]);
const AU=()=>P.au??={name:'Sample tune',buf:tune(),old:[]};
const auPick=()=>{const b=AU().buf,a=st('a0',0)/100,z=st('a1',100)/100;return [Math.floor(Math.min(a,z)*b.length),Math.ceil(Math.max(a,z)*b.length)]};
const secs=n=>{const s=n/RATE;return mmss(s)+'.'+Math.floor(s%1*10)};
let auSrc;
const auStop=()=>{try{auSrc?.stop()}catch{}auSrc=null;P.auPlay=false};
const auSet=b=>{const m=AU();auStop();m.old=[...m.old,m.buf].slice(-8);m.buf=b;P.a0=0;P.a1=100;render()};
const decode=async f=>new OfflineAudioContext(2,1,RATE).decodeAudioData(await f.arrayBuffer());
function paintWave(c){const x=c.getContext('2d'),b=AU().buf,d=chan(b,0),W=c.width,H=c.height,[s,e]=auPick(),step=Math.max(1,Math.floor(d.length/W/60));x.clearRect(0,0,W,H);
  for(let k=0;k<W;k+=3){const a=Math.floor(k/W*d.length),z=Math.floor((k+3)/W*d.length);let m=0;for(let j=a;j<z;j+=step)m=Math.max(m,Math.abs(d[j]));const h=Math.max(2,m*H);x.fillStyle=a>=s&&a<=e?'#3b8cff':'#5a5a5f';x.fillRect(k,(H-h)/2,2,h)}}
function initWave(c){let a=null;const at=e=>{const r=c.getBoundingClientRect();return Math.round(Math.min(1,Math.max(0,(e.clientX-r.x)/r.width))*100)},set=(p,q)=>{P.a0=Math.min(p,q);P.a1=Math.max(p,q);paintWave(c);const n=body.querySelector('[data-sel]');if(n)n.textContent=auText()};
  c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);a=at(e)};c.onpointermove=e=>{if(a!=null)set(a,at(e))};c.onpointerup=c.onpointercancel=()=>{if(a==null)return;a=null;if(P.a1-P.a0<1){P.a0=0;P.a1=100}render()};paintWave(c)}
const auText=()=>{const [s,e]=auPick();return `Selected ${secs(s)} to ${secs(e)} of ${secs(AU().buf.length)}`};

/* ---------- video: played once into a canvas and recorded, so it takes as long as the clip ---------- */
const VE=()=>P.ve??={files:[]};
const meta=v=>new Promise((ok,no)=>{v.onloadedmetadata=()=>{if(isFinite(v.duration))return ok();v.ondurationchange=()=>{if(isFinite(v.duration)){v.ondurationchange=null;ok()}};v.currentTime=1e9};v.onerror=no}); // recordings carry no length until they are read to the end
const seek=(v,t)=>new Promise(ok=>{v.onseeked=()=>{v.onseeked=null;ok()};v.currentTime=Math.min(t,Math.max(0,v.duration-.02))});
let veStop;
async function recordClip(files,{from=0,to=1,rate=1,ratio=0,sound=true}={}){
  const v=document.createElement('video');v.playsInline=true;const type=['video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t)),parts=[];let c,x,rec,done,ac,halt=false,kill;veStop=()=>{halt=true;v.pause();kill?.()};
  for(const f of files){const url=URL.createObjectURL(f),ready=meta(v);v.src=url;await ready;const a=from*v.duration,z=to*v.duration;await seek(v,a);
    if(!c){const k=v.videoWidth/v.videoHeight,w=ratio?Math.min(v.videoWidth,v.videoHeight*ratio):v.videoWidth,h=ratio?w/ratio:w/k;c=cv(Math.floor(w/2)*2,Math.floor(h/2)*2);x=c.getContext('2d');
      const s=c.captureStream(30);if(sound){ac=new AudioContext();await ac.resume();const d=ac.createMediaStreamDestination();ac.createMediaElementSource(v).connect(d);d.stream.getAudioTracks().forEach(t=>s.addTrack(t))}else v.muted=true;
      rec=new MediaRecorder(s,{mimeType:type,videoBitsPerSecond:8e6});rec.ondataavailable=e=>parts.push(e.data);done=new Promise(r=>rec.onstop=r)}
    const draw=()=>{const z=Math.max(c.width/v.videoWidth,c.height/v.videoHeight),w=c.width/z,h=c.height/z;x.drawImage(v,(v.videoWidth-w)/2,(v.videoHeight-h)/2,w,h,0,0,c.width,c.height)};draw();
    v.playbackRate=rate;rec.state==='inactive'?rec.start():rec.resume();await v.play();
    await new Promise(r=>{kill=r;const tick=()=>{draw();if(halt||v.ended||v.currentTime>=z)return r();setTimeout(tick,16)};tick()});v.pause();rec.pause();URL.revokeObjectURL(url);if(halt)break}
  rec.stop();await done;ac?.close();const blob=new Blob(parts,{type});if(!halt&&blob.size<500)throw Error('empty');return halt?null:{blob,ext:type.slice(6)}; // some graphics drivers record nothing, and an empty file must not look like a success
}

/* ---------- zip, just enough for Office and EPUB files ---------- */
const CRC=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?n>>>1^0xedb88320:n>>>1;return n>>>0});
const crc=b=>{let c=-1;for(const v of b)c=CRC[(c^v)&255]^c>>>8;return (c^-1)>>>0};
function zipOf(files,type){ // [name, text][]; stored, not squeezed
  const E=new TextEncoder(),out=[],dir=[];let at=0,dirLen=0;
  for(const [name,text] of files){const n=E.encode(name),d=E.encode(text),h=new DataView(new ArrayBuffer(30)),z=new DataView(new ArrayBuffer(46)),c=crc(d);
    h.setUint32(0,0x04034b50,true);z.setUint32(0,0x02014b50,true);z.setUint16(4,20,true);
    for(const [v,o] of [[h,4],[z,6]]){v.setUint16(o,20,true);v.setUint16(o+2,2048,true);v.setUint16(o+8,33,true);v.setUint32(o+10,c,true);v.setUint32(o+14,d.length,true);v.setUint32(o+18,d.length,true);v.setUint16(o+22,n.length,true)}
    z.setUint32(42,at,true);out.push(h,n,d);dir.push(z,n);at+=30+n.length+d.length;dirLen+=46+n.length}
  const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,dirLen,true);e.setUint32(16,at,true);return new Blob([...out,...dir,e],{type});
}
async function unzip(buf){
  const d=new DataView(buf),T=new TextDecoder();let e=buf.byteLength-22;while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw Error('zip');
  const files=new Map();let p=d.getUint32(e+16,true);
  for(let k=d.getUint16(e+10,true);k--;){const n=d.getUint16(p+28,true),how=d.getUint16(p+10,true),len=d.getUint32(p+20,true),at=d.getUint32(p+42,true);files.set(T.decode(new Uint8Array(buf,p+46,n)),{how,len,at});p+=46+n+d.getUint16(p+30,true)+d.getUint16(p+32,true)}
  return {names:[...files.keys()],async text(name){const f=files.get(name);if(!f)return '';const s=f.at+30+d.getUint16(f.at+26,true)+d.getUint16(f.at+28,true),raw=new Uint8Array(buf,s,f.len);if(!f.how)return T.decode(raw);
    const r=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let n=0;for(let x;!(x=await r.read()).done;){n+=x.value.length;if(n>1e8)throw Error('big');parts.push(x.value)}return new Blob(parts).text()}}; // a tiny file can unpack to gigabytes
}

/* ---------- documents: every file becomes paragraphs, a table or subtitles, and any of those can be written out ---------- */
const xml=t=>new DOMParser().parseFromString(t,'application/xml'), tags=(n,t)=>[...n.getElementsByTagNameNS('*',t)], num=n=>+(n.match(/(\d+)\D*$/)||[0,0])[1];
const plainMd=t=>t.replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/(\*\*|__)(.+?)\1/g,'$2').replace(/(^|\W)[*_]([^*_\n]+)[*_](?=\W|$)/g,'$1$2').replace(/`([^`]+)`/g,'$1');
function csvRows(t,sep){const rows=[[]];let f='',q=false;for(let k=0;k<t.length;k++){const c=t[k];if(q){if(c==='"'){if(t[k+1]==='"'){f+='"';k++}else q=false}else f+=c}else if(c==='"'&&!f)q=true;else if(c===sep){rows.at(-1).push(f);f=''}else if(c==='\n'){rows.at(-1).push(f.replace(/\r$/,''));f='';rows.push([])}else f+=c}if(f||rows.at(-1).length)rows.at(-1).push(f);return rows.filter(r=>r.length)}
function htmlDoc(t){const d=new DOMParser().parseFromString(t,'text/html'),Q='h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td,th';d.querySelectorAll('script,style').forEach(n=>n.remove());
  const trs=[...d.querySelectorAll('tr')];if(trs.length&&!d.querySelector('p,h1,h2,li'))return {rows:trs.map(r=>[...r.cells].map(c=>c.textContent.trim()))};
  const xs=[...d.querySelectorAll(Q)].filter(n=>!n.querySelector(Q)).map(n=>({h:+(n.localName.match(/^h(\d)/)||[0,0])[1],li:n.localName==='li',t:n.textContent.replace(/\s+/g,' ').trim()})).filter(x=>x.t);return {paras:xs.length?xs:[{h:0,t:d.body.textContent.trim()}]}}
const mdDoc=t=>({paras:t.replace(/\r/g,'').split(/\n\s*\n|\n(?=#{1,6} |\s*[-*] )|(?<=^#{1,6} .*)\n/m).map(p=>p.trim()).filter(Boolean).map(p=>{const h=p.match(/^(#{1,6}) /),li=/^[-*] /.test(p);return {h:h?h[1].length:0,li,t:plainMd(p.replace(/^(#{1,6}|[-*]) /,'').replace(/\n/g,' '))}})});
const stamp=s=>{const [h,m,x]=s.replace(',','.').split(':').length===3?s.replace(',','.').split(':'):['0',...s.replace(',','.').split(':')];return +h*3600+ +m*60+ +x};
const cueDoc=t=>({cues:t.replace(/\r/g,'').split(/\n\n+/).flatMap(b=>{const m=b.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)[^\n]*\n([\s\S]+)/);return m?[{a:stamp(m[1]),b:stamp(m[2]),t:m[3].trim()}]:[]})});
async function readDoc(name,f){
  const e=ext(name).toLowerCase();if(f.size>5e7)throw Error('big');if(e==='csv'||e==='tsv')return {rows:csvRows(await f.text(),e==='csv'?',':'\t')};
  if(e==='srt'||e==='vtt')return cueDoc(await f.text()); if(e==='html'||e==='htm')return htmlDoc(await f.text()); if(e==='md'||e==='txt')return mdDoc(await f.text());
  if(!/^(docx|pptx|xlsx|epub)$/.test(e))throw Error('kind'); const z=await unzip(await f.arrayBuffer()),by=r=>z.names.filter(n=>r.test(n)).sort((a,b)=>num(a)-num(b));
  if(e==='docx')return {paras:tags(xml(await z.text('word/document.xml')),'p').map(p=>({h:+(tags(p,'pStyle')[0]?.getAttribute('w:val')?.match(/^heading(\d)/i)||[0,0])[1],li:!!tags(p,'numPr').length,t:[...p.getElementsByTagName('*')].map(n=>n.localName==='t'?n.textContent:n.localName==='tab'&&n.parentNode.localName==='r'?'\t':n.localName==='br'?' ':'').join('').trim()})).filter(x=>x.t)};
  if(e==='pptx'){const paras=[];for(const [k,n] of by(/^ppt\/slides\/slide\d+\.xml$/).entries()){paras.push({h:2,t:'Slide '+(k+1)});for(const p of tags(xml(await z.text(n)),'p')){const t=tags(p,'t').map(x=>x.textContent).join('').trim();if(t)paras.push({h:0,t})}}return {paras}}
  if(e==='xlsx'){const ss=tags(xml(await z.text('xl/sharedStrings.xml')||'<a/>'),'si').map(s=>tags(s,'t').map(t=>t.textContent).join(''));const s=by(/^xl\/worksheets\/sheet\d+\.xml$/)[0];if(!s)throw Error('kind');
    return {rows:tags(xml(await z.text(s)),'row').map(r=>{const o=[];for(const c of tags(r,'c')){const col=[...(c.getAttribute('r')||'').replace(/\d/g,'')].reduce((a,l)=>a*26+l.charCodeAt(0)-64,0)-1,v=tags(c,'v')[0]?.textContent??'',t=c.getAttribute('t');o[col<0||col>16384?o.length:col]=t==='s'?ss[+v]:t==='inlineStr'?tags(c,'t').map(x=>x.textContent).join(''):v}return Array.from(o,x=>x??'')})}}
  const opf=tags(xml(await z.text('META-INF/container.xml')),'rootfile')[0]?.getAttribute('full-path'),o=xml(await z.text(opf)),base=opf.includes('/')?opf.replace(/[^/]+$/,''):'',ids=new Map(tags(o,'item').map(n=>[n.getAttribute('id'),n.getAttribute('href')])),paras=[];
  for(const r of tags(o,'itemref'))paras.push(...(htmlDoc(await z.text(base+decodeURIComponent(ids.get(r.getAttribute('idref'))||''))).paras||[]));return {paras};
}
const X=t=>esc(String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')), HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const TYPES=o=>HEAD+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${o.map(([p,t])=>`<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;
const RELS=o=>HEAD+`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${o.map(([t,p],n)=>`<Relationship Id="rId${n+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${t}" Target="${p}"/>`).join('')}</Relationships>`;
const colName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
const html=(d,title)=>`<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${X(title)}</title></head><body>\n${d.rows?`<table>${d.rows.map(r=>`<tr>${r.map(c=>`<td>${X(c)}</td>`).join('')}</tr>`).join('\n')}</table>`:paraHtml(d.paras)}\n</body></html>`;
const paraHtml=ps=>ps.map((p,k)=>p.h?`<h${p.h}>${X(p.t)}</h${p.h}>`:p.li?`${ps[k-1]?.li?'':'<ul>'}<li>${X(p.t)}</li>${ps[k+1]?.li?'':'</ul>'}`:`<p>${X(p.t)}</p>`).join('\n');
const cueTime=(s,c)=>{const ms=Math.round(s*1e3);return [pad(Math.floor(ms/36e5)),pad(Math.floor(ms/6e4)%60),pad(Math.floor(ms/1e3)%60)].join(':')+c+String(ms%1e3).padStart(3,'0')};
const csvOf=(rows,sep)=>rows.map(r=>r.map(c=>/["\r\n]/.test(c)||String(c).includes(sep)?`"${String(c).replaceAll('"','""')}"`:c).join(sep)).join('\r\n');
const WRITE={
  DOCX:d=>zipOf([['[Content_Types].xml',TYPES([['/word/document.xml','wordprocessingml.document.main'],['/word/styles.xml','wordprocessingml.styles']])],['_rels/.rels',RELS([['officeDocument','word/document.xml']])],['word/_rels/document.xml.rels',RELS([['styles','styles.xml']])],
    ['word/styles.xml',HEAD+`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1,2,3,4,5,6].map(n=>`<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:pPr><w:outlineLvl w:val="${n-1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${40-n*4}"/></w:rPr></w:style>`).join('')}</w:styles>`],
    ['word/document.xml',HEAD+`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${d.paras.map(p=>`<w:p>${p.h?`<w:pPr><w:pStyle w:val="Heading${p.h}"/></w:pPr>`:''}<w:r><w:t xml:space="preserve">${X((p.li?'\u2022 ':'')+p.t)}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`]]),
  EPUB:(d,t)=>zipOf([['mimetype','application/epub+zip'],['META-INF/container.xml',HEAD+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['book.opf',HEAD+`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:${crypto.randomUUID()}</dc:identifier><dc:title>${X(t)}</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">${new Date().toISOString().slice(0,19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="text"/></spine></package>`],
    ['nav.xhtml',HEAD+`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${X(t)}</title></head><body><nav epub:type="toc"><ol><li><a href="text.xhtml">${X(t)}</a></li></ol></nav></body></html>`],['text.xhtml',HEAD+`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${X(t)}</title></head><body>${paraHtml(d.paras)}</body></html>`]],'application/epub+zip'),
  HTML:(d,t)=>new Blob([html(d,t)]), Markdown:d=>new Blob([d.paras.map(p=>(p.h?'#'.repeat(p.h)+' ':p.li?'- ':'')+p.t).join('\n\n')]),
  Text:d=>new Blob([d.cues?d.cues.map(c=>c.t).join('\n'):d.paras.map(p=>p.t).join('\n\n')]),
  XLSX:d=>zipOf([['[Content_Types].xml',TYPES([['/xl/workbook.xml','spreadsheetml.sheet.main'],['/xl/worksheets/sheet1.xml','spreadsheetml.worksheet']])],['_rels/.rels',RELS([['officeDocument','xl/workbook.xml']])],['xl/_rels/workbook.xml.rels',RELS([['worksheet','worksheets/sheet1.xml']])],
    ['xl/workbook.xml',HEAD+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/worksheets/sheet1.xml',HEAD+`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${d.rows.map((r,y)=>`<row r="${y+1}">${r.map((c,x)=>/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(c)?`<c r="${colName(x)}${y+1}"><v>${c}</v></c>`:`<c r="${colName(x)}${y+1}" t="inlineStr"><is><t xml:space="preserve">${X(c)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`]]), // long numbers and leading zeros stay text, so phone numbers survive
  CSV:d=>new Blob(['\ufeff'+csvOf(d.rows,',')]), TSV:d=>new Blob([csvOf(d.rows,'\t')]),
  SRT:d=>new Blob([d.cues.map((c,n)=>`${n+1}\n${cueTime(c.a,',')} --> ${cueTime(c.b,',')}\n${c.t}`).join('\n\n')+'\n']), VTT:d=>new Blob(['WEBVTT\n\n'+d.cues.map(c=>`${cueTime(c.a,'.')} --> ${cueTime(c.b,'.')}\n${c.t}`).join('\n\n')+'\n'])
};
const SAVEAS={Markdown:'md',Text:'txt'};
const docTo=d=>d.cues?['SRT','VTT','Text']:d.rows?['XLSX','CSV','TSV','HTML']:['DOCX','EPUB','HTML','Markdown','Text'];
const DOC=()=>P.doc??={name:'Sample notes.md',d:mdDoc('# Trip notes\n\nWe leave on **Friday** at 9.\n\n- Tickets\n- Chargers\n\nMeet by the east exit.')};
const docAbout=d=>d.cues?d.cues.length+' subtitles':d.rows?d.rows.length+' rows':d.paras.length+' paragraphs';
async function openDoc(x){try{if(!x.raw)throw Error('kind');const d=await readDoc(x.name,x.raw);if(!(d.cues||d.rows||d.paras)?.length)throw Error('kind');P.doc={name:x.name,d};render()}catch(e){status(e.message==='big'?'That file is too large for the prototype':'Could not read that file here')}}

/* ---------- clipboard ---------- */
const SECRET=/\b(sk-[\w-]{16,}|sk_(live|test)_\w{10,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)|-----BEGIN [A-Z ]*PRIVATE KEY|\bbearer\s+[\w.~+/-]{16,}|\b(password|passcode|pwd)\s*[:=]\s*\S+/i;
function isCard(t){const d=t.replace(/[ -]/g,'');if(!/^\d{13,19}$/.test(d))return false;let s=0;[...d].reverse().forEach((c,k)=>{let v=+c;if(k%2){v*=2;if(v>9)v-=9}s+=v});return s%10===0}
const isSecret=t=>on_('csec')&&(SECRET.test(t)||isCard(t.trim()));
const skipSecret=t=>{if(!isSecret(t))return false;P.skipped=st('skipped',0)+1;banner('shield-check','Looks private, so it was not saved');return true};
const VAULTS=['Bitwarden','1Password','KeePass','LastPass','Dashlane'];
const textClips=()=>S.clips.filter(x=>x.text), groups=()=>P.cgroups??=['Work','Travel'], clipName=x=>esc((x.text||x.name||x.files.length+' files').slice(0,60));
const CK={
  Groups:()=>{const g=st('cg',groups()[0]);return `<div class="wrap" role="group">${groups().map(n=>chip('set','cg='+n,esc(n),g===n)).join('')}</div><form class="wrap" data-form="cgroup"><input class="field" name="v" maxlength="30" placeholder="New group name" aria-label="New group name" autocomplete="off"><button class="chip">Add group</button></form>`
    +S.clips.map(x=>line(clipName(x),x.group?esc(x.group):'',chip('cgPut',x.id,x.group===g?'Remove':'Add to '+esc(g)))).join('')+`<p>Type a group name in the Clips search to see only that group.</p>`},
  'Paste in order':()=>{const q=(P.cq??=[]).filter(id=>textClips().some(x=>x.id===id));P.cq=q;return wrap(q.length?main('cqNext','',`Copy next, ${q.length} left`):'',q.length>1?chip('cqAll','','Copy all as one'):'',q.length?chip('cqClear','','Start again'):'')
    +textClips().map(x=>{const n=q.indexOf(x.id);return line(clipName(x),n<0?'':'number '+(n+1),chip('cqPut',x.id,n<0?'Add':'Remove'))}).join('')+`<p>Choose clips in the order you need them. ${esc(combo('next'))} copies the next one.</p>`},
  Privacy:()=>line('Skip passwords, keys and card numbers',P.skipped?P.skipped+' skipped':'',toggle('csec','Skip passwords, keys and card numbers',true))+`<p>Never save anything copied from these apps. This starts working in the desktop app.</p>`+VAULTS.map(n=>line(n,'',toggle('cv'+n,n,true))).join('')
};

/* ---------- the apps ---------- */
const SHELLS=['Windows Terminal','PowerShell','Command Prompt','Git Bash'], PLACES=['Downloads','Documents','Desktop','Pictures'];
const SYS=[['dark','moon','Dark mode'],['desk','desktop','Show desktop'],['wins','app-window','All open windows'],['sleep','power','Sleep'],['lockpc','lock','Lock PC'],['bar','caret-line-down','Hide taskbar'],['files','folder-open','File Explorer'],['settings','gear-six','Windows Settings'],['emoji','smiley','Emoji picker']];
const RK={Folder:'folder-open',Link:'link',App:'app-window',Command:'terminal-window',Keys:'keyboard'};
LISTS.ring=[{t:'Downloads',k:'Folder',v:'Downloads'}];
const opFile=()=>{const xs=S.tray.filter(x=>x.type==='file');return xs.find(x=>x.id===P.opf)||xs[0]};
F.push(...[
['lyrics','Lyrics','microphone-stage','Media','works','Words that follow the song, plus the real album cover.',()=>{const t=song();return line('Find lyrics and covers online','',toggle('lyon','Find lyrics and covers online',false))+line(esc(t.t),esc(t.ar),chip('play','',S.playing?'Pause':'Play')+chip('skip','1','Next song'))+`<div class="ly" data-ly>${lyHtml()}</div>`}],
['img','Image editor','crop','Files','works','Crop, adjust, hide and combine pictures on this PC. Saved copies carry no location or camera details.',()=>pick('imtab',Object.keys(IMSIDE),'Crop')+`<div class="ed"><div class="stage"><canvas data-im width="300" height="180" role="img" aria-label="Preview of ${esc(IM().name)}"></canvas></div><div class="side">${IMSIDE[imTab()]()}</div></div>`+(IM().note?`<p>${esc(IM().note)}</p>`:'')+wrap(choose('img','Choose image','image/*'),chip('imReset','','Start again'),chip('imClip','','Send to Clips'),main('imSave','','Save picture'))],
['aedit','Sound editor','waveform','Media','works','Cut, split, join and even out recordings. Saves WAV here. MP3, M4A and FLAC come with the desktop app.',()=>{const m=AU();return line(esc(m.name),'',choose('aopen','Choose sound','audio/*')+choose('ajoin','Join another','audio/*'))+`<canvas class="wave" data-wave width="640" height="72" role="img" aria-label="Waveform. Drag to select a part"></canvas><p data-sel>${auText()}</p>`+range('a0','Start',0)+range('a1','End',100)
  +wrap(chip('auPlay','',P.auPlay?'Stop':'Play part'),chip('auKeep','','Keep part'),chip('auCut','','Cut part out'),chip('auSplit','','Split at start'),chip('auEven','','Even out volume'),chip('auMono','','Make mono'),m.old.length?chip('auUndo','','Undo'):'')+`<p>Speed, with the same pitch</p>`+wrap(...['0.5','0.75','1.25','1.5','2'].map(r=>chip('auSpeed',r,r+'x')))+`<p>Between joined sounds</p>`+pick('agap',['Nothing','Pause','Crossfade'],'Nothing')+wrap(main('auSave','','Save as WAV'))}],
['vedit','Video editor','film-slate','Media','works','Trim, split, join, crop and change speed. Saving takes as long as the clip plays.',()=>{const m=VE(),f=m.files;if(P.vbusy)return '<p role="status">Saving. Keep this page open.</p><div class="skel"></div>'+wrap(chip('veStop','','Cancel'));
  if(!f.length)return wrap(`<label class="chip file go">Choose video<input type="file" data-file-in="vopen" accept="video/*" multiple></label>`)+'<p>Choose more than one to join them in that order.</p>';
  return `<div class="ed"><div class="stage"><video data-ve controls playsinline src="${esc(m.url)}"></video></div><div class="side"><p>${f.length>1?f.length+' clips, joined in order':esc(f[0].name)}</p>${f.length>1?'':range('ve0','Start',0)+range('ve1','End',100)}<p>Shape</p>${pick('ver',['Original',...Object.keys(RATIO)],'Original')}<p>Speed</p>${pick('ves',['0.5x','1x','1.5x','2x'],'1x')}${line('Sound','',toggle('vea','Sound',true))}</div></div>`+wrap(choose('vopen','Choose video','video/*',true),chip('veFrame','','Save this frame'),f.length>1?'':chip('veSplit','','Split here'),main('veSave','','Save video'))}],
['docs','Document converter','file-text','Files','works','Word, Excel, PowerPoint, EPUB, web pages, tables and subtitles. Keeps the words and tables, not pictures or styling. PDF comes with the desktop app.',()=>{const {name,d}=DOC();return line(esc(name),docAbout(d),choose('doc','Choose file','.docx,.pptx,.xlsx,.epub,.html,.htm,.md,.txt,.csv,.tsv,.srt,.vtt'))+`<p>Convert to</p>`+wrap(...docTo(d).map(k=>chip('docTo',k,k)))+`<pre class="code">${esc((d.cues||d.paras||d.rows).slice(0,6).map(x=>x.t??x.join('   ')).join('\n').slice(0,500))}</pre>`}],
['clipkit','Clipboard tools','list-checks','Work','works','Groups, pasting several clips in order, and what never to save.',()=>pick('ck',Object.keys(CK),'Groups')+CK[st('ck','Groups')]()],
['fileops','File actions','folders','Files','sample','Quick actions for a file in the Tray. Moving and opening are simulated here.',()=>{const f=opFile();if(!f)return '<p>Add a file to the Tray first.</p>'+wrap(chip('go','tray','Open Tray'));const path=`C:\\Users\\You\\Downloads\\${f.name}`;
  return `<div class="wrap" role="group">${S.tray.filter(x=>x.type==='file').map(x=>chip('opf',x.id,esc(x.name),x===f)).join('')}</div>`+line(esc(path),'',chip('copyT',path,'Copy path')+chip('copyT',f.name,'Copy name'))+`<p>Open its folder in</p>`+wrap(...SHELLS.map(s=>say(s,s+' would open there (sample)')))+`<p>Move to</p>`+wrap(...PLACES.map(p=>say(p,'Moved to '+p+' (sample)')))+`<p>Copy to</p>`+wrap(...PLACES.map(p=>say(p,'Copied to '+p+' (sample)')))}],
['sys','Windows controls','windows-logo','System','sample','One-click controls for Windows. Here they act on this preview, not on your PC.',()=>`<div class="sysg">${SYS.map(([k,ic,n])=>`<button class="app" data-act="sysDo" data-id="${k}" ${/dark|desk|bar/.test(k)?`aria-pressed="${!!P['s.'+k]}"`:''}>${plate({icon:ic})}<span>${n}</span></button>`).join('')}</div>`]
].map(([id,name,icon,cat,tag,desc,body])=>({id,name,icon,cat,tag,desc,body})));

/* ---------- upgrades to apps that already exist ---------- */
const slug=t=>t.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['\u2019]/g,'').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'');
Object.assign(TXT,{'Web-friendly name':slug,'Escape HTML':t=>t.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]),'Unescape HTML':t=>{const n=document.createElement('textarea');n.innerHTML=t;return n.value},'Clean up Markdown':t=>plainMd(t.replace(/^\s{0,3}(#{1,6}|>)\s+/gm,'').replace(/^\s*[-*+]\s+/gm,'- '))});
OUT.words=()=>{const t=st('box',''),w=(t.match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu)||[]).length;return `<p>${w} ${w===1?'word':'words'}, ${[...t].length} characters, ${(n=>n+(n===1?' line':' lines'))(t.trim()?t.split('\n').length:0)}${w>200?', about '+Math.ceil(w/220)+' min to read':''}</p>`};
const app=id=>F.find(f=>f.id===id);
{ const text=app('text').body;app('text').body=()=>text().replace('data-txt="box"','data-live="box" data-to="words"')+`<div data-out="words">${OUT.words()}</div>`+wrap(chip('speak','',P.speaking?'Stop reading':'Read aloud'));
  const tidy=app('tidy').body;app('tidy').body=()=>tidy()+(P.tidied?line('Tidied','nothing really moved',chip('tidyUndo','','Undo')):P.tidy?wrap(main('tidyDo','','Tidy this folder')):'');
  const clean=app('clean').body;app('clean').body=()=>clean()+`<h3>Reset an app</h3><p>Clears its settings and saved data, and keeps the app.</p>`+['Music player','Mail'].map(n=>line(n,'',chip('say',n+' would be reset after you confirm (sample)','Review and reset'))).join('');
  app('ring').desc='Right-click the desktop, a file or a clip, or hold Shift while you drag. The ring changes to suit what you picked.';
  app('ring').body=()=>wrap(main('ring','','Open ring'))+`<p>Try the ring for</p>`+wrap(...['image','pdf','video','audio','doc','text'].map(k=>chip('ringTry',k,k==='pdf'?'PDF':k==='doc'?'Document':k[0].toUpperCase()+k.slice(1))))+`<h3>Your own actions</h3>`+L('ring').map((x,n)=>line(esc(x.t),esc(x.k+': '+x.v),chip('rm','ring='+n,'Delete'))).join('')
    +pick('rkind',Object.keys(RK),'Folder')+`<form class="wrap" data-form="ring"><input class="field" name="v" maxlength="24" placeholder="Name" aria-label="Name" autocomplete="off"><input class="field" name="w" placeholder="${{Folder:'Folder',Link:'https://',App:'App name',Command:'npm run build',Keys:'Ctrl+Shift+M'}[st('rkind','Folder')]}" aria-label="${st('rkind','Folder')}" autocomplete="off"><button class="chip">Add action</button></form>`
    +`<p>Theme</p>`+pick('rtheme',['Match SuperDock','Black','Frosted','Light'],'Match SuperDock')+`<p>Opening motion</p>`+pick('rmove',['Pop','Spin','None'],'Pop')+line('Sound when you point at a tool','',toggle('rsnd','Sound when you point at a tool',false)); }
KEYS.next=['Copy next clip','Ctrl+Alt+V'];
Object.assign(ACT,{edit:['Edit picture','crop',()=>openF('img',{im:freshIm(first()),imtab:'Crop',qr:null,...IMDEF})],hidden:['Hide details','eye-slash',()=>openF('img',{im:freshIm(first()),imtab:'Hide',...IMDEF})],
  vedit:['Edit video','film-slate',()=>{openF('vedit');if(first().raw?.size)setVideo([first().raw])}],aedit:['Edit sound','waveform',()=>{openF('aedit');if(first().raw)FILES.aopen([first().raw])}],docs:['Convert document','swap',()=>{openF('docs');openDoc(first())}]});
FITS.image.unshift('edit','hidden');FITS.video.unshift('vedit');FITS.audio.unshift('aedit');FITS.doc.unshift('docs');
KINDS.doc=/^(docx?|xlsx?|csv|tsv|pptx?|txt|md|html?|epub|srt|vtt)$/;

/* ---------- ring ---------- */
const goRing=(icon,label,run)=>({icon,label,run});
const ownRing=()=>L('ring').slice(0,6).map(x=>goRing(RK[x.k],x.t,()=>x.k==='Link'?open(x.v,'_blank','noopener'):banner(RK[x.k],esc({Folder:'Would open ',App:'Would open ',Command:'Would run ',Keys:'Would press '}[x.k]+x.v))));
const textRing=t=>[goRing('copy','Copy',()=>FA.copyT(t)),goRing('clipboard-text','Save to Clips',()=>addClip({type:textKind(t),text:t})),goRing('note-pencil','Add to Notes',()=>FA.noteText(t)),goRing('text-aa','Change text',()=>{P.box=t;FA.feat('text')}),goRing('speaker-high','Read aloud',()=>readAloud(t)),goRing('translate','Translate',()=>FA.feat('translate')),goRing('kanban','Project queue',()=>{cue().items.push({t,f:cue().at});FA.feat('cue')})];
const deskRing=x=>{ringDrop(Object.assign(file(x.name,x.size),{raw:x}));return dropFits().map(k=>goRing(ACT[k][1],ACT[k][0],()=>takeDrop({files:[x]},k)))};
const fileRing=()=>dropFits().map(k=>goRing(ACT[k][1],ACT[k][0],()=>ACT[k][2]()));
let ringItems=[];
function openRing(x,y,items){
  const r=$('#ring'),drop=!!items?.drop;ringItems=drop?items.drop.map(k=>({...goRing(ACT[k][1],ACT[k][0]),key:k})):items||[...RING.map(([id,ic])=>goRing(ic,app(id).name,()=>FA.feat(id))),...ownRing()];
  const n=ringItems.length,R=Math.max(86,n*54/2/Math.PI),m=R+44;x=Math.min(innerWidth-m,Math.max(m,x));y=Math.min(innerHeight-m,Math.max(m+36,y)); // 36 keeps it clear of the closed notch
  if(S.view!=='closed')go('closed');
  r.className=[st('rtheme',''),st('rmove','Pop'),drop&&'dropping'].filter(Boolean).join(' ');r.style.cssText=`left:${x}px;top:${y}px;--d:${2*(R+32)}px`;r.hidden=false;
  r.innerHTML=ringItems.map((t,k)=>{const a=k/n*2*Math.PI-Math.PI/2;return `<button data-ring="${k}" aria-label="${esc(t.label)}" style="left:${Math.cos(a)*R}px;top:${Math.sin(a)*R}px">${i(t.icon)}</button>`}).join('')+`<output>${drop?'Drop on a tool':'Tools'}</output>`;
  if(!drop)r.querySelector('button').focus({preventScroll:true});
}
const ringDrop=x=>{P.say='';S.drop=x.files?{items:x.files,n:x.files.length,kind:same(x.files.map(f=>match(KINDS,ext(f.name))))}:x.name?{items:[x],n:1,kind:match(KINDS,ext(x.name))}:{text:x.text,kind:x.type}};
function ringFor(e){ // what is under the pointer decides the ring
  const d=e.target.closest('.df'),c=e.target.closest('[data-card]'),f=e.target,sel=f.matches?.('textarea,input')&&f.selectionEnd>f.selectionStart?f.value.slice(f.selectionStart,f.selectionEnd):'';
  if(sel)return textRing(sel);
  if(d&&deskFiles.get(d)){const x=deskFiles.get(d);return deskRing(x)}
  if(c){const x=list().find(x=>x.id==c.dataset.card);if(x){ringDrop(x);return x.text&&x.type!=='color'?textRing(x.text):fileRing()}}
  return f.closest('#notch,#states')?null:undefined; // null leaves the normal menu alone
}
let voice;
function readAloud(t){
  if(P.speaking){speechSynthesis.cancel();P.speaking=false;return render()} if(!t.trim())return status('Type some text first');
  const v=speechSynthesis.getVoices().filter(v=>v.localService),pickV=v.find(v=>v.lang.startsWith('en'))||v[0];if(!pickV)return status('No offline voice is installed in Windows'); // some browser voices send the text away, so only local ones are used
  voice=new SpeechSynthesisUtterance(t);voice.voice=pickV;voice.onend=voice.onerror=()=>{P.speaking=false;if(S.feat==='text'&&S.view==='feat')render()};P.speaking=true;speechSynthesis.speak(voice);if(S.view==='feat')render();
}

/* ---------- lyrics and covers. The only code that uses the internet, and only while its switch is on ---------- */
const online=()=>on_('lyon','Off');
const getWeb=async u=>{if(!online())throw Error('off');const ask=()=>fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});const r=await ask().catch(()=>online()?ask():Promise.reject());if(r.status===404)return null;if(!r.ok)throw Error('http');return r.json()};
const songName=t=>t.replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|remaster(ed)?|hd|4k)\b[^)\]]*[)\]]/gi,'').trim();
const parseLrc=s=>s.split('\n').flatMap(l=>{const t=l.replace(/\[[^\]]*\]/g,'').trim();return [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map(m=>({at:+m[1]*60+ +m[2],t}))}).sort((a,b)=>a.at-b.at);
async function loadSong(t){
  if(!online()||t.web)return; const w=t.web={busy:true}; const q=o=>new URLSearchParams(o), name=songName(t.t), now=()=>S.tracks[S.track]===t&&online();
  const words=(async()=>{const me={artist_name:t.ar,track_name:name},d=await getWeb('https://lrclib.net/api/get?'+q({...me,album_name:t.al,duration:t.len}))||await getWeb('https://lrclib.net/api/get?'+q(me));
    w.lines=d?.syncedLyrics?parseLrc(d.syncedLyrics):null;w.plain=d?.plainLyrics||'';w.silent=!!d?.instrumental})().catch(()=>{w.err=true});
  const cover=(async()=>{const d=await getWeb('https://itunes.apple.com/search?'+q({media:'music',entity:'song',limit:5,term:t.ar+' '+name})),key=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,''),hit=d?.results?.find(r=>key(r.artistName||'').includes(key(t.ar))||key(t.ar).includes(key(r.artistName||'')||'-')),u=hit?.artworkUrl100?.replace('100x100bb','600x600bb');
    if(!/^https:\/\/[\w-]+\.mzstatic\.com\//.test(u||''))return;const im=new Image();im.referrerPolicy='no-referrer';im.src=u;await im.decode();if(online()&&t.web===w){t.img0??=t.img;t.img=new URL(u).href;if(now()&&/closed|nook/.test(S.view)&&!body.contains(document.activeElement))render()}})().catch(()=>{w.noCover=true});
  await words;w.busy=false;if(now())lyPaint();await cover;if(now())lyPaint();
}
const lyNow=w=>w?.lines?w.lines.findLastIndex(l=>l.at<=P.pos+.4+st('lyoff',0)):-1;
function lyHtml(){const t=S.tracks[S.track],w=t.web;
  if(!online())return '<p>This is the only part of SuperDock that uses the internet, and it is off. When on, it sends the title, artist, album and length of the song to LRCLIB, and the title and artist to Apple for the cover. Both are free and need no account.</p>';
  if(!w||w.busy)return '<div class="skel"></div><div class="skel short"></div>';
  if(w.err)return '<p>Could not reach LRCLIB. Check your connection.</p>'+wrap(chip('lyAgain','','Try again'));
  const now=lyNow(w),note=w.noCover?`<p>${BR?'No cover found.':'Covers only load when SuperDock is opened with Start agents.cmd.'}</p>`:'';
  return (w.silent?'<h3>This song has no words.</h3>':w.lines?.length?w.lines.map((l,n)=>l.t?`<button data-act="lySeek" data-id="${l.at}" class="${n===now?'now':''}" ${n===now?'aria-current="true"':''}>${esc(l.t)}</button>`:'').join(''):w.plain?`<pre>${esc(w.plain)}</pre>`:'<p>No lyrics for this song.</p>')+note;
}
function lyPaint(){const n=body.querySelector('[data-ly]');if(n){n.innerHTML=lyHtml();lyScroll(n,'instant');fitFeat()}lyLine()}
const lyLine=()=>{const n=body.querySelector('[data-lyline]'),t=S.tracks[S.track],k=online()?lyNow(t.web):-1;if(n)n.textContent=k>=0&&t.web.lines[k].t||t.al};
const lyScroll=(n,behavior='smooth')=>{const b=n.querySelector('.now');if(b)n.scrollTo({top:b.offsetTop-n.offsetTop-n.clientHeight/2+b.offsetHeight/2,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':behavior})};
function lyTick(){
  lyLine();const n=body.querySelector('[data-ly]'),w=S.tracks[S.track].web;if(!n||!w?.lines)return;const at=w.lines[lyNow(w)]?.at,old=n.querySelector('.now'),b=[...n.querySelectorAll('button')].findLast(b=>+b.dataset.id===at);
  if(b===old||!b)return;old?.classList.remove('now');old?.removeAttribute('aria-current');b.classList.add('now');b.setAttribute('aria-current','true');if(!n.matches(':hover'))lyScroll(n);
}

/* ---------- actions ---------- */
const imSet=f=>v=>{f(IM(),v);render()};
const setVideo=fs=>{const m=VE();if(m.url)URL.revokeObjectURL(m.url);P.ve={files:fs,url:URL.createObjectURL(fs[0]),t:0};P.ve0=0;P.ve1=100;render()};
const veOpt=()=>({rate:parseFloat(st('ves','1x')),ratio:RATIO[st('ver','Original')]||0,sound:on_('vea')});
async function veRun(jobs){if(P.vbusy)return;const fs=VE().files,name=stem(fs[0].name);P.vbusy=true;render();
  try{for(const [end,o] of jobs){const r=await recordClip(fs,{...veOpt(),...o});if(!r){status('Cancelled');break}dl(`${name}${end}.${r.ext}`,r.blob)}}catch{status('This browser could not save that video')}P.vbusy=false;render()}
Object.assign(FA,{
  imTurn:imSet(m=>{m.turn=(m.turn+(m.fx!==m.fy?3:1))%4;moveBoxes(turnBox)}), imFlip:imSet((m,k)=>{m[k]=!m[k];moveBoxes(k==='fx'?flipBox:flopBox)}), imWhole:imSet(m=>{m.crop=null}), imUnhide:imSet(m=>{m.boxes.pop()}),
  async imRatio(k){const m=IM(),b=m.bmp??=await createImageBitmap(m.raw),a=m.turn%2?b.height/b.width:b.width/b.height,r=RATIO[k],w=Math.min(1,r/a),h=Math.min(1,a/r);m.crop={x:(1-w)/2,y:(1-h)/2,w,h};render()},
  imReset(){const m=IM();P.im=freshIm(m);Object.assign(P,IMDEF,{cols:null,qr:null});render()},
  async imClip(){const c=await imResult();c.toBlob(b=>addClip({type:'image',name:stem(IM().name)+' edited.png',raw:b,src:URL.createObjectURL(b)}))},
  async imSave(){const png=/png$/i.test(IM().name)&&imTab()!=='Collage',c=await imResult();c.toBlob(b=>dl((imTab()==='Collage'?'Collage':stem(IM().name)+' edited')+(png?'.png':'.jpg'),b),png?'image/png':'image/jpeg',.92)},
  async imQr(){try{P.qr=await readQr(IM().bmp??=await createImageBitmap(IM().raw));status(P.qr?'Found':'No QR code in this picture')}catch{status('Could not read that picture')}},
  auPlay(){if(P.auPlay){auStop();return render()}const [s,e]=auPick(),b=AU().buf;audio??=new AudioContext();audio.resume();auSrc=audio.createBufferSource();auSrc.buffer=b;auSrc.connect(audio.destination);auSrc.onended=()=>{if(P.auPlay){P.auPlay=false;if(S.feat==='aedit'&&S.view==='feat')render()}};auSrc.start(0,s/RATE,(e-s)/RATE);P.auPlay=true;render()},
  auKeep:()=>auSet(cutBuf(AU().buf,...auPick())), auCut(){const [s,e]=auPick(),b=AU().buf;if(e-s>=b.length)return status('Select a part first');const a=s?cutBuf(b,0,s):null,z=e<b.length?cutBuf(b,e,b.length):null;auSet(a&&z?joinBuf(a,z):a||z)},
  auSplit(){const [s]=auPick(),b=AU().buf,n=stem(AU().name);if(!s)return status('Move Start to where it should split');dl(n+' part 1.wav',wavOf(cutBuf(b,0,s)));dl(n+' part 2.wav',wavOf(cutBuf(b,s,b.length)))},
  auSpeed:r=>auSet(stretchBuf(AU().buf,+r)), auEven:()=>auSet(evenBuf(AU().buf)), auMono:()=>auSet(monoBuf(AU().buf)), auUndo(){const m=AU();auStop();if(m.old.length)m.buf=m.old.pop();P.a0=0;P.a1=100;render()}, auSave:()=>dl(stem(AU().name)+' edited.wav',wavOf(AU().buf)),
  veStop:()=>veStop?.(), veSave(){const one=VE().files.length===1,a=st('ve0',0)/100,z=st('ve1',100)/100;if(one&&z-a<.01)return status('Move End after Start');return veRun([[' edited',one?{from:a,to:z}:{}]])},
  veSplit(){const v=body.querySelector('[data-ve]'),k=v&&v.currentTime/v.duration;if(!(k>.01&&k<.99))return status('Play to where it should split, then press this');return veRun([[' part 1',{to:k}],[' part 2',{from:k}]])},
  veFrame(){const v=body.querySelector('[data-ve]');if(!v?.videoWidth)return status('Play the video first');const c=cv(v.videoWidth,v.videoHeight);c.getContext('2d').drawImage(v,0,0);c.toBlob(b=>addClip({type:'image',name:stem(VE().files[0].name)+' frame.png',raw:b,src:URL.createObjectURL(b)}))},
  docTo(k){const {name,d}=DOC();dl(stem(name)+'.'+(SAVEAS[k]||k.toLowerCase()),WRITE[k](d,stem(name)))},
  cgPut(id){const x=S.clips.find(x=>x.id==id),g=st('cg',groups()[0]);x.group=x.group===g?null:g;render()}, cqPut(id){id=+id;P.cq=P.cq.includes(id)?P.cq.filter(x=>x!==id):[...P.cq,id];render()}, cqClear(){P.cq=[];render()},
  cqNext(){const id=(P.cq??[]).find(id=>S.clips.some(x=>x.id===id)),x=S.clips.find(x=>x.id===id);if(!x)return banner('list-checks','No clips waiting');return copyText(x.text).then(()=>{P.cq=P.cq.slice(P.cq.indexOf(id)+1);const m='Copied. '+P.cq.length+' left';S.view==='feat'?status(m):banner('copy',m)},()=>status('Copy blocked'))},
  cqAll:()=>FA.copyT(P.cq.map(id=>S.clips.find(x=>x.id===id)?.text).filter(Boolean).join('\n')),
  opf:id=>{P.opf=+id;render()}, speak:()=>readAloud(st('box','')), tidyDo(){P.tidied=true;status('Tidied (sample)')}, tidyUndo(){P.tidied=false;status('Everything is back where it was (sample)')},
  ringTry(k){const name={image:'Beach.jpg',pdf:'Contract.pdf',video:'Holiday clip.mp4',audio:'Voice memo.mp3',doc:'Meeting notes.docx'}[k];openRing(innerWidth/2,innerHeight/2+40,name?deskRing([...deskFiles.values()].find(f=>f.name===name)):textRing('We meet at 3 by the east exit.'))},
  lySeek:v=>{P.pos=+v;render()}, lyAgain(){delete S.tracks[S.track].web;render()},
  sysBack(){for(const k of ['wins','sleep'])el(k,false)},
  sysDo(k){const name=SYS.find(x=>x[0]===k)[2];
    if(k==='dark'||k==='bar'||k==='desk'){const on=P['s.'+k]=!P['s.'+k];if(k==='dark')document.documentElement.classList.toggle('night',on);if(k==='desk')document.documentElement.classList.toggle('bare',on);return status(k==='bar'?(on?'Taskbar would hide (sample)':'Taskbar would come back (sample)'):on?name+' on':name+' off')}
    if(k==='wins'){go('closed');return el('wins',true,`<div>${Object.entries(WINS).flatMap(([a,ws])=>ws.map(w=>`<button class="win" data-act="sysBack"><i></i><b>${w}</b><small>${a}</small></button>`)).join('')}</div>`)}
    if(k==='sleep'||k==='lockpc'){go('closed');return el('sleep',true,`<b class="num">${hm(new Date())}</b><p>${k==='sleep'?'Your PC would go to sleep.':'Your PC would lock.'} This is only a preview.</p><button class="chip go" data-act="sysBack">Come back</button>`)}
    if(k==='emoji'){S.emoji=true;return go('clips')} status(name+' would open (sample)')}
});
Object.assign(FILES,{
  img([f]){P.im=freshIm({name:f.name,raw:f});P.qr=null;render()}, cols(fs){P.cols=fs.slice(0,16);render()},
  async aopen([f]){try{const b=await decode(f);auStop();P.au={name:f.name,buf:b,old:[]};P.a0=0;P.a1=100;render()}catch{status('This browser cannot read that sound')}},
  async ajoin([f]){try{auSet(joinBuf(AU().buf,await decode(f),st('agap','Nothing')))}catch{status('This browser cannot read that sound')}},
  vopen:fs=>setVideo(fs), doc:([f])=>openDoc({name:f.name,raw:f})
});
FORM.cgroup=v=>{if(!v)return;if(!groups().includes(v))groups().push(v);P.cg=v;render()};
FORM.ring=(v,f)=>{let w=f.elements.w.value.trim();const k=st('rkind','Folder');if(!v||!w)return status('Fill in both boxes');if(k==='Link'){if(!/^[a-z]+:/i.test(w))w='https://'+w;if(!/^https?:\/\/\S+$/i.test(w))return status('Use a web link, such as https://slint.dev')}if(L('ring').length>5)return status('Six actions fit on the ring. Delete one first');L('ring').push({t:v,k,v:w});render()};

function afterLuma(){
  const im=$('[data-im]'),w=$('[data-wave]'),v=$('[data-ve]');if(im)initIm(im);if(w)initWave(w);else if(P.auPlay)auStop();
  if(v){const m=VE();v.currentTime=m.t||0;v.ontimeupdate=()=>{m.t=v.currentTime}}
  for(const t of S.tracks)if(!online()&&t.web){delete t.web;if(t.img0)t.img=t.img0}
  if(online())loadSong(S.tracks[S.track]);const l=$('[data-ly]');if(l)lyScroll(l,'instant');lyLine();
}
function initLuma(){
  body.addEventListener('input',e=>{const k=e.target.dataset.rng||e.target.dataset.txt||'';if(/^im/.test(k))paintIm();if(k==='a0'||k==='a1'){paintWave($('[data-wave]'));body.querySelector('[data-sel]').textContent=auText()}});
  const r=$('#ring'),over=e=>e.target.closest?.('#ring button');
  r.addEventListener('pointerover',e=>{if(over(e)&&on_('rsnd','Off'))keyClick()});
  addEventListener('dragover',e=>{if(drag)return;if(e.shiftKey&&r.hidden&&!e.target.closest?.('#notch')){const k=dragKind(e.dataTransfer);openRing(e.clientX,e.clientY,{drop:fits(k.kind,k.n)})}
    if(r.hidden||!r.classList.contains('dropping'))return;e.preventDefault();const b=over(e);r.querySelector('.over')?.classList.remove('over');b?.classList.add('over');r.querySelector('output').textContent=b?b.ariaLabel:'Drop on a tool'},true);
  addEventListener('drop',e=>{if(r.hidden||!r.classList.contains('dropping'))return;const b=over(e);closeRing();if(!b)return;e.preventDefault();e.stopImmediatePropagation();takeDrop(e.dataTransfer,ringItems[b.dataset.ring].key)},true);
  addEventListener('dragend',closeRing);
  addEventListener('keydown',e=>{if(e.key==='Escape')FA.sysBack()});
}

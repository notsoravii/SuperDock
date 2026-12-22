/* SuperDock prototype: sample files on the desktop, so drag and drop can be tried without leaving the page.
   Loaded after more.js and before the main script in index.html. */
let desk=null; // the desktop file being dragged; browsers do not let a page put a real file into its own drag
const photo=()=>new Blob([Uint8Array.from(atob(PHOTO),c=>c.charCodeAt(0))],{type:'image/jpeg'});
// pictures, Word files and sounds are real, so the tools have something to open; the rest are only the right size
const deskFile=(name,kb)=>new File([/\.jpg$/.test(name)?photo():/\.docx$/.test(name)?WRITE.DOCX(mdDoc(MEETING)):/\.mp3$/.test(name)?wavOf(tune()):new Uint8Array(kb*1e3)],name);
const MEETING='# Meeting notes\n\nWe agreed on the new opening hours.\n\n- Ask for two quotes\n- Book the hall';
const RANDOM=[['Receipt.pdf',96],['Birthday.mp4',3400],['Budget.xlsx',48],['Pitch.pptx',1900],['Cliffs.jpg',0],['Interview.mp3',2100],['Backup.zip',870],['Reading list.txt',3]];

const deskEl=document.createElement('div');deskEl.id='desk';deskEl.setAttribute('aria-label','Sample files');document.body.append(deskEl);
const deskFiles=new Map();
function addDeskFile(name,kb){
  let n=name,k=2;while([...deskFiles.values()].some(f=>f.name===n))n=name.replace(/(\.\w+)$/,` ${k++}$1`);
  const f=deskFile(n,kb),b=document.createElement('button');b.className='df';b.draggable=true;b.title='Drag onto the notch, or double-click';
  b.innerHTML=(/\.jpg$/.test(n)?`<img src="data:image/jpeg;base64,${PHOTO}" alt="">`:ficon(f))+`<span>${esc(n)}</span>`;
  deskFiles.set(b,f);deskEl.querySelector('#more-files').before(b);return b;
}
function initDesk(){
  favicon();
  deskEl.innerHTML=`<button class="df" id="more-files">${i('file-plus')}<span>Add random file</span></button>`;
  for(const [n,kb] of [['Beach.jpg',0],['Contract.pdf',318],['Holiday clip.mp4',4200],['Meeting notes.docx',64],['Voice memo.mp3',1300]])addDeskFile(n,kb);
  deskEl.addEventListener('click',e=>{const b=e.target.closest('.df');if(!b)return;
    if(b.id==='more-files')return addDeskFile(...RANDOM[Math.floor(Math.random()*RANDOM.length)]);
    if(e.detail!==1)takeDrop({files:[deskFiles.get(b)]})}); // detail is 0 from the keyboard and 2 on a double-click
  deskEl.addEventListener('dragstart',e=>{const b=e.target.closest('.df');desk=deskFiles.get(b)||null;if(!desk)return e.preventDefault();e.dataTransfer.setData('text/plain',desk.name);e.dataTransfer.effectAllowed='copy'});
  deskEl.addEventListener('dragend',()=>{desk=null;clearTimeout(dropT);dragEnded()});
}

/* Three logo options, drawn for SuperDock. One idea: the notch catches things. The user picks in the Logos view. */
const tile=(id,a,b,art)=>`<svg class="mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="SuperDock"><defs><linearGradient id="${id}-t" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="${id}-e" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity=".06"/></linearGradient><clipPath id="${id}-c"><rect width="64" height="64" rx="15"/></clipPath></defs><rect width="64" height="64" rx="15" fill="url(#${id}-t)"/><g clip-path="url(#${id}-c)">${art}</g><rect x=".5" y=".5" width="63" height="63" rx="14.500" fill="none" stroke="url(#${id}-e)"/></svg>`;
const LOGOS={
  Link:['Two notches that make an S',tile('lg-link','#41454f','#17191e','<g fill="none" stroke-width="9" stroke-linecap="round"><path d="M32 32h5a7 7 0 0 1 0 14H20" stroke="#3b8cff"/><path d="M44 18H27a7 7 0 0 0 0 14h5" stroke="#fff"/></g>')],
  Catch:['An item on its way into the notch',tile('lg-catch','#41454f','#17191e','<path d="M7 0h50c-5 0-8 3-8 8v9a11 11 0 0 1-11 11H26a11 11 0 0 1-11-11V8c0-5-3-8-8-8z" fill="#fff"/><rect x="24" y="36" width="16" height="16" rx="5" fill="#3b8cff"/>')],
  Unfold:['The notch opening, step by step',tile('lg-unfold','#5aa8ff','#1a62f0','<path d="M7 0h50v33a15 15 0 0 1-15 15H22A15 15 0 0 1 7 33z" fill="#fff" fill-opacity=".24"/><path d="M14 0h36v21a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="#fff" fill-opacity=".42"/><path d="M21 0h22v10a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8z" fill="#fff"/>')]
};
const logo=()=>LOGOS[st('logo','Link')][1];
const favicon=()=>{$('link[rel=icon]').href='data:image/svg+xml,'+encodeURIComponent(logo())};
function openLogos(){
  go('closed');
  el('logos',true,`<h2>Choose a logo</h2><div class="lrow">${Object.entries(LOGOS).map(([n,[why,svg]])=>`<button class="lopt" data-act="logo" data-id="${n}" aria-pressed="${st('logo','Link')===n}">${svg}<b>${n}</b><small>${why}</small><span class="sizes"><i>${svg}${svg}</i><i class="light">${svg}${svg}</i></span></button>`).join('')}</div>`);
  render(); // highlights Logos in the prototype bar
}
FA.logo=n=>{P.logo=n;favicon();openLogos()};

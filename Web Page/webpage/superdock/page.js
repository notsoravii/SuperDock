// The island in the hero, the menu that takes its place, and the list of tools. The page reads fine without this file.
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];

const live=$('.live'), tabs=$$('.tabs button'), hero=$('.hero');
const pics=Object.fromEntries($$('.stage img').map(n=>[n.id,n]));
function show(t){
  for(const b of tabs){const on=b===t;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1}
  for(const n of Object.values(pics))n.hidden=n.id!==t.getAttribute('aria-controls');
  live.style.setProperty('--w',t.dataset.w);live.style.setProperty('--h',t.dataset.h);
}
for(const t of tabs)t.onclick=()=>show(t);
$('.tabs').onkeydown=e=>{
  const n=tabs.indexOf(document.activeElement),to={ArrowRight:n+1,ArrowLeft:n-1,Home:0,End:tabs.length-1}[e.key];
  if(to==null)return;e.preventDefault();const t=tabs[(to+tabs.length)%tabs.length];show(t);t.focus();
};
addEventListener('resize',fit); // fit() is in index.html
// on a slow connection the words can be read before this file is there. They then stay, instead of leaving to make an entrance
const late=performance.now()-(performance.getEntriesByName('first-contentful-paint')[0]?.startTime??Infinity)>400;
if(!late&&!matchMedia('(prefers-reduced-motion:reduce)').matches){live.classList.add('shut');setTimeout(()=>live.classList.remove('shut'),450)}

new IntersectionObserver(([e])=>{$('.mini').inert=e.isIntersecting},{rootMargin:'-120px 0px 0px'}).observe(hero);

const apps=$$('.apps li'), chips=$$('.find .chip'), find=$('#find'), count=$('.count');
let group='Capture';
function list(){
  const q=find.value.trim().toLowerCase();let n=0;
  for(const a of apps){const on=q?a.textContent.toLowerCase().includes(q):group==='All'||a.dataset.g===group;a.hidden=!on;n+=on}
  for(const c of chips)c.setAttribute('aria-pressed',!q&&c.dataset.g===group);
  count.textContent=n?`${n} ${n===1?'tool':'tools'}${q?` for "${find.value.trim()}"`:group==='All'?'':` in ${group}`}`:'No tool matches. Try a shorter word, such as "pdf" or "sound".';
}
for(const c of chips)c.onclick=()=>{group=c.dataset.g;find.value='';list();dealt()};
find.oninput=list;$('.find').hidden=false;list();

// the wallpaper's hills again, in pixels: high at the sides, low behind the words
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;

// what is far down the page is loaded and drawn shortly before it is reached
const near=(n,f)=>new IntersectionObserver((all,o)=>{if(all.some(e=>e.isIntersecting)){o.disconnect();f()}},{rootMargin:'800px 0px'}).observe(n);
for(const n of $$('[data-day]'))near(n,()=>n.classList.add('near'));

const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)), sky=rgb('#e4e9f0'),cloud=rgb('#f7f9fc');
const B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]; // ordered dither, so shades meet in a pixel pattern
const rnd=(i,k)=>{const s=Math.sin(i*127.1+k*311.7)*43758.5453;return s-Math.floor(s)};
const noise=(x,k)=>{const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return rnd(i,k)*(1-u)+rnd(i+1,k)*u};
// ten pictures a second suits pixels and is easy on a slow PC. It stops while the picture is out of view
function drift(c,paint){
  if(calm)return;let seen=false,last=0;
  const step=t=>{if(!seen)return;if(t-last>=100){last=t;paint(t)}requestAnimationFrame(step)};
  new IntersectionObserver(([e])=>{const go=e.isIntersecting&&!seen;seen=e.isIntersecting;if(go)requestAnimationFrame(step)}).observe(c);
}
{
  const c=$('.pix'),g=c.getContext('2d'),desk=$('.desk'),CELL=10;
  const hills=['#d3e0f3','#bcd2f1','#a0c0ee','#7fa9e8'].map(rgb);
  let cols,rows,top,img,now=0;
  const size=()=>{cols=c.width=Math.ceil(c.clientWidth/CELL);rows=c.height=Math.ceil(c.clientHeight/CELL);top=Math.floor(desk.offsetHeight/CELL)-2;img=g.createImageData(cols,rows);paint(now)};
  function paint(t){
    now=t;t/=1000;const d=img.data,H=rows-top,wide=cols>104;
    for(let x=0;x<cols;x++){
      const e=Math.max(0,(Math.abs(x/cols-.5)*2-.42)/.58),side=wide?e*e*(3-2*e):0;
      const thin=wide?.72-.2*Math.min(1,e*3):.66; // few clouds behind the words
      const ridge=hills.map((_,k)=>{const u=x+t*(.25+k*.35)+k*90;return rows-H*((wide?.16:.13)+side*.72)*(1-k*.2)-(noise(u/19,k)*9+noise(u/6,k+9)*4-6)*(wide?.35+side:.5)});
      for(let y=top;y<rows;y++){
        const lim=(B[(y&3)*4+(x&3)]+.5)/16;let p=sky,k=3;
        while(k>=0&&y<ridge[k])k--;
        if(k>=0)p=k&&(y-ridge[k])/(H*.34)>lim?hills[k-1]:hills[k]; // mist gathers at the foot of each hill
        else{const v=noise((x-t*.9)/13,20+Math.floor(y/4))*.6+noise((x-t*.9)/5,40+Math.floor(y/2))*.4;if((v-thin)*3.2>lim)p=cloud}
        if((y-rows+8)/7>lim)p=sky; // the last rows break up into the page
        const o=(y*cols+x)*4;d[o]=p[0];d[o+1]=p[1];d[o+2]=p[2];d[o+3]=255;
      }
    }
    g.putImageData(img,0,0);
  }
  new ResizeObserver(size).observe(c);
  drift(c,paint);
}

/* ---------- the land at the end of the page ---------- */
{
  const c=$('.land'),g=c.getContext('2d'),air=['#e4e9f0','#cbdff8','#a3caf9','#74aef7','#5a9cf5'].map(rgb),hills=['#3f7ddb','#2a62bb','#1b4791','#102f66'].map(rgb),white=rgb('#ffffff');
  let cols,rows,img,name,cap,now=0,up=calm?1:0,from=0;
  function size(){
    const cell=Math.max(3,Math.min(8,Math.round(c.clientWidth/230)));
    cols=c.width=Math.ceil(c.clientWidth/cell);rows=c.height=Math.ceil(c.clientHeight/cell);img=g.createImageData(cols,rows);
    const o=new OffscreenCanvas(cols,rows).getContext('2d',{willReadFrequently:true});
    o.font='700 100px Onest';const px=100*cols*.86/o.measureText('SuperDock').width;
    o.font=`700 ${px}px Onest`;o.textAlign='center';cap=px*.7;o.fillText('SuperDock',cols/2,rows*.71);name=o.getImageData(0,0,cols,rows).data;paint(now);
  }
  function paint(t){
    now=t;if(!calm&&from)up=1-Math.pow(1-Math.min(1,(t-from)/1500),3);
    t/=1000;const d=img.data,fall=Math.round((1-up)*rows*.6);
    for(let x=0;x<cols;x++){
      const ridge=hills.map((_,k)=>{const u=x*230/cols+t*(.3+k*.5)+k*70;return rows*(.725+k*.075)-noise(u/42,k+3)*(k?rows*(.05+k*.04):cap*.2)-noise(u/7,k+13)*2});
      for(let y=0;y<rows;y++){
        const lim=(B[(y&3)*4+(x&3)]+.5)/16;let p,k=3;
        while(k>=0&&y<ridge[k])k--;
        if(k>=0){const deep=(y-ridge[k])/(rows*.2);p=k&&deep>lim+.15?hills[k-1]:hills[k];if(y-ridge[k]<1)p=k?hills[k-1]:air[4]}
        else if(y>=fall&&name[((y-fall)*cols+x)*4+3]>120)p=white;
        else{
          const v=noise((x-t*1.4)/22,20+Math.floor(y/5))*.6+noise((x-t*1.4)/7,40+Math.floor(y/2))*.4,s=Math.min(3.99,y/(rows*.62)*4),i=Math.floor(s);
          p=y>rows*.12&&y<rows*.71-cap*1.1&&(v-.56)*3.4>lim?cloud:s-i>lim?air[i+1]:air[i];
        }
        const o=(y*cols+x)*4;d[o]=p[0];d[o+1]=p[1];d[o+2]=p[2];d[o+3]=255;
      }
    }
    g.putImageData(img,0,0);
  }
  // the name is drawn once the typeface is there
  near(c,()=>document.fonts.load('700 40px Onest').finally(()=>{
    new ResizeObserver(size).observe(c);drift(c,paint);
    if(!calm)new IntersectionObserver(([e],o)=>{if(e.isIntersecting){from=performance.now();o.disconnect()}},{threshold:.45}).observe(c);
  }));
}

/* ---------- the night over the privacy words ---------- */
{
  const c=$('.stars'),g=c.getContext('2d'),dark=['#0a1230','#0e1a42','#142552'].map(rgb),hills=['#1b3166','#13244f','#0c1838'].map(rgb),light=rgb('#dfe8ff');
  let cols,rows,img,now=0,box;
  const size=()=>{const cell=Math.max(4,Math.min(8,Math.round(c.clientWidth/200))),o=$('.online'),p=o.querySelector('p');box=[p.offsetLeft/cell-2,(p.offsetLeft+p.offsetWidth)/cell+2,o.offsetTop/cell,(o.offsetTop+o.offsetHeight)/cell].map(Math.round);cols=c.width=Math.ceil(c.clientWidth/cell);rows=c.height=Math.ceil(c.clientHeight/cell);img=g.createImageData(cols,rows);paint(now)};
  function paint(t){
    now=t;t/=1000;const d=img.data,low=Math.min(30,rows*.4);
    for(let x=0;x<cols;x++){
      const ridge=hills.map((_,k)=>rows-low*(.72-k*.24)-(noise((x+t*(.25+k*.3))/24,k+60)-.4)*low*.5-noise((x+t*(.25+k*.3))/5,k+70)*2);
      for(let y=0;y<rows;y++){
        const lim=(B[(y&3)*4+(x&3)]+.5)/16;let k=2,p,m=1;while(k>=0&&y<ridge[k])k--;
        if(k>=0)p=hills[k];
        else{const s=Math.min(1.99,y/(rows-low*.6)*2),i=Math.floor(s);p=s-i>lim?dark[i+1]:dark[i];
          const id=x*7919+y*104729,r=rnd(id%9973,81);if(r>.9945&&!(x>box[0]&&x<box[1]&&y>box[2]&&y<box[3]))m=1-(.35+.65*rnd(id%7919,82))*(.55+.45*Math.sin(t*(.6+r*90%1.4)+id%6))} // each star has its own size of light and its own pace
        const o=(y*cols+x)*4;for(let q=0;q<3;q++)d[o+q]=p[q]*m+light[q]*(1-m);d[o+3]=255;
      }
    }
    g.putImageData(img,0,0);
  }
  near(c,()=>{new ResizeObserver(size).observe(c);drift(c,paint)});
}

/* ---------- the film ---------- */
const reel=$('.reel video'),roll=$('.reel .btn');
near(reel,()=>reel.poster=reel.dataset.poster);
roll.hidden=false;roll.onclick=()=>{reel.play();reel.focus()};reel.onplay=()=>roll.hidden=true;reel.onended=()=>{reel.load();roll.hidden=false}; // load() brings the cover back

/* ---------- motion ---------- */
// Motion is the library that was called Framer Motion. Without it, or with less motion asked for, everything is simply there
const M=!calm&&window.Motion, soft={type:'spring',stiffness:120,damping:20}, quick={type:'spring',stiffness:420,damping:26};
const dealt=()=>{if(M)M.animate(apps.filter(a=>!a.hidden).slice(0,24),{opacity:[0,1],y:[16,0]},{...soft,delay:M.stagger(.02)})};
if(M){
  if(!late){const h=$('.hero h1'),first=h.firstChild;first.replaceWith(...first.textContent.trim().split(' ').flatMap(w=>[Object.assign(document.createElement('span'),{textContent:w}),' ']));
  M.animate('.hero h1>span',{opacity:[0,1],y:[36,0]},{...soft,delay:M.stagger(.05,{startDelay:.25})});
  M.animate('.hero .say,.hero .acts',{opacity:[0,1],y:[20,0]},{...soft,delay:M.stagger(.1,{startDelay:.6})})}
  M.scroll(M.animate('.pix',{y:[0,-60]},{ease:'linear'}),{target:hero,offset:['start start','end start']});

  // each kind of block arrives in its own way, once
  const enter=(boxes,pick,from,gap=0)=>{for(const b of $$(boxes)){
    const n=pick?[...b.querySelectorAll(pick)]:[b];if(!n.length||b.getBoundingClientRect().top<innerHeight)continue;
    for(const x of n)x.style.opacity=0;
    M.inView(b,()=>{M.animate(n,{opacity:[0,1],...from},{...soft,delay:M.stagger(gap)})},{amount:.2});
  }};
  enter('.online',':scope>*',{y:[28,0]},.12);
  enter('.dawn',null,{y:[56,0],scale:[.95,1]});
  enter('.sec .head,.get .head',':scope>*',{y:[28,0]},.08);
  enter('.scene,.reel,.pass .screen',null,{y:[56,0],scale:[.95,1]});
  enter('.picks','.chip',{y:[20,0]},.05);
  enter('.pair .screen',null,{y:[56,0]});
  enter('.bento','.cell',{y:[48,0]},.1);
  enter('.ring','.dial',{rotate:[-100,0],scale:[.8,1]});
  enter('.kinds,.facts',':scope>div',{y:[24,0]},.07);
  enter('.links',':scope>*',{y:[24,0]},.07);
  enter('.get dl',':scope>div',{x:[32,0]},.1);

  // the underlines draw themselves from left to right
  for(const n of $$(late?'main>:not(.hero) .u svg':'.u svg')){const hid='inset(-9px 100% -9px -9px)';n.style.clipPath=hid;M.inView(n.parentNode,()=>{M.animate(n,{clipPath:[hid,'inset(-9px -2% -9px -9px)']},{duration:.7,ease:[.22,1,.36,1],delay:n.closest('.hero')?.9:.35})},{amount:.8})}

  // Number Ticker from Blank by Craftwork, https://craftwork.design/license#components. Adapted from Magic UI (MIT, (c) Magic UI)
  for(const n of $$('.tick')){const v=+n.textContent;n.style.minWidth=n.offsetWidth+'px';M.inView(n,()=>{M.animate(0,v,{duration:1.1,ease:[.22,1,.36,1],onUpdate:x=>n.textContent=Math.round(x),onComplete:()=>n.textContent=v})})}

  // Tilt Card from BeUI by Saurabh Chauhan, (c) 2026, MIT: https://github.com/starc007/ui-components/blob/main/LICENSE
  if(matchMedia('(hover:hover) and (pointer:fine)').matches)for(const n of $$('.cell.keys,.pair .screen,.pass .screen')){
    const max=n.offsetWidth>800?3:6,lean=(x,y)=>M.animate(n,{rotateX:x,rotateY:y,transformPerspective:1000},{type:'spring',stiffness:200,damping:15,mass:.3,transformPerspective:{duration:0}});let flat;
    n.onpointerenter=()=>flat=n.getBoundingClientRect(); // measured once, because leaning changes the box
    n.onpointermove=e=>{if(flat)lean((.5-(e.clientY-flat.top)/flat.height)*max,((e.clientX-flat.left)/flat.width-.5)*max)};
    n.onpointerleave=()=>{flat=null;lean(0,0)};
  }

  M.hover('.btn',n=>{M.animate(n,{scale:1.04},quick);return()=>M.animate(n,{scale:1},quick)});
  M.press('.btn,.chip',n=>{M.animate(n,{scale:.95},quick);return()=>M.animate(n,{scale:1},quick)});
}

/* ---------- the ribbon ---------- */
document.fonts.ready.then(()=>{
  const ribbon=$('.ribbon'),rows=$$('.ribbon textPath').map((n,k)=>{
    const words=n.textContent,unit=n.getComputedTextLength(),long=$(n.getAttribute('href')).getTotalLength();
    n.textContent=words.repeat(Math.ceil(long/unit)+1);return {n,unit,dir:k?1:-1};
  });
  let seen=false,at=0,was=0;
  const draw=()=>{for(const {n,unit,dir} of rows)n.setAttribute('startOffset',((dir*at%unit+unit)%unit-unit).toFixed(1))};
  const step=t=>{if(!seen)return was=0;if(was)at+=Math.min(60,t-was)*.045;was=t;draw();requestAnimationFrame(step)};
  draw();
  if(!calm)new IntersectionObserver(([e])=>{const go=e.isIntersecting&&!seen;seen=e.isIntersecting;if(go)requestAnimationFrame(step)}).observe(ribbon);
});

/* ---------- scenes ---------- */
const to=(n,x,y)=>{n.style.setProperty('--x',x+'px');n.style.setProperty('--y',y+'px')};
const box=(n,w,h)=>{n.style.setProperty('--w',w+'px');n.style.setProperty('--h',h+'px');n.classList.toggle('big',h>60)};
const face=(n,k)=>n.querySelectorAll('.face').forEach(f=>f.classList.toggle('on',f.classList.contains(k)));
// the laptop: six short stories. wait(ms,true) marks the picture that tells the story when nothing may move
const STORIES=[
  async ({o,wait,keys,open,shut,press})=>{ // clipboard history
    await wait(800);await keys('Ctrl','Shift','V');open('clips',780,222);await wait(900);
    to(o('.ptr'),400,130);await wait(1000);await press();shut();await wait(700);await keys('Ctrl','V');o('.typed').textContent='https://example.com/tickets';await wait(2200,true);
  },
  async ({o,wait,keys,open,shut,press})=>{ // ring menu, then a screenshot
    const p=o('.ptr'),ring=o('.orbit'),sel=o('.sel');to(p,680,370);await wait(900);await keys('Ctrl','Shift','E');ring.classList.add('on');await wait(900);
    to(p,680,292);await wait(800);await press();ring.classList.remove('on');to(p,464,266);await wait(900);
    sel.classList.add('on','wide');to(p,904,541);await wait(1100);sel.classList.remove('on','wide');o('.flash').classList.add('on');await wait(90);o('.flash').classList.remove('on');
    await wait(350);open('shot',680,447);to(p,860,520);await wait(2600,true);shut();await wait(500);
  },
  async ({o,wait,keys,open,shut,press})=>{ // control panel
    await wait(500);await keys('Ctrl','Alt','A');open('light',372,473);await wait(900);to(o('.ptr'),592,118);await wait(1000);
    await press();face(o('.box'),'night');o('.lcd').classList.add('dark');await wait(1700,true);to(o('.ptr'),760,380);shut();await wait(1800);
  },
  async ({o,wait,open,shut,press})=>{ // focus timer
    to(o('.ptr'),470,14);await wait(1100);open('focus',660,146);await wait(1000);to(o('.ptr'),737,76);await wait(1000);await press();
    shut('timer');to(o('.ptr'),640,300);for(let n=1500;n>1495;n--){o('.left').textContent=`${Math.floor(n/60)}:${String(n%60).padStart(2,0)}`;await wait(1000,n<1500)}
  },
  async ({o,wait,open,shut,press})=>{ // a coding agent asks
    shut('work');await wait(1500);open('ask',680,391);await wait(1500,true);to(o('.ptr'),196,250);await wait(1100);await press();shut('work');to(o('.ptr'),420,420);await wait(2200);
  },
  async ({o,wait,open,shut})=>{ // music and calendar
    shut('song');await wait(1300);to(o('.ptr'),470,14);await wait(1000);open('nook',860,177);await wait(700);to(o('.ptr'),520,120);await wait(3000,true);to(o('.ptr'),640,420);await wait(500);shut('song');await wait(1200);
  }
];
async function story(s,n,wait){
  const o=q=>s.querySelector(q),b=o('.box'),p=o('.ptr'),wake=k=>{box(b,k==='idle'?210:k==='song'?210:340,k==='idle'||k==='song'?32:34);face(b,k)};
  const sec=s.closest('section');for(const c of sec.querySelectorAll('.picks .chip')){const on=+c.dataset.n===n;c.setAttribute('aria-pressed',on);if(on)sec.querySelector('.told').textContent=c.dataset.say}
  wake('idle');o('.lcd').classList.remove('dark');o('.typed').textContent='';for(const q of ['.orbit','.sel','.flash','.caps'])o(q).classList.remove('on','wide');p.classList.remove('down');to(p,600,440);
  await STORIES[n]({o,wait,open:(k,w,h)=>{box(b,w,h);face(b,k)},shut:(k='idle')=>wake(k),
    press:async()=>{p.classList.add('down');await wait(170);p.classList.remove('down');await wait(130)},
    keys:async(...k)=>{o('.caps').innerHTML=k.map(x=>`<kbd>${x}</kbd>`).join('');o('.caps').classList.add('on');await wait(750);o('.caps').classList.remove('on')}});
}
// each scene goes through its steps once. "wait" stands still while the scene is paused or out of view
const icon=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;

// the actions SuperDock offers for each kind of file
const DO={ // name, icon, and which of SAY follows. Without a number a tool opens
  pdf:[['Split pages','scissors'],['Compress','arrows-in-simple',1],['Rotate pages','arrow-clockwise'],['Add password','lock'],['Sign','signature'],['Extract text','text-t'],['Copy name','copy',2],['Zip','file-zip',1],['Open in Tray','tray',3]],
  image:[['Edit picture','crop'],['Hide details','eye-slash'],['Convert format','swap'],['Compress','arrows-in-simple',1],['Resize to half','resize',1],['Rotate right','arrow-clockwise',1],['Remove photo info','shield-check',1],['Remove background','user-focus'],['Copy its text','scan'],['Turn into PDF','file-pdf']],
  video:[['Edit video','film-slate'],['Trim','scissors'],['Shrink to 25 MB','arrows-in-simple'],['Make a GIF','gif'],['Keep audio only','music-notes'],['Remove sound','speaker-slash'],['Zip','file-zip',1],['Open in Tray','tray',3]],
  archive:[['Unpack','folder-open',4],['Copy name','copy',2],['Open in Tray','tray',3]]};
const SAY=['','Saved to Downloads','Name copied','Waiting in the Tray','Unpacked to Downloads'];
// a phone gets a narrower, taller stage, so places are worked out from its size
const room=s=>{const n=s.querySelector('.stage2');return[n.offsetWidth,n.offsetHeight]};
const place=(s,k)=>{const [w,h]=room(s),step=Math.min(130,(w-110)/3);return[(w-step*3-110)/2+k*step,h-(w<600?168:138)]};
function fill(s,d){
  const list=DO[d.dataset.kind],n=list.length,w=room(s)[0],slim=w<600,cols=slim?3:n>5?Math.ceil(n/2):n,b=s.querySelector('.box');
  s.querySelector('.menu').innerHTML=`<header><i>${d.querySelector('i').innerHTML}</i><div><b>${d.textContent}</b><small>${d.dataset.size}</small></div><button aria-label="Close">${icon('x-bold')}</button></header><div class="grid" style="--n:${cols}">${list.map(([t,i],x)=>`<button data-x="${x}">${icon(i)}<span>${t}</span></button>`).join('')}</div>`;
  box(b,slim?w-24:n<4?430:700,slim?66+Math.ceil(n/3)*64:n>5?240:160);face(b,'menu');
}
const SCENES={
  async laptop(s,wait){const n=s.n??=0;s.n=(n+1)%STORIES.length;await story(s,n,wait)},
  async drop(s,wait){
    const b=s.querySelector('.box'),docs=[...s.querySelectorAll('.doc0')],f=docs[0],p=s.querySelector('.ptr'),[w]=room(s),[x,y]=place(s,0);
    docs.forEach((d,k)=>{d.classList.remove('gone');to(d,...place(s,k))});s.querySelector('.msg0').textContent='Saved to Downloads';s.querySelector('.menu').inert=true;
    box(b,190,38);face(b,'idle');to(p,w-200,y+58);await wait(1000);
    to(p,x+58,y+38);await wait(900);p.classList.add('down');await wait(250);
    to(p,w/2-90,46);to(f,w/2-148,8);await wait(450);box(b,340,92);face(b,'over');await wait(600);
    p.classList.remove('down');f.classList.add('gone');await wait(150);fill(s,f);await wait(1100);
    const n=s.querySelectorAll('.grid button')[1];to(p,b.offsetLeft-b.offsetWidth/2+n.offsetLeft+n.offsetWidth*.6,n.offsetTop+34);await wait(900);n.classList.add('hot');p.classList.add('down');await wait(220);p.classList.remove('down');await wait(250);
    box(b,290,44);face(b,'done');to(p,w-200,y);await wait(2600);
  },
  async keys(s,wait){
    const kb=s.querySelector('.kb'),t=s.querySelector('.typed'),l=s.querySelector('.lockc'),n=s.querySelector('.sec0');
    const hit=(c,type)=>{const k=[...kb.querySelectorAll('[data-k]')].find(x=>x.dataset.k===c);k.classList.add('hit');setTimeout(()=>k.classList.remove('hit'),260);if(type)t.textContent+=c.toLowerCase()};
    t.textContent='';kb.classList.remove('off');l.classList.remove('on');n.textContent=30;await wait(900);
    for(const c of 'QWERTYUIOP'){hit(c,true);await wait(95)}
    await wait(500);l.classList.add('on');kb.classList.add('off');await wait(700);
    let left=30;
    for(const row of ['LKJHGFDSA','ZXCVBNM','POIUYTREWQ','ASDFGHJKL'])for(const [k,c] of [...row].entries()){hit(c);if(k%5===4)n.textContent=--left;await wait(110)}
    await wait(500);l.classList.remove('on');kb.classList.remove('off');await wait(1800);
  },
  async dim(s,wait){
    const w=k=>s.querySelector('.w'+k),p=s.querySelector('.ptr'),d=s.querySelector('.shade'),b=s.querySelector('.box'),l=s.querySelector('.lbl');
    const front=k=>{for(const x of [1,2,3])w(x).classList.toggle('front',x===k)};
    const press=async()=>{p.classList.add('down');await wait(160);p.classList.remove('down')};
    box(b,190,38);face(b,'idle');front(3);d.classList.remove('on');l.textContent='Dimming off';to(p,520,360);await wait(1100);
    to(p,350,14);await wait(900);await press();d.classList.add('on');l.textContent='Dimming on';await wait(1500);
    to(p,560,150);await wait(900);await press();front(2);await wait(1700);
    to(p,90,170);await wait(900);await press();front(1);await wait(1700);
    to(p,350,14);await wait(900);await press();d.classList.remove('on');l.textContent='Dimming off';await wait(1200);
  }
};
// one frame that explains itself, for people who asked Windows for less motion
const STILL={
  laptop:(s,n=0)=>story(s,n,async(ms,key)=>{if(key)throw 0}).catch(()=>{}),
  drop:s=>{const d=s.querySelectorAll('.doc0');d.forEach((n,k)=>to(n,...place(s,k)));d[0].classList.add('gone');fill(s,d[0]);s.querySelector('.menu').inert=true},
  keys:s=>{s.querySelector('.typed').textContent='qwertyuiop';s.querySelector('.lockc').classList.add('on');s.querySelector('.kb').classList.add('off')},
  dim:s=>{face(s.querySelector('.box'),'idle');s.querySelector('.lbl').textContent='Dimming on';s.querySelector('.shade').classList.add('on');s.querySelector('.w3').classList.add('front')}
};
for(const s of $$('.scene')){
  const kind=s.dataset.play,stop=s.querySelector('.pause');let seen=false,held=false;
  new ResizeObserver(()=>s.style.setProperty('--s',Math.min(1.1,s.clientWidth/getComputedStyle(s).getPropertyValue('--sw')).toFixed(4))).observe(s);
  const picks=kind==='laptop'?[...s.closest('section').querySelectorAll('.picks .chip')]:[];
  STILL[kind](s);
  for(const c of picks)c.onclick=()=>{if(calm)return STILL.laptop(s,+c.dataset.n);s.n=+c.dataset.n;s.cut=true;if(held)stop.click()};
  if(calm){s.classList.add('still');continue}
  new IntersectionObserver(([e])=>{seen=e.isIntersecting},{threshold:.35}).observe(s);
  stop.onclick=()=>{held=!held;stop.setAttribute('aria-pressed',held);stop.textContent=held?'Play animation':'Pause animation'};
  const nap=ms=>new Promise(r=>setTimeout(r,ms)), ready=async()=>{while((!seen||held||s.mine||document.hidden)&&!s.cut)await nap(200)};
  // a picked story ends the one that is playing
  const wait=async ms=>{for(;ms>0&&!s.cut;ms-=100)await nap(Math.min(100,ms));if(!s.cut)await ready();if(s.cut)throw s.cut};
  (async()=>{for(;;){await ready();if(s.mine){s.cut=false;continue}s.querySelector('.ptr')?.classList.remove('down');s.cut=false;try{await SCENES[kind](s,wait)}catch(e){if(e!==true)throw e}}})();
}

/* ---------- your turn: everything below answers the visitor's own hands ---------- */
// the first touch ends the film in a scene. It comes back after the scene has been out of view
function mine(s,start,reset){
  s.take=()=>{if(s.mine)return;s.mine=s.cut=true;s.classList.add('mine');start()};
  new IntersectionObserver(([e])=>{if(e.isIntersecting||!s.mine)return;s.mine=false;s.classList.remove('mine');reset?.();if(calm)STILL[s.dataset.play](s)}).observe(s);
}
// where a pointer is on a stage that is drawn at one size and scaled
const spot=(s,e)=>{const n=s.querySelector('.stage2'),r=n.getBoundingClientRect(),k=r.width/n.offsetWidth;return[(e.clientX-r.left)/k,(e.clientY-r.top)/k]};
// follow one pointer from press to release
function follow(move,end){
  const stop=e=>{removeEventListener('pointermove',move);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);end?.(e)};
  addEventListener('pointermove',move);addEventListener('pointerup',stop);addEventListener('pointercancel',stop);
}

// files on the island. The actions are the ones SuperDock offers for each kind
{
  const s=$('[data-play=drop]'),b=s.querySelector('.box'),menu=s.querySelector('.menu'),docs=[...s.querySelectorAll('.doc0')];
  let open=null,later;
  const back=()=>{clearTimeout(later);docs.forEach((d,k)=>{d.classList.remove('gone','drag');to(d,...place(s,k))});open=null;b.classList.remove('hot');menu.inert=true;box(b,190,38);face(b,'idle')};
  menu.inert=true;mine(s,back,back);
  matchMedia('(max-width:760px)').addEventListener('change',()=>s.mine?back():docs.forEach((d,k)=>to(d,...place(s,k))));docs.forEach((d,k)=>to(d,...place(s,k)));
  const drop=d=>{
    open=d;b.classList.remove('hot');d.classList.remove('drag');d.classList.add('gone');
    fill(s,d);menu.inert=false;
    if(document.activeElement===d)menu.querySelector('.grid button').focus({preventScroll:true});
  };
  menu.onclick=e=>{
    const x=e.target.closest('button');if(!x||!open)return;const d=open;if(x.dataset.x==null){back();d.focus({preventScroll:true});return}
    const a=DO[d.dataset.kind][x.dataset.x];menu.inert=true;s.querySelector('.msg0').textContent=a[2]?SAY[a[2]]:`Opening ${a[0]}`;
    box(b,290,44);face(b,'done');later=setTimeout(back,1900);d.focus({preventScroll:true});
  };
  const over=([x,y])=>y<150&&Math.abs(x-room(s)[0]/2)<240;
  docs.forEach((d,k)=>{
    let moved=false,home;
    d.onpointerdown=e=>{
      if(e.button)return;s.take();if(open)back();moved=false;home=place(s,k);const from=spot(s,e);
      follow(e=>{const p=spot(s,e);if(!moved&&Math.hypot(p[0]-from[0],p[1]-from[1])<5)return;if(!moved){moved=true;clearTimeout(later);d.classList.add('drag');face(b,'over')}
        to(d,home[0]+p[0]-from[0],home[1]+p[1]-from[1]);const o=over(p);b.classList.toggle('hot',o);box(b,o?380:340,o?116:92)},
      e=>{if(moved){if(e.type==='pointerup'&&over(spot(s,e)))drop(d);else back()}});
    };
    // a click or Enter sends the file by itself. A drag also ends in a click, which is not meant
    d.onclick=e=>{if(moved&&e.detail){moved=false;return}s.take();back();to(d,room(s)[0]/2-148,8);box(b,340,92);face(b,'over');later=setTimeout(()=>drop(d),calm?0:650)};
  });
}

// a keyboard that types, until it is locked
{
  const s=$('[data-play=keys]'),kb=s.querySelector('.kb'),keys=[...kb.querySelectorAll('b')],out=s.querySelector('.typed'),lock=s.querySelector('.lockc'),left=s.querySelector('.sec0'),btn=$('#lockb'),now=s.querySelector('.fake');
  let tick;
  const set=on=>{clearInterval(tick);lock.classList.toggle('on',on);kb.classList.toggle('off',on);btn.textContent=on?'Unlock the keyboard':'Lock the keyboard';now.tabIndex=on?0:-1;
    if(on){let n=30;left.textContent=n;tick=setInterval(()=>{left.textContent=--n;if(!n)set(false)},1000)}};
  mine(s,()=>{out.textContent='';set(false)},()=>set(false));
  const hit=k=>{k.classList.add('hit');setTimeout(()=>k.classList.remove('hit'),200);if(kb.classList.contains('off'))return;
    if(k.textContent==='Back')out.textContent=out.textContent.slice(0,-1);else if(k.dataset.k&&out.textContent.length<34)out.textContent+=k.dataset.k.toLowerCase()};
  kb.onpointerdown=e=>{const k=e.target.closest('b');if(!k)return;s.take();hit(k)};
  kb.onkeydown=e=>{if(e.ctrlKey||e.altKey||e.metaKey)return;const k=e.key==='Backspace'?keys.find(b=>b.textContent==='Back'):keys.find(b=>b.dataset.k===e.key.toUpperCase());if(!k)return;e.preventDefault();s.take();hit(k)};
  btn.onclick=()=>{s.take();set(!kb.classList.contains('off'))};now.onclick=()=>{s.take();set(false);kb.focus({preventScroll:true})};
}

// windows that can be moved, with the rest dimmed
{
  const s=$('[data-play=dim]'),wins=[...s.querySelectorAll('.win')],shade=s.querySelector('.shade'),b=s.querySelector('.box'),btn=$('#dimb');
  const front=w=>wins.forEach(x=>x.classList.toggle('front',x===w));
  const name=on=>btn.textContent=on?'Stop dimming':'Dim the background';
  const set=on=>{shade.classList.toggle('on',on);s.querySelector('.lbl').textContent=on?'Dimming on':'Dimming off';name(on)};
  const home=()=>{wins.forEach(w=>{w.style.translate='';w.at=[0,0]});name(false)};
  home();mine(s,()=>{set(false);front(s.querySelector('.w3'));box(b,190,38);face(b,'idle')},home);
  const stay=(v,a,z)=>Math.max(a,Math.min(z,v));
  for(const w of wins){
    w.onkeydown=e=>{if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();s.take();front(w)};
    w.onpointerdown=e=>{
      if(e.button)return;s.take();front(w);if(!e.target.closest('header'))return;
      const p=spot(s,e),was=w.at;
      follow(e=>{const q=spot(s,e);w.at=[stay(was[0]+q[0]-p[0],-w.offsetLeft-60,560-w.offsetLeft),stay(was[1]+q[1]-p[1],46-w.offsetTop,410-w.offsetTop)];w.style.translate=w.at.map(v=>v+'px').join(' ')});
    };
  }
  btn.onclick=()=>{s.take();set(!shade.classList.contains('on'))};b.onclick=()=>btn.click();
}

// the control panel changes the small desktop behind it
{
  const c=$('.cell.tall'),tune=c.querySelector('.tune'),SONGS=['Paper Boats','Lanterns','Slow Ferry'];let song=0,seek;
  const press=(n,on)=>{n.setAttribute('aria-pressed',on);n.querySelector('small').textContent=on?n.dataset.on:n.dataset.off};
  for(const t of c.querySelectorAll('.tile'))t.onclick=()=>{
    const on=t.getAttribute('aria-pressed')!=='true',k=t.dataset.t;press(t,on);
    if(k==='dark')c.dataset.day=on?'night':'gold';
    if(k==='cast'){clearTimeout(seek);if(on)seek=setTimeout(()=>press(t,false),2200)}
  };
  const [play,next]=tune.querySelectorAll('button');
  play.onclick=()=>{const off=tune.classList.toggle('off');play.setAttribute('aria-label',off?'Play':'Pause');play.innerHTML=icon(off?'play':'pause')};
  next.onclick=()=>{tune.querySelector('b').textContent=SONGS[song=(song+1)%3]};
  for(const n of c.querySelectorAll('input'))n.oninput=()=>{n.parentNode.style.setProperty('--v',n.value);n.nextElementSibling.textContent=n.value+'%';if(n.dataset.bar==='sun')c.style.setProperty('--dark',((100-n.value)*.0075).toFixed(2))};
}

// the ring: the tool nearest the pointer is chosen, on the page and wherever the pointer is
{
  const float=$('.float'),toast=$('.toast');let at=[innerWidth/2,innerHeight/2],from,hide;
  const say=html=>{toast.innerHTML=html;toast.classList.add('on');clearTimeout(hide);hide=setTimeout(()=>toast.classList.remove('on'),4200)};
  const close=()=>{if(float.hidden)return;float.hidden=true;from?.focus?.({preventScroll:true})};
  const run=async name=>{
    const li=apps.find(a=>a.querySelector('b').textContent===name);close();
    if(name==='Colour picker'&&window.EyeDropper){try{const {sRGBHex:c}=await new EyeDropper().open();say(`<i class="dab" style="background:${c}"></i><div><b>${c}</b><small>In SuperDock it is copied and saved to Clips.</small></div>`)}catch{}return} // Esc cancels it
    say(`${li.querySelector('svg').outerHTML}<div><b>${name}</b><small>${li.querySelector('span').innerHTML}</small></div>`);
  };
  for(const d of $$('.dial')){
    const all=[...d.querySelectorAll('button')],mid=d.querySelector('b');
    const pick=n=>{all.forEach(b=>b.classList.toggle('on',b===n));mid.textContent=n.dataset.tool};
    const near=e=>{const r=d.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;return Math.hypot(x,y)<r.width*.16?null:all[(Math.round(Math.atan2(x,-y)/Math.PI*4)+8)%8]};
    d.onpointermove=e=>{const n=near(e);if(n)pick(n)};
    d.onclick=e=>{const n=e.detail?near(e):e.target.closest('button');if(n){pick(n);run(n.dataset.tool)}else if(d.parentNode===float)close()};
    d.onkeydown=e=>{const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!step)return;e.preventDefault();all[(all.indexOf(document.activeElement)+step+8)%8].focus()};
    d.addEventListener('focusin',e=>pick(e.target));
  }
  const open=(x,y)=>{from=document.activeElement;const r=Math.min(160,innerWidth/2);float.style.setProperty('--x',Math.max(r,Math.min(innerWidth-r,x))+'px');float.style.setProperty('--y',Math.max(r,Math.min(innerHeight-r,y))+'px');float.hidden=false;float.querySelector('button').focus({preventScroll:true})};
  addEventListener('pointermove',e=>at=[e.clientX,e.clientY],{passive:true});
  addEventListener('keydown',e=>{if(e.ctrlKey&&e.shiftKey&&e.code==='KeyE'){e.preventDefault();float.hidden?open(...at):close()}else if(e.key==='Escape')close()});
  addEventListener('pointerdown',e=>{if(!float.contains(e.target))close()});
  addEventListener('scroll',close,{passive:true});
  $('#ringb').onclick=e=>e.detail?open(e.clientX,e.clientY):open(innerWidth/2,innerHeight/2);
}

// the island in the hero opens when you point at it and folds when you leave, as it does on a desktop
if(matchMedia('(hover:hover) and (pointer:fine)').matches){
  let t,back;const go=(on,ms)=>{clearTimeout(t);clearTimeout(back);t=setTimeout(()=>live.classList.toggle('shut',!on),ms)};
  live.onpointerenter=()=>go(true,0);live.onpointerleave=()=>{go(false,700);back=setTimeout(()=>go(true,0),5000)}; // nobody is left with an empty desktop
  live.addEventListener('focusin',()=>go(true,0));
  new IntersectionObserver(([e])=>{if(!e.isIntersecting)go(true,0)}).observe(live); // open again for the next look
}

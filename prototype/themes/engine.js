/* SuperDock theme engine: turns tokens into CSS variables, remembers the choice, and draws the Appearance page.
   Every component reads the variables, so a theme is applied by setting them on one element: the page, or a preview. */
const root=document.documentElement, mq=q=>matchMedia(q);
const OS={dark:mq('(prefers-color-scheme:dark)'),calm:mq('(prefers-reduced-motion:reduce)'),clear:mq('(prefers-reduced-transparency:reduce)'),forced:mq('(forced-colors:active)')};

/* ---------- storage: anything unexpected falls back to the default ---------- */
const KEEP='superdock.appearance', LIMITS={t:[0,100],b:[0,40],r:[0,150],s:[0,200]}, HEX=/^#[\da-f]{6}$/i;
const oneOf=(v,xs)=>xs.includes(v)?v:xs[0];
function cleanLook(o){
  o=o&&typeof o==='object'?o:{};const custom={};
  for(const k in THEMES){const c=o.custom?.[k],d={};if(!c||typeof c!=='object')continue;for(const n in LIMITS)if(Number.isFinite(c[n]))d[n]=Math.min(LIMITS[n][1],Math.max(LIMITS[n][0],c[n]));if(HEX.test(c.accent))d.accent=c.accent;custom[k]=d}
  return {theme:Object.hasOwn(THEMES,o.theme)?o.theme:'minimal',mode:oneOf(o.mode,['Default','Dark','Light','Windows']),motion:oneOf(o.motion,['On','Reduced','Off']),effects:oneOf(o.effects,['Automatic','Full','Low power']),custom};
}
const loadLook=()=>{try{return cleanLook(JSON.parse(localStorage.getItem(KEEP)))}catch{return cleanLook()}};
const saveLook=()=>{try{localStorage.setItem(KEEP,JSON.stringify(LOOK));return true}catch{return false}};
let LOOK=loadLook();

/* ---------- colour maths ---------- */
const rgbOf=h=>[1,3,5].map(n=>parseInt(h.slice(n,n+2),16));
const hexOf=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const over=(top,a,under)=>top.map((v,n)=>v*a+under[n]*(1-a));
const lum=c=>c.map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,n)=>a+v*[.2126,.7152,.0722][n],0);
const contrast=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
const towards=(c,to,bg,need=4.5)=>{for(let k=0;k<=20;k++){const m=over(to,k/20,c);if(contrast(m,bg)>=need)return hexOf(m)}return hexOf(to)};

/* ---------- tokens to variables ---------- */
const canBlur=CSS.supports('backdrop-filter','blur(1px)');
// shortcut: "slow" means two cores or no graphics driver, measure real frame times in the desktop app
const SLOW=(navigator.hardwareConcurrency||8)<=2||(()=>{try{const g=document.createElement('canvas').getContext('webgl'),x=g.getExtension('WEBGL_debug_renderer_info'),n=g.getParameter(x?x.UNMASKED_RENDERER_WEBGL:g.RENDERER);g.getExtension('WEBGL_lose_context')?.loseContext();return /swiftshader|llvmpipe|basic render/i.test(n)}catch{return true}})();
const lowPower=o=>o.effects==='Low power'||o.effects==='Automatic'&&SLOW;
const isDark=o=>o.mode==='Windows'?OS.dark.matches:(o.mode==='Default'?THEMES[o.theme].own||'Dark':o.mode)==='Dark';
const tune_=(o,k=o.theme)=>({...THEMES[k],...o.custom[k]});
// the hardest desktop to read against: pure white behind a dark panel, pure black behind a light one
const behind=(m,dark)=>Array(3).fill(255*(dark?m.cap??0:Math.min(1,(.5-.5*(m.lift?.[0]??1))*(m.lift?.[1]??1))));
const onPanel=(T,m,dark,a)=>{const p=over(rgbOf(m.base),a,behind(m,dark)),g=dark?over([255,255,255],T.gloss||0,p):p;const on=([c,x],u)=>over(rgbOf(c),x,u);return [g,...m.s.map(s=>on(s,g)),on(m.s[2],on(m.s[0],g))]}; // the last one is a button inside a card
// the clearest the panel may get while the palest text still reads at 4.5 to 1 on every surface
function clearest(T,m,dark){for(let a=0;a<1;a+=.01)if(onPanel(T,m,dark,a).every(bg=>contrast(rgbOf(m.faint),bg)>=4.5&&contrast(rgbOf(m.dim),bg)>=4.5))return a;return 1}
const NOISE=`url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .5 0"/></filter><rect width="128" height="128" filter="url(#n)" opacity=".16"/></svg>')}")`;
function themeVars(o){
  const T=tune_(o),dark=isDark(o),m=T[dark?'dark':'light'],flat=T.kind==='flat',solid=flat||!canBlur||lowPower(o)||OS.clear.matches||OS.forced.matches;
  const a=solid?1:1-T.t/100*(1-clearest(T,m,dark)), bgs=onPanel(T,m,dark,a), hard=bgs.reduce((x,y)=>(lum(x)>lum(y))===dark?x:y), text=rgbOf(m.text), read=c=>towards(rgbOf(c),text,hard);
  const accent=rgbOf(o.custom[o.theme]?.accent||m.accent||T.accent), css=([c,x])=>`rgb(${rgbOf(c).join(' ')}/${x})`, shade=(x,k=1)=>`rgb(8 14 30/${Math.min(.9,x*k*T.s/100).toFixed(3)})`;
  let ink=0;for(const [,c] of Object.values(EXT))while(ink<100&&contrast(over(text,ink/100,rgbOf(c)),hard)<4.5)ink+=5;
  const tint=css([m.base,+a.toFixed(3)]), white=x=>`rgb(255 255 255/${x})`, gl=dark?T.gloss||0:.5;
  const panel={flat:tint,glass:`linear-gradient(160deg,${white(gl)},${white(0)} 55%),${tint}`,liquid:`linear-gradient(180deg,${white(gl)},${white(0)} 34%,${white(0)} 78%,${white(gl*.6)}),${tint}`,acrylic:`${NOISE},${tint}`,sur:`linear-gradient(180deg,${white(gl)},${white(0)}),${tint}`}[T.kind];
  const rim={flat:'none',glass:`linear-gradient(150deg,${white(dark?.42:.95)},${white(dark?.1:.4)} 45%,${white(dark?.2:.6)})`,
    // cool light on the upper left, warm light leaving at the lower right, as a thick lens splits it
    liquid:`linear-gradient(135deg,rgb(214 232 255/${dark?.95:1}),${white(dark?.12:.5)} 28%,${white(dark?.06:.35)} 62%,rgb(255 214 178/${dark?.7:.9}))`,
    acrylic:`linear-gradient(${white(dark?.13:.8)},${dark?white(.07):'rgb(0 0 0/.08)'})`,sur:`linear-gradient(${white(dark?.3:1)},${white(dark?.08:.45)})`}[T.kind];
  return {
    '--scheme':dark?'dark':'light','--notch':tint,'--solid':m.base,'--panel':panel,'--rim':rim,'--rim-w':T.kind==='liquid'?'1.5px':'1px','--shoulder':flat?'block':'none',
    '--filter':solid?'none':`blur(${T.b}px) saturate(${T.sat}) ${dark?`brightness(${m.cap})`:`contrast(${m.lift[0]}) brightness(${m.lift[1]})`}`,
    '--sheen':T.kind==='liquid'&&!solid?`radial-gradient(220px 150px at var(--mx,18%) var(--my,0%),${white(dark?.1:.55)},transparent 70%)`:'none',
    '--shadow':flat?`0 18px 44px ${shade(.5)}`:T.kind==='liquid'?`inset 0 10px 18px -12px ${white(dark?.35:.9)},inset 0 -12px 20px -14px ${white(dark?.22:.7)},0 16px 40px ${shade(.36)},0 2px 6px ${shade(.2)}`:`0 24px 60px ${shade(.34)},0 4px 14px ${shade(.2)}`,
    '--shadow-rest':flat?'none':`0 6px 18px ${shade(.3)}`,
    '--s1':css(m.s[0]),'--s2':css(m.s[1]),'--s3':css(m.s[2]),'--well':dark?'rgb(0 0 0/.3)':'rgb(255 255 255/.5)','--text':m.text,'--dim':m.dim,'--faint':m.faint,'--on-text':m.base,
    '--accent':hexOf(accent),'--accent-hi':hexOf(over(dark?[255,255,255]:[0,0,0],.16,accent)),'--accent-text':read(hexOf(accent)),'--on-accent':contrast([255,255,255],accent)>=4.5?'#ffffff':'#06101f',
    '--green':read(dark?'#30d158':'#1c8a3c'),'--warn':read(dark?'#ffb340':'#a86100'),'--bad':read(dark?'#ff7a7a':'#c4302b'),'--weekend':read(dark?'#e09a7e':'#b0512f'),...Object.fromEntries(Object.entries(HUES).flatMap(([k,[d,l,deep]])=>[['--h-'+k,read(dark?d:l)],['--g-'+k,towards(rgbOf(dark?d:l),text,hard,3)],['--b-'+k,d],['--d-'+k,deep]])),'--h-plain':m.text,'--g-plain':m.text,'--d-plain':m.base,'--drop':`color-mix(in srgb,${hexOf(accent)} 26%,${m.base})`,'--ink':ink+'%',
    '--rk':T.r/100,'--plate':flat?'transparent':css(m.s[1]),'--hued':+(T.kind==='sur'),'--plate-ink':T.kind==='sur'?'#ffffff':m.text
  };
}
const styleOf=v=>Object.entries(v).map(([k,x])=>k+':'+x).join(';');

/* ---------- putting a theme on the page ---------- */
let swapT;
const motionOf=o=>o.motion==='Off'?'off':o.motion==='Reduced'||OS.calm.matches?'calm':'on';
function paintTheme(smooth){
  const v=themeVars(LOOK),T=THEMES[LOOK.theme];
  if(smooth&&motionOf(LOOK)!=='off'){root.classList.add('swap');clearTimeout(swapT);swapT=setTimeout(()=>root.classList.remove('swap'),320)}
  for(const k in v)root.style.setProperty(k,v[k]);
  root.dataset.motion=motionOf(LOOK);root.dataset.power=lowPower(LOOK)?'low':'full';LENS.on=T.kind==='liquid'&&v['--filter']!=='none';LENS.run();
}
const themePlace=()=>THEMES[LOOK.theme].place;
for(const q of Object.values(OS))q.addEventListener('change',()=>{paintTheme(true);if(S.feat==='themes'&&S.view==='feat')render()});

/* ---------- liquid glass: a real lens. The desktop behind the rim is displaced by a map drawn for the panel's exact size ---------- */
const LENS={on:false,seen:'',t:0,
  run(){if(!this.on)notch.classList.remove('lens');clearTimeout(this.t);if(this.on)this.t=setTimeout(()=>this.draw(),80)}, // each size change restarts the wait, so it draws once the notch is still
  draw(){const w=notch.offsetWidth,h=notch.offsetHeight,r=Math.min(h/2,parseFloat(getComputedStyle(notch).borderBottomLeftRadius)||0),id=[w,h,r].join();if(!w||!h||!this.on)return;
    if(id!==this.seen){this.seen=id;fitLens('#lens',w,h,r)}
    notch.classList.add('lens')}
};
function fitLens(id,w,h,r){const f=$(id),m=f.firstChild;for(const n of [f,m]){n.setAttribute('width',w);n.setAttribute('height',h)}m.setAttribute('href',lensMap(w,h,r))}
function lensMap(w,h,r){
  const c=document.createElement('canvas');c.width=Math.ceil(w/2);c.height=Math.ceil(h/2);const x=c.getContext('2d'),im=x.createImageData(c.width,c.height),d=im.data,edge=Math.min(26,h/2);
  for(let j=0,k=0;j<c.height;j++)for(let i=0;i<c.width;i++,k+=4){
    const px=(i+.5)*2-w/2,py=(j+.5)*2-h/2,qx=Math.abs(px)-w/2+r,qy=Math.abs(py)-h/2+r,ox=Math.max(qx,0),oy=Math.max(qy,0),len=Math.hypot(ox,oy),depth=r-len-Math.min(Math.max(qx,qy),0);
    const f=depth>0&&depth<edge?(1-depth/edge)**2:0,nx=len?ox/len:qx>qy?1:0,ny=len?oy/len:qx>qy?0:1; // strongest at the very edge, nothing in the middle, so text never sits on a distorted area
    d[k]=128-Math.sign(px)*nx*f*127;d[k+1]=128-Math.sign(py)*ny*f*127;d[k+2]=128;d[k+3]=255}
  x.putImageData(im,0,0);return c.toDataURL();
}

/* ---------- Appearance page ---------- */
// the real interface, drawn by the same view functions, under another theme's variables
const peek=(o,view='nook')=>{const [w,h]=SIZE[view],T=THEMES[o.theme],fl=T.place==='Floating',v=themeVars(o),lens=T.kind==='liquid'&&v['--filter']!=='none';if(lens){const r=28*v['--rk'];if(LENS.mini!==r){LENS.mini=r;fitLens('#lens-mini',w,h,r)}}return `<div class="peek" style="${esc(styleOf(v))}" inert aria-hidden="true"><div class="mini ${fl?'':'stuck'} ${lens?'lens':''}" style="--w:${w}px;--h:${h}px"><div class="view">${V[view]().replace(/ (id|data-act|data-txt|data-live|data-form|data-seek|data-pos|data-lyline)(?=[= ])/g,' data-was-$1')}</div></div></div>`};
const withTheme=k=>({...LOOK,theme:k});
const draft=()=>{const theme=st('d.theme',LOOK.theme),c={...LOOK.custom[theme]};for(const n of [...Object.keys(LIMITS),'accent'])if(P['d.'+n]!=null)c[n]=P['d.'+n];return cleanLook({theme,mode:st('d.mode',LOOK.mode),motion:st('d.motion',LOOK.motion),effects:st('d.effects',LOOK.effects),custom:{...LOOK.custom,[theme]:c}})};
const dropDraft=()=>{for(const k in P)if(k.startsWith('d.'))delete P[k]};
const changed=()=>JSON.stringify(draft())!==JSON.stringify(cleanLook(LOOK));
const GALLERY=()=>`<div class="gallery">${Object.entries(THEMES).map(([k,T])=>{const on=k===LOOK.theme;return `<article class="tcard" ${on?'data-on':''}>${peek(withTheme(k))}<div class="tmeta"><div><b>${T.name}</b><small>${T.desc}</small></div>${on?`<span class="using">${i('check-bold')}In use</span>`:`<button class="chip" data-act="useTheme" data-id="${k}" aria-label="Use ${T.name}">Apply</button>`}</div></article>`}).join('')}
  <button class="tcard more" data-act="set" data-id="ttab=Customise">${i('sliders-horizontal')}<b>Make it yours</b><small>Colour, blur, corners, shadows and motion</small></button></div>`;
function CUSTOM(){
  const o=draft(),T=tune_(o),flat=T.kind==='flat',acc=(o.custom[o.theme]?.accent||T[isDark(o)?'dark':'light'].accent||T.accent).toLowerCase();for(const n in LIMITS)P['d.'+n]??=T[n];
  const why=flat?'This theme is solid, so transparency and blur do not apply.':OS.clear.matches?'Windows has transparency effects turned off, so panels stay solid.':lowPower(o)?'Low power keeps panels solid, so transparency and blur do not apply.':'Transparency stops where text would become hard to read.';
  return `<div class="cust"><div class="left"><div data-peek>${peek(o)}</div><p>${why}</p>${wrap(main('saveLook','','Apply changes'),chip('dropLook','','Discard'),chip('resetLook','','Restore defaults'))}</div>
  <div class="side"><div class="wrap" role="group" aria-label="Theme">${Object.entries(THEMES).map(([k,t])=>chip('draftTheme',k,t.name.replace(/ (Style|UI)$/,''),k===o.theme)).join('')}</div>
  ${range('d.t','Transparency',T.t).replace('<input',flat?'<input disabled':'<input')}${range('d.b','Blur',T.b,40,' px').replace('<input',flat?'<input disabled':'<input')}${range('d.r','Corners',T.r,150)}${range('d.s','Shadow',T.s,200)}
  <div class="opt"><span>Accent</span><div class="wrap" role="group" aria-label="Accent colour">${Object.entries(ACCENTS).map(([n,c])=>`<button class="dotc" style="--c:${c}" data-act="draftAccent" data-id="${c}" aria-label="${n}" title="${n}" aria-pressed="${acc===c}"></button>`).join('')}<label class="dotc own" title="Your own colour" ${Object.values(ACCENTS).includes(acc)?'':'data-on'}><input type="color" value="${acc}" data-accent aria-label="Your own colour"></label></div></div>
  <div class="opt"><span>Colours</span>${pick('d.mode',['Default','Dark','Light','Windows'],o.mode)}</div><div class="opt"><span>Animations</span>${pick('d.motion',['On','Reduced','Off'],o.motion)}</div><div class="opt"><span>Effects</span>${pick('d.effects',['Automatic','Full','Low power'],o.effects)}</div></div></div>`;
}
const APPEARANCE=()=>pick('ttab',['Themes','Customise'],'Themes')+(st('ttab','Themes')==='Themes'?GALLERY():CUSTOM());
const setLook=(o,msg)=>{LOOK=cleanLook(o);dropDraft();paintTheme(true);status(saveLook()?msg:msg+', but this browser will not remember it')};
Object.assign(FA,{
  useTheme:k=>setLook(withTheme(k),THEMES[k].name+' is on'), saveLook:()=>setLook(draft(),'Saved'), dropLook(){dropDraft();render()},
  draftTheme(k){for(const n of [...Object.keys(LIMITS),'accent'])delete P['d.'+n];P['d.theme']=k;render()}, draftAccent(c){P['d.accent']=c;render()},
  resetLook(){const o=draft(),custom={...LOOK.custom};delete custom[o.theme];setLook({theme:o.theme,custom},'Defaults restored')}
});
function initThemes(){
  document.body.insertAdjacentHTML('beforeend','<svg width="0" height="0" style="position:absolute" aria-hidden="true">'+['lens','lens-mini'].map(id=>`<filter id="${id}" x="0" y="0" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage x="0" y="0" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="76" xChannelSelector="R" yChannelSelector="G"/></filter>`).join('')+'</svg>');
  const live=()=>{const n=body.querySelector('[data-peek]');if(n)n.innerHTML=peek(draft())};
  body.addEventListener('input',e=>{if(e.target.matches('[data-accent]')){P['d.accent']=e.target.value;live()}else if(e.target.dataset.rng?.startsWith('d.'))live()});
  new ResizeObserver(()=>{notch.classList.remove('lens');LENS.run()}).observe(notch); // a lens of the wrong size would leave part of the panel clear
  let raf;notch.addEventListener('pointermove',e=>{if(!LENS.on||raf||motionOf(LOOK)!=='on')return;raf=requestAnimationFrame(()=>{raf=0;const r=notch.getBoundingClientRect();notch.style.setProperty('--mx',e.clientX-r.x+'px');notch.style.setProperty('--my',e.clientY-r.y+'px')})});
  addEventListener('storage',e=>{if(e.key===KEEP){LOOK=loadLook();paintTheme(true);render()}}); // another SuperDock window changed it
  paintTheme();
}

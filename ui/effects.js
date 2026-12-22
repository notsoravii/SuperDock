/* SuperDock: what is drawn over every window. This window never takes a click, and only exists while an effect is on. */
const q=s=>document.querySelector(s);
let f={},last=0,keyT,held=[];
const load=()=>{try{f=JSON.parse(localStorage.fx||'{}')}catch{f={}}document.body.style.setProperty('--c',f.colour||'#3b8cff');for(const k of ['spot','halo'])if(!f[k])q('#'+k).hidden=true;if(!f.keys)q('#keys').hidden=true;const l=q('#line');l.textContent=f.lyric||'';l.hidden=!f.lyric};
addEventListener('storage',e=>{if(e.key==='fx')load()});load();
const puff=(cls,x,y,from,to,ms)=>{const n=document.createElement('i');n.className=cls;n.style.cssText=`left:${x}px;top:${y}px`;document.body.append(n);n.animate([from,to],{duration:ms,easing:'cubic-bezier(.22,1,.36,1)'}).onfinish=()=>n.remove()};
const DO={
  move({x,y}){x/=devicePixelRatio;y/=devicePixelRatio;
    if(f.halo){const h=q('#halo');h.hidden=false;h.style.transform=`translate(${x-30}px,${y-30}px)`}
    if(f.spot){const s=q('#spot');s.hidden=false;s.style.setProperty('--x',x+'px');s.style.setProperty('--y',y+'px')}
    if(f.trail&&!f.calm&&Date.now()-last>24){last=Date.now();puff('dot',x,y,{opacity:.7},{opacity:0,transform:'scale(.2)'},480)}},
  click({x,y}){if(f.ripple)puff('rip',x/devicePixelRatio,y/devicePixelRatio,{opacity:.9,transform:'scale(.2)'},{opacity:0,transform:f.calm?'scale(.2)':'scale(1.3)'},520)},
  key(k){const mods=[k.ctrl&&'Ctrl',k.alt&&'Alt',k.shift&&'Shift',k.win&&'Win'].filter(Boolean);if(!f.keys||f.only&&!k.ctrl&&!k.alt&&!k.win&&k.text.length<2)return;
    held=[...mods,k.text].filter((x,n,a)=>x&&a.indexOf(x)===n);const n=q('#keys');n.replaceChildren(...held.map(x=>{const b=document.createElement('kbd');b.textContent=x;return b}));n.hidden=false;clearTimeout(keyT);keyT=setTimeout(()=>n.hidden=true,1400)}
};
window.__TAURI__.event.listen('sd',({payload:e})=>DO[e.t]?.(e));

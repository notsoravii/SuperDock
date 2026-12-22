/* SuperDock: Bluetooth devices. A popup in the notch when one connects, a Devices page and a Nook widget.
   Rust reports what Windows knows. A page can also notice a game controller by itself. */
const BT={list:null,pads:{},last:null};
const DEV_ICON={earbuds:'earbuds',headphones:'headphones',speaker:'speaker-hifi',controller:'game-controller',keyboard:'keyboard',mouse:'mouse-simple',phone:'device-mobile',watch:'watch',other:'bluetooth'};
// the name first, because most earbuds call themselves a headset. Then the Bluetooth class (major, minor) or the low energy appearance
function devKind({name='',major,minor=0,look=0}){
  if(/buds|ear ?pods/i.test(name))return 'earbuds';
  if(/controller|gamepad|joystick/i.test(name))return 'controller';
  if(major===4)return minor===5||minor===8?'speaker':'headphones';
  if(major===5)return minor&16?'keyboard':minor&32?'mouse':[1,2].includes(minor&15)?'controller':'other';
  if(major===2)return 'phone'; if(major===7)return 'watch';
  return {961:'keyboard',962:'mouse',963:'controller',964:'controller'}[look]||{1:'phone',3:'watch',33:'speaker',37:'headphones'}[look>>6]||'other';
}
const devIcon=d=>i(DEV_ICON[devKind(d)]);
const devList=()=>{const l=BT.list||[],has=l.some(d=>d.on&&devKind(d)==='controller');return [...(has?[]:Object.values(BT.pads)),...l].sort((a,b)=>b.on-a.on)};
const devLevel=d=>d.on&&d.battery!=null?`<span class="ring" role="img" aria-label="Battery ${d.battery}%">${ring(d.battery/100)}<span class="num">${d.battery}</span></span>`:'';

/* ---------- the popup ---------- */
let devT;
const endPop=()=>{clearTimeout(devT);if(!P.dev)return;P.dev=null;if(S.view==='closed')render(true)};
function devPop(d,src){
  const kind=devKind(d),l=BT.last,now=Date.now();
  if(!on_(d.on?'devIn':'devOut'))return;
  if(l&&l.src!==src&&l.kind===kind&&l.on===d.on&&now-l.at<15e3)return; // Windows and the page both saw this controller
  BT.last={src,kind,on:d.on,at:now};
  if(P.lock||P.idle)return;
  P.dev=d;clearTimeout(devT);devT=setTimeout(endPop,d.on?5000:3000); // an open panel is never interrupted, the popup shows if it closes in time
  if(S.view==='closed')render(true);
}
const devClosed=()=>{const d=P.dev;return `<button class="closed dev" data-act="feat" data-id="batts" aria-label="${esc(d.name)} ${d.on?'connected':'disconnected'}${d.battery!=null&&d.on?`, battery ${d.battery}%`:''}. Open SuperDock">${devIcon(d)}<span class="who"><span class="name">${esc(d.name)}</span><small class="${d.on?'on':''}">${d.on?'Connected':'Disconnected'}</small></span>${devLevel(d)}</button>`};

ON.devices=({v})=>{
  const before=BT.list&&new Map(BT.list.map(d=>[d.id,d]));BT.list=v;
  // what was already connected when SuperDock opened is not news
  if(before)for(const d of v)if(d.on!==!!before.get(d.id)?.on)devPop(d,'windows');
  const live=P.dev&&v.find(d=>d.id===P.dev.id);if(live&&live.on===P.dev.on&&live.battery!==P.dev.battery){P.dev=live;if(S.view==='closed')render()}
  devPaint();
};
const devPaint=()=>{for(const n of document.querySelectorAll('#body [data-dev]'))if(!n.closest('.peek'))n.innerHTML=n.dataset.dev==='page'?devRows():devGauges()};

/* ---------- Devices page and Nook widget ---------- */
const devRows=()=>{const l=devList();return l.length?l.map(d=>`<div class="drow">${devIcon(d)}<div><b>${esc(d.name)}</b><small>${d.on?'Connected':'Not connected'}</small></div>${devLevel(d)}</div>`).join('')
  :`<p>${!on_('devwatch')?'Looking for devices is off.':BT.list?'Nothing is paired yet. Pair a device in Windows Settings and it appears here.':'Looking for your devices'}</p>`};
const devBody=()=>`<div class="devs" data-dev="page">${devRows()}</div>`+wrap(chip('winSettings','bluetooth','Bluetooth settings'))
  +line('Look for Bluetooth devices','',toggle('devwatch','Look for Bluetooth devices',true))+line('Pop up when a device connects','',toggle('devIn','Pop up when a device connects',true))+line('Pop up when one disconnects','',toggle('devOut','Pop up when one disconnects',true))
  +'<p>A battery level only shows when the device reports one to Windows.</p>';
const devGauges=()=>{const l=devList().filter(d=>d.on).slice(0,3);return l.length?l.map(d=>`<div class="gauge" title="${esc(d.name)}"><div class="ring">${ring(d.battery==null?0:d.battery/100)}${devIcon(d)}</div><small class="name">${d.battery==null?esc(d.name):d.battery+'%'}</small></div>`).join(''):'<p>No devices connected</p>'};
const devWidget=()=>`<div class="gauges devw" data-dev="nook">${devGauges()}</div>`;

function initDevices(){
  const pad=(e,on)=>{const id='pad'+e.gamepad.index,d={id,name:e.gamepad.id.replace(/\s*\(.*$/,'').replace(/^\w{4}-\w{4}-/,'')||'Controller',major:5,minor:2,on,battery:null};if(on)BT.pads[id]=d;else delete BT.pads[id];
    if(!(on&&BT.list?.some(x=>x.on&&devKind(x)==='controller')))devPop(d,'pad');devPaint()};
  addEventListener('gamepadconnected',e=>pad(e,true));addEventListener('gamepaddisconnected',e=>pad(e,false));
}

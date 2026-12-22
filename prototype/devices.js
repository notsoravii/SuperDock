/* Bluetooth devices: a popup in the notch when one connects, a Devices page and a Nook widget.
   The helper (agents/devices.ps1) reports what Windows knows. Without it, a page can still notice a real controller. */
const BT={list:null,ready:false,pads:{},last:null};
const SAMPLE_DEV=[{id:'s1',name:'AirPods Pro',on:true,battery:82},{id:'s2',name:'Xbox Wireless Controller',on:true,battery:45},{id:'s3',name:'MX Master 3S',on:false,major:5,minor:32}];
const DEV_ICON={earbuds:'earbuds',headphones:'headphones',speaker:'speaker-hifi',controller:'game-controller',keyboard:'keyboard',mouse:'mouse-simple',phone:'device-mobile',watch:'watch',other:'bluetooth'};
// the name first, because most earbuds call themselves a headset. Then the Bluetooth class (major, minor) or the low energy appearance
function devKind({name='',major,minor=0,look=0}){
  if(/air ?pods(?! max)|buds|ear ?pods/i.test(name))return 'earbuds';
  if(/controller|dualsense|dualshock|gamepad|joy-?con/i.test(name))return 'controller';
  if(major===4)return minor===5||minor===8?'speaker':'headphones';
  if(major===5)return minor&16?'keyboard':minor&32?'mouse':[1,2].includes(minor&15)?'controller':'other';
  if(major===2)return 'phone'; if(major===7)return 'watch';
  return {961:'keyboard',962:'mouse',963:'controller',964:'controller'}[look]||{1:'phone',3:'watch',33:'speaker',37:'headphones'}[look>>6]||'other';
}
const devIcon=d=>i(DEV_ICON[devKind(d)]);
const devList=()=>{const l=BT.list||(BR?[]:SAMPLE_DEV),pads=Object.values(BT.pads),has=BR&&l.some(d=>d.on&&devKind(d)==='controller');return [...(has?[]:pads),...l].sort((a,b)=>b.on-a.on)};
const devLevel=d=>d.on&&d.battery!=null?`<span class="ring" role="img" aria-label="Battery ${d.battery}%">${ring(d.battery/100)}<span class="num">${d.battery}</span></span>`:'';

/* ---------- the popup ---------- */
let devT;
const endPop=()=>{clearTimeout(devT);if(!P.dev)return;P.dev=null;if(S.view==='closed')render(true)};
function devPop(d,src){
  const kind=devKind(d),l=BT.last,now=Date.now();
  if(!on_(d.on?'devIn':'devOut'))return;
  if(src!=='try'&&l&&l.src!==src&&l.kind===kind&&l.on===d.on&&now-l.at<15e3)return; // the helper and the browser both saw this controller
  BT.last={src,kind,on:d.on,at:now};
  if($('#setup')||$('#logos')||P.lock||P.idle)return;
  P.dev=d;clearTimeout(devT);devT=setTimeout(endPop,d.on?5000:3000); // an open panel is never interrupted, the popup shows if it closes in time
  if(S.view==='closed')render(true);
}
const devClosed=()=>{const d=P.dev;return `<button class="closed dev" data-act="feat" data-id="batts" aria-label="${esc(d.name)} ${d.on?'connected':'disconnected'}${d.battery!=null&&d.on?`, battery ${d.battery}%`:''}. Open Devices">${devIcon(d)}<span class="who"><span class="name">${esc(d.name)}</span><small class="${d.on?'on':''}">${d.on?'Connected':'Disconnected'}${d.sample?' (sample)':''}</small></span>${devLevel(d)}</button>`};

/* ---------- what the helper sends ---------- */
function devUpdate(next){
  const before=new Map((BT.list||[]).map(d=>[d.id,d])),first=!BT.ready;
  if(!Array.isArray(next)){BT.list=null;BT.ready=false;BT.failed=true}
  else{
    BT.list=next;BT.ready=true;BT.failed=false;
    // what was already connected when SuperDock opened is not news
    if(!first)for(const d of next)if(d.on!==!!before.get(d.id)?.on)devPop(d,'helper');
    const live=P.dev&&next.find(d=>d.id===P.dev.id);if(live&&live.on===P.dev.on&&live.battery!==P.dev.battery){P.dev=live;if(S.view==='closed')render()}
  }
  devPaint();
}
const devPaint=()=>{for(const n of document.querySelectorAll('#body [data-dev]'))if(!n.closest('.peek'))n.innerHTML=n.dataset.dev==='page'?devRows():devGauges()};

/* ---------- Devices page and Nook widget ---------- */
const devRows=()=>{const l=devList();return l.length?l.map(d=>`<div class="drow">${devIcon(d)}<div><b>${esc(d.name)}</b><small>${d.on?'Connected':'Not connected'}</small></div>${devLevel(d)}</div>`).join('')
  :`<p>${BT.failed?'Windows did not share its Bluetooth devices. Check that Bluetooth is on, then open SuperDock again.':BR&&!BT.ready?'Looking for your devices':'Nothing is paired yet. Pair a device in Windows Settings and it appears here.'}</p>`};
const devBody=()=>`<div class="devs" data-dev="page">${devRows()}</div>`+(BR?'':'<p>These are samples. Double-click "Start agents.cmd" in the prototype folder to see your own devices.</p>')
  +line('Pop up when a device connects','',toggle('devIn','Pop up when a device connects',true))+line('Pop up when one disconnects','',toggle('devOut','Pop up when one disconnects',true))
  +`<p>Try the popup</p>`+wrap(chip('devTry','0','AirPods'),chip('devTry','1','Controller'),chip('devTry','off','Disconnect'));
const devGauges=()=>{const l=devList().filter(d=>d.on).slice(0,3);return l.length?l.map(d=>`<div class="gauge" title="${esc(d.name)}"><div class="ring">${ring(d.battery==null?0:d.battery/100)}${devIcon(d)}</div><small class="name">${d.battery==null?esc(d.name):d.battery+'%'}</small></div>`).join(''):'<p>No devices connected</p>'};
const devWidget=()=>`<div class="gauges devw" data-dev="nook">${devGauges()}</div>`;
Object.assign(FA,{devTry(k){const d=SAMPLE_DEV[+k]||SAMPLE_DEV[0],key=k==='off'?'devOut':'devIn';if(!on_(key))return status('Turn that popup on first');go('closed');devPop({...d,on:k!=='off',sample:true},'try')}});

function initDevices(){
  F.find(f=>f.id==='batts').tag=BR?'works':'sample';
  // Phosphor has no earbuds. This one is Craftwork icon 3227, free, Craftwork Commercial License
  document.body.insertAdjacentHTML('beforeend','<svg style="display:none"><symbol id="i-earbuds" viewBox="0 0 14 14"><path fill-rule="evenodd" clip-rule="evenodd" d="M1.756 7.091a4 4 0 0 0 .803-.048v4.65a1.567 1.567 0 1 0 3.134 0V4.901a3.76 3.76 0 0 0-3.937-3.758C.953 1.18.469 1.957.469 2.76v2.714c0 .804.484 1.58 1.287 1.617m10.488 0a4 4 0 0 1-.803-.048v4.65a1.567 1.567 0 0 1-3.135 0V4.921a3.765 3.765 0 0 1 3.938-3.778c.803.037 1.287.814 1.287 1.617v2.714c0 .804-.484 1.58-1.287 1.617"/></symbol></svg>');
  const pad=(e,on)=>{const id='pad'+e.gamepad.index,d={id,name:e.gamepad.id.replace(/\s*\(.*$/,'').replace(/^\w{4}-\w{4}-/,'')||'Controller',major:5,minor:2,on,battery:null};if(on)BT.pads[id]=d;else delete BT.pads[id];
    if(!(on&&BR&&BT.list?.some(x=>x.on&&devKind(x)==='controller')))devPop(d,'pad');devPaint()};
  addEventListener('gamepadconnected',e=>pad(e,true));addEventListener('gamepaddisconnected',e=>pad(e,false));
}

// Opens the playground in Chrome without a window and goes through every tool. Usage: node tools/check-play.js [folder for pictures]
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
const out=process.argv[2],prof=fs.mkdtempSync(path.join(os.tmpdir(),'sdplay')),PAGE='file:///'+encodeURI(path.resolve(__dirname,'../Web Page/webpage/superdock/play/index.html').replaceAll('\\','/')),sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=9451','--autoplay-policy=no-user-gesture-required','--auto-accept-this-tab-capture','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--user-data-dir='+prof,'about:blank'],{stdio:'ignore'});let bad=0;
 try{let t;for(let k=0;k<60&&!t;k++){await sleep(300);try{t=(await(await fetch('http://127.0.0.1:9451/json')).json()).find(x=>x.type==='page')}catch{}}
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w=new Map(),err=[],net=[];
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){w.get(d.id)(d);w.delete(d.id)}else if(d.method==='Runtime.exceptionThrown')err.push(d.params.exceptionDetails.exception?.description||d.params.exceptionDetails.text);else if(d.method==='Network.requestWillBeSent'&&/^(https?|wss?):/.test(d.params.request.url))net.push(d.params.request.url)};
 const send=(method,params={})=>new Promise(r=>{w.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async e=>{const r=await send('Runtime.evaluate',{expression:`(async()=>{${e}})()`,awaitPromise:true,returnByValue:true,userGesture:true});if(r.result?.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description||r.result.exceptionDetails.text);return r.result?.result?.value};
 const pic=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});if(r.result.data.length<2e5)ok('picture '+name+' shows a desktop',false,'it is nearly empty');if(!out)return;fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.result.data,'base64'))};
 const mouse=(type,x,y,o={})=>send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'&&!o.buttons?'none':'left',clickCount:1,...o}),click=async(x,y)=>{await mouse('mouseMoved',x,y);await mouse('mousePressed',x,y);await mouse('mouseReleased',x,y)};
 const key=async(k,code,vk,mod=0)=>{for(const type of ['rawKeyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:k,code,windowsVirtualKeyCode:vk,modifiers:mod})};
 const ok=(name,yes,more='')=>{if(!yes)bad++;console.log(yes?'ok  ':'FAIL',name,yes?'':more)};
 const step=async(name,f)=>{try{const r=await f();ok(name,r===true,JSON.stringify(r))}catch(e){ok(name,false,e.message.slice(0,400))}};
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 const from=Date.now();await send('Page.navigate',{url:PAGE});for(let k=0;k<60&&!await ev("return typeof N==='object'&&!!N.boot&&S.view==='feat'").catch(()=>false);k++)await sleep(250);console.log('ready after',Date.now()-from,'ms');await sleep(1200);await pic('1-start');
 await require('./check-play-steps.js')({ev,ok,step,sleep,pic,mouse,click,key,send});
 const lost=await ev('return (PC.errors||[]).slice(0,12)');ok('no page errors',!err.length,err.slice(0,6).join('\n'));ok('nothing SuperDock had to log',!lost.length,lost.join('\n'));ok('no request left the page',!net.length,net.join('\n'));
 console.log(bad?bad+' failed':'all good')}catch(e){console.log('stopped:',e.stack);bad=1}finally{p.kill();await sleep(500);try{fs.rmSync(prof,{recursive:true,force:true})}catch{}}process.exit(bad?1:0)})();

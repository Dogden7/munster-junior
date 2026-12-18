(()=>{
'use strict';
const q=selector=>document.querySelector(selector);
const inputs=[...document.querySelectorAll('#alert-types input')];
const state=q('#push-state'),guide=q('#push-guide'),message=q('#push-message');
const enable=q('#push-enable'),controls=q('#push-controls'),test=q('#push-test'),off=q('#push-off');
const saved=q('#alert-saved'),prefs='hub-alerts-v1';
const read=()=>{try{return JSON.parse(localStorage.getItem(prefs))}catch{return null}};
const original=read();
const defaults=['teams','kickoff','scores','half','full'];
for(const input of inputs)input.checked=(Array.isArray(original?.types)?original.types:defaults).includes(input.value);
const selected=()=>inputs.filter(i=>i.checked).map(i=>i.value);
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const supported=window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
let subscription=null,key=null,working=false,enabled=false;
function persist(){
 try{localStorage.setItem(prefs,JSON.stringify({types:selected(),enabled}));return true}
 catch{saved.textContent='Device storage is unavailable. Your choices may reset on reload.';return false}
}
function display(){
 state.textContent=enabled?'On':'Off';
 state.classList.toggle('active',enabled);
 controls.hidden=!subscription;
 enable.hidden=!!subscription||!supported||(ios&&!installed)||Notification.permission==='denied';
 enable.disabled=working||!selected().length;
 test.disabled=working||!enabled;
 off.disabled=working;
 q('#alert-types').disabled=working;
 if(ios&&!installed)guide.textContent='In Safari, tap Share → Add to Home Screen. Open the app from its icon to enable alerts on iOS 16.4 or later.';
 else if(!supported)guide.textContent='This browser can’t receive phone alerts. You can still add a calendar reminder below.';
 else if(Notification.permission==='denied')guide.textContent='Notifications are blocked. Allow them for Munster Rugby in your device or browser settings, then reopen the app.';
 else if(enabled)guide.textContent='This device is subscribed to your selected alerts. Send a test to check delivery.';
 else if(subscription)guide.textContent='This device could not connect to match alerts. Check your connection and try again.';
 else guide.textContent='Choose your match alerts, then allow notifications on this device.';
 enable.textContent=key?'Enable notifications':working?'Checking availability…':'Retry connection';
}
async function request(action){
 const options={cache:'no-store',signal:AbortSignal.timeout(15000)};
 if(action)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,types:selected(),subscription})});
 const response=await fetch('/api/notifications',options);
 if(!response.ok){
  if(response.status===429)throw Error('Please wait a minute before trying again.');
  if(response.status===410)throw Error('Your subscription has expired. Turn alerts off and enable them again.');
  throw Error('Couldn’t reach the alerts service. Please try again.');
 }
 return response.json();
}
async function configure(){
 key=(await request()).publicKey;
 if(!key)throw Error('Phone alerts are unavailable right now.');
}
async function run(action){
 if(working)return;
 working=true;
 message.textContent='';
 display();
 try{await action()}
 catch(e){message.textContent=e.name==='Error'?e.message:'Couldn’t update alerts. Check your connection and notification permissions.'}
 finally{working=false;display()}
}
async function register(){
 await request('save');
 enabled=true;
 persist();
}
async function disconnect(){
 if(!subscription)return;
 let removed=false;
 try{await request('remove');removed=true}catch{}
 let stopped=false;
 try{stopped=await subscription.unsubscribe()}catch{}
 if(!removed&&!stopped)throw Error('Couldn’t turn alerts off. Try again or block notifications in your device settings.');
 subscription=null;enabled=false;persist();
 message.textContent=removed?'Phone alerts are off.':'Phone alerts are blocked on this device. The saved subscription will expire automatically.';
}
async function init(){
 if(!supported||(ios&&!installed)){display();return}
 if(location.hash!=='#notifications'&&!original?.enabled){display();return}
 await run(async()=>{
  const reg=await navigator.serviceWorker.getRegistration();
  subscription=await reg?.pushManager?.getSubscription()||null;
  if(subscription&&Notification.permission!=='granted')return disconnect();
  await configure();
  if(subscription){
   if(!read()?.enabled||!selected().length)return disconnect();
   await register();
  }
 });
}
enable.onclick=()=>run(async()=>{
 if(!key){await configure();message.textContent='Ready. Tap Enable notifications to continue.';return}
 // Request permission immediately within the tap, as required on iOS.
 if(await Notification.requestPermission()!=='granted'){message.textContent='Permission was not granted.';return}
 const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('App setup is taking longer than expected. Reload and try again.')),12000))]);
 const applicationServerKey=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/').padEnd(88,'=')),c=>c.charCodeAt(0));
 subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
 try{await register()}catch(e){try{await subscription.unsubscribe()}catch{}subscription=null;throw e}
});
off.onclick=()=>run(disconnect);
test.onclick=()=>run(async()=>{
 await request('test');
 message.textContent='Test sent. Check your notification centre.';
});
for(const input of inputs)input.onchange=()=>run(async()=>{
 saved.textContent='';
 if(subscription){
  try{
   if(!selected().length)await disconnect();
   else await register();
  }catch(e){input.checked=!input.checked;throw e}
 }
 if(persist())saved.textContent=enabled?'Alert choices updated.':selected().length?'Choices saved on this device. Phone alerts are off.':'Select at least one match alert to enable notifications.';
});
window.addEventListener('hashchange',()=>{if(location.hash==='#notifications'&&!key)init()});
window.addEventListener('online',()=>{if(!key)init()});
init();
})();

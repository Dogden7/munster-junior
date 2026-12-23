(()=>{
'use strict';
const q=selector=>document.querySelector(selector);
q('#alert-types legend').insertAdjacentHTML('afterend',`
 <label><span><strong>Fixture changes</strong><small>Postponements, cancellations, new times and venues</small></span><input type="checkbox" role="switch" aria-label="Fixture changes" value="fixtures"></label>`);
q('.alert-banner').insertAdjacentHTML('afterend',`
 <section id="match-demo" class="alert-card">
  <h2>Matchday rehearsal</h2>
  <p>Try a fictional match against Demo XV. Get seven test alerts on this device over about 30 seconds, from the reminder to full-time. Your match alert choices stay the same.</p>
  <button type="button" id="push-demo" disabled>Send 7 test alerts</button>
  <button type="button" id="push-demo-stop" hidden>Stop test</button>
  <small id="push-demo-state" role="status">Enable phone alerts to try the rehearsal.</small>
 </section>`);
q('#alert-page .alert-grid').insertAdjacentHTML('afterend',`
 <section class="alert-card" id="alert-history">
  <div class="history-heading"><h2>Alert history</h2><button type="button" id="clear-alerts" hidden>Clear history</button></div>
  <p>Up to 30 alerts received on this device, including tests. Available offline. Times are local to your device.</p>
  <small id="alert-log-state" role="status"></small>
  <ol></ol>
  <button type="button" id="show-alerts" hidden>Show all alerts</button>
 </section>`);
const demo=q('#push-demo'),stopDemo=q('#push-demo-stop'),demoState=q('#push-demo-state');
const historyList=q('#alert-history ol'),clearAlerts=q('#clear-alerts'),showAlerts=q('#show-alerts'),logState=q('#alert-log-state');
const hideScores=()=>{try{return window.HubSpoilers?.active()??(localStorage.getItem('hub-spoiler-free')==='1')}catch{return false}};
const log=window.HubAlertLog;
let expanded=false,reading=0;
const received=new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
async function history(){
 const request=++reading;
 try{
  const rows=await log.list();
  if(request!==reading)return;
  const hide=hideScores(),fragment=document.createDocumentFragment();
  for(const entry of rows.slice(0,expanded?30:4)){
   const li=document.createElement('li'),item=document.createElement(/^#match\?id=/.test(entry.link)?'a':'div');
   if(item.tagName==='A')item.href=entry.link;
   const title=document.createElement('strong'),when=document.createElement('time'),body=document.createElement('span');
   title.textContent=entry.title;
   when.dateTime=new Date(entry.received).toISOString();
   when.textContent=received.format(entry.received);
   body.textContent=hide&&['scores','half','full'].includes(entry.kind)?'Score hidden':entry.body;
   item.append(title,when,body);li.append(item);fragment.append(li);
  }
  historyList.replaceChildren(fragment);
  logState.textContent=rows.length?'':'New alerts will appear here.';
  clearAlerts.hidden=!rows.length;
  showAlerts.hidden=rows.length<=4;
  showAlerts.textContent=expanded?'Show fewer':'Show all '+rows.length+' alerts';
  showAlerts.setAttribute('aria-expanded',String(expanded));
 }catch{logState.textContent='Alert history is unavailable in this browser.'}
}
showAlerts.onclick=()=>{expanded=!expanded;history()};
clearAlerts.onclick=async()=>{
 if(!confirm('Clear alert history on this device? Your phone alert choices will stay the same.'))return;
 try{await log.clear();expanded=false;await history()}
 catch{logState.textContent='Couldn’t clear history. Try again.'}
};
function refreshHistory(){if(location.hash==='#notifications')history()}
window.addEventListener('hashchange',refreshHistory);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHistory()});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='hub-alert-received')refreshHistory()});
refreshHistory();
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
let demoTimer;
function setDemo(running){
 clearTimeout(demoTimer);
 demo.hidden=running;
 stopDemo.hidden=!running;
 if(running)demoTimer=setTimeout(()=>{setDemo(false);display();refreshHistory()},60000);
}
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
 demo.disabled=working||!enabled;
 stopDemo.disabled=working;
 demoState.textContent=!enabled?'Enable phone alerts to try the rehearsal.':demo.hidden?'Test started. Check alert history below. You can retry after one minute.':'Only this device will receive the test alerts.';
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
 if(action)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,types:selected(),subscription,hideScores:hideScores()})});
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
 subscription=null;enabled=false;setDemo(false);persist();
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
demo.onclick=()=>run(async()=>{
 if(!enabled||!subscription)return;
 await request('simulate');
 setDemo(true);
});
stopDemo.onclick=()=>run(async()=>{
 await request('stop-demo');
 setDemo(false);
 message.textContent='Test stopped. Alerts already sent may still arrive.';
});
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
function syncPrivacy(){
 log?.setHideScores(hideScores()).catch(()=>{});
 refreshHistory();
 if(enabled&&subscription)run(register);
}
window.addEventListener('hub-spoilers',syncPrivacy);
log?.setHideScores(hideScores()).catch(()=>{});
init();
})();

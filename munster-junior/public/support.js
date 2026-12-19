(()=>{
 'use strict';
 const q=s=>document.querySelector(s);
 const set=(id,value)=>{const item=q(id);if(item.textContent!==value)item.textContent=value};
 const check=q('#check-scores');
 let install;
 const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 function update(){
  const network=navigator.onLine;
  q('#connection-banner').hidden=network;
  const x=window.HubScoreState;
  const stale=!network||['saved','unavailable','not-configured','permission-required'].includes(x?.status);
  const limited=x?.status==='partial';
  const details=!network?'Saved results are available. Checks resume when you reconnect.':
   !x?'Contacting the score service.':stale?'We can’t confirm live scores right now. Check the official match centre.':
   limited?'Some feeds are unavailable. Check the source and time on each match.':
   'Live coverage depends on the competition and match.';
  const card=q('.service-card');
  card.dataset.state=stale?'saved':limited||!x?'partial':'ok';
  set('#connection-title',!network?'You’re offline':!x?'Checking scores…':stale?'Updates paused':limited?'Limited coverage':'Scores connected');
  set('#connection-detail',details);
  set('#connection-source',x?.source&&x.checkedAt?x.source:x?'Unavailable':'Checking');
  set('#connection-time',Number.isFinite(Date.parse(x?.checkedAt))?new Date(x.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' Irish time':'No recent check');
  check.disabled=!network||q('#score-refresh').disabled;
  set('#check-scores',network&&check.disabled?'Checking…':'Check again');
  q('#install-hub').hidden=!install||installed();
  if(installed())set('#install-message','Installed on this device.');
 }
 async function offlineStatus(){
  let ready=false;
  try{
   const controller=navigator.serviceWorker?.controller;
   ready=!!controller&&!!await caches.match(new URL('/',location.origin).href);
  }catch{}
  set('#connection-offline',ready?'Saved on device':'Not confirmed');
 }
 function route(){
  if(location.hash!=='#support')return;
  update();
  offlineStatus();
 }
 check.onclick=()=>q('#score-refresh').click();
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();install=event;update();
 });
 q('#install-hub').onclick=async()=>{
  if(!install)return;
  try{await install.prompt()}catch{set('#install-message','Use your browser’s install menu.')}
  install=null;update();
 };
 q('#reset-preferences').onclick=()=>{
  if(!confirm('Remove your saved stories, followed clubs, theme, checklist and reminder preference from this browser?'))return;
  try{
   for(const name of Object.keys(localStorage)){
    if(['hub-saved-stories','hub-theme-v2','hub-reminder-v1','hub-checklist','mj-club','mj-division'].includes(name)||name.startsWith('mj-club-division-'))localStorage.removeItem(name);
   }
   location.reload();
  }catch{set('#reset-message','Couldn’t remove preferences. Check browser storage permissions.')}
 };
 for(const event of ['online','offline','hub-score-state','appinstalled'])window.addEventListener(event,update);
 window.addEventListener('hashchange',route);
 navigator.serviceWorker?.addEventListener('controllerchange',offlineStatus);
 update();route();
})();

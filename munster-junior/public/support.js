(()=>{
 'use strict';
 const q=s=>document.querySelector(s);
 const set=(id,value)=>{const item=q(id);if(item.textContent!==value)item.textContent=value};
 const check=q('#check-scores');
 let install;
 const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const providers={apiSports:'API-Sports',espn:'ESPN',urc:'URC',munster:'Munster Rugby'};
 const sources=document.createElement('details');
 sources.id='score-sources';
 const summary=document.createElement('summary'),list=document.createElement('dl'),note=document.createElement('p');
 summary.textContent='Score sources';
 for(const [id,title] of Object.entries(providers)){
  const row=document.createElement('div'),name=document.createElement('dt'),value=document.createElement('dd');
  name.textContent=title;
  value.id='source-'+id;
  row.append(name,value);
  list.append(row);
 }
 sources.append(summary,list,note);
 q('.service-actions').before(sources);
 const irishTime=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function updateSources(feed,online){
  const checks=feed?.checks||{};
  for(const id of Object.keys(providers)){
   // URC and the club supply an observation time directly. Never use another
   // provider's check time or assume a missing club match means an outage.
   const timed=id==='urc'||id==='munster';
   const at=timed?checks[id]:checks[id+'At'];
   const time=typeof at==='string'?Date.parse(at):NaN;
   const valid=Number.isFinite(time)&&time<=Date.now()+60000;
   const status=timed?(valid?(id==='urc'&&checks.urcPartial?'partial':'source'):null):checks[id];
   let label='Unverified';
   if(!online)label='Offline';
   else if(!feed)label='Checking…';
   else if(feed.status==='saved')label=valid?'Saved':'Unverified';
   else if(status==='unavailable')label='Unavailable';
   else if(status==='saved')label='Saved';
   else if(status==='partial')label='Partial';
   else if(status==='source'){
    if(valid)label='Checked';
    else if(!at)label='Response received';
   }
   set('#source-'+id,label+(valid?'\n'+irishTime.format(time):''));
  }
  note.textContent=online?'Checks use Irish time and may be hours apart between games. A check doesn’t guarantee live coverage. The club may have no match to report.':'Checks resume when you reconnect. Previous check times are shown in Irish time.';
 }
 function update(){
  const network=navigator.onLine;
  q('#connection-banner').hidden=network;
  const x=window.HubScoreState;
  updateSources(x,network);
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
  if(!confirm('Remove your saved stories, favourites, followed clubs, spoiler setting, theme, checklist and reminder preference from this browser?'))return;
  try{
   for(const name of Object.keys(localStorage)){
    if(['hub-saved-stories','hub-favourites-v1','hub-spoiler-free','hub-theme-v2','hub-reminder-v1','hub-checklist','mj-club','mj-division'].includes(name)||name.startsWith('mj-club-division-'))localStorage.removeItem(name);
   }
   location.reload();
  }catch{set('#reset-message','Couldn’t remove preferences. Check browser storage permissions.')}
 };
 for(const event of ['online','offline','hub-score-state','appinstalled'])window.addEventListener(event,update);
 window.addEventListener('hashchange',route);
 navigator.serviceWorker?.addEventListener('controllerchange',offlineStatus);
 update();route();
})();

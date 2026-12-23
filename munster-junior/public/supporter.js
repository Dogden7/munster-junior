(()=>{
 'use strict';
 const q=s=>document.querySelector(s);
 const key='hub-spoiler-free';
 function read(){try{return localStorage.getItem(key)==='1'}catch{return false}}
 let hidden=read();
 window.HubSpoilers={active:()=>hidden};
 function apply(value,persist){
  hidden=value;
  document.documentElement.classList.toggle('spoiler-free',hidden);
  q('#hide-scores').checked=hidden;
  q('#spoiler-banner').hidden=!hidden;
  if(persist){
   try{localStorage.setItem(key,hidden?'1':'0')}
   catch{q('#spoiler-banner span').textContent='Scores hidden for this visit'}
  }
  if(hidden&&q('#video-player').open)q('#video-close').click();
  if(q('#finder').open)q('#query').dispatchEvent(new Event('input'));
  window.dispatchEvent(new Event('hub-spoilers'));
 }
 apply(hidden,false);
 q('#hide-scores').onchange=e=>apply(e.target.checked,true);
 q('#reveal-scores').onclick=()=>apply(false,true);
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null)apply(read(),false)});
 const url=new URL('/season.ics',location.href);
 const field=q('#season-url');
 field.value=url.href;
 q('#subscribe-link').href='webcal://'+url.host+url.pathname;
 q('#copy-season').onclick=async()=>{
  try{
   await navigator.clipboard.writeText(field.value);
   q('#copy-feedback').textContent='Link copied. Paste it into your calendar’s subscription settings.';
  }catch{
   field.focus();field.select();
   q('#copy-feedback').textContent='Copy the selected link to subscribe.';
  }
 };
 q('#open-subscription').onclick=()=>{
  q('#subscribe-season').open=true;
  const focus=()=>{
   q('#subscribe-season summary').focus({preventScroll:true});
   q('#subscribe-season').scrollIntoView({block:'center'});
  };
  window.addEventListener('hashchange',()=>requestAnimationFrame(focus),{once:true});
 };
 window.addEventListener('hub-score-state',()=>{
  const state=window.HubScoreState?.monitor?.state;
  const banner=q('#coverage-warning');
  banner.hidden=state!=='delayed'||!navigator.onLine;
  if(!banner.hidden)banner.textContent='Munster score delayed. Check match coverage →';
  const label={tracking:'Following play',finished:'Match ended',scheduled:'Checking kick-off',
   delayed:'Awaiting a fresh score',idle:'Between matches'};
  q('#monitor-status').textContent=!navigator.onLine?'Offline':label[state]||'Awaiting check';
 });
})();

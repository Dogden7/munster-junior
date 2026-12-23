(()=>{
'use strict';
const q=s=>document.querySelector(s),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const labels={LIVE:'In play',NS:'Scheduled','1H':'First half','2H':'Second half',HT:'Half time',ET:'Extra time',BT:'Break',PT:'Penalties',FT:'Full time',AET:'After extra time',AW:'Awarded',POST:'Postponed',CANC:'Cancelled',INTR:'Interrupted',ABD:'Abandoned'};
const time=(d,opts)=>new Date(d).toLocaleString('en-IE',{timeZone:'Europe/Dublin',...opts});
let feed=null,filter='all',timer=null,busy=false;const historyKey='hub-final-history-v1';let history=[];try{const h=JSON.parse(localStorage.getItem(historyKey));if(Array.isArray(h))history=h.filter(g=>g&&g.final&&g.isMunster&&Number.isFinite(g.homeScore)&&Number.isFinite(g.awayScore)&&Number.isFinite(Date.parse(g.date))).slice(-100)}catch{}
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'});
const clock=d=>time(d,{hour:'2-digit',minute:'2-digit',hour12:false});
const waiting=g=>g.status==='NS'&&g.timeKnown!==false&&Date.parse(g.date)<=Date.now();
const cacheKey='hub-today-scores-v1';
const validGame=g=>g&&typeof g.title==='string'&&typeof g.home==='string'&&typeof g.away==='string'&&
 ['urc','europe'].includes(g.competition)&&Number.isFinite(Date.parse(g.date))&&typeof g.status==='string';
const valid=x=>x&&Array.isArray(x.games)&&x.games.every(validGame)&&typeof x.status==='string'&&
 (!x.history||Array.isArray(x.history)&&x.history.every(validGame));
const offline=x=>({...x,status:'saved',pollAfter:60,standings:{},games:x.games.map(g=>({...g,feedStatus:'saved'})),
 history:(x.history||[]).map(g=>({...g,feedStatus:'saved'}))});
function savedBoard(){
 try{
  const x=JSON.parse(localStorage.getItem(cacheKey));
  if(valid(x)&&x.day===today()&&x.games.length)return offline(x);
 }catch{}
}
function sourceLabel(){
 if(!navigator.onLine)return feed?.games.length?'Offline · Showing saved scores':'Offline · Waiting for a connection';
 if(!feed)return 'Checking scores…';
 if(feed.status==='permission-required'||feed.status==='not-configured')return 'Live coverage unavailable. See the official scoreboards below.';
 if(feed.status==='unavailable')return 'Scores unavailable · Retrying in a minute';
 const checked=Number.isFinite(Date.parse(feed.checkedAt))?clock(feed.checkedAt):'';
 if(feed.status==='saved')return 'Updates paused'+(checked?' · Last check '+checked:'')+' · Retrying';
 const partial=feed.status==='partial';
 const gap=partial&&feed.competitionStatus?.[filter]!=='source'?' · Limited coverage':'';
 return (feed.source||'Score feed')+(checked?' · Checked '+checked:'')+gap;
}
function liveRow(g){
 const active=window.HubScoreFreshness.live(g),a=el('a',null,'live-row');
 a.href=window.HubMatch.href({...g,provider:true});
 if(active||g.final)a.href+='&tab=stats';
 a.classList.toggle('is-playing',active);
 a.classList.toggle('is-munster',!!g.isMunster);
 const sides=el('div',null,'score-sides'),state=el('div',null,'score-state');
 for(const [team,score] of [[g.home,g.homeScore],[g.away,g.awayScore]]){
  const row=el('div',null,'live-team');
  row.append(window.MunsterCrests.badge(team),el('strong',window.MunsterCrests.resolve(team)?.name||team));
  if(g.status!=='NS'&&Number.isInteger(score))row.append(el('b',score));
  sides.append(row);
 }
 const phase=labels[g.status]||'Status unavailable';
 if(g.status==='NS'){
  const kick=g.timeKnown===false?'Kick-off TBC':clock(g.date);
  state.append(el('strong',kick),el('small',waiting(g)?'Awaiting score':g.feedStatus==='saved'?'Saved':g.timeKnown===false?'':'Kick-off'));
 }else if(active){
  const minute=g.minute!=null&&g.status!=='HT'?' · '+g.minute+'′':'';
  state.append(el('strong','Live'+minute,'score-on'),el('small',phase));
 }else if(g.live){
  state.append(el('strong','Last score'),el('small',g.asOf?clock(g.asOf):'Saved'));
 }else{
  state.append(el('strong',phase),el('small',g.feedStatus==='saved'?'Saved':''));
 }
 a.append(sides,state,el('span','›','score-chevron'));
 return a;
}
function fillBoard(items){
 const root=q('#live-board');
 root.replaceChildren();
 const date=el('div',time(Date.now(),{weekday:'long',day:'numeric',month:'long'})+' · Irish time','score-date');
 const status=el('p',sourceLabel(),'score-health');
 status.classList.toggle('delayed',!navigator.onLine||!['source','partial'].includes(feed?.status));
 root.append(date,status);
 if(!feed)return;
 const priority=g=>g.isMunster?0:g.live?1:g.status==='NS'?2:3;
 const groups=new Map();
 for(const g of [...items].sort((a,b)=>priority(a)-priority(b)||Date.parse(a.date)-Date.parse(b.date))){
  if(!groups.has(g.competition))groups.set(g.competition,[]);
  groups.get(g.competition).push(g);
 }
 for(const [comp,rows] of groups){
  const section=el('section',null,'score-group');
  const title=el('h3',comp==='urc'?'United Rugby Championship':'Champions Cup');
  const count=rows.filter(window.HubScoreFreshness.live).length;
  if(count)title.append(el('span',count+' live'));
  section.append(title,...rows.map(liveRow));root.append(section);
 }
 if(!items.length&&['source','partial'].includes(feed.status)){
  const limited=feed.status==='partial'&&feed.competitionStatus?.[filter]!=='source';
  root.append(el('p',limited?'No verified scores for this selection yet.':'No matches listed for today.','score-empty'));
 }
 const links=el('div',null,'season-links');
 for(const [title,url] of [['URC scores','https://stats.unitedrugby.com/match-centre/2026-27/'],['Champions Cup scores','https://www.epcrugby.com/champions-cup/matches']]){
  const a=el('a',title,'link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
 }
 root.append(links);
}
function render(){
 feed=window.HubScoreFreshness.qualify(feed);
 window.HubScoreState=feed?{status:feed.status,source:feed.source,checkedAt:feed.checkedAt,
  checks:feed.checks,monitor:feed.status==='saved'&&feed.monitor?.state==='tracking'?{state:'delayed'}:feed.monitor}:null;
 window.dispatchEvent(new Event('hub-score-state'));
 const games=feed?.games||[];
 fillBoard(games.filter(g=>filter==='all'||g.competition===filter));
 window.HubLiveTables=feed?.standings||{};
 const current=games.map(g=>({...g,provider:true,scheduleObservation:false,timeKnown:g.timeKnown!==false,source:g.source||feed.source||'API-Sports',feedStatus:feed.status==='saved'?'saved':g.feedStatus||feed.status,asOf:g.asOf||feed.checkedAt}));
 // Home joins these observations to its calendar by fixture identity.
 window.HubMatchday=current.filter(g=>g.isMunster);
 const merged=new Map(history.map(g=>[window.HubMatch.identity(g),{...g,feedStatus:'saved',live:false}]));for(const g of (feed?.history||[]))if(g.final&&g.isMunster&&Number.isFinite(g.homeScore)&&Number.isFinite(g.awayScore)){const id=window.HubMatch.identity(g);merged.set(id,window.HubMatchRecords.merge(merged.get(id),g))}for(const g of current.filter(g=>g.feedStatus==='source')){const id=window.HubMatch.identity(g);if(window.HubMatchRecords.final(g)&&g.isMunster)merged.set(id,window.HubMatchRecords.merge(merged.get(id),g));else if(window.HubMatchRecords.changed(g)&&!window.HubMatchRecords.final(window.HubMatchRecords.merge(merged.get(id),g)))merged.delete(id)}
 history=[...merged.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(-100);try{localStorage.setItem(historyKey,JSON.stringify(history))}catch{}window.HubLiveResults=history;window.HubMatch.registerProvider([...history,...current]);window.dispatchEvent(new Event('hub-live-tables'));window.dispatchEvent(new Event('hub-form-ready'));
}
function controls(){
 for(const b of document.querySelectorAll('[data-score-refresh]')){
  b.disabled=busy;
  b.setAttribute('aria-busy',String(busy));
  b.querySelector('span').textContent=busy?'Checking…':'Refresh';
 }
 window.dispatchEvent(new Event('hub-score-state'));
}
window.HubScoreButton=()=>{
 const b=q('#score-refresh').cloneNode(true);
 b.removeAttribute('id');
 return b;
};
let loadedDay=today(),controller,rerun=false;
function save(){
 if(feed.day!==today())return;
 try{
  if(feed.games.length)localStorage.setItem(cacheKey,JSON.stringify({day:feed.day,source:feed.source,
   checkedAt:feed.checkedAt,status:'saved',games:feed.games.slice(0,40)}));
  else if(feed.status==='source')localStorage.removeItem(cacheKey);
 }catch{}
}
function disconnected(){
 if(loadedDay!==today()){feed=null;loadedDay=today()}
 feed=feed?.games.length?offline(feed):savedBoard()||{status:'unavailable',games:[],standings:{},pollAfter:60};
 render();
}
async function refresh(){
 if(busy)return;
 clearTimeout(timer);
 if(!navigator.onLine){disconnected();return}
 busy=true;
 if(loadedDay!==today()){feed=null;loadedDay=today();render()}
 controls();
 controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),16000);
 try{
  const r=await fetch('/api/live-rugby',{signal:controller.signal,cache:'no-store'});
  if(!r.ok)throw Error();
  const v=await r.json();
  if(!valid(v)||controller.signal.aborted||!navigator.onLine)throw Error();
  if(v.status==='unavailable'&&!v.games.length&&feed?.games.length){
   feed=offline(feed);
   feed.history=v.history||[];
   feed.checks=v.checks;
   feed.monitor=v.monitor;
  }else feed=window.HubScoreFreshness.qualify(v);
  save();
 }catch{
  feed=feed?.games.length?offline(feed):savedBoard()||{status:'unavailable',games:[],standings:{},pollAfter:60};
 }finally{
  clearTimeout(timeout);
  busy=false;
  controller=null;
  render();
  controls();
  const fast=feed.games.some(g=>g.live||waiting(g))||['saved','partial','unavailable'].includes(feed.status);
  const seconds=Math.max(15,Math.min(fast?60:600,feed.pollAfter||300));
  timer=setTimeout(()=>{if(!document.hidden)refresh()},rerun?0:seconds*1000);
  rerun=false;
 }
}
function resume(){
 if(document.hidden)return;
 if(busy){rerun=true;return}
 refresh();
}
document.querySelectorAll('[data-comp]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.comp;render()}));
filter=q('[data-comp][aria-pressed=true]')?.dataset.comp||'all';
q('#refresh').addEventListener('click',refresh);
document.addEventListener('click',e=>{if(e.target.closest('[data-score-refresh]'))refresh()});
document.addEventListener('visibilitychange',resume);
window.addEventListener('online',resume);
window.addEventListener('offline',()=>{controller?.abort();clearTimeout(timer);disconnected();controls()});
window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
setInterval(()=>{
 if(document.hidden)return;
 if(loadedDay!==today()){resume();return}
 if(!feed)return;
 const checked=window.HubScoreFreshness.qualify(feed);
 if(checked.status!==feed.status||checked.games.some((g,i)=>g.feedStatus!==feed.games[i].feedStatus))render();
},15000);
feed=savedBoard();
if(feed)render();
refresh();
})();

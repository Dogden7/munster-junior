(()=>{
'use strict';
const q=s=>document.querySelector(s);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const external=(label,url)=>{
 const a=el('a',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
};
const key='hub-favourites-v1';
const read=()=>{try{const x=JSON.parse(localStorage.getItem(key));if(Array.isArray(x))return new Set(x.filter(k=>typeof k==='string'&&k.length<150))}catch{}return new Set()};
const identity=p=>p.group+'|'+p.name;
const date=s=>new Date(s).toLocaleDateString('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',year:'numeric'});
const groups={men:'Senior men',women:'Senior women',academy:'Academy'};
let favourites=read(),reports=[],saved=false;
const list=el('section',null,'follow-panel');list.id='my-players';
q('[data-page="teams"] .pagehead').after(list);
const news=el('details',null,'follow-panel squad-updates');
q('#news-feed').before(news);
const team=el('details',null,'follow-panel squad-updates');
list.after(team);
const playerURL=(name,group='men')=>'#player?'+new URLSearchParams({name,team:group});
function recentUpdate(name){
 const report=reports.find(r=>r.updates?.length)||reports[0];
 const update=report?.updates.find(item=>item.names.includes(name));
 return update&&update.status+' · '+date(report.published);
}
function showList(){
 const followed=(window.HubPlayers||[]).filter(p=>favourites.has(identity(p)));
 const heading=el('h2','My players');
 heading.append(el('span',String(followed.length)));
 list.replaceChildren(heading);
 if(!followed.length)list.append(el('p','Open a player profile and tap the star to follow them here.'));
 for(const p of followed){
  const row=el('a',null,'follow-row');row.href=playerURL(p.name,p.group);
  const text=el('span');text.append(el('strong',p.name),el('small',[groups[p.group],p.position].filter(Boolean).join(' · ')));
  if(p.group==='men'){
   const latest=window.HubTeamData.selected(p.name)[0];
   if(latest)text.append(el('small','Selected · '+date(latest.match.date)+' · No. '+latest.number));
   const update=recentUpdate(p.name);
   if(update)text.append(el('small',update));
  }
  row.append(window.HubTeamData.avatar(p.name),text,el('span','›'));
  list.append(row);
 }
}
function profile(){
 const root=q('#player-detail'),name=root.querySelector('h2')?.textContent;
 if(!name||!location.hash.startsWith('#player?')||q('#follow-player'))return;
 const params=new URLSearchParams(location.hash.split('?')[1]);
 const group=params.get('team')||'men';
 const player=(window.HubPlayers||[]).find(p=>p.group===group&&p.name===name);
 if(!player)return;
 const id=identity(player);
 const button=el('button');button.type='button';button.id='follow-player';
 const note=el('small');note.setAttribute('role','status');
 const mark=()=>{
  button.setAttribute('aria-pressed',String(favourites.has(id)));
  button.textContent=favourites.has(id)?'★ Following':'☆ Follow player';
 };
 mark();
 button.onclick=()=>{
  if(favourites.has(id))favourites.delete(id);else favourites.add(id);
  mark();showList();
  try{
   localStorage.setItem(key,JSON.stringify([...favourites]));
   note.textContent=favourites.has(id)?'Saved in My players on this device.':'Removed from My players.';
  }catch{note.textContent='Device storage is unavailable. This choice lasts until reload.'}
 };
 const box=el('div',null,'follow-action');box.append(button,note);
 root.querySelector('h2').after(box);
}
function updatePanel(panel){
 const report=reports.find(r=>r.updates?.length)||reports[0];
 const title=el('summary','Injury & squad updates');
 if(report)title.append(el('small',(saved||report.saved?'Saved · ':'Munster Rugby · ')+date(report.published)));
 panel.replaceChildren(title);
 if(report?.updates.length){
  panel.append(el('p','Senior men · As reported on '+date(report.published)+'. Check the latest team sheet for selection.'));
  for(const item of report.updates){
   const row=el('div',null,'follow-status'),names=el('strong');
   for(const name of item.names){
    const link=el('a',name);link.href=playerURL(name);
    if(names.childNodes.length)names.append(', ');
    names.append(link);
   }
   row.append(names,el('small',item.status));panel.append(row);
  }
 }else panel.append(el('p','Check the club’s latest report for availability and injury news.'));
 panel.append(external(report?'Read the club update':'Munster Rugby news',report?.url||'https://www.munsterrugby.ie/news'));
}
const streams={'tg4':'https://www.tg4.ie/en/player/discover','premier sports':'https://premiersportsireland.com/','rté':'https://www.rte.ie/player/onnow','urc tv':'https://www.urc.tv/','epcr tv':'https://epcrugby.tv/'};
function watch(home){
 const root=q(home?'#next-match':'#match-detail');
 const anchor=home?root.querySelector('.match-actions a'):root.querySelector('.match-utility');
 if(!anchor||root.querySelector('.watch-box'))return;
 const id=new URLSearchParams((home?anchor.hash:location.hash).split('?')[1]).get('id');
 const game=window.HubMatch.records().find(f=>window.HubMatch.identity(f)===id);
 if(!game||window.HubMatchRecords.changed(game)||window.HubMatchRecords.final(game))return;
 if(!game.live&&!window.HubMatchRecords.upcoming(game)&&Date.now()-Date.parse(game.date)>3*3600000)return;
 const report=reports.find(r=>r.channels.length&&r.fixture&&window.HubMatch.identity(r.fixture)===id);
 if(home&&!report)return;
 const box=el('div',null,'watch-box');
 if(home){
  const link=el('a','Watch · '+report.channels.join(' / ')+' →');
  link.href=anchor.hash;box.append(link);root.append(box);return;
 }
 box.append(el('h3','Where to watch'));
 if(report){
  const links=el('div',null,'watch-links');
  for(const name of report.channels){
   const base=Object.keys(streams).find(channel=>name.toLowerCase().startsWith(channel));
   links.append(base?external(name,streams[base]):el('span',name));
  }
  box.append(links,el('p','Availability varies by region. A subscription may be required.'));
  box.append(external((saved||report.saved?'Saved · ':'')+'Munster Rugby · '+date(report.published),report.url));
 }else{
  box.append(el('p','No verified broadcast listed for this match yet.'));
  box.append(game.competition==='europe'?external('Champions Cup TV guide','https://www.epcrugby.com/champions-cup/where-to-watch-the-investec-champions-cup'):external('Check URC TV','https://www.urc.tv/'));
 }
 anchor.after(box);
}
const observer=new MutationObserver(render);
function render(){
 observer.disconnect();
 try{
  showList();profile();
  team.hidden=q('#squad-team').value!=='men';
  news.hidden=q('#news-saved').getAttribute('aria-pressed')==='true';
  watch(true);watch(false);
 }finally{
  for(const id of ['#player-detail','#squad-list','#next-match','#match-detail','#news-feed'])observer.observe(q(id),{childList:true});
 }
}
window.addEventListener('storage',event=>{
 if(event.key!==key&&event.key!==null)return;
 favourites=read();q('.follow-action')?.remove();render();
});
let busy=false;
async function refresh(){
 if(busy||!navigator.onLine)return;
 busy=true;
 try{
  const response=await fetch('/api/follow',{cache:'no-store',signal:AbortSignal.timeout(26000)});
  if(!response.ok)throw Error();
  const data=await response.json();
  reports=data.items.filter(r=>/^https:\/\/www\.munsterrugby\.ie\/news\/[a-z\d-]+\/?$/i.test(r.url)&&Date.now()-Date.parse(r.published)<14*86400000);
  saved=data.status!=='source';
 }catch{saved=true}
 finally{
  busy=false;
  updatePanel(news);updatePanel(team);
  document.querySelectorAll('.watch-box').forEach(n=>n.remove());
  render();
 }
}
window.addEventListener('online',refresh);
q('#refresh').addEventListener('click',refresh);
setInterval(()=>{if(!document.hidden)refresh()},900000);
updatePanel(news);updatePanel(team);render();refresh();
})();

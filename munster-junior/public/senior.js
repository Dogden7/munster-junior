(()=>{
'use strict';
const logo=document.querySelector('#brand-crest');if(logo)logo.replaceWith(window.MunsterCrests.badge('Munster'));
const q=s=>document.querySelector(s),node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const load=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const store=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const compName={urc:'United Rugby Championship',europe:'Champions Cup'};
const validFeed=f=>f&&Array.isArray(f.items);
let senior=load('hub-senior-v4',{}),filter='all',newsMode='latest',busy=false;
const published=JSON.parse(q('#published')?.textContent||'{}');
// The last confirmed result is available before the network refresh. A newer
// observation or correction in the match registry still takes precedence.
const confirmedResults=(published.confirmedResults||[]).filter(f=>Date.parse(f.asOf)<=Date.now()&&window.HubMatchRecords.final(f));
if(confirmedResults.length)window.HubMatch.register(confirmedResults);
for(const [key,feed] of Object.entries(published)){
 if(!validFeed(feed))continue;
 if(!validFeed(senior[key])||!senior[key].items.length||Date.parse(senior[key].checkedAt)<Date.parse(feed.checkedAt))senior[key]=feed;
}
function markSaved(f){return {...f,status:'saved',items:f.items.map(x=>({...x,feedStatus:x.feedStatus==='published-schedule'?'published-schedule':'saved',live:false}))}}
for(const k of ['urc','europe','news'])if(validFeed(senior[k])&&['source','partial'].includes(senior[k].status))senior[k]=markSaved(senior[k]);
const dt=(date,opts)=>new Date(date).toLocaleString('en-IE',{timeZone:'Europe/Dublin',...opts});
const status=f=>!validFeed(f)?'Not yet loaded':f.status==='source'?'Source checked '+dt(f.checkedAt,{dateStyle:'medium',timeStyle:'short'}):f.status==='partial'?'Partly refreshed · some fixtures use published dates · '+dt(f.checkedAt,{dateStyle:'medium',timeStyle:'short'}):f.status==='saved'?'Saved from '+dt(f.checkedAt,{dateStyle:'medium',timeStyle:'short'}):f.status==='published-news'?'Selected headlines · '+dt(f.checkedAt,{dateStyle:'medium'}):f.status==='published-schedule'?'Published schedule · '+dt(f.checkedAt,{dateStyle:'medium'})+' · check for changes':'Source unavailable';
const fixtures=()=>['urc','europe'].flatMap(k=>validFeed(senior[k])?senior[k].items.filter(x=>x.title&&Number.isFinite(Date.parse(x.date))).map(x=>({...x,feedStatus:senior[k].status==='saved'&&x.feedStatus!=='published-schedule'?'saved':x.feedStatus||senior[k].status})):[]).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
function fixtureTime(f){return dt(f.date,{weekday:'short',day:'numeric',month:'short',year:'numeric'})+(f.timeKnown?' · '+dt(f.date,{hour:'2-digit',minute:'2-digit',hour12:false})+' Ireland time':f.publishedTime?' · '+f.publishedTime+' (timezone not supplied)':' · Time to be confirmed')}
function teamSides(f){const opp=window.MunsterCrests.opponent(f),mun=window.MunsterCrests.resolve('Munster'),first=String(f.home||f.title.split(/\s+(?:v\.?|vs\.?|versus|@|at|–|—)\s+/i)[0]);return window.MunsterCrests.resolve(first)?.name==='Munster'?[mun,opp]:[opp,mun]}
function formDots(team,before=Date.now()){const n=node('span',null,'form-dots');n.dataset.team=team;const rows=window.HubForm?.(team,before)||[],label=team+' · last '+rows.length+' recorded matches, oldest first';n.title=rows.length?label:'Form unavailable';n.setAttribute('aria-label',n.title);for(let i=rows.length;i<3;i++){const d=node('span','–','form-unknown');d.title='No verified result';d.setAttribute('aria-label','No verified result');n.append(d)}for(const f of rows){const d=node('span',f.result,'form-'+f.result);d.title=f.title;d.setAttribute('aria-label',f.title);n.append(d)}return n}
function opponentCrest(f,large=false){return window.MunsterCrests.badge(window.MunsterCrests.opponent(f),large)}
let selectedFixture=null;
const matchId=f=>window.HubMatch.identity(f);
const localDay=d=>dt(d,{year:'numeric',month:'numeric',day:'numeric'});
function homeMatches(){
 const now=Date.now(),today=localDay(now),matches=new Map();
 // Keep the advertised fixture in place while waiting for the first score.
 // A clock passing kick-off alone cannot establish that play has started.
 for(const row of [...fixtures(),...(window.HubMatchday||[])]){
  const game=window.HubMatch.get(row);
  if(window.HubMatchRecords.final(game))continue;
  const todayGame=localDay(game.date)===today;
  if(window.HubMatchRecords.changed(game)){
   if(!todayGame)continue;
  }else if(game.live){
   if(!todayGame&&game.feedStatus!=='source')continue;
  }else if(!window.HubMatchRecords.upcoming(game,now)){
   const sinceKickoff=now-Date.parse(game.date);
   if(!todayGame||(game.timeKnown&&sinceKickoff>=3*3600000))continue;
  }
  matches.set(matchId(game),game);
 }
 return [...matches.values()].sort((a,b)=>Number(!!b.live)-Number(!!a.live)||Date.parse(a.date)-Date.parse(b.date));
}
function selectedIndex(list){
 return Math.max(0,list.findIndex(game=>matchId(game)===selectedFixture));
}
function moveFixture(step){
 const list=homeMatches(),next=list[selectedIndex(list)+step];
 if(next){selectedFixture=matchId(next);renderNext()}
}
q('#earlier').onclick=()=>moveFixture(-1);
q('#later').onclick=()=>moveFixture(1);
function countdown(f){
 if(!f.timeKnown||!window.HubMatchRecords.upcoming(f))return '';
 const minutes=Math.ceil((Date.parse(f.date)-Date.now())/60000);
 if(minutes<=0||minutes>1440)return '';
 const hours=Math.floor(minutes/60),rest=minutes%60;
 return 'In '+[hours?hours+'h':'',rest?rest+'m':''].filter(Boolean).join(' ');
}
function renderReminder(list){
 const game=list.find(f=>window.HubMatchRecords.upcoming(f));
 const match=q('#reminder-match'),add=q('#reminder-add'),info=q('#reminder-info');
 match.hidden=!game;
 add.hidden=true;
 add.removeAttribute('href');
 info.textContent='Calendar reminders work independently of phone alerts. Check for fixture changes after saving.';
 if(!game)return;
 const link=q('#reminder-fixture');
 link.href=window.HubMatch.href(game);
 q('#reminder-title').textContent=game.title;
 const kick=game.timeKnown?dt(game.date,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})+' Irish time':fixtureTime(game);
 q('#reminder-time').textContent=[kick,countdown(game)].filter(Boolean).join(' · ');
 const badges=q('#reminder-badges');
 if(badges.dataset.id!==matchId(game)){
  badges.dataset.id=matchId(game);
  badges.replaceChildren(...teamSides(game).map(team=>window.MunsterCrests.badge(team)));
 }
 if(!game.timeKnown){info.textContent='Kick-off time is still to be confirmed. Open the match to save the date without an alarm.';return}
 if(!navigator.onLine){info.textContent='Reconnect to add this match to your calendar.';return}
 const lead=Number(q('#reminder-choice').value)||0;
 if(Date.parse(game.date)-Date.now()<=lead*60000){
  info.textContent='That reminder time has passed. Choose a shorter lead time or no reminder.';return;
 }
 add.href=window.HubMatch.calendarHref(game);
 add.hidden=false;
}
const refreshReminder=()=>renderReminder(homeMatches());
q('#reminder-choice').addEventListener('change',refreshReminder);
for(const event of ['online','offline','hashchange'])window.addEventListener(event,()=>{
 if(location.hash==='#notifications')refreshReminder();
});
function renderNext(){
 const target=q('#next-match'),list=homeMatches();
 renderReminder(list);
 q('#form-strip').replaceChildren(formDots('Munster'));
 const index=selectedIndex(list),f=list[index];
 if(!index)selectedFixture=null;
 miniFixtures(list.filter(game=>game!==f&&window.HubMatchRecords.upcoming(game)));
 q('.browse').hidden=list.length<2;
 q('#earlier').disabled=!index;
 q('#later').disabled=index>=list.length-1;
 const label=q('#fixture-label');
 label.classList.remove('on-air');
 label.textContent=index?'Upcoming match':'Next match';
 target.replaceChildren();if(!f){if(busy){target.append(node('h2','Checking fixtures…'));return}target.append(node('h2','No upcoming fixture available'),node('p','Check the official match centre for the current schedule.','muted'));return}
 const changed=window.HubMatchRecords.changed(f);
 const playing=!!f.live&&!changed,active=playing&&window.HubScoreFreshness.live(f);
 const today=localDay(f.date)===localDay(Date.now());
 const waiting=!changed&&!playing&&f.timeKnown&&Date.parse(f.date)<=Date.now();
 if(changed)label.textContent=window.HubMatchRecords.label(f);
 else if(playing)label.textContent=active?'Live':'Last score';
 else if(today)label.textContent=countdown(f)||'Match today';
 if(active)label.classList.add('on-air');
 target.dataset.ground=window.MatchNotes.ground(f);
 const title=(compName[f.competition]||'Senior rugby')+(f.round?' · Round '+f.round:'');
 const competition=node('span',title,'pill');
 const hero=node('div',null,'match-hero'),when=node('div',null,'match-when');
 const kick=f.timeKnown?dt(f.date,{hour:'2-digit',minute:'2-digit',hour12:false}):'TBC';
 const day=dt(f.date,{weekday:'short',day:'numeric',month:'short'});
 if(playing||changed){
  const phase={HT:'Half time',ET:'Extra time',BT:'Break',PT:'Penalties','1H':'First half','2H':'Second half'}[f.status];
  const clock=changed?day:!active?'Last recorded':phase||'In play';
  if(Number.isInteger(f.homeScore))when.dataset.score='true';
  const score=Number.isInteger(f.homeScore)&&Number.isInteger(f.awayScore)?f.homeScore+'–'+f.awayScore:'VS';
  const minute=active&&f.minute!=null&&f.status!=='HT'?f.minute+'′':'';
  when.append(node('small',clock),node('b',score),node('small',minute));
 }else{
  when.append(node('small',day),node('b',kick),node('small',waiting?'Awaiting score':f.timeKnown?'Irish time':f.publishedTime?'Timezone TBC':'Kick-off'));
 }
 function side(team){
  const n=node('div',null,'match-side');
  n.append(window.MunsterCrests.badge(team,true),node('strong',team.name));
  return n;
 }
 const [home,away]=teamSides(f);
 hero.append(side(home),when,side(away));
 const actions=node('div',null,'match-actions'),centre=node('a','Match centre');
 centre.href=window.HubMatch.href(f);
 actions.append(centre);
 const sides=[home.name,away.name];
 if(!changed&&window.HubTeamData.lookup(f,sides)){
  const teams=node('a','Lineups','home-lineups');
  teams.href=centre.getAttribute('href')+'&lineup=teams';
  actions.append(teams);
 }else if(!changed&&window.HubMatchRecords.upcoming(f)){
  const alerts=node('a','Match alerts','home-alerts');
  alerts.href='#notifications';
  actions.append(alerts);
 }
 const info=node('details',null,'fixture-info');
 const source=f.source||'Score provider';
 const checked=f.feedStatus==='source'?'Checked':'Saved';
 const latest=f.asOf?dt(f.asOf,{hour:'2-digit',minute:'2-digit'}):'';
 const hint=playing||changed?source+' · '+(active?'Updated':checked)+' '+latest:'Schedule details';
 const timestamp=f.asOf?dt(f.asOf,{dateStyle:'medium',timeStyle:'short'}):'time unavailable';
 const details=f.provider?source+' · '+checked+' '+timestamp:status(senior[f.competition]);
 info.append(node('summary',hint),node('p',details));
 target.append(competition,hero,node('p',f.venue||'Venue to be confirmed','match-venue'),actions);
 if((playing||waiting)&&window.HubScoreButton){
  const sync=node('div',null,'match-sync');
  sync.append(node('span',playing?hint:'Waiting for match coverage'),window.HubScoreButton());
  target.append(sync);
 }else target.append(info);
}
function miniFixtures(games){
 const box=q('#schedule-mini');
 box.replaceChildren();
 const next=games.slice(0,3);
 box.hidden=!next.length;
 if(!next.length)return;
 const head=node('div',null,'heading'),all=node('a','All fixtures →');
 all.href='#matches?view=fixtures&comp=all';
 head.append(node('h2','Coming up'),all);
 box.append(head);
 for(const game of next){
  const row=node('a',null,'mini-game'),opponent=window.MunsterCrests.opponent(game);
  row.href=window.HubMatch.href(game);
  const title=node('div'),date=node('div');
  title.append(node('strong',opponent.name),node('small',teamSides(game)[0].name==='Munster'?'Home':'Away'));
  date.append(node('strong',dt(game.date,{weekday:'short',day:'numeric',month:'short'})),node('small',game.timeKnown?dt(game.date,{hour:'2-digit',minute:'2-digit',hour12:false}):'TBC'));
  row.append(window.MunsterCrests.badge(opponent),title,date);
  box.append(row);
 }
}
let swipe;
q('#next-match').addEventListener('touchstart',e=>{swipe=e.touches.length===1?e.touches[0]:null},{passive:true});
q('#next-match').addEventListener('touchend',e=>{
 if(!swipe)return;
 const end=e.changedTouches[0],x=end.clientX-swipe.clientX,y=end.clientY-swipe.clientY;
 if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.5)moveFixture(x<0?1:-1);
 swipe=null;
},{passive:true});
function renderFixtures(){const target=q('#fixtures');target.replaceChildren();if(filter==='women')return;q('#fixture-status').textContent=['urc','europe'].filter(k=>filter==='all'||filter===k).map(k=>(compName[k]||k)+': '+status(senior[k])).join(' | ');
const past=q('#fixture-period').value==='past';let items=[...new Map(fixtures().map(x=>{const f=window.HubMatch.get(x);return [window.HubMatch.identity(f),f]})).values()].filter(x=>(filter==='all'||x.competition===filter)&&(past?Date.parse(x.date)<=Date.now()||window.HubMatchRecords.final(x):Date.parse(x.date)>Date.now()&&!window.HubMatchRecords.final(x)));if(past)items.reverse();
if(!items.length){target.append(node('p','No fixtures available for this selection.','muted'));return}
if(past)target.append(node('p','Past calendar entries. Confirmed scores are available in the Results tab.','feedstatus'));
for(const f of items){
 const row=node('a',null,'matchcard'),date=node('div',null,'datebox'),meta=node('div');
 const teams=teamSides(f),state=window.HubMatchRecords.label(f);
 const time=f.timeKnown?dt(f.date,{hour:'2-digit',minute:'2-digit',hour12:false}):'TBC';
 date.append(node('span',dt(f.date,{weekday:'short'})),node('b',dt(f.date,{day:'2-digit'})),node('span',dt(f.date,{month:'short'})));
 const header=node('div',null,'game-meta');
 const tag=(f.competition==='urc'?'URC':compName[f.competition]||'Senior')+(f.round?' · R'+f.round:'');
 header.append(node('span',tag,'tag'),node('span',teams[0].name==='Munster'?'Home':'Away','game-side'));
 const sides=node('div',null,'fixture-sides');
 for(const t of teams){
  const line=node('div',null,'fixture-team');
  line.append(window.MunsterCrests.badge(t),node('strong',t.name),formDots(t.name,Math.min(Date.now(),Date.parse(f.date))));
  sides.append(line);
 }
 meta.append(header,sides,node('small',f.venue||'Venue TBC'));
 if(!f.timeKnown&&f.publishedTime)meta.append(node('small',f.publishedTime+' (timezone unconfirmed)'));
 if(state)meta.append(node('small',state+(window.HubMatchRecords.final(f)?' · '+f.homeScore+'–'+f.awayScore:''),'tag'));
 const kickoff=node('strong',time,'fixture-kickoff');
 kickoff.title=fixtureTime(f);
 date.append(kickoff);
 row.href=window.HubMatch.href(f);
 row.append(date,meta);
 target.append(row);
}
}
function savedStories(){const x=load('hub-saved-stories',{});return x&&typeof x==='object'?x:{}}
function articleOK(x){try{return x.title&&Number.isFinite(Date.parse(x.date))&&new URL(x.url).protocol==='https:'&&['www.munsterrugby.ie','munsterrugby.ie'].includes(new URL(x.url).hostname)}catch{return false}}
function renderArticles(target,articles,allowSave){target.replaceChildren();if(!articles.length){target.append(node('p',target.id==='saved-articles'||allowSave&&newsMode==='saved'?'Save a story in News to read it later.':'No news available. Open the official Munster news website.','muted'));if(target.id!=='saved-articles'&&(newsMode!=='saved'||!allowSave)){const a=node('a','Official Munster news','link');a.href='https://www.munsterrugby.ie/news';a.target='_blank';a.rel='noopener noreferrer';target.append(a)}return}
const saved=savedStories();for(const a of articles.filter(articleOK)){const lead=(target.id==='news-feed'&&newsMode==='latest')&&target.children.length===0;const row=node('article',null,'newsitem'+(lead?' news-lead':'')),link=node('a');if(a.image){try{const u=new URL(a.image);if(u.protocol==='https:'&&['www.munsterrugby.ie','munsterrugby.ie','cdn.munsterrugby.ie'].includes(u.hostname)){const img=node('img',null,'article-photo');img.src=u.href;img.alt='';img.loading=target.id==='home-news'?'eager':'lazy';img.addEventListener('error',()=>img.remove(),{once:true});link.append(img)}}catch{}}link.href=a.url;link.target='_blank';link.rel='noopener noreferrer';const copy=node('div',null,'article-copy');copy.append(node('small',(a.category?a.category+' · ':'')+dt(a.date,{day:'numeric',month:'short'})),node('strong',a.title.replace(/ \| /,' · ')));link.append(copy);row.append(link);if(allowSave){const b=node('button',saved[a.url]?'Saved ✓':'Save','save-news');b.setAttribute('aria-pressed',String(!!saved[a.url]));b.setAttribute('aria-label',(saved[a.url]?'Unsave ':'Save ')+a.title);b.onclick=()=>{const list=savedStories();if(list[a.url])delete list[a.url];else list[a.url]=a;store('hub-saved-stories',list);renderNews()};row.append(b)}target.append(row)}}
function renderNews(){const feed=validFeed(senior.news)?senior.news.items:[],latest=feed.filter(articleOK);window.HubHeadlines=latest;
 const saved=Object.values(savedStories()).filter(articleOK).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 renderArticles(q('#saved-articles'),saved,true);
 q('#saved-link').classList.toggle('has-saved',saved.length>0);
 renderArticles(q('#home-news'),latest.slice(0,4),true);q('#home-news').prepend(node('p',status(senior.news),'feedstatus'));renderArticles(q('#news-feed'),newsMode==='saved'?saved:latest,true);q('#news-feed').prepend(node('p',newsMode==='saved'?'Saved on this device':status(senior.news),'feedstatus'))}
function render(){window.HubTeamData.applyAnnouncements(senior.news?.teamSheets);window.HubMatch.register(fixtures());renderNext();renderFixtures();renderNews()}
async function refresh(){if(busy)return;busy=true;try{const r=await fetch('/api/senior',{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error();const next=await r.json();for(const k of ['urc','europe','news']){if(!validFeed(next[k]))continue;if(['source','partial'].includes(next[k].status)||!validFeed(senior[k])||senior[k].status!=='saved')senior[k]=next[k]}store('hub-senior-v4',senior)}catch{for(const k of ['urc','europe','news'])if(validFeed(senior[k])&&['source','partial'].includes(senior[k].status))senior[k]=markSaved(senior[k])}finally{busy=false;render()}}
q('#fixture-period').onchange=renderFixtures;
document.querySelectorAll('[data-comp]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.comp;renderFixtures()}));
for(const [id,mode] of [['news-latest','latest'],['news-saved','saved']])q('#'+id).onclick=()=>{newsMode=mode;q('#news-latest').setAttribute('aria-pressed',String(mode==='latest'));q('#news-saved').setAttribute('aria-pressed',String(mode==='saved'));renderNews()};
window.addEventListener('hub-form-ready',()=>{renderNext();renderFixtures()});q('#refresh').addEventListener('click',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});setInterval(()=>{if(!document.hidden)refresh()},300000);setInterval(()=>{if(!document.hidden)renderNext()},60000);render();refresh();
})();
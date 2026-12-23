'use strict';
const $=s=>document.querySelector(s),el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
function read(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
const root='https://www.munsterrugby.ie/',urc='https://stats.unitedrugby.com/',epcr='https://epcrugby.com/champions-cup/clubs/munster-rugby/';
const comps=[['all','Men’s fixtures & results','Official senior schedule',root+'fixture/list/14'],['urc','URC match centre','Fixtures and results',urc+'match-centre/2026-27/'],['urc','URC league table','Current standings',urc+'match-centre/table/'],['urc','Munster statistics','Team and player statistics',urc+'clubs/munster/stats/2026-27'],['europe','Champions Cup fixtures','European match schedule',epcr+'fixtures-results'],['women','Women’s fixtures & results','Official women’s rugby coverage',root+'fixture/list/185']];
function sources(id,rows){$('#'+id).replaceChildren(...rows.map(([title,desc,url])=>{const a=el('a',null,'source');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.append(el('span','OFFICIAL SOURCE','tag'),el('strong',title),el('small',desc),el('span','›','arrow'));return a}))}
function comp(filter){sources('competitions',comps.filter(r=>filter==='all'||(r[0]==='all'&&filter!=='women')||r[0]===filter).map(r=>r.slice(1)))}
document.querySelectorAll('[data-comp]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-comp]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));comp(b.dataset.comp)});comp('all');
sources('domestic-links',[['Domestic news','Community rugby and competitions',root+'domestic_news/'],['Women’s fixtures','Official fixtures and results',comps[5][3]]]);sources('team-links',[['European squad','Official Champions Cup player profiles',epcr+'squad'],['URC statistics','Munster performance data',comps[3][3]],['Men’s squad','Official player profiles',root+'squad/14'],['Women’s squad','Official player profiles',root+'teams/munster-women-senior-squad/']]);sources('news-links',[['Munster Rugby','Latest news and announcements',root+'news'],['Match reports','Official match reports',root+'category/match-reports/'],['Domestic news','Clubs and community',root+'domestic_news/']]);sources('fans',[['Tickets','Official ticket information',root+'tickets/'],['Matchday information','Travel, venues and event guidance',root+'category/matchday-information/']]);
const themeChoice=$('#theme-choice');function applyTheme(value){const theme=value==='dark'?'dark':'light';document.documentElement.dataset.theme=theme;themeChoice.value=theme;write('hub-theme-v2',theme);document.querySelector('meta[name="theme-color"]').content=theme==='dark'?'#111827':'#ffffff'}applyTheme(read('hub-theme-v2','light'));themeChoice.onchange=()=>applyTheme(themeChoice.value);document.querySelectorAll('[data-open-comp]').forEach(a=>a.addEventListener('click',()=>{document.querySelector('[data-comp="'+a.dataset.openComp+'"]').click();window.HubMatchView?.set('fixtures')}));
const pages=['home','matches','clubs','teams','news','media','more','match','player','saved','notifications','support'];
// Save a place in this tab's history, never a permanent saved match.
let openingDetail;
const backLinks={
 match:[$('#match-back'),'#matches','All matches'],
 notifications:[$('#alert-page > a'),'#more','More'],
 support:[$('#support > a'),'#more','More']
};
document.addEventListener('click',event=>{
 const link=event.target.closest('a[href^="#"]');
 if(!link||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 if(link.hash===location.hash){
  if(link.hasAttribute('data-nav'))window.scrollTo(0,0);
  return;
 }
 if(!Object.hasOwn(backLinks,link.hash.slice(1).split('?')[0])||link.id==='player-back'||link.dataset.returnLink)return;
 const page=document.querySelector('[data-page]:not([hidden])')?.dataset.page;
 const search=link.closest('#found');
 const view=$('[data-match-view][aria-pressed=true]')?.dataset.matchView;
 const title={home:'home',match:'match centre',support:'help',more:'More',clubs:'domestic rugby',news:'news',teams:'squad'};
 const name=search?'search':page==='matches'?({results:'results',live:'live scores',fixtures:'fixtures'}[view]||'matches'):title[page]||'previous page';
 openingDetail={from:location.hash||'#home',to:link.hash,name};
 history.replaceState({...history.state,returnTo:{y:scrollY,href:link.hash,offset:link.getBoundingClientRect().top,
  search:search?{query:$('#query').value,y:search.scrollTop}:null}},'');
},true);
for(const [link] of Object.values(backLinks)){
 link.dataset.returnLink='true';
 link.onclick=event=>{
  if(!history.state?.detailOrigin||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  history.back();
 };
}
function restoreList(place){
 const here=location.href;
 requestAnimationFrame(()=>{
  if(location.href!==here)return;
  const container=place.search?$('#found'):$('[data-page]:not([hidden])');
  if(place.search){
   $('#find').click();
   $('#query').value=place.search.query;
   $('#query').dispatchEvent(new Event('input'));
   container.scrollTop=place.search.y;
  }
  const link=[...container.querySelectorAll('a[href]')].find(a=>a.hash===place.href);
  window.scrollTo(0,link&&!place.search?scrollY+link.getBoundingClientRect().top-place.offset:place.y);
  link?.focus({preventScroll:true});
 });
}
function route(event){
 let p=location.hash.slice(1).split('?')[0];
 if(!pages.includes(p))p='home';
 const sheet=p==='player'&&new URLSearchParams(location.hash.split('?')[1]).has('match');
 const tab=sheet||p==='match'?'matches':['player','teams','saved','notifications','support'].includes(p)?'more':p==='media'?'news':p;
 document.querySelectorAll('[data-page]').forEach(n=>n.hidden=n.dataset.page!==p);
 document.querySelectorAll('[data-nav]').forEach(n=>n.dataset.nav===tab?n.setAttribute('aria-current','page'):n.removeAttribute('aria-current'));
 if(backLinks[p]){
  if(openingDetail?.to===location.hash)history.replaceState({detailOrigin:openingDetail},'');
  const origin=history.state?.detailOrigin;
  const [link,fallback,label]=backLinks[p];
  link.href=origin?.from||fallback;
  link.textContent=origin?'← Back to '+origin.name:'← '+label;
 }
 openingDetail=null;
 const place=history.state?.returnTo;
 const previous=event?.oldURL&&new URL(event.oldURL).hash;
 if(place&&previous&&(previous===place.href||previous.startsWith('#match?')&&place.href.startsWith('#match?')))restoreList(place);
 else window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);route();
let data=null,div='1',domesticState={club:''};
const fav=()=>domesticState.club||'';
function dateLabel(d){const t=new Date(d);return Number.isNaN(t.getTime())?'Unknown update time':t.toLocaleString('en-IE',{dateStyle:'medium',timeStyle:'short'})}
function update(){
 const select=$('#club'),selected=fav();
 select.replaceChildren(new Option('All clubs',''));
 for(const row of [...(data?.table||[])].sort((a,b)=>a.team.localeCompare(b.team))){
  select.add(new Option(row.team,row.team));
 }
 select.value=selected;
 select.disabled=!data;
 const label=data?(data.stale?'Saved data · ':'Source checked · ')+dateLabel(data.checkedAt):'No data available. Reconnect and refresh.';
 $('#status').textContent=label;
 renderClubProfile(data?.table.find(row=>row.team===selected),label);
 window.HubDomestic?.update({...domesticState,label});

 // Home shows the latest results for the competition, independent of the followed club.
 const recent=$('#recent');
 const competition=$('#division').selectedOptions[0]?.textContent;
 recent.replaceChildren(el('p',[competition,label].filter(Boolean).join(' · '),'muted'));
 const matches=(data?.matches||[]).filter(m=>m.type==='results')
  .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,4);
 for(const match of matches)recent.append(window.HubDomestic.matchRow(match,div,{teamSheet:false}));
 if(!matches.length)recent.append(el('p','No results available for this competition.','muted'));
}
document.addEventListener('hub-domestic-update',event=>{domesticState=event.detail;data=domesticState.data;div=domesticState.division;update()});
const checks=['Check kick-off and venue','Download match ticket','Plan travel and parking','Pack scarf or jersey','Check matchday information'];function checklist(){const saved=read('hub-checklist',{});$('#checklist').replaceChildren(...checks.map((s,i)=>{const l=el('label',null,'checkrow'),input=el('input');input.type='checkbox';input.checked=!!saved[i];input.onchange=()=>{const state=read('hub-checklist',{});state[i]=input.checked;write('hub-checklist',state)};l.append(input,el('span',s));return l}))}$('#reset').onclick=()=>{write('hub-checklist',{});checklist()};checklist();
const reminderChoice=$('#reminder-choice');
const reminderOptions=['none','15','30','60','1440'];
const storedReminder=read('hub-reminder-v1','none');
let selectedReminder=reminderOptions.includes(storedReminder)?storedReminder:'none';
function calendarHref(f){
 return '/match.ics?'+new URLSearchParams({
   title:f.title,
   start:f.timeKnown?new Date(f.date).toISOString():f.date.slice(0,10),
   venue:f.venue||'',reminder:reminderValue()
  });
}
function reminderValue(){return selectedReminder}
function updateReminder(persisted=true){
 reminderChoice.value=selectedReminder;
 const status=$('#reminder-status');
 if(!persisted){
  status.textContent='Storage is unavailable. This reminder choice applies until you close or reload the app.';
  return;
 }
 status.textContent=selectedReminder==='none'?'Calendar alarms are off.':'Calendar alarm preference saved on this device.';
}
reminderChoice.onchange=()=>{
 selectedReminder=reminderOptions.includes(reminderChoice.value)?reminderChoice.value:'none';
 updateReminder(write('hub-reminder-v1',selectedReminder));
};
updateReminder();
$('#calendar').onsubmit=e=>{e.preventDefault();const start=new Date($('#event-date').value);if(!Number.isFinite(start.getTime()))return;location.assign('/match.ics?'+new URLSearchParams({title:$('#event-title').value,start:start.toISOString(),venue:$('#event-venue').value,reminder:reminderValue()}));};if('serviceWorker'in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{const notify=()=>{const b=$('#app-update');if(b)b.hidden=false};if(reg.waiting)notify();reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)notify()})});const b=$('#app-update');if(b)b.onclick=()=>{if(!reg.waiting){location.reload();return}navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});reg.waiting.postMessage({type:'SKIP_WAITING'})};document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})});}).catch(()=>{});

function renderClubProfile(r,label){
 const root=$('#club-profile');root.replaceChildren();
 const official=el('a','Browse official competition directory ↗','link');official.href='https://munsterrugby.sportlomo.com/';official.target='_blank';official.rel='noopener noreferrer';if(!r){root.append(el('h2','Club profile'),el('p',data?'Choose a club to see its league record, upcoming fixtures and recent scores.':'Competition data unavailable on this device. Use the official directory or refresh.','muted'),official);return}
 const clubHeading=el('h2');clubHeading.append(window.HubDomestic.clubName(r.team));root.append(clubHeading);if(r.group)root.append(el('p',r.group,'muted'));const stats=el('div',null,'season-stats');for(const [v,t] of [[r.position,'Position'],[r.points,'Points'],[r.played,'Played']]){const n=el('div',null,'season-stat');n.append(el('b',v??'—'),el('small',t));stats.append(n)}root.append(stats,el('p',label,'feedstatus'));
 const clubMatches=(data?.matches||[]).filter(m=>m.home===r.team||m.away===r.team);
 for(const [type,title] of [['fixtures','Upcoming fixtures'],['results','Recent results']]){const section=el('div',null,'detail-section');section.append(el('h2',title));const rows=clubMatches.filter(m=>m.type===type).sort((a,b)=>(Date.parse(a.date)-Date.parse(b.date))*(type==='results'?-1:1)).slice(0,5);if(!rows.length)section.append(el('p','No published '+type+' available.','muted'));for(const m of rows){const a=el('div',null,'club-profile-row'),info=el('div');info.append(el('strong',m.home+' v '+m.away),el('small',m.date+' · '+(m.venue||'Venue TBC')));a.append(info,el('b',type==='results'?String(m.homeScore??'—')+' : '+String(m.awayScore??'—'):(m.time||'TBC')));section.append(a)}const link=el('a',type==='results'?'All results & team sheets →':'All fixtures →','link');link.href='#clubs?view='+type;section.append(link);root.append(section)}root.append(official);
}
(()=>{const entries=new Map(),aliases=new Map(),providerIds=new Map(),recordKey='hub-match-records-v1';const dateKey=f=>String(f.date||'').slice(0,10);const canon=s=>window.MunsterCrests?.resolve(s)?.name||s;const identity=f=>[f.competition,dateKey(f),f.home&&f.away&&canon(f.home)!=='Munster'&&canon(f.away)!=='Munster'?[canon(f.home),canon(f.away)].join(' v '):window.MunsterCrests.opponent(f).name].join('|');const href=f=>'#match?'+new URLSearchParams({id:identity(f)});const external=(label,url)=>{const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function resolveId(id){for(let i=0;i<8&&aliases.has(id);i++){const next=aliases.get(id);if(next===id)break;id=next}return id}
function register(rows){for(const f of rows){if(!f.title||!f.date)continue;const id=resolveId(identity(f)),sid=window.HubMatchRecords.stableId(f),previous=sid&&providerIds.get(sid),prior=previous&&resolveId(previous),old=entries.get(id);
 if(prior&&prior!==id&&entries.has(prior)){const p=entries.get(prior),merged=window.HubMatchRecords.merge(p,f);if(merged===p){aliases.set(id,prior);continue}entries.delete(prior);aliases.set(prior,id);entries.set(id,window.HubMatchRecords.merge(old,merged))}else entries.set(id,window.HubMatchRecords.merge(old,f));
 if(sid)providerIds.set(sid,id)
 }write(recordKey,{records:window.HubMatchRecords.durable(entries.values()),aliases:[...aliases].slice(-200)});renderMatch()}
function renderMatch(){if(!location.hash.startsWith('#match?'))return;const root=$('#match-detail'),id=new URLSearchParams(location.hash.split('?')[1]).get('id'),f=entries.get(resolveId(id));
 root.replaceChildren();if(!f){root.append(el('h2','Match not available yet'),el('p','Refresh the schedule or return to all matches.','muted'));return}
 const hasScore=Number.isFinite(f.homeScore)&&Number.isFinite(f.awayScore),final=window.HubMatchRecords.final(f),opp=window.MunsterCrests.opponent(f),mun=window.MunsterCrests.resolve('Munster'),first=String(f.home||f.title.split(/\s+(?:v\.?|vs\.?|versus|@|at|–|—)\s+/i)[0]),sides=f.provider?[window.MunsterCrests.resolve(f.home)||{name:f.home,initials:f.home.slice(0,3).toUpperCase()},window.MunsterCrests.resolve(f.away)||{name:f.away,initials:f.away.slice(0,3).toUpperCase()}]:window.MunsterCrests.resolve(first)?.name==='Munster'?[mun,opp]:[opp,mun],dt=(opts)=>new Date(f.date).toLocaleString('en-IE',{timeZone:'Europe/Dublin',...opts});root.append(el('span',f.competition==='europe'?'CHAMPIONS CUP':'URC','pill'),el('p',f.provider?(final?'FINAL SCORE':window.HubMatchRecords.changed(f)?window.HubMatchRecords.label(f).toUpperCase()+(f.feedStatus==='source'?'':' · LAST RECORDED'):f.feedStatus==='source'?(f.live?'LIVE'+(f.minute!=null?' · '+f.minute+'′':''):final?'FINAL SCORE':({POST:'POSTPONED',CANC:'CANCELLED',INTR:'INTERRUPTED',ABD:'ABANDONED',NS:'UPCOMING MATCH'}[f.status]||f.status)):f.status==='NS'?'UPCOMING MATCH · SAVED SCHEDULE':'LAST SAVED SCORE · NOT LIVE'):final?'FINAL SCORE':Date.parse(f.date)>Date.now()?'UPCOMING MATCH':'SCHEDULED MATCH · SCORE UNAVAILABLE','section-label'));
 const hero=el('div',null,'match-hero'),side=team=>{const n=el('div',null,'match-side');n.append(window.MunsterCrests.badge(team,true),el('strong',team.name));return n},when=el('div',null,'match-when');when.append(el('b',hasScore?f.homeScore+' – '+f.awayScore:f.timeKnown?dt({hour:'2-digit',minute:'2-digit',hour12:false}):'VS','match-score-large'),el('small',dt({weekday:'short',day:'numeric',month:'short',year:'numeric'})));hero.append(side(sides[0]),when,side(sides[1]));root.append(hero,el('p',f.venue||'Venue to be confirmed','match-venue'));root.append(el('p',f.provider?(f.source||'API-Sports')+' · '+(f.feedStatus==='source'?'last checked ':'saved at ')+(f.asOf?new Date(f.asOf).toLocaleString('en-IE',{timeZone:'Europe/Dublin'}):'unknown'):final?'Recorded final score · saved snapshot '+(f.asOf||''):(f.feedStatus==='source'?'Official calendar · check for changes':'Saved schedule')+(f.timeKnown?' · Ireland time':' · Kick-off time not confirmed'),'feedstatus'));
 if(f.provider&&f.timeKnown===false)root.append(el('p','Kick-off time not confirmed','feedstatus'));
 const actions=el('div',null,'match-detail-actions');actions.append(external('Official match centre',(f.url?.startsWith('https://www.munsterrugby.ie/news/')||/^https:\/\/www\.munsterrugby\.ie\/fixture\/view\/\d+$/.test(f.url))?f.url:f.competition==='europe'?'https://epcrugby.com/champions-cup/clubs/munster-rugby/fixtures-results':'https://stats.unitedrugby.com/match-centre/2026-27/'),external('Tickets','https://www.munsterrugby.ie/tickets/'));root.dataset.ground=window.MatchNotes.ground(f);const board=el('div',null,'scoreboard');
 const awaiting=!final&&!f.live&&!window.HubMatchRecords.changed(f)&&f.timeKnown&&Date.parse(f.date)<=Date.now();
 if(awaiting)root.querySelector('.section-label').textContent='AWAITING SCORE';
 if(f.live&&f.feedStatus==='source'){
  board.dataset.playing='true';
  const phase=({'1H':'First half',HT:'Half time','2H':'Second half',ET:'Extra time'})[f.status];
  if(phase)root.querySelector('.section-label').textContent='LIVE · '+phase+(f.minute!=null&&f.status!=='HT'?' · '+f.minute+'′':'');
 }
 if(hasScore)board.dataset.score='true';
 board.append(...root.children);
 if(window.HubScoreButton&&(f.live||awaiting&&Date.now()-Date.parse(f.date)<4*3600000))board.append(window.HubScoreButton());
 root.append(board);
 renderUtilities(root,f,id);
 const announced=!final&&window.HubTeamData.lookup(f,sides.map(t=>t.name));
 if(announced){
  const jump=el('button','View announced lineups ↓','announcement-link');
  jump.type='button';
  jump.onclick=()=>{
   const tab=root.querySelector('[data-insight="lineups"]');
   tab.click();
   tab.focus({preventScroll:true});
   tab.closest('.match-insights').scrollIntoView({block:'start'});
  };
  root.append(jump);
 }
 window.HubInsights.render(root,f,id,sides.map(t=>t.name),body=>{
  window.MatchNotes.details(body,f,sides,final);
 });
 window.HubTeamData?.matchInfo(root,f,sides.map(t=>t.name));
 if(final)actions.lastElementChild.remove();

 root.append(actions);

}
function renderUtilities(root,f,id){
 const bar=el('div',null,'match-utility');
 const share=el('button','Share match');
 share.onclick=async()=>{
  const url=new URL(location.href);
  const stats=root.querySelector('[data-insight=stats][aria-pressed=true]');
  url.hash='match?'+new URLSearchParams(stats?{id,tab:'stats'}:{id});
  try{
   if(navigator.share){await navigator.share({title:f.title,url:url.href});return}
   await navigator.clipboard.writeText(url.href);
   share.textContent='Link copied';
  }catch(e){
   if(e?.name!=='AbortError'){share.textContent='Copy link';window.prompt('Copy match link',url.href)}
  }
 };
 bar.append(share);
 if(window.HubMatchRecords.upcoming(f)){
  const calendar=el('a',f.timeKnown?'Add to calendar':'Add date to calendar (TBC)');
  calendar.href=calendarHref(f);
  bar.append(calendar);
 }
 if(!window.HubMatchRecords.final(f)&&!window.HubMatchRecords.changed(f)){
  const alerts=el('a','Match alerts');
  alerts.href='#notifications';
  bar.append(alerts);
 }
 root.append(bar);
}
const persisted=read(recordKey,{})||{};for(const pair of (Array.isArray(persisted.aliases)?persisted.aliases:[]).slice(-200))if(Array.isArray(pair)&&pair.length===2&&pair.every(x=>typeof x==='string')&&pair[0]!==pair[1])aliases.set(pair[0],pair[1]);
function registerProvider(rows){for(const [id,f] of entries)if(f.provider&&f.feedStatus==='source'&&!(f.scheduleObservation&&f.status==='NS'))entries.set(id,{...f,feedStatus:'saved'});register(rows)}window.HubMatch={href,calendarHref,register,registerProvider,identity,get:f=>entries.get(resolveId(providerIds.get(window.HubMatchRecords.stableId(f))||identity(f)))||f,records:()=>[...entries.values()]};register(window.HubMatchRecords.restore(persisted.records));window.addEventListener('hashchange',renderMatch);window.addEventListener('hub-form-ready',renderMatch);window.addEventListener('hub-insights-ready',renderMatch);
})();
// Search the same local records used by the hub, including while offline.
(()=>{
 const dialog=$('#finder'),query=$('#query'),found=$('#found');
 const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'');
 const pages=[
  ['Fixtures','#matches?view=fixtures&comp=all'],['Results','#matches?view=results&comp=all'],
  ['URC standings','#matches?view=standings&comp=urc'],['Champions Cup standings','#matches?view=standings&comp=europe'],
  ['Live scores','#matches?view=live&comp=all'],['Women’s fixtures','#matches?view=fixtures&comp=women'],['Women’s results','#matches?view=results&comp=women'],['Match alerts & notifications','#notifications'],['Help & privacy','#support'],
  ['Domestic rugby','#clubs'],['Squad','#teams'],['Saved stories','#saved'],['Munster TV','#media'],['News','#news'],['Supporter tools','#more']
 ];
 function search(){
  const tokens=normalize(query.value.trim()).split(/\s+/);
  const items=pages.map(([name,url])=>({name,url,section:'Quick links'}));
  if(tokens[0]){
   const now=Date.now();
   const rank=g=>g.live&&g.feedStatus==='source'?0:Date.parse(g.date)>=now?1:2;
   const games=window.HubMatch.records().sort((a,b)=>rank(a)-rank(b)||(rank(a)===2?-1:1)*(Date.parse(a.date)-Date.parse(b.date)));
   for(const game of games){
    const date=new Date(game.date);
    const stamp=opts=>date.toLocaleString('en-IE',{timeZone:'Europe/Dublin',...opts});
    const score=!window.HubSpoilers.active()&&Number.isFinite(game.homeScore)&&Number.isFinite(game.awayScore)?' '+game.homeScore+'–'+game.awayScore:'';
    const state=window.HubMatchRecords.final(game)?'FT'+score:window.HubMatchRecords.changed(game)?window.HubMatchRecords.label(game):
     game.live?(rank(game)===0?'Live':'Last score')+score:game.timeKnown?stamp({hour:'2-digit',minute:'2-digit',hour12:false}):'Time TBC';
    items.push({name:game.title,url:window.HubMatch.href(game),section:'Matches',info:stamp({day:'numeric',month:'short',year:'numeric'})+' · '+state});
   }
   for(const p of window.HubPlayers||[])items.push({name:p.name,info:p.position,section:'Players',url:'#player?'+new URLSearchParams({name:p.name,team:p.group})});
   for(const c of window.HubDomesticState?.data?.table||[])items.push({name:c.team,info:$('#division').selectedOptions[0]?.textContent,section:'Follow a club in this competition',url:'#clubs?view=club',club:c.team});
   if(!window.HubSpoilers.active())for(const story of window.HubHeadlines||[])items.push({name:story.title,url:story.url,info:story.category,section:'News'});
  }
  found.replaceChildren();
  let section='';
  for(const item of items){
   const text=normalize([item.name,item.info,item.section].join(' '));
   if(!tokens.every(t=>text.includes(t)))continue;
   if(section!==item.section){section=item.section;found.append(el('h3',section))}
   const a=el('a');a.href=item.url;
   if(!item.url.startsWith('#')){a.target='_blank';a.rel='noopener noreferrer'}
   a.append(el('strong',item.name),el('small',item.info||'›'));
   a.onclick=()=>{
    if(item.club){
     const select=$('#club');
     select.value=item.club;
     select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    if(location.hash===item.url){
     window.dispatchEvent(new Event('hashchange'));
    }
    dialog.close();
   };
   found.append(a);
  }
  if(!found.children.length)found.append(el('p','No matches found. Try a team, player or competition.','muted'));
  found.scrollTop=0;
 }
 function show(){query.value='';search();dialog.showModal();query.focus()}
 $('#find').onclick=show;
 $('#saved-link').onclick=()=>{location.hash='saved'};
 $('#cancel-search').onclick=()=>dialog.close();
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
 query.oninput=search;
 query.onkeydown=e=>{
  if(e.key==='Enter'||e.key==='ArrowDown'){
   const first=found.querySelector('a');
   if(first){e.preventDefault();e.key==='Enter'?first.click():first.focus()}
  }
 };
 document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!dialog.open)show()}
 });
 window.addEventListener('hashchange',()=>dialog.close());
})();

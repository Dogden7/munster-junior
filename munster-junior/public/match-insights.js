(()=>{
'use strict';
const key=s=>String(window.MunsterCrests?.resolve(s)?.name||s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function previous(rows,fixture,now=Date.now()){
 const cutoff=Math.min(Date.parse(fixture.date),now);
 if(!Number.isFinite(cutoff))return [];
 const unique=new Map();
 for(const r of rows||[]){
  if(!r||r.final===false||r.live===true||!r.home||!r.away||!Number.isInteger(r.homeScore)||!Number.isInteger(r.awayScore)||r.homeScore<0||r.awayScore<0||!Number.isFinite(Date.parse(r.date))||Date.parse(r.date)>=cutoff)continue;
  const id=[r.competition,String(r.date).slice(0,10),key(r.home),key(r.away)].join('|');
  const old=unique.get(id);
  const preference=Number(r.feedStatus==='source')-Number(old?.feedStatus==='source');
  const oldTime=Date.parse(old?.asOf),newTime=Date.parse(r.asOf);
  if(!old||preference>0||preference===0&&(!Number.isFinite(oldTime)||Number.isFinite(newTime)&&newTime>=oldTime))unique.set(id,r);
 }
 return [...unique.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
function record(rows,team){const t=key(team);return rows.filter(r=>key(r.home)===t||key(r.away)===t).map(r=>{const home=key(r.home)===t,forPoints=home?r.homeScore:r.awayScore,against=home?r.awayScore:r.homeScore;return {...r,forPoints,against,opponent:home?r.away:r.home,result:forPoints>against?'W':forPoints<against?'L':'D'}})}
function summarize(rows,fixture,teams,now=Date.now()){
 const past=previous(rows,fixture,now),[home,away]=teams;
 const h=key(home),a=key(away);
 return {home:record(past,home).slice(0,5),away:record(past,away).slice(0,5),h2h:record(past.filter(r=>(key(r.home)===h&&key(r.away)===a)||(key(r.home)===a&&key(r.away)===h)),home).slice(0,10)};
}
const elem=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const fmt=d=>new Date(d).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Dublin'});
const tabs=[['overview','Overview'],['stats','Stats'],['lineups','Lineups'],['events','Timeline'],['form','Form'],['h2h','H2H']];
let activeId='',active='overview',lastRoute='',pendingPlace='';
function restorePlace(body){
 if(!pendingPlace)return;
 if(pendingPlace==='teams'){
  pendingPlace='';
  body.closest('.match-insights').scrollIntoView({block:'start'});
  return;
 }
 const link=[...body.querySelectorAll('a[data-place]')].find(a=>a.dataset.place===pendingPlace);
 if(!link)return;
 pendingPlace='';
 link.focus({preventScroll:true});
 const y=history.state?.lineupOffset;
 if(Number.isFinite(y)&&y>130&&y<innerHeight-90)window.scrollBy(0,link.getBoundingClientRect().top-y);
 else link.scrollIntoView({block:'center'});
}
function render(root,f,id,teams,overview){
 if(id!==activeId||location.hash!==lastRoute){
  activeId=id;
  lastRoute=location.hash;
  pendingPlace=new URLSearchParams(location.hash.split('?')[1]).get('lineup')||'';
  const tab=new URLSearchParams(location.hash.split('?')[1]).get('tab');
  active=pendingPlace?'lineups':tab==='events'?'events':tab==='stats'||(!tab&&(f.live||f.final)&&(f.urcId||f.source==='URC'))?'stats':'overview';
 }
 const data=window.HubInsightData?.(f.competition)||{};
 const panel=elem('section',null,'detail-section match-insights'),bar=elem('div',null,'insight-tabs'),body=elem('div',null,'insight-body');
 panel.append(bar,body);root.append(panel);
 const note=txt=>elem('p',txt,'feedstatus');
 function formCard(team,rows){
  const wrap=elem('div',null,'insight-team'),head=elem('div',null,'insight-team-title');head.append(window.MunsterCrests.badge(team),elem('strong',team));wrap.append(head);
  const dots=elem('div',null,'formstrip');for(const r of rows.slice().reverse())dots.append(elem('span',r.result,'form-'+r.result));if(rows.length)dots.title='Oldest to newest';wrap.append(dots);
  if(!rows.length)wrap.append(note('No earlier final scores available.'));
  for(const r of rows){const line=elem('div',null,'insight-result'),info=elem('div');info.append(elem('strong',r.opponent),elem('small',fmt(r.date)+' · '+(key(r.home)===key(team)?'Home':'Away')));line.append(info,elem('b',r.forPoints+'–'+r.against,'form-'+r.result));wrap.append(line)}
  return wrap;
 }
 function compare(){
  const table=data.table;if(!Array.isArray(table?.rows))return;
  const rows=teams.map(t=>table.rows.find(r=>key(r.team)===key(t)));
  if(!rows.every(Boolean))return;
  body.append(elem('h3','Latest competition standings'));
  const grid=elem('div',null,'insight-comparison');
  for(let i=0;i<2;i++){const col=elem('div',null,'insight-team');col.append(elem('strong',teams[i]),elem('b','#'+rows[i].position,'insight-big'),elem('small',rows[i].points+' points'));grid.append(col)}
  body.append(grid,note((table.status==='source'?'Source checked ':'Standings as of ')+(table.checkedAt?fmt(table.checkedAt):'date unavailable')+' · '+(table.source||'Competition table')));
 }
 function draw(){
  for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.insight===active));
  body.replaceChildren();
  const matchSummary=window.HubTeamData?.summary(f,teams);
  const previousMatches=(matchSummary?.previousMatches||[]).map(match=>({...match,asOf:matchSummary.checkedAt,feedStatus:matchSummary.status}));
  const summary=summarize([...previousMatches,...(data.matches||[])],f,teams);
  const loading=window.HubTeamData?.requestSummary(f,teams,()=>{if(body.isConnected)draw()});
  if(active==='stats'){
   const checking=window.HubTeamData.requestStats(f,teams,()=>{if(body.isConnected&&active==='stats')draw()});
   if(window.HubTeamData.renderStats(body,f,teams))return;
   body.append(elem('h3','Match statistics'));
   const upcoming=!f.live&&!f.final&&Date.parse(f.date)>Date.now();
   if(upcoming)body.append(elem('p','Kick-off is '+new Date(f.date).toLocaleString('en-IE',{timeZone:'Europe/Dublin',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' Irish time. Match statistics can appear once play starts.','muted'));
   else if(checking||loading)body.append(note('Checking match statistics…'));
   else body.append(elem('p',f.live?'The score is available. The stats feed hasn’t caught up yet. We’ll check again during play.':'Detailed statistics are unavailable for this match.','muted'));
   if(!checking&&!loading&&!upcoming){
    const link=elem('a','Check the competition match centre ↗','link');
    link.href=f.competition==='europe'?'https://www.epcrugby.com/champions-cup/matches':'https://stats.unitedrugby.com/match-centre/2026-27/';
    link.target='_blank';link.rel='noopener noreferrer';body.append(link);
   }
   return;
  }
  if(loading)body.append(note('Checking match data…'));
  if(active==='overview'){compare();body.append(elem('h3','Recent form before this fixture'));const grid=elem('div',null,'insight-comparison');for(const [team,rows] of [[teams[0],summary.home],[teams[1],summary.away]]){const col=elem('div',null,'insight-team');col.append(elem('strong',team));const dots=elem('div',null,'formstrip');for(const r of rows.slice().reverse())dots.append(elem('span',r.result,'form-'+r.result));col.append(dots,elem('small',rows.length?rows.length+' recorded games':'No results available'));grid.append(col)}body.append(grid,note('Available final scores only · up to five matches per team · oldest to newest. Coverage may be incomplete.'))}
  else if(active==='form'){body.append(elem('h3','Recent results'),note('Up to five recorded final scores before this fixture; scores shown from each team’s perspective.'));body.append(formCard(teams[0],summary.home),formCard(teams[1],summary.away))}
  else if(active==='h2h'){body.append(elem('h3','Previous meetings'),note('Only previous meetings present in our available results. This is not a complete historical record.'));if(!summary.h2h.length)body.append(elem('p','No previous meetings available in our current data.','muted'));else{const grid=elem('div',null,'insight-comparison');for(const [label,n] of [[teams[0]+' wins',summary.h2h.filter(r=>r.result==='W').length],[teams[1]+' wins',summary.h2h.filter(r=>r.result==='L').length],['Draws',summary.h2h.filter(r=>r.result==='D').length]]){const col=elem('div',null,'insight-team');col.append(elem('b',n,'insight-big'),elem('small',label));grid.append(col)}body.append(grid);for(const r of summary.h2h){const line=elem('div',null,'insight-result'),info=elem('div');info.append(elem('strong',r.home+' v '+r.away),elem('small',fmt(r.date)));line.append(info,elem('b',r.homeScore+'–'+r.awayScore));body.append(line)}}}
  else {
   const lineup=active==='lineups';
   const loaded=lineup?window.HubTeamData?.renderLineups(body,f,teams):window.HubTeamData?.renderEvents(body,f,teams);
   if(loaded){if(lineup)restorePlace(body);return}
   body.append(elem('h3',lineup?'Starting XV & replacements':'Match timeline'),elem('p',lineup?'Confirmed team sheets are not supplied for this fixture yet.':'Scoring events and cards are not supplied for this fixture yet.','muted'));
   const a=elem('a',lineup?'Official team announcements ↗':'Official competition match centre ↗','link');
   a.href=lineup?'https://www.munsterrugby.ie/news':f.competition==='europe'?'https://www.epcrugby.com/champions-cup/matches':'https://stats.unitedrugby.com/match-centre/2026-27/';
   a.target='_blank';a.rel='noopener noreferrer';body.append(a);
  }
  if(active==='overview')overview?.(body);
  if(['overview','form','h2h'].includes(active))body.append(note(data.formStatus==='source'||matchSummary?.status==='source'?'Results include available provider feeds, match summaries and saved results.':data.formStatus==='partial'?'Partial provider coverage; some results may be missing.':'Saved or limited results; provider coverage unavailable or not yet loaded.'));
 }
 for(const [value,label] of tabs){const b=elem('button',label);b.type='button';b.dataset.insight=value;b.onclick=()=>{
  pendingPlace='';
  if(lastRoute.includes('&lineup=')||lastRoute.includes('&tab=')||value==='stats'||value==='events'){
   lastRoute='#match?'+new URLSearchParams(['stats','events'].includes(value)?{id,tab:value}:{id});
   history.replaceState({...history.state,lineupOffset:null},'',lastRoute);
  }
  active=value;draw();
  // Only a deliberate tap can move the page. Background updates keep the reader's place.
  if(bar.getBoundingClientRect().bottom>innerHeight*.42)panel.scrollIntoView({block:'start'});
 };bar.append(b)}draw();
}
window.addEventListener?.('hashchange',()=>{if(!location.hash.startsWith('#match?'))lastRoute=''});
window.HubInsights={summarize,render};
})();
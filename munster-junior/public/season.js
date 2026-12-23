(()=>{
'use strict';
const q=s=>document.querySelector(s),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const cacheKey='munster-season-v1';
let data=null,selected='all',busy=false,standingsBusy=false,standings={};
window.HubSeasonTable=()=>currentTable('urc')||{rows:data?.table,checkedAt:data?.asOf};
function currentTable(c){return standings[c]||window.HubLiveTables?.[c]}
function tableStatus(v){return (v.status==='source'?'':'Saved · ')+(v.source||'Score provider')+' standings · '+(v.status==='source'?'checked ':'as of ')+new Date(v.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'});}
async function refreshStandings(){if(standingsBusy)return;standingsBusy=true;try{const r=await fetch('/api/standings',{cache:'no-store',signal:AbortSignal.timeout(16000)});if(!r.ok)throw Error();const v=await r.json();for(const c of ['urc','europe']){const t=v.standings?.[c];if(t?.rows?.length===(c==='urc'?16:6)&&t.rows.some(x=>x.team==='Munster'))standings[c]=t;else if(standings[c])standings[c]={...standings[c],status:'saved'}}}catch{for(const c of Object.keys(standings))standings[c]={...standings[c],status:'saved'}}finally{standingsBusy=false;renderTable();renderEurope();updateProjections();window.dispatchEvent(new Event('hub-insights-ready'))}}
try{const d=JSON.parse(localStorage.getItem(cacheKey));if(d&&Array.isArray(d.table)&&Array.isArray(d.results)&&Array.isArray(d.squad))data=d}catch{}
function sourceDate(){return data?new Date(data.asOf).toLocaleDateString('en-IE',{dateStyle:'medium',timeZone:'Europe/Dublin'}):'unavailable'}
function outcome(r){const home=clubKey(r.home)===clubKey('Munster'),forPts=home?r.homeScore:r.awayScore,against=home?r.awayScore:r.homeScore;return forPts>against?'W':forPts<against?'L':'D'}
function stat(value,label){const n=el('div',null,'season-stat');n.append(el('b',value),el('small',label));return n}
function renderTable(){const box=q('#urc-table'),home=q('#urc-home');box.replaceChildren();home.replaceChildren();q('#table-status').textContent='Saved standings · checked '+sourceDate()+' · not a live table';const current=currentTable('urc');if(current?.rows?.length===16){q('#table-status').textContent=tableStatus(current);const row=current.rows.find(x=>window.MunsterCrests.resolve(x.team)?.name==='Munster');if(row){const stats=el('div',null,'season-stats');stats.append(stat('#'+row.position,'League position'),stat(row.points,'League points'),stat([row.won,row.drawn,row.lost].map(x=>x??'—').join('–'),'W–D–L'));home.append(stats,el('p',q('#table-status').textContent,'feedstatus'))}previewTable(home,current.rows);renderLiveTable(box,current.rows);return}if(!data){box.append(el('p','Standings unavailable. Refresh to try again.','muted'));home.append(el('p','Season data unavailable.','muted'));return}
const row=data.table.find(x=>x.team==='Munster');if(row){const stats=el('div',null,'season-stats');stats.append(stat('#'+row.position,'League position'),stat(row.points,'League points'),stat(row.won+'–'+row.drawn+'–'+row.lost,'W–D–L'));home.append(stats);const f=el('div',null,'formstrip');for(const r of data.results.filter(x=>x.competition==='urc').slice(-5)){const v=outcome(r),n=el('span',v,'form-'+v);n.title=r.title+' '+r.homeScore+'–'+r.awayScore;f.append(n)}home.append(f,el('p','Saved standings · '+sourceDate(),'feedstatus'));previewTable(home,data.table)}
const table=el('table',null,'season-table'),head=el('thead'),tr=el('tr');for(const name of ['#','Club','P','W','D','L','BP','PD','Pts']){const c=el('th',name);c.scope='col';tr.append(c)}head.append(tr);table.append(head);const body=el('tbody');for(const t of data.table){const r=el('tr');if(t.team==='Munster')r.classList.add('munster-row');if(t.position===8)r.classList.add('playoff-end');r.append(el('td',t.position));const club=el('td'),label=el('span',null,'table-team');label.append(window.MunsterCrests.badge(t.team),el('span',t.team));club.append(label);r.append(club);for(const v of [t.played,t.won,t.drawn,t.lost,t.bp,t.pd>0?'+'+t.pd:t.pd,t.points])r.append(el('td',v));body.append(r)}table.append(body);box.append(table)}
function renderLiveTable(box,rows){const table=el('table',null,'season-table'),head=el('thead'),tr=el('tr');for(const name of ['#','Club','P','W','D','L','BP','PD','Pts']){const c=el('th',name);c.scope='col';tr.append(c)}head.append(tr);table.append(head);const body=el('tbody');for(const t of rows.slice().sort((a,b)=>a.position-b.position)){const r=el('tr');if(t.gain!=null)r.classList.add('projected-club');if(window.MunsterCrests.resolve(t.team)?.name==='Munster')r.classList.add('munster-row');r.append(el('td',t.tied?'='+t.position:t.position));const club=el('td'),label=el('span',null,'table-team');label.append(window.MunsterCrests.badge(t.team),el('span',t.team));club.append(label);r.append(club);for(const v of [t.played,t.won,t.drawn,t.lost,t.bp,t.pd,t.points])r.append(el('td',v??'—'));body.append(r)}table.append(body);box.replaceChildren(table)}
const euroPanel=q('#europe-table-panel'),euroDefault=euroPanel.innerHTML;function renderEurope(){const current=currentTable('europe');if(!current){if(euroPanel.dataset.dynamic){euroPanel.innerHTML=euroDefault;delete euroPanel.dataset.dynamic}return}euroPanel.dataset.dynamic='true';const title=euroPanel.querySelector('h2'),status=euroPanel.querySelector('.feedstatus'),box=euroPanel.querySelector('.season-table-scroll');title.textContent='Champions Cup · '+current.name;status.textContent=tableStatus(current);renderLiveTable(box,current.rows)}
const officialView=new Set();
function updateProjections(){
 const games=window.HubMatch.records();
 for(const game of games)if(game.live||game.final)window.HubPlay.observe(game);
 for(const comp of ['urc','europe']){
  const panel=q('#'+comp+'-table-panel'),box=panel.querySelector('.season-table-scroll');
  const current=currentTable(comp),projection=window.HubPlay.project(comp,current,games);
  const old=panel.querySelector('.live-projection');
  if(old){old.remove();if(current)renderLiveTable(box,current.rows)}
  if(!projection)continue;
  const wrap=el('section',null,'live-projection'),heading=el('div',null,'projection-head');
  const show=!!projection.rows&&!officialView.has(comp);
  heading.append(el('strong',show?'As it stands':'Live match points'));
  if(projection.rows){
   const toggle=el('button',show?'Show published table':'Show projection');
   toggle.type='button';
   toggle.onclick=()=>{
    if(show)officialView.add(comp);else officialView.delete(comp);
    updateProjections();
    panel.querySelector('.live-projection button')?.focus({preventScroll:true});
   };
   heading.append(toggle);
  }
  wrap.append(heading);
  for(const {game,home,away} of projection.fixtures){
   const link=el('a',null,'projection-game');
   link.href=window.HubMatch.href(game)+'&tab=events';
   const side=team=>{
    const col=el('span',team.team);
    col.append(el('b','+'+team.gain));
    return col;
   };
   link.append(side(home),el('strong',game.homeScore+'–'+game.awayScore),side(away));
   wrap.append(link);
  }
  const note=show?'Provisional. Ties use '+(comp==='urc'?'wins then ':'')+'points difference.':
   projection.rows?'Published standings below.':'Awaiting a verified pre-match table. Showing match points only.';
  wrap.append(el('p',note+' Includes losing bonuses within seven. Try bonuses excluded for games in play.'));
  box.before(wrap);
  if(show)renderLiveTable(box,projection.rows);
 }
}
window.addEventListener('hub-form-ready',updateProjections);
window.addEventListener('hub-live-tables',()=>{renderTable();renderEurope();renderResults()});
function renderResults(){
 const root=q('#result-list');
 root.replaceChildren();
 q('#result-status').textContent='Includes saved results from '+sourceDate()+'. Open a match for the source and last update.';
 const munsterResults=allRecordedFinals().filter(x=>['urc','europe'].includes(x.competition)&&(clubKey(x.home)===clubKey('Munster')||clubKey(x.away)===clubKey('Munster')));
 window.MatchNotes.latest(munsterResults);
 const rows=munsterResults.filter(x=>selected==='all'||x.competition===selected).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 if(!rows.length){root.append(el('p','No recorded results for this competition.','muted'));return}
 for(const r of rows){
  const a=el('a',null,'result-line'),header=el('div',null,'game-meta'),result=outcome(r);
  a.href=window.HubMatch.href(r);
  const title=(r.competition==='urc'?'URC':'CHAMPIONS CUP')+(r.round?' · R'+r.round:'')+' · FT';
  header.append(el('span',title,'tag'),el('span',({W:'Munster win',D:'Draw',L:'Munster loss'})[result],'game-side outcome-'+result));
  a.append(header);
  for(const [team,score] of [[r.home,r.homeScore],[r.away,r.awayScore]]){
   const row=el('div',null,'result-team');
   row.append(window.MunsterCrests.badge(team),el('strong',team),el('b',score));
   a.append(row);
  }
  const date=new Date(r.date).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Dublin'});
  a.append(el('small',date+(r.venue?' · '+r.venue:'')+(r.provider&&r.feedStatus!=='source'?' · Saved':'')));
  root.append(a);
 }
}
function previewTable(home,rows){const sorted=rows.slice().sort((a,b)=>a.position-b.position),index=sorted.findIndex(r=>window.MunsterCrests.resolve(r.team)?.name==='Munster');if(index<0)return;const from=Math.max(0,Math.min(index-2,sorted.length-5)),table=el('table',null,'season-table table-preview'),head=el('thead'),tr=el('tr');for(const name of ['#','Club','P','PD','Pts']){const c=el('th',name);c.scope='col';tr.append(c)}head.append(tr);table.append(head);const body=el('tbody');for(const t of sorted.slice(from,from+5)){const r=el('tr');if(window.MunsterCrests.resolve(t.team)?.name==='Munster')r.classList.add('munster-row');const club=el('td'),label=el('span',null,'table-team');label.append(window.MunsterCrests.badge(t.team),el('span',t.team));club.append(label);r.append(el('td',t.position),club,el('td',t.played??'—'),el('td',t.pd??'—'),el('td',t.points??'—'));body.append(r)}table.append(body);const wrap=el('div',null,'season-table-scroll');wrap.append(table);home.append(wrap)}
let formFeed=null,formBusy=false;const formKey='hub-club-form-v1';
try{const saved=JSON.parse(localStorage.getItem(formKey));if(Array.isArray(saved?.matches)&&saved.matches.length)formFeed={...saved,status:'saved'}}catch{}
const canonical=s=>window.MunsterCrests.resolve(s)?.name||String(s??'');
const clubKey=s=>canonical(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const finalMatch=r=>r&&Number.isFinite(Date.parse(r.date))&&Date.parse(r.date)<=Date.now()&&Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)&&r.homeScore>=0&&r.awayScore>=0&&typeof r.home==='string'&&typeof r.away==='string'&&r.final!==false;
function allRecordedFinals(){
 const snapshot=(data?.results||[]).map(r=>({...r,asOf:r.asOf||data.asOf}));
 const forms=(formFeed?.matches||[]).map(r=>({...r,title:r.title||r.home+" v "+r.away,provider:true,source:r.source||'ESPN',asOf:r.asOf||formFeed.checkedAt,feedStatus:formFeed.status==='source'&&r.feedStatus!=='saved'?'source':'saved',isMunster:clubKey(r.home)===clubKey('Munster')||clubKey(r.away)===clubKey('Munster')}));
 const rows=[...snapshot,...forms,...(window.HubLiveResults||[]),...window.HubMatch.records()];
 return window.HubMatchRecords.reconciledFinals(rows,window.HubMatch.get,window.HubMatch.identity);
}
window.HubForm=(team,before=Date.now())=>{
 const t=clubKey(team);
 const all=allRecordedFinals().filter(r=>finalMatch(r)&&Date.parse(r.date)<before&&(clubKey(r.home)===t||clubKey(r.away)===t));
 return all.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(-3).map(r=>{const home=clubKey(r.home)===t,a=home?r.homeScore:r.awayScore,b=home?r.awayScore:r.homeScore;return {result:a>b?'W':a<b?'L':'D',title:new Date(r.date).toLocaleDateString('en-IE',{day:'numeric',month:'short',timeZone:'Europe/Dublin'})+' · '+r.home+' '+r.homeScore+'–'+r.awayScore+' '+r.away,source:r.competition}});
};
window.HubFormStatus=()=>formFeed?.status||'unavailable';
window.HubInsightData=comp=>({matches:allRecordedFinals(),formStatus:formFeed?.status||'unavailable',table:currentTable(comp)||(comp==='urc'&&data?{rows:data.table,source:'Published URC table',status:'saved',checkedAt:data.asOf}:null)});
function formLabel(){const txt=formFeed?.status==='source'?'Form: last 3 recorded games · oldest first · ESPN':formFeed?.status==='partial'?'Form: last 3 available games · partial ESPN coverage':formFeed?.status==='saved'?'Form: saved results · updates unavailable':'Form: checking opposition results; unavailable games shown as –';for(const id of ['form-status','home-form-status']){const el=q('#'+id);if(el){el.textContent=txt;if(formFeed?.checkedAt)el.title='Includes URC, Champions Cup, Challenge Cup, Premiership and Top 14. Oldest first. Source checked '+new Date(formFeed.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'})}}}
async function refreshForm(){if(formBusy)return;formBusy=true;try{const r=await fetch('/api/form',{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error();const v=await r.json();if(!Array.isArray(v.matches)||!v.matches.every(finalMatch)||!['source','partial','unavailable'].includes(v.status))throw Error();if(v.matches.length){formFeed=v;try{localStorage.setItem(formKey,JSON.stringify(v))}catch{}}else if(formFeed)formFeed={...formFeed,status:'saved'};else formFeed=v}catch{if(formFeed)formFeed={...formFeed,status:'saved'}}finally{formBusy=false;const matches=(formFeed?.matches||[]).filter(r=>['urc','europe'].includes(r.competition)&&(clubKey(r.home)===clubKey('Munster')||clubKey(r.away)===clubKey('Munster'))).map(r=>({...r,title:r.title||r.home+" v "+r.away,provider:true,isMunster:true,timeKnown:true,source:r.source||'ESPN',asOf:r.asOf||formFeed.checkedAt,feedStatus:formFeed.status==='source'&&r.feedStatus!=='saved'?'source':'saved'}));window.HubMatch.register(matches);renderResults();formLabel();window.dispatchEvent(new Event('hub-form-ready'))}}
const squadGroups=['men','women','academy'];
let squadTeam='men';
function squadDirectory(team=squadTeam){
 if(team==='men')return {name:'Senior men',players:data?.squad||[],source:data?.squadSource||'https://www.munsterrugby.ie/squad/14',asOf:data?.squadAsOf};
 return data?.squadDirectories?.[team]||{name:team==='women'?'Senior women':'Academy',players:[]};
}
const playerKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function squadPlayers(team=squadTeam){
 const map=new Map(squadDirectory(team).players.map(player=>[playerKey(player.name),player]));
 if(team==='men'){
  for(const player of window.HubTeamData.selectedPlayers()){
   if(!map.has(playerKey(player.name)))map.set(playerKey(player.name),player);
  }
 }
 return [...map.values()];
}
function renderSquad(){
 window.HubPlayers=squadGroups.flatMap(group=>squadPlayers(group).map(p=>({...p,group})));
 const root=q('#squad-list'),directory=squadDirectory();
 root.replaceChildren();
 q('#squad-team').value=squadTeam;
 q('#squad-heading').textContent=directory.name+' squad directory';
 q('#squad-status').textContent=directory.asOf?'Saved official roster · '+directory.asOf:'Directory unavailable in this saved version. Reconnect and refresh.';
 const search=playerKey(q('#player-search').value),position=q('#position-filter').value;
 const players=squadPlayers().filter(player=>
  playerKey(player.name+' '+player.position).includes(search)&&
  (!position||(position==='forward'?/prop|hooker|lock|second.?row|back.?row|flanker|number.?8|no.?8/i.test(player.position):/centre|wing|full.?back|half/i.test(player.position)))
 ).sort((a,b)=>a.name.localeCompare(b.name));
 q('#squad-count').textContent=players.length+' players';
 for(const player of players){
  const card=el('a',null,'player');
  card.href='#player?'+new URLSearchParams({name:player.name,team:squadTeam});
  card.append(window.HubTeamData.avatar(player.name),el('strong',player.name),el('small',player.selectionOnly?'Named in a team sheet':player.position||'Position not listed'));
  root.append(card);
 }
}
function readSquadRoute(){
 const [page,query]=location.hash.slice(1).split('?');
 if(!['teams','player'].includes(page))return;
 const team=new URLSearchParams(query).get('team');
 squadTeam=squadGroups.includes(team)?team:'men';
 renderSquad();
}
q('#squad-team').addEventListener('change',()=>{
 q('#player-search').value='';
 q('#position-filter').value='';
 location.hash='teams?'+new URLSearchParams({team:q('#squad-team').value});
});
window.addEventListener('hashchange',readSquadRoute);
readSquadRoute();

function render(){if(data)window.HubMatch.register(data.results.map(r=>({...r,asOf:r.asOf||data.asOf})));if(window.HubLiveResults?.length)window.HubMatch.register(window.HubLiveResults);renderTable();renderResults();renderSquad();renderPlayer()}
async function refresh(){if(busy)return;busy=true;try{const r=await fetch('/api/senior-season',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const v=await r.json();if(v.table.length!==16||!Array.isArray(v.results)||!Array.isArray(v.squad))throw Error();data=v;try{localStorage.setItem(cacheKey,JSON.stringify(v))}catch{}}catch{}finally{busy=false;render();window.dispatchEvent(new Event('hub-form-ready'))}}
q('#player-search').addEventListener('input',renderSquad);q('#position-filter').addEventListener('change',renderSquad);
let view='fixtures';
function applyView(){
 const women=selected==='women';
 for(const b of document.querySelectorAll('[data-match-view]'))b.setAttribute('aria-pressed',String(b.dataset.matchView===view));
 q('#fixture-panel').hidden=women||view!=='fixtures';
 q('#season-results').hidden=women||view!=='results';
 q('#live-panel').hidden=women||view!=='live';
 q('#urc-table-panel').hidden=view!=='standings'||selected==='europe'||women;
 q('#europe-table-panel').hidden=view!=='standings'||selected==='urc'||women;
 window.HubWomen.show(women?view:'');
}
function setView(v){view=['fixtures','results','standings','live'].includes(v)?v:'fixtures';applyView()}
window.HubMatchView={set:setView};
function readRoute(){
 if(!location.hash.startsWith('#matches?'))return;
 const params=new URLSearchParams(location.hash.split('?')[1]),comp=params.get('comp');
 if(['all','urc','europe','women'].includes(comp))document.querySelector('[data-comp="'+comp+'"]').click();
 setView(params.get('view')||'fixtures');
}
function rememberView(event){
 if(!event.isTrusted||location.hash.split('?')[0]!=='#matches')return;
 history.replaceState(null,'','#matches?'+new URLSearchParams({view,comp:selected}));
}
document.querySelectorAll('[data-match-view]').forEach(b=>b.onclick=event=>{
 setView(b.dataset.matchView);
 rememberView(event);
});
document.querySelectorAll('[data-comp]').forEach(b=>b.addEventListener('click',event=>{
 selected=b.dataset.comp;
 renderResults();
 applyView();
 rememberView(event);
}));
q('#home-urc-link').href='#matches?view=standings&comp=urc';
window.addEventListener('hashchange',readRoute);readRoute();applyView();
function renderPlayer(){
 if(!location.hash.startsWith('#player?'))return;
 const params=new URLSearchParams(location.hash.split('?')[1]),team=squadGroups.includes(params.get('team'))?params.get('team'):'men';
 const root=q('#player-detail'),directory=squadDirectory(team),player=squadPlayers(team).find(entry=>playerKey(entry.name)===playerKey(params.get('name')));
 const back=q('#player-back'),match=params.get('match'),place=params.get('place');
 const fromSheet=match&&/^(pitch|list)-\d+$/.test(place);
 back.textContent=fromSheet?'← Back to team sheet':'← Squad';
 back.href=fromSheet?'#match?'+new URLSearchParams({id:match,lineup:place}):'#teams?'+new URLSearchParams({team});
 back.onclick=event=>{
  if(!fromSheet||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(history.state?.previousSheet===back.hash)history.back();
  else location.replace(back.href);
 };
 root.replaceChildren();
 if(!player){
  root.append(el('h2','Player unavailable'),el('p','Refresh the squad or return to the directory.','muted'));
  return;
 }
 root.append(window.HubTeamData.avatar(player.name,true),el('h2',player.name),el('p',player.position||'Position not listed','muted'),el('p',player.selectionOnly?'Named in available team sheet · current squad membership not confirmed':'Saved roster · '+directory.asOf,'feedstatus'));
 const official=el('a','Official squad profiles ↗','link');
 official.href=directory.source;
 official.target='_blank';
 official.rel='noopener noreferrer';
 root.append(official);
 window.HubTeamData.playerInfo(root,player.name);
 root.append(el('p','Career totals and live player statistics are unavailable. The official profile has further career information.','muted'));
}
window.addEventListener('hashchange',event=>{
 renderPlayer();
 if(location.hash.startsWith('#player?')&&event.oldURL&&new URL(event.oldURL).hash===q('#player-back').hash&&q('#player-back').hash.startsWith('#match?')){
  history.replaceState({previousSheet:q('#player-back').hash},'');
 }
 if(location.hash==='#teams')renderSquad();
});q('#refresh').addEventListener('click',refresh);render();refresh();refreshStandings();formLabel();refreshForm();q('#refresh').addEventListener('click',refreshForm);setInterval(()=>{if(!document.hidden)refreshForm()},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshForm()});q('#refresh').addEventListener('click',refreshStandings);setInterval(()=>{if(!document.hidden)refreshStandings()},120000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshStandings()});document.querySelector('[data-match-view=standings]').addEventListener('click',refreshStandings);
})();
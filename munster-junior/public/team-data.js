(()=>{
'use strict';
const data=window.HubPublished;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const canon=s=>norm(window.MunsterCrests?.resolve(s)?.name||s);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const external=(label,url)=>{const a=el('a',label,'link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function lookup(f,teams){return data.matches.find(m=>m.competition===f.competition&&m.date===String(f.date).slice(0,10)&&canon(m.home)===canon(teams[0])&&canon(m.away)===canon(teams[1]))||null}
const officialNews=/^https:\/\/www\.munsterrugby\.ie\/news\/[a-z0-9-]+\/?$/i;
function applyAnnouncements(sheets){
 if(!Array.isArray(sheets))return;
 for(const sheet of sheets){
  const players=sheet?.lineups?.Munster;
  if(!Array.isArray(players)||players.length!==23||!players.every((p,i)=>p?.number===i+1&&text(p.name,80))||new Set(players.map(p=>norm(p.name))).size!==23)continue;
  const {date,competition,home,away,source,published}=sheet;
  if(!officialNews.test(source)||!['urc','europe'].includes(competition)||!validTime(date)||!validTime(published)||!text(home,100)||!text(away,100)||![home,away].some(t=>canon(t)==='munster'))continue;
  const prior=lookup(sheet,[home,away]);
  if(prior?.published>published)continue;
  const record={date,competition,home,away,source,published,lineups:{...prior?.lineups,Munster:players}};
  if(prior)Object.assign(prior,record);
  else data.matches.push(record);
 }
}
function useProvider(match,players,started){
 if(!players?.length)return false;
 return !officialNews.test(match?.source)||(players.length===23&&started);
}
function profile(name){const key=Object.keys(data.profiles).find(n=>norm(n)===norm(name));return key?data.profiles[key]:null}
function selectionRecords(){
 const key=m=>[m.competition,String(m.date).slice(0,10),canon(m.home),canon(m.away)].join('|');
 const matches=new Map(data.matches.map(m=>[key(m),{match:m,players:m.lineups.Munster||[]}]));
 for(const entry of selections){
  if(!entry?.match||!Array.isArray(entry.players))continue;
  const id=key(entry.match);
  if(useProvider(matches.get(id)?.match,entry.players,entry.started))matches.set(id,entry);
 }
 return [...matches.values()];
}
function selected(name){return selectionRecords().flatMap(({match,players})=>players.filter(p=>norm(p.name)===norm(name)).map(p=>({...p,match}))).sort((a,b)=>String(b.match.date).localeCompare(String(a.match.date)))}
function selectedPlayers(){return [...new Map(selectionRecords().flatMap(({players})=>players.map(p=>[norm(p.name),{name:p.name,position:'',selectionOnly:true}]))).values()]}
function avatar(name,large=false){const span=el('span',null,'player-initials'+(large?' player-detail-avatar':''));const initials=el('span',String(name).split(/\s+/).slice(0,2).map(x=>x[0]).join(''));span.append(initials);const p=profile(name);if(p?.image){const img=el('img');img.alt='';img.decoding='async';img.hidden=true;img.referrerPolicy='no-referrer';img.addEventListener('load',()=>{img.hidden=false;initials.hidden=true},{once:true});img.addEventListener('error',()=>img.remove(),{once:true});span.append(img);img.src=p.image}return span}
function playerLink(p,team,part='list'){
 const label=p.name+(p.captain?' (C)':'');
 if(canon(team)!=='munster')return el('span',label);
 const a=el('a',label),place=part+'-'+p.number;
 const match=new URLSearchParams(location.hash.split('?')[1]).get('id');
 a.dataset.place=place;
 a.href='#player?'+new URLSearchParams({name:p.name,match,place});
 a.onclick=event=>{
  if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  // Keep the original match entry in history so native Back and the app agree.
  const hash='#match?'+new URLSearchParams({id:match,lineup:place});
  history.replaceState({...history.state,lineupOffset:a.getBoundingClientRect().top},'',hash);
 };
 return a;
}
const positions=['Loosehead prop','Hooker','Tighthead prop','Lock','Lock','Blindside flanker','Openside flanker','Number 8','Scrum-half','Fly-half','Left wing','Inside centre','Outside centre','Right wing','Full-back'];
let lastFixture='',lastTeam='';
function renderLineups(root,f,teams){
 const original=lookup(f,teams),v=summary(f,teams);
 if(!original&&!Object.values(v?.lineups||{}).some(p=>p.length))return false;
 const info=el('p',null,'feedstatus');
 root.append(el('h3','Announced teams'),info);
 const tabs=el('div',null,'insight-tabs'),content=el('div');
 const fixture=[f.competition,String(f.date).slice(0,10),...teams].join('|');
 if(fixture!==lastFixture){lastFixture=fixture;lastTeam=''}
 let chosen=lastTeam||teams.find(t=>canon(t)==='munster')||teams[0];
 function draw(){
  content.replaceChildren();info.replaceChildren();
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.team===chosen));
  const team=chosen;
  const findSide=lineups=>Object.entries(lineups||{}).find(([name])=>canon(name)===canon(team))?.[1];
  const published=findSide(original?.lineups),provider=findSide(v?.lineups);
  const fromProvider=useProvider(published?.length?original:null,provider,v?.live||v?.final||f.live||f.final);
  const players=fromProvider?provider:published;
  if(!players?.length){content.append(el('p','This team’s lineup has not been supplied.','muted'));return}
  if(fromProvider){
   info.append(external('ESPN ↗',v.url),' · '+(v.status==='source'?'checked ':'saved ')+new Date(v.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'}));
  }else{
   const munster=canon(team)==='munster',url=munster?original.source:original.opponentSource||original.source;
   const source=officialNews.test(url)?'Munster Rugby':!munster&&original.opponentSource?team:'Published';
   info.append(external(source+' team announcement',url),' · '+new Date(original.published).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric'}));
  }
  const pitch=el('div',null,'lineup-pitch');
  for(const group of [[1,2,3],[4,5],[6,8,7],[9,10],[11,12,13,14],[15]]){
   const row=el('div',null,'lineup-pitch-row');
   for(const number of group){const p=players.find(x=>x.number===number);if(!p)continue;const cell=el('div',null,'lineup-player');cell.append(el('b',p.number,'lineup-number'),playerLink(p,team,'pitch'));row.append(cell)}pitch.append(row)
  }
  content.append(pitch,el('h3','Starting XV'));
  for(const p of players.filter(p=>p.number<=15)){const line=el('div',null,'lineup-list-row'),name=el('div');name.append(playerLink(p,team),el('small',positions[p.number-1]));line.append(el('b',p.number),name);content.append(line)}
  content.append(el('h3','Replacements'));
  for(const p of players.filter(p=>p.number>15)){const line=el('div',null,'lineup-list-row');line.append(el('b',p.number),playerLink(p,team));content.append(line)}
 }
 for(const t of teams){const b=el('button',t);b.type='button';b.dataset.team=t;b.onclick=()=>{lastTeam=chosen=t;draw()};tabs.append(b)}
 root.append(tabs,content);if(original?.crossCheck)root.append(external('Match report ↗',original.crossCheck));draw();return true
}
function matchInfo(root,f,teams){
 const m=lookup(f,teams);if(!m?.broadcast)return;
 const box=el('div',null,'detail-section');
 box.append(el('h3','Broadcast & match officials'),el('p',m.broadcast),el('p','Referee: '+m.referee));
 if(m.highlightId){
  const play=el('button','Watch match highlights','link match-highlights');
  play.type='button';
  play.dataset.video=m.highlightId;
  play.dataset.videoTitle='Highlights | '+teams.join(' v ');
  play.setAttribute('aria-haspopup','dialog');
  box.append(play);
 }
 box.append(el('p','Published match information · '+m.published,'feedstatus'));
 root.append(box);
}
function playerInfo(root,name){
 const player=profile(name),rows=selected(name);
 if(player){
  if(player.image){
   root.append(el('p','Official squad portrait · '+player.photoDate,'feedstatus'),external('Photo source ↗',player.photoSource));
  }
  if(player.facts&&Object.keys(player.facts).length){
   const facts=el('div',null,'detail-section');
   facts.append(el('h3','Player information'));
   for(const [label,value] of Object.entries(player.facts)){
    const row=el('p');
    row.append(el('strong',label+' · '),document.createTextNode(value));
    facts.append(row);
   }
   facts.append(el('p','Official profile checked '+player.checkedAt,'feedstatus'));
   root.append(facts);
  }
  if(player.profile)root.append(external('Individual official profile ↗',player.profile));
 }
 const section=el('div',null,'detail-section');
 section.append(el('h3','Recorded match selections'),el('p','Available published and retrieved team sheets only; not total appearances or playing minutes.','feedstatus'));
 if(rows.length){
  const counts=el('div',null,'season-stats');
  for(const [value,label] of [[rows.length,'Named squads'],[rows.filter(row=>row.number<=15).length,'Starts named'],[rows.filter(row=>row.number>15).length,'Bench named']]){
   const stat=el('div',null,'season-stat');
   stat.append(el('b',value),el('small',label));
   counts.append(stat);
  }
  section.append(counts);
 }
 if(!rows.length)section.append(el('p','No selections in the available team sheets.','muted'));
 for(const row of rows){
  const link=el('a',null,'lineup-list-row'),description=el('div');
  link.href=window.HubMatch.href({competition:row.match.competition,date:row.match.date,home:row.match.home,away:row.match.away,title:row.match.home+' v '+row.match.away});
  description.append(el('strong',row.match.home+' v '+row.match.away),el('small',String(row.match.date).slice(0,10)+' · '+(row.number<=15?'Starter':'Replacement')));
  link.append(el('b',row.number),description);
  section.append(link);
 }
 root.append(section);
}

const summaries=new Map(),pending=new Map();
const selectionKey='hub-match-selections-v1',summaryStorageKey='hub-match-summaries-v1';
const summaryLimit=40,summaryStorageLimit=750000;
let selections=[];
try{
 const saved=JSON.parse(localStorage.getItem(selectionKey));
 if(Array.isArray(saved))selections=saved.filter(value=>value&&value.match&&Array.isArray(value.players)).slice(-40);
}catch{}
const summaryKey=fixture=>fixture?.source==='ESPN'&&['urc','europe'].includes(fixture.competition)&&/^\d{1,12}$/.test(String(fixture.id))?fixture.competition+'|'+fixture.id:null;
const validTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const text=(value,length)=>typeof value==='string'&&value.length>0&&value.length<=length;
function validSummary(value){
 if(!value||!summaryKey(value)||!validTime(value.date)||!validTime(value.checkedAt))return false;
 if(!text(value.home,100)||!text(value.away,100)||canon(value.home)===canon(value.away))return false;
 if(!['source','saved'].includes(value.status))return false;
 if(value.eventsStatus!==undefined&&!['source','saved','unavailable'].includes(value.eventsStatus))return false;
 if(value.eventsCheckedAt!==undefined&&value.eventsCheckedAt!==null&&!validTime(value.eventsCheckedAt))return false;
 if(value.eventsStatus==='source'&&!validTime(value.eventsCheckedAt))return false;
 if(!value.lineups||typeof value.lineups!=='object'||Array.isArray(value.lineups))return false;
 const lineupTeams=Object.keys(value.lineups),teams=[canon(value.home),canon(value.away)];
 if(lineupTeams.length>2||new Set(lineupTeams.map(canon)).size!==lineupTeams.length)return false;
 for(const [team,players] of Object.entries(value.lineups)){
  if(!teams.includes(canon(team))||!Array.isArray(players)||players.length>23)return false;
  if(!players.every(player=>Number.isInteger(player?.number)&&player.number>=1&&player.number<=23&&text(player.name,100)))return false;
  if(new Set(players.map(player=>player.number)).size!==players.length)return false;
 }
 if(!Array.isArray(value.stats)||value.stats.length>80)return false;
 if(!value.stats.every(stat=>text(stat?.label,60)&&text(stat.home,40)&&text(stat.away,40)))return false;
 if(value.events!==undefined){
  if(!Array.isArray(value.events)||value.events.length>500)return false;
  if(!value.events.every(event=>
   text(event?.type,60)&&text(event.team,100)&&teams.includes(canon(event.team))&&
   Number.isInteger(event.minute)&&event.minute>=0&&event.minute<=130&&
   (!event.player||text(event.player,100))
  ))return false;
 }
 if(value.previousMatches!==undefined){
  if(!Array.isArray(value.previousMatches)||value.previousMatches.length>30)return false;
  if(!value.previousMatches.every(match=>
   match?.final===true&&text(match.id,12)&&/^\d+$/.test(match.id)&&
   ['urc','europe','prem','top14','challenge'].includes(match.competition)&&
   text(match.home,100)&&text(match.away,100)&&canon(match.home)!==canon(match.away)&&
   validTime(match.date)&&Date.parse(match.date)<Date.parse(value.date)&&
   Number.isInteger(match.homeScore)&&match.homeScore>=0&&Number.isInteger(match.awayScore)&&match.awayScore>=0
  ))return false;
 }
 const league=value.competition==='urc'?'270557':'271937';
 return value.url==='https://www.espn.com/rugby/lineups/_/gameId/'+value.id+'/league/'+league;
}

function hasContent(value){return !!value&&(Object.values(value.lineups).some(players=>players.length)||value.stats.length||value.events?.length||value.previousMatches?.length)}
function summaryInterval(value,fixture){
 if(value?.live||fixture?.live)return 60000;
 if(value?.status!=='source'||['saved','unavailable'].includes(value?.eventsStatus))return 120000;
 return value.final?3600000:300000;
}
function qualifySummary(value,fixture){
 if(!value)return null;
 const age=Date.now()-Date.parse(value.checkedAt);
 const maxAge=value.live||fixture?.live?180000:summaryInterval(value,fixture);
 return value.status==='source'&&(!Number.isFinite(age)||age < -60000||age>maxAge)?{...value,status:'saved'}:value;
}
function matchesFixture(value,fixture,teams){
 return value&&value.id===String(fixture.id)&&value.competition===fixture.competition&&canon(value.home)===canon(teams[0])&&canon(value.away)===canon(teams[1])&&String(value.date).slice(0,10)===String(fixture.date).slice(0,10);
}
function persistSummaries(){
 const values=[...summaries.values()].map(entry=>entry.value).filter(value=>validSummary(value)&&hasContent(value)).sort((a,b)=>Date.parse(b.checkedAt)-Date.parse(a.checkedAt)).slice(0,summaryLimit);
 let serialized=JSON.stringify(values);
 while(serialized.length>summaryStorageLimit&&values.length){values.pop();serialized=JSON.stringify(values)}
 try{localStorage.setItem(summaryStorageKey,serialized)}catch{}
}
try{
 const serialized=localStorage.getItem(summaryStorageKey);
 const saved=serialized&&serialized.length<=summaryStorageLimit?JSON.parse(serialized):[];
 if(Array.isArray(saved)){
  for(const value of saved.slice(0,summaryLimit)){
   if(validSummary(value)&&hasContent(value))summaries.set(summaryKey({...value,source:'ESPN'}),{value:{...value,status:'saved'},until:0});
  }
 }
}catch{}
function remember(value){
 const pair=Object.entries(value.lineups||{}).find(([name])=>canon(name)==='munster');
 if(!pair)return;
 const match={id:value.id,competition:value.competition,date:value.date,home:value.home,away:value.away,source:'ESPN'};
 selections=selections.filter(entry=>entry.match.id!==match.id||entry.match.competition!==match.competition);
 selections.push({match,players:pair[1],started:!!(value.live||value.final),checkedAt:value.checkedAt});
 selections=selections.slice(-40);
 try{localStorage.setItem(selectionKey,JSON.stringify(selections))}catch{}
}
function statsFixture(fixture){
 if(['URC','Munster Rugby','API-Sports'].includes(fixture?.source)&&/^\d{1,12}$/.test(fixture.espnId))
  return {...fixture,source:'ESPN',id:fixture.espnId};
 return fixture;
}
function summary(fixture,teams){
 fixture=statsFixture(fixture);
 const key=summaryKey(fixture),value=key&&summaries.get(key)?.value;
 return matchesFixture(value,fixture,teams)?qualifySummary(value,fixture):null;
}
function requestSummary(fixture,teams,onUpdate){
 fixture=statsFixture(fixture);
 const key=summaryKey(fixture);
 if(!key)return false;
 const cached=summaries.get(key);
 const previous=matchesFixture(cached?.value,fixture,teams)?cached.value:null;
 // A rescheduled or corrected fixture must never inherit an unrelated cache entry.
 if(cached&&(!cached.value||previous)&&Date.now()<cached.until)return false;
 if(!pending.has(key)){
  const job=(async()=>{
   let value=null;
   try{
    const response=await fetch('/api/senior-match?'+new URLSearchParams({competition:fixture.competition,id:String(fixture.id)}),{cache:'no-store',signal:AbortSignal.timeout(16000)});
    if(response.ok){
     const received=await response.json();
     if(validSummary(received)&&matchesFixture(received,fixture,teams)){
      // A current source response can correct or remove old fields as one record.
      // An empty saved/unavailable response cannot erase a verified team sheet.
      if((received.status==='source'||hasContent(received))&&(!previous||Date.parse(received.checkedAt)>=Date.parse(previous.checkedAt)))value=qualifySummary(received,fixture);
     }
    }
   }catch{}
   if(!value&&previous)value={...previous,status:'saved'};
   summaries.delete(key);
   summaries.set(key,{value,until:Date.now()+summaryInterval(value,fixture)});
   if(value)remember(value);
   while(summaries.size>summaryLimit)summaries.delete(summaries.keys().next().value);
   persistSummaries();
   pending.delete(key);
  })();
  pending.set(key,job);
 }
 pending.get(key).then(()=>{if(onUpdate)onUpdate()});
 return true;
}
const comparisonCache=new Map(),checking=new Map();
const comparisonStorage='hub-urc-comparisons-v1';
function comparisonKey(f){
 const id=f.source==='URC'?f.id:f.urcId;
 return f.competition==='urc'&&/^\d{1,10}$/.test(id)&&(f.final||f.live)&&Number.isInteger(f.homeScore)&&Number.isInteger(f.awayScore)?
  [id,String(f.date).slice(0,10),f.homeScore,f.awayScore,f.final?'ft':'play'].join('|'):null;
}
function matchesScore(data,f,teams){
 return data?.source==='URC'&&validTime(data.checkedAt)&&Date.parse(data.checkedAt)<=Date.now()+60000&&
  matchesFixture(data,{...f,id:f.source==='URC'?f.id:f.urcId},teams)&&data.final===!!f.final&&
  data.homeScore===f.homeScore&&data.awayScore===f.awayScore&&
  Array.isArray(data.stats)&&data.stats.length>0&&data.stats.length<=40&&
  data.stats.every(row=>text(row?.label,60)&&text(row.home,20)&&text(row.away,20));
}
try{
 const saved=JSON.parse(localStorage.getItem(comparisonStorage));
 if(Array.isArray(saved))for(const [key,value] of saved.slice(0,12)){
  if(typeof key==='string')comparisonCache.set(key,{value:{...value,status:'saved'},until:0});
 }
}catch{}
function requestStats(f,teams,onUpdate){
 const key=comparisonKey(f);
 if(!key)return false;
 const cached=comparisonCache.get(key);
 if(cached?.until>Date.now())return false;
 if(!checking.has(key)){
  const job=(async()=>{
   let value=null;
   try{
    const r=await fetch('/api/urc-stats?id='+key.split('|')[0],{cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(r.ok){
     const result=await r.json();
     if(matchesScore(result,f,teams))value=result;
    }
   }catch{}
   if(!value&&matchesScore(cached?.value,f,teams))value={...cached.value,status:'saved'};
   comparisonCache.delete(key);
   comparisonCache.set(key,{value,until:Date.now()+(value?.status==='source'&&f.final?3600000:45000)});
   while(comparisonCache.size>20)comparisonCache.delete(comparisonCache.keys().next().value);
   try{
    const saved=[...comparisonCache].filter(([,v])=>v.value).slice(-12).map(([k,v])=>[k,v.value]);
    localStorage.setItem(comparisonStorage,JSON.stringify(saved));
   }catch{}
  })().finally(()=>checking.delete(key));
  checking.set(key,job);
 }
 checking.get(key).then(onUpdate);
 return true;
}
function renderStats(root,f,teams){
 const official=comparisonCache.get(comparisonKey(f))?.value;
 const urc=matchesScore(official,f,teams);
 const v=urc?official:summary(f,teams);
 if(!v?.stats?.length)return false;
 const saved=v.status!=='source'||navigator.onLine===false||(!f.final&&(f.feedStatus==='saved'||Date.now()-Date.parse(v.checkedAt)>180000));
 const box=el('section',null,'stat-panel');
 const stamp=new Date(v.checkedAt).toLocaleString('en-IE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Dublin'});
 box.append(el('h3','Match statistics'),el('p',(urc?'URC':'ESPN')+' · '+(saved?'Saved ':'Checked ')+stamp+' Irish time','feedstatus'));
 const heads=el('div',null,'stat-compare-row stat-head');
 heads.append(el('strong',teams[0]),el('span',f.final?'Full time':saved||!f.live?'Last check':'In play'),el('strong',teams[1]));
 box.append(heads);
 for(const x of v.stats){
  const row=el('div',null,'stat-compare-row');
  row.append(el('b',x.home),el('span',x.label),el('b',x.away));
  if([x.home,x.away].every(x=>/^\d+(?:\.\d+)?%?$/.test(x))){
   const a=parseFloat(x.home),b=parseFloat(x.away);
   if(a+b>0){
    const bar=el('div',null,'stat-bar');
    bar.setAttribute('aria-hidden','true');
    bar.style.setProperty('--share',100*a/(a+b)+'%');
    row.append(bar);
   }
  }
  box.append(row);
 }
 if(!urc)box.append(external('ESPN match information ↗',v.url));
 root.append(box);
 return true;
}
function renderEvents(root,fixture,teams){
 const value=summary(fixture,teams),checkedAt=value?.eventsCheckedAt||value?.checkedAt;
 const age=Date.now()-Date.parse(checkedAt);
 const source=value?.status==='source'&&(value.eventsStatus||value.status)==='source'&&age>=-60000&&age<=(value.live||fixture.live?180000:summaryInterval(value,fixture));
 const game={...fixture,home:teams[0],away:teams[1]};
 const observations=window.HubPlay?.observe(game)||[];
 const events=value?.events||[];
 const {rows,matches}=window.HubPlay?.timeline(game,events)||{rows:events,matches:false};
 if(!rows.length&&!observations.length)return false;
 const title=el('h3',fixture.live&&fixture.feedStatus==='source'?'Live timeline':'Match timeline');
 root.append(title);
 if(rows.length){
  const checkedLabel=new Date(checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const label=source?'ESPN · Checked ':'Saved events · ESPN · ';
  root.append(el('p',label+checkedLabel+' Irish time · '+(matches?'Running scores in home–away order.':'Partial play record. Running scores unavailable.'),'feedstatus'));
  const list=el('ol',null,'play-timeline');
  for(const event of fixture.live?[...rows].reverse():rows){
   const colour=event.type==='Yellow card'?' caution':event.type==='Red card'?' dismissal':'';
   const row=el('li',null,'play-entry'+colour),info=el('div');
   info.append(el('strong',event.type),el('small',event.team+(event.player?' · '+event.player:'')));
   const badge=event.score&&event.points?event.score:event.points?'+'+event.points:'';
   row.append(el('time',event.minute+'′'),info,el('b',badge));
   list.append(row);
  }
  root.append(list);
 }
 if(observations.length&&(!rows.length||!matches)){
  const section=el('section',null,'play-checks');
  section.append(el('h3','Score checks'),el('p','Recorded while this tab was open. Irish times show when the score was checked.','feedstatus'));
  const list=el('ol',null,'play-timeline');
  for(const item of [...observations].reverse()){
   const at=new Date(item.at).toLocaleTimeString('en-IE',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit',hour12:false});
   const row=el('li',null,'play-entry'),info=el('div');
   info.append(el('strong',item.type),el('small',item.source));
   row.append(el('time',at),info,el('b',item.score));
   list.append(row);
  }
  section.append(list);root.append(section);
 }
 return true;
}
window.HubTeamData={applyAnnouncements,lookup,profile,selected,selectedPlayers,avatar,renderLineups,matchInfo,playerInfo,summary,requestSummary,requestStats,renderStats,renderEvents};
})();
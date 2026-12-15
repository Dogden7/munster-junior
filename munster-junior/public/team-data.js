(()=>{
'use strict';
const data=window.HubPublished;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const canon=s=>norm(window.MunsterCrests?.resolve(s)?.name||s);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const external=(label,url)=>{const a=el('a',label,'link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function lookup(f,teams){return data.matches.find(m=>m.competition===f.competition&&m.date===String(f.date).slice(0,10)&&canon(m.home)===canon(teams[0])&&canon(m.away)===canon(teams[1]))||null}
function profile(name){const key=Object.keys(data.profiles).find(n=>norm(n)===norm(name));return key?data.profiles[key]:null}
function selectionRecords(){
 const key=m=>[m.competition,String(m.date).slice(0,10),canon(m.home),canon(m.away)].join('|');
 const matches=new Map(data.matches.map(m=>[key(m),{match:m,players:m.lineups.Munster||[]}]));
 for(const entry of selections){if(!entry?.match||!Array.isArray(entry.players))continue;matches.set(key(entry.match),entry)}
 return [...matches.values()];
}
function selected(name){return selectionRecords().flatMap(({match,players})=>players.filter(p=>norm(p.name)===norm(name)).map(p=>({...p,match}))).sort((a,b)=>String(b.match.date).localeCompare(String(a.match.date)))}
function selectedPlayers(){return [...new Map(selectionRecords().flatMap(({players})=>players.map(p=>[norm(p.name),{name:p.name,position:'',selectionOnly:true}]))).values()]}
function avatar(name,large=false){const span=el('span',null,'player-initials'+(large?' player-detail-avatar':''));const initials=el('span',String(name).split(/\s+/).slice(0,2).map(x=>x[0]).join(''));span.append(initials);const p=profile(name);if(p?.image){const img=el('img');img.alt='';img.loading='lazy';img.decoding='async';img.hidden=true;img.referrerPolicy='no-referrer';img.addEventListener('load',()=>{img.hidden=false;initials.hidden=true},{once:true});img.addEventListener('error',()=>img.remove(),{once:true});span.append(img);img.src=p.image}return span}
function playerLink(p,team){if(canon(team)!=='munster')return el('span',p.name+(p.captain?' (C)':''));const a=el('a',p.name+(p.captain?' (C)':''));a.href='#player?'+new URLSearchParams({name:p.name});return a}
const positions=['Loosehead prop','Hooker','Tighthead prop','Lock','Lock','Blindside flanker','Openside flanker','Number 8','Scrum-half','Fly-half','Left wing','Inside centre','Outside centre','Right wing','Full-back'];
function renderLineups(root,f,teams){
 const original=lookup(f,teams),v=summary(f,teams);const hasProvider=v&&Object.keys(v.lineups).length;
 const m=hasProvider?{...original,lineups:{...(original?.lineups||{}),...Object.fromEntries(Object.entries(v.lineups).map(([name,players])=>[teams.find(t=>canon(t)===canon(name))||name,players]))}}:original;if(!m)return false;
 root.append(el('h3','Announced teams'),el('p',hasProvider?'ESPN · '+(v.status==='source'?'checked ':'saved ')+new Date(v.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'})+' · named players, not substitution minutes.':'Published '+m.published+' · starting XV and named replacements, not a record of substitutions.','feedstatus'));
 const tabs=el('div',null,'insight-tabs'),content=el('div');let chosen=teams.find(t=>canon(t)==='munster')||teams[0];
 function draw(){
  content.replaceChildren();for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.team===chosen));
  const team=Object.keys(m.lineups).find(t=>canon(t)===canon(chosen));const players=m.lineups[team]||[];if(!players.length){content.append(el('p','This team’s lineup has not been supplied.','muted'));return}
  if(hasProvider&&!Object.keys(v.lineups).some(t=>canon(t)===canon(chosen)))content.append(el('p','Published fallback lineup.','feedstatus'));
  const pitch=el('div',null,'lineup-pitch');
  for(const group of [[1,2,3],[4,5],[6,8,7],[9,10],[11,12,13,14],[15]]){
   const row=el('div',null,'lineup-pitch-row');
   for(const number of group){const p=players.find(x=>x.number===number);if(!p)continue;const cell=el('div',null,'lineup-player');cell.append(el('b',p.number,'lineup-number'),playerLink(p,team));row.append(cell)}pitch.append(row)
  }
  content.append(pitch,el('h3','Starting XV'));
  for(const p of players.filter(p=>p.number<=15)){const line=el('div',null,'lineup-list-row'),name=el('div');name.append(playerLink(p,team),el('small',positions[p.number-1]));line.append(el('b',p.number),name);content.append(line)}
  content.append(el('h3','Replacements'));
  for(const p of players.filter(p=>p.number>15)){const line=el('div',null,'lineup-list-row');line.append(el('b',p.number),playerLink(p,team));content.append(line)}
 }
 for(const t of teams){const b=el('button',t);b.type='button';b.dataset.team=t;b.onclick=()=>{chosen=t;draw()};tabs.append(b)}
 root.append(tabs,content);if(hasProvider)root.append(external('ESPN match lineup ↗',v.url));if(original?.source)root.append(external('Published team announcement ↗',original.source));if(original?.crossCheck)root.append(external('Match report ↗',original.crossCheck));draw();return true
}
function matchInfo(root,f,teams){const m=lookup(f,teams);if(!m)return;const box=el('div',null,'detail-section');box.append(el('h3','Broadcast & match officials'),el('p',m.broadcast),el('p','Referee: '+m.referee),external('Match highlights ↗',m.highlights),el('p','Published match information · '+m.published,'feedstatus'));root.append(box)}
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

const summaries=new Map(),pending=new Map(),selectionKey='hub-match-selections-v1';
let selections=[];try{const saved=JSON.parse(localStorage.getItem(selectionKey));if(Array.isArray(saved))selections=saved.filter(x=>x&&x.match&&Array.isArray(x.players)).slice(-40)}catch{}
const summaryKey=f=>f?.source==='ESPN'&&['urc','europe'].includes(f.competition)&&/^\d{1,12}$/.test(String(f.id))?f.competition+'|'+f.id:null;
function matchesFixture(v,f,teams){return v&&v.id===String(f.id)&&v.competition===f.competition&&canon(v.home)===canon(teams[0])&&canon(v.away)===canon(teams[1])&&String(v.date).slice(0,10)===String(f.date).slice(0,10)}
function remember(v){const pair=Object.entries(v.lineups||{}).find(([name])=>canon(name)==='munster');if(!pair)return;const match={id:v.id,competition:v.competition,date:v.date,home:v.home,away:v.away,source:'ESPN'};
 selections=selections.filter(x=>x.match.id!==match.id||x.match.competition!==match.competition);selections.push({match,players:pair[1],checkedAt:v.checkedAt});selections=selections.slice(-40);try{localStorage.setItem(selectionKey,JSON.stringify(selections))}catch{}
}
function summary(f,teams){const key=summaryKey(f),v=key&&summaries.get(key)?.value;return matchesFixture(v,f,teams)?v:null}
function requestSummary(f,teams,onUpdate){
 const key=summaryKey(f);if(!key)return false;const cached=summaries.get(key);
 if(cached&&Date.now()<cached.until)return false;
 if(!pending.has(key)){
  const job=(async()=>{let value=null;try{const r=await fetch('/api/senior-match?'+new URLSearchParams({competition:f.competition,id:String(f.id)}),{cache:'no-store',signal:AbortSignal.timeout(16000)});if(r.ok){const v=await r.json();if(matchesFixture(v,f,teams)&&v.lineups&&Array.isArray(v.stats))value=v}}catch{}
   if(!value&&cached?.value)value={...cached.value,status:'saved'};
   summaries.set(key,{value,until:Date.now()+(value?.final?3600000:value?.status==='source'?300000:120000)});if(value)remember(value);while(summaries.size>40)summaries.delete(summaries.keys().next().value);pending.delete(key);
  })();pending.set(key,job);
 }
 pending.get(key).then(()=>{if(onUpdate)onUpdate()});return true;
}
function renderStats(root,f,teams){const v=summary(f,teams);if(!v?.stats?.length)return false;root.append(el('h3','Match statistics'),el('p',(v.status==='source'?'Source checked ':'Saved data · ')+(v.checkedAt?new Date(v.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'}):'time unavailable')+' · ESPN · only supplied comparisons are shown.','feedstatus'));
 const heads=el('div',null,'stat-compare-row');heads.append(el('strong',teams[0]),el('span',''),el('strong',teams[1]));root.append(heads);
 for(const x of v.stats){const row=el('div',null,'stat-compare-row');row.append(el('b',x.home),el('span',x.label),el('b',x.away));root.append(row)}root.append(external('ESPN match information ↗',v.url));return true}

function renderEvents(root,f,teams){const v=summary(f,teams);if(!v?.events?.length)return false;root.append(el('h3','Match events'),el('p',(v.status==='source'?'Source checked ':'Saved data · ')+(v.checkedAt?new Date(v.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'}):'time unavailable')+' · ESPN · '+(v.eventsReconciled?'Scoring events match the supplied final score.':'Available events only; the scoring record may be incomplete.'),'feedstatus'));for(const x of v.events){const row=el('div',null,'insight-result'),info=el('div');info.append(el('strong',x.type),el('small',x.team+(x.player?' · '+x.player:'')));row.append(info,el('b',x.minute+'′'));root.append(row)}return true}
window.HubTeamData={lookup,profile,selected,selectedPlayers,avatar,renderLineups,matchInfo,playerInfo,summary,requestSummary,renderStats,renderEvents};
})();
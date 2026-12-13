(()=>{
'use strict';
const data=window.HubPublished;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const canon=s=>norm(window.MunsterCrests?.resolve(s)?.name||s);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const external=(label,url)=>{const a=el('a',label,'link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function lookup(f,teams){return data.matches.find(m=>m.competition===f.competition&&m.date===String(f.date).slice(0,10)&&canon(m.home)===canon(teams[0])&&canon(m.away)===canon(teams[1]))||null}
function profile(name){const key=Object.keys(data.profiles).find(n=>norm(n)===norm(name));return key?data.profiles[key]:null}
function selected(name){return data.matches.flatMap(m=>(m.lineups.Munster||[]).filter(p=>norm(p.name)===norm(name)).map(p=>({...p,match:m})))}
function avatar(name,large=false){const span=el('span',null,'player-initials'+(large?' player-detail-avatar':''));const initials=el('span',String(name).split(/\s+/).slice(0,2).map(x=>x[0]).join(''));span.append(initials);const p=profile(name);if(p?.image){const img=el('img');img.alt='';img.hidden=true;img.referrerPolicy='no-referrer';img.addEventListener('load',()=>{img.hidden=false;initials.hidden=true},{once:true});img.addEventListener('error',()=>img.remove(),{once:true});span.append(img);img.src=p.image}return span}
function playerLink(p,team){if(canon(team)!=='munster')return el('span',p.name+(p.captain?' (C)':''));const a=el('a',p.name+(p.captain?' (C)':''));a.href='#player?'+new URLSearchParams({name:p.name});return a}
const positions=['Loosehead prop','Hooker','Tighthead prop','Lock','Lock','Blindside flanker','Openside flanker','Number 8','Scrum-half','Fly-half','Left wing','Inside centre','Outside centre','Right wing','Full-back'];
function renderLineups(root,f,teams){
 const m=lookup(f,teams);if(!m)return false;
 root.append(el('h3','Announced teams'),el('p','Published '+m.published+' · starting XV and named replacements, not a record of substitutions.','feedstatus'));
 const tabs=el('div',null,'insight-tabs'),content=el('div');let chosen=teams.find(t=>canon(t)==='munster')||teams[0];
 function draw(){
  content.replaceChildren();for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.team===chosen));
  const team=Object.keys(m.lineups).find(t=>canon(t)===canon(chosen));const players=m.lineups[team]||[];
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
 root.append(tabs,content,external('Published team announcement ↗',m.source),el('p','Team names and selection cross-checked against the match report.','feedstatus'),external('Match report ↗',m.crossCheck));draw();return true
}
function matchInfo(root,f,teams){const m=lookup(f,teams);if(!m)return;const box=el('div',null,'detail-section');box.append(el('h3','Broadcast & match officials'),el('p',m.broadcast),el('p','Referee: '+m.referee),external('Match highlights ↗',m.highlights),el('p','Published match information · '+m.published,'feedstatus'));root.append(box)}
function playerInfo(root,name){const p=profile(name),rows=selected(name);if(p){root.append(el('p','Archived official squad portrait · '+p.photoDate,'feedstatus'),external('Photo source ↗',p.photoSource));if(p.profile)root.append(external('Individual official profile ↗',p.profile))}const section=el('div',null,'detail-section');section.append(el('h3','Recorded match selections'),el('p','Selected published team sheets only; not total appearances or playing minutes.','feedstatus'));if(!rows.length)section.append(el('p','No selections in the available team sheets.','muted'));for(const r of rows){const a=el('a',null,'lineup-list-row');a.href=window.HubMatch.href({competition:r.match.competition,date:r.match.date,home:r.match.home,away:r.match.away,title:r.match.home+' v '+r.match.away});const desc=el('div');desc.append(el('strong',r.match.home+' v '+r.match.away),el('small',r.match.date+' · '+(r.number<=15?'Starter':'Replacement')));a.append(el('b',r.number),desc);section.append(a)}root.append(section)}
window.HubTeamData={lookup,profile,selected,avatar,renderLineups,matchInfo,playerInfo};
})();
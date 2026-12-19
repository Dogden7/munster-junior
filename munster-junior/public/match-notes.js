(()=>{
'use strict';
const node=(tag,text,cls)=>{
 const n=document.createElement(tag);
 if(text!=null)n.textContent=text;
 if(cls)n.className=cls;
 return n;
};
const link=(text,url)=>{
 const a=node('a',text,'link');
 a.href=url;
 if(url.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer'}
 return a;
};
const day=date=>new Date(date).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Dublin'});
const official='https://www.munsterrugby.ie/';
function ground(f){
 if(/thomond/i.test(f.venue))return 'thomond';
 return /virgin media park|musgrave park/i.test(f.venue)?'cork':'away';
}
function latest(rows){
 const box=document.querySelector('#last-result');
 const f=rows.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
 // Don't link to last week's game while checking a more recent fixture.
 const awaiting=f&&!window.HubScoreState&&navigator.onLine&&window.HubMatch.records().some(g=>
  !g.live&&!window.HubMatchRecords.changed(g)&&!window.HubMatchRecords.final(g)&&
  (g.isMunster||/\bMunster\b/i.test(g.title))&&Date.parse(g.date)>Date.parse(f.date)&&Date.parse(g.date)<Date.now()-2*3600000);
 box.hidden=!f||!!awaiting;
 document.querySelector('.compact-result')?.remove();
 if(!f)return;
 const head=node('div',null,'heading'),a=link('',window.HubMatch.href(f));
 head.append(node('h2','Last result'),link('All results →','#matches?view=results&comp=all'));
 a.className='final-board';
 a.onclick=()=>window.HubMatch.register([f]);
 a.append(node('small',(f.competition==='urc'?'URC':'Champions Cup')+' · '+day(f.date)+' · FT'));
 for(const [name,value] of [[f.home,f.homeScore],[f.away,f.awayScore]]){
  const row=node('span');
  row.append(window.MunsterCrests.badge(name),node('strong',name),node('b',value));
  a.append(row);
 }
 a.setAttribute('aria-label',f.home+' '+f.homeScore+', '+f.away+' '+f.awayScore+'. Match centre');
 const stats=link('Stats ›',a.getAttribute('href')+'&tab=stats');
 stats.className='result-stats';
 stats.setAttribute('aria-label',f.home+' v '+f.away+' match statistics');
 box.replaceChildren(head,a,stats);
}
function comparison(root,title,names,rows){
 const section=node('section',null,'comparison');
 section.append(node('h2',title));
 const teams=node('div',null,'compare-teams');
 teams.append(...names.map(name=>node('strong',name)));
 section.append(teams);
 for(const [label,l,r] of rows){
  if(!Number.isFinite(l)||!Number.isFinite(r))continue;
  const line=node('div',null,'stat-line');
  line.append(node('b',l),node('span',label),node('b',r));
  const bar=node('div',null,'split');
  bar.style.setProperty('--share',(l+r?100*l/(l+r):50)+'%');
  if(!l&&!r)bar.classList.add('zero');
  section.append(line,bar);
 }
 root.append(section);
 return section;
}
// Only attach the published report to its matching final score.
function bristol(root,names){
 const box=comparison(root,'Scoring',names,[['Half-time',7,8],['Tries',1,2],['Penalty tries',1,0],['Conversions',1,1],['Penalty goals',0,1]]);
 box.append(link('Read the Munster report →',official+'news/report-munster-dig-deep-vital-european-win'));
}
function details(root,f,sides,final){
 const names=sides.map(t=>t.name);
 const date=new Date(f.date).toISOString().slice(0,10);
 if(final&&date==='2026-12-12'&&names.join('|')==='Bristol Bears|Munster'&&f.homeScore===14&&f.awayScore===15){
  bristol(root,names);
  return;
 }
 if(!final&&f.competition==='urc'){
  const table=window.HubSeasonTable?.();
  const pair=names.map(name=>table?.rows?.find(row=>(window.MunsterCrests.resolve(row.team)?.name||row.team)===name));
  if(pair.every(Boolean)){
   const stats=[['Played','played'],['Won','won'],['Points scored','pf'],['Points conceded','pa'],['League points','points']];
   const box=comparison(root,'URC season comparison',names,stats.map(([label,key])=>[label,...pair.map(t=>t[key])]));
   box.append(node('small','League table · '+day(table.checkedAt),'feedstatus'));
  }
 }
 const more=node('div',null,'match-links');
 if(!final&&date==='2026-12-18'&&names.join('|')==='Munster|Scarlets'){
  more.append(link('Team news →',official+'news/team-news-munster-side-face-scarlets-cork'),link('Matchday guide →',official+'news/ticket-matchday-info-munster-v-scarlets'));
 }
 if(!final&&f.venue&&!/tbc|confirm/i.test(f.venue))more.append(link('Directions to '+f.venue+' →','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(f.venue)));
 if(names.includes('Munster'))more.append(link('Munster squad →','#teams'));
 root.append(more);
}
window.MatchNotes={latest,details,ground};
})();

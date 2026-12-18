(()=>{
'use strict';
const q=s=>document.querySelector(s),panel=q('#women-panel');
const seed=JSON.parse(q('#published').textContent).women;
let data=seed,view='',busy=false,lastCheck=0;
const el=(tag,text,cls)=>{
 const n=document.createElement(tag);
 if(text!=null)n.textContent=text;
 if(cls)n.className=cls;
 return n;
};
const format=(date,opts)=>new Date(date).toLocaleString('en-IE',{...opts,timeZone:'Europe/Dublin'});
const day=date=>format(date,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const time=f=>f.timeKnown?format(f.date,{hour:'2-digit',minute:'2-digit',hour12:false}):'Kick-off TBC';
function link(label,href){
 const a=el('a',label.replace(' ↗',''),'link');
 a.href=href;
 if(href.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';a.classList.add('women-external')}
 return a;
}
function row(f){
 const card=el('article',null,'women-game');
 const heading=el('div',null,'women-meta');
 heading.append(el('span',f.competition,'tag'),el('time',day(f.date)));
 const sides=el('div',null,'women-sides');
 for(const [i,name] of [f.home,f.away].entries()){
  const team=el('div');
  team.append(window.MunsterCrests.badge(name),el('strong',name));
  if(f.score)team.append(el('b',f.score[i]));
  sides.append(team);
 }
 const info=el('div',null,'women-meta');
 info.append(el('span',f.venue));
 const actions=el('div',null,'women-links');
 if(!f.score){
  sides.append(el('strong',time(f),'women-ko'));
  const calendar=link('Add to calendar','/match.ics?'+new URLSearchParams({
   title:f.home+' v '+f.away+' (Women)',start:f.timeKnown?f.date:f.date.slice(0,10),venue:f.venue,
   reminder:q('#reminder-choice').value||'none'
  }));
  actions.append(calendar);
 }
 actions.append(link(f.report?'Match report ↗':'Match details ↗',f.url));
 card.append(heading,sides,info,actions);
 return card;
}
function render(){
 if(!view)return;
 panel.replaceChildren();
 const results=view==='results';
 const groups=[['Munster Women',data.munster],['Clovers',data.clovers]];
 for(const [name,items] of groups){
  const munster=name==='Munster Women';
  const block=el('section',null,'card women-block'),head=el('div',null,'heading');
  head.append(el('h2',name),link(munster?'Squad →':'Celtic Challenge ↗',munster?'#teams?team=women':data.challenge));
  block.append(head);
  if(!munster)block.append(el('p','2026/27 · Players from Munster and Connacht','muted'));
  if(view==='fixtures'||results){
   const games=items.filter(f=>results?f.score:!f.score&&Date.parse(f.date)+(f.timeKnown?0:86400000)>Date.now())
    .sort((a,b)=>a.date.localeCompare(b.date)*(results?-1:1));
   if(games.length)block.append(...games.map(row));
   else if(munster&&!results){
    const checked=data.status==='source';
    block.append(el('p',busy?'Checking Munster’s schedule…':checked?'Munster have no upcoming senior women’s fixtures listed.':'No upcoming fixtures in the saved schedule. Check Munster’s site for updates.','women-notice'));
    const last=items.filter(f=>f.score).sort((a,b)=>b.date.localeCompare(a.date))[0];
    if(last)block.append(link('Last result · '+last.home+' '+last.score.join('–')+' '+last.away+' →','#matches?view=results&comp=women'));
   }else block.append(el('p',results?'No confirmed scores yet.':'No further fixtures in this published schedule.','women-notice'));
   if(!munster||!results){
    const note=munster?(data.checkedAt?(data.status==='source'?'Schedule checked · ':'Saved schedule · ')+day(data.checkedAt):''):
     'Published fixtures · '+day(data.cloversChecked)+' · Check for changes';
    if(note)block.append(el('p',note,'feedstatus'));
   }
  }else{
   block.append(el('p',view==='live'?'Live scoring is unavailable here.':'See the competition source for the latest standings.','women-notice'));
   block.append(link('View fixtures →','#matches?view=fixtures&comp=women'));
  }
  if(munster){
   const links=el('div',null,'women-links');
   links.append(link('Official fixtures ↗',data.fixtures),link('Official results ↗',data.results));
   block.append(links);
  }
  panel.append(block);
 }
}
async function refresh(force=false){
 if(!view||busy||(!force&&Date.now()-lastCheck<300000))return;
 busy=true;render();
 try{
  const res=await fetch('/api/women',{cache:'no-store',signal:AbortSignal.timeout(14000)});
  if(!res.ok)throw Error();
  const next=await res.json();
  if(!Array.isArray(next.munster)||!Array.isArray(next.clovers))throw Error();
  data=next;lastCheck=Date.now();
 }catch{data={...data,status:'saved'}}
 finally{busy=false;render()}
}
window.HubWomen={show(next){
 view=next;
 panel.hidden=!view;
 if(view){render();refresh()}
}};
q('#refresh').addEventListener('click',()=>refresh(true));
q('#reminder-choice').addEventListener('change',render);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();

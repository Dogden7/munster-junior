(()=>{
'use strict';
const q=s=>document.querySelector(s),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const labels={LIVE:'In play',NS:'Scheduled','1H':'First half','2H':'Second half',HT:'Half time',ET:'Extra time',BT:'Break',PT:'Penalties',FT:'Full time',AET:'After extra time',AW:'Awarded',POST:'Postponed',CANC:'Cancelled',INTR:'Interrupted',ABD:'Abandoned'};
const time=(d,opts)=>new Date(d).toLocaleString('en-IE',{timeZone:'Europe/Dublin',...opts});
let feed=null,filter='all',timer=null,busy=false;
const valid=x=>x&&Array.isArray(x.games)&&typeof x.status==='string';
function sourceLabel(){if(!feed)return 'Checking score feed…';if(feed.status==='permission-required')return 'ESPN live feed awaits permission for automated access. Use the competition scoreboards below.';if(feed.status==='not-configured')return 'Live score feed awaiting activation. Fixtures and saved results are available below.';if(feed.status==='unavailable')return 'Live scores temporarily unavailable. Check the official match centre.';return (feed.status==='saved'?'Saved scores · updates unavailable · ':(feed.source==='ESPN'?'ESPN':'API-Sports')+' · last checked ')+time(feed.checkedAt,{dateStyle:'medium',timeStyle:'short'});}
function liveRow(g){const a=el('a',null,'live-row');a.href=window.HubMatch.href({...g,provider:true});const label=el('div',null,'live-row-label'),state=el('span',(feed.status==='source'&&g.live?'● LIVE · ':'')+(labels[g.status]||'Status unavailable')+(g.minute!=null&&g.live?' · '+g.minute+'′':''),feed.status==='source'&&g.live?'live-indicator':'muted');label.append(el('span',g.competition==='urc'?'URC':'CHAMPIONS CUP','tag'),state);a.append(label);for(const [team,score] of [[g.home,g.homeScore],[g.away,g.awayScore]]){const row=el('div',null,'live-team');row.append(window.MunsterCrests.badge(team),el('strong',team),el('b',score??'—'));a.append(row)}a.append(el('small',g.status==='NS'?time(g.date,{hour:'2-digit',minute:'2-digit'})+' Ireland time':feed.status==='saved'?'Last saved score':'View match →','muted'));return a}
function fill(id,items,home){const root=q(id);root.replaceChildren();root.append(el('p',sourceLabel(),'feedstatus'));if(!feed)return;
 if(items.length){for(const g of items)root.append(liveRow(g))}else if(feed.status==='source')root.append(el('p',filter==='women'&&!home?'Women’s senior live feed is not integrated.':home?'No Munster game returned for today.':'No matches returned for this competition today.','muted'));
 const links=el('div',null,'season-links');if(home){const a=el('a','All matchday scores →','link');a.href='#matches';links.append(a)}for(const [title,url] of [['URC scores ↗','https://stats.unitedrugby.com/match-centre/2026-27/'],['Champions Cup scores ↗','https://www.epcrugby.com/champions-cup/matches']]){const a=el('a',title,'link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}root.append(links);
}
function render(){
 const games=feed?.games||[];
 const mun=games.filter(g=>g.isMunster);q('#home-live-wrap').hidden=!mun.length;fill('#live-home',mun,true);
 fill('#live-board',games.filter(g=>filter==='all'||g.competition===filter),false);
 window.HubLiveTables=feed?.standings||{};window.HubLiveResults=games.map(g=>({...g,provider:true,source:g.source||feed.source||'API-Sports',feedStatus:feed.status,asOf:feed.checkedAt}));
 window.HubMatch.registerProvider(games.map(g=>({...g,provider:true,source:g.source||feed.source||'API-Sports',timeKnown:true,feedStatus:feed.status,asOf:feed.checkedAt})));window.dispatchEvent(new Event('hub-live-tables'));
}
async function refresh(){if(busy)return;busy=true;clearTimeout(timer);
 try{const r=await fetch('/api/live-rugby',{signal:AbortSignal.timeout(22000),cache:'no-store'});if(!r.ok)throw Error();const v=await r.json();if(!valid(v))throw Error();feed=v}catch{feed=feed?.games?.length?{...feed,status:'saved',standings:Object.fromEntries(Object.entries(feed.standings||{}).map(([k,v])=>[k,{...v,status:'saved'}])),pollAfter:300}:{status:'unavailable',games:[],standings:{},pollAfter:300}}finally{busy=false;render();timer=setTimeout(()=>{if(!document.hidden)refresh()},Math.max(15,Math.min(600,feed?.pollAfter||300))*1000)}}
document.querySelectorAll('[data-comp]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.comp;render()}));
q('#refresh').addEventListener('click',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});refresh();
})();
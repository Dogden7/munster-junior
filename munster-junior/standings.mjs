// Standings are independent of match scores. Preserve official rank and bonus points.
const EPCR='https://www.epcrugby.com/champions-cup/matches/pool-tables';
const names={'Munster Rugby':'Munster','Bristol Rugby':'Bristol Bears','DHL Stormers':'Stormers','Vodacom Bulls':'Bulls','Cardiff Blues':'Cardiff','Cardiff Rugby':'Cardiff','Bordeaux Begles':'Union Bordeaux Bègles','Union Bordeaux Begles':'Union Bordeaux Bègles','Leinster Rugby':'Leinster','Connacht Rugby':'Connacht','Ulster Rugby':'Ulster','Hollywoodbets Sharks':'Sharks','Emirates Lions':'Lions','10bet Lions':'Lions','Edinburgh Rugby':'Edinburgh','Dragons RFC':'Dragons','Benetton Rugby':'Benetton','Zebre':'Zebre Parma'};
const name=s=>names[s]||s;
const integer=v=>typeof v==='number'&&Number.isInteger(v)?v:null;
const text=s=>s.replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&#0?39;/g,"'").replace(/&nbsp;/g,' ').replace(/&egrave;/g,'è').replace(/&eacute;/g,'é').replace(/\s+/g,' ').trim();
const num=s=>/^[+\-−]?\d+$/.test(s)?Number(s.replace('−','-')):null;
function validate(rows,comp){
 if(rows.length!==(comp==='urc'?16:6)||new Set(rows.map(r=>r.team)).size!==rows.length||new Set(rows.map(r=>r.position)).size!==rows.length||!rows.some(r=>r.team==='Munster'))throw Error('Incomplete standings');
 for(const r of rows)if([r.position,r.played,r.won,r.drawn,r.lost,r.bp,r.pd,r.points].some(x=>!Number.isInteger(x))||r.position<1||r.position>rows.length||[r.played,r.won,r.drawn,r.lost,r.bp,r.points].some(x=>x<0)||r.won+r.drawn+r.lost!==r.played||r.points!==4*r.won+2*r.drawn+r.bp)throw Error('Invalid standings row');
 return rows.sort((a,b)=>a.position-b.position);
}
export function parseEPCR(html,season){
 if(!html.includes(season.replace('-','/'))&&!html.includes(season))throw Error('Wrong season');
 for(const block of html.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>\s*<div\b[^>]*>\s*<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
 const group=text(block[1]);if(!/^Pool \d+$/.test(group))continue;
 const body=/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(block[2])?.[1];if(!body)continue;
 const rows=[...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>{const c=[...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>text(x[1]));if(c.length!==13)throw Error('Unexpected EPCR columns');return {position:num(c[0]),team:name(c[2]),played:num(c[4]),won:num(c[5]),drawn:num(c[6]),lost:num(c[7]),pd:num(c[8]),tries:num(c[9]),bp:num(c[10])+num(c[11]),points:num(c[12])}});
 if(rows.some(r=>r.team==='Munster'))return {name:group,rows:validate(rows,'europe')};
 }throw Error('Munster pool unavailable');
}
export function parseESPNStandings(body,comp,endYear){
 const label=String(endYear-1)+'-'+String(endYear).slice(-2),long=String(endYear-1)+'-'+String(endYear);
 const groups=[body,...(body.children||[])];
 for(const g of groups){const s=g.standings;if(!s||!Array.isArray(s.entries)||s.entries.length!==(comp==='urc'?16:6))continue;if(Number(s.season)!==endYear||![label,long,label.replace('-','/'),long.replace('-','/')].includes(s.seasonDisplayName))continue;
 const rows=s.entries.map(e=>{const stats=Object.fromEntries((e.stats||[]).map(x=>[x.name,x.value]));return {team:name(e.team?.displayName??e.team?.name),position:integer(stats.rank??stats.playoffSeed),played:integer(stats.gamesPlayed),won:integer(stats.gamesWon),drawn:integer(stats.gamesDrawn),lost:integer(stats.gamesLost),bp:integer(stats.bonusPoints),pd:integer(stats.pointsDifference),points:integer(stats.points)}});
 if(rows.some(r=>r.team==='Munster'))return {name:g.name||'United Rugby Championship',rows:validate(rows,comp)};
 }throw Error('No current season standings');
}
export const europeFallback={name:'Pool 3',source:'EPCR',status:'saved',season:'2026-2027',checkedAt:'2026-12-13T11:35:00Z',rows:[
{position:1,team:'Munster',played:2,won:2,drawn:0,lost:0,pd:9,bp:0,points:8},
{position:2,team:'Stormers',played:1,won:1,drawn:0,lost:0,pd:37,bp:1,points:5},
{position:3,team:'Gloucester Rugby',played:1,won:0,drawn:1,lost:0,pd:0,bp:0,points:2},
{position:4,team:'Union Bordeaux Bègles',played:1,won:0,drawn:1,lost:0,pd:0,bp:0,points:2},
{position:5,team:'Bristol Bears',played:2,won:0,drawn:0,lost:2,pd:-38,bp:1,points:1},
{position:6,team:'Racing 92',played:1,won:0,drawn:0,lost:1,pd:-8,bp:0,points:0}]};
export function createStandingsLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',urcFallback}={}){
 const cache=new Map(),pending=new Map();
 const year=()=>{const d=new Date(now());return d.getUTCFullYear()+(d.getUTCMonth()>=7?1:0)};
 async function load(comp){
 const end=year(),season=(end-1)+'-'+end,old=cache.get(comp),fallback=old?.value?.season===season?old.value:comp==='europe'&&europeFallback.season===season?europeFallback:comp==='urc'&&season==='2026-2027'?urcFallback:null;
 if(old&&old.season===season&&now()<old.until)return old.value;
 if(pending.has(comp))return pending.get(comp);
 const p=(async()=>{try{
 if(!enabled)throw Error('Feed not enabled');
 let parsed,source;
 if(comp==='europe'){try{const r=await fetchImpl(EPCR,{signal:AbortSignal.timeout(6000),headers:{Accept:'text/html'}});if(r.status!==200)throw Error('EPCR unavailable');parsed=parseEPCR(await r.text(),season);source='EPCR'}catch{}}
 if(!parsed){const slug=comp==='urc'?'270557':'271937',r=await fetchImpl('https://site.api.espn.com/apis/v2/sports/rugby/'+slug+'/standings?season='+end,{signal:AbortSignal.timeout(6000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('ESPN unavailable');parsed=parseESPNStandings(await r.json(),comp,end);source='ESPN'}
 // Reject regressions in completed match counts, including old season-like caches.
 if(fallback?.rows?.some(a=>parsed.rows.find(b=>b.team===a.team)?.played<a.played))throw Error('Standings behind last verified table');
 const value={...parsed,source,season,status:'source',checkedAt:new Date(now()).toISOString()};cache.set(comp,{season,value,until:now()+120000});return value;
 }catch{const value=fallback?{...fallback,status:'saved'}:null;cache.set(comp,{season,value,until:now()+120000});return value}finally{pending.delete(comp)}})();pending.set(comp,p);return p;
 }
 return async()=>Object.fromEntries((await Promise.all(['urc','europe'].map(async c=>[c,await load(c)]))).filter(([,v])=>v));
}

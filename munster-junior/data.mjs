import {getDivision} from './divisions.mjs';
export const SOURCE=getDivision('1').source;
export function clean(s=''){return s.replace(/<[^>]*>/g,'').replace(/&(?:amp|#38);/g,'&').replace(/&(?:quot|#34);/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).trim();}
export function parse(html,division='1'){
 const competition=getDivision(division);
 const matches=[];
 for(const m of html.matchAll(/<ul\b([^>]*class="[^"]*table-body (?:fixtures|results)[^"]*"[^>]*)>/g)){
  const a=Object.fromEntries([...m[1].matchAll(/data-([\w-]+)="([^"]*)"/g)].map(x=>[x[1],clean(x[2])]));
  if(a.compname!==competition.name)continue;
  const end=html.indexOf('</ul>',m.index+m[0].length);
  const fixtureId=/data-fid="(\d+)"/.exec(html.slice(m.index,end))?.[1]||null;
  matches.push({fixtureId,id:[a.date,a.hometeam,a.awayteam].join('|'),date:a.date,time:a.time,home:a.hometeam,away:a.awayteam,homeScore:a.homescore,awayScore:a.awayscore,venue:a.venue,comment:a.comment,type:m[1].includes('table-body results')?'results':'fixtures'});
 }
 const blocks=[...html.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>\s*<table[\s\S]*?<\/table>/g)];
 const isConference=division==='senior-clubs-1'||division==='senior-clubs-2';
 const tableBlocks=blocks.filter(m=>clean(m[1])==='League Table '+competition.name||(isConference&&/^(?:Division [12] - (?:Southern|Northern) Conference|Conference [AB])$/i.test(clean(m[1]))));
 const table=[];
 for(const block of tableBlocks){
  const group=clean(block[1])==='League Table '+competition.name?null:clean(block[1]);
  let position=0;
  for(const row of block[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)){
   const a=Object.fromEntries([...row[1].matchAll(/<td\b[^>]*data-title="([^"]+)"[^>]*>([\s\S]*?)<\/td>/g)].map(x=>[x[1],clean(x[2])]));
   if(a.Team)table.push({position:++position,team:a.Team,played:a.Pld,won:a.W,drawn:a.D,lost:a.L,bonus:a.BP??(a['BP T']!==undefined&&a['BP L']!==undefined&&Number.isFinite(Number(a['BP T']))&&Number.isFinite(Number(a['BP L']))?String(Number(a['BP T'])+Number(a['BP L'])):'—'),points:a.Pts,...(group?{group}:{})});
  }
 }
 if(!matches.length||!table.length)throw new Error('SportLoMo page format changed or league data is unavailable');
 return {division,matches:[...new Map(matches.map(x=>[x.id,x])).values()],table,source:competition.source,season:'2026–2027',checkedAt:new Date().toISOString()};
}

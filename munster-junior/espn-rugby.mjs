// Optional ESPN-compatible adapter. Public endpoints are undocumented.
// Enable only with permission for automated access and display.
import {parseFormMonth} from './form.mjs';
const leagues={urc:'270557',europe:'271937'};
const internalIds={urc:'8331',europe:'8329'};
const dublinDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'});
export const dayAt=n=>dublinDate.format(new Date(n));
const integer=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):null;
const aliases={'Bristol Rugby':'Bristol Bears','Cardiff Blues':'Cardiff','Bordeaux Begles':'Union Bordeaux Bègles'};
const munster=s=>/^munster(?: rugby)?$/i.test(s.trim());
export function parseESPNEvent(e,competition){
 const c=e?.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away'),st=c?.status??e?.status,t=st?.type;
 const rawHome=h?.team?.displayName??h?.team?.name,rawAway=a?.team?.displayName??a?.team?.name,home=aliases[rawHome]||rawHome,away=aliases[rawAway]||rawAway,date=c?.date??e?.date;
 if(!e?.id||!leagues[competition]||!home||!away||!Number.isFinite(Date.parse(date))||!t)return null;
 const n=String(t.name??'').toUpperCase(),d=String(t.description??'').toLowerCase();let status;
 if(/POSTPON/.test(n)||d.includes('postpon'))status='POST';else if(/CANCEL/.test(n)||d.includes('cancel'))status='CANC';else if(/ABANDON/.test(n))status='ABD';else if(/SUSPEND|DELAY|INTERRUPT/.test(n))status='INTR';else if(t.completed===true&&t.state==='post'&&(/FINAL|FULL_TIME|END_OF_GAME/.test(n)||/final|full time/.test(d)))status='FT';else if(t.state==='in')status=/HALF_TIME|HALFTIME/.test(n)||/half.?time/.test(d)?'HT':st.period===2?'2H':st.period===1?'1H':'LIVE';else if(t.state==='pre')status='NS';else return null;
 const live=['1H','2H','HT','LIVE'].includes(status),final=status==='FT',played=live||final||status==='INTR'||status==='ABD';
 const timeKnown=e.timeValid!==false&&e.dateValid!==false&&c.timeValid!==false&&c.dateValid!==false;
 const clock=String(st.displayClock??'');const minute=/^\d{1,2}['′]?$/.test(clock)?integer(clock.replace(/['′]/,'')):null;
 return {id:String(e.id),competition,home,away,title:home+' v '+away,date:new Date(date).toISOString(),timeKnown,status,live,final,homeScore:played?integer(h.score):null,awayScore:played?integer(a.score):null,minute:live&&minute!==1?minute:null,venue:c.venue?.fullName??'',isMunster:munster(home)||munster(away),source:'ESPN'};
}
async function fetchDay(fetchImpl,comp,day){
 const id=leagues[comp],url='https://site.api.espn.com/apis/site/v2/sports/rugby/'+id+'/scoreboard?dates='+day.replaceAll('-','')+'&limit=100';
 const r=await fetchImpl(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);const b=await r.json();
 if(!Array.isArray(b.events)||!Array.isArray(b.leagues)||!b.leagues.some(l=>String(l.slug)===id||String(l.id)===id||String(l.id)===internalIds[comp]))throw Error('Unexpected competition payload');
 const games=b.events.map(e=>parseESPNEvent(e,comp)),valid=games.filter(Boolean).filter(g=>dayAt(Date.parse(g.date))===day);
 if(games.length&&!valid.length)throw Error('Unrecognised match format');
 return {games:valid,partial:games.some(g=>!g)};
}
// Recover results even if no supporter opened the app on matchday. Bounded known-fixture
// lookback plus yesterday; separate cache prevents historical queries on every live poll.
export function createESPNHistoryLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',fixtures=[]}={}){
 const cache=new Map(),pending=new Map();
 async function get(comp,day){const key=comp+'|'+day,old=cache.get(key);if(old&&now()<old.until)return old.games;if(pending.has(key))return pending.get(key);
 const p=(async()=>{try{const {games}=await fetchDay(fetchImpl,comp,day),finals=games.filter(g=>g.isMunster&&g.final&&Number.isInteger(g.homeScore)&&Number.isInteger(g.awayScore)).map(g=>({...g,provider:true,feedStatus:'source',asOf:new Date(now()).toISOString()}));const rows=finals.length?finals:(old?.games||[]).map(g=>({...g,feedStatus:'saved'}));cache.set(key,{games:rows,until:now()+(finals.length?6*3600000:900000)});return rows}catch{const rows=(old?.games||[]).map(g=>({...g,feedStatus:'saved'}));cache.set(key,{games:rows,until:now()+300000});return rows}finally{pending.delete(key)}})();pending.set(key,p);return p}
 return async()=>{if(!enabled)return [];const today=dayAt(now()),yesterday=dayAt(now()-86400000),jobs=new Map(Object.keys(leagues).map(c=>[c+'|'+yesterday,[c,yesterday]]));
 for(const f of fixtures){const ts=Date.parse(f.date);if(!leagues[f.competition]||!Number.isFinite(ts)||ts>=now()||now()-ts>45*86400000)continue;const day=dayAt(ts);if(day!==today)jobs.set(f.competition+'|'+day,[f.competition,day])}
 const selected=[...jobs.values()].sort((a,b)=>b[1].localeCompare(a[1])).slice(0,8);return (await Promise.all(selected.map(([c,d])=>get(c,d)))).flat()};
}
export function createESPNLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',intervalSeconds=60}={}){
 let cache=null,pending=null,retryAt=0;const interval=Math.max(60,intervalSeconds)*1000;
 const unavailable=(day,status)=>({day,status,source:'ESPN',games:[],standings:{},checkedAt:null,pollAfter:status==='unavailable'?interval/1000:600});
 return async function load(){
  const day=dayAt(now());if(!enabled)return unavailable(day,'permission-required');
  const stale=()=>cache?.day===day?{...cache,status:'saved',pollAfter:interval/1000}:unavailable(day,'unavailable');
  if(pending)return pending;if(now()<retryAt)return stale();if(cache?.day===day&&now()-Date.parse(cache.checkedAt)<cache.ttl)return cache;
  pending=(async()=>{try{
   const settled=await Promise.allSettled(Object.keys(leagues).map(async comp=>({comp,...await fetchDay(fetchImpl,comp,day)})));
   settled.forEach((result,i)=>{
    if(result.status==='rejected'){
     const e=result.reason;
     const cause=/^(HTTP \d{3}|Unexpected competition payload|Unrecognised match format)$/.test(e?.message)?e.message:e?.cause?.code||e?.name;
     console.warn('Scoreboard unavailable',day,Object.keys(leagues)[i],cause);
    }
   });
   if(settled.every(x=>x.status==='rejected'))throw Error('Scoreboards unavailable');
   const competitionStatus={},games=[];
   for(const [i,comp] of Object.keys(leagues).entries()){const r=settled[i];if(r.status==='fulfilled'){competitionStatus[comp]=r.value.partial?'partial':'source';games.push(...r.value.games.map(g=>({...g,feedStatus:'source',asOf:new Date(now()).toISOString()})))}else{competitionStatus[comp]='unavailable';if(cache?.day===day)games.push(...cache.games.filter(g=>g.competition===comp).map(g=>({...g,feedStatus:'saved'})))}}
   games.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
   const near=games.some(g=>g.status==='NS'&&Math.abs(Date.parse(g.date)-now())<3*3600000),partial=Object.values(competitionStatus).some(s=>s!=='source');
   const ttl=games.some(g=>g.live)||near?interval:partial?60000:300000;
   cache={day,status:partial?'partial':'source',source:'ESPN',games,competitionStatus,standings:{},checkedAt:new Date(now()).toISOString(),ttl,pollAfter:ttl/1000};return cache;
  }catch{retryAt=now()+interval;return stale()}finally{pending=null}})();return pending;
 };
}

// Refresh the published season's known fixtures using the existing authorised scoreboard.
// Match only a unique home/away pairing within its competition; never infer a replacement
// from an empty response or silently drop a published fixture.
const clubAliases={'munster rugby':'munster','bristol rugby':'bristol bears','bristol':'bristol bears','cardiff blues':'cardiff','cardiff rugby':'cardiff','bordeaux begles':'union bordeaux begles','bordeaux':'union bordeaux begles','dhl stormers':'stormers','vodacom bulls':'bulls','blue bulls':'bulls','emirates lions':'lions','10bet lions':'lions','hollywoodbets sharks':'sharks','cell c sharks':'sharks','dragons rfc':'dragons','newport gwent dragons':'dragons','benetton rugby':'benetton','benetton treviso':'benetton','edinburgh rugby':'edinburgh','glasgow':'glasgow warriors','zebre rc':'zebre parma','vodacom bulls rugby':'bulls','zebre':'zebre parma','zebre rugby':'zebre parma','connacht rugby':'connacht','leinster rugby':'leinster','ulster rugby':'ulster','gloucester':'gloucester rugby'};
const clubKey=s=>{const n=String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();return clubAliases[n]||n};
export function fixturePair(f){const [home,away]=f.home&&f.away?[f.home,f.away]:String(f.title||'').split(/\s+v(?:s)?\.?\s+/i);return home&&away?clubKey(home)+'|'+clubKey(away):''}
export function createESPNScheduleLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',fixtures=[]}={}){
 const cache=new Map(),pending=new Map();
 async function month(comp,m){
  const k=comp+'|'+m,old=cache.get(k);
  if(old&&now()<old.until)return old;
  if(pending.has(k))return pending.get(k);
  const p=(async()=>{try{
   const url='https://site.api.espn.com/apis/site/v2/sports/rugby/'+leagues[comp]+'/scoreboard?dates='+m+'&limit=100';
   const r=await fetchImpl(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('Schedule unavailable');
   const b=await r.json();if(!Array.isArray(b.events)||!Array.isArray(b.leagues)||!b.leagues.some(l=>[String(l.slug),String(l.id)].some(v=>v===leagues[comp]||v===internalIds[comp])))throw Error('Wrong competition');
   const checkedAt=new Date(now()).toISOString(),parsed=b.events.map(e=>parseESPNEvent(e,comp));
   const games=parsed.filter(game=>game?.isMunster&&!game.live&&game.date.slice(0,7).replace('-','')===m).map(game=>({...game,provider:true,scheduleObservation:true,timeKnown:game.timeKnown&&!['POST','CANC','ABD'].includes(game.status),asOf:checkedAt,feedStatus:'source'}));
   const v={games,checkedAt,until:now()+1800000};cache.set(k,v);return v;
  }catch{const v={games:(old?.games||[]).map(g=>({...g,feedStatus:'saved'})),checkedAt:old?.checkedAt,until:now()+300000};cache.set(k,v);return v}finally{pending.delete(k)}})();pending.set(k,p);return p;
 }
 return async comp=>{
  if(!enabled||!leagues[comp])return null;
  const baseline=fixtures.filter(f=>f.competition===comp),start=now()-45*86400000;
  const relevant=baseline.filter(f=>Date.parse(f.date)>=start);
  // Query recent months as well as upcoming months so an unlisted month-end final
  // can be recovered after a restart without relying on yesterday's scoreboard.
  const current=new Date(now());
  const discoveryMonths=Array.from({length:5},(_,index)=>new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+index-2,1)).toISOString().slice(0,7).replace('-',''));
  const months=[...new Set([...discoveryMonths,...relevant.map(f=>new Date(f.date).toISOString().slice(0,7).replace('-',''))])].sort().slice(0,8);
  const sets=await Promise.all(months.map(m=>month(comp,m))),games=[...new Map(sets.flatMap(s=>s.games).map(g=>[g.id,g])).values()];
  let matched=0,fresh=0;const items=baseline.map(f=>{
   if(Date.parse(f.date)<start)return {...f,feedStatus:'published-schedule'};
   const pair=fixturePair(f),matches=games.filter(g=>fixturePair(g)===pair&&Math.abs(Date.parse(g.date)-Date.parse(f.date))<=45*86400000);
   if(!pair||matches.length!==1)return {...f,feedStatus:'published-schedule'};
   const g=matches[0];matched++;if(g.feedStatus==='source')fresh++;
   return {...f,...g,venue:g.venue||f.venue||'',round:f.round,originalDate:f.date,url:f.url};
  });
  const discovered=games.filter(game=>Date.parse(game.date)>=start&&!baseline.some(f=>fixturePair(f)===fixturePair(game)&&Math.abs(Date.parse(game.date)-Date.parse(f.date))<=45*86400000));
  items.push(...discovered);
  items.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  if(!matched&&!discovered.length)return null;
  fresh+=discovered.filter(game=>game.feedStatus==='source').length;
  return {items,status:fresh===relevant.length+discovered.length?'source':fresh?'partial': 'saved',source:'ESPN + published schedule',checkedAt:sets.map(s=>s.checkedAt).filter(Boolean).sort().at(0)||null};
 };
}

// The summary endpoint is used only on demand and under the existing ESPN permission gate.
const summaryStats=new Set(['possession','territory','tries','conversions','penaltygoals','dropgoals','tackles','tacklesmissed','missedtackles','tacklesuccess','tacklesuccesspercentage','lineoutswon','lineoutslost','lineoutsuccess','scrumswon','scrumslost','scrumsuccess','penaltiesconceded','turnoversconceded','turnoverswon','yellowcards','redcards','metresrun','metersrun','carrymetres','carries','offloads','cleanbreaks','defendersbeaten']);
const statKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const previousCompetitions={'270557':'urc','271937':'europe','267979':'prem','270559':'top14','272073':'challenge'};
const numericId=value=>/^\d{1,12}$/.test(String(value??''));
const teamName=team=>String(team?.displayName??team?.name??'').trim();
function previousCompetition(row){
 const matches=new Set();
 for(const link of Array.isArray(row.links)?row.links:[]){
  try{
   const url=new URL(link.href);
   const path=/^\/rugby\/(?:match|matchstats|lineups)\/_\/gameId\/(\d{1,12})\/league\/(\d+)\/?$/.exec(url.pathname);
   if(url.protocol!=='https:'||url.hostname!=='www.espn.com'||url.username||url.password||url.search||url.hash||!path||path[1]!==String(row.id)||!previousCompetitions[path[2]])continue;
   matches.add(path[2]);
  }catch{}
 }
 return matches.size===1?[...matches][0]:null;
}
function summaryPreviousMatches(body,sides,fixtureDate,fixtureId){
 const groups=(Array.isArray(body.lastFiveGames)?body.lastFiveGames:[]).slice(0,2).map(group=>({group,h2h:false}));
 const meetings=Array.isArray(body.headToHeadGames)?body.headToHeadGames:[body.headToHeadGames];
 groups.push(...meetings.slice(0,2).map(group=>({group,h2h:true})));
 const matches=new Map(),conflicts=new Set(),cutoff=Date.parse(fixtureDate);
 for(const {group,h2h} of groups){
  const owner=sides.find(side=>numericId(side.team?.id)&&String(side.team.id)===String(group?.team?.id)&&clubKey(teamName(side.team))===clubKey(teamName(group.team)));
  if(!owner||!Array.isArray(group.events))continue;
  const other=sides.find(side=>side!==owner);
  for(const row of group.events.slice(0,10)){
   if(!numericId(row?.id)||String(row.id)===String(fixtureId)||!numericId(row.homeTeamId)||!numericId(row.awayTeamId)||String(row.homeTeamId)===String(row.awayTeamId)||!numericId(row.opponent?.id))continue;
   if(row.live===true||row.final===false||row.status?.type?.state==='in'||row.status?.type?.completed===false||typeof row.gameDate!=='string')continue;
   const ownerId=String(owner.team.id),opponentId=String(row.opponent.id);
   const ownerHome=String(row.homeTeamId)===ownerId;
   if((ownerHome?String(row.awayTeamId):String(row.homeTeamId))!==opponentId||(!ownerHome&&String(row.awayTeamId)!==ownerId))continue;
   if(row.atVs!=null&&row.atVs!==(ownerHome?'vs':'@'))continue;
   const knownOpponent=sides.find(side=>String(side.team?.id)===opponentId);
   const opponentName=teamName(row.opponent);
   if(!opponentName||opponentName.length>100||/[<>\x00-\x1f]/.test(opponentName)||clubKey(opponentName)===clubKey(teamName(owner.team)))continue;
   if(knownOpponent&&clubKey(opponentName)!==clubKey(teamName(knownOpponent.team)))continue;
   if(h2h&&(opponentId!==String(other?.team?.id)||clubKey(opponentName)!==clubKey(teamName(other?.team))))continue;
   const homeScore=integer(row.homeTeamScore),awayScore=integer(row.awayTeamScore),time=Date.parse(row.gameDate);
   if(!Number.isSafeInteger(homeScore)||!Number.isSafeInteger(awayScore)||!Number.isFinite(time)||time>=cutoff)continue;
   const forPoints=ownerHome?homeScore:awayScore,againstPoints=ownerHome?awayScore:homeScore;
   const result=forPoints>againstPoints?'W':forPoints<againstPoints?'L':'D';
   if(row.gameResult!==result)continue;
   const league=previousCompetition(row);
   if(!league)continue;
   const home=ownerHome?teamName(owner.team):opponentName,away=ownerHome?opponentName:teamName(owner.team),date=new Date(time).toISOString();
   const event={id:String(row.id),date,competitions:[{date,status:{type:{completed:true,state:'post',name:'STATUS_FINAL'}},competitors:[{homeAway:'home',team:{displayName:home},score:homeScore},{homeAway:'away',team:{displayName:away},score:awayScore}]}]};
   const parsed=parseFormMonth({leagues:[{slug:league}],events:[event]},previousCompetitions[league],date.slice(0,7).replace('-',''),cutoff-1).rows[0];
   if(!parsed)continue;
   const key=parsed.competition+'|'+parsed.id,previous=matches.get(key);
   if(conflicts.has(key))continue;
   if(previous&&[previous.date,clubKey(previous.home),clubKey(previous.away),previous.homeScore,previous.awayScore].join('|')!==[parsed.date,clubKey(parsed.home),clubKey(parsed.away),parsed.homeScore,parsed.awayScore].join('|')){
    matches.delete(key);conflicts.add(key);continue;
   }
   matches.set(key,{...parsed,source:'ESPN'});
  }
 }
 return [...matches.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,20);
}
function summaryRoster(rows){
 if(!Array.isArray(rows))return null;
 const players=[],numbers=new Set(),names=new Set();
 for(const p of rows){
  const n=String(p?.jersey??''),number=/^\d{1,2}$/.test(n)?Number(n):0,name=String(p?.athlete?.displayName??'').trim();
  if(number<1||number>23||!name||name.length>100)continue;
  if(numbers.has(number)||names.has(name))return null;
  numbers.add(number);names.add(name);players.push({number,name,captain:p.captain===true||p.athlete?.captain===true});
 }
 if(!Array.from({length:15},(_,i)=>i+1).every(n=>numbers.has(n))||players.length<16)return null;
 return players.sort((a,b)=>a.number-b.number);
}
export function parseESPNSummary(body,comp,id){
 const header=body?.header,c=header?.competitions?.[0],sides=c?.competitors;
 if(!leagues[comp]||!header||String(header.id)!==String(id)||!Array.isArray(sides)||sides.length!==2||!Number.isFinite(Date.parse(c.date)))throw Error('Unrecognised match summary');
 const h=sides.find(x=>x.homeAway==='home'),a=sides.find(x=>x.homeAway==='away');
 const name=t=>String(t?.team?.displayName??t?.team?.name??'').trim();
 const home=name(h),away=name(a);
 if(!home||!away||clubKey(home)===clubKey(away)||![home,away].some(n=>clubKey(n)==='munster'))throw Error('Not a Munster fixture');
 if(header.league?.id!=null&&![leagues[comp],internalIds[comp]].includes(String(header.league.id))&&String(header.league.slug)!==leagues[comp])throw Error('Wrong competition');
 const sideTeam=(row,side)=>{const expected=side==='home'?h:a;const team=row?.team;if(!team)return false;return (team.id!=null&&expected.team?.id!=null)?String(team.id)===String(expected.team.id):!!name(row)&&clubKey(name(row))===clubKey(name(expected))};
 const lineups={};for(const side of ['home','away']){
  const rows=(Array.isArray(body.rosters)?body.rosters:[]).filter(r=>r.homeAway===side&&sideTeam(r,side));if(rows.length!==1)continue;
  const players=summaryRoster(rows[0].roster);if(players)lineups[side==='home'?home:away]=players;
 }
 const byTeam=side=>{const rows=(Array.isArray(body.boxscore?.teams)?body.boxscore.teams:[]).filter(r=>sideTeam(r,side));if(rows.length!==1)return new Map();
  const stats=new Map();for(const x of (Array.isArray(rows[0].statistics)?rows[0].statistics:[])){
   const key=statKey(x.name??x.label),label=String(x.label??x.displayName??x.name??'').trim(),value=String(x.displayValue??x.value??'').trim();
   if(summaryStats.has(key)&&label&&label.length<=60&&/^\d+(?:\.\d+)?%?$/.test(value))stats.set(key,{label,value});
  }return stats;
 };
 const hs=byTeam('home'),as=byTeam('away'),stats=[...hs].filter(([key])=>as.has(key)).map(([key,v])=>({label:v.label,home:v.value,away:as.get(key).value}));
 const matchState=parseESPNEvent({id,competitions:[c]},comp);
 const previousMatches=summaryPreviousMatches(body,sides,c.date,id);
 return {id:String(id),competition:comp,home,away,date:new Date(c.date).toISOString(),lineups,stats,previousMatches,source:'ESPN',url:'https://www.espn.com/rugby/lineups/_/gameId/'+id+'/league/'+leagues[comp],final:matchState?.final===true,live:c.status?.type?.state==='in'&&c.status.type.completed!==true};
}

const playTypes={'try':{label:'Try',points:5},'conversion':{label:'Conversion',points:2},'penalty goal':{label:'Penalty goal',points:3},'drop goal':{label:'Drop goal',points:3},'penalty try':{label:'Penalty try',points:7},'yellow card':{label:'Yellow card',points:0},'red card':{label:'Red card',points:0}};
const refId=(ref,kind)=>typeof ref==='string'?new RegExp('/'+kind+'/(\\d+)(?:[/?#]|$)').exec(ref)?.[1]:undefined;
function playMinute(clock){const value=String(clock?.displayValue??'').trim();const m=/^(\d{1,3})(?:['′])?(?:\s*\+\s*(\d{1,2}))?$/.exec(value);if(!m)return null;const n=Number(m[1])+Number(m[2]||0);return n>=0&&n<=130?n:null}
export function parseESPNPlays(body,raw,match){
 if(!Array.isArray(body?.items))throw Error('Missing play records');
 const sides=raw?.header?.competitions?.[0]?.competitors||[],teams=new Map(),players=new Map();
 for(const r of sides){if(['home','away'].includes(r.homeAway)&&r.team?.id!=null)teams.set(String(r.team.id),r.homeAway)}
 for(const r of (Array.isArray(raw.rosters)?raw.rosters:[])){
  const side=teams.get(String(r.team?.id));if(!side||side!==r.homeAway)continue;
  for(const p of (Array.isArray(r.roster)?r.roster:[])){const id=p.athlete?.id,name=String(p.athlete?.displayName??'').trim();if(id!=null&&name&&name.length<=100)players.set(String(id),{name,side})}
 }
 const events=[],seen=new Set();for(const p of body.items){
  const kind=String(p?.type?.text??'').toLowerCase().trim(),type=playTypes[kind],minute=playMinute(p?.clock);if(!type||minute===null||p.id==null||seen.has(String(p.id)))continue;
  const teamId=p.team?.id??refId(p.team?.$ref,'teams'),side=teamId!=null?teams.get(String(teamId)):null;
  const people=(Array.isArray(p.participants)?p.participants:[]).map(x=>players.get(String(x.athlete?.id??refId(x.athlete?.$ref,'athletes')))).filter(Boolean);
  const player=people.length===1?people[0]:null,owner=side||player?.side;
  if(!owner||side&&player&&side!==player.side)continue;
  seen.add(String(p.id));events.push({id:String(p.id),minute,side:owner,team:owner==='home'?match.home:match.away,type:type.label,points:type.points,player:kind==='penalty try'?null:player?.name??null});
 }
 events.sort((a,b)=>a.minute-b.minute);
 const scores=Object.fromEntries(sides.map(s=>[s.homeAway,integer(s.score?.value??s.score)]));
 const total=side=>events.filter(e=>e.side===side).reduce((n,e)=>n+e.points,0);
 const reconciled=match.final&&Number.isInteger(scores.home)&&Number.isInteger(scores.away)&&total('home')===scores.home&&total('away')===scores.away;
 return {events,reconciled:!!reconciled};
}

export function createESPNSummaryLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true'}={}){
 const cache=new Map(),pending=new Map();
 const saved=value=>({...value,status:'saved',eventsStatus:value.eventsCheckedAt?'saved':'unavailable'});
 return async(comp,id)=>{
  const empty=status=>({id:String(id),competition:comp,status,source:'ESPN',checkedAt:null,lineups:{},stats:[],previousMatches:[],events:[],eventsReconciled:false,eventsStatus:'unavailable',eventsCheckedAt:null});
  if(!enabled)return empty('permission-required');
  if(!leagues[comp]||!/^\d{1,12}$/.test(String(id)))return empty('unavailable');
  const key=comp+'|'+id,old=cache.get(key);
  if(old&&now()<old.until)return old.value;
  if(pending.has(key))return pending.get(key);
  if(pending.size>=8)return old?.value?.checkedAt?saved(old.value):empty('unavailable');
  const job=(async()=>{try{
   const r=await fetchImpl('https://site.api.espn.com/apis/site/v2/sports/rugby/'+leagues[comp]+'/summary?event='+id,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('Summary unavailable');
   const raw=await r.json(),data=parseESPNSummary(raw,comp,id);
   let timeline={events:[],reconciled:false,status:'unavailable',checkedAt:null};
   const needsTimeline=data.final||data.live;
   if(needsTimeline){
    try{
     const response=await fetchImpl('https://sports.core.api.espn.com/v2/sports/rugby/leagues/'+leagues[comp]+'/events/'+id+'/competitions/'+id+'/plays?limit=500',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'error'});
     if(!response.ok)throw Error('Timeline unavailable');
     const parsed=parseESPNPlays(await response.json(),raw,data);
     timeline={...parsed,status:'source',checkedAt:new Date(now()).toISOString()};
    }catch{
     const previous=old?.value;
     const sameMatch=previous&&previous.date===data.date&&clubKey(previous.home)===clubKey(data.home)&&clubKey(previous.away)===clubKey(data.away);
     if(sameMatch&&previous.eventsCheckedAt){
      timeline={events:previous.events,reconciled:false,status:'saved',checkedAt:previous.eventsCheckedAt};
     }
    }
   }
   const available=Object.keys(data.lineups).length||data.stats.length||data.previousMatches.length||timeline.status==='source'||timeline.events.length;
   if(!available&&old?.value?.checkedAt)throw Error('Missing previously available match data');
   const value={...data,events:timeline.events,eventsReconciled:timeline.reconciled,eventsStatus:timeline.status,eventsCheckedAt:timeline.checkedAt,status:available?'source':'unavailable',checkedAt:new Date(now()).toISOString()};
   let ttl=data.live?60000:data.final?21600000:300000;
   if(!available||(needsTimeline&&timeline.status!=='source'))ttl=Math.min(ttl,120000);
   cache.set(key,{value,until:now()+ttl});return value;
  }catch{const value=old?.value?.checkedAt?saved(old.value):empty('unavailable');cache.set(key,{value,until:now()+120000});return value}
  finally{pending.delete(key);while(cache.size>100)cache.delete(cache.keys().next().value)}})();pending.set(key,job);return job;
 };
}

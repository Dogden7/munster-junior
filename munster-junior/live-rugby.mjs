// API-Sports rugby integration. No credentials or raw provider errors reach clients.
const BASE='https://v1.rugby.api-sports.io/';
const active=new Set(['1H','2H','HT','ET','BT','PT']);
const finished=new Set(['FT','AET','AW']);
const known=new Set(['NS',...active,...finished,'POST','CANC','INTR','ABD']);
const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const munster=s=>['munster','munster rugby'].includes(norm(s));
export function competition(name){const n=norm(name);return /^(united rugby championship|urc|pro14|pro 14)$/.test(n)?'urc':/^(european rugby champions cup|european champions cup|investec champions cup|champions cup)$/.test(n)?'europe':null}
const score=v=>Number.isInteger(v)&&v>=0?v:null;
export function normalizeGame(g){
 const comp=competition(g?.league?.name),home=g?.teams?.home?.name,away=g?.teams?.away?.name,status=g?.status?.short,date=g?.date;
 if(!comp||typeof home!=='string'||typeof away!=='string'||!Number.isFinite(Date.parse(date))||!known.has(status)||!Number.isInteger(g.id))return null;
 // Date-only and placeholder midnight fixtures have no usable kick-off time.
 const timeKnown=g.timeKnown!==false&&/T(?!00:00)\d{2}:\d{2}/.test(date);
 const played=active.has(status)||finished.has(status)||status==='INTR'||status==='ABD';
 return {id:g.id,competition:comp,home,away,title:home+' v '+away,date:new Date(date).toISOString(),timeKnown,status,live:active.has(status),final:finished.has(status),homeScore:played?score(g.scores?.home):null,awayScore:played?score(g.scores?.away):null,minute:score(g.status?.elapsed??g.status?.timer),venue:typeof g.venue==='string'?g.venue:'',isMunster:munster(home)||munster(away),leagueId:Number.isInteger(g.league.id)?g.league.id:null,season:Number.isInteger(g.league.season)?g.league.season:null};
}
export function normalizeStandings(payload,comp){
 const rows=payload.flat(2).filter(r=>r&&typeof r.team?.name==='string'&&Number.isInteger(r.position));
 const group=r=>String(r.group?.name??r.group??'Overall');
 const groups=[...new Set(rows.map(group))].map(name=>({name,rows:rows.filter(r=>group(r)===name).map(r=>({position:r.position,team:r.team.name,played:score(r.games?.played),won:score(r.games?.win??r.games?.won),drawn:score(r.games?.draw),lost:score(r.games?.lose??r.games?.lost),bp:score(r.bonus??r.bonus_points),pd:Number.isInteger(r.points?.difference)?r.points.difference:Number.isInteger(r.points?.for)&&Number.isInteger(r.points?.against)?r.points.for-r.points.against:null,points:score(r.points?.total??r.points)}))}));
 // Do not replace the existing table with a partial or wrong group.
 return groups.filter(g=>g.rows.some(r=>munster(r.team))&&g.rows.every(r=>r.points!==null&&r.played!==null)&&new Set(g.rows.map(r=>r.position)).size===g.rows.length&&(comp==='urc'?g.rows.length===16:g.rows.length>=4)).sort((a,b)=>b.rows.length-a.rows.length)[0]??null;
}
const dayOf=(n,zone='UTC')=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n));
export function createLiveLoader({fetchImpl=fetch,key=process.env.RUGBY_API_KEY,now=Date.now,matchOnly=false,dailyLimit=Number(process.env.RUGBY_API_DAILY_LIMIT)||100,liveInterval=Number(process.env.RUGBY_API_LIVE_INTERVAL_SECONDS)||90}={}){
 const limit=Math.max(1,Math.min(7500,Math.floor(dailyLimit)-5)),interval=Math.max(15,Math.min(600,liveInterval))*1000;
 let watchDay='',kickoff=0;
 let budgetDay='',used=0,cache=null,pending=null,retryAt=0,metaDay='',leagues={},tables={},tableAttempt={};
 async function request(path,params){
  const day=dayOf(now());if(day!==budgetDay){budgetDay=day;used=0}
  if(used>=limit)throw Error('budget');used++;
  const r=await fetchImpl(BASE+path+'?'+new URLSearchParams(params),{headers:{'x-apisports-key':key,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
  const remaining=r.headers?.get?.('x-ratelimit-requests-remaining');
  if(remaining!=null&&/^\d+$/.test(remaining))used=Math.max(used,dailyLimit-Number(remaining));
  if(!r.ok)throw Error('HTTP '+r.status);
  const body=await r.json();
  // Only fixed categories go to the server log. Never print provider messages,
  // URLs, headers or keys, even when the response is malformed.
  for(const category of ['requests','rateLimit','token','plan','access','date','timezone','key']){
   if(body?.errors?.[category])throw Error('Rejected '+category);
  }
  if(!Array.isArray(body.response)||(body.errors&&Object.keys(body.errors).length))throw Error('provider');
  return body.response;
 }
 async function standings(games,day){
  for(const g of games)if(g.leagueId&&g.season)leagues[g.competition]={id:g.leagueId,season:g.season};
  // Optional explicit IDs override discovery; season defaults to the season start year.
  const season=Number(process.env.RUGBY_API_SEASON)||Number(day.slice(0,4))-(Number(day.slice(5,7))<8?1:0);
  for(const [comp,env] of [['urc','RUGBY_API_URC_LEAGUE_ID'],['europe','RUGBY_API_EUROPE_LEAGUE_ID']]){const id=Number(process.env[env]);if(Number.isInteger(id)&&id>0)leagues[comp]={id,season}}
  if(metaDay!==day&&(!leagues.urc||!leagues.europe)){
   metaDay=day;
   try{for(const r of await request('leagues',{})){const comp=competition(r?.name??r?.league?.name),id=r?.id??r?.league?.id;const seasons=r.seasons??r.league?.seasons??[];if(comp&&Number.isInteger(id)&&seasons.some(s=>(s.year??s.season??s)===season))leagues[comp]={id,season}}}catch{}
  }
  for(const comp of ['urc','europe']){
   const l=leagues[comp];if(!l||now()-(tableAttempt[comp]??-Infinity)<3600000)continue;tableAttempt[comp]=now();
   try{const group=normalizeStandings(await request('standings',{league:l.id,season:l.season}),comp);if(group)tables[comp]={...group,checkedAt:new Date(now()).toISOString(),status:'source',season:l.season};else if(tables[comp])tables[comp]={...tables[comp],status:'saved'}}catch{if(tables[comp])tables[comp]={...tables[comp],status:'saved'}}
  }
  return tables;
 }
 function fallback(day,reason){return cache?.day===day?{...cache,games:cache.games.map(g=>({...g,feedStatus:'saved'})),status:'saved',reason,standings:Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,{...v,status:'saved'}])),pollAfter:300}:{day,status:'unavailable',reason,games:[],standings:{},checkedAt:null,pollAfter:300}}
 return async function load(){
  const day=dayOf(now(),'Europe/Dublin');if(!key)return {day,status:'not-configured',games:[],standings:{},checkedAt:null,pollAfter:600};
  if(pending)return pending;
  if(now()<retryAt)return fallback(day,'Provider temporarily unavailable or daily request budget reached');
  if(cache?.day===day&&now()-Date.parse(cache.checkedAt)<cache.ttl)return cache;
  pending=(async()=>{try{
   const raw=await request('games',{date:day,timezone:'Europe/Dublin'});
   const games=raw.map(normalizeGame).filter(Boolean).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
   const inPlay=games.some(g=>g.live),near=games.some(g=>g.status==='NS'&&Math.abs(Date.parse(g.date)-now())<3*3600000);
   let ttl=inPlay?interval:near?600000:3600000;
   if(matchOnly){
    // Discover today's fixture sparingly, then wake at kick-off. Other teams
    // must not consume the match budget even on a busy European weekend.
    ttl=3*3600000;
    const match=games.find(g=>g.isMunster);
    if(match){
     watchDay=day;
     kickoff=match.live||(match.timeKnown&&['NS','INTR'].includes(match.status))?Date.parse(match.date):0;
    }
    // A temporary omission must not cancel a known match window. Refresh
    // for the 15-minute reminder and again for the kick-off baseline.
    if(watchDay===day&&kickoff){
     const until=kickoff-now();
     if(match?.live||until<=0&&until>-8100000)ttl=Math.max(90000,interval);
     else if(until>0){
      const lead=[15*60000,2*60000,0].find(ms=>until>ms);
      ttl=Math.min(ttl,Math.max(15000,until-lead));
     }
    }
   }
   const checkedAt=new Date(now()).toISOString();
   const standingsData=matchOnly?{}:await standings(games,day);
   cache={day,status:'source',source:'API-Sports',games:games.map(g=>({...g,source:'API-Sports',asOf:checkedAt,feedStatus:'source'})),checkedAt,standings:standingsData,ttl,pollAfter:ttl/1000};return cache;
  }catch(error){
   const safe=/^(budget|HTTP [0-9]{3}|Rejected (requests|rateLimit|token|plan|access|date|timezone|key)|provider)$/.test(error?.message);
   console.warn('API-Sports games unavailable',safe?error.message:error?.name==='TimeoutError'?'Timeout':'Connection or format error');
   retryAt=now()+300000;
   return fallback(day,'Provider temporarily unavailable or daily request budget reached');
  }finally{pending=null}})();return pending;
 };
}

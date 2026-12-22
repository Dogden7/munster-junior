import {dayAt,fixturePair} from './espn-rugby.mjs';

// The same public, read-only rounds query used on the URC match centre.
// Keep the season explicit. Ignore unfamiliar payloads and provisional teams.
const seasonId=202601;
const url='https://www.unitedrugby.com/graphql?'+new URLSearchParams({
 operationName:'GetRoundsData',variables:JSON.stringify({seasonId}),
 extensions:JSON.stringify({persistedQuery:{version:1,sha256Hash:'4735fb2d10bd7bcd64b519813bf87de70abc5e6fe5f93b3aab2e6f68e3ee4e5b'}})
});
const names=new Map(Object.entries({
 'Benetton Rugby':'Benetton','Vodacom Bulls':'Bulls','Cardiff Rugby':'Cardiff','Connacht Rugby':'Connacht',
 'Dragons RFC':'Dragons','Edinburgh Rugby':'Edinburgh','Leinster Rugby':'Leinster','10bet Lions':'Lions',
 'Munster Rugby':'Munster','Hollywoodbets Sharks':'Sharks','DHL Stormers':'Stormers','Ulster Rugby':'Ulster'
}));
const name=v=>names.get(v)||v;
const periods=new Map([['first half','1H'],['half time','HT'],['halftime','HT'],['second half','2H'],['extra time','ET'],['first half extra time','ET'],['second half extra time','ET']]);
const stopped=new Map([['postponed','POST'],['cancelled','CANC'],['abandoned','ABD'],['suspended','INTR'],['interrupted','INTR']]);
const normal=v=>String(v||'').toLowerCase().replace(/[-_]/g,' ').trim();
const number=n=>Number.isInteger(n)&&n>=0&&n<=250;

export function parseURCMatch(row){
 const m=row?.stats_data,home=name(m?.homeTeam?.team?.name),away=name(m?.awayTeam?.team?.name);
 if(m?.season?.id!==seasonId||!Number.isSafeInteger(row.match_id)||row.match_id!==m.id||
  ![home,away].every(s=>typeof s==='string'&&s.trim()&&s!=='TBD'&&s.length<80)||home===away||
  !Number.isFinite(Date.parse(m.dateTime))||!String(m.dateTime).endsWith('Z'))return null;
 const state=normal(row.match_status),period=normal(row.match_period);
 let status=stopped.get(state);
 if(!status){
  if(state==='result'&&period==='post match')status='FT';
  else if(state==='fixture'&&period==='pre match')status='NS';
  else if(['live','in play','in progress','playing','started'].includes(state)&&!['post match','pre match'].includes(period))status=periods.get(period)||'LIVE';
  else return null;
 }
 const final=status==='FT',live=['1H','2H','HT','ET','LIVE'].includes(status);
 const scores=[m.homeTeam,m.awayTeam].map(t=>final?t.score?.finalScore:live?t.score?.currentScore:null);
 if((final||live)&&!scores.every(number))return null;
 return {source:'URC',id:String(m.id),competition:'urc',home,away,title:home+' v '+away,
  date:new Date(m.dateTime).toISOString(),timeKnown:m.tbc===0,venue:typeof m.venue?.name==='string'?m.venue.name:'',
  round:m.round,homeScore:scores[0],awayScore:scores[1],status,live,final,minute:null,
  isMunster:home==='Munster'||away==='Munster',provider:true};
}

export function createURCLoader({fetchImpl=fetch,now=Date.now}={}){
 let pending,cache;
 return async function load(){
  const day=dayAt(now());
  if(cache?.day===day&&now()<cache.until)return cache.value;
  if(pending)return pending;
  pending=(async()=>{
   try{
    const r=await fetchImpl(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error('HTTP '+r.status);
    const data=await r.json(),rows=data?.data?.matchstats;
    if(data?.errors?.length||!Array.isArray(rows)||!rows.length||rows.length>300)throw Error('Invalid rounds');
    const games=[],history=[],time=now(),seen=new Set();
    const age=Number(r.headers.get('age')||0);
    if(!Number.isFinite(age)||age<0||age>180)throw Error('Stale rounds');
    const asOf=new Date(time-age*1000).toISOString();
    let near=false,partial=false;
    for(const row of rows){
     const kickoff=Date.parse(row?.stats_data?.dateTime);
     if(!Number.isFinite(kickoff))continue;
     const today=dayAt(kickoff)===day;
     if(!today&&(kickoff>time||time-kickoff>45*86400000))continue;
     const game=parseURCMatch(row);
     if(!game){if(today)partial=true;continue}
     const k=game.date.slice(0,10)+'|'+fixturePair(game);
     if(seen.has(k))throw Error('Duplicate fixture');
     seen.add(k);
     if(!today&&(!game.final||!game.isMunster))continue;
     if((game.live||game.final)&&kickoff>time+60000){partial=true;continue}
     if(today&&(game.live||game.status==='NS'&&Math.abs(kickoff-time)<3*3600000))near=true;
     (today?games:history).push({...game,asOf,feedStatus:'source'});
    }
    if(!games.length&&!history.length)throw Error('No matching games');
    const value={day,games,history,asOf,partial,near};
    cache={day,until:time+(near||partial?60000:games.length?120000:300000),value};
    return value;
   }catch(e){
    console.warn('URC rounds unavailable',/^HTTP \d{3}$/.test(e?.message)?e.message:e?.name);
    cache={day,until:now()+60000,value:null};
    return null;
   }
  })().finally(()=>{pending=null});
  return pending;
 };
}

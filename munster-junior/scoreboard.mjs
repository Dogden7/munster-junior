import {dayAt,fixturePair} from './espn-rugby.mjs';
import {withClubScores} from './munster-scores.mjs';

const key=g=>[g.competition,dayAt(Date.parse(g.date)),fixturePair(g)].join('|');
const stopped=g=>['POST','CANC','ABD','INTR'].includes(g.status);
const scored=g=>Number.isInteger(g.homeScore)&&Number.isInteger(g.awayScore);
const saved=g=>({...g,feedStatus:'saved'});
const rank=g=>({ '1H':1,HT:2,'2H':3,ET:4 }[g.status]||0);
function pick(a,b){
 if(!a)return b;
 if(stopped(b)||stopped(a)&&a.feedStatus==='source')return stopped(b)?b:a;
 if(b.final){
  if(a.final&&a.feedStatus==='source'&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore)return a;
  return b;
 }
 if(a.final&&scored(a))return a;
 if(!b.live)return a.live||a.feedStatus==='source'?a:b;
 if(!a.live||!scored(a))return b;
 if(rank(a)&&rank(b)&&rank(a)!==rank(b))return rank(a)>rank(b)?a:b;
 if(a.feedStatus==='saved'||b.homeScore>=a.homeScore&&b.awayScore>=a.awayScore&&
   (b.homeScore>a.homeScore||b.awayScore>a.awayScore))return b;
 return a;
}
function combine(rows,official){
 const games=new Map(rows.map(g=>[key(g),g]));
 for(const g of official)games.set(key(g),pick(games.get(key(g)),g));
 return [...games.values()];
}
export function reconcileScores(board,urc,club){
 const rows=board.games.map(g=>board.status==='saved'?saved(g):g);
 const history=board.history||[];
 const espn=new Map([...rows,...history].filter(g=>g.source==='ESPN').map(g=>[key(g),g.id]));
 let data={...board,games:rows,history};
 if(urc?.day===board.day){
  data.games=combine(rows,urc.games);
  data.history=combine(history,urc.history);
  if(urc.games.length){
   const competitionStatus={europe:'unavailable',...board.competitionStatus,urc:urc.partial?'partial':'source'};
   if(['unavailable','saved'].includes(board.status))competitionStatus.europe='unavailable';
   data.competitionStatus=competitionStatus;
   data.status=Object.values(competitionStatus).every(v=>v==='source')?'source':'partial';
   data.checkedAt=board.checkedAt>urc.asOf?board.checkedAt:urc.asOf;
   if(urc.near||urc.partial)data.pollAfter=60;
  }
 }
 const out=withClubScores(data,club);
 out.checks={espn:board.status,espnAt:board.checkedAt||null,urcPartial:urc?.day===board.day&&!!urc?.partial,urc:urc?.day===board.day?urc.asOf:null,
  munster:club?.current?.feedStatus==='source'?club.current.asOf:null};
 // Keep ESPN summary IDs distinct from the providers' own match IDs.
 const urcIds=new Map(urc?.day===board.day?[...urc.games,...urc.history].map(g=>[key(g),g.id]):[]);
 const identify=g=>{
  const urcId=urcIds.get(key(g));
  if(urcId&&g.source!=='URC')g={...g,urcId};
  const id=espn.get(key(g));
  return id&&g.source!=='ESPN'?{...g,espnId:id}:g;
 };
 out.games=out.games.map(identify);
 out.history=out.history.map(identify);
 return out;
}

// Only public game rows are stored. No device or notification information.
// In-memory continuity also works when the optional store is unavailable.
export function createScoreMemory({now=Date.now,store}={}){
 let day,previous=[],restored=false,reading,written;
 const prefix='hub:scores:v1:';
 function valid(g,today){
  return g&&['urc','europe'].includes(g.competition)&&['ESPN','Munster Rugby','URC','API-Sports'].includes(g.source)&&
   typeof g.home==='string'&&typeof g.away==='string'&&typeof g.title==='string'&&
   Number.isFinite(Date.parse(g.date))&&dayAt(Date.parse(g.date))===today&&
   Number.isFinite(Date.parse(g.asOf))&&Date.parse(g.asOf)<=now()+60000&&
   (g.status==='NS'||stopped(g)||scored(g));
 }
 function restore(today,db){
  if(!db?.isReady||restored)return;
  if(!reading)reading=(async()=>{
   try{
    const raw=await db.get(prefix+today);
    if(day!==today)return;
    const rows=JSON.parse(raw||'[]');
    if(Array.isArray(rows)){
     const seen=new Set(previous.map(key));
     previous.push(...rows.slice(0,40).filter(g=>valid(g,today)&&!seen.has(key(g))).map(saved));
    }
    restored=true;
   }catch{console.warn('Saved scoreboard read unavailable')}
  })().finally(()=>{if(day===today)reading=null});
  return reading;
 }
 return async board=>{
  const today=board.day;
  if(!today||today!==dayAt(now()))return board;
  if(day!==today){day=today;previous=[];reading=null;restored=false;written=null}
  const db=store?.();
  const read=restore(today,db);
  if(read){
   let timer;
   try{await Promise.race([read,new Promise(resolve=>{timer=setTimeout(resolve,300)})])}finally{clearTimeout(timer)}
  }
  if(day!==today)return board;
  const last=new Map(previous.map(g=>[key(g),g]));
  const games=board.games.map(g=>{
   const id=key(g),old=last.get(id);
   last.delete(id);
   if(!old)return g;
   // An empty score, a reappearing fixture or a slow request can't rewind play.
   // Accept explicit corrections from a current source, including lower scores.
   if(Date.parse(g.asOf)<Date.parse(old.asOf)&&!g.final&&old.status!=='NS'||
     (!stopped(g)&&((old.final&&!g.final)||old.live&&!g.final&&(!g.live||!scored(g))||
       old.live&&g.live&&rank(g)&&rank(g)<rank(old)))||
     (g.feedStatus==='saved'&&Date.parse(g.asOf)<Date.parse(old.asOf)&&old.status!=='NS'))return saved(old);
   const idForStats=old.source==='ESPN'?old.id:old.espnId;
   return g.source!=='ESPN'&&idForStats&&!g.espnId?{...g,espnId:idForStats}:g;
  });
  for(const old of last.values())games.push(saved(old));
  games.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  previous=games.filter(g=>valid(g,today)).slice(0,40);
  if(db?.isReady&&restored&&previous.length){
   const encoded=JSON.stringify(previous.map(saved));
   if(encoded!==written){
    written=encoded;
    db.set(prefix+day,encoded,{EX:86400}).catch(()=>{
     if(written===encoded)written=null;
     console.warn('Saved scoreboard write unavailable');
    });
   }
  }
  const sources=[...new Set(games.filter(g=>g.feedStatus==='source').map(g=>g.source))];
  const missing=games.some(g=>g.feedStatus==='saved');
  const status=missing?(sources.length?'partial':'saved'):board.status;
  const checkedAt=status==='saved'?games.map(g=>g.asOf).sort().at(-1):board.checkedAt;
  return {...board,games,status,checkedAt,source:sources.join(' + ')||board.source,
   pollAfter:missing||games.some(g=>g.live)?60:board.pollAfter};
 };
}


// Only overlay verified Munster rows. Preserve the other providers' match IDs
// for cards, lineups and statistics, which use different ID namespaces.
export function withApiSports(board,api){
 if(!api||api.day!==board.day)return board;
 const out={...board,checks:{...board.checks,apiSports:api.status,apiSportsAt:api.checkedAt||null}};
 if(api.status!=='source')return out;
 const rows=new Map(board.games.map(g=>[key(g),g]));
 for(const g of api.games){
  if(!g.isMunster)continue;
  const scheduled=g.status==='NS';
  const withdrawn=['CANC','POST'].includes(g.status);
  if(!scheduled&&!withdrawn&&(!(g.live||g.final)||!scored(g)))continue;
  const old=rows.get(key(g));
  if(old){
   if(withdrawn&&(old.live||old.final||old.feedStatus==='source'&&old.asOf>g.asOf))continue;
   if(scheduled&&(old.status!=='NS'||old.feedStatus==='source'&&old.asOf>=g.asOf))continue;
   if(stopped(old)||old.final&&!g.final||old.final&&Date.parse(old.asOf)>Date.parse(g.asOf)&&old.feedStatus==='source')continue;
   if(old.live&&g.live&&old.feedStatus==='source'&&
      (rank(old)>rank(g)||old.homeScore>g.homeScore||old.awayScore>g.awayScore))continue;
  }
  rows.set(key(g),{...g,espnId:old?.source==='ESPN'?old.id:old?.espnId,
    urcId:old?.source==='URC'?old.id:old?.urcId});
  if(board.status!=='source')out.status='partial';
  if(!out.checkedAt||out.checkedAt<g.asOf)out.checkedAt=g.asOf;
  out.pollAfter=Math.min(board.pollAfter||90,90);
  out.competitionStatus={...board.competitionStatus,[g.competition]:board.competitionStatus?.[g.competition]==='source'?'source':'partial'};
 }
 out.games=[...rows.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 return out;
}

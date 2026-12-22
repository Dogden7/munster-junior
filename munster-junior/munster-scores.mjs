import {parseMenResults,menMatchIds,parseMenCentre} from './official-site.mjs';
import {dayAt,fixturePair} from './espn-rugby.mjs';

const minute=60000,dayMs=86400000;
const key=g=>[g.competition,dayAt(Date.parse(g.date)),fixturePair(g)].join('|');
const scored=g=>Number.isInteger(g.homeScore)&&Number.isInteger(g.awayScore);
const saved=g=>({...g,feedStatus:'saved'});
// Confirmed at https://www.munsterrugby.ie/fixture/view/428. Retain the
// result on cold starts even if both upstream sites are unavailable.
export const confirmed={id:'428',urcId:'292633',competition:'urc',home:'Munster',away:'Scarlets',title:'Munster v Scarlets',
 date:'2026-12-18T19:45:00.000Z',timeKnown:true,venue:'Virgin Media Park',status:'FT',live:false,final:true,
 homeScore:10,awayScore:0,minute:null,isMunster:true,provider:true,source:'Munster Rugby',
 url:'https://www.munsterrugby.ie/fixture/view/428',feedStatus:'saved',asOf:'2026-12-18T22:16:21.000Z'};

export function createClubScores({fetchImpl=fetch,now=Date.now}={}){
 let pending,cache;
 const finals=new Map();
 let lastGame,knownFixture;
 async function page(path){
  const res=await fetchImpl('https://www.munsterrugby.ie/fixture/'+path,{
   headers:{Accept:'text/html'},signal:AbortSignal.timeout(4500),redirect:'error'});
  if(!res.ok)throw Error('HTTP '+res.status);
  return res.text();
 }
 async function refresh(today){
  const [results,list]=await Promise.allSettled([
   page('result/14').then(parseMenResults),page('list/14').then(menMatchIds)
  ]);
  const time=now(),asOf=new Date(time).toISOString();
  const recent=g=>Date.parse(g.date)<=time&&time-Date.parse(g.date)<45*dayMs;
  for(const [id,g] of finals)if(!recent(g))finals.delete(id);else finals.set(id,saved(g));
  if(time>=Date.parse(confirmed.asOf)&&recent(confirmed)&&!finals.has(key(confirmed)))finals.set(key(confirmed),confirmed);
  for(const g of results.value||[])if(recent(g))finals.set(key(g),{...g,asOf,feedStatus:'source'});
  const fixtures=(list.value||[]).filter(f=>dayAt(f.kickoff)===today);
  let current=[...finals.values()].find(g=>dayAt(Date.parse(g.date))===today);
  // A fixture can disappear from the upcoming list before the result posts.
  if(fixtures.length)knownFixture=fixtures[0];
  const near=knownFixture&&dayAt(knownFixture.kickoff)===today&&
   time>=knownFixture.kickoff-3600000&&time<knownFixture.kickoff+4*3600000;
  const fixture=near&&time>=knownFixture.kickoff?knownFixture:null;
  if(!current&&fixture){
   try{
    const g=parseMenCentre(await page('view/'+fixture.id),fixture.id);
    if(g&&Date.parse(g.date)===fixture.kickoff){
     current={...g,asOf:new Date(now()).toISOString(),feedStatus:'source'};
     if(g.final)finals.set(key(g),current);
    }
   }catch{console.warn('Munster match centre unavailable',fixture.id)}
  }
  if(!current&&lastGame?.live&&dayAt(Date.parse(lastGame.date))===today)current=saved(lastGame);
  lastGame=current;
  const history=[...finals.values()].filter(g=>dayAt(Date.parse(g.date))!==today);
  const fast=near||current?.live||list.status==='rejected'||results.status==='rejected';
  return {today,current,history,near,until:time+(fast?minute:15*minute)};
 }
 return async()=>{
  const today=dayAt(now());
  if(cache?.today===today&&cache.until>now())return cache;
  if(!pending)pending=refresh(today).then(v=>cache=v).finally(()=>{pending=null});
  return pending;
 };
}

// One row per fixture. A scheduled or missing ESPN score must never hide
// confirmed play. Keep ESPN's event ID for stats when the scores agree.
function choose(primary,club){
 if(!primary)return club;
 if(['POST','CANC','ABD','INTR'].includes(primary.status)&&primary.feedStatus==='source')return primary;
 if(primary.final&&scored(primary)&&(!club.final||club.feedStatus==='saved'||primary.homeScore===club.homeScore&&primary.awayScore===club.awayScore))return {...primary,url:club.url};
 if(club.final||!scored(primary)||!primary.live)return club;
 if(club.feedStatus==='saved')return primary;
 if(club.homeScore>=primary.homeScore&&club.awayScore>=primary.awayScore&&
   (primary.feedStatus!=='source'||club.homeScore>primary.homeScore||club.awayScore>primary.awayScore))return club;
 return {...primary,url:club.url};
}
export function withClubScores(board,club){
 if(!club||club.today!==board.day)return board;
 const history=new Map((board.history||[]).map(g=>[key(g),g]));
 for(const g of club.history)history.set(key(g),choose(history.get(key(g)),g));
 const out={...board,history:[...history.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))};
 if(club.near)out.pollAfter=60;
 const game=club.current;
 if(!game)return out;
 const games=board.games.map(g=>board.status==='saved'?saved(g):g);
 const i=games.findIndex(g=>g.isMunster&&key(g)===key(game));
 const winner=choose(games[i],game);
 if(i===-1)games.push(winner);else games[i]=winner;
 out.games=games.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 if(winner!==game)return out;
 out.pollAfter=60;
 if(game.feedStatus==='source'){
  const primary=['source','partial'].includes(board.status);
  out.status=primary?board.status:'partial';
  out.source=primary?'ESPN & Munster Rugby':'Munster Rugby';
  out.checkedAt=primary&&board.checkedAt>game.asOf?board.checkedAt:game.asOf;
 }else if(board.status==='unavailable'){
  out.status='saved';out.checkedAt=game.asOf;out.source=game.source;
 }
 return out;
}

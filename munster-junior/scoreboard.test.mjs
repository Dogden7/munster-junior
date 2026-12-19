import test from 'node:test';
import assert from 'node:assert/strict';
import {createURCLoader,parseURCMatch} from './urc-scores.mjs';
import {createScoreMemory,reconcileScores} from './scoreboard.mjs';
import {createAppServer} from './server.mjs';

const day='2026-12-18',date=day+'T19:45:00.000Z',asOf=day+'T20:30:00.000Z',now=()=>Date.parse(asOf);
const team=(name,currentScore,finalScore=null)=>({team:{name},score:{currentScore,finalScore}});
const row={match_id:292633,match_status:'in-play',match_period:'first half',stats_data:{
 season:{id:202601},id:292633,dateTime:date,round:7,tbc:0,
 homeTeam:team('Munster Rugby',7),awayTeam:team('Scarlets',0),venue:{name:'Virgin Media Park'}
}};
const g={...parseURCMatch(row),asOf,feedStatus:'source'};
const board=(...games)=>({day,status:'source',games,history:[],source:'ESPN',checkedAt:asOf,pollAfter:60});
const league=(...games)=>({day,games,history:[],asOf,near:true});
const down={...board(),status:'unavailable',checkedAt:null};
const espn={...g,home:'Munster Rugby',source:'ESPN',id:'604081'};
const ft={...g,final:true,live:false,status:'FT',homeScore:10};

test('URC requires a valid season, state and score pair, including a real zero',()=>{
 assert.deepEqual([g.status,g.live,g.home,g.homeScore,g.awayScore],['1H',true,'Munster',7,0]);
 const fixture=parseURCMatch({...row,match_status:'fixture',match_period:'pre match'});
 assert.deepEqual([fixture.status,fixture.live,fixture.homeScore],['NS',false,null]);
 for(const match_period of ['half time','second half','extra time'])assert.ok(parseURCMatch({...row,match_period}).live);
 const post={...row,match_status:'result',match_period:'post match'};
 assert.equal(parseURCMatch(post),null);
 assert.equal(parseURCMatch({...post,stats_data:{...row.stats_data,homeTeam:team('Munster',7,10),awayTeam:team('Scarlets',0,0)}}).homeScore,10);
 for(const change of [{season:{id:202501}},{id:123},{awayTeam:team('TBD',0)},{homeTeam:team('Munster',null)},{homeTeam:team('Munster',-1)}]){
  assert.equal(parseURCMatch({...row,stats_data:{...row.stats_data,...change}}),null);
 }
 assert.equal(parseURCMatch({...row,match_status:'fixture'}),null);
 assert.equal(parseURCMatch({...row,match_status:'postponed'}).status,'POST');
});

test('one public league poll per minute in play, rejects old cache entries and resets on the Irish date',async()=>{
 let time=now(),calls=0,age='0';
 const load=createURCLoader({now:()=>time,fetchImpl:async url=>{
  calls++;assert.equal(new URL(url).hostname,'www.unitedrugby.com');
  return Response.json({data:{matchstats:[row]}},{headers:{age}});
 }});
 const [first,again]=await Promise.all([load(),load()]);
 assert.equal(first.games[0].awayScore,0);
 assert.equal(first,again);assert.equal(calls,1);
 time+=59000;await load();assert.equal(calls,1);
 time+=1001;age='200';assert.equal(await load(),null);
 assert.equal(calls,2);
 time=Date.parse('2026-12-19T00:01Z');age='0';assert.equal(await load(),null);
 assert.equal(calls,3);
});

test('same fixture across feeds is counted once, retaining the ESPN summary link and explicit corrections',()=>{
 const updated=reconcileScores(board({...espn,homeScore:0}),league(g),null);
 assert.deepEqual(updated.games.map(game=>[game.source,game.espnId,game.homeScore]),[['URC','604081',7]]);
 const equal=reconcileScores(board(espn),league(g),null);
 assert.equal(equal.games[0].source,'ESPN');
 assert.equal(reconcileScores(board(espn),league(ft),null).games[0].final,true);
 const corrected=reconcileScores(board({...espn,status:'CANC',live:false}),league(ft),null);
 assert.equal(corrected.games[0].status,'CANC');
 const other={...g,competition:'europe'};
 assert.equal(reconcileScores(board(other),league(g),null).games.length,2);
});

test('a saved scoreboard survives server restarts, outages and delayed fixtures without new live labels',async()=>{
 const entries=new Map();
 const db={isReady:true,get:async k=>entries.get(k),set:async(k,v,o)=>{assert.equal(o.EX,86400);entries.set(k,v)}};
 const start=()=>createScoreMemory({now,store:()=>db});
 await start()(board(g));
 assert.deepEqual([...entries.keys()],['hub:scores:v1:'+day]);
 const load=start(),cached=await load(down);
 assert.deepEqual([cached.status,cached.games[0].homeScore,cached.games[0].feedStatus,cached.checkedAt],['saved',7,'saved',asOf]);
 const delayed=await load(board({...espn,status:'NS',live:false,homeScore:null,awayScore:null}));
 assert.equal(delayed.games[0].homeScore,7);assert.equal(delayed.games[0].feedStatus,'saved');
 const corrected=await load(board({...g,homeScore:5}));
 assert.equal(corrected.games[0].homeScore,5);
 assert.equal((await load(board(ft))).games[0].final,true);
 assert.equal((await load(board(g))).games[0].final,true);
 const cancelled=await load(board({...g,status:'CANC',live:false,homeScore:null,awayScore:null}));
 assert.equal(cancelled.games[0].status,'CANC');
});

test('a broken score store cannot stop good responses, and a previous-day match disappears at midnight',async()=>{
 let time=now();
 const load=createScoreMemory({now:()=>time,store:()=>({isReady:true,get:async()=>'{oops'})});
 assert.equal((await load(board(g))).games.length,1);
 time=Date.parse('2026-12-19T00:01Z');
 assert.equal((await load({...down,day:'2026-12-19'})).games.length,0);
});

test('the public endpoint keeps in-play URC coverage when ESPN and the club website are both unavailable',async t=>{
 const fetchImpl=async url=>url.startsWith('https://www.unitedrugby.com/graphql?')?
  Response.json({data:{matchstats:[row]}}):new Response('',{status:403});
 const server=createAppServer({fetchImpl,liveOptions:{enabled:true,provider:'espn',now}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const feed=await (await fetch('http://127.0.0.1:'+server.address().port+'/api/live-rugby')).json();
 assert.deepEqual([feed.status,feed.source,feed.pollAfter,feed.competitionStatus.europe],['partial','URC',60,'unavailable']);
 assert.deepEqual(feed.games.map(v=>[v.home,v.homeScore,v.awayScore,v.live]),[['Munster',7,0,true]]);
});

test('a calendar response timestamp cannot outrank the first verified score',async()=>{
 const load=createScoreMemory({now});
 await load(board({...espn,live:false,status:'NS',homeScore:null,awayScore:null}));
 const first=await load(board({...g,asOf:day+'T20:29:55.000Z'}));
 assert.equal(first.games[0].live,true);
 assert.equal(first.games[0].homeScore,7);
});

test('URC statistics require both sides, a matching score and meaningful measurements',async()=>{
 const {comparisons}=await import('./urc-stats.mjs');
 const home={scoring:{points:10,tryScored:1},possession:{percentPossession:61.29},attack:{metresMade:405}};
 const away={scoring:{points:0,tryScored:0},possession:{percentPossession:38.71},attack:{metresMade:null}};
 assert.deepEqual(comparisons(ft,home,away),[
  {label:'Possession',home:'61%',away:'39%'},{label:'Tries',home:'1',away:'0'}
 ]);
 assert.deepEqual(comparisons(g,home,away),[]);
 assert.deepEqual(comparisons(ft,home,null),[]);
 assert.deepEqual(comparisons({...ft,final:false},home,away),[]);
 assert.deepEqual(comparisons(ft,home,{...away,possession:{percentPossession:67}}),[{label:'Tries',home:'1',away:'0'}]);
 assert.deepEqual(comparisons({...g,homeScore:0},away,away),[]);
 assert.equal(reconcileScores(board(espn),league(g)).games[0].urcId,g.id);
});

test('match statistics only fetch listed games, share requests and follow the current score',async()=>{
 const {createURCStats}=await import('./urc-stats.mjs');
 let clock=now(),score=7,fail=false,requests=0;
 const read=createURCStats({rounds:async()=>league({...g,homeScore:score}),now:()=>clock,fetchImpl:async url=>{
  requests++;
  const q=new URL(url).searchParams;
  assert.equal(q.get('variables'),'{"match_id":292633}');
  const home=q.get('operationName')==='GetHomeTeamStatsQuery';
  if(fail&&!home)throw Error('offline');
  const teamStats={scoring:{points:home?7:0,tryScored:home?1:0}};
  return Response.json({data:{matchstats:[{stats_data:{[home?'homeTeam':'awayTeam']:{teamStats}}}]}});
 }});
 assert.equal(await read('292630'),null);
 assert.equal(requests,0);
 const [first,again]=await Promise.all([read(g.id),read(g.id)]);
 assert.equal(first.status,'source');
 assert.equal(first,again);
 assert.equal(requests,2);
 clock+=61000;
 fail=true;
 const saved=await read(g.id);
 assert.equal(saved.checkedAt,first.checkedAt);
 assert.equal(saved.status,'saved');
 score=10;
 fail=false;
 assert.equal(await read(g.id),null);
 assert.equal(requests,6);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLiveLoader,normalizeGame,normalizeStandings} from './live-rugby.mjs';
import {createAppServer} from './server.mjs';
const date='2026-12-12T20:00:00Z',game=(status='2H',scores={home:0,away:19})=>({id:42,date,league:{id:31,name:'European Rugby Champions Cup',season:2026},teams:{home:{name:'Bristol Bears'},away:{name:'Munster'}},status:{short:status,elapsed:64},scores});
const standings=(count=16)=>[Array.from({length:count},(_,i)=>({position:i+1,team:{name:i===2?'Munster':'Club '+i},group:'Overall',games:{played:6,win:3,draw:0,lose:3},points:{for:120,against:100},bonus:2,points_total:14, ...{points:{for:120,against:100,total:14}}}))];
test('provider game states preserve zero, distinguish scheduled and final from live',()=>{const live=normalizeGame(game());assert.equal(live.homeScore,0);assert.equal(live.live,true);assert.equal(live.final,false);assert.equal(live.minute,64);assert.equal(live.isMunster,true);assert.equal(normalizeGame(game('FT')).final,true);assert.equal(normalizeGame(game('NS',{home:0,away:0})).homeScore,null);assert.equal(normalizeGame(game('POST')).live,false);assert.equal(normalizeGame(game('XXX')),null);assert.equal(normalizeGame({...game(),league:{name:'Other'}}),null)});
test('standings rejects incomplete URC and only selects Munster group',()=>{assert.equal(normalizeStandings(standings(),'urc').rows.length,16);assert.equal(normalizeStandings(standings(8),'urc'),null);assert.equal(normalizeStandings(standings(6),'europe').rows[2].points,14)});
test('only timed API-Sports fixtures qualify for phone reminders',()=>{
 const fixture=game('NS');
 assert.equal(normalizeGame(fixture).timeKnown,true);
 assert.equal(normalizeGame({...fixture,timeKnown:false}).timeKnown,false);
 for(const date of ['2026-12-12','2026-12-12T00:00:00Z'])assert.equal(normalizeGame({...fixture,date}).timeKnown,false);
});
test('disabled feed is safe and makes no upstream request',async()=>{const load=createLiveLoader({key:'',fetchImpl:()=>{throw Error('must not fetch')}});assert.equal((await load()).status,'not-configured')});
test('concurrent fans share cache; provider error becomes saved not live, quota stays bounded',async()=>{let t=Date.parse(date),calls=0,fail=false;
 const load=createLiveLoader({key:'test-secret',now:()=>t,dailyLimit:12,liveInterval:120,fetchImpl:async(url,opts)=>{calls++;assert.equal(opts.headers['x-apisports-key'],'test-secret');if(fail)throw Error('test-secret');if(url.includes('/games?'))return Response.json({response:[game()],errors:[]});if(url.includes('/standings?'))return Response.json({response:standings(6),errors:[]});return Response.json({response:[],errors:[]})}});
 const values=await Promise.all(Array.from({length:10},()=>load()));assert.equal(values[0].status,'source');assert.equal(values[0].games[0].homeScore,0);assert.equal(values[0].games[0].final,false);assert.equal(calls,3);assert.equal(JSON.stringify(values[0]).includes('test-secret'),false);await load();assert.equal(calls,3);
 t+=121000;fail=true;const stale=await load();assert.equal(stale.status,'saved');assert.equal(stale.checkedAt,values[0].checkedAt);assert.equal(calls,4);await load();assert.equal(calls,4);
 t+=86400000;assert.equal((await load()).status,'unavailable');assert.equal((await load()).games.length,0);
});
test('HTTP live endpoint and script served without credentials',async t=>{const s=createAppServer({liveOptions:{key:''}});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const base='http://127.0.0.1:'+s.address().port;const r=await fetch(base+'/api/live-rugby');assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await r.json()).status,'not-configured');assert.equal((await fetch(base+'/api/live-rugby',{method:'POST'})).status,405);assert.match(await(await fetch(base+'/')).text(),/live\.js\?v=70/);assert.match(await(await fetch(base+'/live.js?v=70')).text(),/api\/live-rugby/)});

import {withApiSports} from './scoreboard.mjs';
test('match-only polling shares 90s checks and reserves the free budget for Munster',async()=>{
 let t=Date.parse(date)-18*3600000,calls=0;
 const other=game();other.teams.away.name='Leinster';
 const load=createLiveLoader({now:()=>t,key:'mock',matchOnly:true,fetchImpl:async url=>{
  calls++;
  assert.match(url,/\/games\?/);
  return Response.json({response:[other,game(t<Date.parse(date)?'NS':'2H')]});
 }});
 for(;t<Date.parse(date);t+=60000)await load();
 assert.equal(calls,8); // Refresh 15 and 2 minutes before kick-off.
 for(let i=0;i<240;i++,t+=30000)await Promise.all([load(),load()]);
 assert.equal(calls,88);
 for(let i=0;i<30;i++,t+=90000)await load();
 assert.equal(calls,95);
 assert.equal((await load()).games[1].feedStatus,'saved');
});
test('Munster score fills an outage, preserves ESPN stats and ignores failed or incomplete feeds',async()=>{
 const api=await createLiveLoader({key:'mock',now:()=>Date.parse(date),matchOnly:true,
  fetchImpl:async()=>Response.json({response:[game()]})})();
 const board={day:api.day,status:'unavailable',games:[]};
 const restored=withApiSports(board,api);
 assert.equal(restored.status,'partial');
 assert.equal(restored.games[0].feedStatus,'source');
 const old={...api.games[0],source:'ESPN',id:'604265',awayScore:10};
 board.games=[old];board.status='source';
 const result=withApiSports(board,api);
 assert.equal(result.games.length,1);
 assert.equal(result.games[0].espnId,old.id);
 assert.equal(result.games[0].awayScore,19);
 assert.equal(withApiSports(board,{...api,status:'saved'}).games[0],old);
 api.games[0].homeScore=null;
 assert.equal(withApiSports(board,api).games[0],old);
});
test('Hub serves an API-Sports match through an ESPN outage without exposing the key',async t=>{
 const s=createAppServer({liveOptions:{apiSportsKey:'mock-private',enabled:true,provider:'espn',now:()=>Date.parse(date)},fetchImpl:async(url,opts)=>{
  if(String(url).startsWith('https://v1.rugby.api-sports.io/games?')&&opts.headers['x-apisports-key']==='mock-private')return Response.json({response:[game()]});
  return new Response('',{status:503});
 }});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 t.after(()=>s.close());
 const feed=await (await fetch('http://127.0.0.1:'+s.address().port+'/api/live-rugby')).json();
 assert.equal(feed.checks.apiSports,'source');
 assert.equal(Date.parse(feed.checks.apiSportsAt),Date.parse(date));
 assert.equal(feed.checks.espnAt,null);
 assert.equal(feed.games.find(g=>g.source==='API-Sports').awayScore,19);
 assert.ok(!JSON.stringify(feed).includes('mock-private'));
});

import {matchChanges} from './notifications.mjs';
test('API-Sports alone primes kickoff and recovers after missing rows without duplicate pushes',async()=>{
 const start=Date.parse(date);
 let t=start-3600000,raw=game('NS'),prior;
 const load=createLiveLoader({key:'mock',matchOnly:true,now:()=>t,
  fetchImpl:async()=>Response.json({response:raw?[raw]:[]})});
 async function step(seconds,row){
  t=start+seconds*1000;raw=row;
  const api=await load();
  const board=withApiSports({day:api.day,status:'unavailable',games:[]},api);
  const g=board.games[0];
  if(!g)return [];
  assert.ok(t-Date.parse(g.asOf)<=180000);
  const change=matchChanges(prior,g);
  prior=change.next;
  return change.alerts.map(a=>a.kind);
 }
 assert.equal((await load()).pollAfter,2700);
 assert.deepEqual(await step(-900,game('NS')),[]);
 assert.equal((await load()).pollAfter,780);
 assert.deepEqual(await step(-120,game('NS')),[]);
 assert.deepEqual(await step(0,game('1H',{home:0,away:0})),['kickoff']);
 assert.deepEqual(await step(90,null),[]);
 assert.deepEqual(await step(180,null),[]);
 assert.deepEqual(await step(270,game('1H',{home:0,away:5})),['scores']);
 assert.deepEqual(await step(360,game('1H',{home:0,away:5})),[]);
 assert.deepEqual(await step(2400,game('HT')),['half']);
 assert.deepEqual(await step(3000,game('2H')),[]);
 assert.deepEqual(await step(6000,game('FT')),['full']);
 assert.deepEqual(await step(6090,game('FT')),[]);
});

test('API-Sports diagnostics report a category without logging provider messages or keys',async t=>{
 const warn=t.mock.method(console,'warn',()=>{});
 const load=createLiveLoader({key:'sensitive-token',matchOnly:true,
  fetchImpl:async()=>Response.json({response:[],errors:{requests:'denied sensitive-token'}})});
 const result=await load();
 assert.equal(result.status,'unavailable');
 assert.deepEqual(warn.mock.calls[0].arguments,['API-Sports games unavailable','Rejected requests']);
 assert.equal(JSON.stringify(result).includes('sensitive-token'),false);
});

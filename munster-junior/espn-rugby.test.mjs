import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseESPNEvent,createESPNLoader,createESPNHistoryLoader,createESPNScheduleLoader,parseESPNSummary,createESPNSummaryLoader,parseESPNPlays} from './espn-rugby.mjs';
import {createAppServer} from './server.mjs';
const date='2026-12-12T20:00:00Z';
function event({name='STATUS_IN_PROGRESS',state='in',completed=false,homeScore='0',awayScore='19',period=2,clock="64'",id='123',home='Bristol Bears',away='Munster Rugby'}={}){
 return {id,date,competitions:[{date,venue:{fullName:'Ashton Gate'},status:{period,displayClock:clock,type:{name,state,completed}},competitors:[{homeAway:'away',team:{displayName:away},score:awayScore},{homeAway:'home',team:{displayName:home},score:homeScore}]}]};
}
test('ESPN normalization respects side, real zero and match state',()=>{const r=parseESPNEvent(event(),'europe');assert.equal(r.home,'Bristol Bears');assert.equal(r.awayScore,19);assert.equal(r.homeScore,0);assert.equal(r.minute,64);assert.equal(r.live,true);assert.equal(r.final,false);assert.equal(r.isMunster,true);assert.equal(r.source,'ESPN');assert.equal(parseESPNEvent(event({name:'STATUS_FINAL',state:'post',completed:true}),'europe').final,true);assert.equal(parseESPNEvent(event({name:'STATUS_SCHEDULED',state:'pre'}),'europe').homeScore,null);assert.equal(parseESPNEvent(event({name:'STATUS_POSTPONED',state:'post',completed:true}),'europe').status,'POST');assert.equal(parseESPNEvent(event({name:'STATUS_HALFTIME',clock:'0:00'}),'europe').status,'HT');assert.equal(parseESPNEvent(event({clock:'15:42'}),'europe').minute,null);assert.equal(parseESPNEvent({},'urc'),null)});
test('ESPN loader makes no request without explicit authorisation',async()=>{const load=createESPNLoader({enabled:false,fetchImpl:()=>{throw Error('must not fetch')}});const r=await load();assert.equal(r.status,'permission-required');assert.deepEqual(r.games,[])});
test('ESPN requests are cached, deduplicated and errors never masquerade as fresh scores',async()=>{let calls=0,t=Date.parse(date),fail=false;const load=createESPNLoader({enabled:true,now:()=>t,fetchImpl:async url=>{calls++;if(fail)throw Error('offline');const id=url.includes('/270557/')?'270557':'271937';assert.ok(url.includes('dates=20261212'));return Response.json({leagues:[{id}],events:id==='271937'?[event()]:[]})}});
 const rs=await Promise.all([load(),load(),load()]);assert.equal(calls,2);assert.equal(rs[0].status,'source');assert.equal(rs[0].games.length,1);assert.equal(rs[0].pollAfter,60);await load();assert.equal(calls,2);t+=61000;fail=true;const stale=await load();assert.equal(stale.status,'saved');assert.equal(stale.games[0].awayScore,19);await load();assert.equal(calls,4);t+=86400000;assert.equal((await load()).status,'unavailable')});
test('wrong competition payload fails closed rather than reporting no fixtures',async()=>{const load=createESPNLoader({enabled:true,now:()=>Date.parse(date),fetchImpl:async()=>Response.json({leagues:[{id:'wrong'}],events:[]})});assert.equal((await load()).status,'unavailable')});
test('default ESPN route is gated and existing API-Sports adapter remains available',async t=>{const s=createAppServer({liveOptions:{provider:'espn',enabled:false,fetchImpl:()=>{throw Error('must not fetch')}}});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const data=await(await fetch('http://127.0.0.1:'+s.address().port+'/api/live-rugby')).json();assert.equal(data.source,'ESPN');assert.equal(data.status,'permission-required')});

test('ESPN real competition metadata uses numeric internal IDs and URL slugs',async()=>{const load=createESPNLoader({enabled:true,now:()=>Date.parse(date),fetchImpl:async url=>{const urc=url.includes('/270557/');return Response.json({leagues:[{id:urc?'8331':'8329',slug:urc?'270557':'271937',name:urc?'United Rugby Championship':'European Rugby Champions Cup'}],events:urc?[]:[event()]})}});const data=await load();assert.equal(data.status,'source');assert.equal(data.games.length,1);assert.equal(data.games[0].competition,'europe')});

test('Bristol alias and actual final result recovered the following day on a fresh server',async()=>{let calls=0;const now=()=>Date.parse('2026-12-13T11:28:00Z');const fetchImpl=async url=>{calls++;const u=new URL(url),id=u.pathname.split('/').at(-2),match=id==='271937'&&u.searchParams.get('dates')==='20261212';return Response.json({leagues:[{slug:id}],events:match?[event({home:'Bristol Rugby',homeScore:'14',awayScore:'15',state:'post',name:'STATUS_FINAL',completed:true,clock:"1'"})]:[]})};const load=createESPNHistoryLoader({enabled:true,now,fetchImpl,fixtures:[{date,competition:'europe'}]});const [a,b]=await Promise.all([load(),load()]);assert.equal(calls,2);assert.equal(a.length,1);assert.deepEqual(a,b);assert.equal(a[0].home,'Bristol Bears');assert.equal(a[0].homeScore,14);assert.equal(a[0].awayScore,15);assert.equal(a[0].minute,null);assert.equal(a[0].final,true);await load();assert.equal(calls,2)});
test('one broken competition does not hide the other and pre-kickoff polling is 60 seconds',async()=>{const load=createESPNLoader({enabled:true,now:()=>Date.parse('2026-12-12T19:58:00Z'),fetchImpl:async url=>url.includes('/270557/')?new Response('',{status:503}):Response.json({leagues:[{slug:'271937'}],events:[event({name:'STATUS_SCHEDULED',state:'pre'})]})});const r=await load();assert.equal(r.status,'partial');assert.equal(r.games.length,1);assert.equal(r.games[0].feedStatus,'source');assert.equal(r.pollAfter,60)});
test('public endpoint returns previous-day final and verified fallback independently of browser history',async t=>{const s=createAppServer({liveOptions:{provider:'espn',enabled:true,now:()=>Date.parse('2026-12-13T11:28:00Z'),fetchImpl:async url=>{const u=new URL(url),id=u.pathname.split('/').at(-2);return Response.json({leagues:[{slug:id}],events:id==='271937'&&u.searchParams.get('dates')==='20261212'?[event({home:'Bristol Rugby',homeScore:'14',awayScore:'15',state:'post',name:'STATUS_FINAL',completed:true})]:[]})}}});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const base='http://127.0.0.1:'+s.address().port;const v=await(await fetch(base+'/api/live-rugby')).json();assert.equal(v.history.find(g=>g.home==='Bristol Bears').awayScore,15);const snapshot=await(await fetch(base+'/api/senior-season')).json();assert.ok(snapshot.results.some(g=>g.home==='Bristol Bears'&&g.homeScore===14&&g.awayScore===15))});

test('schedule loader refreshes only matching fixtures, retains missing ones and coalesces requests',async()=>{
 const base=[{title:'Munster v Scarlets',competition:'urc',date:'2026-12-18T19:45:00Z',round:7,timeKnown:true},{title:'Munster v Leinster',competition:'urc',date:'2026-12-27T19:45:00Z',round:8,timeKnown:true}];
 let calls=0,t=Date.parse('2026-12-15T10:00:00Z'),fail=false;
 const load=createESPNScheduleLoader({enabled:true,fixtures:base,now:()=>t,fetchImpl:async url=>{calls++;assert.match(url,/dates=(202610|202611|202612|202701|202702)/);if(fail)throw Error();const e=event({home:'Munster Rugby',away:'Scarlets',name:'STATUS_SCHEDULED',state:'pre'});e.date=e.competitions[0].date='2026-12-19T17:30:00Z';return Response.json({leagues:[{slug:'270557'}],events:[e]})}});
 const [a,b]=await Promise.all([load('urc'),load('urc')]);assert.equal(calls,5);assert.deepEqual(a,b);assert.equal(a.status,'partial');assert.equal(a.items.length,2);assert.equal(a.items[0].date,'2026-12-19T17:30:00.000Z');assert.equal(a.items[0].round,7);assert.equal(a.items[0].originalDate,base[0].date);assert.equal(a.items[1].feedStatus,'published-schedule');
 t+=1800001;fail=true;const saved=await load('urc');assert.equal(saved.status,'saved');assert.equal(saved.items[0].feedStatus,'saved');assert.equal(saved.items[0].date,a.items[0].date);
 const disabled=createESPNScheduleLoader({enabled:false,fixtures:base,fetchImpl:()=>{throw Error('must not fetch')}});assert.equal(await disabled('urc'),null);
});

test('monthly schedule never promotes an in-progress observation to a live score',async()=>{
 const base=[{title:'Munster v Scarlets',competition:'urc',date:'2026-12-18T19:45:00Z'}];
 const load=createESPNScheduleLoader({enabled:true,fixtures:base,now:()=>Date.parse('2026-12-18T20:30:00Z'),fetchImpl:async()=>{const e=event({home:'Munster Rugby',away:'Scarlets'});e.date=e.competitions[0].date=base[0].date;return Response.json({leagues:[{slug:'270557'}],events:[e]})}});
 assert.equal(await load('urc'),null);
});

const summaryFixture=()=>({header:{id:'123',league:{id:'8329'},competitions:[{date:'2026-12-12T20:00:00Z',competitors:[{homeAway:'home',team:{id:'1',displayName:'Bristol Bears'}},{homeAway:'away',team:{id:'2',displayName:'Munster Rugby'}}],status:{type:{completed:true,state:'post',name:'STATUS_FINAL'}}}]},rosters:['home','away'].map((homeAway,i)=>({homeAway,team:{id:String(i+1)},roster:Array.from({length:23},(_,j)=>({jersey:String(j+1),athlete:{displayName:(i?'Munster ':'Bristol ')+'Player '+(j+1)},captain:j===3}))})),boxscore:{teams:[{team:{id:'1'},statistics:[{name:'possession',label:'Possession',displayValue:'48%'},{name:'tries',label:'Tries',displayValue:'0'}]},{team:{id:'2'},statistics:[{name:'possession',label:'Possession',displayValue:'52%'},{name:'tries',label:'Tries',displayValue:'2'}]}]}});
test('ESPN summary validates the exact event, team membership and complete starting numbers',()=>{
 const raw=summaryFixture(),v=parseESPNSummary(raw,'europe','123');
 assert.equal(v.lineups['Munster Rugby'].length,23);assert.equal(v.lineups['Munster Rugby'][3].captain,true);assert.equal(v.stats[1].home,'0');assert.equal(v.stats[1].away,'2');
 assert.throws(()=>parseESPNSummary(raw,'europe','124'));assert.throws(()=>parseESPNSummary(raw,'urc','123'));
 raw.rosters[1].roster[0].jersey='2';assert.equal(parseESPNSummary(raw,'europe','123').lineups['Munster Rugby'],undefined);
 raw.header.competitions[0].competitors[1].team.displayName='Leinster';assert.throws(()=>parseESPNSummary(raw,'europe','123'));
});
test('match summary is permission gated, cached and preserves the last available data on outages',async()=>{
 let calls=0,t=Date.parse('2026-12-13'),fail=false;const load=createESPNSummaryLoader({enabled:true,now:()=>t,fetchImpl:async url=>{calls++;if(fail)throw Error();if(url.includes('/plays?'))return Response.json({items:[]});assert.match(url,/\/271937\/summary\?event=123$/);return Response.json(summaryFixture())}});
 const [a,b]=await Promise.all([load('europe','123'),load('europe','123')]);assert.equal(calls,2);assert.deepEqual(a,b);assert.equal(a.status,'source');t+=21600001;fail=true;const saved=await load('europe','123');assert.equal(saved.status,'saved');assert.equal(saved.lineups['Bristol Bears'].length,23);
 assert.equal((await createESPNSummaryLoader({enabled:false,fetchImpl:()=>{throw Error('No requests')}})('europe','123')).status,'permission-required');
});
test('summary API rejects arbitrary IDs and returns valid match data',async t=>{
 const s=createAppServer({liveOptions:{provider:'espn',enabled:true,fetchImpl:async()=>Response.json(summaryFixture())}});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const base='http://127.0.0.1:'+s.address().port;
 assert.equal((await fetch(base+'/api/senior-match?competition=bad&id=123')).status,400);
 assert.equal((await fetch(base+'/api/senior-match?competition=europe&id=../123')).status,400);
 const v=await(await fetch(base+'/api/senior-match?competition=europe&id=123')).json();assert.equal(v.status,'source');assert.equal(v.lineups['Bristol Bears'].length,23);
});

test('ESPN scoring timeline rejects unknown players/teams, deduplicates and reconciles final scores',()=>{
 const raw=summaryFixture();raw.header.competitions[0].competitors[0].score='5';raw.header.competitions[0].competitors[1].score='3';raw.rosters[0].roster[0].athlete.id='101';
 const match=parseESPNSummary(raw,'europe','123'),a={id:'1',type:{text:'Try'},clock:{displayValue:"15'"},team:{$ref:'https://sports.core.api.espn.com/v2/sports/rugby/teams/1'},participants:[{athlete:{$ref:'https://sports.core.api.espn.com/v2/sports/rugby/athletes/101'}}]},b={id:'2',type:{text:'Penalty Goal'},clock:{displayValue:"79'+2"},team:{id:'2'}};
 const result=parseESPNPlays({items:[b,a,a,{...a,id:'3',team:{id:'999'},participants:[]},{...a,id:'4',clock:{displayValue:'not known'}}]},raw,match);
 assert.equal(result.events.length,2);assert.equal(result.events[0].player,'Bristol Player 1');assert.equal(result.events[1].minute,81);assert.equal(result.reconciled,true);assert.equal(parseESPNPlays({items:[a]},raw,match).reconciled,false);
});


test('schedule discovers newly announced fixtures with no remaining published baseline and preserves them on outage',async()=>{
 let now=Date.parse('2027-05-20T12:00:00Z'),fail=false;
 const requests=[];
 const load=createESPNScheduleLoader({enabled:true,fixtures:[],now:()=>now,fetchImpl:async url=>{
  requests.push(new URL(url).searchParams.get('dates'));
  if(fail)throw Error('offline');
  const added=event({id:'700',home:'Munster',away:'Leinster',state:'pre',name:'STATUS_SCHEDULED'});
  added.date=added.competitions[0].date='2027-06-05T16:00:00Z';
  return Response.json({leagues:[{slug:'270557'}],events:url.includes('dates=202706')?[added]:[]});
 }});
 const result=await load('urc');
 assert.deepEqual(requests.sort(),['202703','202704','202705','202706','202707']);
 assert.equal(result.status,'source');
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].id,'700');
 assert.equal(result.items[0].source,'ESPN');
 assert.equal(result.items[0].homeScore,null);
 assert.equal(result.items[0].live,false);
 now+=1800001;fail=true;
 const saved=await load('urc');
 assert.equal(saved.status,'saved');
 assert.equal(saved.items[0].id,'700');
 assert.equal(saved.items[0].feedStatus,'saved');
});


test('provider date and time uncertainty survives scoreboard and monthly schedule normalization',async()=>{
 assert.equal(parseESPNEvent(event(),'europe').timeKnown,true);
 for(const field of ['timeValid','dateValid']){
  const top=event();top[field]=false;
  assert.equal(parseESPNEvent(top,'europe').timeKnown,false);
  const nested=event({state:'pre',name:'STATUS_SCHEDULED'});nested.competitions[0][field]=false;
  assert.equal(parseESPNEvent(nested,'europe').timeKnown,false);
  const load=createESPNScheduleLoader({enabled:true,fixtures:[],now:()=>Date.parse('2026-12-10'),fetchImpl:async()=>Response.json({leagues:[{slug:'271937'}],events:[nested]})});
  const result=await load('europe');
  assert.equal(result.items[0].timeKnown,false);
 }
 const uncertain=event({state:'post',name:'STATUS_FINAL',completed:true});uncertain.dateValid=false;
 const history=createESPNHistoryLoader({enabled:true,now:()=>Date.parse('2026-12-13'),fetchImpl:async url=>Response.json({leagues:[{slug:url.includes('/270557/')?'270557':'271937'}],events:url.includes('/271937/')?[uncertain]:[]})});
 assert.equal((await history())[0].timeKnown,false);
});

test('summary distinguishes an actual final from cancellation and completed in-play metadata',()=>{
 const raw=summaryFixture();
 assert.equal(parseESPNSummary(raw,'europe','123').final,true);
 assert.equal(parseESPNSummary(raw,'europe','123').live,false);
 raw.header.competitions[0].status.type={completed:true,state:'post',name:'STATUS_CANCELED'};
 assert.equal(parseESPNSummary(raw,'europe','123').final,false);
 raw.header.competitions[0].status.type={completed:false,state:'in',name:'STATUS_IN_PROGRESS'};
 assert.equal(parseESPNSummary(raw,'europe','123').live,true);
 raw.header.competitions[0].status.type.completed=true;
 assert.equal(parseESPNSummary(raw,'europe','123').live,false);
});

test('timeline outage preserves its observation date and retries before a final cache expires; authoritative empty clears it',async()=>{
 let clock=Date.parse('2026-12-13'),mode='events',timelineCalls=0;
 const card={id:'card-1',type:{text:'Yellow Card'},clock:{displayValue:'20'},team:{id:'1'}};
 const load=createESPNSummaryLoader({enabled:true,now:()=>clock,fetchImpl:async url=>{
  if(!url.includes('/plays?'))return Response.json(summaryFixture());
  timelineCalls++;
  if(mode==='fail')throw Error('timeline outage');
  return Response.json({items:mode==='empty'?[]:[card]});
 }});
 const first=await load('europe','123');
 assert.equal(first.eventsStatus,'source');
 assert.equal(first.events.length,1);
 assert.equal(first.eventsCheckedAt,new Date(clock).toISOString());
 clock+=21600000;mode='fail';
 const stale=await load('europe','123');
 assert.equal(stale.status,'source');
 assert.equal(stale.eventsStatus,'saved');
 assert.deepEqual(stale.events,first.events);
 assert.equal(stale.eventsCheckedAt,first.eventsCheckedAt);
 assert.notEqual(stale.checkedAt,first.checkedAt);
 assert.equal(stale.eventsReconciled,false);
 clock+=119999;await load('europe','123');assert.equal(timelineCalls,2);
 clock++;mode='empty';const corrected=await load('europe','123');
 assert.equal(timelineCalls,3);
 assert.equal(corrected.eventsStatus,'source');
 assert.deepEqual(corrected.events,[]);
 assert.equal(corrected.eventsCheckedAt,new Date(clock).toISOString());
});

test('an initially missing final timeline retries after two minutes and whole-summary outage retains its timestamp',async()=>{
 let clock=Date.parse('2026-12-13'),mode='fail-timeline',calls=0;
 const load=createESPNSummaryLoader({enabled:true,now:()=>clock,fetchImpl:async url=>{
  calls++;
  if(mode==='fail-all')throw Error('summary outage');
  if(url.includes('/plays?')){
   if(mode==='fail-timeline')return new Response('',{status:503});
   return Response.json({items:[]});
  }
  return Response.json(summaryFixture());
 }});
 const missing=await load('europe','123');
 assert.equal(missing.eventsStatus,'unavailable');
 assert.equal(missing.eventsCheckedAt,null);
 clock+=119999;await load('europe','123');assert.equal(calls,2);
 clock++;mode='ok';const observed=await load('europe','123');assert.equal(calls,4);
 assert.equal(observed.eventsStatus,'source');
 clock+=21600000;mode='fail-all';const saved=await load('europe','123');
 assert.equal(saved.status,'saved');
 assert.equal(saved.eventsStatus,'saved');
 assert.equal(saved.eventsCheckedAt,observed.eventsCheckedAt);
 assert.equal(saved.checkedAt,observed.checkedAt);
});

test('summary refresh cadence is one minute in play, five minutes before play and six hours after a verified final',async()=>{
 let clock=Date.parse('2026-12-12T19:00:00Z'),state='pre',calls=0;
 const raw=summaryFixture();
 const load=createESPNSummaryLoader({enabled:true,now:()=>clock,fetchImpl:async url=>{
  if(url.includes('/plays?'))return Response.json({items:[]});
  calls++;
  raw.header.competitions[0].status.type={state,completed:state==='post',name:state==='pre'?'STATUS_SCHEDULED':state==='post'?'STATUS_FINAL':'STATUS_IN_PROGRESS'};
  return Response.json(raw);
 }});
 await load('europe','123');clock+=299999;await load('europe','123');assert.equal(calls,1);
 clock++;state='in';assert.equal((await load('europe','123')).live,true);assert.equal(calls,2);
 clock+=59999;await load('europe','123');assert.equal(calls,2);
 clock++;await load('europe','123');assert.equal(calls,3);
 clock+=60000;state='post';assert.equal((await load('europe','123')).final,true);assert.equal(calls,4);
 clock+=21599999;await load('europe','123');assert.equal(calls,4);
 clock++;await load('europe','123');assert.equal(calls,5);
});


function previousRow(overrides={}){
 return {id:'1000',gameDate:'2026-10-12T20:00Z',atVs:'vs',homeTeamId:'1',awayTeamId:'2',homeTeamScore:'14',awayTeamScore:'15',gameResult:'L',opponent:{id:'2',displayName:'Munster'},links:[{href:'https://www.espn.com/rugby/match/_/gameId/1000/league/271937'}],...overrides};
}

test('summary previous results validate both owners and reuse all five supported form competitions',()=>{
 const raw=summaryFixture(),sides=raw.header.competitions[0].competitors;
 raw.lastFiveGames=[{team:sides[0].team,events:['270557','271937','267979','270559','272073'].map((league,index)=>previousRow({id:String(1000+index),links:[{href:'https://www.espn.com/rugby/match/_/gameId/'+(1000+index)+'/league/'+league}]}))}];
 raw.headToHeadGames={team:sides[1].team,events:[previousRow({id:'1001',atVs:'@',gameResult:'W',opponent:{id:'1',displayName:'Bristol Rugby'},links:[{href:'https://www.espn.com/rugby/match/_/gameId/1001/league/271937'}]})]};
 const result=parseESPNSummary(raw,'europe','123').previousMatches;
 assert.equal(result.length,5);
 assert.deepEqual(new Set(result.map(row=>row.competition)),new Set(['urc','europe','prem','top14','challenge']));
 assert.ok(result.every(row=>row.final===true&&row.home==='Bristol Bears'&&row.away==='Munster'&&row.homeScore===14&&row.awayScore===15&&row.source==='ESPN'));
 assert.equal(result.filter(row=>row.id==='1000').length,1);
});

test('summary previous results reject unrelated teams, invalid outcomes, future games and untrusted competition links',()=>{
 const cases=[
  {homeTeamId:'999'},
  {awayTeamId:'999'},
  {homeTeamScore:'invalid'},
  {awayTeamScore:-1},
  {gameResult:'W'},
  {gameDate:'2026-12-12T20:00Z'},
  {gameDate:'2026-12-13T20:00Z'},
  {gameDate:2026},
  {live:true},
  {final:false},
  {status:{type:{state:'in'}}},
  {opponent:{id:'2',displayName:'Leinster'}},
  {opponent:{id:'3',displayName:'Munster'}},
  {links:[{href:'https://evil.example/rugby/match/_/gameId/1000/league/271937'}]},
  {links:[{href:'https://www.espn.com/rugby/match/_/gameId/1000/league/999999'}]},
  {links:[{href:'https://www.espn.com/rugby/match/_/gameId/2222/league/271937'}]},
  {links:[{href:'https://user:pass@www.espn.com/rugby/match/_/gameId/1000/league/271937'}]},
  {links:[{href:'https://www.espn.com/rugby/match/_/gameId/1000/league/271937'},{href:'https://www.espn.com/rugby/match/_/gameId/1000/league/270557'}]}
 ];
 for(const invalid of cases){
  const raw=summaryFixture();raw.lastFiveGames=[{team:raw.header.competitions[0].competitors[0].team,events:[previousRow(invalid)]}];
  assert.deepEqual(parseESPNSummary(raw,'europe','123').previousMatches,[],JSON.stringify(invalid));
 }
 for(const team of [{id:'999',displayName:'Bristol Bears'},{id:'1',displayName:'Leinster'}]){
  const raw=summaryFixture();raw.lastFiveGames=[{team,events:[previousRow()]}];
  assert.deepEqual(parseESPNSummary(raw,'europe','123').previousMatches,[]);
 }
 const raw=summaryFixture();raw.headToHeadGames={team:raw.header.competitions[0].competitors[0].team,events:[previousRow({awayTeamId:'3',opponent:{id:'3',displayName:'Bath Rugby'}})]};
 assert.deepEqual(parseESPNSummary(raw,'europe','123').previousMatches,[]);
});

test('conflicting duplicate previous results are discarded while equivalent owner views are deduplicated',()=>{
 const raw=summaryFixture(),sides=raw.header.competitions[0].competitors;
 raw.lastFiveGames=[{team:sides[0].team,events:[previousRow()]},{team:sides[1].team,events:[previousRow({atVs:'@',gameResult:'W',opponent:{id:'1',displayName:'Bristol Bears'}})]}];
 assert.equal(parseESPNSummary(raw,'europe','123').previousMatches.length,1);
 raw.lastFiveGames[1].events[0].awayTeamScore='16';
 assert.equal(parseESPNSummary(raw,'europe','123').previousMatches.length,0);
});

test('a summary with verified previous results remains available before lineups are published',async()=>{
 const raw=summaryFixture();raw.header.competitions[0].status.type={name:'STATUS_SCHEDULED',state:'pre',completed:false};delete raw.rosters;delete raw.boxscore;
 raw.lastFiveGames=[{team:raw.header.competitions[0].competitors[0].team,events:[previousRow()]}];
 const load=createESPNSummaryLoader({enabled:true,fetchImpl:async()=>Response.json(raw)});
 const result=await load('europe','123');
 assert.equal(result.status,'source');
 assert.equal(result.previousMatches.length,1);
 assert.deepEqual(result.lineups,{});
});

test('new schedule loader recovers an unlisted final across a month boundary after restart',async()=>{
 const final=event({name:'STATUS_FINAL',state:'post',completed:true,homeScore:'14',awayScore:'15'});
 final.date=final.competitions[0].date='2026-12-31T20:00:00Z';
 const load=createESPNScheduleLoader({enabled:true,fixtures:[],now:()=>Date.parse('2027-01-02T12:00:00Z'),fetchImpl:async url=>Response.json({leagues:[{slug:'271937'}],events:url.includes('dates=202612')?[final]:[]})});
 const result=await load('europe');
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].final,true);
 assert.equal(result.items[0].homeScore,14);
 assert.equal(result.items[0].awayScore,15);
 assert.equal(result.items[0].feedStatus,'source');
});

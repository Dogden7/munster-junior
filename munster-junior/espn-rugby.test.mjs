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
 const load=createESPNScheduleLoader({enabled:true,fixtures:base,now:()=>t,fetchImpl:async url=>{calls++;assert.match(url,/dates=(202612|202701|202702)/);if(fail)throw Error();const e=event({home:'Munster Rugby',away:'Scarlets',name:'STATUS_SCHEDULED',state:'pre'});e.date=e.competitions[0].date='2026-12-19T17:30:00Z';return Response.json({leagues:[{slug:'270557'}],events:[e]})}});
 const [a,b]=await Promise.all([load('urc'),load('urc')]);assert.equal(calls,3);assert.deepEqual(a,b);assert.equal(a.status,'partial');assert.equal(a.items.length,2);assert.equal(a.items[0].date,'2026-12-19T17:30:00.000Z');assert.equal(a.items[0].round,7);assert.equal(a.items[0].originalDate,base[0].date);assert.equal(a.items[1].feedStatus,'published-schedule');
 t+=1800001;fail=true;const saved=await load('urc');assert.equal(saved.status,'saved');assert.equal(saved.items[0].feedStatus,'saved');assert.equal(saved.items[0].date,a.items[0].date);
 const disabled=createESPNScheduleLoader({enabled:false,fixtures:base,fetchImpl:()=>{throw Error('must not fetch')}});assert.equal(await disabled('urc'),null);
});

test('monthly schedule never promotes an in-progress observation to a live score',async()=>{
 const base=[{title:'Munster v Scarlets',competition:'urc',date:'2026-12-18T19:45:00Z'}];
 const load=createESPNScheduleLoader({enabled:true,fixtures:base,now:()=>Date.parse('2026-12-18T20:30:00Z'),fetchImpl:async()=>{const e=event({home:'Munster Rugby',away:'Scarlets'});e.date=e.competitions[0].date=base[0].date;return Response.json({leagues:[{slug:'270557'}],events:[e]})}});
 assert.equal(await load('urc'),null);
});

const summaryFixture=()=>({header:{id:'123',league:{id:'8329'},competitions:[{date:'2026-12-12T20:00:00Z',competitors:[{homeAway:'home',team:{id:'1',displayName:'Bristol Bears'}},{homeAway:'away',team:{id:'2',displayName:'Munster Rugby'}}],status:{type:{completed:true}}}]},rosters:['home','away'].map((homeAway,i)=>({homeAway,team:{id:String(i+1)},roster:Array.from({length:23},(_,j)=>({jersey:String(j+1),athlete:{displayName:(i?'Munster ':'Bristol ')+'Player '+(j+1)},captain:j===3}))})),boxscore:{teams:[{team:{id:'1'},statistics:[{name:'possession',label:'Possession',displayValue:'48%'},{name:'tries',label:'Tries',displayValue:'0'}]},{team:{id:'2'},statistics:[{name:'possession',label:'Possession',displayValue:'52%'},{name:'tries',label:'Tries',displayValue:'2'}]}]}});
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
 assert.deepEqual(requests.sort(),['202705','202706','202707']);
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

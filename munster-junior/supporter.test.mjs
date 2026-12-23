import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonRows,seasonCalendar} from './season-calendar.mjs';
import {createMatchdayMonitor,assessMatchday} from './matchday-monitor.mjs';
import {withApiSports} from './scoreboard.mjs';
import {createAppServer} from './server.mjs';

const fixture=seasonRows().find(f=>f.home==='Munster'&&f.away==='Leinster'&&f.competition==='urc');
const start=Date.parse(fixture.date),minute=60000;
const tick=start+10*minute;
const game={...fixture,status:'1H',live:true,homeScore:0,awayScore:5,isMunster:true,
 source:'API-Sports',feedStatus:'source',asOf:new Date(tick).toISOString()};
test('season subscription keeps stable UIDs across fixture changes, includes cancellations and handles TBC',()=>{
 const rows=seasonRows();
 assert.equal(new Set(rows.map(f=>f.slot)).size,rows.length);
 const {slot,group,originalDate,...data}=fixture;
 const changes={...data,date:'2026-12-28T15:00:00Z',venue:'Cork, Munster\r\nX-EXTRA:bad'};
 const next=seasonRows({urc:{items:[changes]}});
 assert.equal(next.length,rows.length);
 const changed=next.find(r=>r.slot===slot);
 assert.equal(changed.date,changes.date);
 const uid=r=>seasonCalendar([r]).match(/UID:(.*)/)[1];
 assert.equal(uid(fixture),uid(changed));
 const result=seasonCalendar([changed]);
 assert.match(result,/DTSTART:20261228T150000Z/);
 assert.doesNotMatch(result,/\r\nX-EXTRA:/);
 assert.ok(result.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
 assert.match(seasonCalendar([{...changed,status:'POST'}]),/STATUS:CANCELLED/);
 const tbc=seasonCalendar([{...changed,date:'2026-12-28',timeKnown:false}]);
 assert.match(tbc,/DTSTART;VALUE=DATE:20261228/);
 assert.match(tbc,/STATUS:TENTATIVE/);
 assert.match(tbc,/DTEND;VALUE=DATE:20261229/);
});
test('match monitor distinguishes missing play, no matches, stale feeds, confirmed scores and finished games',()=>{
 const state=(rows,now=tick)=>assessMatchday([fixture],{games:rows},now).state;
 assert.equal(state([],start-60*minute),'idle');
 assert.equal(state([],start-15*minute),'scheduled');
 assert.equal(state([]),'delayed');
 assert.equal(state([{...game,asOf:fixture.date}]),'delayed');
 assert.equal(state([{...game,feedStatus:'saved'}]),'delayed');
 assert.equal(state([game]),'tracking');
 assert.equal(state([{...game,live:false,final:true}]),'finished');
});
test('background checks share in-flight requests and report interruptions once, then recovery',async()=>{
 let loading=0,bad=true;
 const log=[];
 const monitor=createMatchdayMonitor({now:()=>tick,loadSenior:async()=>({}),loadLive:async()=>{
  loading++;
  if(bad)throw Error('offline');
  return {games:[game]};
 },report:(_,state)=>log.push(state)});
 await Promise.all([monitor.tick(),monitor.tick()]);
 assert.equal(loading,1);
 await monitor.tick();
 bad=false;await monitor.tick();
 assert.deepEqual(log,['delayed','tracking']);
 assert.equal(monitor.status().state,'tracking');
});
test('current API-Sports changes fill a provider outage without replacing an in-progress game',()=>{
 for(const status of ['POST','CANC']){
  const change={...game,live:false,status,homeScore:null,awayScore:null};
  const board={day:'2026-12-27',games:[],status:'unavailable'};
  const api={day:board.day,status:'source',games:[change]};
  assert.equal(withApiSports(board,api).games[0].status,status);
  assert.equal(withApiSports({...board,games:[game]},api).games[0].live,true);
 }
});
test('Hub serves a readable season calendar, support features and versioned offline assets',async t=>{
 const server=createAppServer({liveOptions:{key:''},fetchImpl:async()=>{throw Error('offline')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close());
 const request=path=>fetch('http://127.0.0.1:'+server.address().port+path);
 const calendar=await request('/season.ics');
 assert.match(calendar.headers.get('content-type'),/^text\/calendar/);
 const text=await calendar.text();
 assert.match(text,/SUMMARY:Munster v Leinster/);
 assert.match(text,/Champions Cup/);
 assert.doesNotMatch(text,/VALARM/);
 assert.ok((text.match(/BEGIN:VEVENT/g)||[]).length>=20);
 assert.ok(Array.isArray((await (await request('/api/follow')).json()).items));
 assert.equal((await request('/api/matchday')).status,200);
 const shell=await (await request('/sw.js')).text();
 const html=await (await request('/')).text();
 const assets=new Set();
 for(const [,asset] of html.matchAll(/(?:src|href)="\/([^"]+?\.(?:css|js)\?v=\d+)"/g)){
  assert.ok(!assets.has(asset),'Duplicate asset '+asset);
  assets.add(asset);
  assert.ok(shell.includes("'./"+asset+"'"),asset);
  assert.equal((await request('/'+asset)).status,200);
 }
 assert.match(html,/follow.js\?v=71/);
});

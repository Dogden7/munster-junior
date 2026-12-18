import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('public/team-data.js',import.meta.url),'utf8');
const storageKey='hub-match-summaries-v1';
const match={source:'ESPN',id:'604265',competition:'europe',date:'2026-12-18T19:45:00Z',home:'Bristol Bears',away:'Munster'};
const teams=[match.home,match.away];
const initialTime=Date.parse('2026-12-18T21:45:00Z');
function payload(overrides={}){
 return {...match,status:'source',final:true,checkedAt:new Date(initialTime).toISOString(),url:'https://www.espn.com/rugby/lineups/_/gameId/604265/league/271937',
  lineups:{Munster:[{number:1,name:'Test Player'}]},stats:[{label:'Possession',home:'48%',away:'52%'}],events:[{id:'p1',type:'Try',team:'Munster',minute:19,player:'Test Player'}],...overrides};
}
function element(tag){
 return {tag,children:[],textContent:'',append(...children){this.children.push(...children)}};
}
function textContent(node){return [node.textContent,...node.children.map(textContent)].join(' ')}
function client({storage=new Map(),fetchImpl=async()=>{throw Error('offline')},now=initialTime}={}){
 let clock=now;
 class ClockDate extends Date {static now(){return clock}}
 const context={window:{HubPublished:{matches:[],profiles:{}}},Date:ClockDate,URLSearchParams,AbortSignal,
  document:{createElement:element},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},fetch:fetchImpl};
 vm.runInNewContext(source,context);
 return {api:context.window.HubTeamData,advance:milliseconds=>{clock+=milliseconds},storage};
}
function request(api,fixture=match,pair=teams){
 return new Promise(resolve=>{if(!api.requestSummary(fixture,pair,()=>resolve(true)))resolve(false)});
}

test('verified match summaries survive reload with saved lineups, stats and events while offline',async()=>{
 let calls=0;
 const storage=new Map(),first=client({storage,fetchImpl:async()=>{calls++;return Response.json(payload())}});
 await Promise.all([request(first.api),request(first.api),request(first.api)]);
 assert.equal(calls,1);
 assert.equal(first.api.summary(match,teams).status,'source');
 assert.equal(JSON.parse(storage.get(storageKey)).length,1);
 const restored=client({storage});
 const saved=restored.api.summary(match,teams);
 assert.equal(saved.status,'saved');
 assert.equal(saved.lineups.Munster[0].name,'Test Player');
 assert.equal(saved.stats[0].away,'52%');
 assert.equal(saved.events[0].minute,19);
 await request(restored.api);
 assert.equal(restored.api.summary(match,teams).status,'saved');
 assert.equal(restored.api.summary(match,teams).checkedAt,payload().checkedAt);
});

test('restored summary matches only its exact competition, event, date and home/away pairing',()=>{
 const storage=new Map([[storageKey,JSON.stringify([payload()])]]),{api}=client({storage});
 assert.ok(api.summary(match,teams));
 assert.equal(api.summary({...match,id:'700'},teams),null);
 assert.equal(api.summary({...match,competition:'urc'},teams),null);
 assert.equal(api.summary({...match,date:'2026-12-19T19:45:00Z'},teams),null);
 assert.equal(api.summary(match,['Munster','Bristol Bears']),null);
 assert.equal(api.summary(match,['Bristol Bears','Scarlets']),null);
});

test('empty unavailable refresh preserves verified data and retries saved final summaries promptly',async()=>{
 let response=payload(),calls=0;
 const {api,advance}=client({fetchImpl:async()=>{calls++;return Response.json(response)}});
 await request(api);
 advance(3600001);
 response={...payload(),status:'unavailable',lineups:{},stats:[],events:[]};
 await request(api);
 assert.equal(api.summary(match,teams).status,'saved');
 assert.equal(api.summary(match,teams).lineups.Munster.length,1);
 assert.equal(api.summary(match,teams).events.length,1);
 assert.equal(await request(api),false);
 assert.equal(calls,2);
 advance(120001);
 response=payload({checkedAt:new Date(initialTime+3720002).toISOString(),lineups:{},stats:[],events:[]});
 await request(api);
 const corrected=api.summary(match,teams);
 assert.equal(corrected.status,'source');
 assert.equal(Object.keys(corrected.lineups).length,0);
 assert.equal(corrected.stats.length,0);
 assert.equal(corrected.events.length,0);
});

test('live summaries use a one-minute refresh cadence and stale observations lose their source label',async()=>{
 let calls=0;
 const fixture={...match,live:true};
 const {api,advance}=client({fetchImpl:async()=>{calls++;return Response.json(payload({live:true,final:false}))}});
 await request(api,fixture);
 advance(59000);
 assert.equal(await request(api,fixture),false);
 advance(1001);
 await request(api,fixture);
 assert.equal(calls,2);
 advance(120000);
 assert.equal(api.summary(fixture,teams).status,'saved');
});

test('older source observations and a summary for a different date cannot replace saved match content',async()=>{
 let response=payload();
 const {api,advance}=client({fetchImpl:async()=>Response.json(response)});
 await request(api);
 advance(3600001);
 response=payload({checkedAt:new Date(initialTime-60000).toISOString(),lineups:{},stats:[],events:[]});
 await request(api);
 assert.equal(api.summary(match,teams).lineups.Munster.length,1);
 advance(120001);
 response=payload({date:'2026-12-19T19:45:00Z',checkedAt:new Date(initialTime+3720002).toISOString(),lineups:{},stats:[],events:[]});
 await request(api);
 assert.equal(api.summary(match,teams).events.length,1);
});

test('events retain their own saved timestamp when lineups were refreshed more recently',async()=>{
 const oldTime=new Date(initialTime-600000).toISOString();
 const {api}=client({fetchImpl:async()=>Response.json(payload({eventsStatus:'saved',eventsCheckedAt:oldTime}))});
 await request(api);
 const root=element('section');
 assert.equal(api.renderEvents(root,match,teams),true);
 const label=textContent(root);
 assert.match(label,/Saved events/);
 assert.match(label,/21:35/);
 assert.doesNotMatch(label,/21:45/);
});

test('corrupt persisted payloads are ignored and saved summary storage remains bounded',()=>{
 const broken=payload({lineups:{Munster:[{number:1,name:'One'},{number:1,name:'Duplicate'}]}});
 const malformed=client({storage:new Map([[storageKey,JSON.stringify([broken])]])});
 assert.equal(malformed.api.summary(match,teams),null);
 const oversized=client({storage:new Map([[storageKey,' '.repeat(750001)]])});
 assert.equal(oversized.api.summary(match,teams),null);
 const values=Array.from({length:45},(_,index)=>payload({id:String(index+1),url:'https://www.espn.com/rugby/lineups/_/gameId/'+(index+1)+'/league/271937'}));
 const bounded=client({storage:new Map([[storageKey,JSON.stringify(values)]])});
 assert.ok(bounded.api.summary({...match,id:'40'},teams));
 assert.equal(bounded.api.summary({...match,id:'41'},teams),null);
});


test('history-only summaries persist verified prior results and reject future or malformed history',async()=>{
 const previous={id:'123',competition:'prem',home:'Bristol Bears',away:'Bath',homeScore:0,awayScore:19,date:'2026-12-10T14:00:00Z',final:true,source:'ESPN'};
 const storage=new Map(),history=payload({lineups:{},stats:[],events:[],previousMatches:[previous]});
 const first=client({storage,fetchImpl:async()=>Response.json(history)});
 await request(first.api);
 assert.equal(first.api.summary(match,teams).previousMatches[0].homeScore,0);
 const restored=client({storage});
 assert.equal(restored.api.summary(match,teams).status,'saved');
 assert.equal(restored.api.summary(match,teams).previousMatches.length,1);
 for(const row of [{...previous,final:false},{...previous,date:'2026-12-19T14:00:00Z'},{...previous,awayScore:-1}]){
  const invalid=client({storage:new Map([[storageKey,JSON.stringify([{...history,previousMatches:[row]}])]])});
  assert.equal(invalid.api.summary(match,teams),null);
 }
});


test('refreshed final lineups retry a saved or unavailable timeline after two minutes',async()=>{
 for(const eventsStatus of ['saved','unavailable']){
  let calls=0;
  const {api,advance}=client({fetchImpl:async()=>{
   calls++;
   return Response.json(payload({eventsStatus,eventsCheckedAt:new Date(initialTime-600000).toISOString()}));
  }});
  await request(api);
  assert.equal(api.summary(match,teams).status,'source');
  advance(119999);
  assert.equal(await request(api),false);
  advance(2);
  assert.equal(await request(api),true);
  assert.equal(calls,2);
 }
});

test('event freshness metadata is validated while summaries without it remain compatible',async()=>{
 const invalid=[
  {eventsStatus:'unexpected',eventsCheckedAt:null},
  {eventsStatus:'source',eventsCheckedAt:null},
  {eventsStatus:'source'},
  {eventsStatus:'saved',eventsCheckedAt:'invalid'},
  {eventsCheckedAt:'invalid'}
 ];
 for(const metadata of invalid){
  const {api}=client({fetchImpl:async()=>Response.json(payload(metadata))});
  await request(api);
  assert.equal(api.summary(match,teams),null);
 }
 for(const metadata of [{},{eventsStatus:'unavailable',eventsCheckedAt:null},{eventsStatus:'source',eventsCheckedAt:new Date(initialTime).toISOString()}]){
  const {api}=client({fetchImpl:async()=>Response.json(payload(metadata))});
  await request(api);
  assert.equal(api.summary(match,teams).status,'source');
 }
});

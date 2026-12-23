import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import webpush from 'web-push';
import {createNotifications,matchChanges,validSubscription} from './notifications.mjs';

const now=Date.parse('2026-12-18T19:45:00Z');
const at=new Date(now).toISOString();
const fixture={id:'604081',competition:'urc',isMunster:true,home:'Munster',away:'Scarlets',date:at,asOf:at,feedStatus:'source',status:'NS',homeScore:null,awayScore:null};
const live={...fixture,live:true,status:'1H',homeScore:0,awayScore:0};
const sub=()=>({endpoint:'https://web.push.apple.com/'+randomBytes(24).toString('base64url'),keys:{auth:randomBytes(16).toString('base64url'),p256dh:webpush.generateVAPIDKeys().publicKey}});

test('push endpoints and keys must belong to a supported browser push service',()=>{
 const s=sub();
 assert.ok(validSubscription(s));
 for(const endpoint of ['https://example.org','https://web.push.apple.com.example.org/test','https://fcm.googleapis.com/other','https://web.push.apple.com:444/abc','http://web.push.apple.com/abc','https://other@web.push.apple.com/test']){
  assert.equal(validSubscription({...s,endpoint}),false);
 }
 assert.equal(validSubscription({...s,keys:{...s.keys,p256dh:'abc'}}),false);
});

test('match transitions skip replays, preserve zeroes and handle the break, cards and full time',()=>{
 const scored={...live,homeScore:5,minute:12};
 const card={type:'Yellow card',id:'evt',team:'Scarlets',minute:12};
 const initial=matchChanges(null,scored,[card]);
 assert.deepEqual(initial.alerts,[]);
 assert.deepEqual(matchChanges(initial.next,scored,[card]).alerts,[]);
 let prior;
 const step=(g,events=[])=>{
  const {next,alerts}=matchChanges(prior,g,events);prior=next;return alerts.map(x=>x.kind);
 };
 assert.deepEqual(step(fixture),[]);
 assert.deepEqual(step(live),['kickoff']);
 assert.deepEqual(step(scored,[card]),['scores','cards']);
 assert.deepEqual(step(scored,[card]),[]);
 assert.deepEqual(step({...scored,status:'HT'}),['half']);
 assert.deepEqual(step({...scored,status:'HT'}),[]);
 const end={...scored,status:'FT',live:false,final:true};
 assert.deepEqual(step(end),['full']);
 assert.deepEqual(step(end),[]);
});

test('subscription opt-in, encrypted storage, test, filtering, fresh updates and unsubscribe',async t=>{
 const store=new Map(),fields=new Map(),sent=[];
 const db={isReady:true,
  get:k=>store.get(k),set:(k,v,o)=>{if(o?.NX&&store.has(k))return null;store.set(k,v);return 'OK'},
  incr:()=>1,expire:()=>true,hLen:()=>fields.size,hSet:(_,k,v)=>fields.set(k,v),
  hExists:(_,k)=>fields.has(k),hDel:(_,k)=>fields.delete(k),hGetAll:()=>Object.fromEntries(fields)};
 let game=fixture;
 const origin='https://munster-rugby-hub.onrender.com',keys=webpush.generateVAPIDKeys();
 const service=createNotifications({origin,db,privateKey:keys.privateKey,now:()=>now,
  loadLive:async()=>({status:'source',games:[game]}),
  loadSenior:async()=>({news:{status:'source',items:[{date:at,url:'article'}],teamSheets:[{...fixture,date:at.slice(0,10),source:'article'}]}}),
  send:async(subscription,payload,options)=>{
   const request=webpush.generateRequestDetails(subscription,payload,options);
   assert.ok(request.headers.Authorization);
   assert.ok(!request.body.includes('Munster'));
   sent.push(JSON.parse(payload));
  }
 });
 const server=createServer(service.handle);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/notifications';
 const subscription=sub();
 const post=(action,types=['scores','teams'],from=origin)=>fetch(url,{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify({action,types,subscription})}).then(r=>r.status);
 assert.deepEqual(await (await fetch(url)).json(),{publicKey:keys.publicKey});
 assert.equal(await post('save',[],'https://example.org'),403);
 assert.equal(await post('save',['fake']),400);
 assert.equal(await post('test'),404);
 assert.equal(await post('save'),200);
 assert.equal(fields.size,1);
 assert.ok(![...fields.values()][0].includes(subscription.endpoint));
 assert.equal(await post('test'),200);
 assert.equal(await post('test'),429);
 const tick=async g=>{game=g;store.delete('hub:push:poll');store.delete('hub:push:news-poll');await service.tick()};
 await tick(fixture);await tick(live);
 await tick({...live,homeScore:5,feedStatus:'saved'});
 await tick({...live,homeScore:5,asOf:'2025-01-01'});
 await tick({...live,homeScore:5,isMunster:false});
 assert.deepEqual(sent.map(s=>s.kind),['test','teams']);
 assert.match(sent[1].link,/Scarlets&lineup=teams$/);
 await tick({...live,id:'428',source:'Munster Rugby',homeScore:5});
 await tick({...live,home:'Munster Rugby',source:'ESPN',homeScore:5});
 assert.equal(sent[2].body,'Munster 5–0 Scarlets');
 assert.equal(await post('remove'),200);
 await tick({...live,homeScore:10});
 assert.equal(sent.length,3);
 assert.equal(fields.size,0);
});

test('15-minute reminder requires opt-in and fresh scheduled play, once across providers',async t=>{
 const store=new Map(),fields=new Map(),sent=[];
 const db={isReady:true,
  get:k=>store.get(k),set:(k,v,o)=>{if(o?.NX&&store.has(k))return null;store.set(k,v);return 'OK'},
  incr:()=>1,expire:()=>true,hLen:()=>fields.size,hSet:(_,k,v)=>fields.set(k,v),
  hExists:(_,k)=>fields.has(k),hDel:(_,k)=>fields.delete(k),hGetAll:()=>Object.fromEntries(fields)};
 let game;
 const origin='https://example.org',keys=webpush.generateVAPIDKeys();
 const service=createNotifications({origin,db,privateKey:keys.privateKey,now:()=>now,
  loadLive:async()=>({status:'partial',games:[game]}),
  send:async(subscription,payload,options)=>sent.push({endpoint:subscription.endpoint,...JSON.parse(payload),ttl:options.TTL})});
 const server=createServer(service.handle);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/notifications';
 const register=async(subscription,types)=>{
  const response=await fetch(url,{method:'POST',headers:{origin,'content-type':'application/json'},
   body:JSON.stringify({action:'save',types,subscription})});
  assert.equal(response.status,200);
 };
 const tick=async(overrides={},minutes=15)=>{
  game={...fixture,source:'API-Sports',timeKnown:true,date:new Date(now+minutes*60000).toISOString(),...overrides};
  store.delete('hub:push:poll');
  await service.tick();
 };
 await register(sub(),['scores']);
 await tick();
 const opted=sub();
 await register(opted,['prematch']);
 for(const overrides of [{timeKnown:false},{status:'POST'},{status:'CANC'},{feedStatus:'saved'},
  {asOf:new Date(now-181000).toISOString()},{isMunster:false}])await tick(overrides);
 await tick({},16);
 await tick({},9);
 assert.equal(sent.length,0);
 await tick();
 await tick({source:'ESPN',id:'604099',home:'Munster Rugby'});
 assert.equal(sent.length,1);
 assert.equal(sent[0].endpoint,opted.endpoint);
 assert.equal(sent[0].kind,'prematch');
 assert.equal(sent[0].body,'Munster v Scarlets · 20:00 Irish time');
 assert.match(sent[0].link,/^#match\?id=.*Scarlets$/);
 assert.equal(sent[0].ttl,120);
});

async function alertHarness(t){
 const store=new Map(),fields=new Map(),sent=[],queue=[];
 let time=now,games=[],senior=null;
 const db={isReady:true,
  get:k=>store.get(k),set:(k,v,o)=>{if(o?.NX&&store.has(k))return null;store.set(k,v);return 'OK'},
  incr:()=>1,expire:()=>true,hLen:()=>fields.size,hSet:(_,k,v)=>fields.set(k,v),
  hExists:(_,k)=>fields.has(k),hGet:(_,k)=>fields.get(k),hDel:(_,k)=>fields.delete(k),hGetAll:()=>Object.fromEntries(fields)};
 const origin='https://example.org';
 const service=createNotifications({origin,db,privateKey:webpush.generateVAPIDKeys().privateKey,now:()=>time,
  loadLive:async()=>({status:'source',games}),loadSenior:async()=>senior,
  schedule:fn=>queue.push(fn),send:async(s,body)=>sent.push({endpoint:s.endpoint,...JSON.parse(body)})});
 const server=createServer(service.handle);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/notifications';
 const post=(subscription,action,types=['fixtures'],hideScores=false)=>fetch(url,{method:'POST',
  headers:{origin,'content-type':'application/json'},body:JSON.stringify({subscription,action,types,hideScores})}).then(r=>r.status);
 async function tick(game,schedule){
  time+=60000;
  games=game?[{...game,asOf:new Date(time).toISOString()}]:[];
  senior=schedule?{urc:{status:'source',checkedAt:new Date(time).toISOString(),items:schedule}}:null;
  store.delete('hub:push:poll');store.delete('hub:push:news-poll');
  await service.tick();
 }
 return {post,tick,sent,queue};
}

test('rehearsal is explicit, limited to a registered device, stoppable and independent of game alerts',async t=>{
 const {post,sent,queue}=await alertHarness(t);
 const first=sub(),second=sub();
 assert.equal(await post(first,'simulate'),404);
 await post(first,'save');await post(second,'save');
 assert.equal(sent.length,0);
 assert.equal(await post(first,'simulate'),200);
 assert.equal(await post(first,'simulate'),429);
 while(queue.length)await queue.shift()();
 assert.equal(sent.length,7);
 assert.ok(sent.every(e=>e.kind==='demo'&&e.link==='#notifications'&&e.endpoint===first.endpoint&&e.title.startsWith('Test ')));
 assert.match(sent.at(-1).title,/Full time/);
 await post(second,'simulate');
 assert.equal(sent.length,8);
 assert.equal(await post(second,'stop-demo'),200);
 await queue.shift()();
 assert.equal(sent.length,8);
 assert.equal(queue.length,0);
});

test('fixture changes require fresh same-source evidence, notify once and ignore missing, TBC and old rows',async t=>{
 const {post,tick,sent}=await alertHarness(t);
 const following=sub();
 await post(following,'save');await post(sub(),'save',['teams']);
 const planned={...fixture,asOf:undefined,date:'2026-12-20T14:00:00Z',venue:'Thomond Park',timeKnown:true,source:'ESPN'};
 await tick(null,[planned]);
 await tick(null,[]);
 await tick(null,[{...planned,date:'2026-12-20T14:30:00Z',feedStatus:'saved'}]);
 await tick(null,[{...planned,venue:'TBC',timeKnown:false}]);
 await tick(null,[{...planned,date:'2026-12-20T14:30:00Z',asOf:'2025-01-01'}]);
 await tick(null,[{...planned,venue:'THOMOND PARK'}]);
 assert.equal(sent.length,0);
 const moved={...planned,date:'2026-12-20T15:15:00Z'};
 await tick(null,[moved]);
 await tick(null,[moved]);
 await tick({...moved,venue:'Virgin Media Park'});
 await tick({...moved,status:'POST',timeKnown:false});
 await tick({...moved,status:'POST',timeKnown:false});
 assert.ok(sent.every(x=>x.endpoint===following.endpoint&&x.kind==='fixtures'));
 assert.deepEqual(sent.map(x=>x.title),['Kick-off changed','Venue changed','Match postponed']);
 assert.match(sent[0].body,/15:15 Irish time/);
 assert.match(sent[1].body,/Virgin Media Park/);
});
test('spoiler-free preferences redact actual match scores per subscription',async t=>{
 const {post,tick,sent}=await alertHarness(t);
 const hidden=sub(),normal=sub();
 await post(hidden,'save',['scores','half','full'],true);await post(normal,'save',['scores','half','full']);
 await tick(fixture);await tick({...live,homeScore:5});await tick({...live,homeScore:5,status:'HT'});
 await tick({...live,homeScore:5,status:'FT',live:false,final:true});
 assert.equal(sent.length,6);
 assert.ok(sent.filter(x=>x.endpoint===hidden.endpoint).every(x=>!x.body.includes('5–0')));
 assert.ok(sent.filter(x=>x.endpoint===normal.endpoint).every(x=>x.body.includes('5–0')));
});

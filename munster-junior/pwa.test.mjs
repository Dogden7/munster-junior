import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const manifest=JSON.parse(await readFile(new URL('public/manifest.webmanifest',import.meta.url),'utf8'));
assert.equal(manifest.display,'standalone');
for(const icon of manifest.icons){
 const png=await readFile(new URL('public/'+icon.src,import.meta.url));
 assert.equal(png.readUInt32BE(16),Number(icon.sizes.split('x')[0]));
 assert.equal(png.readUInt32BE(20),Number(icon.sizes.split('x')[1]));
}
const handlers={},store=new Map();
const key=r=>typeof r==='string'?r:r.url;
const cache={addAll:async()=>{},put:async(r,v)=>{if(failWrites)throw Error('Quota exceeded');store.set(key(r),v.clone())},match:async r=>store.get(key(r))?.clone()};
let online=true,failWrites=false;
const context=vm.createContext({setTimeout,clearTimeout,URL,Response,Array,JSON,Error,
 self:{location:{href:'https://example.test/sw.js'},skipWaiting:async()=>{},clients:{claim:async()=>{}},addEventListener:(name,fn)=>handlers[name]=fn},
 caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{},match:async r=>cache.match(r)},
 fetch:async req=>{if(!online)throw Error('Offline');if(req.mode==='navigate')return new Response('<h1>Online app</h1>',{headers:{'Content-Type':'text/html'}});return Response.json({matches:[{id:'match'}],table:[{team:key(req).includes('south-junior-2')?'South Club':'Bandon'}],checkedAt:'2026-10-05T12:00:00Z'});}
});
vm.runInContext(await readFile(new URL('public/sw.js',import.meta.url),'utf8'),context);
const request={url:'https://example.test/api/league',method:'GET'};
async function run(req){let p;handlers.fetch({request:req,waitUntil:()=>{},respondWith:v=>p=v});return p;}
let response=await run(request);assert.equal((await response.json()).matches.length,1);
online=false;response=await run(request);const offline=await response.json();
assert.equal(offline.stale,true);assert.equal(offline.checkedAt,'2026-10-05T12:00:00Z');assert.equal(offline.matches.length,1);
online=true;
const southRequest={...request,url:'https://example.test/api/league?division=south-junior-2'};
await run(southRequest);online=false;
assert.equal((await (await run(southRequest)).json()).table[0].team,'South Club');
assert.equal((await (await run(request)).json()).table[0].team,'Bandon');
store.clear();response=await run(request);assert.equal(response.status,503);
store.set('https://example.test/',new Response('<h1>Saved app</h1>'));
response=await run({url:'https://example.test/',method:'GET',mode:'navigate'});assert.match(await response.text(),/Saved app/);
console.log('PWA checks passed: icon dimensions, live data caching, labelled offline fallback, empty-cache errors and offline navigation.');

const nav=url=>({url,method:'GET',mode:'navigate'});
response=await run(nav('https://example.test/?retry=1'));assert.match(await response.text(),/Saved app/);
response=await run(nav('https://example.test/#matches'));assert.match(await response.text(),/Saved app/);
store.clear();response=await run(nav('https://example.test/'));assert.equal(response.status,503);assert.match(response.headers.get('content-type'),/text\/html/);assert.match(await response.text(),/Retry connection/);
online=true;failWrites=true;response=await run(nav('https://example.test/'));assert.equal(response.status,200);assert.match(await response.text(),/Online app/);
failWrites=false;response=await run(nav('https://example.test/?retry=2'));assert.equal(response.status,200);
online=false;response=await run(nav('https://example.test/?retry=3'));assert.match(await response.text(),/Online app/);
assert.equal(await run(nav('https://example.test/not-an-app-route')),undefined);
console.log('Navigation recovery checks passed: canonical app shell, retry page and successful network navigation despite cache write failure.');

{
 let shown,opened;
 context.self.registration={showNotification:async(title,options)=>{shown={title,...options}}};
 context.self.clients.matchAll=async()=>[];
 context.self.clients.openWindow=async url=>{opened=url};
 async function push(link){
  let pending;
  handlers.push({data:{json:()=>({title:'Half-time',body:'Munster 7–0 Scarlets',link})},waitUntil:v=>pending=v});
  await pending;
  assert.equal(shown.title,'Half-time');
  handlers.notificationclick({notification:{...shown,close(){}},waitUntil:v=>pending=v});
  await pending;
 }
 await push('#match?id=urc%7C2026-12-18%7CScarlets');
 assert.equal(opened,'https://example.test/#match?id=urc%7C2026-12-18%7CScarlets');
 await push('https://elsewhere.test/');
 assert.equal(opened,'https://example.test/#home');
 let recorded,received;
 context.self.HubAlertLog={hideScores:async()=>true,record:async alert=>{recorded=alert}};
 handlers.push({data:{json:()=>({title:'Score update',body:'Munster 7–0 Scarlets',kind:'scores',link:'#match?id=one'})},waitUntil:v=>received=v});
 await received;
 assert.equal(recorded.body,'Open the Hub when you’re ready.');
 assert.equal(recorded.body,shown.body);
 assert.equal(recorded.link,'#match?id=one');
 console.log('Notification display, spoiler protection, history and same-origin links passed.');
}

// Simulate a host taking longer than the navigation deadline to wake up.
const originalFetch=context.fetch;
let complete,background;
context.fetch=()=>new Promise(resolve=>{complete=resolve});
context.setTimeout=(fn,ms)=>{assert.equal(ms,1800);return setTimeout(fn,1)};
store.set('https://example.test/',new Response('Saved shell'));
let navigation;
handlers.fetch({request:nav('https://example.test/'),respondWith:p=>navigation=p,waitUntil:p=>background=p});
assert.equal(await (await navigation).text(),'Saved shell');
complete(new Response('Refreshed shell'));
await background;
assert.equal(await (await cache.match('https://example.test/')).text(),'Refreshed shell');
store.clear();
const firstVisit=run(nav('https://example.test/'));
await new Promise(resolve=>setTimeout(resolve,10));
complete(new Response('First visit'));
assert.equal(await (await firstVisit).text(),'First visit');
context.fetch=originalFetch;
console.log('Slow navigation serves the cached interface and refreshes it in the background.');

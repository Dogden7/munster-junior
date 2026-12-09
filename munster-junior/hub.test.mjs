import {test} from 'node:test';import assert from 'node:assert/strict';import {createAppServer} from './server.mjs';import vm from 'node:vm';
test('hub assets, original domestic route and app manifest are served',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const home=await(await fetch(url+'/')).text();assert.match(home,/One province/);assert.match(home,/href="\/domestic"/);const domestic=await(await fetch(url+'/domestic')).text();assert.match(domestic,/Munster Rugby supporter hub/);assert.match(domestic,/MJ_DIVISIONS/);const js=await(await fetch(url+'/hub.js')).text();assert.doesNotThrow(()=>new vm.Script(js));const m=await(await fetch(url+'/manifest.webmanifest')).json();assert.equal(m.name,'Munster Rugby Supporter Hub');assert.equal(m.display,'standalone');});

test('calendar route returns a native calendar event on a single GET',async t=>{
 const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;
 const fixture={title:'Munster v Bristol',start:'2026-12-12T20:00:00.000Z',venue:'Ashton Gate'};
 const r=await fetch(url+'/match.ics?'+new URLSearchParams(fixture));
 assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^text\/calendar/);assert.match(r.headers.get('content-disposition'),/inline/);assert.equal(r.headers.get('cache-control'),'no-store');const ics=await r.text();assert.match(ics,/DTSTART:20261212T200000Z\r\n/);assert.match(ics,/DTEND:20261212T220000Z/);assert.match(ics,/SUMMARY:Munster v Bristol/);
 const saved=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,start:'2026-12-12'}))).text();assert.match(saved,/DTSTART;VALUE=DATE:20261212/);assert.match(saved,/DTEND;VALUE=DATE:20261213/);assert.match(saved,/kick-off TBC/);
 const escaped=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,title:'Munster\r\nATTENDEE:example@example.com'}))).text();assert.doesNotMatch(escaped,/\r\nATTENDEE:/);
 assert.equal((await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,start:'invalid'}))).status,400);
 const client=await(await fetch(url+'/senior.js?v=21')).text();assert.doesNotThrow(()=>new vm.Script(client));assert.match(client,/a\.href='\/match\.ics\?/);assert.doesNotMatch(client,/function addEvent\(/);
});

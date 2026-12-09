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
 const client=await(await fetch(url+'/senior.js?v=21')).text();assert.doesNotThrow(()=>new vm.Script(client));assert.match(client,/opponentCrest\(f\)/);assert.doesNotMatch(client,/function eventButton\(/);
});

test('senior season data and new UI routes are available',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const data=await(await fetch(url+'/api/senior-season')).json();assert.equal(data.schedule.length,12);assert.equal(data.table.length,16);assert.equal(data.results.length,7);assert.equal(data.squad.length,42);const html=await(await fetch(url+'/')).text();assert.match(html,/id="urc-table"/);assert.match(html,/id="result-list"/);assert.match(html,/id="squad-list"/);const js=await(await fetch(url+'/season.js?v=22')).text();assert.doesNotThrow(()=>new vm.Script(js));});

test('senior fixture and table crests resolve to the correct team assets',async t=>{
 const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;
 const script=await(await fetch(url+'/crests.js?v=23')).text(),ctx={window:{}};vm.runInNewContext(script,ctx);const c=ctx.window.MunsterCrests;
 const season=await(await fetch(url+'/api/senior-season')).json();
 for(const f of [...season.schedule,...season.results]){const opponent=c.opponent(f);assert.ok(opponent.id,f.title);assert.notEqual(opponent.name,'Munster');assert.match(c.imageUrl(opponent),/^https:\/\/eu-cdn\.rugbypass\.com\/images\/team-images\/logos\/png\/\d+\.png\?v=\d+$/)}
 for(const row of season.table)assert.ok(c.resolve(row.team)?.id,row.team);
 assert.equal(c.opponent({title:'Bristol Bears v Munster'}).id,102);
 assert.equal(c.opponent({title:'Union Bordeaux Bègles v Munster'}).id,202);
 assert.equal(c.opponent({title:'Munster Rugby vs Gloucester Rugby'}).id,104);
 assert.equal(c.opponent({title:'Munster v Unknown Club'}).initials,'UC');
 assert.equal(c.opponent({home:'Munster',away:'DHL Stormers'}).id,413);
 assert.equal(c.resolve('Leinster Rugby').id,309);
 const html=await(await fetch(url+'/')).text();assert.match(html,/crests\.js\?v=23/);assert.doesNotMatch(html,/use Add to calendar directly on the fixture card/);
 const senior=await(await fetch(url+'/senior.js?v=23')).text();assert.doesNotThrow(()=>new vm.Script(senior));assert.doesNotMatch(senior,/eventButton/);
 const seasonJS=await(await fetch(url+'/season.js?v=23')).text();assert.doesNotThrow(()=>new vm.Script(seasonJS));
});

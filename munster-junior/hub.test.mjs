import {test} from 'node:test';import assert from 'node:assert/strict';import {createAppServer} from './server.mjs';import vm from 'node:vm';
test('hub assets, original domestic route and app manifest are served',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const home=await(await fetch(url+'/')).text();assert.match(home,/One province/);assert.match(home,/href="\/domestic"/);const domestic=await(await fetch(url+'/domestic')).text();assert.match(domestic,/Munster Rugby supporter hub/);assert.match(domestic,/MJ_DIVISIONS/);const js=await(await fetch(url+'/hub.js')).text();assert.doesNotThrow(()=>new vm.Script(js));const m=await(await fetch(url+'/manifest.webmanifest')).json();assert.equal(m.name,'Munster Rugby Supporter Hub');assert.equal(m.display,'standalone');});

test('calendar route returns a native calendar event on a single GET',async t=>{
 const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;
 const fixture={title:'Munster v Bristol',start:'2026-12-12T20:00:00.000Z',venue:'Ashton Gate'};
 const r=await fetch(url+'/match.ics?'+new URLSearchParams(fixture));
 assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/^text\/calendar/);assert.match(r.headers.get('content-disposition'),/inline/);assert.equal(r.headers.get('cache-control'),'no-store');const ics=await r.text();assert.match(ics,/DTSTART:20261212T200000Z\r\n/);assert.match(ics,/DTEND:20261212T220000Z/);assert.match(ics,/SUMMARY:Munster v Bristol/);
 const saved=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,start:'2026-12-12'}))).text();assert.match(saved,/DTSTART;VALUE=DATE:20261212/);assert.match(saved,/DTEND;VALUE=DATE:20261213/);assert.match(saved,/kick-off TBC/);
 for(const reminder of ['15','30','60','1440']){
  const alarm=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,reminder}))).text();
  assert.match(alarm,new RegExp('BEGIN:VALARM\\r\\nACTION:DISPLAY\\r\\nTRIGGER:-PT'+reminder+'M'));
  assert.equal(alarm.match(/BEGIN:VALARM/g).length,1);
 }
 assert.doesNotMatch(ics,/VALARM/);
 const unknownTime=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,start:'2026-12-12',reminder:'30'}))).text();
 assert.doesNotMatch(unknownTime,/VALARM/);
 assert.equal((await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,reminder:'30\r\nATTENDEE:x'}))).status,400);
 const escaped=await(await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,title:'Munster\r\nATTENDEE:example@example.com'}))).text();assert.doesNotMatch(escaped,/\r\nATTENDEE:/);
 assert.equal((await fetch(url+'/match.ics?'+new URLSearchParams({...fixture,start:'invalid'}))).status,400);
 const client=await(await fetch(url+'/senior.js?v=69')).text();assert.doesNotThrow(()=>new vm.Script(client));assert.match(client,/teamSides\(f\)/);assert.doesNotMatch(client,/function eventButton\(/);
});

test('senior season data and new UI routes are available',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const data=await(await fetch(url+'/api/senior-season')).json();assert.equal(data.schedule.length,12);assert.equal(data.table.length,16);assert.ok(data.results.length>=8);assert.ok(data.results.some(r=>r.home==='Bristol Bears'&&r.homeScore===14&&r.awayScore===15));assert.equal(data.squad.length,42);const html=await(await fetch(url+'/')).text();assert.match(html,/id="urc-table"/);assert.match(html,/id="result-list"/);assert.match(html,/id="squad-list"/);const js=await(await fetch(url+'/season.js?v=22')).text();assert.doesNotThrow(()=>new vm.Script(js));});

test('senior fixture and table crests resolve to the correct team assets',async t=>{
 const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;
 const script=await(await fetch(url+'/crests.js?v=64')).text(),ctx={window:{}};vm.runInNewContext(script,ctx);const c=ctx.window.MunsterCrests;
 const season=await(await fetch(url+'/api/senior-season')).json();
 for(const f of [...season.schedule,...season.results]){const opponent=c.opponent(f);assert.ok(opponent.id,f.title);assert.notEqual(opponent.name,'Munster');assert.match(c.imageUrl(opponent),/^https:\/\/eu-cdn\.rugbypass\.com\/images\/team-images\/logos\/png\/\d+\.png\?v=\d+$/)}
 for(const row of season.table)assert.ok(c.resolve(row.team)?.id,row.team);
 assert.equal(c.opponent({title:'Bristol Bears v Munster'}).id,102);
 assert.equal(c.opponent({title:'Union Bordeaux Bègles v Munster'}).id,202);
 assert.equal(c.opponent({title:'Munster Rugby vs Gloucester Rugby'}).id,104);
 assert.equal(c.opponent({title:'Munster v Unknown Club'}).initials,'UC');
 assert.equal(c.opponent({home:'Munster',away:'DHL Stormers'}).id,413);
 assert.equal(c.resolve('Leinster Rugby').id,309);
 const html=await(await fetch(url+'/')).text();assert.match(html,/crests\.js\?v=64/);assert.doesNotMatch(html,/use Add to calendar directly on the fixture card/);
 const senior=await(await fetch(url+'/senior.js?v=69')).text();assert.doesNotThrow(()=>new vm.Script(senior));assert.doesNotMatch(senior,/eventButton/);
 const seasonJS=await(await fetch(url+'/season.js?v=23')).text();assert.doesNotThrow(()=>new vm.Script(seasonJS));
});

test('hybrid redesign retains all route targets, controls and versioned assets',async t=>{
 const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;
 const html=await(await fetch(url+'/')).text();
 for(const id of ['next-match','home-news','urc-home','recent','fixtures','result-list','urc-table','squad-list','club','division','theme-choice','news-feed','calendar','checklist'])assert.ok(html.includes('id="'+id+'"'),id);
 const home=html.split('<section data-page="home">')[1].split('</section>')[0];
 assert.doesNotMatch(home,/My club|id="(?:myclub|home-club|following)"|#clubs\?view=club/i);
 assert.match(html,/data-domestic-view="club"[^>]*>My club</);
 for(const page of ['home','matches','clubs','teams','news','more'])assert.ok(html.includes('data-page="'+page+'"'),page);
 assert.equal((html.match(/data-nav=/g)||[]).length,5);
 assert.match(html,/data-open-comp="urc"/);assert.match(html,/data-open-comp="europe"/);assert.match(html,/data-open-comp="women"/);
 assert.match(html,/hub\.js\?v=69/);assert.match(html,/senior\.js\?v=69/);assert.match(html,/href="\/domestic"/);
 for(const path of ['/hub.js?v=69','/senior.js?v=69','/sw.js']){const source=await(await fetch(url+path)).text();assert.doesNotThrow(()=>new vm.Script(source));}
 const domestic=await(await fetch(url+'/domestic')).text();assert.match(domestic,/MJ_DIVISIONS/);
});

 test('Classic Munster is the default, with optional dark theme and updated offline shell',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const html=await(await fetch(url+'/')).text();assert.match(html,/:root\{color-scheme:light;--red:#b5102c/);assert.match(html,/--paper:#f5f5f5;--surface:#ffffff/);assert.match(html,/:root\[data-theme=dark\]/);assert.match(html,/<option value="light">Classic Munster<\/option>/);const script=await(await fetch(url+'/hub.js?v=69')).text();assert.match(script,/read\('hub-theme-v2','light'\)/);const sw=await(await fetch(url+'/sw.js')).text();assert.match(sw,/munster-junior-v70-hub/);assert.match(sw,/hub\.js\?v=69/);});

test('expanded competitions and dedicated match, club and player views are served',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const html=await(await fetch(url+'/')).text();for(const id of ['match-detail','player-detail','club-profile','europe-table-panel'])assert.ok(html.includes('id="'+id+'"'));assert.match(html,/data-page="match"/);assert.match(html,/data-page="player"/);for(const id of ['junior-2','junior-3','women-1','women-2a','women-2b','senior-clubs-1','senior-clubs-2','north-1','north-2','south-junior-3'])assert.ok(html.includes('value="'+id+'"'));const domestic=await(await fetch(url+'/domestic')).text();assert.match(domestic,/value="junior-3"/);for(const path of ['/hub.js?v=69','/senior.js?v=69','/season.js?v=66']){const script=await(await fetch(url+path)).text();assert.doesNotThrow(()=>new vm.Script(script));} });

test('clean supporter layout provides match views, commerce, media and preserved routes',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const html=await(await fetch(url+'/')).text();for(const view of ['fixtures','results','standings','live'])assert.match(html,new RegExp('data-match-view="'+view+'"'));for(const id of ['home-videos','media-videos','fixture-label','video-status','women-panel'])assert.ok(html.includes('id="'+id+'"'));assert.match(html,/data-page="media"/);assert.match(html,/am\.ticketmaster\.com\/mrsc1/);assert.match(html,/lifestylesports\.com\/ie\/l\/rugby\/munster/);assert.match(html,/accessmunster\.ie/);assert.doesNotThrow(()=>new vm.Script(''));const media=await(await fetch(url+'/media.js?v=62')).text();assert.doesNotThrow(()=>new vm.Script(media));});

test('native domestic views and saved stories page are served',async t=>{const s=createAppServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const html=await(await fetch(url+'/')).text();for(const view of ['fixtures','results','table','club'])assert.match(html,new RegExp('data-domestic-view="'+view+'"'));assert.match(html,/data-page="saved"/);assert.match(html,/id="saved-articles"/);assert.doesNotMatch(html,/id="saved-matches"/);assert.match(html,/id="domestic-board"/);const js=await(await fetch(url+'/domestic-hub.js?v=69')).text();assert.doesNotThrow(()=>new vm.Script(js));});

test('match insights exclude current, future and unfinished matches, deduplicate results and respect home/away perspective',async()=>{
 const source=await (await import('node:fs/promises')).readFile(new URL('public/match-insights.js',import.meta.url),'utf8');
 const ctx={window:{}};vm.runInNewContext(source,ctx);
 const f={date:'2026-12-18T19:45:00Z'};
 const row=(date,home,away,homeScore,awayScore,extra={})=>({competition:'urc',date,home,away,homeScore,awayScore,...extra});
 const prior=row('2026-11-01T14:00:00Z','Scarlets','Munster',10,20);
 const result=ctx.window.HubInsights.summarize([prior,{...prior,feedStatus:'source'},row('2026-12-01T14:00:00Z','Munster','Cardiff',7,7),row('2026-12-10T14:00:00Z','Scarlets','Dragons',30,10),row(f.date,'Munster','Scarlets',30,0),row('2026-12-20T14:00:00Z','Scarlets','Munster',1,2),row('2026-12-12T14:00:00Z','Munster','Scarlets',5,0,{final:false})],f,['Munster','Scarlets'],Date.parse('2026-12-13T14:00:00Z'));
 assert.equal(result.h2h.length,1);assert.equal(result.h2h[0].result,'W');assert.equal(result.h2h[0].forPoints,20);assert.equal(result.home.length,2);assert.equal(result.home[0].result,'D');assert.equal(result.away.length,2);assert.equal(result.away[1].result,'L');
});

test('published lineups cover both teams and never carry over to another match',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};for(const p of ['published-team-data.js','team-data.js'])vm.runInNewContext(await fs.readFile(new URL('public/'+p,import.meta.url),'utf8'),ctx);
 const team=ctx.window.HubTeamData,match=team.lookup({date:'2026-12-12T20:00:00Z',competition:'europe'},['Bristol Bears','Munster']);
 assert.ok(match);for(const players of Object.values(match.lineups)){assert.equal(players.length,23);assert.equal(new Set(players.map(x=>x.number)).size,23);assert.equal(players.filter(x=>x.captain).length,1)}
 assert.equal(match.lineups.Munster[3].name,'Tadhg Beirne');assert.equal(team.lookup({date:'2027-01-16',competition:'europe'},['Munster','Gloucester Rugby']),null);assert.equal(team.lookup({date:'2026-12-12',competition:'urc'},['Bristol Bears','Munster']),null);assert.equal(team.selected("Ben O'Connor")[0].number,15);assert.ok(team.profile('Jack Crowley').image.startsWith('https://'));assert.equal(team.profile('Unknown'),null);
});

test('live freshness distinguishes recent observations from stale or missing timestamps',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};vm.runInNewContext(await fs.readFile(new URL('public/score-freshness.js',import.meta.url),'utf8'),ctx);
 const {qualify,live}=ctx.window.HubScoreFreshness,now=Date.parse('2026-12-13T14:00:00Z'),base={status:'source',checkedAt:new Date(now-30000).toISOString(),pollAfter:60,games:[{live:true,final:false,status:'2H',homeScore:0,awayScore:19}]};
 const fresh=qualify(base,now);assert.equal(fresh.status,'source');assert.equal(live(fresh.games[0]),true);assert.equal(fresh.games[0].homeScore,0);
 const old=qualify({...base,checkedAt:new Date(now-600000).toISOString()},now);assert.equal(old.status,'saved');assert.equal(live(old.games[0]),false);assert.equal(old.games[0].awayScore,19);
 const mixed=qualify({...base,status:'partial',games:[{...base.games[0],feedStatus:'source'},{...base.games[0],feedStatus:'saved',asOf:'2026-12-13T12:00:00Z'}]},now);assert.equal(live(mixed.games[0]),true);assert.equal(live(mixed.games[1]),false);assert.equal(mixed.games[1].asOf,'2026-12-13T12:00:00Z');
 assert.equal(qualify({...base,checkedAt:null},now).status,'saved');assert.equal(qualify({...base,checkedAt:new Date(now+3600000).toISOString()},now).status,'saved');assert.equal(live(qualify({...base,games:[{live:true,final:true}]},now).games[0]),false);
});

test('match reconciliation preserves newer finals, allows explicit corrections and excludes withdrawn matches from next fixture',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};vm.runInNewContext(await fs.readFile(new URL('public/match-records.js',import.meta.url),'utf8'),ctx);
 const r=ctx.window.HubMatchRecords,base={title:'Munster v Scarlets',competition:'urc',date:'2026-12-18T19:45:00Z',home:'Munster',away:'Scarlets'};
 const saved={...base,homeScore:0,awayScore:24,asOf:'2026-12-19T10:00:00Z'};
 const stale={...base,provider:true,final:true,homeScore:3,awayScore:24,feedStatus:'saved',asOf:'2026-12-18T22:00:00Z'};
 const newer={...stale,homeScore:0,awayScore:25,feedStatus:'source',asOf:'2026-12-19T11:00:00Z'};
 assert.equal(r.merge(saved,base).homeScore,0);assert.equal(r.merge(saved,stale).homeScore,0);assert.equal(r.merge(saved,newer).awayScore,25);
 const missing={...base,provider:true,final:false,status:'NS',feedStatus:'source',asOf:'2026-12-19T12:00:00Z'};
 assert.equal(r.final(r.merge(newer,missing)),true);
 const cancelled={...missing,status:'CANC',homeScore:null,awayScore:null};
 const corrected=r.merge(newer,cancelled);assert.equal(r.final(corrected),false);assert.equal(r.label(corrected),'Cancelled');assert.equal(corrected.homeScore,null);assert.equal(r.merge(corrected,saved).status,'CANC');
 assert.equal(r.upcoming(cancelled,Date.parse('2026-12-17')),false);assert.equal(r.upcoming(base,Date.parse('2026-12-17')),true);assert.equal(r.upcoming(saved,Date.parse('2026-12-17')),false);
 assert.equal(r.merge(cancelled,{...newer,asOf:'2026-12-19T13:00:00Z'}).awayScore,25);assert.equal(r.final({...base,provider:true,final:false,homeScore:0,awayScore:0}),false);
});

test('durable provider corrections survive reload without pretending to be live',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};vm.runInNewContext(await fs.readFile(new URL('public/match-records.js',import.meta.url),'utf8'),ctx);
 const r=ctx.window.HubMatchRecords,base={id:123,source:'ESPN',provider:true,competition:'urc',title:'Munster v Scarlets',home:'Munster',away:'Scarlets',date:'2026-12-18T19:45:00Z',asOf:'2026-12-19T13:00:00Z',status:'CANC',feedStatus:'source',final:false,live:false,homeScore:null,awayScore:null};
 const saved=r.restore([base,{...base,status:'2H',live:true},{...base,asOf:'invalid'},{...base,provider:false}]);assert.equal(saved.length,1);assert.equal(saved[0].feedStatus,'saved');assert.equal(r.upcoming(saved[0],Date.parse('2026-12-17')),false);
 const old={...base,provider:false,status:'FT',final:true,homeScore:12,awayScore:10,asOf:'2026-12-18T22:00:00Z'};
 assert.equal(r.merge(old,saved[0]).status,'CANC');assert.equal(r.merge(saved[0],old).status,'CANC');assert.equal(r.stableId(base),r.stableId({...base,date:'2027-01-03T20:00:00Z'}));assert.notEqual(r.stableId(base),r.stableId({...base,source:'API-Sports'}));
 assert.equal(r.restore([base,{...base,id:124,asOf:'2026-12-19T14:00:00Z'}],1)[0].id,124);
});

test('form and results use corrected matches consistently, including withdrawn games and rescheduled identity',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};vm.runInNewContext(await fs.readFile(new URL('public/match-records.js',import.meta.url),'utf8'),ctx);
 const r=ctx.window.HubMatchRecords,base={id:'a',source:'ESPN',provider:true,competition:'urc',title:'Munster v Scarlets',home:'Munster',away:'Scarlets',date:'2026-12-18T19:45:00Z',asOf:'2026-12-18T22:00:00Z',status:'FT',final:true,homeScore:12,awayScore:10};
 const changed={...base,status:'CANC',final:false,homeScore:null,awayScore:null,asOf:'2026-12-19T13:00:00Z',feedStatus:'saved'};
 const rescheduled={...base,date:'2027-01-03T19:45:00Z',asOf:'2027-01-04T10:00:00Z',homeScore:0,awayScore:20,feedStatus:'source'};
 const identity=f=>f.competition+'|'+f.date+'|'+f.home+'|'+f.away;
 assert.equal(r.reconciledFinals([base,changed],()=>changed,identity).length,0);
 const recovered=r.reconciledFinals([base,rescheduled],()=>rescheduled,identity);assert.equal(recovered.length,1);assert.equal(recovered[0].homeScore,0);assert.equal(recovered[0].date,rescheduled.date);
 const unrelated={...base,id:'b',home:'Cardiff',away:'Dragons'};assert.equal(r.reconciledFinals([base,unrelated],f=>f,identity).length,2);
});

test('saved match startup loads dependencies before restoration',async()=>{
 const fs=await import('node:fs/promises');
 const html=await fs.readFile(new URL('public/hub.html',import.meta.url),'utf8'),js=await fs.readFile(new URL('public/hub.js',import.meta.url),'utf8');
 for(const name of ['crests','match-records','team-data','match-insights'])assert.ok(html.indexOf('src="/'+name+'.js?')>=0&&html.indexOf('src="/'+name+'.js?')<html.indexOf('src="/hub.js?'),name+' must load before hub');
 assert.ok(js.indexOf('window.HubMatch={')<js.indexOf('register(window.HubMatchRecords.restore(persisted.records))'),'registry must exist before restoring saved state');
});

test('slow schedule observations cannot overwrite an in-play scoreboard',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};vm.runInNewContext(await fs.readFile(new URL('public/match-records.js',import.meta.url),'utf8'),ctx);
 const r=ctx.window.HubMatchRecords,live={provider:true,live:true,final:false,status:'2H',homeScore:0,awayScore:19,asOf:'2026-12-18T21:00:00Z',feedStatus:'source'};
 const schedule={provider:true,scheduleObservation:true,status:'NS',live:false,final:false,homeScore:null,awayScore:null,asOf:'2026-12-18T21:01:00Z',feedStatus:'source'};
 assert.equal(r.merge(live,schedule),live);
 assert.equal(r.merge(schedule,live).live,true);
 const fresh=r.merge(schedule,{...live,asOf:'2026-12-18T21:02:00Z'});assert.equal(fresh.homeScore,0);assert.equal(fresh.live,true);assert.equal(fresh.scheduleObservation,false);
});

test('retrieved team sheets supersede older selections and discover selection-only players',async()=>{
 const fs=await import('node:fs/promises'),saved=[{match:{id:'604265',competition:'europe',date:'2026-12-12T20:00:00Z',home:'Bristol Bears',away:'Munster'},players:[{number:15,name:'New Test Player'}]}],ctx={window:{},localStorage:{getItem:()=>JSON.stringify(saved)}};
 for(const p of ['published-team-data.js','team-data.js'])vm.runInNewContext(await fs.readFile(new URL('public/'+p,import.meta.url),'utf8'),ctx);
 const r=ctx.window.HubTeamData;assert.equal(r.selected("Ben O'Connor").filter(p=>p.match.date.startsWith("2026-12-12")).length,0);assert.equal(r.selected('New Test Player')[0].number,15);assert.ok(r.selectedPlayers().some(p=>p.name==='New Test Player'&&p.selectionOnly));
});

test('hosted hub starts with published data and serves its offline assets',async t=>{
 const server=createAppServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port;
 assert.equal(await (await fetch(url+'/healthz')).text(),'OK');
 const html=await (await fetch(url)).text();
 const seed=JSON.parse(html.match(/<script id="published" type="application\/json">(.*?)<\/script>/s)[1]);
 for(const key of ['urc','europe','news'])assert.ok(seed[key].items.length);
 for(const [path,type] of [['match-notes.js','text/javascript'],['matchday.css','text/css'],['inter.woff2','font/woff2'],['display.woff2','font/woff2']]){
  const res=await fetch(url+'/'+path);
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),type);
  assert.ok((await res.arrayBuffer()).byteLength);
 }
});

test('a later official announcement updates Munster only and preserves the Scarlets sheet',async()=>{
 const fs=await import('node:fs/promises'),ctx={window:{}};
 for(const p of ['published-team-data.js','team-data.js'])vm.runInNewContext(await fs.readFile(new URL('public/'+p,import.meta.url),'utf8'),ctx);
 const team=ctx.window.HubTeamData,fixture={date:'2026-12-18',competition:'urc'},sides=['Munster','Scarlets'];
 const match=team.lookup(fixture,sides);
 for(const side of sides){
  const players=match.lineups[side];
  assert.equal(players.length,23);
  assert.ok(players.every((p,i)=>p.number===i+1));
  assert.equal(players.filter(p=>p.captain).length,1);
 }
 const update={...match,lineups:{Munster:match.lineups.Munster.map(p=>p.number===20?{...p,name:'New Replacement'}:p)}};
 team.applyAnnouncements([{...update,source:'https://example.org/news/team'}, {...update,lineups:{Munster:update.lineups.Munster.slice(1)}}]);
 assert.equal(team.lookup(fixture,sides).lineups.Munster[19].name,'Gavin Coombes');
 team.applyAnnouncements([update,update]);
 assert.equal(team.lookup(fixture,sides).lineups.Scarlets[6].name,'Josh Macleod');
 assert.equal(team.selected('New Replacement').length,1);
 assert.equal(team.lookup(fixture,sides.slice().reverse()),null);
});

test('the compact club data preserves all teams and divisions with a smaller first load',async t=>{
 const s=createAppServer();
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(()=>s.close());
 const url='http://127.0.0.1:'+s.address().port;
 const full=await (await fetch(url+'/domestic-data.js')).text();
 const compact=await fetch(url+'/domestic-lite.js',{headers:{'Accept-Encoding':'gzip'}});
 assert.equal(compact.headers.get('content-encoding'),'gzip');
 assert.ok(Number(compact.headers.get('content-length'))<125000);
 const source=await compact.text();
 assert.ok(source.length<full.length/5);
 const data=script=>{
  const ctx={window:{}};
  vm.runInNewContext(script,ctx);
  const {MJ_LOGOS,...rest}=ctx.window;
  return {teams:Object.keys(MJ_LOGOS).sort(),records:JSON.stringify(rest)};
 };
 assert.deepEqual(data(source),data(full));
 const etag=compact.headers.get('etag');
 assert.ok(etag);
 const unchanged=await fetch(url+'/domestic-lite.js',{headers:{'If-None-Match':etag}});
 assert.equal(unchanged.status,304);
 const home=await fetch(url+'/',{method:'HEAD'});
 assert.equal(home.status,200);
 assert.match(home.headers.get('content-security-policy'),/frame-src https:\/\/www.youtube-nocookie.com/);
 assert.equal(home.headers.get('x-content-type-options'),'nosniff');
 assert.equal((await fetch(url+'/unknown')).status,404);
 assert.equal((await fetch(url+'/',{method:'POST'})).status,405);
});

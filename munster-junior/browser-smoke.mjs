import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {createAppServer} from './server.mjs';
import {snapshot} from './senior-snapshot.mjs';
import {DIVISIONS} from './divisions.mjs';
const server=createAppServer({fetchImpl:async()=>{throw Error('Use deterministic browser fixtures')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const engine=process.env.SMOKE_BROWSER==='webkit'?webkit:chromium;
const launchOptions={headless:true};
if(engine===chromium&&process.env.SMOKE_CHANNEL)launchOptions.channel=process.env.SMOKE_CHANNEL;
const browser=await engine.launch(launchOptions);
try{
 const ctx=await browser.newContext({...devices['iPhone 13'],serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('https://**',r=>r.abort());
 await page.route('https://cdn.munsterrugby.ie/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA1sAAAAASUVORK5CYII=','base64')}));
 await page.route('**/api/senior',r=>r.fulfill({json:{urc:{items:snapshot.schedule,status:'published-schedule',checkedAt:snapshot.asOf},europe:{items:[{title:'Bristol Bears v Munster',date:'2099-12-12T20:00:00Z',venue:'Ashton Gate',competition:'europe',timeKnown:true}],status:'source',checkedAt:new Date().toISOString()},news:{items:[],status:'unavailable'}}}));
 await page.route('**/api/league?division=*',r=>{const d=new URL(r.request().url()).searchParams.get('division');return r.fulfill({json:{division:d,source:DIVISIONS[d].source,checkedAt:new Date().toISOString(),table:[{position:1,team:'Test RFC 1st XV',played:1,won:1,drawn:0,lost:0,points:5}],matches:[{id:'m1',date:'12 Dec 2099',time:'14:30',home:'Test RFC 1st XV',away:'Visitors RFC',venue:'Test Park',type:'fixtures'},{id:'m2',fixtureId:'987',date:'9 Dec 2026',home:'Test RFC 1st XV',away:'Visitors RFC',venue:'Test Park',homeScore:'26',awayScore:'21',type:'results'}]}})});
 await page.route('**/api/teamsheet?*',r=>{const p=new URL(r.request().url()).searchParams;return r.fulfill({json:{division:p.get('division'),fixtureId:p.get('id'),home:[{number:1,name:'Test Player'}],away:[{number:1,name:'Away Player'}]}})});
 const matchday={source:'ESPN',day:'2026-12-12',status:'source',checkedAt:new Date().toISOString(),pollAfter:120,games:[{id:42,date:'2026-12-11T20:00:00Z',competition:'europe',home:'Bristol Bears',away:'Munster',title:'Bristol Bears v Munster',status:'2H',live:true,final:false,minute:64,homeScore:0,awayScore:19,isMunster:true,venue:'Ashton Gate'}],standings:{}};await page.route('**/api/live-rugby',r=>r.fulfill({json:matchday}));
 await page.route('**/api/standings',r=>r.fulfill({json:{standings:{europe:{name:'Pool 3',source:'EPCR',status:'source',checkedAt:'2026-12-13T11:40:00Z',rows:[{position:1,team:'Munster',played:2,won:2,drawn:0,lost:0,bp:0,pd:9,points:8},...['Stormers','Gloucester Rugby','Union Bordeaux Bègles','Bristol Bears','Racing 92'].map((team,i)=>({position:i+2,team,played:1,won:0,drawn:0,lost:1,bp:0,pd:-1,points:0}))]},urc:{name:'United Rugby Championship',source:'ESPN',status:'source',checkedAt:'2026-12-13T11:40:00Z',rows:snapshot.table}}}}));
 await page.route('**/api/form',r=>r.fulfill({json:{source:'ESPN',status:'source',checkedAt:'2026-12-13T12:00:00Z',matches:[
 {id:'f1',competition:'prem',home:'Bristol Bears',away:'Bath Rugby',homeScore:23,awayScore:15,date:'2026-12-01T14:00:00Z',final:true},
 {id:'f2',competition:'prem',home:'Gloucester Rugby',away:'Bristol Bears',homeScore:20,awayScore:20,date:'2026-12-05T14:00:00Z',final:true},
 {id:'f3',competition:'europe',home:'Bristol Bears',away:'Stormers',homeScore:7,awayScore:28,date:'2026-12-10T14:00:00Z',final:true},
 {id:'f4',competition:'urc',home:'Scarlets',away:'Cardiff',homeScore:20,awayScore:10,date:'2026-12-10T14:00:00Z',final:true},
 {id:'f5',competition:'challenge',home:'Scarlets',away:'Sharks',homeScore:20,awayScore:23,date:'2026-12-11T14:00:00Z',final:true},
 {id:'f6',competition:'challenge',home:'Scarlets',away:'Dragons',homeScore:15,awayScore:18,date:'2026-12-12T14:00:00Z',final:true}
 ]}}));
 await page.route('**/api/media',r=>r.fulfill({json:{status:'source',items:[{id:'AaQTyseYpSI',title:'Official video one',date:'2026-09-29'},{id:'eBrbm5RmQP8',title:'Official video two',date:'2026-09-21'}]}}));
 let summaryAvailable=true;
 await page.route('**/api/senior-match?*',r=>{if(!summaryAvailable)return r.fulfill({status:503,json:{error:'Source unavailable'}});const p=new URL(r.request().url()).searchParams;const id=p.get('id');if(id!=='42')return r.fulfill({json:{status:'unavailable',id,competition:p.get('competition'),lineups:{},stats:[]}});return r.fulfill({json:{status:'source',source:'ESPN',id,competition:'europe',date:'2026-12-11T20:00:00Z',home:'Bristol Bears',away:'Munster',checkedAt:new Date().toISOString(),url:'https://www.espn.com/rugby/lineups/_/gameId/42/league/271937',lineups:{Munster:Array.from({length:23},(_,i)=>({number:i+1,name:'Test Munster '+(i+1),captain:false})), 'Bristol Bears':Array.from({length:23},(_,i)=>({number:i+1,name:'Test Bristol '+(i+1),captain:false}))},stats:[{label:'Possession',home:'48%',away:'52%'}],previousMatches:[{id:'600001',competition:'europe',date:'2025-12-01T20:00:00Z',home:'Munster',away:'Bristol Bears',homeScore:31,awayScore:20,final:true}],events:[{id:'p1',minute:20,side:'home',team:'Bristol Bears',type:'Try',points:5,player:'Test Bristol 1'}],eventsReconciled:false}})});
 await page.goto(url);await page.locator('#next-match .match-hero').waitFor();
 assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 await page.locator('#home-form-status').filter({hasText:'last 3 recorded games'}).waitFor();
 await page.locator('nav [data-nav=matches]').click();await page.locator('[data-match-view=fixtures]').click();await page.locator('[data-comp=europe]').click();
 const bristolForm=page.locator('#fixtures .form-dots[data-team="Bristol Bears"]').first();await bristolForm.waitFor();
 assert.deepEqual(await bristolForm.locator('span').allTextContents(),['D','L','L']);assert.match(await bristolForm.locator('span').last().getAttribute('title'),/Bristol Bears 14–15 Munster/);
 await page.locator('[data-comp=urc]').click();const scarletsForm=page.locator('#fixtures .form-dots[data-team="Scarlets"]').first();await scarletsForm.waitFor();assert.deepEqual(await scarletsForm.locator('span').allTextContents(),['W','L','L']);
 await page.setViewportSize({width:320,height:852});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'fixture form overflows narrow screen');
 await page.setViewportSize({width:390,height:844});await page.locator('[data-comp=all]').click();await page.locator('nav [data-nav=home]').click();

 await page.locator('#live-home .live-row').waitFor();assert.match(await page.locator('#live-home').innerText(),/LIVE/);assert.match(await page.locator('#live-home').innerText(),/ESPN/);await page.locator('#live-home .live-row').click();await page.locator('#match-detail .match-hero').waitFor();assert.match(await page.locator('#match-detail').innerText(),/LIVE/);assert.match(await page.locator('#match-detail').innerText(),/0 – 19/);await page.locator('[data-insight=lineups]').click();await page.locator('.lineup-pitch').waitFor();assert.equal(await page.locator('.lineup-pitch .lineup-player').count(),15);assert.match(await page.locator('.lineup-pitch').innerText(),/Test Munster/);const selectedMatch=page.url();await page.locator('.lineup-pitch').getByRole('link',{name:'Test Munster 1',exact:true}).click();await page.locator('#player-detail').getByRole('heading',{name:'Test Munster 1',exact:true}).waitFor();assert.match(await page.locator('#player-detail').innerText(),/current squad membership not confirmed/);assert.match(await page.locator('#player-detail').innerText(),/Named squads/);
 assert.match(await page.locator('#player-back').innerText(),/Back to team sheet/);
 assert.equal(await page.locator('[data-nav=matches]').getAttribute('aria-current'),'page');
 await page.locator('#player-back').click();
 const pitchLink=page.locator('.lineup-pitch a[data-place="pitch-1"]');
 await pitchLink.waitFor();
 assert.equal(await page.locator('[data-insight=lineups]').getAttribute('aria-pressed'),'true');
 assert.ok(await pitchLink.evaluate(a=>a.getBoundingClientRect().top>60&&a.getBoundingClientRect().bottom<innerHeight-65));
 const listLink=page.locator('.lineup-list-row a[data-place="list-1"]');
 await listLink.click();
 await page.locator('#player-detail').getByRole('heading',{name:'Test Munster 1',exact:true}).waitFor();
 await page.goBack();
 await listLink.waitFor();
 assert.ok(await listLink.evaluate(a=>a.getBoundingClientRect().top>60&&a.getBoundingClientRect().bottom<innerHeight-65));
 summaryAvailable=false;await page.goto(selectedMatch);await page.reload();await page.locator('#match-detail .match-hero').waitFor();await page.locator('[data-insight=lineups]').click();await page.locator('.lineup-pitch').waitFor();assert.match(await page.locator('.insight-body').innerText(),/saved/i);summaryAvailable=true;await page.locator('[data-insight=stats]').click();await page.getByText('Possession',{exact:true}).waitFor();assert.match(await page.locator('.insight-body').innerText(),/48%/);await page.locator('[data-insight=h2h]').click();await page.locator('.insight-body').getByText('Munster v Bristol Bears',{exact:true}).waitFor();assert.match(await page.locator('.insight-body').innerText(),/31–20/);await page.locator('[data-insight=events]').click();await page.locator('.insight-body').getByText('Try',{exact:true}).waitFor();assert.match(await page.locator('.insight-body').innerText(),/Test Bristol 1/);assert.doesNotMatch(await page.locator('#match-detail').innerText(),/FINAL SCORE/);assert.match(await page.locator('#match-detail').innerText(),/ESPN/);await page.locator('nav [data-nav=home]').click();
 await page.locator('#next-match .match-actions a').first().click();await page.locator('#match-detail .match-hero').waitFor();await page.locator('[data-insight=form]').click();assert.match(await page.locator('.insight-body').innerText(),/Recent results/);await page.locator('[data-insight=h2h]').click();assert.match(await page.locator('.insight-body').innerText(),/Previous meetings/);await page.locator('[data-insight=lineups]').click();assert.match(await page.locator('.insight-body').innerText(),/not supplied|Announced teams/);await page.locator('[data-insight=stats]').click();assert.match(await page.locator('.insight-body').innerText(),/Match statistics/);await page.locator('[data-insight=overview]').click();assert.match(await page.locator('.insight-body').innerText(),/Recent form/);
 assert.ok(await page.locator('#match-detail').innerText().then(x=>x.includes('Ashton Gate')||x.includes('Thomond Park')||x.includes('Park')||x.includes('Stadium')));assert.equal(await page.getByRole('button',{name:'Save match',exact:true}).count(),0);await page.locator('#match-detail .match-utility button').waitFor();
 await page.goto(url+'/#match?id=urc%7C2026-12-18%7CScarlets&lineup=teams');
 await page.locator('.lineup-pitch').waitFor();
 assert.equal(await page.locator('#match-detail .lineup-list-row').count(),23);
 assert.equal(await page.locator('a[data-place="pitch-5"]').innerText(),'Tadhg Beirne (C)');
 assert.equal(await page.locator('a[data-place="list-20"]').innerText(),'Gavin Coombes');
 await page.locator('.insight-tabs [data-team="Scarlets"]').click();
 assert.match(await page.locator('.lineup-pitch').innerText(),/Josh Macleod \(C\)/);
 assert.equal(await page.locator('#match-detail .lineup-list-row').count(),23);
 assert.match(await page.locator('.insight-body .feedstatus a').first().getAttribute('href'),/scarlets\.wales/);
 await page.locator('nav [data-nav=matches]').click();await page.locator('[data-match-view=results]').click();await page.locator('#result-list .result-line').first().waitFor();
 await page.locator('#result-list .result-line').first().click();await page.locator('#match-detail .match-hero').waitFor();assert.match(await page.locator('#match-detail').innerText(),/FINAL SCORE/);
 await page.locator('nav [data-nav=matches]').click();await page.locator('[data-match-view=standings]').click();await page.locator('[data-comp=europe]').click();assert.equal(await page.locator('#europe-table-panel').isVisible(),true);await page.locator('#europe-table-panel .feedstatus').filter({hasText:'EPCR standings · checked'}).waitFor();assert.equal(await page.locator('#europe-table-panel .munster-row td').last().innerText(),'8');assert.equal(await page.locator('#europe-table-panel .munster-row td').first().innerText(),'1');assert.equal(await page.locator('#urc-table-panel').isVisible(),false);
 // Check the actual scroll container and the points cells, not only page overflow.
 const assertTableFits=async(selector,width)=>{
  const geometry=await page.locator(selector).evaluate(t=>{
   const wrap=t.closest('.season-table-scroll'),w=wrap.getBoundingClientRect();
   const cells=[...t.querySelectorAll('th,td')],last=[...t.querySelectorAll('tr > :last-child')];
   return {scroll:wrap.scrollWidth,client:wrap.clientWidth,pointsVisible:last.every(c=>c.getBoundingClientRect().right<=w.right+1),cellsFit:cells.every(c=>c.scrollWidth<=c.clientWidth+1),columns:t.rows[0].cells.length};
  });
  assert.ok(geometry.scroll<=geometry.client+1,selector+' horizontally overflows at '+width+': '+JSON.stringify(geometry));
  assert.ok(geometry.pointsVisible,selector+' points clipped at '+width);
  assert.ok(geometry.cellsFit,selector+' cell content overflows at '+width+': '+JSON.stringify(geometry));
  assert.equal(geometry.columns,9,selector+' must keep all nine columns');
 };
 for(const width of [320,375,393,430]){
  await page.setViewportSize({width,height:852});
  await assertTableFits('#europe-table-panel table',width);
  await page.locator('[data-comp=urc]').click();
  await assertTableFits('#urc-table table',width);
  await page.locator('[data-comp=europe]').click();
 }
 await page.setViewportSize({width:390,height:844});

 await page.locator('[data-match-view=live]').click();assert.equal(await page.locator('#live-panel').isVisible(),true);assert.equal(await page.locator('#fixture-panel').isVisible(),false);await page.locator('nav [data-nav=home]').click();assert.equal(await page.locator('header a.tickets').count(),1);assert.equal(await page.locator('[data-page=more] a[href*="lifestylesports.com"]').count(),1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'home viewport overflows');await page.locator('#home-urc-link').click();await page.locator('#urc-table-panel').waitFor();assert.equal(await page.locator('#fixture-panel').isVisible(),false);await page.locator('nav [data-nav=home]').click();await page.locator('a[href="#media"]').first().click();await page.locator('[data-page=media] .video-card').first().waitFor();assert.equal(await page.locator('[data-page=media] .video-card').count(),2);await page.locator('#video-heading').filter({hasText:'Latest videos'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'media viewport overflows');await page.locator('nav [data-nav=clubs]').click();await page.locator('#division').selectOption('junior-2');await page.locator('#club option[value="Test RFC 1st XV"]').waitFor({state:'attached'});await page.locator('#club').selectOption('Test RFC 1st XV');await page.locator('[data-domestic-view=club]').click();assert.match(await page.locator('#club-profile').innerText(),/Test Park/);await page.locator('[data-domestic-view=table]').click();await page.locator('#domestic-board table').waitFor();assert.match(await page.locator('#domestic-board').innerText(),/Test/);await page.locator('[data-domestic-view=fixtures]').click();await page.locator('#domestic-board .domestic-game').first().waitFor();assert.match(await page.locator('#domestic-board').innerText(),/Visitors RFC/);await page.locator('[data-domestic-view=results]').click();await page.locator('#domestic-board .domestic-sheet summary').waitFor();await page.locator('#domestic-board .domestic-sheet summary').click();await page.getByText('Test Player',{exact:true}).waitFor();assert.match(await page.locator('#domestic-board').innerText(),/Away Player/);
 await page.locator('nav [data-nav=more]').click();
 await page.getByText('Reminders & notifications',{exact:true}).click();
 await page.locator('#reminder-choice').selectOption('30');
 await page.reload();
 assert.equal(await page.locator('#reminder-choice').inputValue(),'30');
 // Storage restrictions must keep the user's current reminder usable and explain its lifetime.
 const storageFailurePage=await ctx.newPage();
 storageFailurePage.on('pageerror',error=>errors.push(String(error)));
 await storageFailurePage.addInitScript(()=>{
  const setItem=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='hub-reminder-v1')throw new DOMException('Storage is full','QuotaExceededError');
   return setItem.call(this,key,value);
  };
 });
 await storageFailurePage.route('https://**',request=>request.abort());
 await storageFailurePage.route('**/api/senior',request=>request.fulfill({json:{urc:{items:[],status:'source',checkedAt:new Date().toISOString()},europe:{items:[{title:'Munster v Ulster',date:'2099-12-01T20:00:00Z',venue:'Thomond Park',competition:'europe',timeKnown:true}],status:'source',checkedAt:new Date().toISOString()},news:{items:[],status:'unavailable'}}}));
 await storageFailurePage.goto(url+'/#more');
 await storageFailurePage.getByText('Reminders & notifications',{exact:true}).click();
 await storageFailurePage.locator('#reminder-choice').selectOption('60');
 assert.equal(await storageFailurePage.locator('#reminder-status').innerText(),'Storage is unavailable. This reminder choice applies until you close or reload the app.');
 assert.equal(await storageFailurePage.locator('#reminder-choice').inputValue(),'60');
 await storageFailurePage.locator('nav [data-nav=home]').click();
 await storageFailurePage.locator('#next-match .match-actions a').first().click();
 await storageFailurePage.locator('#match-detail .match-hero').waitFor();
 const unsavedReminderCalendar=storageFailurePage.locator('#match-detail a[href^="/match.ics?"]');
 assert.equal(new URL(await unsavedReminderCalendar.getAttribute('href'),url).searchParams.get('reminder'),'60');
 await storageFailurePage.close();
 await page.goto(url+'/#teams');
 await page.locator('#player-search').fill('Tom Ahern');
 await page.locator('#position-filter').selectOption('forward');
 await page.locator('#squad-list').getByRole('link',{name:/Tom Ahern/}).waitFor();
 await page.locator('#position-filter').selectOption('');
 await page.locator('#player-search').fill('Jack Crowley');
 await page.locator('#squad-list').getByRole('link',{name:/Jack Crowley/}).click();
 await page.locator('#player-detail').getByRole('heading',{name:'Player information',exact:true}).waitFor();
 assert.match(await page.locator('#player-detail').innerText(),/January 2021/);
 await page.locator('#player-detail img:not([hidden])').waitFor();
 assert.equal(await page.locator('#player-detail img').evaluate(image=>image.naturalWidth>0),true);
 assert.equal(await page.locator('#player-detail').getByRole('link',{name:'Individual official profile ↗',exact:true}).getAttribute('href'),'https://www.munsterrugby.ie/player/12');
 await page.locator('nav [data-nav=home]').click();
 await page.locator('#next-match .match-actions a').first().click();
 await page.locator('#match-detail .match-hero').waitFor();
 const calendarLink=page.locator('#match-detail a[href^="/match.ics?"]');
 assert.equal(new URL(await calendarLink.getAttribute('href'),url).searchParams.get('reminder'),'30');
 await page.locator('nav [data-nav=more]').click();await page.locator('a.more-shortcut').click();await page.locator('#squad-list .player').first().click();await page.locator('#player-detail .player-detail-avatar').waitFor();
 await page.goto(url+'/#teams');
 await page.locator('#squad-team').selectOption('women');
 await page.waitForFunction(()=>document.querySelectorAll('#squad-list .player').length===30);
 await page.locator('#player-search').fill('Ellen Boylan');
 await page.locator('#squad-list').getByRole('link',{name:/Ellen Boylan/}).click();
 await page.locator('#player-detail').getByRole('heading',{name:'Ellen Boylan',exact:true}).waitFor();
 assert.equal(await page.locator('#player-detail').getByRole('link',{name:'Official squad profiles ↗',exact:true}).getAttribute('href'),'https://www.munsterrugby.ie/squad/185');
 await page.reload();
 await page.locator('#player-detail').getByRole('heading',{name:'Ellen Boylan',exact:true}).waitFor();
 assert.equal(await page.locator('#player-back').getAttribute('href'),'#teams?team=women');
 await page.locator('#player-back').click();
 assert.equal(await page.locator('#squad-team').inputValue(),'women');
 await page.locator('#squad-team').selectOption('academy');
 await page.waitForFunction(()=>document.querySelectorAll('#squad-list .player').length===18);
 await page.locator('#position-filter').selectOption('forward');
 await page.locator('#squad-list').getByRole('link',{name:/Michael Foy/}).waitFor();
 await page.locator('#squad-list').getByRole('link',{name:/Minogue/}).waitFor();
 await page.locator('#position-filter').selectOption('');
 await page.locator('#player-search').fill('Christopher Barrett');
 await page.locator('#squad-list').getByRole('link',{name:/Christopher Barrett/}).click();
 await page.locator('#player-detail').getByRole('heading',{name:'Christopher Barrett',exact:true}).waitFor();
 assert.equal(await page.locator('#player-detail').getByRole('link',{name:'Official squad profiles ↗',exact:true}).getAttribute('href'),'https://www.munsterrugby.ie/squad/189');
 assert.equal(await page.locator('#player-detail').getByRole('link',{name:'Individual official profile ↗',exact:true}).getAttribute('href'),'https://www.munsterrugby.ie/player/210');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'mobile viewport overflows');
 matchday.games=[{...matchday.games[0],date:'2026-12-11T20:00:00Z',status:'FT',live:false,final:true,homeScore:21,awayScore:27}];await page.goto(url+'/#matches?view=results&comp=europe');await page.reload();await page.locator('#result-list .result-line').filter({hasText:'Bristol Bears'}).filter({hasText:'11 Dec 2026'}).first().waitFor();matchday.games=[];matchday.history=[{id:'604265',date:'2026-12-12T20:00:00Z',competition:'europe',home:'Bristol Bears',away:'Munster',title:'Bristol Bears v Munster',status:'FT',live:false,final:true,homeScore:14,awayScore:15,isMunster:true,venue:'Ashton Gate',provider:true,feedStatus:'source',source:'ESPN',asOf:'2026-12-13T11:28:00Z'}];await page.reload();await page.waitForFunction(()=>!!window.HubMatch&&!!window.HubMatchRecords&&!!window.MunsterCrests);assert.deepEqual(errors,[],'Errors restoring saved match records');await page.locator('#result-list .result-line').filter({hasText:'Bristol Bears'}).filter({hasText:'11 Dec 2026'}).first().waitFor();assert.match(await page.locator('#result-list .result-line').filter({hasText:'Bristol Bears'}).filter({hasText:'11 Dec 2026'}).first().innerText(),/27/);await page.locator('#result-list .result-line').filter({hasText:'12 Dec 2026'}).filter({hasText:'Bristol Bears'}).first().click();await page.locator('#match-detail .match-hero').waitFor();assert.match(await page.locator('#match-detail').innerText(),/14 – 15/);assert.match(await page.locator('#match-detail').innerText(),/FINAL SCORE/);await page.locator('[data-insight=lineups]').click();await page.locator('.lineup-pitch').waitFor();assert.equal(await page.locator('.lineup-pitch .lineup-player').count(),15);assert.equal(await page.locator('.lineup-list-row').count(),23);await page.locator('.insight-tabs [data-team="Bristol Bears"]').click();assert.match(await page.locator('.lineup-pitch').innerText(),/Glen Gammell/);
 // A provider correction must survive a restart and remove the obsolete result.
 const withdrawn={id:42,date:'2026-12-11T20:00:00Z',competition:'europe',home:'Bristol Bears',away:'Munster',title:'Bristol Bears v Munster',status:'CANC',live:false,final:false,homeScore:null,awayScore:null,isMunster:true,venue:'Ashton Gate'};
 matchday.games=[withdrawn];matchday.checkedAt=new Date().toISOString();
 const correctedLink=await page.evaluate(g=>window.HubMatch.href({...g,provider:true}),withdrawn);
 await page.goto(url+'/'+correctedLink);await page.reload();
 await page.locator('#match-detail .section-label').filter({hasText:'CANCELLED'}).waitFor();
 matchday.games=[];await page.reload();
 await page.locator('#match-detail .section-label').filter({hasText:'CANCELLED'}).waitFor();
 await page.goto(url+'/#matches?view=results&comp=europe');
 await page.locator('#result-list .result-line').filter({hasText:'12 Dec 2026'}).first().waitFor();
 assert.equal(await page.locator('#result-list .result-line').filter({hasText:'11 Dec 2026'}).count(),0);
 // A scoreboard with an unconfirmed time must remain an all-day calendar date.
 const tbc={id:77,date:'2099-12-22T00:00:00Z',competition:'europe',home:'Munster',away:'Racing 92',title:'Munster v Racing 92',status:'NS',live:false,final:false,homeScore:null,awayScore:null,isMunster:true,timeKnown:false,venue:'Thomond Park'};
 matchday.games=[tbc];matchday.checkedAt=new Date().toISOString();
 await page.goto(url+'/#matches?view=live&comp=europe');await page.reload();
 const tbcRow=page.locator('#live-board .live-row').filter({hasText:'Racing 92'});
 await tbcRow.waitFor();
 assert.match(await tbcRow.innerText(),/Kick-off TBC/);
 assert.doesNotMatch(await tbcRow.innerText(),/00:00/);
 await tbcRow.click();await page.locator('#match-detail .match-hero').waitFor();
 assert.equal(await page.locator('#match-detail .match-score-large').innerText(),'VS');
 const tbcCalendar=page.getByRole('link',{name:'Add date to calendar (TBC)',exact:true});
 const tbcCalendarURL=new URL(await tbcCalendar.getAttribute('href'),url);
 assert.equal(tbcCalendarURL.searchParams.get('start'),'2099-12-22');
 assert.equal(tbcCalendarURL.searchParams.get('reminder'),'30');
 const allDayCalendar=await page.request.get(tbcCalendarURL.href);
 assert.equal(allDayCalendar.status(),200);
 const allDayEvent=await allDayCalendar.text();
 assert.match(allDayEvent,/DTSTART;VALUE=DATE:20991222/);
 assert.match(allDayEvent,/kick-off TBC/);
 assert.doesNotMatch(allDayEvent,/VALARM/);
 await page.locator('nav [data-nav=matches]').click();
 await page.locator('[data-match-view=fixtures]').click();
 await page.locator('[data-comp=women]').click();
 assert.match(page.url(),/#matches\?view=fixtures&comp=women$/);
 await page.reload();
 await page.locator('#women-panel').getByRole('heading',{name:'Munster Women'}).waitFor();
 assert.equal(await page.locator('#fixture-panel').isVisible(),false);
 await page.locator('#women-panel').getByRole('heading',{name:'Clovers'}).waitFor();
 await page.locator('[data-match-view=results]').click();
 await page.locator('#women-panel .women-game').filter({hasText:'Interpros · Final'}).waitFor();
 assert.equal(await page.locator('#women-panel .women-block').first().locator('.women-game').count(),4);
 await page.locator('#women-panel a[href="#teams?team=women"]').click();
 await page.locator('#squad-list a').first().waitFor();
 assert.equal(await page.locator('#squad-team').inputValue(),'women');
 await page.goto(url+'/domestic#table');await page.locator('#content table').first().waitFor();assert.equal(await page.locator('#division').inputValue(),'junior-2');
 assert.deepEqual(errors,[]);
 console.log('Mobile browser smoke passed: match deep links and scores, Europe table filter, club selection, player view, layout width, preserved domestic route.');
 await ctx.close();
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}

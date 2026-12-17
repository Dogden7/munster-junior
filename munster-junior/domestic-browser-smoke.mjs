import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {createAppServer} from './server.mjs';
import {DIVISIONS} from './divisions.mjs';

const server=createAppServer({fetchImpl:async()=>{throw Error('Use deterministic domestic fixtures')}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const engine=process.env.SMOKE_BROWSER==='webkit'?webkit:chromium;
const launch={headless:true};
if(engine===chromium&&process.env.SMOKE_CHANNEL)launch.channel=process.env.SMOKE_CHANNEL;
const browser=await engine.launch(launch);
try{
 const context=await browser.newContext({...devices['iPhone 13'],serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(String(error)));
 await page.route('https://**',route=>route.abort());
 let online=true,sheetRequests=0;
 function fixture(division){
  const home=division==='junior-2'?'Clonakilty RFC 1st XV':'Bandon RFC 1st XV';
  const away=division==='junior-2'?'Kinsale RFC 1st XV':'University College Cork RFC 2nd XV';
  return {division,source:DIVISIONS[division].source,checkedAt:new Date().toISOString(),
   table:[{position:1,team:home,played:12,won:10,drawn:1,lost:1,bonus:10,points:51},{position:12,team:away,played:12,won:1,drawn:0,lost:11,bonus:2,points:6}],
   matches:[
    {id:'m1',fixtureId:'987',date:'12 Dec 2026',home,away,homeScore:'11(1T)',awayScore:'32 (4 3 2)',type:'results',venue:'Bandon Town Park'},
    {id:'m2',date:'13 Dec 2026',home,away,homeScore:'47(T)',awayScore:'0(0T)',type:'results',venue:'Town Park'},
    {id:'m3',date:'14 Dec 2026',home,away,homeScore:'10',awayScore:'10',type:'results',venue:'Town Park'},
    {id:'m4',date:'12 Dec 2099',time:'14:30',home,away,type:'fixtures',venue:'Future Park'}
   ]};
 }
 await page.route('**/api/league?division=*',route=>{
  if(!online)return route.fulfill({status:503,json:{error:'Offline'}});
  const division=new URL(route.request().url()).searchParams.get('division');
  return route.fulfill({json:fixture(division)});
 });
 await page.route('**/api/teamsheet?*',route=>{
  sheetRequests++;
  if(!online)return route.fulfill({status:503,json:{error:'Offline'}});
  const division=new URL(route.request().url()).searchParams.get('division');
  return route.fulfill({json:{division,fixtureId:'987',home:[{number:1,name:'First Home Player'},{number:16,name:'Home Replacement'}],away:[{number:1,name:'First Away Player'},{number:17,name:'Away Replacement'}]}});
 });
 await page.goto(base+'/#clubs');
 await page.locator('#club option[value="Bandon RFC 1st XV"]').waitFor({state:'attached'});
 assert.equal(await page.locator('[data-domestic-view=results]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#division option').count(),Object.keys(DIVISIONS).length);
 for(const division of Object.keys(DIVISIONS))assert.equal(await page.locator('#division option[value="'+division+'"]').count(),1);

 const result=page.locator('#domestic-board .domestic-game').filter({hasText:'11'}).filter({hasText:'32'}).first();
 assert.match(await result.locator('.domestic-result-score').textContent(),/11\(1T\).*32\(4T\)/s);
 assert.equal(await result.locator('.score-win').evaluate(node=>getComputedStyle(node).color),'rgb(0, 128, 0)');
 assert.equal(await result.locator('.score-loss').evaluate(node=>getComputedStyle(node).color),'rgb(144, 17, 42)');
 assert.equal(await result.locator('.score-separator').evaluate(node=>getComputedStyle(node).color),'rgb(0, 0, 0)');
 const missingTryCount=page.locator('#domestic-board .domestic-game').filter({hasText:'47'}).first();
 assert.equal(await missingTryCount.locator('.score-win .try-count').count(),0);
 const draw=page.locator('#domestic-board .domestic-game').filter({hasText:'10 – 10'}).first();
 assert.equal(await draw.locator('.score-draw').count(),2);
 assert.equal(await result.locator('.club-crest').first().evaluate(image=>image.src.startsWith('data:image/')),true);
 assert.equal((await result.locator('.domestic-team').first().innerText()).trim(),'Bandon');
 assert.equal(await page.evaluate(()=>window.HubDomestic.clubName('Bandon RFC 2nd XV').querySelector('img')?.src===window.MJ_LOGOS['Bandon RFC 1st XV']),true,'reserve teams reuse the original first-XV crest');

 // Each club wrapper contains both its badge and name. A narrow grid track
 // used to stack letters vertically and push the away team over the score.
 for(const width of [940,1024,1440]){
  await page.setViewportSize({width,height:820});
  const geometry=await result.evaluate(match=>{
   const [home,away]=[...match.querySelectorAll('.club-name')].map(n=>n.getBoundingClientRect());
   const score=match.querySelector('.domestic-score').getBoundingClientRect();
   const picker=document.querySelector('.domestic-controls').getBoundingClientRect();
   const board=document.querySelector('#domestic-board').getBoundingClientRect();
   const name=match.querySelector('.club-name > span:last-child');
   return {
    sideBySide:picker.right<=board.left,
    namesFit:home.right<=score.left && away.left>=score.right && away.right<=board.right,
    singleLine:name.getBoundingClientRect().height<=parseFloat(getComputedStyle(name).lineHeight)+1,
    page:document.documentElement.scrollWidth<=innerWidth+1
   };
  });
  assert.deepEqual(geometry,{sideBySide:true,namesFit:true,singleLine:true,page:true},'domestic results at '+width);
 }
 await page.locator('#domestic-date').selectOption({label:'12 Dec 2026'});
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'12 Dec 2026');
 await page.setViewportSize({width:390,height:844});

 await result.locator('summary').click();
 await result.getByText('First Home Player',{exact:true}).waitFor();
 await result.getByText('First Away Player',{exact:true}).waitFor();
 assert.match(await result.innerText(),/Replacements/);
 assert.equal((await result.locator('.sheet-row').filter({hasText:'Home Replacement'}).locator('.sheet-player').last().innerText()).trim(),'16\n—');
 assert.equal(sheetRequests,1);
 await page.locator('#domestic-refresh').click();
 await page.waitForFunction(()=>!window.HubDomesticState.loading&&!window.HubDomesticState.sheetLoading.size);
 assert.equal(await result.locator('details').evaluate(details=>details.open),true);
 assert.equal(sheetRequests,2);

 await page.locator('[data-domestic-view=table]').click();await page.waitForFunction(()=>window.HubDomestic.getView()==='table');
 assert.match(page.url(),/#clubs\?view=table$/);
 await page.reload();await page.locator('#domestic-board table').waitFor();
 assert.equal(await page.locator('[data-domestic-view=table]').getAttribute('aria-pressed'),'true');
 for(const width of [320,375,390,430]){
  await page.setViewportSize({width,height:852});
  const geometry=await page.locator('#domestic-board table').evaluate(table=>{
   const bounds=table.parentElement.getBoundingClientRect();
   return {columns:table.rows[0].cells.length,points:[...table.querySelectorAll('tr > :last-child')].every(cell=>cell.getBoundingClientRect().right<=bounds.right+1),cells:[...table.querySelectorAll('th,td')].every(cell=>cell.scrollWidth<=cell.clientWidth+1),page:document.documentElement.scrollWidth<=innerWidth+1};
  });
  assert.deepEqual(geometry,{columns:8,points:true,cells:true,page:true},'domestic table at '+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#club').selectOption('Bandon RFC 1st XV');
 await page.locator('#division').selectOption('junior-2');
 await page.locator('#club option[value="Clonakilty RFC 1st XV"]').waitFor({state:'attached'});
 assert.equal(await page.locator('#club').inputValue(),'');
 await page.locator('#club').selectOption('Clonakilty RFC 1st XV');
 await page.locator('#division').selectOption('1');
 await page.locator('#club option[value="Bandon RFC 1st XV"]').waitFor({state:'attached'});
 assert.equal(await page.locator('#club').inputValue(),'Bandon RFC 1st XV');
 await page.reload();await page.locator('#domestic-board table').waitFor();
 assert.equal(await page.locator('#club').inputValue(),'Bandon RFC 1st XV');
 await page.locator('nav [data-nav=home]').click();
 const home=page.locator('[data-page=home]');
 await home.waitFor();
 assert.doesNotMatch(await home.innerText(),/My club|Follow your club/i);
 assert.equal(await home.locator('#following,#myclub,#home-club,.followed-club').count(),0);
 await page.locator('nav [data-nav=clubs]').click();
 await page.locator('[data-domestic-view=club]').click();
 await page.locator('#club-profile h2').filter({hasText:'Bandon'}).waitFor();
 assert.equal(await page.locator('#club').inputValue(),'Bandon RFC 1st XV');
 await page.locator('[data-domestic-view=fixtures]').click();await page.waitForFunction(()=>window.HubDomestic.getView()==='fixtures');assert.match(await page.locator('#domestic-board').innerText(),/14:30/);
 await page.locator('[data-domestic-view=results]').click();await page.waitForFunction(()=>window.HubDomestic.getView()==='results');
 await result.locator('summary').click();await result.getByText('First Home Player',{exact:true}).waitFor();
 online=false;
 await page.locator('#domestic-refresh').click();
 await page.waitForFunction(()=>!window.HubDomesticState.loading&&!window.HubDomesticState.sheetLoading.size);
 assert.equal(await result.locator('details').evaluate(details=>details.open),true);
 assert.match(await result.innerText(),/Showing saved team sheet/);
 await page.reload();
 await page.locator('#club option[value="Bandon RFC 1st XV"]').waitFor({state:'attached'});
 assert.equal(await page.locator('#club').inputValue(),'Bandon RFC 1st XV');
 await page.locator('#status').filter({hasText:/saved/i}).waitFor();
 await result.locator('summary').click();await result.getByText('First Home Player',{exact:true}).waitFor();
 assert.match(await result.innerText(),/Showing saved team sheet/);
 assert.deepEqual(errors,[]);
 console.log('Domestic browser parity passed: crests, points/tries/colours, all eight standings columns, aligned sheets, refresh, saved offline data, route reloads and per-division favourites.');
 await context.close();
}finally{
 await browser.close();
 server.closeAllConnections();
 await new Promise(resolve=>server.close(resolve));
}

import {createFollowLoader} from './follow.mjs';
import {seasonRows,seasonCalendar} from './season-calendar.mjs';
import {createMatchdayMonitor} from './matchday-monitor.mjs';
import {createAssets,setHeaders} from './assets.mjs';
import {startNotifications} from './notifications.mjs';
import {createServer} from 'node:http';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parse} from './data.mjs';
import {getDivision} from './divisions.mjs';
import {parseTeamsheet} from './teamsheets.mjs';
import {createSeniorLoader,savedEurope,datedNews} from './senior.mjs';
import {publishedWomen,womenLoader} from './women.mjs';
import {calendarEvent} from './calendar.mjs';
import {snapshot} from './senior-snapshot.mjs';
import {createStandingsLoader} from './standings.mjs';
import {createFormLoader} from './form.mjs';
import {createLiveLoader} from './live-rugby.mjs';
import {createESPNLoader,createESPNHistoryLoader,createESPNScheduleLoader,createESPNSummaryLoader} from './espn-rugby.mjs';
import {createURCLoader} from './urc-scores.mjs';
import {createURCStats} from './urc-stats.mjs';
import {withApiSports,createScoreMemory,reconcileScores} from './scoreboard.mjs';
import {createClubScores,confirmed} from './munster-scores.mjs';
import {createMediaLoader} from './media.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
export function createAppServer({fetchImpl=fetch,snapshotRoot=root,liveOptions={}}={}){
const caches=new Map(),requests=new Map();
const loadMedia=createMediaLoader(fetchImpl);
const provider=liveOptions.provider??process.env.RUGBY_DATA_PROVIDER??'espn';
const scheduleLoader=createESPNScheduleLoader({fetchImpl,...liveOptions,enabled:provider==='espn'&&!Object.hasOwn(liveOptions,'key')?(liveOptions.enabled??process.env.ESPN_FEED_AUTHORIZED==='true'):false,fixtures:[...snapshot.schedule,...savedEurope.map(f=>({...f,timeKnown:true}))]});
const loadWomen=womenLoader(fetchImpl);
const loadSenior=createSeniorLoader(fetchImpl,{scheduleLoader});
const loadSummary=createESPNSummaryLoader({fetchImpl,...liveOptions,enabled:provider==='espn'&&!Object.hasOwn(liveOptions,'key')?(liveOptions.enabled??process.env.ESPN_FEED_AUTHORIZED==='true'):false});
const apiKey=liveOptions.apiSportsKey??(process.env.NODE_TEST_CONTEXT?undefined:process.env.RUGBY_API_KEY);
const loadMatch=provider==='espn'&&apiKey&&!Object.hasOwn(liveOptions,'key')
 ?createLiveLoader({fetchImpl,...liveOptions,key:apiKey,matchOnly:true}):null;
const loadBoard=provider==='api-sports'||Object.hasOwn(liveOptions,'key')?createLiveLoader({fetchImpl,...liveOptions}):createESPNLoader({fetchImpl,...liveOptions});
const loadHistory=provider==='espn'&&!Object.hasOwn(liveOptions,'key')?createESPNHistoryLoader({fetchImpl,fixtures:[...snapshot.schedule,...savedEurope],...liveOptions}):async()=>[];
const useScores=provider==='espn'&&!Object.hasOwn(liveOptions,'key')&&(liveOptions.enabled??process.env.ESPN_FEED_AUTHORIZED==='true');
const clubScores=createClubScores({fetchImpl,...liveOptions});
const urcScores=createURCLoader({fetchImpl,...liveOptions});
const urcStats=createURCStats({fetchImpl,...liveOptions,rounds:urcScores});
let scoreStore;
const remember=createScoreMemory({now:liveOptions.now,store:()=>scoreStore});
async function loadLive(includeHistory=false){
 if(!useScores&&loadMatch)return {...await loadMatch(),history:[]};
 if(!useScores)return {...await loadBoard(),history:[]};
 const [board,club,urc,history,api]=await Promise.all([loadBoard(),clubScores(),urcScores(),includeHistory?loadHistory():[],loadMatch?.()]);
 return remember(withApiSports(reconcileScores({...board,history},urc,club),api));
}
const loadFollow=createFollowLoader({fetchImpl,loadSenior,now:liveOptions.now});
const monitor=createMatchdayMonitor({loadSenior,loadLive,now:liveOptions.now});
const loadStandings=createStandingsLoader({fetchImpl,...liveOptions,enabled:provider==='espn'&&!Object.hasOwn(liveOptions,'key')?(liveOptions.enabled??process.env.ESPN_FEED_AUTHORIZED==='true'):false,urcFallback:{name:'United Rugby Championship',season:'2026-2027',source:'Published URC table',status:'saved',checkedAt:snapshot.asOf,rows:snapshot.table}});
const loadForm=createFormLoader({fetchImpl,...liveOptions,enabled:provider==='espn'&&!Object.hasOwn(liveOptions,'key')?(liveOptions.enabled??process.env.ESPN_FEED_AUTHORIZED==='true'):false});
async function load(division='1'){
 const competition=getDivision(division);
 let cache=caches.get(division);
 if(cache&&Date.now()-Date.parse(cache.checkedAt)<60000)return cache;
 if(requests.has(division))return requests.get(division);
 const inflight=(async()=>{try{
  const r=await fetchImpl(competition.source,{signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw new Error('Source HTTP '+r.status);
  cache=parse(await r.text(),division);
  caches.set(division,cache);
  const destination=snapshotRoot+competition.snapshot;
  const temp=destination+'.'+process.pid+'.tmp';
  try{
   await writeFile(temp,JSON.stringify(cache));
   await rename(temp,destination);
  }catch{
   await unlink(temp).catch(()=>{});
   console.warn('Domestic snapshot not saved',division);
  }
  return cache;
 }catch(e){
  if(!cache)try{
   const saved=JSON.parse(await readFile(snapshotRoot+competition.snapshot,'utf8'));
   if(saved.source===competition.source&&(!saved.division||saved.division===division))cache=saved;
  }catch{}
  if(cache)return {...cache,stale:true,message:'Could not check SportLoMo. Showing the last saved data.'};
  throw e;
 }finally{requests.delete(division);}})();requests.set(division,inflight);return inflight;
}
const sheets=new Map(),sheetRequests=new Map();
async function loadSheet(id,division){
 const key=division+':'+id;
 const previous=sheets.get(key);
 if(previous&&Date.now()-Date.parse(previous.checkedAt)<60000)return previous;
 if(sheetRequests.has(key))return sheetRequests.get(key);
 const request=(async()=>{
  try{
   const league=await load(division);
   const match=league.matches.find(m=>m.fixtureId===id);
   if(!match)throw Error('Unknown fixture');
   const response=await fetchImpl('https://munsterrugby.sportlomo.com/wp-admin/admin-ajax.php',{method:'POST',body:new URLSearchParams({action:'fixtureInformation',id,hometeam:match.home,awayteam:match.away}),signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error('Team sheet unavailable');
   const sheet={...parseTeamsheet(await response.text()),fixtureId:id,division,checkedAt:new Date().toISOString()};
   sheets.set(key,sheet);return sheet;
  }catch(error){if(previous)return {...previous,stale:true};throw error;}
  finally{sheetRequests.delete(key);}
 })();
 sheetRequests.set(key,request);return request;
}
const files={
 '/play.js':'play.js','/play.css':'play.css','/follow.js':'follow.js','/follow.css':'follow.css','/alert-log.js':'alert-log.js','/supporter.js':'supporter.js','/supporter.css':'supporter.css',
 '/notifications.js':'notifications.js','/notifications.css':'notifications.css','/women.js':'women.js','/match-notes.js':'match-notes.js','/matchday.css':'matchday.css','/display.woff2':'display.woff2','/inter.woff2':'inter.woff2','/icons/munster-share.png':'icons/munster-share.png','/':'hub.html','/hub.html':'hub.html','/hub.js':'hub.js','/match-records.js':'match-records.js','/match-insights.js':'match-insights.js','/published-team-data.js':'published-team-data.js','/team-data.js':'team-data.js','/live.js':'live.js','/score-freshness.js':'score-freshness.js','/media.js':'media.js','/domestic-lite.js':'domestic-lite.js','/support.js':'support.js','/support.css':'support.css','/domestic-data.js':'domestic-data.js','/domestic-controller.js':'domestic-controller.js','/domestic.css':'domestic.css','/domestic-hub.js':'domestic-hub.js','/senior.js':'senior.js','/crests.js':'crests.js','/season.js':'season.js','/domestic':'index.html','/index.html':'index.html','/app.js':'app.js','/pwa.js':'pwa.js','/style.css':'style.css','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js','/icons/icon-192.png':'icons/icon-192.png','/icons/icon-512.png':'icons/icon-512.png','/icons/icon-maskable-512.png':'icons/icon-maskable-512.png','/icons/apple-touch-icon.png':'icons/apple-touch-icon.png'};
const seed={
    confirmedResults:[confirmed],
    women:publishedWomen,
    urc:{items:snapshot.schedule,checkedAt:snapshot.asOf,status:'published-schedule'},
    europe:{items:savedEurope.map(f=>({...f,timeKnown:true})),checkedAt:'2026-07-10',status:'published-schedule'},
    news:{items:datedNews,checkedAt:'2026-12-16',status:'published-news'}
   };
const serve=createAssets(seed);
const server=createServer({requestTimeout:30000,headersTimeout:12000},async(req,res)=>{
 setHeaders(res);
 let url;
 try{url=new URL(req.url,'http://localhost')}catch{res.writeHead(400);return res.end('Invalid request')}
 const path=url.pathname;
 const division=url.searchParams.get('division')??'1';
 try{
  if(path!=='/api/notifications'&&req.method!=='GET'){
   const allowHead=Object.hasOwn(files,path)||path==='/healthz'||path==='/season.ics';
   if(req.method!=='HEAD'||!allowHead){
    res.writeHead(405,{'Allow':allowHead?'GET, HEAD':'GET'});return res.end('Method not allowed');
   }
  }
  if(path==='/api/notifications'){
   if(!notifications){res.writeHead(503,{'Cache-Control':'no-store'});return res.end('{}')}
   return await notifications.handle(req,res);
  }
  if(path==='/api/follow'){
   const data=await loadFollow();
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   return res.end(JSON.stringify(data));
  }
  if(path==='/api/matchday'){
   const state=monitor.status();
   res.writeHead(state.state==='delayed'?503:200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   return res.end(JSON.stringify(state));
  }
  if(path==='/season.ics'){
   const [feeds,board]=await Promise.all([loadSenior(),loadLive().catch(()=>null)]);
   const calendar=seasonCalendar(seasonRows(feeds,board?.games));
   res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="munster-season.ics"','Cache-Control':'no-cache'});
   return res.end(calendar);
  }
  if(path==='/match.ics'){
   if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}
   let event;try{event=calendarEvent(url.searchParams);}catch{res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Invalid calendar event details');}
   res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="munster-match.ics"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(event);
  }
  if(path==='/api/urc-stats'){
   const id=url.searchParams.get('id');
   if(!/^\d{1,10}$/.test(id||'')){res.writeHead(400);return res.end('Invalid match')}
   const stats=useScores?await urcStats(id):null;
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   return res.end(JSON.stringify(stats||{status:'unavailable',stats:[]}));
  }
  if(path==='/api/senior-match'){if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}const comp=url.searchParams.get('competition'),id=url.searchParams.get('id');if(!['urc','europe'].includes(comp)||!/^\d{1,12}$/.test(id||'')){res.writeHead(400,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Invalid match'}));}const data=await loadSummary(comp,id);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(JSON.stringify(data));}
  if(path==='/api/media'){if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}const data=await loadMedia();res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(JSON.stringify(data));}
  if(path==='/api/live-rugby'){if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}const data=await loadLive(true);data.monitor=monitor.observe(data);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(JSON.stringify(data));}
  if(path==='/api/form'){if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}const data=await loadForm();res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(JSON.stringify(data));}
  if(path==='/api/standings'){if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Method not allowed');}const standings=await loadStandings();res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(JSON.stringify({standings}));}
  if(path==='/api/senior-season'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(snapshot));}
  if(path==='/api/women'){
   const data=await loadWomen();
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   return res.end(JSON.stringify(data));
  }
  if(path==='/api/senior'){const data=await loadSenior();res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(data));}
  if(path==='/api/league'||path==='/api/teamsheet'){
   try{getDivision(division);}catch{res.writeHead(400);return res.end('Invalid division');}
  }
  if(path==='/api/teamsheet'){
   const id=url.searchParams.get('id');
   if(!/^\d{1,12}$/.test(id||'')){res.writeHead(400);return res.end('Invalid fixture');}
   const sheet=await loadSheet(id,division);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(sheet));
  }
  if(path==='/api/league'){const data=await load(division);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(data));}
  if(path==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('OK');}
  if(!Object.hasOwn(files,path)){res.writeHead(404);return res.end('Not found')}
  await serve(req,res,files[path]);
 }catch(e){
  if(res.headersSent){res.end();return}
  console.warn('Hub request unavailable',Object.hasOwn(files,path)?files[path]:'api',e?.name);
  res.writeHead(503,{'Content-Type':'application/json','Retry-After':'30'});
  res.end(JSON.stringify({error:'Temporarily unavailable. Please try again.'}));
 }
});
if(process.argv[1]===fileURLToPath(import.meta.url))monitor.start(server);
const notifications=process.argv[1]===fileURLToPath(import.meta.url)?startNotifications(server,{loadLive,loadSummary,loadSenior},db=>{scoreStore=db}):null;
return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const server=createAppServer();
 server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Supporter Hub listening on port',server.address().port));
 const shutdown=()=>{
  server.close();
  setTimeout(()=>process.exit(0),20000).unref();
 };
 process.once('SIGTERM',shutdown);
 process.once('SIGINT',shutdown);
}

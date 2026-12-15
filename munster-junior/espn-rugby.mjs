// Optional ESPN-compatible adapter. Public endpoints are undocumented.
// Enable only with permission for automated access and display.
const leagues={urc:'270557',europe:'271937'};
const internalIds={urc:'8331',europe:'8329'};
const dayAt=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n));
const integer=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):null;
const aliases={'Bristol Rugby':'Bristol Bears','Cardiff Blues':'Cardiff','Bordeaux Begles':'Union Bordeaux Bègles'};
const munster=s=>/^munster(?: rugby)?$/i.test(s.trim());
export function parseESPNEvent(e,competition){
 const c=e?.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away'),st=c?.status??e?.status,t=st?.type;
 const rawHome=h?.team?.displayName??h?.team?.name,rawAway=a?.team?.displayName??a?.team?.name,home=aliases[rawHome]||rawHome,away=aliases[rawAway]||rawAway,date=c?.date??e?.date;
 if(!e?.id||!leagues[competition]||!home||!away||!Number.isFinite(Date.parse(date))||!t)return null;
 const n=String(t.name??'').toUpperCase(),d=String(t.description??'').toLowerCase();let status;
 if(/POSTPON/.test(n)||d.includes('postpon'))status='POST';else if(/CANCEL/.test(n)||d.includes('cancel'))status='CANC';else if(/ABANDON/.test(n))status='ABD';else if(/SUSPEND|DELAY|INTERRUPT/.test(n))status='INTR';else if(t.completed===true&&t.state==='post'&&(/FINAL|FULL_TIME|END_OF_GAME/.test(n)||/final|full time/.test(d)))status='FT';else if(t.state==='in')status=/HALF_TIME|HALFTIME/.test(n)||/half.?time/.test(d)?'HT':st.period===2?'2H':st.period===1?'1H':'LIVE';else if(t.state==='pre')status='NS';else return null;
 const live=['1H','2H','HT','LIVE'].includes(status),final=status==='FT',played=live||final||status==='INTR'||status==='ABD';
 const clock=String(st.displayClock??'');const minute=/^\d{1,2}['′]?$/.test(clock)?integer(clock.replace(/['′]/,'')):null;
 return {id:String(e.id),competition,home,away,title:home+' v '+away,date:new Date(date).toISOString(),status,live,final,homeScore:played?integer(h.score):null,awayScore:played?integer(a.score):null,minute:live&&minute!==1?minute:null,venue:c.venue?.fullName??'',isMunster:munster(home)||munster(away),source:'ESPN'};
}
async function fetchDay(fetchImpl,comp,day){
 const id=leagues[comp],url='https://site.api.espn.com/apis/site/v2/sports/rugby/'+id+'/scoreboard?dates='+day.replaceAll('-','')+'&limit=100';
 const r=await fetchImpl(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('ESPN unavailable');const b=await r.json();
 if(!Array.isArray(b.events)||!Array.isArray(b.leagues)||!b.leagues.some(l=>String(l.slug)===id||String(l.id)===id||String(l.id)===internalIds[comp]))throw Error('Unexpected competition payload');
 const games=b.events.map(e=>parseESPNEvent(e,comp)),valid=games.filter(Boolean).filter(g=>dayAt(Date.parse(g.date))===day);
 if(games.length&&!valid.length)throw Error('Unrecognised match format');
 return {games:valid,partial:games.some(g=>!g)};
}
// Recover results even if no supporter opened the app on matchday. Bounded known-fixture
// lookback plus yesterday; separate cache prevents historical queries on every live poll.
export function createESPNHistoryLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',fixtures=[]}={}){
 const cache=new Map(),pending=new Map();
 async function get(comp,day){const key=comp+'|'+day,old=cache.get(key);if(old&&now()<old.until)return old.games;if(pending.has(key))return pending.get(key);
 const p=(async()=>{try{const {games}=await fetchDay(fetchImpl,comp,day),finals=games.filter(g=>g.isMunster&&g.final&&Number.isInteger(g.homeScore)&&Number.isInteger(g.awayScore)).map(g=>({...g,provider:true,timeKnown:true,feedStatus:'source',asOf:new Date(now()).toISOString()}));const rows=finals.length?finals:(old?.games||[]).map(g=>({...g,feedStatus:'saved'}));cache.set(key,{games:rows,until:now()+(finals.length?6*3600000:900000)});return rows}catch{const rows=(old?.games||[]).map(g=>({...g,feedStatus:'saved'}));cache.set(key,{games:rows,until:now()+300000});return rows}finally{pending.delete(key)}})();pending.set(key,p);return p}
 return async()=>{if(!enabled)return [];const today=dayAt(now()),yesterday=dayAt(now()-86400000),jobs=new Map(Object.keys(leagues).map(c=>[c+'|'+yesterday,[c,yesterday]]));
 for(const f of fixtures){const ts=Date.parse(f.date);if(!leagues[f.competition]||!Number.isFinite(ts)||ts>=now()||now()-ts>45*86400000)continue;const day=dayAt(ts);if(day!==today)jobs.set(f.competition+'|'+day,[f.competition,day])}
 const selected=[...jobs.values()].sort((a,b)=>b[1].localeCompare(a[1])).slice(0,8);return (await Promise.all(selected.map(([c,d])=>get(c,d)))).flat()};
}
export function createESPNLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',intervalSeconds=60}={}){
 let cache=null,pending=null,retryAt=0;const interval=Math.max(60,intervalSeconds)*1000;
 const unavailable=(day,status)=>({day,status,source:'ESPN',games:[],standings:{},checkedAt:null,pollAfter:600});
 return async function load(){
  const day=dayAt(now());if(!enabled)return unavailable(day,'permission-required');
  const stale=()=>cache?.day===day?{...cache,status:'saved',pollAfter:300}:unavailable(day,'unavailable');
  if(pending)return pending;if(now()<retryAt)return stale();if(cache?.day===day&&now()-Date.parse(cache.checkedAt)<cache.ttl)return cache;
  pending=(async()=>{try{
   const settled=await Promise.allSettled(Object.keys(leagues).map(async comp=>({comp,...await fetchDay(fetchImpl,comp,day)})));
   if(settled.every(x=>x.status==='rejected'))throw Error('Scoreboards unavailable');
   const competitionStatus={},games=[];
   for(const [i,comp] of Object.keys(leagues).entries()){const r=settled[i];if(r.status==='fulfilled'){competitionStatus[comp]=r.value.partial?'partial':'source';games.push(...r.value.games.map(g=>({...g,feedStatus:'source',asOf:new Date(now()).toISOString()})))}else{competitionStatus[comp]='unavailable';if(cache?.day===day)games.push(...cache.games.filter(g=>g.competition===comp).map(g=>({...g,feedStatus:'saved'})))}}
   games.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
   const near=games.some(g=>g.status==='NS'&&Math.abs(Date.parse(g.date)-now())<3*3600000),partial=Object.values(competitionStatus).some(s=>s!=='source');
   const ttl=games.some(g=>g.live)||near?interval:partial?60000:300000;
   cache={day,status:partial?'partial':'source',source:'ESPN',games,competitionStatus,standings:{},checkedAt:new Date(now()).toISOString(),ttl,pollAfter:ttl/1000};return cache;
  }catch{retryAt=now()+300000;return stale()}finally{pending=null}})();return pending;
 };
}

// Refresh the published season's known fixtures using the existing authorised scoreboard.
// Match only a unique home/away pairing within its competition; never infer a replacement
// from an empty response or silently drop a published fixture.
const clubAliases={'munster rugby':'munster','bristol rugby':'bristol bears','bristol':'bristol bears','cardiff blues':'cardiff','cardiff rugby':'cardiff','bordeaux begles':'union bordeaux begles','bordeaux':'union bordeaux begles','dhl stormers':'stormers','vodacom bulls':'bulls','blue bulls':'bulls','emirates lions':'lions','hollywoodbets sharks':'sharks','cell c sharks':'sharks','dragons rfc':'dragons','newport gwent dragons':'dragons','benetton rugby':'benetton','benetton treviso':'benetton','edinburgh rugby':'edinburgh','glasgow':'glasgow warriors','zebre':'zebre parma','zebre rugby':'zebre parma','connacht rugby':'connacht','leinster rugby':'leinster','ulster rugby':'ulster','gloucester':'gloucester rugby'};
const clubKey=s=>{const n=String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();return clubAliases[n]||n};
function fixturePair(f){const [home,away]=f.home&&f.away?[f.home,f.away]:String(f.title||'').split(/\s+v(?:s)?\.?\s+/i);return home&&away?clubKey(home)+'|'+clubKey(away):''}
export function createESPNScheduleLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',fixtures=[]}={}){
 const cache=new Map(),pending=new Map();
 async function month(comp,m){
  const k=comp+'|'+m,old=cache.get(k);
  if(old&&now()<old.until)return old;
  if(pending.has(k))return pending.get(k);
  const p=(async()=>{try{
   const url='https://site.api.espn.com/apis/site/v2/sports/rugby/'+leagues[comp]+'/scoreboard?dates='+m+'&limit=100';
   const r=await fetchImpl(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('Schedule unavailable');
   const b=await r.json();if(!Array.isArray(b.events)||!Array.isArray(b.leagues)||!b.leagues.some(l=>[String(l.slug),String(l.id)].some(v=>v===leagues[comp]||v===internalIds[comp])))throw Error('Wrong competition');
   const checkedAt=new Date(now()).toISOString(),parsed=b.events.map(e=>({event:e,game:parseESPNEvent(e,comp)}));
   const games=parsed.filter(x=>x.game?.isMunster&&!x.game.live&&x.game.date.slice(0,7).replace('-','')===m).map(({event,game})=>({...game,provider:true,scheduleObservation:true,timeKnown:event.timeValid!==false&&event.dateValid!==false&&event.competitions?.[0]?.timeValid!==false&&!['POST','CANC','ABD'].includes(game.status),asOf:checkedAt,feedStatus:'source'}));
   const v={games,checkedAt,until:now()+1800000};cache.set(k,v);return v;
  }catch{const v={games:(old?.games||[]).map(g=>({...g,feedStatus:'saved'})),checkedAt:old?.checkedAt,until:now()+300000};cache.set(k,v);return v}finally{pending.delete(k)}})();pending.set(k,p);return p;
 }
 return async comp=>{
  if(!enabled||!leagues[comp])return null;
  const baseline=fixtures.filter(f=>f.competition===comp),start=now()-7*86400000;
  const relevant=baseline.filter(f=>Date.parse(f.date)>=start);
  const months=[...new Set(relevant.map(f=>new Date(f.date).toISOString().slice(0,7).replace('-','')))].sort().slice(0,8);
  if(!months.length)return null;
  const sets=await Promise.all(months.map(m=>month(comp,m))),games=[...new Map(sets.flatMap(s=>s.games).map(g=>[g.id,g])).values()];
  let matched=0,fresh=0;const items=baseline.map(f=>{
   if(Date.parse(f.date)<start)return {...f,feedStatus:'published-schedule'};
   const pair=fixturePair(f),matches=games.filter(g=>fixturePair(g)===pair&&Math.abs(Date.parse(g.date)-Date.parse(f.date))<=45*86400000);
   if(!pair||matches.length!==1)return {...f,feedStatus:'published-schedule'};
   const g=matches[0];matched++;if(g.feedStatus==='source')fresh++;
   return {...f,...g,venue:g.venue||f.venue||'',round:f.round,originalDate:f.date,url:f.url};
  }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  if(!matched)return null;
  return {items,status:fresh===relevant.length?'source':fresh?'partial': 'saved',source:'ESPN + published schedule',checkedAt:sets.map(s=>s.checkedAt).filter(Boolean).sort().at(0)||null};
 };
}

// Optional ESPN-compatible adapter. Public endpoints are undocumented.
// Enable only with permission for automated access and display.
const leagues={urc:'270557',europe:'271937'};
const internalIds={urc:'8331',europe:'8329'};
const dayAt=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n));
const integer=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):null;
const munster=s=>/^munster(?: rugby)?$/i.test(s.trim());
export function parseESPNEvent(e,competition){
 const c=e?.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away'),st=c?.status??e?.status,t=st?.type;
 const home=h?.team?.displayName??h?.team?.name,away=a?.team?.displayName??a?.team?.name,date=c?.date??e?.date;
 if(!e?.id||!leagues[competition]||!home||!away||!Number.isFinite(Date.parse(date))||!t)return null;
 const n=String(t.name??'').toUpperCase(),d=String(t.description??'').toLowerCase();let status;
 if(/POSTPON/.test(n)||d.includes('postpon'))status='POST';else if(/CANCEL/.test(n)||d.includes('cancel'))status='CANC';else if(/ABANDON/.test(n))status='ABD';else if(/SUSPEND|DELAY|INTERRUPT/.test(n))status='INTR';else if(t.completed===true&&t.state==='post'&&(/FINAL|FULL_TIME|END_OF_GAME/.test(n)||/final|full time/.test(d)))status='FT';else if(t.state==='in')status=/HALF_TIME|HALFTIME/.test(n)||/half.?time/.test(d)?'HT':st.period===2?'2H':st.period===1?'1H':'LIVE';else if(t.state==='pre')status='NS';else return null;
 const live=['1H','2H','HT','LIVE'].includes(status),final=status==='FT',played=live||final||status==='INTR'||status==='ABD';
 const clock=String(st.displayClock??'');const minute=/^\d{1,2}['′]?$/.test(clock)?integer(clock.replace(/['′]/,'')):null;
 return {id:String(e.id),competition,home,away,title:home+' v '+away,date:new Date(date).toISOString(),status,live,final,homeScore:played?integer(h.score):null,awayScore:played?integer(a.score):null,minute,venue:c.venue?.fullName??'',isMunster:munster(home)||munster(away),source:'ESPN'};
}
export function createESPNLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true',intervalSeconds=60}={}){
 let cache=null,pending=null,retryAt=0;const interval=Math.max(60,intervalSeconds)*1000;
 const unavailable=(day,status)=>({day,status,source:'ESPN',games:[],standings:{},checkedAt:null,pollAfter:600});
 return async function load(){
  const day=dayAt(now());if(!enabled)return unavailable(day,'permission-required');
  const stale=()=>cache?.day===day?{...cache,status:'saved',pollAfter:300}:unavailable(day,'unavailable');
  if(pending)return pending;if(now()<retryAt)return stale();if(cache?.day===day&&now()-Date.parse(cache.checkedAt)<cache.ttl)return cache;
  pending=(async()=>{try{
   const sets=await Promise.all(Object.entries(leagues).map(async([comp,id])=>{
    const url='https://site.api.espn.com/apis/site/v2/sports/rugby/'+id+'/scoreboard?dates='+day.replaceAll('-','')+'&limit=100';
    const r=await fetchImpl(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('ESPN unavailable');const b=await r.json();
    if(!Array.isArray(b.events)||!Array.isArray(b.leagues)||!b.leagues.some(l=>String(l.slug)===id||String(l.id)===id||String(l.id)===internalIds[comp]))throw Error('Unexpected competition payload');
    const games=b.events.map(e=>parseESPNEvent(e,comp));if(games.some(g=>!g))throw Error('Unrecognised match format');
    return games.filter(g=>dayAt(Date.parse(g.date))===day);
   }));
   const games=sets.flat().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)),near=games.some(g=>g.status==='NS'&&Math.abs(Date.parse(g.date)-now())<3*3600000);
   const ttl=games.some(g=>g.live)?interval:near?300000:1800000;
   cache={day,status:'source',source:'ESPN',games,standings:{},checkedAt:new Date(now()).toISOString(),ttl,pollAfter:ttl/1000};return cache;
  }catch{retryAt=now()+300000;return stale()}finally{pending=null}})();return pending;
 };
}

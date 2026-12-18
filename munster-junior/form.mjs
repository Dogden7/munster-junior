// Recent completed club fixtures across supported senior competitions.
const competitions={urc:{id:'270557',internal:'8331',label:'URC'},europe:{id:'271937',internal:'8329',label:'Champions Cup'},prem:{id:'267979',internal:'8007',label:'Premiership'},top14:{id:'270559',internal:'8005',label:'Top 14'},challenge:{id:'272073',internal:'8010',label:'Challenge Cup'}};
const aliases={'munster rugby':'Munster','bristol rugby':'Bristol Bears','bristol':'Bristol Bears','cardiff blues':'Cardiff','cardiff rugby':'Cardiff','bordeaux begles':'Union Bordeaux Bègles','union bordeaux begles':'Union Bordeaux Bègles','bordeaux':'Union Bordeaux Bègles','dhl stormers':'Stormers','vodacom bulls':'Bulls','blue bulls':'Bulls','emirates lions':'Lions','10bet lions':'Lions','hollywoodbets sharks':'Sharks','cell c sharks':'Sharks','dragons rfc':'Dragons','newport gwent dragons':'Dragons','gwent dragons':'Dragons','benetton rugby':'Benetton','benetton treviso':'Benetton','treviso':'Benetton','edinburgh rugby':'Edinburgh','glasgow':'Glasgow Warriors','zebre':'Zebre Parma','zebre rugby':'Zebre Parma','connacht rugby':'Connacht','leinster rugby':'Leinster','ulster rugby':'Ulster','gloucester':'Gloucester Rugby','racing metro 92':'Racing 92'};
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const canonical=s=>aliases[norm(s)]||String(s??'').trim();
const score=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):null;
export function parseFormMonth(body,comp,month,now=Date.now()){
 const league=competitions[comp];
 if(!league||!Array.isArray(body?.leagues)||!body.leagues.some(l=>String(l.slug)===league.id||String(l.id)===league.id||league.internal&&String(l.id)===league.internal)||!Array.isArray(body.events))throw Error('Unexpected scoreboard');
 const rows=[];let partial=body.events.length>=100;
 for(const e of body.events){
  const c=e?.competitions?.[0],t=(c?.status??e?.status)?.type;
  if(!t){partial=true;continue}
  if(t.completed!==true||t.state!=='post'||!/FINAL|FULL_TIME|END_OF_GAME/i.test(t.name??'')&&!/^(FT|Final|Full time)$/i.test(t.description??''))continue;
  const h=c.competitors?.find(x=>x.homeAway==='home'),a=c.competitors?.find(x=>x.homeAway==='away'),home=canonical(h?.team?.displayName??h?.team?.name),away=canonical(a?.team?.displayName??a?.team?.name),hs=score(h?.score),as=score(a?.score),date=new Date(c?.date??e?.date);
  if(!e.id||!home||!away||hs===null||as===null||!Number.isFinite(date.getTime())){partial=true;continue}
  if(date.getTime()>now||date.toISOString().slice(0,7).replace('-','')!==month)continue;
  rows.push({id:String(e.id),competition:comp,home,away,homeScore:hs,awayScore:as,date:date.toISOString(),title:home+' v '+away,final:true});
 }
 return {rows,partial};
}
export function createFormLoader({fetchImpl=fetch,now=Date.now,enabled=process.env.ESPN_FEED_AUTHORIZED==='true'}={}){
 const cache=new Map(),pending=new Map();
 async function monthData(comp,month,current){
  const key=comp+'|'+month,old=cache.get(key);
  if(old&&now()<old.until)return old;
  if(pending.has(key))return pending.get(key);
  const p=(async()=>{try{
   const r=await fetchImpl('https://site.api.espn.com/apis/site/v2/sports/rugby/'+competitions[comp].id+'/scoreboard?dates='+month+'&limit=100',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000),redirect:'error'});
   if(!r.ok)throw Error('Form unavailable');
   const {rows,partial}=parseFormMonth(await r.json(),comp,month,now());
   const v={rows,status:partial?'partial':'source',checkedAt:new Date(now()).toISOString(),until:now()+(current?300000:21600000)};
   cache.set(key,v);return v;
  }catch{const v={rows:old?.rows||[],status:old?.checkedAt?'saved':'unavailable',checkedAt:old?.checkedAt??null,until:now()+120000};cache.set(key,v);return v}finally{pending.delete(key)}})();
  pending.set(key,p);return p;
 }
 return async()=>{
  const base={source:'ESPN',competitions:Object.values(competitions).map(c=>c.label),matches:[],checkedAt:null,status:'unavailable'};
  if(!enabled)return base;
  const d=new Date(now()),months=[0,1,2].map(n=>new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-n,1)).toISOString().slice(0,7).replace('-',''));
  const jobs=months.flatMap((m,i)=>Object.keys(competitions).map(c=>[c,m,i===0]));
  const sets=await Promise.all(jobs.map(args=>monthData(...args)));
  const matches=[...new Map(sets.flatMap(s=>s.rows.map(r=>({...r,asOf:s.checkedAt,source:'ESPN',feedStatus:s.status==='source'?'source':'saved'}))).map(r=>[r.competition+'|'+r.id,r])).values()].sort((a,b)=>a.date.localeCompare(b.date));
  for(const key of cache.keys())if(!months.includes(key.split('|')[1]))cache.delete(key);
  const status=sets.every(s=>s.status==='source')?'source':sets.every(s=>s.status==='unavailable')?'unavailable':'partial';
  const checkedAt=sets.map(s=>s.checkedAt).filter(Boolean).sort().at(0)||null;
  return {...base,status,checkedAt,matches};
 };
}

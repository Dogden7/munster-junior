import {snapshot} from './senior-snapshot.mjs';
import {parseOfficialNews,teamNewsLoader} from './official-site.mjs';
const newsPage='https://www.munsterrugby.ie/news';
export const datedNews=[
  {
    "title": "Squad Update | Munster v Leinster",
    "url": "https://www.munsterrugby.ie/news/squad-update-munster-v-leinster",
    "date": "2026-12-22T13:47:59.000Z",
    "category": "News",
    "image": "https://cdn.munsterrugby.ie/sites/default/files/styles/cc_960x540/public/2026-12/96489_3099774.jpg?h=8a036add&itok=7eSzQJAJ"
  },
  {
    "title": "Ticket & Matchday Info | Clovers v Wolfhounds",
    "url": "https://www.munsterrugby.ie/news/ticket-matchday-info-clovers-v-wolfhounds",
    "date": "2026-12-16T15:11:39.000Z",
    "category": "Women",
    "image": "https://cdn.munsterrugby.ie/sites/default/files/styles/cc_960x540/public/2026-12/96411_3092578.jpg?h=5e621c33&itok=uKXa6ghY"
  },
  {
    "title": "Ticket & Matchday Info | Munster v Scarlets",
    "url": "https://www.munsterrugby.ie/news/ticket-matchday-info-munster-v-scarlets",
    "date": "2026-12-15T21:40:17.000Z",
    "category": "News",
    "image": "https://cdn.munsterrugby.ie/sites/default/files/styles/cc_960x540/public/2026-12/92849_2805269%20%283%29.jpg?h=434ec123&itok=zBYJf4mO"
  },
  {
    "title": "Squad Update | Munster v Scarlets",
    "url": "https://www.munsterrugby.ie/news/squad-update-munster-v-scarlets",
    "date": "2026-12-15T14:00:43.000Z",
    "category": "News",
    "image": "https://cdn.munsterrugby.ie/sites/default/files/styles/cc_960x540/public/2026-12/DJOM5845.jpg?h=a3f1e2bc&itok=-pmUmHlq"
  }
];
const feeds={
 urc:'https://www.munsterrugby.ie/munster-rugby-calendar',
 europe:'https://www.munsterrugby.ie/munster-rugby-europe-calendar',
 news:'https://www.munsterrugby.ie/feed'
};
const published='https://www.munsterrugby.ie/2026/07/10/munsters-champions-cup-fixture-details-confirmed/';
export const savedEurope=[
 {title:'Bristol Bears v Munster',date:'2026-12-12T20:00:00Z',venue:'Ashton Gate',competition:'europe',url:published},
 {title:'Union Bordeaux Bègles v Munster',date:'2027-01-10T16:15:00+01:00',venue:'Stade Chaban Delmas',competition:'europe',url:published},
 {title:'Munster v Gloucester Rugby',date:'2027-01-16T17:30:00Z',venue:'Thomond Park',competition:'europe',url:published}
];
// Published schedule only, never a claim of confirmed current kick-off.
function unescapeICS(s=''){return s.replace(/\\[nN]/g,' ').replace(/\\([\\,;])/g,'$1').trim()}
function eventDate(raw,zone){
 const m=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(raw||'');
 if(!m)return null;
 const [,y,mo,d,h,min,sec,z]=m;
 if(!h)return {date:y+'-'+mo+'-'+d,timeKnown:false};
 const utc=Date.UTC(+y,+mo-1,+d,+h,+min,+(sec||0));
 if(z)return {date:new Date(utc).toISOString(),timeKnown:true};
 const tz=zone||'Europe/Dublin';
 try{
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let t=utc;
  for(let i=0;i<2;i++){const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));t+=utc-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)}
  return {date:new Date(t).toISOString(),timeKnown:!!zone,...(!zone?{publishedTime:h+':'+min,timeZoneUnspecified:true}:{})};
 }catch{return {date:y+'-'+mo+'-'+d,timeKnown:false,publishedTime:h+':'+min,timeZoneUnspecified:true}}
}
export function parseCalendar(text,competition){
 if(!text.includes('BEGIN:VCALENDAR'))throw Error('Not a calendar');
 const rows=[];
 for(const m of text.replace(/\r?\n[ \t]/g,'').matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)){
  const fields={};for(const line of m[1].split(/\r?\n/)){const i=line.indexOf(':');if(i<0)continue;const [k,...params]=line.slice(0,i).split(';');fields[k]={value:line.slice(i+1),params}}
  const title=unescapeICS(fields.SUMMARY?.value);if(!/\bmunster\b/i.test(title)||/CANCELLED/i.test(fields.STATUS?.value||''))continue;
  const start=eventDate(fields.DTSTART?.value,fields.DTSTART?.params.find(x=>x.startsWith('TZID='))?.slice(5));
  if(!start)continue;
  rows.push({title,...start,competition,venue:unescapeICS(fields.LOCATION?.value),url:'https://www.munsterrugby.ie/munster-rugby-fixtures-results/'});
 }
 if(!rows.length)throw Error('No Munster fixtures in calendar');
 return [...new Map(rows.map(x=>[x.title+'|'+x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function xmlText(s=''){
 return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const v=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return v>=0&&v<=0x10ffff?String.fromCodePoint(v):''}return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k.toLowerCase()]||m}).trim()
}
export function parseNews(xml){
 const rows=[];
 for(const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const field=k=>xmlText(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+k+'>','i').exec(m[1])?.[1]);
  const title=field('title'),url=field('link'),date=field('pubDate');
  if(!title||!date||!Number.isFinite(Date.parse(date)))continue;
  try{const u=new URL(url);if(u.protocol!=='https:'||!['www.munsterrugby.ie','munsterrugby.ie'].includes(u.hostname))continue;}catch{continue}
  const media=/<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl\s*=\s*["']([^"']+)["'][^>]*>/i.exec(m[1]);let image;try{const u=new URL(xmlText(media?.[1]||''));if(u.protocol==='https:'&&['www.munsterrugby.ie','munsterrugby.ie'].includes(u.hostname)&&/\.(?:jpe?g|png|webp)(?:$|\?)/i.test(u.href))image=u.href}catch{}
  rows.push({title,url,date:new Date(date).toISOString(),category:field('category'),...(image?{image}:{})});
 }
 if(!rows.length)throw Error('No news items');
 return rows.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
}
export function createSeniorLoader(fetchImpl=fetch,{scheduleLoader=async()=>null}={}){
 const cache=new Map(),pending=new Map(),retry=new Map();
 async function get(kind){
  const old=cache.get(kind);if(old&&Date.now()-Date.parse(old.checkedAt)<300000)return old;
  if(pending.has(kind))return pending.get(kind);
  if(Date.now()<(retry.get(kind)?.until||0))return retry.get(kind).value;
  const p=(async()=>{try{
   if(kind!=='news'){try{const schedule=await scheduleLoader(kind);if(schedule?.items?.length){cache.set(kind,schedule);retry.delete(kind);return schedule}}catch{}}
   if(kind==='news'){try{const r=await fetchImpl(newsPage,{signal:AbortSignal.timeout(10000),headers:{Accept:'text/html'}});if(r.status!==200)throw Error('News unavailable');const items=parseOfficialNews(await r.text());const v={items,checkedAt:new Date().toISOString(),status:'source',source:newsPage};cache.set(kind,v);retry.delete(kind);return v}catch{}}
   const response=await fetchImpl(feeds[kind],{signal:AbortSignal.timeout(12000),headers:{Accept:kind==='news'?'application/rss+xml, application/xml, text/xml':'text/calendar, */*'}});
   if(!response.ok)throw Error('Source unavailable');
   const raw=await response.text();
   const items=kind==='news'?parseNews(raw):parseCalendar(raw,kind);
   if(kind==='urc'&&items.filter(x=>Date.parse(x.date)>Date.parse(snapshot.asOf)).length<snapshot.schedule.length)throw Error('Incomplete URC calendar');
   const v={items,checkedAt:new Date().toISOString(),status:'source',source:feeds[kind]};cache.set(kind,v);return v;
  }catch{
   const value=old?{...old,status:'saved'}:kind==='urc'?{items:snapshot.schedule,checkedAt:snapshot.asOf,status:'published-schedule',source:snapshot.fixtureSource}:kind==='europe'?{items:savedEurope.map(x=>({...x,timeKnown:true})),checkedAt:'2026-07-10',status:'published-schedule',source:published}:{items:datedNews,checkedAt:datedNews[0].date.slice(0,10),status:'published-news',source:newsPage};retry.set(kind,{until:Date.now()+300000,value});return value;
  }finally{pending.delete(kind)}})();pending.set(kind,p);return p;
 }
 const loadTeamNews=teamNewsLoader(fetchImpl);
 return async()=>{
  const feedsNow=Object.fromEntries(await Promise.all(Object.keys(feeds).map(async kind=>[kind,await get(kind)])));
  const teamSheets=await loadTeamNews(feedsNow);
  return {...feedsNow,news:{...feedsNow.news,teamSheets}};
 };
}
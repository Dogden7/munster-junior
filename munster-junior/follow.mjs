import {snapshot} from './senior-snapshot.mjs';

const day=86400000;
const clean=text=>text.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;|&rsquo;/g,'’').replace(/\s+/g,' ').trim();
const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const members=snapshot.squad.map(({name})=>[name,normal(name)]);
const official=/^https:\/\/www\.munsterrugby\.ie\/news\/[a-z\d-]+\/?$/i;

function matchFor(article,fixtures){
 const headline=' '+normal(article.title)+' ';
 const matches=fixtures.filter(f=>{
  const [home,away]=f.home&&f.away?[f.home,f.away]:String(f.title||'').split(/\s+v\.?\s+/i);
  if(!['urc','europe'].includes(f.competition)||!home||!away)return false;
  const teams=[home,away].map(n=>normal(n).replace(/ rugby$/,''));
  if(!teams.includes('munster'))return false;
  const opponent=teams.find(t=>t!=='munster');
  const until=Date.parse(f.date)-Date.parse(article.date);
  return opponent&&headline.includes(' '+opponent+' ')&&until>=0&&until<=8*day;
 });
 if(matches.length!==1)return null;
 const {date,competition,title,home,away}=matches[0];
 return {date,competition,title,home,away};
}

// Keep only named, explicitly attributed updates. Never deduce availability
// from a position, diagnosis, absence from a team sheet or unnamed quotation.
function availability(text){
 if(/\b(?:not|might|could|may|but|however|unlikely|possibly|expected|doubtful)\b/i.test(text))return;
 const reports=[
  [/\b(?:is|are|will be) unavailable (?:this week|for selection)\b/i,'Unavailable for selection'],
  [/\b(?:is|are) (?:both )?available for selection\b/i,'Available for selection'],
  [/\b(?:return|returns|returned) to full training(?: this week)?\b/i,'Return to full training'],
  [/\b(?:is|are) increasing (?:his|their) training load\b/i,'Increasing training load'],
  [/\bmade a successful return from\b/i,'Returned to play'],
  [/\b(?:is|are) following the return-to-play protocols\b/i,'Following return-to-play protocols']
 ];
 const matches=reports.filter(([re])=>re.test(text));
 if(matches.length!==1)return;
 const [pattern,status]=matches[0];
 const subject=' '+normal(text.slice(0,text.search(pattern)))+' ';
 const names=members.filter(([,key])=>subject.includes(' '+key+' '));
 if(!names.length||names.length>2)return;
 if(names.length===2&&!subject.includes(' and '))return;
 return {names:names.map(([name])=>name),status};
}

export function parseReport(html){
 const body=html.match(/<div\b[^>]*class="[^"]*\bm-article__content\b[^"]*"[^>]*>([\s\S]+?)<\/main>/i)?.[1]||'';
 const channels=new Set(),updates=[];
 for(const [,raw] of body.matchAll(/<(?:p|h[2-6])\b[^>]*>([\s\S]*?)<\/(?:p|h[2-6])>/gi)){
  const text=clean(raw);
  if(/^(?:tickets|replacements|munster team to face|team news|match officials)\b/i.test(text))break;
  if(text.length>500)continue;
  const onAir=text.match(/\b(?:live on|broadcast live by|televised on)\s+(.+)/i)?.[1];
  if(onAir&&!/\b(?:not|no|was|were|highlights|replay|previously|may|might)\b/i.test(text)){
   const names=onAir.match(/\b(?:TG4|Premier Sports(?: [12])?|RT[ÉE](?:2| One| Player)?|URC TV|EPCR TV|Virgin Media (?:One|Two|More)|TNT Sports(?: [1-4])?)\b/giu)||[];
   for(const name of names)channels.add(name);
  }
  for(const sentence of text.split(/(?<=[.!?])\s+/)){
   const update=availability(sentence);
   if(update)updates.push(update);
  }
 }
 return {channels:[...channels],updates:updates.slice(0,12)};
}

// Dated club report. Never apply the broadcast to a rescheduled fixture.
function savedReport(base){
 const exact=base.url==='https://www.munsterrugby.ie/news/squad-update-munster-v-leinster'&&
  Date.parse(base.published)===Date.parse('2026-12-22T13:47:59Z')&&base.fixture?.competition==='urc'&&
  Date.parse(base.fixture.date)===Date.parse('2026-12-27T19:45:00Z');
 if(!exact)return {...base,channels:[],updates:[]};
 return {...base,saved:true,channels:['TG4','Premier Sports'],updates:[
  {names:['Tom Farrell'],status:'Returned to play'},
  {names:['Edwin Edogbo'],status:'Unavailable for selection'},
  {names:['Kieran Brookes'],status:'Unavailable for selection'},
  {names:['Ethan Coughlan','Diarmuid Kilgallen'],status:'Return to full training'},
  {names:['Ruadhán Quinn'],status:'Increasing training load'}
 ]};
}

export function createFollowLoader({fetchImpl=fetch,loadSenior,now=Date.now}){
 let pending,cache;
 return async function follow(){
  if(cache&&now()<cache.until)return cache.value;
  if(pending)return pending;
  pending=(async()=>{
   try{
    const {urc,europe,news}=await loadSenior();
    const fixtures=[...urc.items,...europe.items];
    const reports=news.items.filter(a=>official.test(a.url)&&now()>=Date.parse(a.date)&&now()-Date.parse(a.date)<14*day&&
     /^(squad update|injury update|team news|where to watch|match preview|all you need to know)\b/i.test(a.title)&&
     !/\b(women|u\d+|academy|development|munster a|age grade|clovers|girls|boys|schools)\b/i.test(normal(a.title)))
     .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);
    const items=await Promise.all(reports.map(async article=>{
     const base={url:article.url,published:article.date,fixture:matchFor(article,fixtures)};
     const fallback=savedReport(base);
     try{
      const response=await fetchImpl(article.url,{redirect:'error',headers:{Accept:'text/html'},signal:AbortSignal.timeout(4500)});
      if(!response.ok)return fallback;
      const {channels,updates}=parseReport(await response.text());
      return {...base,channels:base.fixture?channels:[],updates};
     }catch{return fallback}
    }));
    const value={items,status:news.status==='source'?'source':'saved'};
    cache={until:now()+300000,value};
    return value;
   }catch{return {status:'saved',items:cache?.value?.items||[]}}
   finally{pending=null}
  })();
  return pending;
 };
}

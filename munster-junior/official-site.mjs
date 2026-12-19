// Public official website metadata, without copying article bodies.
const base='https://www.munsterrugby.ie';
const entities=s=>String(s??'').replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,k)=>{if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):''}return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k.toLowerCase()]??m}).replace(/\s+/g,' ').trim();
const attr=(tag,k)=>entities(new RegExp('\\b'+k+'\\s*=\\s*["\\\']([^"\\\']*)["\\\']','i').exec(tag||'')?.[1]);
const byClass=(body,cl,tag='div')=>entities(new RegExp('<'+tag+'\\b[^>]*class="[^"]*\\b'+cl+'\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/'+tag+'>','i').exec(body)?.[1]);
function safeURL(raw,type){try{const u=new URL(raw,base);if(u.protocol!=='https:'||u.username||u.password)return null;const allowed=type==='image'?['www.munsterrugby.ie','munsterrugby.ie','cdn.munsterrugby.ie']:['www.munsterrugby.ie','munsterrugby.ie'];return allowed.includes(u.hostname)?u.href:null}catch{return null}}
export function parseOfficialNews(html){
 const items=[];for(const m of html.matchAll(/<article\b[^>]*class="[^"]*\bm-teaser\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi)){
  const b=m[1],a=/<a\b[^>]*class="[^"]*\bm-teaser__link\b[^"]*"[^>]*>/i.exec(b)?.[0],url=safeURL(attr(a,'href'),'article'),title=byClass(b,'m-teaser__title','h3'),dateTag=/<span\b[^>]*\bdata-timestamp="\d+"[^>]*>/i.exec(b)?.[0],timestamp=Number(attr(dateTag,'data-timestamp'));
  if(!url||!new URL(url).pathname.startsWith('/news/')||!title||!Number.isFinite(timestamp)||timestamp<=0||timestamp>4102444800)continue;
  const img=/<img\b[^>]*>/i.exec(b)?.[0],image=safeURL(attr(img,'src'),'image');
  items.push({title,url,date:new Date(timestamp*1000).toISOString(),category:byClass(b,'m-teaser__category'),...(image&&/\.(?:jpg|jpeg|png|webp)(?:$|\?)/i.test(image)?{image}:{})});
 }
 if(!items.length)throw Error('Official news page format unavailable');return [...new Map(items.map(x=>[x.url,x])).values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
}

function fixtureScores(card){return ['home','away'].map(side=>entities(new RegExp('class="[^"]*js--live-fixture-score-'+side+'"[^>]*>([^<]*)<').exec(card)?.[1]));}

// The senior women have a separate team ID. Reject a redirect to another squad.
export function parseWomenPage(html,results=false){
 return parseFixtureList(html,results,'Senior Women');
}
function parseFixtureList(html,results,squad){
 const title=byClass(html,'page-title','h1');
 if(title!==squad+' '+(results?'Results':'Fixtures')||!html.includes('o-fixture-list__main'))throw Error(squad+' listing unavailable');
 const items=[];
 const cards=html.split(/(?=<div\b[^>]*\bdata-display-mode="teaser")/i).slice(1);
 if(!cards.length&&html.includes('data-fixture-id='))throw Error('Unexpected fixture layout');
 for(const card of cards){
  const tag=card.split('>')[0],id=attr(tag,'data-fixture-id'),stamp=Number(attr(tag,'data-start-time'));
  if(attr(tag,'data-match-status')!==(results?'Played':'Fixture'))continue;
  if(!/^\d+$/.test(id)||!Number.isInteger(stamp)||stamp<1600000000||stamp>4102444800)continue;
  const names=[...card.matchAll(/<div class="m-fixture__team-name--full">([^<]+)<\/div>/g)].map(m=>entities(m[1]).replace(/\s+(?:Senior )?Women$/i,''));
  if(!names.length)continue;
  const item={date:new Date(stamp*1000).toISOString(),timeKnown:attr(tag,'data-tbc')==='0',venue:byClass(card,'m-fixture__venue')||'Venue TBC',
   competition:byClass(card,'m-fixture__competition')||squad,url:base+'/fixture/view/'+id};
  if(results){
   const scores=fixtureScores(card);
   if(names.length!==2||!names.includes('Munster')||!scores.every(s=>/^\d{1,3}$/.test(s)))continue;
   [item.home,item.away]=names;
   item.score=scores.map(Number);
  }else{
   const side=byClass(card,'m-fixture__venue-type');
   if(!['Home to','Away at'].includes(side))continue;
   [item.home,item.away]=side==='Home to'?['Munster',names[0]]:[names[0],'Munster'];
  }
  items.push(item);
 }
 if(cards.length&&!items.length)throw Error('Unrecognised fixture data');
 return items;
}

// A team announcement is separate from the match data feed. Only attach it to
// one senior fixture with the same opponent and a plausible publication window.
const words=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const aliases={
 'union bordeaux begles':['bordeaux','bordeaux begles','ubb'],
 'gloucester rugby':['gloucester'],
 'edinburgh':['edinburgh rugby'],
 'benetton':['benetton rugby','treviso'],
 'stormers':['dhl stormers'],
 'lions':['emirates lions']
};
function namesOpponent(text,opponent){
 const name=words(opponent).replace(/ rugby$/,'');
 const options=[name,...(aliases[words(opponent)]||aliases[name]||[])];
 const title=' '+words(text)+' ';
 return options.some(option=>option&&title.includes(' '+option+' '));
}
function candidate(article,fixtures){
 if(!/^https:\/\/www\.munsterrugby\.ie\/news\/[a-z0-9-]+\/?$/i.test(article.url))return;
 if(!/^team news\b/i.test(article.title)||/\b(women|u\d+|academy|development|munster a|age grade|clovers|girls|boys|schools)\b/i.test(words(article.title)))return;
 const matches=new Map();
 for(const f of fixtures){
  const [home,away]=f.home&&f.away?[f.home,f.away]:String(f.title||'').split(/\s+v\.?\s+/i);
  if(!home||!away||!['urc','europe'].includes(f.competition)||!['Munster','Munster Rugby'].some(name=>home===name||away===name))continue;
  const opponent=/^Munster( Rugby)?$/.test(home)?away:home;
  const gap=Date.parse(f.date)-Date.parse(article.date);
  if(!(gap>=0&&gap<=4*86400000)||!namesOpponent(article.title,opponent))continue;
  const date=f.date.slice(0,10);
  matches.set([date,f.competition,home,away].join('|'),{date,competition:f.competition,home,away,opponent});
 }
 if(matches.size===1)return [...matches.values()][0];
}

export function parseTeamNews(html,opponent){
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||'';
 // Munster uses both two numbered lists and a single list with the
 // replacements heading inside the last starter's list item.
 const heading=/<(?:p|h[2-6])\b[^>]*>\s*(?:<strong[^>]*>)?\s*(Munster(?: Rugby)? (?:Team|Side) (?:to (?:face|play)|v) [^<]+)(?:<\/strong>)?\s*<\/(?:p|h[2-6])>/i.exec(main);
 if(!heading||!namesOpponent(entities(heading[1]),opponent))return null;
 const section=main.slice(heading.index+heading[0].length).trimStart();
 const lists=/^(<ol\b[^>]*>[\s\S]*?<\/ol>)(?:\s*<(?:p|h[2-6])[^>]*>\s*(?:<strong>)?Replacements:?\s*(?:<\/strong>)?<\/(?:p|h[2-6])>\s*(<ol\b[^>]*>[\s\S]*?<\/ol>))?/i.exec(section);
 if(!lists)return null;
 const players=[];
 for(const list of lists.slice(1).filter(Boolean)){
  const start=attr(list.split('>')[0],'start');
  if(start&&Number(start)!==players.length+1)return null;
  for(const li of list.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)){
   const number=players.length+1,explicit=attr(li[1],'value');
   if(explicit&&Number(explicit)!==number)return null;
   const line=entities(li[2].replace(/<p>\s*<strong>Replacements:?<\/strong>\s*<\/p>/i,''));
   const captain=/\(c(?:aptain)?\)/i.test(line);
   const name=line.replace(/\s*\((?:\d+|c(?:aptain)?|debut)\)/gi,'').trim();
   if(!/^[\p{L}\p{M}’'. -]{3,80}$/u.test(name)||!name.includes(' ')||/replacements/i.test(name))return null;
   players.push({number,name,captain});
  }
  if(lists[2]&&list===lists[1]&&players.length!==15)return null;
 }
 if(players.length!==23||new Set(players.map(p=>words(p.name))).size!==23)return null;
 return players;
}

export function teamNewsLoader(fetchImpl){
 const cache=new Map();
 async function read(article,opponent){
  const key=article.url+'|'+opponent,old=cache.get(key);
  if(old&&old.until>Date.now())return old.pending;
  const pending=(async()=>{
   try{
    const response=await fetchImpl(article.url,{headers:{Accept:'text/html'},redirect:'error',signal:AbortSignal.timeout(4000)});
    if(response.status===200)return parseTeamNews(await response.text(),opponent);
   }catch{}
   return null;
  })();
  if(cache.size>=20)cache.delete(cache.keys().next().value);
  cache.set(key,{pending,until:Date.now()+300000});
  return pending;
 }
 return async({urc,europe,news})=>{
  const fixtures=[...urc.items,...europe.items];
  const matches=new Map();
  for(const article of news.items){
   const f=candidate(article,fixtures);
   if(!f||matches.has(f.date))continue;
   matches.set(f.date,{article,f});
   if(matches.size===3)break;
  }
  return (await Promise.all([...matches.values()].map(async({article,f})=>{
   const players=await read(article,f.opponent);
   if(!players)return null;
   return {date:f.date,home:f.home,away:f.away,competition:f.competition,published:article.date.slice(0,10),source:article.url,lineups:{Munster:players}};
  }))).filter(Boolean);
 };
}

// Resolve IDs only from the senior men's listings. Other squads also have
// Munster in their name and can be playing on the same day.
const competitions=new Map([['United Rugby Championship','urc'],['Champions Cup','europe'],['Investec Champions Cup','europe']]);
function seniorGame(item){
 const competition=competitions.get(item.competition);
 if(!competition)return null;
 const id=item.url.split('/').pop();
 const clean=name=>({'Munster Rugby':'Munster','Zebre RC':'Zebre Parma','Hollywoodbets The Sharks':'Sharks','Benetton Treviso':'Benetton'}[name]||name);
 const home=clean(item.home),away=clean(item.away);
 if(![home,away].includes('Munster')||home===away)return null;
 return {id,competition,home,away,title:home+' v '+away,date:item.date,timeKnown:true,
  venue:item.venue,url:item.url,status:'FT',live:false,final:true,homeScore:item.score[0],awayScore:item.score[1],
  minute:null,isMunster:true,provider:true,source:'Munster Rugby'};
}
export function parseMenResults(html){
 return parseFixtureList(html,true,'Senior Men').map(seniorGame).filter(Boolean);
}
export function menMatchIds(html){
 if(byClass(html,'page-title','h1')!=='Senior Men Fixtures')throw Error('Unexpected squad');
 const ids=new Map();
 for(const [tag] of html.matchAll(/<div\b[^>]*data-display-mode="(?:fixtures_hero|teaser)"[^>]*>/gi)){
  const id=attr(tag,'data-fixture-id'),stamp=attr(tag,'data-start-time');
  if(/^\d{1,10}$/.test(id)&&/^\d{10}$/.test(stamp))ids.set(id,Number(stamp)*1000);
 }
 return [...ids].map(([id,kickoff])=>({id,kickoff}));
}
export function parseMenCentre(html,id){
 const tag=/<div\b[^>]*data-display-mode="match_centre_hero"[^>]*>/i.exec(html)?.[0];
 if(!tag||attr(tag,'data-fixture-id')!==id)return null;
 const stamp=attr(tag,'data-start-time'),state=attr(tag,'data-match-status');
 const final=state==='Played';
 const live=attr(tag,'data-live')==='1'&&/^(?:live|in[ _-]?play|playing|in progress|first half|second half|half[ -]?time)$/i.test(state);
 if(!/^\d{10}$/.test(stamp)||(!final&&!live))return null;
 const card=html.slice(html.indexOf(tag)).split(/(?=<div\b[^>]*data-display-mode=")/i)[0];
 const names=[...card.matchAll(/<span class="m-match-centre-hero__team-name--short">([^<]+)<\/span>/g)].map(m=>entities(m[1]));
 const scores=fixtureScores(card);
 const competition=entities(/__list-item-label">Competition<\/span>\s*<span class="m-match-fixture-details__list-item-value">([^<]+)/i.exec(html)?.[1]);
 if(names.length!==2||!scores.every(s=>/^\d{1,3}$/.test(s)))return null;
 const game=seniorGame({home:names[0],away:names[1],date:new Date(Number(stamp)*1000).toISOString(),
  competition,score:scores.map(Number),venue:byClass(card,'m-match-centre-hero__venue'),url:base+'/fixture/view/'+id});
 if(!game)return null;
 return {...game,final,live,status:final?'FT':/^half[ -]?time$/i.test(state)?'HT':'LIVE'};
}

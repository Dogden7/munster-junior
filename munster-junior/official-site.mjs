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

// The senior women have a separate team ID. Reject a redirect to another squad.
export function parseWomenPage(html,results=false){
 const title=byClass(html,'page-title','h1');
 if(title!=='Senior Women '+(results?'Results':'Fixtures')||!html.includes('o-fixture-list__main'))throw Error('Women’s listing unavailable');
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
   competition:byClass(card,'m-fixture__competition')||'Senior Women',url:base+'/fixture/view/'+id};
  if(results){
   const scores=['home','away'].map(side=>entities(new RegExp('class="[^"]*js--live-fixture-score-'+side+'"[^>]*>([^<]*)<').exec(card)?.[1]));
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
 if(cards.length&&!items.length)throw Error('Unrecognised women’s fixture data');
 return items;
}

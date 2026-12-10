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

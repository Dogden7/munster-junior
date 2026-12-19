(()=>{
'use strict';
// Crest references from RugbyPass URC, Champions Cup and Top 14 team directories.
const clubs=[
 ['Munster',310,'MUN',['Munster Rugby']],
 ['Benetton',301,'BEN',['Benetton Rugby','Treviso','Benetton Treviso']],
 ['Bulls',403,'BUL',['Vodacom Bulls','Blue Bulls']],
 ['Cardiff',302,'CAR',['Cardiff Rugby','Cardiff Blues']],
 ['Connacht',304,'CON',['Connacht Rugby']],
 ['Dragons',307,'DRA',['Dragons RFC','Newport Gwent Dragons','Gwent Dragons']],
 ['Edinburgh',305,'EDI',['Edinburgh Rugby']],
 ['Glasgow Warriors',306,'GLA',['Glasgow']],
 ['Leinster',309,'LEI',['Leinster Rugby']],
 ['Lions',409,'LIO',['Emirates Lions','10bet Lions']],
 ['Ospreys',311,'OSP',[]],
 ['Scarlets',312,'SCA',[]],
 ['Sharks',412,'SHA',['Hollywoodbets Sharks','Cell C Sharks']],
 ['Stormers',413,'STO',['DHL Stormers']],
 ['Ulster',313,'ULS',['Ulster Rugby']],
 ['Zebre Parma',314,'ZEB',['Zebre','Zebre Rugby','Zebre RC']],
 ['Bristol Bears',102,'BRI',['Bristol','Bristol Rugby']],
 ['Union Bordeaux Bègles',202,'UBB',['Bordeaux','Bordeaux Begles','Union Bordeaux Begles','UBB']],
 ['Gloucester Rugby',104,'GLO',['Gloucester']],
 ['Racing 92',211,'R92',['Racing','Racing Métro 92']]
].map(([name,id,initials,aliases])=>({name,id,initials,aliases:[name,...aliases]}));
function normal(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function resolve(name){const n=normal(name);if(!n)return null;return clubs.find(c=>c.aliases.some(a=>normal(a)===n))||null}
function opponent(f){
 const home=resolve(f.home),away=resolve(f.away);
 if(home?.name==='Munster'&&f.away)return away||{name:f.away,initials:initials(f.away)};
 if(away?.name==='Munster'&&f.home)return home||{name:f.home,initials:initials(f.home)};
 const title=String(f.title||'');
 const sides=title.split(/\s+(?:v\.?|vs\.?|versus|@|at|–|—)\s+/i);
 if(sides.length===2){
  const [a,b]=sides.map(x=>x.trim());
  if(resolve(a)?.name==='Munster')return resolve(b)||{name:b,initials:initials(b)};
  if(resolve(b)?.name==='Munster')return resolve(a)||{name:a,initials:initials(a)};
 }
 const n=' '+normal(title)+' ';
 if(n.includes(' munster ')){
  const matches=clubs.filter(c=>c.name!=='Munster'&&c.aliases.some(a=>n.includes(' '+normal(a)+' ')));
  if(matches.length===1)return matches[0];
 }
 return {name:'Opposition',initials:'—'};
}
function initials(s){return String(s||'').trim().split(/\s+/).slice(0,3).map(w=>w.charAt(0).toUpperCase()).join('')||'—'}
function imageUrl(c){if(!c?.id)return null;return 'https://eu-cdn.rugbypass.com/images/team-images/logos/png/'+c.id+'.png?v='+([102,104].includes(c.id)?'1762927733':'1762927734')}
function badge(team,large=false){const c=typeof team==='string'?(resolve(team)||{name:team,initials:initials(team)}):team;
 const wrap=document.createElement('span');wrap.className='team-crest'+(large?' team-crest-large':'');wrap.title=c.name;wrap.setAttribute('role','img');wrap.setAttribute('aria-label',c.name+' crest');
 const fallback=document.createElement('span');fallback.className='crest-initials';fallback.textContent=c.initials;fallback.setAttribute('aria-hidden','true');wrap.append(fallback);
 const url=imageUrl(c);if(url){const img=document.createElement('img');img.alt='';img.width=large?72:48;img.height=large?72:48;img.decoding='async';img.referrerPolicy='no-referrer';img.hidden=true;img.addEventListener('load',()=>{img.hidden=false;fallback.hidden=true},{once:true});img.addEventListener('error',()=>{img.remove();fallback.hidden=false},{once:true});wrap.append(img);img.src=url}
 return wrap;
}
window.MunsterCrests={resolve,opponent,imageUrl,badge};
})();
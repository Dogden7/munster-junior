import {parseWomenPage} from './official-site.mjs';

const base='https://www.munsterrugby.ie';
const fixtures=base+'/fixture/list/185',results=base+'/fixture/result/185';
const challenge='https://celticrugbycomp.com/fixtures-results/';
// The official results listing currently omits the August championship.
// Keep each final score linked to Munster's own report.
const interpros=[
 ['08','13:30','Munster','Leinster',39,19,'take-the-spoils-in-interpro-opener'],
 ['15','13:30','Munster','Ulster',62,0,'hold-ulster-scoreless-in-virgin-media-park'],
 ['22','15:15','Connacht','Munster',12,47,'book-final-place-after-comprehensive-connacht-win'],
 ['29','15:30','Munster','Leinster',14,5,'excellent-munster-clinch-17th-interpro-title-after-buttimer-double']
].map(([day,time,home,away,h,a,slug],index)=>({
 date:'2026-08-'+day+'T'+time+':00.000Z',home,away,score:[h,a],venue:index<2?'Virgin Media Park':'Dexcom Stadium',
 competition:'Interpros · '+(index===3?'Final':'Round '+(index+1)),
 url:base+'/2026/08/'+day+'/report-'+(index===3?'':'munster-')+slug,report:true
}));
// Published league rounds, checked against the Celtic Challenge fixture list.
// Playoffs are excluded until opponents are confirmed.
const clovers=[
 ['2026-12-05','12:00','Clovers','Edinburgh Rugby','Dexcom Stadium',[39,12]],
 ['2026-12-12','12:00','Brython Thunder','Clovers','Parc y Scarlets',[7,35]],
 ['2026-12-20','15:00','Clovers','Wolfhounds','Virgin Media Park'],
 ['2027-01-09','12:00','Clovers','Brython Thunder','Virgin Media Park'],
 ['2027-01-16','12:00','Clovers','Glasgow Warriors','Dexcom Stadium'],
 ['2027-01-23','13:00','Edinburgh Rugby','Clovers','Hive Stadium'],
 ['2027-02-06','12:30','Glasgow Warriors','Clovers','Scotstoun Stadium'],
 ['2027-02-13','13:00','Gwalia Lightning','Clovers','CSE Ystrad Mynach'],
 ['2027-02-20','12:00','Clovers','Gwalia Lightning','Dexcom Stadium'],
 ['2027-02-28','13:00','Wolfhounds','Clovers',"Queen’s University Upper Malone, Belfast"]
].map(([day,time,home,away,venue,score],index)=>({
 date:day+'T'+time+':00.000Z',home,away,venue,score,timeKnown:true,competition:'Round '+(index+1),
 url:index===2?base+'/news/ticket-matchday-info-clovers-v-wolfhounds':challenge
}));
export const publishedWomen={fixtures,results,challenge,clovers,cloversChecked:'2026-12-17',munster:interpros,status:'published'};
export function womenLoader(fetchImpl){
 let cache,pending,until=0;
 async function read(url){
  const res=await fetchImpl(url,{headers:{Accept:'text/html'},signal:AbortSignal.timeout(9000)});
  if(res.status!==200)throw Error('Source unavailable');
  return parseWomenPage(await res.text(),url===results);
 }
 return async()=>{
  if(cache&&Date.now()<until)return cache;
  if(pending)return pending;
  pending=Promise.allSettled([read(fixtures),read(results)]).then(([next,past])=>{
   const previous=cache?.munster||[];
   const upcoming=next.value??previous.filter(f=>!f.score);
   const completed=past.value??previous.filter(f=>f.score);
   const matches=new Map();
   for(const game of [...upcoming,...interpros,...completed]){
    matches.set(game.date.slice(0,10),game);
   }
   cache={...publishedWomen,munster:[...matches.values()].sort((a,b)=>a.date.localeCompare(b.date)),
    status:next.value?'source':cache?.checkedAt?'saved':'unavailable',checkedAt:next.value?new Date().toISOString():cache?.checkedAt};
   until=Date.now()+300000;
   return cache;
  }).finally(()=>{pending=null});
  return pending;
 };
}

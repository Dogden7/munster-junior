// These are the two public match centre comparisons. Each operation is scoped
// to one match_id and returns just one side, with no fixture metadata.
const operations={
 Home:'85fbf002b26cc67da4b104635ef5bafa4baf957dd62ffc1a29d1d24e7c2be6ac',
 Away:'1ccb52a1604d9a5048940e723d0887fdb098487145185582b2c306b9ec8ab9ee'
};
const fields=[
 ['Possession','possession','percentPossession'],
 ['Territory','possession','percentTerritory'],
 ['Tries','scoring','tryScored'],
 ['Metres gained','attack','metresMade'],
 ['Clean breaks','attack','cleanBreak'],
 ['Defenders beaten','attack','defenderBeaten'],
 ['Offloads','attack','offload'],
 ['Tackles made','defence','totalSuccessfulTackles'],
 ['Tackles missed','defence','missedTackle'],
 ['Tackle success','defence','percentTackleMade'],
 ['Turnovers won','defence','turnoverWon'],
 ['Penalties conceded','discipline','penaltyConceded'],
 ['Yellow cards','discipline','yellowCard'],
 ['Red cards','discipline','redCard'],
 ['Lineouts won','lineout','lineoutThrowsWon'],
 ['Lineouts lost','lineout','lineoutThrowsLost'],
 ['Lineout steals','lineout','lineoutSteals'],
 ['Scrums won','scrum','scrumsWon'],
 ['Scrums lost','scrum','scrumsLost'],
 ['Kicks in play','kicking','kicksInPlay'],
 ['Kicking metres','kicking','kickMetres']
];

export function comparisons(game,home,away){
 if(!game||(!game.live&&!game.final)||!Number.isInteger(game.homeScore)||!Number.isInteger(game.awayScore)||
    home?.scoring?.points!==game.homeScore||away?.scoring?.points!==game.awayScore)return [];
 const rows=[];
 for(const [label,group,key] of fields){
  const pair=[home[group]?.[key],away[group]?.[key]],pct=key.startsWith('percent');
  if(!pair.every(n=>Number.isFinite(n)&&n>=0&&(pct?n<=100:Number.isInteger(n)&&n<=10000)))continue;
  if(group==='possession'&&Math.abs(pair[0]+pair[1]-100)>1)continue;
  const [left,right]=pair.map(n=>pct?Math.round(n)+'%':String(n));
  rows.push({label,home:left,away:right});
 }
 return rows.some(r=>parseFloat(r.home)>0||parseFloat(r.away)>0)?rows:[];
}

export function createURCStats({rounds,now=Date.now,fetchImpl=fetch}){
 const cache=new Map(),pending=new Map();
 async function side(id,which,live){
  const query=new URLSearchParams({
   operationName:'Get'+which+'TeamStatsQuery',
   variables:JSON.stringify({match_id:Number(id)}),
   extensions:JSON.stringify({persistedQuery:{version:1,sha256Hash:operations[which]}})
  });
  const response=await fetchImpl('https://www.unitedrugby.com/graphql?'+query,{
   headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5500)
  });
  const age=Number(response.headers.get('age')||0);
  if(!response.ok||!Number.isFinite(age)||age<0||age>(live?120:86400))throw Error('Unavailable comparison');
  const body=await response.json(),matches=body?.data?.matchstats;
  if(body?.errors?.length||!Array.isArray(matches)||matches.length!==1)throw Error('Unexpected stats');
  return {stats:matches[0]?.stats_data?.[which.toLowerCase()+'Team']?.teamStats,age};
 }
 return async id=>{
  // Restrict upstream requests to the same current or recent matches on the scoreboard.
  const list=await rounds();
  const g=list&&[...list.games,...list.history].find(x=>x.id===id);
  if(!g||!(g.live||g.final))return null;
  const key=[id,g.date,g.home,g.away,g.homeScore,g.awayScore,g.status].join('|');
  const prior=cache.get(key);
  if(prior?.until>now())return prior.value;
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
   let value=null;
   try{
    const [a,b]=await Promise.all(['Home','Away'].map(s=>side(id,s,g.live)));
    const stats=comparisons(g,a.stats,b.stats);
    if(stats.length)value={id,competition:'urc',date:g.date,home:g.home,away:g.away,homeScore:g.homeScore,awayScore:g.awayScore,
     source:'URC',status:'source',final:g.final,checkedAt:new Date(now()-Math.max(a.age,b.age)*1000).toISOString(),stats};
   }catch{}
   if(!value&&prior?.value)value={...prior.value,status:'saved'};
   cache.set(key,{value,until:now()+(value?.status==='source'&&g.final?3600000:45000)});
   while(cache.size>80)cache.delete(cache.keys().next().value);
   return value;
  })().finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
 };
}

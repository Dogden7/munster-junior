(()=>{
'use strict';
const club=name=>window.MunsterCrests?.resolve(name)?.name||name;
const points=new Map([['Try',5],['Penalty try',7],['Conversion',2],['Penalty goal',3],['Drop goal',3],['Yellow card',0],['Red card',0]]);
const scored=g=>[g.homeScore,g.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0);
const fresh=(g,now)=>g.feedStatus==='source'&&now-Date.parse(g.asOf)>=-60000&&now-Date.parse(g.asOf)<=180000;
const gameKey=g=>[g.competition,g.date?.slice(0,10),club(g.home),club(g.away)].join('|');

// Only provide a running score when the complete sequence reconciles with the
// scoreboard. Incomplete event feeds still supply useful named plays.
function timeline(game,events){
 const home=club(game.home),away=club(game.away),seen=new Set(),rows=[];
 for(const e of events||[]){
  const team=club(e.team),side=team===home?'home':team===away?'away':null;
  const value=points.get(e.type);
  if(!side||!e.id||seen.has(String(e.id))||e.side&&side!==e.side||value===undefined||
     e.points!=null&&value!==e.points||!Number.isInteger(e.minute)||e.minute<0||e.minute>130)continue;
  seen.add(String(e.id));
  rows.push({...e,team,side,points:value});
 }
 const total={home:0,away:0};
 for(const row of rows.sort((a,b)=>a.minute-b.minute)){
  total[row.side]+=row.points;
  row.score=total.home+'–'+total.away;
 }
 const matches=scored(game)&&total.home===game.homeScore&&total.away===game.awayScore;
 if(!matches)for(const row of rows)delete row.score;
 return {rows,matches};
}

// A scoreboard observation is never presented as a try, penalty or card.
// Keep the observed sequence in this tab only, including any corrections.
const observations=new Map();
function observe(game,now=Date.now()){
 if(!game?.date||!game.home||!game.away)return [];
 const key=gameKey(game),rows=observations.get(key)||[];
 if(!scored(game)||!fresh(game,now)||!game.live&&!(game.final&&rows.length))return rows;
 const prior=rows.at(-1),score=game.homeScore+'–'+game.awayScore;
 if(prior&&(Date.parse(game.asOf)<=Date.parse(prior.at)||prior.score===score&&prior.status===game.status))return rows;
 const type=game.final?'Full time':game.status==='HT'?'Half time':!prior?'First score check':
  prior.score!==score?'Score update':game.status==='2H'?'Second half':'Match update';
 rows.push({type,at:game.asOf,status:game.status,score,source:game.source});
 if(rows.length>80)rows.shift();
 observations.set(key,rows);
 if(observations.size>32)observations.delete(observations.keys().next().value);
 return rows;
}

// Snapshot played counts before kick-off. A standings refresh can already
// include the match, so adding its points again would overstate the total.
const baselines=new Map();
function project(comp,table,games,now=Date.now()){
 const maxGames=comp==='urc'?18:4;
 if(!table?.rows?.length)return null;
 const rows=table.rows.map(r=>({...r,original:r.position})),index=new Map(rows.map(r=>[club(r.team),r]));
 const current=table.status==='source'&&now-Date.parse(table.checkedAt)>=-60000&&now-Date.parse(table.checkedAt)<600000;
 const used=new Set(),fixtures=[];
 let eligible=current;
 for(const g of games){
  if(g.competition!==comp||!g.live||g.final||!fresh(g,now)||!scored(g)||Date.parse(g.date)>now+60000||
     !['1H','2H','LIVE','HT'].includes(g.status))continue;
  const home=index.get(club(g.home)),away=index.get(club(g.away));
  if(!home||!away||home===away||home.played>=maxGames||away.played>=maxGames)continue;
  const round=Number(g.round);
  if(round>maxGames||g.round&&!(round>=1))continue;
  if(used.has(home)||used.has(away))return null;
  used.add(home);used.add(away);
  const old=baselines.get(comp);
  const before=Date.parse(table.checkedAt)<Date.parse(g.date)?table:old;
  const verified=before?.season===table.season&&Date.parse(before?.checkedAt)<Date.parse(g.date)&&
   now-Date.parse(before.checkedAt)<86400000&&[home,away].every(r=>before.rows.find(b=>club(b.team)===club(r.team))?.played===r.played);
  if(!verified&&!(Number.isInteger(round)&&home.played===round-1&&away.played===round-1))eligible=false;
  const delta=g.homeScore-g.awayScore;
  for(const [team,margin] of [[home,delta],[away,-delta]]){
   const bonus=margin<0&&margin>=-7?1:0;
   team.gain=(margin>0?4:margin===0?2:0)+bonus;
   team.points+=team.gain;
   team.bp+=bonus;
   team.played++;
   team[margin>0?'won':margin===0?'drawn':'lost']++;
   team.pd+=margin;
  }
  fixtures.push({game:g,home,away});
 }
 if(!fixtures.length){
  if(current&&!games.some(g=>g.competition===comp&&g.live))baselines.set(comp,table);
  return null;
 }
 if(rows.some(r=>![r.won,r.drawn,r.lost,r.bp,r.points,r.pd,r.played].every(Number.isInteger)||
    r.played!==r.won+r.drawn+r.lost||r.points!==4*r.won+2*r.drawn+r.bp))eligible=false;
 const compare=(a,b)=>b.points-a.points||(comp==='urc'?b.won-a.won:0)||b.pd-a.pd;
 rows.sort((a,b)=>compare(a,b)||a.original-b.original);
 rows.forEach((row,i)=>{
  const tied=i>0&&!compare(row,rows[i-1]);
  row.position=tied?rows[i-1].position:i+1;
  row.tied=tied||i<rows.length-1&&!compare(row,rows[i+1]);
 });
 return {fixtures,rows:eligible?rows:null};
}
window.HubPlay={timeline,observe,project};
})();

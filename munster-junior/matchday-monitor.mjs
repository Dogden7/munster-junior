import {seasonRows} from './season-calendar.mjs';
import {fixturePair} from './espn-rugby.mjs';

const minute=60000;
const active=(r,now)=>r.timeKnown&&now>=Date.parse(r.date)-45*minute&&now<=Date.parse(r.date)+165*minute;

export function assessMatchday(schedule,feed,now=Date.now()){
 const candidates=(feed?.games||[]).filter(g=>g.isMunster);
 const expected=schedule.find(f=>active(f,now)&&!['CANC','POST'].includes(f.status));
 const row=candidates.find(g=>g.live||active(g,now)&&(!expected||
  g.competition===expected.competition&&fixturePair(g)===fixturePair(expected)));
 if(!row&&!expected)return {state:'idle'};
 const age=now-Date.parse(row?.asOf||feed?.checkedAt);
 const fresh=row?.feedStatus==='source'&&age>=-minute&&age<=3*minute;
 const delta=now-Date.parse((row||expected).date);
 const terminal=row?.final||['CANC','POST','ABD'].includes(row?.status);
 if(terminal)return {state:'finished'};
 if(!row?.live&&delta<5*minute)return {state:'scheduled'};
 if(!fresh||!row.live||!Number.isInteger(row.homeScore)||!Number.isInteger(row.awayScore))
  return {state:'delayed',reason:!row?'missing':!fresh?'stale':'unconfirmed'};
 return {state:'tracking'};
}

// Timers run independently of subscriptions and page views while the web
// service is running. Use the same cached loaders as the public scoreboard.
export function createMatchdayMonitor({loadSenior,loadLive,now=Date.now,report=console.warn}){
 let schedule=seasonRows(),nextSchedule=0,pending,last;
 function observe(feed){
  const check=assessMatchday(schedule,feed,now());
  if(check.state!==last?.state&&(check.state==='delayed'||last?.state==='delayed'))
   report('Munster match coverage',check.state,check.reason||'');
  last={...check,checkedAt:new Date(now()).toISOString()};
  return last;
 }
 async function check(){
  if(now()>=nextSchedule){
   nextSchedule=now()+15*minute;
   try{schedule=seasonRows(await loadSenior())}catch{nextSchedule=now()+minute}
  }
  if(!schedule.some(row=>active(row,now()))&&last?.state!=='tracking')return observe(null);
  try{return observe(await loadLive())}catch{return observe(null)}
 }
 function tick(){
  if(!pending)pending=check().finally(()=>{pending=null});
  return pending;
 }
 function start(server){
  const run=()=>tick().catch(()=>report('Match monitor unavailable'));
  server.once('listening',run);
  const timer=setInterval(run,minute);
  timer.unref();
  server.once('close',()=>clearInterval(timer));
 }
 return {observe,start,tick,status:()=>last||{state:'starting'}};
}

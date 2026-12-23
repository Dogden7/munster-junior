import {createHash} from 'node:crypto';
import {snapshot} from './senior-snapshot.mjs';
import {savedEurope} from './senior.mjs';
import {fixturePair} from './espn-rugby.mjs';
import {stamp,daystamp,fold,escapeText} from './calendar.mjs';

const names={urc:'United Rugby Championship',europe:'Champions Cup'};
const published=[...snapshot.results,...snapshot.schedule,...savedEurope.map(f=>({...f,timeKnown:true}))];
const season=date=>{
 const d=new Date(date);
 return d.getUTCFullYear()-(d.getUTCMonth()<7?1:0);
};
const identity=f=>[season(f.originalDate||f.date),f.competition,fixturePair(f)].join('|');

// Use the published pairing as the identity of a rescheduled fixture. A
// knockout rematch can have the same home/away sides, so keep distinct legs.
export function seasonRows(feeds={},games=[]){
 const rows=new Map();
 function add(f){
  const pair=fixturePair(f);
  if(!pair.split('|').includes('munster')||!Number.isFinite(Date.parse(f.date))||
   !Object.hasOwn(names,f.competition))return;
  const group=identity(f),date=f.originalDate||f.date;
  const candidates=[...rows.values()].filter(r=>r.group===group&&
    (r.id&&r.id===f.id||Math.abs(Date.parse(date)-Date.parse(r.originalDate))<=45*86400000));
  const previous=candidates.length===1?candidates[0]:null;
  const originalDate=previous?.originalDate||date;
  const slot=previous?.slot||group+'|'+originalDate.slice(0,10);
  const title=f.home&&f.away?f.home+' v '+f.away:f.title;
  rows.set(slot,{...previous,...f,slot,group,originalDate,title,venue:f.venue||previous?.venue||''});
 }
 for(const f of published)add(f);
 for(const competition of Object.keys(names)){
  for(const f of feeds[competition]?.items||[])add({...f,competition});
 }
 for(const f of games)if(f.feedStatus==='source'&&f.isMunster)add(f);
 return [...rows.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
}

export function seasonCalendar(rows,now=new Date()){
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Munster Rugby Supporter Hub//Fixtures//EN',
  'CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Munster Rugby fixtures',
  'REFRESH-INTERVAL;VALUE=DURATION:PT6H','X-PUBLISHED-TTL:PT6H'];
 for(const row of rows){
  const start=new Date(row.date),allDay=!row.timeKnown;
  const end=new Date(start.getTime()+(allDay?86400000:7200000));
  const uid=createHash('sha256').update(row.slot).digest('hex').slice(0,32)+'@munster-rugby-hub';
  const cancelled=['POST','CANC','ABD'].includes(row.status);
  const suffix=cancelled?(row.status==='POST'?' (postponed)':' (cancelled)'):allDay?' (kick-off TBC)':'';
  lines.push('BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp(now),
   'SUMMARY:'+escapeText(row.title+suffix),'LOCATION:'+escapeText(row.venue),
   'DESCRIPTION:'+escapeText(names[row.competition]+' · Check the official match centre before travelling.'),
   'STATUS:'+(cancelled?'CANCELLED':allDay?'TENTATIVE':'CONFIRMED'),
   allDay?'DTSTART;VALUE=DATE:'+daystamp(start):'DTSTART:'+stamp(start),
   allDay?'DTEND;VALUE=DATE:'+daystamp(end):'DTEND:'+stamp(end),'END:VEVENT');
 }
 return [...lines,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}

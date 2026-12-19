(()=>{
'use strict';
const interrupted=new Set(['POST','CANC','ABD','INTR']);
const hasScore=f=>Number.isInteger(f?.homeScore)&&f.homeScore>=0&&Number.isInteger(f?.awayScore)&&f.awayScore>=0;
const final=f=>!!f&&hasScore(f)&&(f.provider?f.final===true:f.final!==false)&&!interrupted.has(f.status);
const changed=f=>!!f&&f.provider===true&&interrupted.has(f.status);
const time=f=>{const n=Date.parse(f?.asOf||'');return Number.isFinite(n)?n:-Infinity};
const fresh=f=>f?.feedStatus==='source';
const compare=(a,b)=>{const x=time(a),y=time(b);return x>y?1:x<y?-1:Number(fresh(a))-Number(fresh(b))};
function merge(old,next){
 if(!next)return old;if(!old)return {...next,final:final(next)};
 const of=final(old),nf=final(next),oc=changed(old),nc=changed(next),cmp=compare(next,old);
 if(old.live&&next.status==='NS')return old;
 // A fixture calendar or missing score must not undo a recorded result.
 // A newer explicit provider status may correct a previously reported result.
 if(of&&!nf&&!(nc&&cmp>=0&&(fresh(next)||Number.isFinite(time(next))&&time(next)>time(old))))return old;
 if(oc&&!nf&&!nc&&!(next.provider&&fresh(next)&&cmp>=0))return old;
 if((of&&nf||oc&&nc||oc&&nf)&&cmp<0)return old;
 if(nc&&cmp<0&&(of||oc))return old;
 if(!of&&!nf&&!oc&&!nc&&old.provider&&!next.provider)return old;
 // A calendar checked later can still lag an in-play observation.
 if(!of&&!nf&&old.provider&&next.provider&&cmp<0&&!(old.status==='NS'&&next.live))return old;
 return {...old,...next,venue:next.venue||old.venue||'',provider:!!next.provider,scheduleObservation:next.scheduleObservation===true,final:nf,
 ...(nc&&!hasScore(next)?{homeScore:null,awayScore:null}:{})};
}
function upcoming(f,now=Date.now()){return !!f&&!final(f)&&!changed(f)&&!f.live&&Date.parse(f.date)>now}
function label(f){return final(f)?'Full time':({POST:'Postponed',CANC:'Cancelled',ABD:'Abandoned',INTR:'Interrupted'})[f?.status]||''}

function persistable(f){return !!f&&f.provider===true&&(final(f)||changed(f)||f.status==='NS')&&['urc','europe'].includes(f.competition)&&typeof f.title==='string'&&typeof f.home==='string'&&typeof f.away==='string'&&Number.isFinite(Date.parse(f.date))&&Number.isFinite(Date.parse(f.asOf))}
function stableId(f){return f?.provider&&f.id!=null&&f.source?String(f.source)+'|'+f.competition+'|'+String(f.id):null}
function restore(rows,limit=200){if(!Array.isArray(rows))return [];return rows.filter(persistable).sort((a,b)=>time(b)-time(a)).slice(0,limit).map(f=>({...f,feedStatus:'saved',live:false}))}
function durable(rows,limit=200){return restore(Array.from(rows),limit)}


function reconciledFinals(rows,resolve,identity){
 const all=new Map();
 for(const r of rows||[]){
  if(!r||!r.home||!r.away||!Number.isFinite(Date.parse(r.date)))continue;
  const observed=resolve(r)||r,chosen=merge(r,observed),id=identity(chosen);
  all.set(id,merge(all.get(id),chosen));
 }
 return [...all.values()].filter(final);
}

window.HubMatchRecords={merge,final,changed,upcoming,label,persistable,stableId,restore,durable,reconciledFinals};
})();
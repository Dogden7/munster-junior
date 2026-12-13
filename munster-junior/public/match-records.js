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
 // A fixture calendar or missing score must not undo a recorded result.
 // A newer explicit provider status may correct a previously reported result.
 if(of&&!nf&&!(nc&&fresh(next)&&cmp>=0))return old;
 if(oc&&!nf&&!nc&&!(next.provider&&fresh(next)&&cmp>=0))return old;
 if((of&&nf||oc&&nc||oc&&nf)&&cmp<0)return old;
 if(nc&&cmp<0&&(of||oc))return old;
 if(!of&&!nf&&!oc&&!nc&&old.provider&&!next.provider)return old;
 if(!of&&!nf&&old.provider&&next.provider&&cmp<0)return old;
 return {...old,...next,venue:next.venue||old.venue||'',provider:!!next.provider,final:nf,
 ...(nc&&!hasScore(next)?{homeScore:null,awayScore:null}:{})};
}
function upcoming(f,now=Date.now()){return !!f&&!final(f)&&!changed(f)&&!f.live&&Date.parse(f.date)>now}
function label(f){return final(f)?'Full time':({POST:'Postponed',CANC:'Cancelled',ABD:'Abandoned',INTR:'Interrupted'})[f?.status]||''}
window.HubMatchRecords={merge,final,changed,upcoming,label};
})();
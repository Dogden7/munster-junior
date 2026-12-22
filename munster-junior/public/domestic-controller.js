(()=>{
'use strict';
const divisions=window.MJ_DIVISIONS;
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const key=(name,id)=>'mj-'+name+'-division-'+id;
const validData=(value,id)=>value&&value.source===divisions[id].source&&(!value.division||value.division===id)&&Array.isArray(value.matches)&&Array.isArray(value.table)&&value.checkedAt;
let division=read('mj-division','1'),version=0;
if(!Object.hasOwn(divisions,division))division='1';
const state={division,data:null,club:'',loading:false,sheets:{},openSheets:new Set(),sheetLoading:new Set(),sheetErrors:{}};
const requests=new Map();
function emit(){
 state.label=state.loading?'Checking competition…':state.data?.stale?'Live connection unavailable. Showing saved results.':state.data?'Source checked · '+new Date(state.data.checkedAt).toLocaleString('en-IE',{timeZone:'Europe/Dublin'}):'No saved data for this league. Reconnect and refresh.';
 window.HubDomesticState={...state};
 document.querySelector('#division').value=state.division;
 document.dispatchEvent(new CustomEvent('hub-domestic-update',{detail:window.HubDomesticState}));
}
function restore(id){
 const cached=read(key('data',id),null)||(id==='1'?read('mj-data',null):null);
 const snapshot=window.MJ_SNAPSHOTS?.[id];
 state.data=validData(cached,id)?{...cached,stale:true}:validData(snapshot,id)?{...snapshot,stale:true}:null;
 state.club=read(key('club',id),id==='1'?read('mj-club',''):'');
 state.sheets=read(key('teamsheets',id),{});
 if(!state.sheets||typeof state.sheets!=='object'||Array.isArray(state.sheets))state.sheets={};
 for(const [fixture,sheet] of Object.entries(state.sheets))state.sheets[fixture]={...sheet,stale:true};
 state.openSheets=new Set();state.sheetLoading=new Set();state.sheetErrors={};
}
async function loadSheet(id){
 const selected=state.division,requestKey=selected+':'+id;
 if(requests.has(requestKey))return requests.get(requestKey);
 if(!/^\d{1,12}$/.test(String(id))||!state.data?.matches.some(match=>String(match.fixtureId)===String(id)))return;
 state.sheetLoading.add(id);delete state.sheetErrors[id];emit();
 const request=(async()=>{
  try{
   const response=await fetch('/api/teamsheet?'+new URLSearchParams({division:selected,id}),{signal:AbortSignal.timeout(25000)});
   if(!response.ok)throw Error('Unavailable');
   const sheet=await response.json();
   if(sheet.division!==selected||String(sheet.fixtureId)!==String(id)||!Array.isArray(sheet.home)||!Array.isArray(sheet.away))throw Error('Invalid sheet');
   if(state.division!==selected)return;
   state.sheets[id]=sheet;
   if(!sheet.stale)save(key('teamsheets',selected),state.sheets);
  }catch{
   if(state.division!==selected)return;
   if(state.sheets[id])state.sheets[id]={...state.sheets[id],stale:true};
   else state.sheetErrors[id]='Unable to load team sheet. Close and reopen to retry.';
  }finally{
   requests.delete(requestKey);
   if(state.division===selected){state.sheetLoading.delete(id);emit()}
  }
 })();requests.set(requestKey,request);return request;
}
async function refresh(){
 const selected=state.division,current=++version;
 state.loading=true;emit();
 try{
  const response=await fetch('/api/league?division='+encodeURIComponent(selected),{signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw Error('Unavailable');
  const next=await response.json();
  if(current!==version)return;
  if(!validData(next,selected)||next.division!==selected)throw Error('Invalid competition');
  state.data=next;
  if(!next.stale)save(key('data',selected),next);
 }catch{
  if(current!==version)return;
  if(state.data)state.data={...state.data,stale:true};
 }finally{
  if(current===version){state.loading=false;emit();for(const id of state.openSheets)loadSheet(id)}
 }
}
function chooseDivision(id){
 if(!Object.hasOwn(divisions,id))return;
 version++;state.division=id;state.loading=false;save('mj-division',id);restore(id);emit();refresh();
}
document.querySelector('#division').onchange=event=>chooseDivision(event.target.value);
document.querySelector('#club').onchange=event=>{state.club=event.target.value;save(key('club',state.division),state.club);emit()};
document.querySelector('#refresh').addEventListener('click',refresh);
document.querySelector('#domestic-refresh')?.addEventListener('click',refresh);
document.addEventListener('hub-domestic-sheet-toggle',event=>{
 const {division,id,open}=event.detail;
 if(division!==state.division)return;
 if(open){if(state.openSheets.has(id))return;state.openSheets.add(id);loadSheet(id)}else state.openSheets.delete(id);
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 const selected=read('mj-division',state.division);
 if(selected!==state.division&&Object.hasOwn(divisions,selected))chooseDivision(selected);
 else refresh();
});
setInterval(()=>{if(!document.hidden)refresh()},300000);
window.HubDomesticController={refresh,chooseDivision,loadSheet};
restore(division);emit();refresh();
})();

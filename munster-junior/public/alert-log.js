// Shared by the Hub and its service worker. Keep the inbox independent of
// the app-shell cache so installing an update doesn't remove past alerts.
(()=>{
 'use strict';
 const limit=30;
 function transaction(store,mode,work){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open('munster-hub-alerts',1);
   open.onupgradeneeded=()=>{
    open.result.createObjectStore('inbox',{autoIncrement:true});
    open.result.createObjectStore('settings');
   };
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction(store,mode);
    const result=work(tx.objectStore(store));
    tx.oncomplete=()=>{db.close();resolve(result?.result)};
    tx.onabort=()=>{db.close();reject(tx.error)};
   };
  });
 }
 async function record(alert){
  const row={title:String(alert.title||'Munster Rugby').slice(0,120),body:String(alert.body||'').slice(0,300),
   link:/^#match\?id=/.test(alert.link)?String(alert.link).slice(0,250):'#notifications',
   kind:String(alert.kind||'').slice(0,20),received:Date.now()};
  await transaction('inbox','readwrite',store=>{
   store.add(row);
   const keys=store.getAllKeys();
   keys.onsuccess=()=>{for(const key of keys.result.slice(0,-limit))store.delete(key)};
  });
  if(self.clients){
   const views=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const view of views)view.postMessage({type:'hub-alert-received'});
  }
 }
 self.HubAlertLog={
  record,
  list:async()=>(await transaction('inbox','readonly',s=>s.getAll())).reverse(),
  clear:()=>transaction('inbox','readwrite',s=>s.clear()),
  setHideScores:value=>transaction('settings','readwrite',s=>s.put(!!value,'hideScores')),
  hideScores:async()=>!!await transaction('settings','readonly',s=>s.get('hideScores')).catch(()=>false)
 };
})();

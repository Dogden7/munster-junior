if(typeof importScripts==='function')importScripts('./alert-log.js?v=71');
const CACHE='munster-junior-v71-hub';
const BASE=new URL('./',self.location.href);
const SHELL=['./play.js?v=71','./play.css?v=71','./follow.js?v=71','./follow.css?v=71','./alert-log.js?v=71','./supporter.js?v=71','./supporter.css?v=71','./support.js?v=71','./support.css?v=71','./notifications.css?v=71','./notifications.js?v=71','./women.js?v=59','./match-notes.js?v=67','./matchday.css?v=66','./display.woff2','./inter.woff2','./domestic-lite.js?v=66','./domestic-controller.js?v=55','./domestic.css?v=57','./','./domestic','./published-team-data.js?v=62','./team-data.js?v=71','./match-insights.js?v=71','./match-records.js?v=64','./hub.js?v=71','./crests.js?v=64','./senior.js?v=71','./season.js?v=71','./score-freshness.js?v=64','./live.js?v=71','./media.js?v=62','./domestic-hub.js?v=56','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'].map(p=>new URL(p,BASE).href);
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('munster-junior-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==BASE.origin||url.pathname===new URL('match.ics',BASE).pathname)return;
 if(url.pathname===new URL('api/league',BASE).pathname){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{
    const response=await fetch(event.request);
    if(!response.ok)throw Error('Source unavailable');
    const data=await response.clone().json();
    if(!Array.isArray(data.matches)||!Array.isArray(data.table))throw Error('Invalid league data');
    if(!data.stale)try{await cache.put(event.request,response.clone())}catch{}
    return response;
   }catch{
    const saved=await cache.match(event.request);
    if(!saved)return new Response(JSON.stringify({error:'Offline. No cached league update available.'}),{status:503,headers:{'Content-Type':'application/json'}});
    const data=await saved.json();
    return new Response(JSON.stringify({...data,stale:true,message:'Offline. Showing the last saved update.'}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
   }
  })());return;
 }
 if(event.request.mode==='navigate'&&url.pathname.startsWith(BASE.pathname)){
  // Cache only known app routes; query strings and fragments are not separate app shells.
  const path=url.pathname.slice(BASE.pathname.length);
  const known=['','hub.html','domestic','index.html'].includes(path);
  if(!known)return;
  const canonical=new URL(path==='domestic'||path==='index.html'?'domestic':'./',BASE).href;
  // Give returning supporters the cached interface during a slow host start.
  // Keep the request running so the next visit gets the refreshed page.
  const online=(async()=>{
   let network;
   try{network=await fetch(event.request)}catch{}
   if(network?.ok){
    try{const cache=await caches.open(CACHE);await cache.put(canonical,network.clone())}catch{}
   }
   return network;
  })();
  event.waitUntil(online.then(()=>{}));
  event.respondWith((async()=>{
   let timer;
   const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1800)});
   let network=await Promise.race([online,deadline]);
   clearTimeout(timer);
   if(network?.ok)return network;
   try{const saved=await caches.match(canonical);if(saved)return saved}catch{}
   if(!network)network=await online;
   if(network?.ok)return network;
   // An HTTP response from a waking host is more informative than a false offline claim.
   if(network&&network.status<500)return network;
   return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Munster Rugby Hub — reconnect</title><style>body{font:16px system-ui,sans-serif;background:#f5f5f5;color:#222;margin:0;padding:24px}main{max-width:420px;margin:12vh auto;background:white;border-radius:16px;padding:24px}h1{color:#a6192e;font-size:24px}a{display:block;background:#a6192e;color:white;padding:14px;border-radius:9px;text-align:center;text-decoration:none;font-weight:700}</style><main><h1>Munster Rugby Hub</h1><p>The server may be starting up, or your connection may be temporarily unavailable.</p><p>Try again to reconnect. Your preferences are still on this device.</p><a href="'+canonical+'">Retry connection</a></main></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  })());return;
 }
 if(SHELL.includes(url.href))event.respondWith((async()=>{try{const saved=await caches.match(event.request);if(saved)return saved}catch{}return fetch(event.request)})());
});

self.addEventListener('push',event=>{
 let payload={};
 try{payload=event.data.json()||{}}catch{}
 const link=typeof payload.link==='string'&&/^#(?:match\?id=|notifications$)/.test(payload.link)?payload.link:'#home';
 event.waitUntil((async()=>{
  const log=self.HubAlertLog;
  if(log&&['scores','half','full'].includes(payload.kind)&&await log.hideScores().catch(()=>false)){
   payload.body='Open the Hub when you’re ready.';
  }
  await Promise.all([
   log?.record({...payload,link}).catch(()=>{}),
   self.registration.showNotification(payload.title||'Munster Supporter Hub',{
    body:payload.body||'Open the app for match updates.',
    icon:'/icons/icon-192.png',data:{link}
   })
  ]);
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const link=event.notification.data?.link;
 const url=new URL(typeof link==='string'&&link.startsWith('#')?link:'#home',BASE);
 event.waitUntil((async()=>{
  const views=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const view=views.find(c=>new URL(c.url).pathname===url.pathname);
  if(view){
   try{await view.navigate(url.href);return await view.focus()}catch{}
  }
  return self.clients.openWindow(url.href);
 })());
});

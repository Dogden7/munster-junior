const CACHE='munster-junior-v61-hub';
const BASE=new URL('./',self.location.href);
const SHELL=['./notifications.css?v=61','./notifications.js?v=61','./women.js?v=59','./match-notes.js?v=59','./matchday.css?v=60','./display.woff2','./inter.woff2','./domestic-data.js?v=55','./domestic-controller.js?v=55','./domestic.css?v=57','./','./domestic','./published-team-data.js?v=59','./team-data.js?v=59','./match-insights.js?v=59','./match-records.js?v=55','./hub.js?v=61','./crests.js?v=23','./senior.js?v=60','./season.js?v=59','./score-freshness.js?v=55','./live.js?v=60','./media.js?v=55','./domestic-hub.js?v=56','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'].map(p=>new URL(p,BASE).href);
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
    if(!data.stale)await cache.put(event.request,response.clone());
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
  event.respondWith((async()=>{
   let network;
   try{network=await fetch(event.request)}catch{}
   if(network?.ok){
    // A storage failure (e.g. Safari quota or eviction) must not hide a successful network response.
    try{const cache=await caches.open(CACHE);await cache.put(canonical,network.clone())}catch{}
    return network;
   }
   try{const saved=await caches.match(canonical);if(saved)return saved}catch{}
   // An HTTP response from a waking host is more informative than a false offline claim.
   if(network&&network.status<500)return network;
   return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Munster Rugby Hub — reconnect</title><style>body{font:16px system-ui,sans-serif;background:#f5f5f5;color:#222;margin:0;padding:24px}main{max-width:420px;margin:12vh auto;background:white;border-radius:16px;padding:24px}h1{color:#a6192e;font-size:24px}a{display:block;background:#a6192e;color:white;padding:14px;border-radius:9px;text-align:center;text-decoration:none;font-weight:700}</style><main><h1>Munster Rugby Hub</h1><p>The server may be starting up, or your connection may be temporarily unavailable.</p><p>Try again to reconnect. Your saved matches and preferences have not been cleared.</p><a href="'+canonical+'">Retry connection</a></main></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  })());return;
 }
 if(SHELL.includes(url.href))event.respondWith((async()=>{try{const saved=await caches.match(event.request);if(saved)return saved}catch{}return fetch(event.request)})());
});

self.addEventListener('push',event=>{
 let payload={};
 try{payload=event.data.json()||{}}catch{}
 const link=typeof payload.link==='string'&&/^#(?:match\?id=|notifications$)/.test(payload.link)?payload.link:'#home';
 event.waitUntil(self.registration.showNotification(payload.title||'Munster Supporter Hub',{
  body:payload.body||'Open the app for match updates.',
  icon:'/icons/icon-192.png',data:{link}
 }));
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

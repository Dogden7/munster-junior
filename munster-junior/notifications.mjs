import {createCipheriv,createDecipheriv,createECDH,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {createClient} from 'redis';
import webpush from 'web-push';

const preferences=['teams','prematch','kickoff','scores','cards','half','full'];
const devices='hub:push:v1:devices';
const hash=s=>createHash('sha256').update(s).digest('hex');
const recent=(at,now,age)=>Number.isFinite(Date.parse(at))&&now-Date.parse(at)>=-60000&&now-Date.parse(at)<=age;
const matchLink=f=>{
 const opponent=/^Munster( Rugby)?$/i.test(f.home)?f.away:f.home;
 return '#match?'+new URLSearchParams({id:[f.competition,f.date.slice(0,10),opponent].join('|')});
};

// Only browser-operated Web Push endpoints. Never accept arbitrary destinations or payloads.
export function validSubscription(s){
 try{
  if(typeof s?.endpoint!=='string'||s.endpoint.length>1600)return false;
  const u=new URL(s.endpoint);
  const known=['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].includes(u.hostname)
    ||/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname);
  if(u.href!==s.endpoint||!known||u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname.length<2)return false;
  if(u.hostname==='fcm.googleapis.com'&&!/^\/(?:fcm\/send|wp)\//.test(u.pathname))return false;
  const {p256dh,auth}=s.keys;
  if(typeof p256dh!=='string'||typeof auth!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth))return false;
  const curve=createECDH('prime256v1');
  curve.generateKeys();
  curve.computeSecret(Buffer.from(p256dh,'base64url'));
  return true;
 }catch{return false}
}

// Record a baseline on first observation so subscribing mid-game never replays old scores.
export function matchChanges(old,game,events){
 const {home,away,homeScore,awayScore,status,minute}=game;
 const scored=Number.isInteger(homeScore)&&Number.isInteger(awayScore);
 const score=scored?home+' '+homeScore+'–'+awayScore+' '+away:home+' v '+away;
 const link=matchLink(game),alerts=[];
 const add=(kind,title,body)=>alerts.push({kind,title,body,link});
 const next={status,started:!!(old?.started||game.live),half:!!(old?.half||status==='HT'),final:!!game.final,
  score:scored?score:old?.score,points:scored?[homeScore,awayScore]:old?.points,cards:old?.cards};
 if(old?.final)return {next:old,alerts};
 if(old){
  if(game.final&&scored)add('full','Full time',score);
  else if(game.live){
   if(!old.started&&old.status==='NS')add('kickoff','Kick-off',home+' v '+away);
   if(status==='HT'&&!old.half)add('half','Half-time',score);
   else if(scored&&(old.points?homeScore!==old.points[0]||awayScore!==old.points[1]:score!==old.score)&&(old.score||homeScore+awayScore>0)){
    add('scores','Score update'+(minute!=null?' · '+minute+'′':''),score);
   }
  }
 }
 if(events&&game.live){
  const cards=events.filter(e=>['Yellow card','Red card'].includes(e.type));
  const seen=new Set(old?.cards||[]);
  for(const e of cards){
   if(old&&(old.cards||old.status==='NS')&&!seen.has(e.id))add('cards',e.type+' · '+e.minute+'′',e.team+(e.player?' · '+e.player:''));
   seen.add(e.id);
  }
  next.cards=[...seen];
 }
 return {next,alerts};
}

export function createNotifications({db,privateKey,origin,loadLive,loadSummary,loadSenior,send=webpush.sendNotification.bind(webpush),now=Date.now}){
 const curve=createECDH('prime256v1');
 curve.setPrivateKey(Buffer.from(privateKey,'base64url'));
 const publicKey=curve.getPublicKey().toString('base64url');
 const vapidDetails={subject:origin,publicKey,privateKey};
 const key=hkdfSync('sha256',curve.getPrivateKey(),'hub-v1','device storage',32);
 function seal(id,record){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([iv,cipher.update(JSON.stringify(record)),cipher.final(),cipher.getAuthTag()]).toString('base64');
 }
 function open(id,encoded){
  const data=Buffer.from(encoded,'base64');
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]));
 }
 async function deliver(id,subscription,alert){
  // Never send a queued reminder after its short pre-match window.
  if(alert.kind==='prematch'&&Date.parse(alert.kickoff)-now()<10*60000)return;
  try{
   await send(subscription,JSON.stringify(alert),{vapidDetails,TTL:alert.kind==='teams'?3600:alert.kind==='prematch'?120:180,urgency:'high',timeout:8500});
   return 200;
  }catch(e){
   if([404,410].includes(e.statusCode)){await db.hDel(devices,id);return 410}
   return 502;
  }
 }
 async function handle(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  const reply=(status,data={})=>{res.writeHead(status);res.end(JSON.stringify(data))};
  if(!db.isReady)return reply(503);
  if(req.method==='GET')return reply(200,{publicKey});
  if(req.method!=='POST')return reply(405);
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(403);
  const parts=[];let size=0;
  for await(const part of req){size+=part.length;if(size>4096)return reply(413);parts.push(part)}
  let data;
  try{data=JSON.parse(Buffer.concat(parts).toString())}catch{return reply(400)}
  if(!validSubscription(data?.subscription))return reply(400);
  const {endpoint,keys:{auth,p256dh}}=data.subscription;
  const subscription={endpoint,keys:{auth,p256dh}},id=hash(JSON.stringify(subscription));
  if(data.action==='remove'){await db.hDel(devices,id);return reply(200)}
  if(!['save','test'].includes(data.action))return reply(400);
  const bucket='hub:push:limit:'+hash(req.headers['x-forwarded-for']?.split(',').at(-1)||req.socket.remoteAddress||'unknown');
  const requests=await db.incr(bucket);
  if(requests===1)await db.expire(bucket,60);
  if(requests>60)return reply(429);
  if(data.action==='test'){
   if(!await db.hExists(devices,id))return reply(404);
   if(!await db.set('hub:push:test:'+id,'1',{NX:true,EX:20}))return reply(429);
   return reply(await deliver(id,subscription,{kind:'test',title:'Munster Supporter Hub',body:'Test notification received. You’re ready for matchday.',link:'#notifications'}));
  }
  if(!Array.isArray(data.types)||!data.types.length||data.types.some(t=>!preferences.includes(t)))return reply(400);
  if(await db.hLen(devices)>=2500&&!await db.hExists(devices,id))return reply(503);
  const record={subscription,types:[...new Set(data.types)],until:now()+90*86400000};
  await db.hSet(devices,id,seal(id,record));
  reply(200);
 }
 async function tick(){
  if(!db.isReady||!await db.hLen(devices)||!await db.set('hub:push:poll','1',{NX:true,EX:process.env.RUGBY_API_KEY?25:50}))return;
  const users=[];
  for(const [id,value] of Object.entries(await db.hGetAll(devices))){
   let record;
   try{record=open(id,value)}catch{continue}
   if(record.until<=now()){await db.hDel(devices,id);continue}
   users.push({...record,id});
  }
  if(!users.length)return;
  const wanted=type=>users.some(u=>u.types.includes(type));
  const alerts=[];
  if(wanted('teams')&&await db.set('hub:push:news-poll','1',{NX:true,EX:280})){
   const feed=await loadSenior().catch(()=>null);
   if(feed?.news.status==='source'){
    for(const sheet of feed.news.teamSheets||[]){
     const article=feed.news.items.find(a=>a.url===sheet.source);
     if(!article||!recent(article.date,now(),3600000)||Date.parse(sheet.date+'T23:59:59Z')<now())continue;
     const link=matchLink(sheet)+'&lineup=teams';
     if(await db.set('hub:push:teams:'+hash(link),'1',{NX:true,EX:604800}))
      alerts.push({kind:'teams',title:'Munster team announced',body:sheet.home+' v '+sheet.away+' · View the lineup',link});
    }
   }
  }
  const feed=preferences.slice(1).some(wanted)?await loadLive().catch(()=>null):null;
  if(['source','partial'].includes(feed?.status)){
   for(const game of feed.games){
    if(!game.isMunster||game.feedStatus!=='source'||!recent(game.asOf||feed.checkedAt,now(),180000))continue;
    // One senior Munster match per competition per day, across both providers.
    const stateKey='hub:push:game:'+game.competition+':'+game.date.slice(0,10);
    const old=JSON.parse(await db.get(stateKey)||'null');
    // The same fixture can change provider IDs between checks. Use the
    // existing shared match key to avoid repeating the alert after a restart.
    const remaining=Date.parse(game.date)-now();
    if(wanted('prematch')&&game.status==='NS'&&!game.live&&!game.final&&game.timeKnown===true&&
       !old?.started&&!old?.final&&remaining>=10*60000&&remaining<=15*60000&&
       await db.set(stateKey+':prematch','1',{NX:true,EX:86400})){
     const time=new Date(game.date).toLocaleTimeString('en-IE',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit',hour12:false});
     alerts.push({kind:'prematch',title:'Munster kick off soon',kickoff:game.date,
      body:game.home+' v '+game.away+' · '+time+' Irish time',link:matchLink(game)});
    }
    let events;
    const statsId=game.source==='ESPN'||!game.source?game.id:game.espnId;
    if(game.live&&statsId&&wanted('cards')){
     const detail=await loadSummary(game.competition,String(statsId)).catch(()=>null);
     if(detail?.eventsStatus==='source'&&recent(detail.eventsCheckedAt,now(),180000))events=detail.events;
    }
    const change=matchChanges(old,game,events);
    await db.set(stateKey,JSON.stringify(change.next),{EX:172800});
    alerts.push(...change.alerts);
   }
  }
  for(const alert of alerts){
   const recipients=users.filter(u=>u.types.includes(alert.kind));
   for(let i=0;i<recipients.length;i+=12){
    await Promise.all(recipients.slice(i,i+12).map(u=>deliver(u.id,u.subscription,alert)));
   }
  }
 }
 return {handle,tick};
}

export function startNotifications(server,loaders,onStore){
 const {HUB_PUSH_STORE:url,HUB_PUSH_PRIVATE:privateKey,HUB_PUSH_ORIGIN:origin}=process.env;
 if(!url||!privateKey||!origin)return null;
 const db=createClient({url,disableOfflineQueue:true,socket:{connectTimeout:4500}});
 onStore?.(db);
 db.on('error',()=>console.warn('Notification storage unavailable'));
 const service=createNotifications({db,privateKey,origin,...loaders});
 let running=false;
 const run=async()=>{
  if(running)return;
  running=true;
  try{await service.tick()}catch{console.warn('Notification check unavailable')}finally{running=false}
 };
 db.connect().then(run).catch(()=>{});
 const interval=setInterval(run,process.env.RUGBY_API_KEY?30000:60000);
 interval.unref();
 server.once('close',()=>{clearInterval(interval);if(db.isOpen)db.destroy()});
 return service;
}

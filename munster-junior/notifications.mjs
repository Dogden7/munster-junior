import {createCipheriv,createDecipheriv,createECDH,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {createClient} from 'redis';
import webpush from 'web-push';
import {fixturePair} from './espn-rugby.mjs';

const preferences=['teams','prematch','kickoff','scores','cards','half','full','fixtures'];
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

const demo=[
 ['Kick-off soon','Munster v Demo XV · Kick-off in 15 minutes'],
 ['Kick-off','Munster v Demo XV'],
 ['Score update · 12′','Munster 5–0 Demo XV'],
 ['Yellow card · 26′','Demo XV'],
 ['Half-time','Munster 5–3 Demo XV'],
 ['Score update · 63′','Munster 12–3 Demo XV'],
 ['Full time','Munster 12–3 Demo XV']
];
const later=fn=>setTimeout(fn,5000).unref();
const kickoff=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clean=s=>String(s||'').trim().replace(/\s+/g,' ');
const venueKey=s=>clean(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
const withdrawn={POST:'Match postponed',CANC:'Match cancelled'};
// Only compare positive observations of the same fixture from the same
// provider. Missing fixtures and incomplete or stale rows never imply a change.
export function fixtureChange(old,game){
 const changed=[];
 let title='Fixture updated';
 if(withdrawn[game.status]){
  if(old.status===game.status)return;
  title=withdrawn[game.status];
 }else{
  if(withdrawn[old.status]||old.date!==game.date){
   title=withdrawn[old.status]?'Match rescheduled':'Kick-off changed';
   changed.push(kickoff.format(game.date)+' Irish time');
  }
  if(old.venue&&game.venue&&venueKey(old.venue)!==venueKey(game.venue)){
   title=changed.length?'Fixture updated':'Venue changed';
   changed.push(game.venue);
  }
  if(!changed.length)return;
 }
 return {kind:'fixtures',title,body:[game.home+' v '+game.away,...changed].join(' · '),
  link:matchLink({...game,date:new Date(game.date).toISOString()})};
}

export function createNotifications({db,privateKey,origin,loadLive,loadSummary,loadSenior,send=webpush.sendNotification.bind(webpush),now=Date.now,schedule=later}){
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
   await send(subscription,JSON.stringify(alert),{vapidDetails,TTL:['teams','fixtures'].includes(alert.kind)?3600:alert.kind==='prematch'?120:alert.kind==='demo'?45:180,urgency:'high',timeout:8500});
   return 200;
  }catch(e){
   if([404,410].includes(e.statusCode)){await db.hDel(devices,id);return 410}
   return 502;
  }
 }
 // The test uses server-defined messages, no shared match state, and rechecks
 // this one subscription before every send, including after cancellation.
 async function simulate(id,token,index=0){
  const encoded=await db.hGet(devices,id);
  if(!encoded)return 404;
  const user=open(id,encoded);
  if(user.until<=now()||await db.get('hub:push:demo:'+id)!==token)return 410;
  const [title,body]=demo[index];
  const result=await deliver(id,user.subscription,{kind:'demo',title:'Test '+(index+1)+'/7 · '+title,body,link:'#notifications'});
  if(result===200&&index+1<demo.length)schedule(()=>simulate(id,token,index+1).catch(()=>console.warn('Alert test paused')));
  return result;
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
  if(!['save','test','simulate','stop-demo'].includes(data.action))return reply(400);
  const bucket='hub:push:limit:'+hash(req.headers['x-forwarded-for']?.split(',').at(-1)||req.socket.remoteAddress||'unknown');
  const requests=await db.incr(bucket);
  if(requests===1)await db.expire(bucket,60);
  if(requests>60)return reply(429);
  if(data.action==='simulate'||data.action==='stop-demo'){
   if(!await db.hExists(devices,id))return reply(404);
   const demoKey='hub:push:demo:'+id;
   if(data.action==='stop-demo'){
    await db.set(demoKey,'stopped',{EX:20});
    return reply(200);
   }
   const token=randomBytes(16).toString('hex');
   if(!await db.set(demoKey,token,{NX:true,EX:60}))return reply(429);
   return reply(await simulate(id,token));
  }
  if(data.action==='test'){
   if(!await db.hExists(devices,id))return reply(404);
   if(!await db.set('hub:push:test:'+id,'1',{NX:true,EX:20}))return reply(429);
   return reply(await deliver(id,subscription,{kind:'test',title:'Munster Supporter Hub',body:'Test notification received. You’re ready for matchday.',link:'#notifications'}));
  }
  if(!Array.isArray(data.types)||!data.types.length||data.types.some(t=>!preferences.includes(t)))return reply(400);
  if(await db.hLen(devices)>=2500&&!await db.hExists(devices,id))return reply(503);
  const record={subscription,types:[...new Set(data.types)],hideScores:data.hideScores===true,until:now()+90*86400000};
  await db.hSet(devices,id,seal(id,record));
  reply(200);
 }
 async function checkFixture(row,alerts){
  const {competition,source,status='NS'}=row;
  const date=Date.parse(row.date),ahead=date-now();
  if(!['urc','europe'].includes(competition)||!source||!Number.isFinite(date)||ahead>45*86400000||
     row.live||row.final||!['NS','POST','CANC'].includes(status)||ahead< -3*3600000||
     status==='NS'&&(row.timeKnown!==true||ahead<=0))return;
  const [home,away]=row.home&&row.away?[row.home,row.away]:String(row.title||'').split(/\s+v(?:s)?\.?\s+/i);
  if(!home||!away||![home,away].some(s=>/^munster( rugby)?$/i.test(s.trim())))return;
  const pair=fixturePair({home,away});
  const key='hub:push:fixture:'+hash([competition,pair,source,row.id||'calendar'].join('|'));
  const old=JSON.parse(await db.get(key)||'null');
  const venue=clean(row.venue).slice(0,100);
  const current={date,status,asOf:Date.parse(row.asOf),
   venue:venue&&!/^(to be (confirmed|announced)|tbc|tba|tbd|unknown)$/i.test(venue)?venue:old?.venue||''};
  if(old&&old.asOf>=current.asOf)return;
  await db.set(key,JSON.stringify(current),{EX:46*86400});
  if(!old||Math.abs(old.date-date)>45*86400000)return;
  const alert=fixtureChange(old,{...current,home,away,competition});
  if(!alert)return;
  const signature=[competition,pair,status,withdrawn[status]?'':date,alert.title.includes('Venue')?venueKey(venue):''];
  if(await db.set('hub:push:changed:'+hash(signature.join('|')),'1',{NX:true,EX:3600}))alerts.push(alert);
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
  if((wanted('teams')||wanted('fixtures'))&&loadSenior&&await db.set('hub:push:news-poll','1',{NX:true,EX:280})){
   const feed=await loadSenior().catch(()=>null);
   if(wanted('fixtures'))for(const comp of ['urc','europe']){
    const calendar=feed?.[comp];
    if(!['partial','source'].includes(calendar?.status))continue;
    const rows=calendar.items||[];
    for(const row of rows){
     const asOf=row.asOf||calendar.checkedAt;
     if((row.feedStatus||calendar.status)!=='source'||!recent(asOf,now(),35*60000))continue;
     if(!row.id&&rows.some(r=>r!==row&&fixturePair(row)===fixturePair(r)))continue;
     await checkFixture({...row,competition:comp,source:row.source||calendar.source,asOf},alerts);
    }
   }
   if(wanted('teams')&&feed?.news?.status==='source'){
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
    if(wanted('fixtures'))await checkFixture({...game,asOf:game.asOf||feed.checkedAt},alerts);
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
    await Promise.all(recipients.slice(i,i+12).map(u=>deliver(u.id,u.subscription,
     u.hideScores&&['scores','half','full'].includes(alert.kind)?{...alert,body:'Open the Hub when you’re ready.'}:alert)));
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

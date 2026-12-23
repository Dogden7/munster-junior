import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCalendar,parseNews,createSeniorLoader} from './senior.mjs';
const ics=['BEGIN:VCALENDAR','BEGIN:VEVENT','SUMMARY:Munster v Cardiff','DTSTART;TZID=Europe/Dublin:20270416T193000','LOCATION:Thomond Park','END:VEVENT','BEGIN:VEVENT','SUMMARY:Munster v Glasgow','DTSTART:20270420T190000Z','STATUS:CANCELLED','END:VEVENT','END:VCALENDAR'].join('\r\n');
const rss='<rss><channel><item><title><![CDATA[Team news &amp; update]]></title><link>https://www.munsterrugby.ie/story/</link><pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
test('fixture parsing honours DST and cancellation',()=>{const r=parseCalendar(ics,'urc');assert.equal(r.length,1);assert.equal(r[0].date,'2027-04-16T18:30:00.000Z');assert.equal(r[0].venue,'Thomond Park');assert.equal(r[0].timeKnown,true);assert.throws(()=>parseCalendar('<html/>','urc'))});
test('news parses safe official links only',()=>{assert.equal(parseNews(rss)[0].title,'Team news & update');assert.throws(()=>parseNews(rss.replace('https://www.munsterrugby.ie','https://evil.example')))});
test('sources fail independently and labelled published fallback',async()=>{const get=createSeniorLoader(async url=>{if(url.endsWith('/feed'))return new Response(rss);if(url.includes('europe'))throw Error('offline');return new Response(ics)});const result=await get();assert.equal(result.urc.status,'published-schedule');assert.equal(result.urc.items.length,12);assert.equal(result.news.status,'source');assert.equal(result.europe.status,'published-schedule');assert.equal(result.europe.items.length,3);assert.equal(result.europe.items[0].timeKnown,true);assert.equal(new Date(result.europe.items[1].date).toISOString(),'2027-01-10T15:15:00.000Z')});

test('floating calendar times are retained without guessing a timezone; date-only entries remain TBC',()=>{const floating=parseCalendar(ics.replace('DTSTART;TZID=Europe/Dublin:20270416T193000','DTSTART:20270416T193000'),'urc')[0];assert.equal(floating.publishedTime,'19:30');assert.equal(floating.timeZoneUnspecified,true);assert.equal(floating.timeKnown,false);const allDay=parseCalendar(ics.replace('DTSTART;TZID=Europe/Dublin:20270416T193000','DTSTART;VALUE=DATE:20270416'),'urc')[0];assert.equal(allDay.timeKnown,false);assert.equal(allDay.publishedTime,undefined)});

test('URC snapshot contains 18 rounds, complete standings and consistent Munster results',async()=>{const {snapshot:s}=await import('./senior-snapshot.mjs');assert.equal(s.schedule.length,12);assert.equal(s.results.filter(x=>x.competition==='urc').length,6);assert.equal(s.table.length,16);assert.equal(new Set(s.table.map(x=>x.team)).size,16);const m=s.table.find(x=>x.team==='Munster');assert.equal(m.position,9);assert.equal(m.points,15);assert.equal(m.pf,119);assert.equal(m.pa,118);assert.equal(s.schedule[0].date,'2026-12-18T19:45:00Z');});

 test('official news image is optional and restricted to a safe official image URL',()=>{const tagged= rss.replace('</item>','<media:content url="https://www.munsterrugby.ie/wp-content/uploads/photo.jpg"/>'+'</item>');assert.equal(parseNews(tagged)[0].image,'https://www.munsterrugby.ie/wp-content/uploads/photo.jpg');assert.equal(parseNews(tagged.replace('https://www.munsterrugby.ie/wp-content','https://evil.example/wp-content'))[0].image,undefined);assert.equal(parseNews(rss)[0].image,undefined)});

test('current official news listing accepts dated headline metadata and CDN images',async()=>{const {parseOfficialNews}=await import('./official-site.mjs');const html='<article class="m-teaser m-teaser--stacked"><a class="m-teaser__link" href="/news/test"></a><img src="https://cdn.munsterrugby.ie/photo.jpg?x=1&amp;y=2"><div class="m-teaser__category">Domestic</div><h3 class="m-teaser__title">Team &amp; club</h3><span data-timestamp="1796903686">10 December</span></article>';const a=parseOfficialNews(html)[0];assert.equal(a.url,'https://www.munsterrugby.ie/news/test');assert.equal(a.title,'Team & club');assert.equal(a.category,'Domestic');assert.equal(a.image,'https://cdn.munsterrugby.ie/photo.jpg?x=1&y=2');assert.throws(()=>parseOfficialNews(html.replace('/news/test','https://bad.example/news/test')));assert.equal(parseOfficialNews(html.replace('cdn.munsterrugby.ie','bad.example'))[0].image,undefined);const get=createSeniorLoader(async url=>url.endsWith('/news')?new Response(html):new Response('',{status:404}));const d=await get();assert.equal(d.news.status,'source');assert.equal(d.news.source,'https://www.munsterrugby.ie/news');});
test('news outage returns dated selected stories, not a fake live feed',async()=>{const get=createSeniorLoader(async()=>new Response('',{status:202}));const d=await get();assert.equal(d.news.status,'published-news');assert.equal(d.news.items.length,4);assert.equal(d.news.checkedAt,'2026-12-22')});

test('senior loader accepts individually labelled provider schedule while keeping news independent',async()=>{
 const schedule={items:[{title:'Munster v Scarlets',date:'2026-12-19T17:30:00Z',competition:'urc',feedStatus:'source'}],checkedAt:new Date().toISOString(),status:'partial',source:'ESPN + published schedule'};
 const load=createSeniorLoader(async()=>new Response('',{status:404}),{scheduleLoader:async kind=>kind==='urc'?schedule:null});
 const r=await load();assert.equal(r.urc.status,'partial');assert.equal(r.urc.items[0].feedStatus,'source');assert.equal(r.europe.status,'published-schedule');assert.equal(r.news.status,'published-news');
});

import {parseWomenPage} from './official-site.mjs';
import {womenLoader,publishedWomen} from './women.mjs';

const listing=(results,body='')=>'<h1 class="page-title">Senior Women '+(results?'Results':'Fixtures')+'</h1><div class="o-fixture-list__main">'+body+'</div>';
const teaser=(status,body)=>'<div data-display-mode="teaser" data-start-time="1797623100" data-match-status="'+status+'" data-fixture-id="222" data-tbc="0"><div class="m-fixture__venue">Virgin Media Park</div>'+body+'</div>';
const team=name=>'<div class="m-fixture__team-name--full">'+name+'</div>';
test('senior women’s fixtures use the team-specific page, home and away order and published times',()=>{
 const fixture=teaser('Fixture','<div class="m-fixture__venue-type"><span>Away at</span></div>'+team('Connacht Women'));
 const [game]=parseWomenPage(listing(false,fixture));
 assert.equal(game.home,'Connacht');assert.equal(game.away,'Munster');
 assert.equal(game.date,'2026-12-18T19:45:00.000Z');assert.equal(game.timeKnown,true);
 assert.equal(game.url,'https://www.munsterrugby.ie/fixture/view/222');
 assert.deepEqual(parseWomenPage(listing(false)),[]);
 assert.throws(()=>parseWomenPage(listing(false,fixture).replace('Senior Women','Senior Men')));
 assert.throws(()=>parseWomenPage(listing(false,teaser('Fixture',''))));
});
test('women’s results preserve zero scores, avoid duplicate dates and keep Clovers separate',async()=>{
 const final=teaser('Played',team('Munster Women')+'<div class="m-fixture__team-score js--live-fixture-score-home">17</div>'+team('Ulster Women')+'<div class="m-fixture__team-score js--live-fixture-score-away">0</div>');
 let calls=0;
 const get=womenLoader(async url=>{calls++;return new Response(url.includes('/result/')?listing(true,final):listing(false))});
 const [first,second]=await Promise.all([get(),get()]);
 assert.equal(calls,2);assert.equal(first,second);
 assert.equal(first.status,'source');assert.equal(first.munster.length,5);
 assert.deepEqual(first.munster.at(-1).score,[17,0]);
 assert.equal(first.clovers.length,10);
 assert.ok(first.clovers.every(f=>[f.home,f.away].includes('Clovers')));
 assert.ok(first.munster.every(f=>[f.home,f.away].includes('Munster')));
});
test('women’s schedule distinguishes an outage from an empty official listing',async()=>{
 const data=await womenLoader(async()=>new Response('',{status:503}))();
 assert.equal(data.status,'unavailable');
 assert.deepEqual(data.munster,publishedWomen.munster);
 assert.deepEqual(data.munster.at(-1).score,[14,5]);
 assert.equal(data.clovers[2].date,'2026-12-20T15:00:00.000Z');
});

test('official team news attaches a full senior 23 to only the matching fixture',async()=>{
 const {teamNewsLoader,parseTeamNews}=await import('./official-site.mjs');
 const players=Array.from({length:23},(_,i)=>'<li>Player '+String.fromCharCode(65+i)+' (15)'+(i===4?' (C)':'')+'</li>');
 const heading='<main><ol><li>Event times</li></ol><h5><strong>Munster Team to face Scarlets</strong></h5>';
 const page=heading+'<ol>'+players.slice(0,15).join('')+'</ol><p><strong>Replacements:</strong></p><ol start="16">'+players.slice(15).join('')+'</ol></main>';
 const article={title:'Team News | Munster Side To Face Scarlets In Cork',date:'2026-12-17T13:47:00Z',url:'https://www.munsterrugby.ie/news/team-news-munster-side-face-scarlets-cork'};
 const fixture={date:'2026-12-18T19:45:00Z',competition:'urc',home:'Munster',away:'Scarlets'};
 let calls=0;
 const read=teamNewsLoader(async url=>{calls++;return new Response(url===article.url?page:'')});
 const feeds=(a=article,f=fixture)=>({news:{items:[a]},urc:{items:[f]},europe:{items:[]}});
 for(const change of [{title:'Team News | Munster A v Scarlets'},{title:'Team News | Munster Women v Scarlets'},{title:'Team News | Munster v Cardiff'},{date:'2026-12-01'},{url:'https://example.net/news/teams'}]){
  assert.deepEqual(await read(feeds({...article,...change})),[]);
 }
 assert.equal(calls,0);
 const [[sheet]]=await Promise.all([read(feeds()),read(feeds())]);
 assert.equal(calls,1);
 assert.equal(sheet.source,article.url);
 assert.equal(sheet.date,'2026-12-18');
 assert.equal(sheet.lineups.Munster.length,23);
 assert.deepEqual(sheet.lineups.Munster[4],{number:5,name:'Player E',captain:true});
 assert.equal(sheet.lineups.Munster[15].number,16);
 for(const invalid of [page.replace(players[22],''),page.replace(players[22],players[0]),page.replace('start="16"','start="15"'),page.replace('Scarlets','Cardiff')]){
  assert.equal(parseTeamNews(invalid,'Scarlets'),null);
 }
 const single=heading+'<ol>'+players.join('').replace('Player O (15)','Player O (15)<p><strong>Replacements</strong></p>')+'</ol></main>';
 assert.deepEqual(parseTeamNews(single,'Scarlets'),sheet.lineups.Munster);
 const offline=teamNewsLoader(async()=>{throw Error('offline')});
 assert.deepEqual(await offline(feeds()),[]);
});

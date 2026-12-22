import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppServer} from './server.mjs';
import {parseMenResults,parseMenCentre} from './official-site.mjs';
import {createClubScores,withClubScores} from './munster-scores.mjs';

const start=1797623100;
const tag=(mode,state,active)=>'<div data-display-mode="'+mode+'" data-fixture-id="428" data-start-time="'+start+'" data-match-status="'+state+'" data-live="'+active+'">';
const cells=n=>'<div class="js--live-fixture-score-home-pen">4</div><div class="js--live-fixture-score-home">'+n+'</div><div class="js--live-fixture-score-away">0</div>';
const listing='<h1 class="page-title">Senior Men Fixtures</h1>'+tag('fixtures_hero','Fixture',0);
const names=(tag,cls)=>['Munster','Scarlets'].map(n=>'<'+tag+' class="'+cls+'">'+n+'</'+tag+'>').join('');
const centre=tag('match_centre_hero','Half Time',1)+names('span','m-match-centre-hero__team-name--short')+cells(7)+
 '<span class="m-match-fixture-details__list-item-label">Competition</span><span class="m-match-fixture-details__list-item-value">United Rugby Championship</span>';
const results='<h1 class="page-title">Senior Men Results</h1><div class="o-fixture-list__main">'+tag('teaser','Played',0)+
 '<div class="m-fixture__competition">United Rugby Championship</div>'+names('div','m-fixture__team-name--full')+cells(10);

test('official scores need the right squad, status, match, competition and both scores',()=>{
 const g=parseMenResults(results)[0];
 assert.deepEqual([g.homeScore,g.awayScore,g.status],[10,0,'FT']);
 assert.throws(()=>parseMenResults(results.replace('Senior Men','Senior Women')));
 assert.throws(()=>parseMenResults(results.replace('>0<','><')));
 assert.equal(parseMenCentre(centre,'416'),null);
 for(const bad of [centre.replace('Half Time','Fixture'),centre.replace('>0<','>–<'),centre.replace('United Rugby Championship','Friendly'),centre.replace('data-live="1"','data-live="0"')]){
  assert.equal(parseMenCentre(bad,'428'),null);
 }
});

test('server falls back in play and at full time, retries after one minute and rolls over at midnight',async t=>{
 let clock=(start+2600)*1000,mode='live',calls=0;
 const fetchImpl=async url=>{
  if(url.includes('site.api.espn.com')){
   if(url.includes('dates=20261218'))calls++;
   return new Response('',{status:503});
  }
  if(mode==='down')throw Error('offline');
  if(url.endsWith('/list/14'))return new Response(listing);
  if(url.endsWith('/view/428'))return new Response(centre);
  if(url.endsWith('/result/14')&&mode==='final')return new Response(results);
  return new Response('',{status:503});
 };
 const server=createAppServer({fetchImpl,liveOptions:{enabled:true,provider:'espn',now:()=>clock}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const read=async()=>await (await fetch('http://127.0.0.1:'+server.address().port+'/api/live-rugby')).json();
 const [first,second]=await Promise.all([read(),read()]);
 assert.deepEqual(first,second);
 assert.equal(calls,2);
 assert.equal(first.status,'partial');
 assert.equal(first.pollAfter,60);
 assert.deepEqual(first.games.map(g=>[g.status,g.live,g.homeScore,g.awayScore,g.source,g.feedStatus]),[['HT',true,7,0,'Munster Rugby','source']]);
 mode='down';clock+=61000;
 const saved=await read();
 assert.equal(calls,4);
 assert.equal(saved.status,'saved');
 assert.equal(saved.games[0].feedStatus,'saved');
 assert.equal(saved.games[0].asOf,first.games[0].asOf);
 mode='final';clock+=3600000;
 const ft=await read();
 assert.deepEqual(ft.games.map(g=>[g.status,g.live,g.homeScore,g.awayScore]),[['FT',false,10,0]]);
 mode='down';clock=Date.parse('2026-12-19T00:01:00Z');
 const next=await read();
 assert.equal(next.games.length,0);
 assert.deepEqual(next.history.map(g=>[g.status,g.feedStatus,g.homeScore,g.awayScore]),[['FT','saved',10,0]]);
});

test('a known final survives cold starts with no feeds, never appears before publication',async()=>{
 const load=now=>createClubScores({now:()=>Date.parse(now),fetchImpl:async()=>{throw Error('offline')}})();
 assert.equal((await load('2026-12-18T20:12:00Z')).current,undefined);
 const ft=(await load('2026-12-18T23:58:02Z')).current;
 assert.deepEqual([ft.status,ft.feedStatus,ft.homeScore,ft.awayScore],['FT','saved',10,0]);
 assert.equal((await load('2026-12-19T01:00:00Z')).history[0].homeScore,10);
});

test('switches feeds without duplicates, preserves ESPN match IDs on recovery and ignores stale pre-match rows',()=>{
 const current={...parseMenCentre(centre,'428'),feedStatus:'source',asOf:'2026-12-18T20:30:00Z'};
 const club={today:'2026-12-18',history:[],current};
 const primary={...current,id:'604081',source:'ESPN',home:'Munster Rugby'};
 const combined=g=>withClubScores({status:'source',day:club.today,games:[g],checkedAt:g.asOf},club).games;
 assert.deepEqual(combined({...primary,status:'NS',live:false,homeScore:null,awayScore:null}),[current]);
 assert.deepEqual(combined({...primary,status:'1H',homeScore:0}),[current]);
 assert.deepEqual(combined(primary).map(r=>r.id),['604081']);
 club.current={...current,final:true,live:false,status:'FT',homeScore:10};
 assert.deepEqual(combined(primary),[club.current]);
 assert.deepEqual(combined({...primary,status:'ABD',live:false}).map(g=>g.status),['ABD']);
});

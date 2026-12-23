import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseReport,createFollowLoader} from './follow.mjs';

const article=body=>'<main><div class="m-article__content">'+body+'</div></main>';
const html=article('<p>Live on TG4 and Premier Sports.</p><p>Tom Farrell is unavailable for selection.</p><p>Ruadhan Quinn and Kieran Brookes return to full training this week.</p><h5>Tickets</h5><p>Live on TG4 and Premier Sports 2.</p>');
test('official report uses explicit club updates and stops before other fixtures',()=>{
 const report=parseReport(html);
 assert.deepEqual(report.channels,['TG4','Premier Sports']);
 assert.deepEqual(report.updates[0],{names:['Tom Farrell'],status:'Unavailable for selection'});
 assert.deepEqual(report.updates[1].names.sort(),['Kieran Brookes','Ruadhán Quinn']);
});
test('does not infer an injury or coverage from other matches, conditional statements or page furniture',()=>{
 const report=parseReport('<p>Live on TG4.</p>'+article('<p>The match was live on TG4.</p><p>Tom Farrell missed training.</p><p>He might return to full training.</p><p>Tom Farrell could return to full training.</p>'));
 assert.deepEqual(report,{channels:[],updates:[]});
});
const item={title:'Squad Update | Munster v Leinster',url:'https://www.munsterrugby.ie/news/squad-update-munster-v-leinster',date:'2026-12-22T13:00:00Z'};
const fixture={home:'Munster',away:'Leinster',title:'Munster v Leinster',date:'2026-12-27T19:45:00Z',competition:'urc'};
function mock(items,fixtures,fetchImpl){
 return createFollowLoader({now:()=>Date.parse('2026-12-23'),fetchImpl,
  loadSenior:async()=>({news:{status:'source',items},urc:{items:fixtures},europe:{items:[]}})});
}
test('only matches one senior game within publication window and caches requests',async()=>{
 let calls=0;
 const loader=mock([item,{...item,url:'https://example.org/news'},{...item,title:'Squad Update | Munster A v Leinster A'}],[fixture],async(url,options)=>{
  calls++;assert.equal(url,item.url);assert.equal(options.redirect,'error');return new Response(html)
 });
 const [one,two]=await Promise.all([loader(),loader()]);
 await loader();
 assert.equal(calls,1);assert.deepEqual(one,two);assert.equal(one.items.length,1);
 assert.deepEqual(one.items[0].channels,['TG4','Premier Sports']);
 assert.equal(one.items[0].fixture.away,'Leinster');
});
test('unmatched and ambiguous matches never get a broadcaster',async()=>{
 for(const rows of [[fixture,fixture],[{...fixture,date:'2027-01-21'}],[{...fixture,away:'Ulster'}]]){
  const result=await mock([item],rows,async()=>new Response(html))();
  assert.deepEqual(result.items[0].channels,[]);
 }
});
test('saved report is clearly marked and only used for the published fixture',async()=>{
 const story={...item,date:'2026-12-22T13:47:59.000Z'};
 const offline=async()=>{throw Error('offline')};
 const saved=await mock([story],[fixture],offline)();
 assert.equal(saved.items[0].saved,true);
 assert.deepEqual(saved.items[0].channels,['TG4','Premier Sports']);
 const moved=await mock([story],[{...fixture,date:'2026-12-28T15:00:00Z'}],offline)();
 assert.deepEqual(moved.items[0].channels,[]);
});

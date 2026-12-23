import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await Promise.all(['crests','play'].map(name=>readFile(new URL('public/'+name+'.js',import.meta.url),'utf8')));
function client(){
 const ctx=vm.createContext({window:{}});
 for(const script of source)vm.runInContext(script,ctx);
 return ctx.window.HubPlay;
}
const date='2026-12-27T19:45:00Z',now=Date.parse(date)+1200000,asOf=new Date(now).toISOString();
const game={competition:'urc',home:'Munster Rugby',away:'Leinster Rugby',source:'API-Sports',live:true,
 status:'1H',feedStatus:'source',homeScore:7,awayScore:0,date,asOf};
const table={status:'source',season:'2026-2027',checkedAt:asOf,rows:['Leinster','Connacht','Munster','Ulster'].map((team,i)=>({
 team,position:i+1,played:3,won:2,drawn:0,lost:1,bp:3-i,points:11-i,pd:5-i
}))};
const plays=[{id:'p1',minute:8,type:'Try',team:'Munster',player:'Player 1'},
 {id:'p2',minute:9,type:'Conversion',team:'Munster',player:'Player 2'},
 {id:'p3',minute:18,type:'Yellow card',team:'Leinster',player:'Player 3'}];

test('Timeline orders verified plays, rejects duplicate or conflicting rows, retains card and running scores',()=>{
 const api=client();
 const {rows,matches}=api.timeline(game,[plays[2],plays[0],plays[1],plays[0],
  {...plays[0],id:'p4',team:'Ulster'},{...plays[0],id:'p5',side:'away'},
  {...plays[0],id:'p6',points:6},{...plays[0],id:'p7',minute:1000}]);
 assert.ok(matches);
 assert.equal(rows.length,3);
 assert.equal(rows[0].score,'5–0');
 assert.equal(rows[1].score,'7–0');
 assert.equal(rows[2].score,'7–0');
 assert.equal(rows[2].type,'Yellow card');
 assert.equal(rows[2].player,'Player 3');
 const partial=api.timeline(game,[plays[0],plays[2]]);
 assert.equal(partial.matches,false);
 assert.equal(partial.rows.length,2);
 assert.ok(partial.rows.every(row=>!row.score));
});

test('Score checks do not infer named events and keep corrections through feed changes',()=>{
 const api=client();
 const check=value=>api.observe({...game,...value},now);
 assert.equal(check({feedStatus:'saved'}).length,0);
 assert.equal(check({asOf:date}).length,0);
 assert.equal(check({}).length,1);
 assert.equal(check({source:'ESPN'}).length,1);
 const later={asOf:new Date(now+10000).toISOString()};
 const corrected=check({...later,homeScore:5,source:'ESPN'});
 assert.equal(corrected.length,2);
 assert.equal(corrected.at(-1).type,'Score update');
 assert.equal(corrected.at(-1).score,'5–0');
 assert.equal(check({}).length,2);
 assert.equal(check({away:'Ulster'}).length,1);
});

test('Projections use live results, losing bonus within seven and draws without mutating official rows',()=>{
 const api=client();
 const draw={...game,round:4,away:'Ulster',home:'Connacht',homeScore:0};
 const {fixtures,rows}=api.project('urc',table,[{...game,round:4},draw],now);
 assert.equal(fixtures.length,2);
 assert.equal(rows[0].team,'Munster');
 assert.equal(rows[0].pd,10);
 assert.equal(rows[0].points,13);
 assert.equal(rows.find(r=>r.team==='Leinster').gain,1);
 assert.equal(rows.find(r=>r.team==='Connacht').drawn,1);
 assert.equal(rows.find(r=>r.team==='Ulster').gain,2);
 assert.equal(table.rows[2].points,9);
 assert.equal(table.rows[2].played,3);
 assert.equal(api.project('urc',table,[{...game,round:4,homeScore:8}],now).fixtures[0].away.gain,0);
});

test('Only fresh, in-scope games qualify. Never count the same fixture twice',()=>{
 const api=client();
 for(const altered of [{feedStatus:'saved'},{asOf:date},{final:true},{status:'INTR'},{awayScore:null},
   {round:19},{competition:'europe'},{away:'Unknown'}])
  assert.equal(api.project('urc',table,[{...game,...altered}],now),null);
 assert.equal(api.project('urc',table,[game,game],now),null);
 assert.equal(api.project('urc',{...table,status:'saved'},[{...game,round:4}],now).rows,null);
 assert.equal(api.project('europe',table,[{...game,competition:'europe',round:5}],now),null);
});

test('A pre-match baseline enables a projection until published played counts change',()=>{
 const api=client();
 assert.equal(api.project('urc',table,[game],now).rows,null);
 const before=Date.parse(date)-300000;
 assert.equal(api.project('urc',{...table,checkedAt:new Date(before).toISOString()},[],before),null);
 const projection=api.project('urc',table,[game],now);
 assert.equal(projection.rows[0].team,'Munster');
 assert.equal(api.project('urc',{...table,rows:projection.rows},[game],now).rows,null);
});

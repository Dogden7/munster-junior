import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('public/domestic-controller.js',import.meta.url),'utf8');
const divisions={'1':{source:'https://example.test/1'},'2':{source:'https://example.test/2'}};
const league=id=>({division:id,source:divisions[id].source,checkedAt:'2026-12-15T12:00:00Z',table:[{team:'Club '+id}],matches:[{fixtureId:'77',home:'Club '+id,away:'Visitors',type:'results'}]});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function client({storage=new Map(),fetchImpl=async()=>{throw Error('offline')},snapshots={}}={}){
 const listeners=new Map(),nodes=new Map(['#division','#club','#refresh'].map(selector=>[selector,{value:'',addEventListener(){}}]));
 const document={hidden:false,querySelector:selector=>nodes.get(selector),addEventListener(name,fn){listeners.set(name,fn)},dispatchEvent(event){listeners.get(event.type)?.(event)}};
 const context={window:{MJ_DIVISIONS:divisions,MJ_SNAPSHOTS:snapshots},document,localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},fetch:fetchImpl,AbortSignal,URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},setInterval(){},Date};
 vm.runInNewContext(source,context);
 return {api:context.window.HubDomesticController,state:()=>context.window.HubDomesticState,document,nodes,storage};
}
test('integrated domestic app restores original legacy favourites and saved results offline',async()=>{
 const storage=new Map([['mj-data',JSON.stringify(league('1'))],['mj-club',JSON.stringify('Club 1')]]);
 const app=client({storage});await tick();
 assert.equal(app.state().club,'Club 1');assert.equal(app.state().data.stale,true);assert.equal(app.state().data.matches[0].fixtureId,'77');
 const bundled=client({snapshots:{'1':league('1')}});await tick();assert.equal(bundled.state().data.stale,true);
});
test('late competition responses cannot replace a newly selected league',async()=>{
 let finishFirst;
 const app=client({fetchImpl:async url=>url.endsWith('=1')?new Promise(resolve=>{finishFirst=resolve}):Response.json(league('2'))});
 app.api.chooseDivision('2');await tick();finishFirst(Response.json(league('1')));await tick();
 assert.equal(app.state().division,'2');assert.equal(app.state().data.source,divisions['2'].source);assert.equal(app.state().loading,false);
});
test('original per-league saved team sheets survive a failed refresh',async()=>{
 const sheet={division:'1',fixtureId:'77',home:[{number:1,name:'Home Player'}],away:[{number:1,name:'Away Player'}]};
 const storage=new Map([['mj-data-division-1',JSON.stringify(league('1'))],['mj-teamsheets-division-1',JSON.stringify({'77':sheet})]]);
 const app=client({storage});await tick();await app.api.loadSheet('77');
 assert.equal(app.state().sheets['77'].home[0].name,'Home Player');assert.equal(app.state().sheets['77'].stale,true);
 assert.equal(app.state().sheetErrors['77'],undefined);
});

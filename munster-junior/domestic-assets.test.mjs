import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {DIVISIONS} from './divisions.mjs';
import {createAppServer} from './server.mjs';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function globals(source){
 const context={window:{}};
 vm.runInNewContext(source,context);
 return plain(context.window);
}

test('hub domestic bootstrap preserves the standalone competition, snapshot and crest data',async()=>{
 const source=await read('public/domestic-data.js');
 const data=globals(source);
 const standalone=await read('public/index.html');
 const embedded=/<script>(window\.MJ_DIVISIONS=[\s\S]*?)<\/script>/.exec(standalone);
 assert.ok(embedded,'standalone domestic bootstrap must remain embedded');
 assert.deepEqual(data,globals(embedded[1]));
 assert.deepEqual(data.MJ_DIVISIONS,DIVISIONS);
 assert.deepEqual(Object.keys(data.MJ_SNAPSHOTS),Object.keys(DIVISIONS));
 const expectedLogos={...JSON.parse(await read('club-logos.json')),...JSON.parse(await read('club-logos-south.json'))};
 assert.deepEqual(data.MJ_LOGOS,expectedLogos);
 for(const [division,config] of Object.entries(DIVISIONS)){
  let expected=null;
  try{expected=JSON.parse(await read(config.snapshot))}catch(error){if(error.code!=='ENOENT')throw error}
  assert.deepEqual(data.MJ_SNAPSHOTS[division],expected,division+' snapshot must use its original source');
  if(expected)assert.equal(expected.source,config.source);
 }
});

test('versioned domestic bootstrap is served as JavaScript through the hub server',async t=>{
 const server=createAppServer({fetchImpl:async()=>{throw Error('No external requests in asset test')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))});
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/domestic-data.js?v=55');
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/^text\/javascript/);
 const source=await response.text();
 assert.equal(source,await read('public/domestic-data.js'));
 assert.deepEqual(globals(source).MJ_DIVISIONS,DIVISIONS);
});

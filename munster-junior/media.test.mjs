import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVideos,createMediaLoader} from './media.mjs';
import {createAppServer} from './server.mjs';
const channel='UC7991AZNku42o3Y36kUZOJA';
const entry=(id='AaQTyseYpSI',ch=channel,title='Highlights &amp; interviews',date='2026-09-29T10:00:00Z')=>'<entry><yt:videoId>'+id+'</yt:videoId><yt:channelId>'+ch+'</yt:channelId><title>'+title+'</title><published>'+date+'</published></entry>';
test('media parser accepts official channel entries only and preserves title/date',()=>{const rows=parseVideos('<feed>'+entry()+entry('eBrbm5RmQP8','other')+entry('bad')+entry('AaQTyseYpSI')+'</feed>');assert.equal(rows.length,1);assert.equal(rows[0].title,'Highlights & interviews');assert.equal(rows[0].date,'2026-09-29T10:00:00.000Z');assert.throws(()=>parseVideos('<html>Blocked</html>'))});
test('media cache coalesces requests and clearly labels saved or selected videos',async()=>{let calls=0,t=Date.parse('2026-12-10T09:00:00Z'),fail=false;const load=createMediaLoader(async url=>{calls++;assert.ok(url.includes(channel));if(fail)throw Error('offline');return new Response('<feed>'+entry()+'</feed>')},()=>t);const rs=await Promise.all([load(),load(),load()]);assert.equal(calls,1);assert.equal(rs[0].status,'source');await load();assert.equal(calls,1);t+=901000;fail=true;assert.equal((await load()).status,'saved');await load();assert.equal(calls,2);const initial=await createMediaLoader(async()=>{throw Error('offline')})();assert.equal(initial.status,'selected');assert.equal(initial.items.length,2)});
test('media HTTP endpoint returns fallback instead of a broken page',async t=>{const s=createAppServer({fetchImpl:async()=>{throw Error('offline')}});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r))});const url='http://127.0.0.1:'+s.address().port;const response=await fetch(url+'/api/media');assert.equal(response.status,200);assert.equal((await response.json()).status,'selected');assert.equal((await fetch(url+'/api/media',{method:'POST'})).status,405)});

test('both archive lists work as in-app video buttons before the channel feed is ready',async()=>{
 const {readFile}=await import('node:fs/promises');
 const html=await readFile(new URL('public/hub.html',import.meta.url),'utf8');
 assert.equal([...html.matchAll(/<button [^>]*class="video-card"[^>]*data-video="[\w-]{11}"/g)].length,4);
 assert.match(html,/<dialog id="video-player"/);
 assert.doesNotMatch(html,/href="https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//);
 assert.doesNotMatch(html,/<iframe[^>]+youtube/);
});

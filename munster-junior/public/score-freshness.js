(()=>{
'use strict';
function timestamp(value){return typeof value==='string'?Date.parse(value):NaN}
function qualify(feed,now=Date.now()){
 if(!feed)return feed;
 const poll=Number(feed.pollAfter);
 const maxAge=feed.games?.some(g=>g.live)?180000:Math.max(180000,Math.min(900000,(Number.isFinite(poll)&&poll>0?poll:300)*2000+60000));
 const recent=value=>{const age=now-timestamp(value);return Number.isFinite(age)&&age>=-60000&&age<=maxAge};
 const expired=['source','partial'].includes(feed.status)&&!recent(feed.checkedAt);
 const status=expired?'saved':feed.status;
 return {...feed,status,games:(feed.games||[]).map(g=>{
  const asOf=g.asOf||feed.checkedAt;
  const fresh=!expired&&['source','partial'].includes(status)&&(g.feedStatus||status)==='source'&&recent(asOf);
  return {...g,asOf,feedStatus:fresh?'source':'saved'};
 }),standings:Object.fromEntries(Object.entries(feed.standings||{}).map(([k,v])=>[k,expired?{...v,status:'saved'}:v]))};
}
function live(game){return game?.feedStatus==='source'&&game.live===true&&game.final!==true}
window.HubScoreFreshness={qualify,live};
})();
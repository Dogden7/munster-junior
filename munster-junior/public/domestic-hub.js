(()=>{
 'use strict';
 const query=selector=>document.querySelector(selector);
 const element=(tag,text,className)=>{
  const node=document.createElement(tag);
  if(text!==undefined&&text!==null)node.textContent=text;
  if(className)node.className=className;
  return node;
 };
 let state={data:null,division:'1',club:'',label:'Loading competition…',sheets:{},openSheets:new Set(),sheetLoading:new Set(),sheetErrors:{}};
 let view='results';
 const views=['results','fixtures','table','club'];
 const shortName=name=>String(name??'').replace(/ RFC 1st XV$/,'');
 function has(collection,key){
  if(collection instanceof Set)return collection.has(key);
  if(Array.isArray(collection))return collection.includes(key);
  return !!collection?.[key];
 }
 const points=raw=>/^\d+/.exec(String(raw??''))?.[0]||String(raw??'')||'—';
 function clubName(name){
  const fullName=String(name??'');
  const club=element('span',null,'club-name');
  const logo=window.MJ_LOGOS?.[fullName]||window.MJ_LOGOS?.[fullName.replace(/ (?:2nd|3rd) XV$/,' 1st XV')];
  if(logo){
   const image=element('img',null,'club-crest');
   image.src=logo;image.alt='';image.width=36;image.height=36;
   club.append(image);
  }else{
   const initials=shortName(fullName).split(/\s+/).slice(0,2).map(word=>word[0]||'').join('');
   const badge=element('span',initials,'club-initials');
   badge.setAttribute('aria-hidden','true');club.append(badge);
  }
  club.append(element('span',shortName(fullName)));
  return club;
 }
 function scoreWithTries(raw,className){
  const score=element('span',points(raw),className);
  const tries=/\(\s*(\d+)/.exec(String(raw??''))?.[1];
  if(tries!==undefined)score.append(element('span','('+tries+'T)','try-count'));
  return score;
 }
 function resultScore(match){
  const score=element('span',null,'domestic-result-score');
  const home=points(match.homeScore),away=points(match.awayScore);
  const comparable=/^\d+$/.test(home)&&/^\d+$/.test(away);
  const homeWins=comparable&&Number(home)>Number(away),awayWins=comparable&&Number(away)>Number(home);
  const homeClass=homeWins?'score-win':awayWins?'score-loss':'score-draw';
  const awayClass=awayWins?'score-win':homeWins?'score-loss':'score-draw';
  score.append(scoreWithTries(match.homeScore,homeClass),element('span',' – ','score-separator'),scoreWithTries(match.awayScore,awayClass));
  return score;
 }
 function table(rows){
  const wrap=element('div',null,'season-table-scroll domestic-table-wrap');
  const table=element('table',null,'season-table domestic-table'),head=element('thead'),header=element('tr');
  for(const label of ['#','Club','P','W','D','L','BP','Pts']){
   const cell=element('th',label);cell.scope='col';header.append(cell);
  }
  head.append(header);table.append(head);
  const body=element('tbody');
  for(const standing of rows){
   const row=element('tr');
   if(standing.team===state.club)row.classList.add('favorite','munster-row');
   row.append(element('td',standing.position));
   const name=element('td');name.append(clubName(standing.team));row.append(name);
   for(const value of [standing.played,standing.won,standing.drawn,standing.lost,standing.bonus,standing.points])row.append(element('td',value??'—'));
   body.append(row);
  }
  table.append(body);wrap.append(table);return wrap;
 }
 function sheetMarkup(match,sheet){
  const content=element('div',null,'sheet-lineup');
  if(sheet.stale)content.append(element('p','Live connection unavailable. Showing saved team sheet.','sheet-note'));
  const headings=element('div',null,'sheet-row sheet-headings');
  headings.append(element('h4',shortName(match.home)),element('h4',shortName(match.away)));content.append(headings);
  if(!sheet.home.length||!sheet.away.length){
   const missing=element('div',null,'sheet-row sheet-missing');
   missing.append(element('p',!sheet.home.length?'Team sheet not yet published.':''),element('p',!sheet.away.length?'Team sheet not yet published.':''));content.append(missing);
  }
  const numbers=[...new Set([...sheet.home,...sheet.away].map(player=>player.number))].sort((a,b)=>a-b);
  let replacements=false;
  for(const number of numbers){
   if(number>15&&!replacements){replacements=true;content.append(element('h4','Replacements','sheet-divider'))}
   const row=element('div',null,'sheet-row');
   for(const [team,players] of [[match.home,sheet.home],[match.away,sheet.away]]){
    const player=players.find(entry=>entry.number===number),cell=element('div',null,'sheet-player');
    cell.setAttribute('aria-label',shortName(team));
    cell.append(element('b',number),element('span',player?.name||'—'));row.append(cell);
   }
   content.append(row);
  }
  return content;
 }
 function teamSheet(match,division){
  const id=String(match.fixtureId),details=element('details',null,'domestic-sheet team-sheet');
  details.dataset.sheet=id;
  const summary=element('summary','Team Sheet'),content=element('div',null,'sheet-content sheet-body');
  details.append(summary,content);
  const sheet=state.sheets?.[id];
  if(sheet&&Array.isArray(sheet.home)&&Array.isArray(sheet.away))content.append(sheetMarkup(match,sheet));
  if(has(state.sheetLoading,id))content.append(element('p','Checking published team sheet…','sheet-loading'));
  else if(state.sheetErrors?.[id])content.append(element('p',state.sheetErrors[id],'sheet-error'));
  else if(!sheet)content.append(element('p','Loading team sheet…'));
  details.open=has(state.openSheets,id);
  details.addEventListener('toggle',()=>{
   if(!details.isConnected||details.open===has(state.openSheets,id))return;
   document.dispatchEvent(new CustomEvent('hub-domestic-sheet-toggle',{detail:{division,id,open:details.open}}));
  });
  return details;
 }
 function matchRow(match,division=state.division,options={}){
  const card=element('article',null,'domestic-game');
  const home=element('div',null,'domestic-team'),away=element('div',null,'domestic-team away');
  home.append(clubName(match.home));away.append(clubName(match.away));
  const score=element('div',null,'domestic-score');
  if(match.type==='results')score.append(resultScore(match));
  else score.textContent=match.time||'TBC';
  const venue=match.venue||'Venue TBC';
  const meta=element('div',venue+(match.comment?' · '+match.comment:''),'domestic-meta');
  card.append(home,score,away,meta);
  if(options.teamSheet!==false&&match.type==='results'&&/^\d{1,12}$/.test(String(match.fixtureId)))card.append(teamSheet(match,division));
  return card;
 }
 const datePicker=query('#domestic-date');
 datePicker.onchange=()=>{
  const heading=query('#domestic-board').querySelectorAll('.domestic-date')[datePicker.selectedIndex-1];
  if(heading){
   heading.scrollIntoView({block:'start'});
   heading.focus({preventScroll:true});
  }
  datePicker.selectedIndex=0;
 };
 for(const selector of ['#division','#club']){
  query(selector).addEventListener('change',()=>{
   if(query('.domestic-main').getBoundingClientRect().top<0)window.scrollTo(0,0);
  });
 }
 function render(){
  const root=query('#domestic-board');
  root.replaceChildren();
  query('#date-picker').hidden=true;
  datePicker.replaceChildren(new Option('Select a date',''));
  query('#domestic-board-status').textContent=state.label||'';
  for(const button of document.querySelectorAll('[data-domestic-view]'))button.setAttribute('aria-pressed',String(button.dataset.domesticView===view));
  query('#club-profile').hidden=view!=='club';
  query('#domestic-content').hidden=view==='club';
  if(view==='club')return;
  if(!state.data){root.append(element('p','No saved data for this league. Reconnect and tap Refresh.','domestic-empty'));return}
  if(view==='table'){
   const groups=[...new Set(state.data.table.map(standing=>standing.group||''))];
   for(const group of groups){
    root.append(element('h3',group||'The standings','domestic-heading'));
    root.append(table(state.data.table.filter(standing=>(standing.group||'')===group)));
   }
   return;
  }
  const matches=state.data.matches.filter(match=>match.type===view&&(!state.club||match.home===state.club||match.away===state.club)).sort((a,b)=>(Date.parse(a.date)-Date.parse(b.date))*(view==='results'?-1:1));
  if(!matches.length){root.append(element('p','No '+view+' published for this selection.','domestic-empty'));return}
  let lastDate='';
  for(const match of matches){
   if(lastDate!==match.date){
    lastDate=match.date;
    const heading=element('h3',match.date,'domestic-date');
    heading.tabIndex=-1;
    root.append(heading);
    datePicker.add(new Option(match.date,match.date));
   }
   root.append(matchRow(match,state.division));
  }
  query('#date-picker').hidden=datePicker.options.length<3;
 }
 function setView(value){view=views.includes(value)?value:'results';render()}
 function route(){
  if(location.hash.slice(1).split('?')[0]==='clubs')setView(new URLSearchParams(location.hash.split('?')[1]).get('view'));
 }
 window.HubDomestic={
  update(next){state=next;render()},
  setView,clubName,resultScore,matchRow,sheetMarkup,shortName,
  getView:()=>view
 };
 for(const button of document.querySelectorAll('[data-domestic-view]')){
  button.onclick=()=>{
   const params=new URLSearchParams(location.hash.split('?')[1]);params.set('view',button.dataset.domesticView);
   const next='#clubs?'+params;
   if(location.hash===next)setView(button.dataset.domesticView);else location.hash=next;
  };
 }
 window.addEventListener('hashchange',route);
 if(window.HubDomesticState)state=window.HubDomesticState;
 route();render();
})();

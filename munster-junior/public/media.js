(()=>{
'use strict';
const q=s=>document.querySelector(s);
function el(tag,txt,cls){
 const n=document.createElement(tag);
 if(txt!=null)n.textContent=txt;
 if(cls)n.className=cls;
 return n;
}
const isVideo=id=>typeof id==='string'&&/^[\w-]{11}$/.test(id);
const valid=v=>v&&isVideo(v.id)&&typeof v.title==='string'&&Number.isFinite(Date.parse(v.date));
function card(v){
 const button=el('button',null,'video-card');
 button.type='button';
 button.dataset.video=v.id;
 button.setAttribute('aria-haspopup','dialog');
 const cover=el('span',null,'video-cover'),img=el('img');
 img.src='https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg';
 img.alt='';
 img.loading='lazy';
 img.decoding='async';
 img.referrerPolicy='no-referrer';
 img.addEventListener('error',()=>img.remove(),{once:true});
 const play=el('span','▶','play-icon');
 play.setAttribute('aria-hidden','true');
 cover.append(img,play);
 const copy=el('span',null,'video-copy');
 const date=new Date(v.date).toLocaleDateString('en-IE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Dublin'});
 copy.append(el('small',date+' · Official YouTube'),el('strong',v.title));
 button.append(cover,copy);
 return button;
}

const player=q('#video-player'),screen=q('#video-screen'),title=q('#video-title'),next=q('#video-next');
let playlist=[],index=0,opener=null;
function play(){
 const video=playlist[index];
 title.textContent=video.title;
 next.hidden=index>=playlist.length-1;
 screen.replaceChildren();
 function unavailable(){
  const note=el('div',null,'video-message');
  const retry=el('button','Try again');
  retry.type='button';
  retry.onclick=play;
  note.append(el('p',navigator.onLine?'The player couldn’t load.':'Connect to the internet to watch this video.'),retry);
  screen.replaceChildren(note);
 }
 if(!navigator.onLine){unavailable();return}
 // Load the privacy-enhanced embed only after the viewer chooses a video.
 const url=new URL('https://www.youtube-nocookie.com/embed/'+video.id);
 url.search=new URLSearchParams({playsinline:'1',autoplay:'1',rel:'0',origin:location.origin});
 const frame=el('iframe');
 frame.title=video.title;
 frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
 frame.allowFullscreen=true;
 frame.referrerPolicy='strict-origin-when-cross-origin';
 frame.src=url.href;
 frame.addEventListener('error',()=>{if(frame.isConnected)unavailable()},{once:true});
 screen.append(frame);
}
function closePlayer(back=true){
 if(!player.open)return;
 // Removing the frame stops audio even when Safari keeps this page in history.
 screen.replaceChildren();
 player.close();
 playlist=[];
 opener?.focus({preventScroll:true});
 opener=null;
 if(back&&history.state?.hubVideo)history.back();
}
document.addEventListener('click',event=>{
 const button=event.target.closest('button[data-video]');
 if(!button||!isVideo(button.dataset.video)||player.open)return;
 const group=button.closest('#home-videos, #media-videos');
 const items=group?[...group.querySelectorAll('button[data-video]')]:[button];
 playlist=items.filter(item=>isVideo(item.dataset.video)).map(item=>({
  id:item.dataset.video,title:item.dataset.videoTitle||item.querySelector('strong')?.textContent||'Munster TV'
 }));
 index=playlist.findIndex(v=>v.id===button.dataset.video);
 opener=button;
 if(!history.state?.hubVideo)history.pushState({hubVideo:true},'',location.href);
 player.showModal();
 play();
});
q('#video-close').onclick=()=>closePlayer();
next.onclick=()=>{
 if(index+1>=playlist.length)return;
 index++;
 play();
 if(next.hidden)q('#video-close').focus({preventScroll:true});
};
player.addEventListener('cancel',e=>{e.preventDefault();closePlayer()});
player.addEventListener('click',e=>{if(e.target===player)closePlayer()});
window.addEventListener('popstate',()=>closePlayer(false));
window.addEventListener('hashchange',()=>closePlayer(false));
window.addEventListener('pagehide',()=>closePlayer(false));

let busy=false;
async function refresh(){
 if(busy)return;
 busy=true;
 try{
  const r=await fetch('/api/media',{signal:AbortSignal.timeout(10000)});
  if(!r.ok)return;
  const v=await r.json();
  if(!Array.isArray(v.items)||!v.items.length||!v.items.every(valid))return;
  q('#home-videos').replaceChildren(...v.items.slice(0,4).map(card));
  q('#media-videos').replaceChildren(...v.items.map(card));
  q('#video-status').textContent=v.status==='source'?'From Munster Rugby’s official YouTube channel':v.status==='saved'?'Saved channel listings':'Selected highlights from Munster Rugby';
  q('#video-heading').textContent=v.status==='source'?'Latest videos':v.status==='saved'?'Saved videos':'Selected highlights';
 }catch{}finally{busy=false}
}
document.querySelectorAll('.video-cover img').forEach(img=>img.addEventListener('error',()=>img.remove(),{once:true}));
q('#refresh').addEventListener('click',refresh);
refresh();
})();

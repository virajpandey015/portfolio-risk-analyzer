// Homepage motion: the pause control (via #home.scene-paused), card graphics that play once on arrival, and two pointer effects.
export function mountVoid(home){
 const button=home.querySelector('#motion');
 let paused=false;
 function sync(){
  home.classList.toggle('scene-paused',paused);
  button.setAttribute('aria-pressed',String(paused));
  button.setAttribute('aria-label',paused?'Resume scene motion':'Pause scene motion');
  button.querySelector('.motion-label').textContent=paused?'Play motion':'Pause motion';
 }
 // Cards already seen stay finished, so Play does not draw them again.
 button.onclick=()=>{paused=!paused;if(!paused)home.querySelectorAll('.lp-card.seen').forEach(card=>card.classList.add('done'));sync();};
 button.closest('.void-controls').hidden=false;
 sync();
 const seen=new IntersectionObserver(entries=>{for(const {isIntersecting,target} of entries)if(isIntersecting){target.classList.add('seen');seen.unobserve(target);}},{threshold:.2});
 home.querySelectorAll('.lp-card').forEach(card=>seen.observe(card));
 const mouse=matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
 const cta=home.querySelector('.lp-hero .lp-actions .lp-gold'),close=home.querySelector('.lp-close');
 // At most 5px across and 3px down, so the pull never passes 6px even toward a corner.
 const pull=(at,size,most)=>Math.max(-1,Math.min(1,at/size*2-1))*most+'px';
 cta.onpointermove=e=>{if(!mouse.matches)return;const b=cta.getBoundingClientRect();cta.style.translate=pull(e.clientX-b.left,b.width,5)+' '+pull(e.clientY-b.top,b.height,3);};
 cta.onpointerleave=()=>{cta.style.translate='';};
 close.onpointermove=e=>{if(!mouse.matches)return;const b=close.getBoundingClientRect();close.style.setProperty('--x',e.clientX-b.left+'px');close.style.setProperty('--y',e.clientY-b.top+'px');};
 return sync;
}

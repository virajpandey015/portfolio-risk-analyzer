const home=document.querySelector('#home'),app=document.querySelector('#app'),page=document.querySelector('#page');
const routeTitles={overview:'Your portfolio. Let’s take a look.',replay:'Two timelines. One history.',detective:'Follow the evidence.',tradeoff:'Change one thing. Notice the tradeoff.',risk:'Where the weight sits.',stress:'A rough day. On paper first.',import:'Bring your portfolio.',data:'Keep your workings.',assistant:'A second pair of questions.',game:'Three cards. Fifteen minutes.'};
let cleanup=()=>{},ticket=0,controller=null;
function moduleFor(route){return ['assistant','game'].includes(route)?'./learning.mjs':'./research.mjs';}
async function navigate(){
 controller?.abort();controller=new AbortController();const signal=controller.signal;
 const id=++ticket,route=location.hash.replace(/^#\//,'')||'home';
 cleanup();cleanup=()=>{};
 if(!routeTitles[route]){home.hidden=false;app.hidden=true;document.title='Portfolio Lab · The after-hours notebook';return;}
 home.hidden=true;app.hidden=false;
 document.querySelectorAll('aside a').forEach(a=>{if(a.hash==='#/'+route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 page.replaceChildren();const heading=document.createElement('h1');heading.textContent=routeTitles[route];page.append(heading);
 document.title=routeTitles[route]+' · Portfolio Lab';
 try{const module=await import(moduleFor(route));if(id!==ticket)return;const done=await module.render(route,page,{signal})||(()=>{});if(id!==ticket)done();else cleanup=done;}
 catch(e){if(id!==ticket)return;const p=document.createElement('p');p.className='error';p.textContent='This view could not load. Your current study is still in this tab. Check your connection and retry.';page.append(p);const b=document.createElement('button');b.textContent='Retry opening this view';b.onclick=navigate;page.append(b);}
}
document.querySelector('#motion').onclick=e=>{const paused=document.body.classList.toggle('paused'),button=e.currentTarget,label=paused?'Resume scene motion':'Pause scene motion';button.querySelector('.visually-hidden').textContent=label;button.querySelector('.motion-glyph').textContent=paused?'▷':'Ⅱ';button.title=label;button.setAttribute('aria-pressed',String(paused));};
let light=0;document.querySelector('#lighting').onclick=e=>{light=(light+1)%3;document.body.classList.toggle('light-warm',light===1);document.body.classList.toggle('light-moon',light===2);e.target.textContent='Room light · '+['Evening','Warm lamp','Moonlit'][light];};
const warm=new Set();function prewarm(event){const a=event.target.closest('a[href^="#/"]');if(!a)return;const route=a.hash.slice(2);if(!routeTitles[route])return;const file=moduleFor(route);if(!warm.has(file)){warm.add(file);import(file).catch(()=>warm.delete(file));}}
document.addEventListener('pointerover',prewarm,{passive:true});document.addEventListener('focusin',prewarm);
window.addEventListener('hashchange',navigate);navigate();

let dark=false;try{dark=localStorage.getItem('portfolio-theme')==='dark';}catch{}
function theme(){document.body.classList.toggle('theme-dark',dark);document.querySelector('#theme').textContent=dark?'Light mode':'Dark mode';document.querySelector('#theme').setAttribute('aria-pressed',String(dark));}
document.querySelector('#theme').onclick=()=>{dark=!dark;try{localStorage.setItem('portfolio-theme',dark?'dark':'light');}catch{}theme();};theme();

function warmNotebook(){
 const connection=navigator.connection;
 if(home.hidden||document.visibilityState!=='visible'||connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType))return;
 import('./research.mjs').then(module=>module.preload()).catch(()=>{});
}
function scheduleWarmup(){if('requestIdleCallback' in window)requestIdleCallback(warmNotebook,{timeout:1200});else setTimeout(warmNotebook,300);}
if(document.readyState==='complete')scheduleWarmup();else window.addEventListener('load',scheduleWarmup,{once:true});

document.querySelector('#rain').onclick=e=>{const raining=document.body.classList.toggle('rainy');e.target.setAttribute('aria-pressed',String(raining));e.target.textContent='Rain at the window · '+(raining?'On':'Off');};

document.querySelector('#notes').onclick=e=>{const hidden=document.body.classList.toggle('hide-notes');e.currentTarget.textContent=hidden?'Show analyst notes':'Hide analyst notes';e.currentTarget.setAttribute('aria-pressed',String(hidden));};

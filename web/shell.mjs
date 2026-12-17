const home=document.querySelector('#home'),app=document.querySelector('#app'),page=document.querySelector('#page'),tabs=document.querySelector('.notebook-tabs');
const routeTitles={overview:'Overview',replay:'Time Machine',detective:'Risk Detective',tradeoff:'Tradeoff Lab',risk:'Risk & allocation',stress:'Stress lab',import:'Bring your portfolio',data:'Data & report',assistant:'AI studio',game:'Portfolio game'};
let cleanup=()=>{},ticket=0,controller=null;
const homeTitle=document.title;
const buildRevision=new URL(import.meta.url).pathname.match(/shell\.([a-f0-9]{12})\.mjs$/)?.[1];
function moduleFor(route){return ['assistant','game'].includes(route)?'./learning.mjs':'./research.mjs';}
function revealCurrentTab(){
 const active=tabs.querySelector('[aria-current=page]');
 if(tabs.hidden||!active)return;
 const nav=tabs.getBoundingClientRect(),item=active.getBoundingClientRect();
 const end=nav.left+tabs.clientWidth;
 if(item.left<nav.left)tabs.scrollLeft-=Math.ceil(nav.left-item.left+4);
 else if(item.right>end)tabs.scrollLeft+=Math.ceil(item.right-end+4);
}
async function navigate(){
 controller?.abort();controller=new AbortController();const signal=controller.signal;
 const id=++ticket,route=location.hash.replace(/^#\//,'')||'home',focusOrigin=document.activeElement;
 cleanup();cleanup=()=>{};
 if(!Object.hasOwn(routeTitles,route)){home.hidden=false;app.hidden=true;document.title=homeTitle;if(!location.hash||location.hash==='#/'){window.scrollTo(0,0);}return;}
 home.hidden=true;app.hidden=false;
 document.querySelectorAll('.notebook-tabs a').forEach(a=>{if(a.hash==='#/'+route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 document.querySelectorAll('[data-desk]').forEach(a=>a.setAttribute('aria-current',a.dataset.desk===(['assistant','game'].includes(route)?route:'research')?'page':'false'));
 tabs.hidden=['assistant','game'].includes(route);
 revealCurrentTab();
 document.querySelector('#study-controls').hidden=['assistant','game','import'].includes(route);
 document.body.classList.remove('controls-open');document.querySelector('#toggle-controls').setAttribute('aria-expanded','false');
 page.setAttribute('aria-busy','true');window.scrollTo(0,0);page.replaceChildren();const heading=document.createElement('h1');heading.textContent=routeTitles[route];page.append(heading);
 document.title=routeTitles[route]+' · Portfolio Lab';
 try{const module=await import(moduleFor(route));if(id!==ticket)return;const done=await module.render(route,page,{signal})||(()=>{});if(id!==ticket)done();else{cleanup=done;page.setAttribute('aria-busy','false');const heading=page.querySelector('h1');if(heading){heading.tabIndex=-1;if(document.activeElement===focusOrigin||document.activeElement===document.body)heading.focus({preventScroll:true});}revealCurrentTab();}}
 catch(e){
  if(id!==ticket)return;page.setAttribute('aria-busy','false');const p=document.createElement('p');p.className='error';p.setAttribute('role','alert');p.textContent='This view could not load. Your current study is still in this tab. Check your connection and retry.';page.append(p);const b=document.createElement('button');b.textContent='Retry opening this view';b.onclick=navigate;page.append(b);
  const latest=await fetch('/performance-manifest.json',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])}).then(r=>r.ok?r.json():null).catch(()=>null);
  if(id!==ticket||!buildRevision||typeof latest?.revision!=='string'||! /^[a-f0-9]{12}$/.test(latest.revision)||latest.revision===buildRevision)return;
  p.className='notice';p.setAttribute('role','status');p.textContent='This tab is using an earlier version of Portfolio Lab. Your work is still in this tab.';
  const recovery=document.createElement('section');recovery.className='panel';recovery.setAttribute('aria-label','New version recovery');recovery.innerHTML='<h2>A newer version is available</h2><p>Save the applied study, research notes and its saved findings before reloading. Download chats and pinned comparisons from their own views.</p><div class="inline-actions"><button id="save-before-reload">Save research inputs</button><button id="reload-version" class="quiet">Reload latest version</button><a class="btn quiet" href="#/data">Open Data & report</a></div><p id="version-save-status" role="status"></p>';page.append(recovery);
  recovery.querySelector('#save-before-reload').onclick=async event=>{const button=event.currentTarget,status=recovery.querySelector('#version-save-status');button.disabled=true;try{const module=await import('./research.mjs');module.saveResearchInputs();status.textContent='Research input download prepared.';}catch{status.textContent='The inputs could not be saved here. Return to a view that already opened and use its download controls.';}finally{button.disabled=false;}};
  recovery.querySelector('#reload-version').onclick=()=>location.reload();
 }
}
document.querySelector('#motion').onclick=e=>{const paused=document.body.classList.toggle('paused'),button=e.currentTarget,label=paused?'Resume scene motion':'Pause scene motion';button.querySelector('.visually-hidden').textContent=label;button.querySelector('.motion-glyph').textContent=paused?'▷':'Ⅱ';button.title=label;button.setAttribute('aria-pressed',String(paused));};
const warm=new Set();function prewarm(event){const a=event.target.closest('a[href^="#/"]');if(!a)return;const route=a.hash.slice(2);if(!Object.hasOwn(routeTitles,route))return;const file=moduleFor(route);if(!warm.has(file)){warm.add(file);import(file).catch(()=>warm.delete(file));}}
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
function mountLab(){import('./home-lab.mjs').then(module=>module.mount(document.querySelector('#lab'))).catch(()=>{});}
function scheduleWarmup(){mountLab();if('requestIdleCallback' in window)requestIdleCallback(warmNotebook,{timeout:1200});else setTimeout(warmNotebook,300);}
// The bar floats once the headline has scrolled under it.
const bar=document.querySelector('.home-bar');new IntersectionObserver(([entry])=>bar.classList.toggle('float',!entry.isIntersecting&&entry.boundingClientRect.top<0),{rootMargin:'-64px 0px 0px'}).observe(document.querySelector('.hero h1'));
if(document.readyState==='complete')scheduleWarmup();else window.addEventListener('load',scheduleWarmup,{once:true});

document.querySelector('#rain').onclick=e=>{const raining=document.body.classList.toggle('rainy');e.target.setAttribute('aria-pressed',String(raining));e.target.textContent='Rain at the window · '+(raining?'On':'Off');};

document.querySelector('#notes').onclick=e=>{const hidden=document.body.classList.toggle('hide-notes');e.currentTarget.textContent=hidden?'Show analyst notes':'Hide analyst notes';e.currentTarget.setAttribute('aria-pressed',String(hidden));};

document.querySelector('#toggle-controls').onclick=e=>{const open=document.body.classList.toggle('controls-open');e.currentTarget.setAttribute('aria-expanded',String(open));};

document.querySelector('.skip').onclick=e=>{e.preventDefault();const target=home.hidden?(page.querySelector('h1')||page):document.querySelector('#home-content');target.tabIndex=-1;target.focus();target.scrollIntoView({block:'start'});};

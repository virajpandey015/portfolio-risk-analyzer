import {mountVoid} from './void-field.mjs';
import {activeSection,features,selectSection,state} from './state.mjs';
const home=document.querySelector('#home'),app=document.querySelector('#app'),page=document.querySelector('#page');
const sidebar=document.querySelector('#research-sidebar'),menuButton=document.querySelector('#toggle-controls'),appHeader=document.querySelector('.app-header');
const routeTitles={overview:'Overview',guide:'Getting started',replay:'Time Machine',detective:'Risk Detective',tradeoff:'Tradeoff Lab',risk:'Risk & allocation',stress:'Stress lab',import:'Upload your portfolio',saved:'Saved studies',account:'Your account',stock:'Stock research',paper:'Paper trading',data:'Data & report',assistant:'AI studio',game:'Portfolio game',stories:'Story Mode',chapter:'Current story',journal:'Story journal'};
const routes={understanding:['overview','guide','replay','detective','tradeoff','risk','stress','data','assistant','game'],portfolio:['import','saved','account','overview','risk','stress','replay','detective','tradeoff','data','stock','paper'],story:['stories','chapter','journal']};
const lastRoute={understanding:'overview',portfolio:'import',story:'stories'};
const sectionLinks=[...document.querySelectorAll('.main-sections [data-section]')];
let cleanup=()=>{},ticket=0,controller=null;
const homeTitle=document.title,updateVoid=mountVoid(home);
const buildRevision=new URL(import.meta.url).pathname.match(/shell\.([a-f0-9]{12})\.mjs$/)?.[1];
function moduleFor(route,signIn){
 if(signIn||route==='account')return './account.mjs';
 if(routes.story.includes(route))return './story-mode.mjs';
 if(route==='stock'||route==='paper')return './stock-desk.mjs';
 if(route==='saved')return './saves.mjs';
 return ['assistant','game'].includes(route)?'./learning.mjs':'./research.mjs';
}
function resolveWorkspaceRoute(hash){
 if(!hash.startsWith('#/'))return null;
 const [first,second,...rest]=hash.slice(2).split('/');if(rest.length)return null;
 if(Object.hasOwn(routes,first)){const route=second||lastRoute[first];return routes[first].includes(route)?{section:first,route}:null;}
 if(!Object.hasOwn(routeTitles,first)||second)return null;
 const section=routes.story.includes(first)?'story':['import','saved','account','stock','paper'].includes(first)?'portfolio':['guide','assistant','game'].includes(first)||activeSection==='story'?'understanding':activeSection;
 return {section,route:first};
}
function resolveRoute(hash){
 const [path,query]=hash.split('?');
 if(path!=='#/sign-in')return resolveWorkspaceRoute(hash);
 const next=new URLSearchParams(query).get('next')||'';
 return {...(resolveWorkspaceRoute('#/'+next)||{section:'understanding',route:'overview'}),signIn:true};
}
function titleFor(section,route){return section==='portfolio'&&route==='overview'?'Risk overview':section==='portfolio'&&route==='stress'?'Stress scenarios':routeTitles[route];}
// The current link in the header, then in the sidebar.
const marked=()=>['.main-sections','.section-nav'].map(nav=>app.querySelector(nav+' [aria-current]'));
function showSection(section,route){
 const was=marked();
 const changed=app.dataset.section!==section;app.dataset.section=section;app.dataset.route=route;lastRoute[section]=route;
 if(changed)sidebar.scrollTop=0;
 for(const link of sectionLinks){const name=link.dataset.section;link.href='#/'+name+'/'+lastRoute[name];if(name===section)link.setAttribute('aria-current','true');else link.removeAttribute('aria-current');}
 document.querySelectorAll('[data-section-nav]').forEach(group=>{group.hidden=group.dataset.sectionNav!==section;for(const link of group.querySelectorAll('a[data-route]')){if(!group.hidden&&link.dataset.route===route)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}});
 const group=document.querySelector('[data-section-nav='+section+']');
 for(const name of ['kicker','name','description'])document.querySelector('#section-'+name).textContent=group.dataset[name];
 document.querySelector('#study-controls').hidden=section==='story'||['assistant','game','guide','import','saved','account','stock','paper'].includes(route)||(section==='portfolio'&&!state.study);
 document.querySelector('#import-guide').hidden=route!=='import';
 marked().forEach((link,i)=>slideMarker(was[i],link));
}
// Keep the workspace styles off the critical landing-page path.
let workspaceStyles,slideMarker=()=>{};
function loadWorkspaceStyles(){
 import('./slide.mjs').then(module=>{slideMarker=module.slideMarker;}).catch(()=>{});
 return workspaceStyles??=new Promise((resolve,reject)=>{
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./workspace-theme.css',import.meta.url).href;
  sheet.onload=resolve;sheet.onerror=()=>{workspaceStyles=null;sheet.remove();reject(new Error('Workspace styles could not load.'));};document.head.append(sheet);
 });
}
// Asked once per page load. A failed check is forgotten, so Retry asks again and nobody is let in by accident.
let account;
function checkAccount(){
 return account??=fetch('/api/me',{cache:'no-store',signal:AbortSignal.timeout(10000)}).then(async reply=>{
  if(!reply.ok)throw Error();const me=await reply.json();
  features.ai=me.ai===true;document.querySelector('#assistant-link').hidden=!features.ai;
  if(me.user){document.querySelector('#account-name').textContent=me.user.name||me.user.email;document.querySelector('#account').hidden=document.querySelector('#saved-link').hidden=false;}
  return me;
 }).catch(()=>{account=null;throw Object.assign(Error(),{account:true});});
}
// Loaded only for someone signed in. Their saved work arrives before the section opens.
let saves;
async function openSaved(me,section,route){if(!me.user||route==='account')return;saves=await import('./saves.mjs');await saves.start(me.user.id,route==='game'?'game':section);}
// Every open tab goes back to a fresh homepage, so nobody's work is left on a shared computer.
const tabs=new BroadcastChannel('account'),leave=()=>{saves?.stopWarning();location.replace('/');};tabs.onmessage=leave;
document.querySelector('#sign-out').onclick=async event=>{
 const button=event.currentTarget,status=document.querySelector('#account-status');button.disabled=true;status.textContent='Signing out…';
 if(saves&&!await saves.flush()&&!button.dataset.anyway){button.dataset.anyway='1';button.disabled=false;status.textContent='Your latest changes are not saved. Download your work first, or press Sign out again to lose them.';return;}
 try{if(!(await fetch('/api/account',{method:'POST',signal:AbortSignal.timeout(15000)})).ok)throw Error();tabs.postMessage('out');leave();}
 catch{status.textContent='Sign-out did not work. You are still signed in. Check your connection and try again.';button.disabled=false;delete button.dataset.anyway;}
};
async function navigate(){
 controller?.abort();controller=new AbortController();const signal=controller.signal;
 const id=++ticket,target=resolveRoute(location.hash),focusOrigin=document.activeElement;
 cleanup();cleanup=()=>{};
 closeMenu();
 if(!target){home.hidden=false;app.hidden=true;updateVoid();document.title=homeTitle;if(!location.hash||location.hash==='#/'){window.scrollTo(0,0);}return;}
 const {section,route,signIn}=target,canonical='#/'+section+'/'+route;
 if(!signIn&&location.hash!==canonical)history.replaceState(null,'',canonical);
 if(!signIn){selectSection(section);showSection(section,route);}
 home.hidden=true;app.hidden=false;updateVoid();app.toggleAttribute('data-locked',Boolean(signIn));
 const fromMobileMenu=focusOrigin?.closest('#research-sidebar')&&matchMedia('(max-width:700px)').matches;
 const title=signIn?'Sign in':titleFor(section,route);
 page.setAttribute('aria-busy','true');window.scrollTo(0,0);page.replaceChildren();const heading=document.createElement('h1');heading.textContent=title;page.append(heading);
 document.title=title+' · Portfolio Lab';
 const view=import(moduleFor(route,signIn));view.catch(()=>{});
 try{
  const [me]=await Promise.all([checkAccount(),loadWorkspaceStyles()]);
  if(id!==ticket)return;
  if(signIn){
   if(!me.accounts||me.user){location.replace(me.accounts?canonical:'#/');return;}
  }else{
   if(me.accounts&&!me.user){
    location.replace('#/sign-in?'+new URLSearchParams({next:section+'/'+route}));return;
   }
   if(route==='assistant'&&!features.ai||route==='account'&&!me.accounts){location.replace('#/understanding/overview');return;}
   await openSaved(me,section,route);if(id!==ticket)return;
   showSection(section,route);saves?.show();
  }
  const module=await view;if(id!==ticket)return;
  const done=await module.render(route,page,{signal,section,user:me.user,emailKey:me.emailKey})||(()=>{});
  if(id!==ticket){done();return;}
  cleanup=done;page.setAttribute('aria-busy','false');
  const heading=page.querySelector('h1');
  if(heading){
   heading.tabIndex=-1;
   if(signIn||fromMobileMenu||document.activeElement===focusOrigin||document.activeElement===document.body)heading.focus({preventScroll:true});
  }
 }
 catch(e){
  if(id!==ticket)return;page.setAttribute('aria-busy','false');const p=document.createElement('p');p.className='error';p.setAttribute('role','alert');p.textContent=e.account?'We can’t reach accounts right now. Anything open is still in this tab. Check your connection and retry.':'This view could not load. Your current study is still in this tab. Check your connection and retry.';page.append(p);const b=document.createElement('button');b.textContent='Retry opening this view';b.onclick=navigate;page.append(b);
  const latest=await fetch('/performance-manifest.json',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])}).then(r=>r.ok?r.json():null).catch(()=>null);
  if(section==='story'||id!==ticket||!buildRevision||typeof latest?.revision!=='string'||! /^[a-f0-9]{12}$/.test(latest.revision)||latest.revision===buildRevision)return;
  p.className='notice';p.setAttribute('role','status');p.textContent='This tab is using an earlier version of Portfolio Lab. Your work is still in this tab.';
  const recovery=document.createElement('section');recovery.className='panel';recovery.setAttribute('aria-label','New version recovery');recovery.innerHTML='<h2>A newer version is available</h2><p>Save the applied study, research notes and its saved findings before reloading. Download chats and pinned comparisons from their own views.</p><div class="inline-actions"><button id="save-before-reload">Save research inputs</button><button id="reload-version" class="quiet">Reload latest version</button><a class="btn quiet" href="#/data">Open Data & report</a></div><p id="version-save-status" role="status"></p>';page.append(recovery);
  recovery.querySelector('#save-before-reload').onclick=async event=>{const button=event.currentTarget,status=recovery.querySelector('#version-save-status');button.disabled=true;try{const module=await import('./research.mjs');if(signal.aborted||id!==ticket)return;module.saveResearchInputs();status.textContent='Research input download prepared.';}catch{status.textContent='The inputs could not be saved here. Return to a view that already opened and use its download controls.';}finally{button.disabled=false;}};
  recovery.querySelector('#reload-version').onclick=()=>location.reload();
 }
}
const warm=new Set();function prewarm(event){const a=event.target.closest('a[href^="#/"]');if(!a)return;const target=resolveRoute(a.hash);if(!target)return;loadWorkspaceStyles().catch(()=>{});const file=moduleFor(target.route,target.signIn);if(!warm.has(file)){warm.add(file);import(file).catch(()=>warm.delete(file));}}
document.addEventListener('pointerover',prewarm,{passive:true});document.addEventListener('focusin',prewarm);
let dark=true;try{dark=localStorage.getItem('portfolio-theme')!=='light';}catch{}
const themeButtons=document.querySelectorAll('.theme-switch');
function theme(){
 document.body.classList.toggle('theme-dark',dark);document.body.classList.toggle('theme-light',!dark);
 document.querySelector('meta[name=theme-color]').content=dark?'#050C09':'#F3EEE2';
 for(const button of themeButtons){button.textContent=dark?'Light mode':'Dark mode';button.hidden=false;}
}
for(const button of themeButtons)button.onclick=()=>{dark=!dark;try{localStorage.setItem('portfolio-theme',dark?'dark':'light');}catch{}theme();};
theme();
const motion=document.querySelector('#motion'),workspaceMotion=document.querySelector('#workspace-motion');
function syncMotion(){const paused=home.classList.contains('scene-paused');workspaceMotion.textContent=paused?'Resume backdrop':'Pause backdrop';workspaceMotion.setAttribute('aria-pressed',String(paused));const storyMotion=page.querySelector('.story-motion');if(storyMotion){storyMotion.textContent=paused?'Resume motion':'Pause motion';storyMotion.setAttribute('aria-label',paused?'Resume scene motion':'Pause scene motion');storyMotion.setAttribute('aria-pressed',String(paused));}}
motion.addEventListener('click',syncMotion);workspaceMotion.onclick=()=>motion.click();
window.addEventListener('hashchange',navigate);navigate();

function warmNotebook(){
 const connection=navigator.connection;
 if(home.hidden||document.visibilityState!=='visible'||connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType))return;
 loadWorkspaceStyles().catch(()=>{});import('./research.mjs').then(module=>module.preload()).catch(()=>{});
}
const lpNav=document.querySelector('.lp-nav'),lpAxis=document.querySelector('.lp-axis');
// The nav turns solid once you scroll; the backdrop's price axis pans down with the page and ends at its 0.00 baseline.
if(lpNav){let queued=false;const onScroll=()=>{queued=false;lpNav.classList.toggle('lp-top',scrollY<24);const room=document.documentElement.scrollHeight-innerHeight;if(lpAxis)lpAxis.style.transform='translateY('+(-135*(room>0?Math.min(1,scrollY/room):0)).toFixed(2)+'vh)';};
 onScroll();addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(onScroll);}},{passive:true});addEventListener('resize',onScroll);}
function mountLab(){import('./home-lab.mjs').then(module=>module.mount(document.querySelector('#lab'))).catch(()=>{});}
function scheduleWarmup(){mountLab();if('requestIdleCallback' in window)requestIdleCallback(warmNotebook,{timeout:1200});else setTimeout(warmNotebook,300);}
if(document.readyState==='complete')scheduleWarmup();else window.addEventListener('load',scheduleWarmup,{once:true});

document.querySelector('#notes').onclick=e=>{const hidden=document.body.classList.toggle('hide-notes');e.currentTarget.textContent=hidden?'Show analyst notes':'Hide analyst notes';e.currentTarget.setAttribute('aria-pressed',String(hidden));};

function positionMenu(){sidebar.style.setProperty('--menu-top',appHeader.getBoundingClientRect().bottom+'px');}
function closeMenu(){document.body.classList.remove('controls-open');menuButton.setAttribute('aria-expanded','false');}
menuButton.onclick=()=>{
 if(document.body.classList.contains('controls-open')){closeMenu();return;}
 positionMenu();document.body.classList.add('controls-open');menuButton.setAttribute('aria-expanded','true');
 const selected=sidebar.querySelector('[aria-current=page]');
 if(selected){const item=selected.getBoundingClientRect(),box=sidebar.getBoundingClientRect();if(item.bottom>box.bottom)sidebar.scrollTop+=item.bottom-box.bottom+12;else if(item.top<box.top)sidebar.scrollTop-=box.top-item.top+12;}
};
window.addEventListener('resize',()=>{if(document.body.classList.contains('controls-open'))positionMenu();},{passive:true});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('controls-open')){closeMenu();menuButton.focus();}});

document.querySelector('.skip').onclick=e=>{e.preventDefault();const target=home.hidden?(page.querySelector('h1')||page):document.querySelector('#home-content');target.tabIndex=-1;target.focus();target.scrollIntoView({block:'start'});};

import {$} from './ui.mjs';
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
const problems={cancelled:'Sign-in was cancelled. You can try again.',failed:'Sign-in did not finish. Try again, and if it keeps failing, use another account.'};
const post=(path,body,method='POST')=>fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
function account(root,user){
 root.innerHTML='<header class="page-head"><h1 tabindex="-1">Your account</h1><p id="account-details"></p></header>'+
  '<section class="panel"><h2>Your saved work</h2><p>Open, rename or delete one item at a time. To keep a copy, open it and download it.</p><div class="inline-actions"><a class="btn" href="#/portfolio/saved">Saved studies</a><a class="btn quiet" href="/privacy/" target="_blank">Privacy and terms</a></div></section>'+
  '<section class="panel"><h2>Delete your account</h2><p>This deletes your account, every saved study, story and game round, and the record of what you used. It can’t be undone.</p><form id="delete-account" class="inline-actions"><label>Type “delete” to confirm<input name="word" autocomplete="off" autocapitalize="none" required></label><button class="quiet">Delete my account for good</button></form><p id="delete-status" role="status"></p></section>';
 $('#account-details',root).textContent=(user.name?user.name+' · ':'')+user.email;
 const form=$('#delete-account',root),status=$('#delete-status',root),button=$('button',form);
 form.onsubmit=async event=>{
  event.preventDefault();status.className='notice';
  if(form.word.value.trim().toLowerCase()!=='delete'){status.textContent='Type the word delete first. Nothing was deleted.';return;}
  button.disabled=true;status.className='';status.textContent='Deleting your account…';
  try{
   const reply=await post('/api/account',{owner:user.id},'DELETE'),result=await reply.json();
   if(reply.ok){
    // Then every open tab, this one included, goes back to a fresh homepage (shell.mjs). Sent first, Firefox can leave before showing this.
    alert('Your account and saved work are deleted.');new BroadcastChannel('account').postMessage('out');return;
   }
   status.textContent=result.error;
  }catch{status.textContent='We couldn’t confirm that. Check your connection and try again.';}
  status.className='notice';button.disabled=false;
 };
}
export function render(route,root,{section,user,signal}){
 if(user)return account(root,user);
 const thisYear=new Date().getFullYear(),options=values=>'<option value="">Choose</option>'+values.map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('');
 root.innerHTML='<form id="sign-in" class="panel sign-in" aria-labelledby="sign-in-title">'+
  '<header class="page-head"><h1 id="sign-in-title" tabindex="-1">Sign in or create an account</h1><p>Use Google to create an account or return to your saved studies, stories, and game rounds.</p></header>'+
  '<button id="sign-in-start" type="button" class="sign-in-primary" aria-controls="sign-in-age">Continue with Google</button>'+
  '<fieldset id="sign-in-age" hidden disabled><legend>Birth month and year</legend><div class="sign-in-fields">'+
  '<label>Month<select name="month" autocomplete="bday-month" required>'+options(months.map((name,i)=>[i+1,name]))+'</select></label>'+
  '<label>Year<select name="year" autocomplete="bday-year" required>'+options(Array.from({length:120},(_,i)=>[thisYear-i,thisYear-i]))+'</select></label>'+
  '</div><p class="muted">We use this to check your age and don’t store your answer.</p></fieldset>'+
  '<p id="sign-in-status" role="status"></p><button id="sign-in-continue" class="sign-in-primary" type="submit" hidden disabled>Continue to Google</button>'+
  '<p class="sign-in-demo"><a href="#/">Try the demo</a></p>'+
  '<p class="sign-in-terms muted">We keep your name, email, and saved work. By continuing, you agree to our <a href="/privacy/#terms">terms</a> and <a href="/privacy/">privacy policy</a>.</p></form>';
 const form=$('#sign-in',root),status=$('#sign-in-status',root),start=$('#sign-in-start',form),age=$('#sign-in-age',form),button=$('#sign-in-continue',form);
 start.onclick=()=>{
  start.hidden=true;
  age.hidden=age.disabled=button.hidden=button.disabled=false;
  status.textContent='';status.className='';
  form.month.focus();
 };
 const problem=new URLSearchParams(location.search).get('signin');
 if(problem){status.textContent=problems[problem]||problems.failed;history.replaceState(null,'',location.pathname+location.hash);}
 form.onsubmit=async event=>{
  event.preventDefault();if(age.disabled||button.disabled)return;
  button.disabled=true;status.className='';status.textContent='Opening Google…';
  try{
   const reply=await post('/api/auth-start',{month:Number(form.month.value),year:Number(form.year.value),provider:'google',section,route}),result=await reply.json();
   if(signal?.aborted)return;
   if(reply.ok){location.assign(result.url);return;}
   status.textContent=result.error;
  }catch{if(signal?.aborted)return;status.textContent='We can’t reach accounts right now. Check your connection and try again.';}
  status.className='notice';button.disabled=false;
 };
 // Coming back with the browser's Back button can restore this page with the button still off.
 const restored=event=>{if(event.persisted){button.disabled=age.disabled;status.textContent='';}};addEventListener('pageshow',restored);return ()=>removeEventListener('pageshow',restored);
}

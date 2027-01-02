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
// Cloudflare's check that a person is asking. Loaded only when someone uses email, so nobody else meets outside code.
let checker;
async function botCheck(box,sitekey){
 await (checker??=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onload=resolve;script.onerror=()=>{checker=null;script.remove();reject(Error());};document.head.append(script);
 }));
 // Each answer works once, so every request draws a new check. It stays invisible unless Cloudflare wants a click.
 return new Promise((resolve,reject)=>{
  box.replaceChildren();const fail=()=>{reject(Error());return true;};
  turnstile.render(box,{sitekey,appearance:'interaction-only',theme:document.body.classList.contains('theme-light')?'light':'dark',callback:resolve,'error-callback':fail,'timeout-callback':fail,'unsupported-callback':fail});
 });
}
function emailSignIn(root,ageForm,{emailKey,section,route,signal}){
 const form=$('#email-sign-in',root),status=$('#email-status',root),[known,fresh]=form.querySelectorAll('fieldset'),buttons=root.querySelectorAll('button');
 async function send(step,saying){
  const finishing=step==='finish';
  // The age question starts closed, and a closed one would count as answered.
  const start=$('#sign-in-start',ageForm);if(!start.hidden)start.click();
  if(!finishing&&!ageForm.reportValidity()||!form.email.reportValidity())return false;
  const body={step,email:form.email.value.trim(),password:(finishing?form.chosen:form.password).value};
  if(step==='code')delete body.password;
  if(finishing)body.code=form.code.value.replace(/\s/g,'');else Object.assign(body,{month:Number(ageForm.month.value),year:Number(ageForm.year.value)});
  for(const button of buttons)button.disabled=true;status.className='';status.textContent=saying;
  let problem='The bot check couldn’t finish. Turn off any blocker for this page and try again, or use Google.';
  try{
   if(!finishing)body.captchaToken=await botCheck($('#bot-check',form),emailKey);
   problem='We can’t reach accounts right now. Check your connection and try again.';
   const reply=await post('/api/auth-email',body),result=await reply.json();problem=reply.ok?'':result.error;
  }catch{}
  if(signal?.aborted)return false;
  $('#bot-check',form).replaceChildren();for(const button of buttons)button.disabled=false;
  status.textContent=problem;if(problem)status.className='notice';return !problem;
 }
 // A full reload, because this page has already noted that nobody is signed in.
 const enter=()=>{history.replaceState(null,'','/#/'+section+'/'+route);location.reload();};
 const sendCode=async()=>{
  if(!await send('code','Sending your code…'))return;
  known.hidden=known.disabled=true;fresh.hidden=fresh.disabled=false;form.code.value='';form.code.focus();
  status.textContent='We’ve sent a code to '+form.email.value.trim()+'. It can take a minute, so check spam too.';
 };
 for(const button of form.querySelectorAll('.send-code'))button.onclick=sendCode;
 form.onsubmit=async event=>{event.preventDefault();if(await (fresh.disabled?send('password','Signing in…'):send('finish','Saving your password…')))enter();};
}
export function render(route,root,{section,user,signal,emailKey}){
 if(user)return account(root,user);
 const thisYear=new Date().getFullYear(),options=values=>'<option value="">Choose</option>'+values.map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('');
 root.innerHTML='<div class="panel sign-in">'+
  '<header class="page-head"><h1 id="sign-in-title" tabindex="-1">Sign in or create an account</h1><p>'+(emailKey?'Use Google, or your email and a password, to create an account or return to your saved studies, stories, and game rounds. Sign in the same way each time.':'Use Google to create an account or return to your saved studies, stories, and game rounds.')+'</p></header><form id="sign-in" aria-labelledby="sign-in-title">'+
  '<button id="sign-in-start" type="button" class="sign-in-primary" aria-controls="sign-in-age">Continue with Google</button>'+
  '<fieldset id="sign-in-age" hidden disabled><legend>Birth month and year</legend><div class="sign-in-fields">'+
  '<label>Month<select name="month" autocomplete="bday-month" required>'+options(months.map((name,i)=>[i+1,name]))+'</select></label>'+
  '<label>Year<select name="year" autocomplete="bday-year" required>'+options(Array.from({length:120},(_,i)=>[thisYear-i,thisYear-i]))+'</select></label>'+
  '</div><p class="muted">We use this to check your age and don’t store your answer.</p></fieldset>'+
  '<p id="sign-in-status" role="status"></p><button id="sign-in-continue" class="sign-in-primary" type="submit" hidden disabled>Continue to Google</button></form>'+
  (emailKey?'<form id="email-sign-in" aria-labelledby="email-title"><h2 id="email-title">Or use your email</h2><label>Email<input name="email" type="email" autocomplete="username" maxlength="254" required></label>'+
   '<fieldset><label>Password<input name="password" type="password" autocomplete="current-password" maxlength="72" required></label><button type="submit" class="quiet">Sign in with email</button>'+
   '<p class="muted">New here, or forgot your password? We’ll email you a code, then you choose a password.</p><button type="button" class="quiet send-code">Email me a code</button></fieldset>'+
   '<fieldset hidden disabled><label>8-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required></label><label>Choose a password (at least 10 characters)<input name="chosen" type="password" autocomplete="new-password" minlength="10" maxlength="72" required></label>'+
   '<button type="submit" class="quiet">Save password and sign in</button><button type="button" class="quiet send-code">Send another code</button></fieldset>'+
   '<div id="bot-check"></div><p id="email-status" role="status"></p></form>':'')+
  '<p class="sign-in-demo"><a href="#/">Try the demo</a></p>'+
  '<p class="sign-in-terms muted">We keep your name, email, and saved work. By continuing, you agree to our <a href="/privacy/#terms">terms</a> and <a href="/privacy/">privacy policy</a>.</p></div>';
 const form=$('#sign-in',root),status=$('#sign-in-status',root),start=$('#sign-in-start',form),age=$('#sign-in-age',form),button=$('#sign-in-continue',form);
 start.onclick=()=>{
  start.hidden=true;
  age.hidden=age.disabled=button.hidden=button.disabled=false;
  status.textContent='';status.className='';
  form.month.focus();
 };
 if(emailKey)emailSignIn(root,form,{emailKey,section,route,signal});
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

import {$} from './ui.mjs';
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
const problems={cancelled:'Sign-in was cancelled. You can try again.',failed:'Sign-in did not finish. Try again, and if it keeps failing, use another account.'};
const post=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
export function render(route,root,{section}){
 const thisYear=new Date().getFullYear(),options=values=>'<option value="">Choose</option>'+values.map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('');
 root.innerHTML='<header class="page-head"><h1 tabindex="-1">Sign in to continue</h1><p>Portfolio Lab is free. An account keeps your work together, so it can follow you between visits.</p></header>'+
  '<form id="sign-in" class="panel sign-in"><fieldset><legend>When were you born?</legend><div class="sign-in-fields"><label>Month<select name="month" autocomplete="bday-month" required>'+options(months.map((name,i)=>[i+1,name]))+'</select></label><label>Year<select name="year" autocomplete="bday-year" required>'+options(Array.from({length:120},(_,i)=>[thisYear-i,thisYear-i]))+'</select></label></div><p class="muted">We check this once and don’t store it.</p></fieldset>'+
  '<p class="muted">We keep your name, email and saved work, and nobody else’s account can see it. By continuing, you agree to our <a href="/privacy/#terms">terms</a> and <a href="/privacy/">privacy policy</a>.</p><p id="sign-in-status" role="status"></p><div class="inline-actions"><button>Continue with Google</button><a class="btn quiet" href="#/">Try the demo</a></div><p class="muted">Using a school account? Your school may need to approve Portfolio Lab first. If it’s blocked, try a personal account.</p></form>';
 const form=$('#sign-in',root),status=$('#sign-in-status',root),button=$('button',form);
 const problem=new URLSearchParams(location.search).get('signin');
 if(problem){status.textContent=problems[problem]||problems.failed;history.replaceState(null,'',location.pathname+location.hash);}
 form.onsubmit=async event=>{
  event.preventDefault();button.disabled=true;status.className='';status.textContent='Opening Google…';
  try{
   const reply=await post('/api/auth-start',{month:Number(form.month.value),year:Number(form.year.value),provider:'google',section,route}),result=await reply.json();
   if(reply.ok){location.assign(result.url);return;}
   status.textContent=result.error;
  }catch{status.textContent='We can’t reach accounts right now. Check your connection and try again.';}
  status.className='notice';button.disabled=false;
 };
 // Coming back with the browser's Back button can restore this page with the button still off.
 const restored=event=>{if(event.persisted){button.disabled=false;status.textContent='';}};addEventListener('pageshow',restored);return ()=>removeEventListener('pageshow',restored);
}

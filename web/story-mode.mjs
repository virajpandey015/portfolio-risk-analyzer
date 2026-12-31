import {features,keep,state} from './state.mjs';
import {stories,storyById,exposures,goalMath,revisions,chapters,evaluateStory,storyFeedback,newAttempt} from './story-model.mjs';
import {profile} from './characters.mjs';
import {ask,connected} from './coach-client.mjs';
import {$,esc,pct,money,table,chart,download,errorBox,richText} from './ui.mjs';
import {slideIn} from './slide.mjs';

let styles=null;
function loadStyles(){
 return styles??=new Promise(resolve=>{const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./story.css',import.meta.url).href;sheet.onload=sheet.onerror=resolve;document.head.append(sheet);});
}
const chapterNames=['Make a plan','An unexpected event','The final stretch','Debrief'];
const stageOf=attempt=>attempt.choices.finish?3:attempt.choices.event?2:attempt.choices.plan?1:0;
const dollars=value=>money(value,'USD',2);
const briefMoney=value=>money(value,'USD');
const heading=(title,copy)=>'<header class="page-head story-page-head"><div><h1 tabindex="-1">'+esc(title)+'</h1><p>'+esc(copy)+'</p></div><button class="quiet story-motion" type="button" aria-pressed="false" aria-label="Pause scene motion">Pause motion</button></header>';
function bindMotion(root){
 const button=$('.story-motion',root),home=$('#home'),control=$('#motion',home);
 const sync=()=>{const paused=home.classList.contains('scene-paused');button.setAttribute('aria-pressed',String(paused));button.setAttribute('aria-label',paused?'Resume scene motion':'Pause scene motion');button.textContent=paused?'Resume motion':'Pause motion';};
 button.onclick=()=>{control.click();sync();};sync();
}
const smallStat=(label,value)=>'<div><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';
const radio=(name,value,label,detail,selected)=>'<label class="story-choice"><input type="radio" name="'+name+'" value="'+esc(value)+'"'+(selected===value?' checked':'')+' required><span><strong>'+esc(label)+'</strong><small>'+esc(detail)+'</small></span></label>';
const storyLink=(name,href)=>'<a class="btn quiet" href="'+href+'">'+esc(name)+'</a>';
function openCase(context,id){context.activeId=id;context.attempts[id]??=newAttempt();location.hash='/story/chapter';}
function caseCard(story,attempt,next){
 const stage=attempt?stageOf(attempt):-1;
 return '<article class="panel story-card"><div class="story-card-top"><span class="story-person">'+esc(story.person)+'</span>'+(stage>=0?'<span class="story-state">'+(stage===3?'Completed':stage===0?'Plan open':'Chapter '+(stage+1)+' of 3')+'</span>':'')+'</div><h2>'+esc(story.title)+'</h2><p>'+esc(story.description)+'</p><div class="story-stats">'+smallStat('Starting savings',briefMoney(story.start))+smallStat('Goal',briefMoney(story.target))+smallStat('Deadline',story.months+' months')+'</div><p class="story-budget">Available saving budget · '+briefMoney(story.budget)+' per month</p><button data-story="'+story.id+'"'+(next?'':' class="quiet"')+'>'+(stage===3?'View debrief':stage>=0?'Continue story':'Begin story')+'</button></article>';
}
function library(root,context){
 const next=stories.find(story=>{const attempt=context.attempts[story.id];return !attempt||stageOf(attempt)<3;});
 root.innerHTML=heading('Story Mode','Take a fictional person through a financial goal. Every decision changes their story.')+'<section class="story-welcome"><h2>Every goal has a <em>story.</em></h2><p>Choose a case, work out what is feasible, respond to surprises and reflect on the trade-offs. Each case includes a fixed starting amount, a target, a deadline and a monthly budget.</p><p class="story-model-note">Practice with invented price moves and imaginary money. There are no live trades, recommendations or performance scores.</p></section><div class="story-library">'+stories.map(story=>caseCard(story,context.attempts[story.id],story===next)).join('')+'</div>';
 bindMotion(root);root.querySelectorAll('[data-story]').forEach(button=>button.onclick=()=>openCase(context,button.dataset.story));
}
function journal(root,context){
 const started=stories.filter(story=>context.attempts[story.id]),completed=started.filter(story=>stageOf(context.attempts[story.id])===3);
 root.innerHTML=heading('Story journal','Return to your choices, compare completed stories and download your reflections.')+'<p class="muted">'+(keep.story?'Stories save by themselves while you work.':'Stories are kept in this tab. Download completed journal entries before refreshing.')+'</p><div class="story-journal-summary">'+smallStat('Stories started',started.length+' / '+stories.length)+smallStat('Debriefs completed',completed.length)+'</div>'+(started.length?'<div class="story-library">'+started.map(story=>caseCard(story,context.attempts[story.id])).join('')+'</div>':'<section class="panel"><h2>Your journal is ready</h2><p>Start a story to create your first entry.</p>'+storyLink('Browse stories','#/story/stories')+'</section>');
 bindMotion(root);root.querySelectorAll('[data-story]').forEach(button=>button.onclick=()=>openCase(context,button.dataset.story));
}
function ledgerRow(row){return ['Month '+row.elapsed,pct(row.exposure,0),pct(row.move,1),dollars(row.saved),row.expense?dollars(row.expense):'—',dollars(row.change),dollars(row.balance)];}
function milestone(row){return '<div class="story-milestone"><h3>Checkpoint · month '+row.elapsed+'</h3><div class="story-stats">'+smallStat('Balance',dollars(row.balance))+smallStat('New savings',dollars(row.saved))+smallStat('Modeled change',dollars(row.change))+'</div><p class="muted">Invented variable move: '+pct(row.move,1)+' over '+row.months+' months. Variable share: '+pct(row.exposure,0)+'.'+(row.expense?' Expense paid: '+dollars(row.expense)+'.':'')+'</p>'+(row.unfundedExpense?'<p class="notice">Unfunded essential expense · '+dollars(row.unfundedExpense)+'</p>':'')+'</div>';}
function journey(stage){return '<div class="story-journey"><ol>'+chapterNames.map((name,i)=>'<li'+(i===stage?' aria-current="step"':'')+' class="'+(i<stage?'done':'')+'"><span>'+ (i<stage?'✓':String(i+1))+'</span>'+esc(name)+'</li>').join('')+'</ol></div>';}
function modelOptions(selected){return '<fieldset><legend>Choose a hypothetical model</legend><div class="story-choices">'+exposures.map(item=>radio('exposure',item.value,item.label,item.detail,selected)).join('')+'</div></fieldset>';}
function monthlyInput(story,value){return '<label class="story-monthly">Monthly savings ($)<input name="monthly" type="number" min="0" max="'+story.budget+'" step="0.01" value="'+esc(value)+'" required><small>Available budget · up to '+briefMoney(story.budget)+' per month.</small></label>';}
function brief(story,result){return '<section class="story-brief"><div><span class="story-person">'+esc(story.person)+'</span><h2>'+esc(story.title)+'</h2><p>'+esc(story.description)+'</p></div><div class="story-stats">'+smallStat('Starting savings',briefMoney(story.start))+smallStat('Target',briefMoney(result.target))+smallStat('Deadline',result.deadline+' months')+'</div></section>';}
// Safari's engine can leave a focused heading off screen, so scroll to it as well.
function showHeading(box){const title=$('h2',box);title.tabIndex=-1;title.focus();title.scrollIntoView({block:'center'});}
function chapter(root,context,story,attempt,signal){
 let disposeFeedback=()=>{},shownStage=stageOf(attempt);
 const rerender=(focus=false)=>{
  disposeFeedback();disposeFeedback=()=>{};
  if(signal?.aborted)return;
  const stage=stageOf(attempt),result=evaluateStory(story,attempt.choices),math=goalMath(story),draft=attempt.draft;
  root.innerHTML=heading(stage===3?'Story debrief':'Current story',stage===3?'Reflect on the decisions and what the numbers can tell you.':'A fictional financial goal, three choices and an ending shaped by your plan.')+brief(story,result)+journey(stage)+'<div id="story-chapter"></div><div class="story-bottom">'+storyLink('Browse stories','#/story/stories')+storyLink('Open journal','#/story/journal')+'</div>';
  bindMotion(root);const box=$('#story-chapter',root);
  // The next chapter arrives from the right; replaying goes back to the start, from the left.
  slideIn(box,stage-shownStage);shownStage=stage;
  if(stage===3){disposeFeedback=debrief(box,story,attempt,signal,()=>{attempt.pending?.abort();attempt=context.attempts[story.id]={...newAttempt(),saved:attempt.saved};keep.story?.(story,attempt);rerender(true);});if(focus)showHeading(box);return;}
  const defaultMonthly=stage===0?story.budget:attempt.choices.plan.monthly;
  const saving=draft.monthly??defaultMonthly,exposure=draft.exposure??(stage===0?0:attempt.choices.plan?.exposure??0);
  let intro='',fields='';
  if(stage===0){
   intro='<h2>Chapter 1 · Make a plan</h2><p>'+esc(story.person)+' has '+briefMoney(story.start)+' and a goal of '+briefMoney(story.target)+' in '+story.months+' months.</p><div class="story-math">'+smallStat('Remaining gap',briefMoney(math.gap))+smallStat('Monthly saving needed at 0% growth',dollars(math.monthlyNeed))+smallStat('Annual growth needed with no new savings',pct(math.annualGrowth,1))+'</div><p class="muted">These are mathematical requirements before unexpected expenses, never forecasts or expected returns.</p>';
   fields=monthlyInput(story,saving)+modelOptions(exposure);
  }else if(stage===1){
   intro='<h2>Chapter 2 · An unexpected event</h2>'+milestone(result.ledger.at(-1))+'<article class="story-event"><span>Life happens</span><h3>'+esc(story.event)+'</h3><p>The expense is deducted before the next interval. Decide how '+esc(story.person)+' can adapt the goal while keeping it grounded in the available savings budget.</p></article>';
   fields='<fieldset><legend>What changes?</legend><div class="story-choices">'+revisions(story).map(item=>radio('revision',item.id,item.label,item.detail,draft.revision??'keep')).join('')+'</div></fieldset>'+monthlyInput(story,saving);
  }else{
   intro='<h2>Chapter 3 · The final stretch</h2>'+milestone(result.ledger.at(-1))+'<p>'+esc(story.person)+' is approaching the original deadline. Decide how much of the current balance should follow the final invented market move.</p><p class="muted">The saving amount from Chapter 2 remains '+dollars(attempt.choices.event.monthly)+' per month. If the deadline was extended, the extra months add savings at 0% growth in this example.</p>';
   fields=modelOptions(exposure);
  }
  const assumptions='<details class="story-assumptions"><summary>How the math works</summary><p>Each chapter models '+chapters(story).join(', ')+' months in order. The stable portion earns 0% in the example. The variable portion follows an invented change over the interval. Monthly savings are grouped at the end of each chapter; the unexpected expense is paid at the start of Chapter 2. No fees, taxes or interest are modeled.</p></details>';
  box.innerHTML='<section class="panel story-chapter">'+intro+'<form id="story-choice-form">'+fields+'<div class="story-actions"><button>'+ (stage===2?'Reveal the outcome':'Continue to next chapter')+'</button></div><p id="story-choice-status" role="status"></p></form>'+assumptions+'</section>';
  const form=$('#story-choice-form',box);
  function read(){const fd=new FormData(form),value={};if(fd.has('monthly'))value.monthly=fd.get('monthly')===''?'':Number(fd.get('monthly'));if(fd.has('exposure'))value.exposure=Number(fd.get('exposure'));if(fd.has('revision'))value.revision=fd.get('revision');return value;}
  form.oninput=()=>{attempt.draft=read();keep.story?.(story,attempt);};
  form.onsubmit=event=>{event.preventDefault();try{const key=['plan','event','finish'][stage],choices={...attempt.choices,[key]:read()};evaluateStory(story,choices);attempt.choices=choices;attempt.draft={};keep.story?.(story,attempt);if(key==='finish')keep.track?.('finished_story');rerender(true);}catch(error){errorBox($('#story-choice-status',box),error);}};
  if(focus)showHeading(box);
 };
 rerender();return ()=>disposeFeedback();
}
function debrief(box,story,attempt,signal,restart){
 const {result,rough,lessons}=storyFeedback(story,attempt.choices),dates=['Month 0',...result.ledger.map(row=>'Month '+row.elapsed)];
 const balanceLine=outcome=>[story.start,...outcome.ledger.map(row=>row.balance)];
 const outcomeText=result.gap>0?dollars(result.gap)+' below revised goal':result.gap===0?'Exactly at revised goal':dollars(-result.gap)+' above revised goal';
 box.innerHTML='<section class="panel story-outcome"><h2>How the story ended</h2><p>'+esc(story.person)+' completed the three decisions. The numbers below describe invented paths using those exact choices.</p><div class="story-stats story-result-stats">'+smallStat('Ending balance',dollars(result.balance))+smallStat('Revised target',dollars(result.target))+smallStat('Goal difference',outcomeText)+smallStat('Original deadline balance',dollars(result.originalDeadlineBalance))+'</div><p>At the original '+story.months+'-month deadline, the target was '+dollars(story.target)+'. The final plan lasts '+result.deadline+' months.</p>'+chart([{name:'Chapter path',values:balanceLine(result)},{name:'Alternative rough path',values:balanceLine(rough),dash:true},{name:'Revised target',values:dates.map(()=>result.target),dash:true}],dates,{height:270})+'<p class="muted">Alternative rough path: the same savings, choices and expense with invented variable moves of −12%, −24% and −15%. Neither path has an assigned probability or predicts a real outcome.</p><div class="story-math">'+smallStat('Total saved',dollars(result.contributed))+smallStat('Modeled market change',dollars(result.marketChange))+smallStat('Essential expense paid',dollars(result.expensePaid))+smallStat('Rough-path ending',dollars(rough.balance))+'</div>'+table(['Checkpoint','Variable share','Invented move','Savings added','Expense paid','Market change','Balance'],result.ledger.map(ledgerRow))+(result.unfundedExpense?'<p class="notice">Essential expense still unfunded · '+dollars(result.unfundedExpense)+'.</p>':'')+'</section><section class="panel story-reflection"><h2>What to take away</h2><ul>'+lessons.map(lesson=>'<li>'+esc(lesson)+'</li>').join('')+'</ul><label for="story-reflection">What would you change if the story started again?</label><textarea id="story-reflection" maxlength="2000" rows="5" placeholder="Explain the goal, time horizon, budget, uncertainty and your next step.">'+esc(attempt.reflection)+'</textarea><details class="story-ai"'+(features.ai||attempt.feedback?'':' hidden')+'><summary>Get optional AI feedback</summary><p class="muted">Share only this invented story and your reflection. The AI reviews reasoning, assumptions and uncertainty.</p><label class="check"><input id="story-ai-consent" type="checkbox"'+(attempt.consent?' checked':'')+'>Send this fictional case and reflection to OpenAI</label><button type="button" id="story-ai-review">Request AI feedback</button><p id="story-ai-status" role="status"></p><div id="story-ai-feedback"></div></details><div class="story-actions"><button type="button" id="story-download" class="quiet">Download story journal entry</button><button type="button" id="story-restart" class="quiet">Replay this story</button></div></section>';
 const reflection=$('#story-reflection',box),consent=$('#story-ai-consent',box),requestButton=$('#story-ai-review',box),status=$('#story-ai-status',box),feedback=$('#story-ai-feedback',box),details=$('.story-ai',box);
 let enabled=null,active=true;
 function refresh(){
  requestButton.disabled=enabled!==true||!consent.checked||attempt.reflection.trim().length<20||Boolean(attempt.pending);
  status.className='status';status.textContent=attempt.pending?'Reviewing the fictional case…':attempt.feedback?(attempt.feedback.reflection===attempt.reflection.trim()?'AI feedback on the submitted reflection.':'AI feedback refers to an earlier version of your reflection.'):enabled===false?'Live AI feedback is currently unavailable. The built-in debrief above is ready.':enabled===null?'Checking the AI connection…':'Write at least 20 characters and consent to request feedback.';
  if(attempt.feedbackError)errorBox(status,attempt.feedbackError);
  feedback.replaceChildren();if(attempt.feedback)richText(feedback,attempt.feedback.text);
 }
 reflection.oninput=()=>{attempt.reflection=reflection.value;keep.story?.(story,attempt);refresh();};consent.onchange=()=>{attempt.consent=consent.checked;refresh();};
 const onUpdate=event=>{if(event.detail===attempt.id&&!signal?.aborted)refresh();};
 window.addEventListener('portfolio-story-update',onUpdate);
 requestButton.onclick=async()=>{
  if(enabled!==true||!attempt.consent||attempt.reflection.trim().length<20||attempt.pending)return;
  const controller=new AbortController(),submitted=attempt.reflection.trim();attempt.pending=controller;attempt.feedbackError=null;refresh();
  try{const text=await ask({mode:'story',character:profile('rowan'),story_id:story.id,choices:attempt.choices,reflection:submitted},controller.signal);if(!controller.signal.aborted){attempt.feedback={reflection:submitted,text};keep.story?.(story,attempt);}}
  catch(error){if(!controller.signal.aborted)attempt.feedbackError=error;}
  finally{if(attempt.pending===controller){attempt.pending=null;window.dispatchEvent(new CustomEvent('portfolio-story-update',{detail:attempt.id}));}}
 };
 $('#story-download',box).onclick=()=>download('story_'+story.id+'.json',JSON.stringify({story,choices:attempt.choices,result,alternative:rough,lessons,reflection:attempt.reflection,ai_feedback:attempt.feedback},null,2));
 $('#story-restart',box).onclick=()=>{if(!confirm('Replay this story? The current choices and reflection will be replaced. You can download the journal entry first.'))return;restart();};
 async function checkConnection(){enabled=null;refresh();const available=await connected();if(active&&!signal?.aborted){enabled=available;refresh();}}
 details.ontoggle=()=>{if(details.open)checkConnection();};
 if(attempt.feedback||attempt.pending||attempt.feedbackError)details.open=true;
 refresh();return ()=>{active=false;window.removeEventListener('portfolio-story-update',onUpdate);};
}
export async function render(route,root,{signal}={}){
 const context=state;await loadStyles();if(signal?.aborted)return;
 if(route==='stories')return library(root,context);
 if(route==='journal')return journal(root,context);
 const story=storyById(context.activeId),attempt=story&&context.attempts[story.id];
 if(!attempt){root.innerHTML=heading('Current story','Choose a fictional financial goal to begin.')+'<section class="panel"><h2>No story open yet</h2>'+storyLink('Browse stories','#/story/stories')+'</section>';bindMotion(root);return;}
 return chapter(root,context,story,attempt,signal);
}

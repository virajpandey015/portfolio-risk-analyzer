import {features,keep,state} from './state.mjs';
import {characters,depths,styles,profile,deal,pick,submit} from './characters.mjs';
import {$,esc,table,download,errorBox,richText} from './ui.mjs';
import {mountStudyGuide} from './study-guide.mjs';
import {mountRoundPractice} from './game-practice.mjs';
import {analysisFor} from './workspaces.mjs';
import {connected,ask} from './coach-client.mjs';
import {turnOver} from './slide.mjs';
const pendingChats=new Map(),chatErrors=new Map();
const persona=()=>profile(state.character,state.profiles[state.character]);
function choices(root,refresh){
 root.insertAdjacentHTML('beforeend','<div class="character-grid" role="group" aria-label="Teaching characters">'+characters.map(c=>'<button data-character="'+c.id+'" aria-pressed="'+(state.character===c.id)+'">'+c.name+'</button>').join('')+'</div><div id="character-summary"></div><details><summary>Customize this character</summary><form id="profile"><div class="grid"><label>Character name<input name="name" maxlength="24" required value="'+esc(persona().name)+'"></label><label>Explanation depth<select name="depth">'+depths.map(d=>'<option'+(d===persona().depth?' selected':'')+'>'+d+'</option>').join('')+'</select></label><label>Teaching style<select name="style">'+styles.map(d=>'<option'+(d===persona().style?' selected':'')+'>'+d+'</option>').join('')+'</select></label></div><p><button class="quiet">Save character</button></p><p id="profile-status" role="status"></p></form></details>');
 $('#character-summary',root).textContent=persona().name+' · '+persona().focus;
 root.querySelectorAll('[data-character]').forEach(b=>b.onclick=()=>{state.character=b.dataset.character;refresh();});
 $('#profile',root).onsubmit=e=>{e.preventDefault();try{const fd=new FormData(e.currentTarget);state.profiles[state.character]=profile(state.character,{name:fd.get('name'),depth:fd.get('depth'),style:fd.get('style')});$('#character-summary',root).textContent=persona().name+' · '+persona().focus;$('#profile-status',root).textContent='Character updated for this session.';}catch(error){errorBox($('#profile-status',root),error);}};
 root.insertAdjacentHTML('beforeend','<p class="muted">Eight AI teaching characters, one shared accuracy standard. Depth changes the explanation, not facts, reliability or underlying model. No live market feed or broker access.</p>');
}
function speech(root,text,p){
 if(!('speechSynthesis' in window)){root.textContent='Read-aloud is unavailable in this browser.';return;}
 root.innerHTML='<div class="inline-actions"><button class="quiet" data-speak>Listen to this reply</button><button class="quiet" data-stop>Stop voice</button></div><p class="muted">Optional browser voice. Availability depends on your device; some browsers use a system speech service. No microphone or autoplay.</p>';
 $('[data-speak]',root).onclick=()=>{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='en-US';u.rate=.95;u.pitch=p.pitch;speechSynthesis.speak(u);};$('[data-stop]',root).onclick=()=>speechSynthesis.cancel();
}
async function studio(root,signal){
 const workspace=state;
 choices(root,()=>render('assistant',root));const p=persona(),history=state.chats[p.id]??=[];
 root.insertAdjacentHTML('beforeend','<section class="panel" id="chat-studio"><p class="notice" id="ai-connection">Checking the AI connection…</p><label class="check"><input type="checkbox" id="ai-consent"'+(state.aiConsent?' checked':'')+'>Send my messages to OpenAI to generate replies</label><div id="context"></div><button class="quiet" id="fresh-chat">Start a fresh chat with this character</button><p class="muted">Earlier replies may refer to earlier studies. Start fresh when you want a clean context. Chats are session-only. AI can be mistaken; this is educational help, not personalized investment instructions.</p><div class="chat-log" id="chat-log" aria-live="polite"></div><form id="chat-form"><label>Message your assistant<textarea id="message" maxlength="5000" required></textarea></label><p><button id="send-message" disabled>Send message</button></p><p id="chat-status" class="status" role="status"></p></form><div id="speech"></div><button class="quiet" id="chat-download">Download conversation</button></section>');
 const message=$('#message',root);message.value=state.drafts[p.id]||'';message.oninput=()=>state.drafts[p.id]=message.value;
 function show(){const log=$('#chat-log',root);log.replaceChildren();history.forEach(item=>{const div=document.createElement('div'),label=document.createElement('strong'),body=document.createElement('div');if(item.role==='assistant')richText(body,item.content);else body.textContent=item.content;div.className='chat-message '+item.role;label.textContent=item.role==='assistant'?p.name+' · AI':'You';div.append(label,body);log.append(div);});log.scrollTop=log.scrollHeight;if(history.at(-1)?.role==='assistant')speech($('#speech',root),history.at(-1).content,p);}
 show();
 const study=state.study,a=study?analysisFor(study):null;
 $('#chat-studio',root).insertAdjacentHTML('beforebegin','<section class="panel" id="study-guide" aria-label="Built-in study guide"></section>');
 mountStudyGuide($('#study-guide',root),study,a);
 let context=null;
 if(a){
  context={source:study.source,analysis_start:a.data.dates[0],analysis_end:a.data.dates.at(-1),starting_weights:Object.fromEntries(a.data.columns.map((c,i)=>[c,a.weights[i]])),rebalance:a.settings.policy,cost_bps:a.settings.fee,periods_per_year:a.settings.ppy,metrics:a.metrics,limitations:'Historical reconstruction, not actual account performance or a forecast. Source labels may be user supplied.'};
  $('#context',root).innerHTML='<label class="check"><input type="checkbox" id="attach-context">Attach this study summary</label><details><summary>Preview before sharing</summary><pre id="context-preview" style="white-space:pre-wrap;font-size:12px"></pre></details>';
  $('#context-preview',root).textContent=JSON.stringify(context,null,2);
 }
 const consent=$('#ai-consent',root),send=$('#send-message',root),status=$('#chat-status',root);
 let enabled=false;
 const toggle=()=>{send.disabled=!enabled||!consent.checked||pendingChats.has(p.id);};
 consent.onchange=()=>{state.aiConsent=consent.checked;toggle();};
 $('#fresh-chat',root).onclick=()=>{
  pendingChats.get(p.id)?.abort();
  pendingChats.delete(p.id);chatErrors.delete(p.id);
  state.chats[p.id]=[];state.drafts[p.id]='';
  render('assistant',root);
 };
 $('#chat-download',root).onclick=()=>download('assistant_conversation.json',JSON.stringify({character:persona(),conversation:history},null,2));
 function showStatus(){
  const error=chatErrors.get(p.id);
  if(error){errorBox(status,error);return;}
  status.className='status';
  status.textContent=pendingChats.has(p.id)?'Working through your question…':'';
 }
 showStatus();
 $('#chat-form',root).onsubmit=async e=>{
  e.preventDefault();
  if(!enabled||!consent.checked||pendingChats.has(p.id))return;
  const submitted=message.value,question=submitted.trim();
  if(!question)return;
  const request=new AbortController();
  pendingChats.set(p.id,request);chatErrors.delete(p.id);
  toggle();showStatus();
  try{
   const text=await ask({mode:'chat',character:persona(),history:history.slice(-12),question,context:$('#attach-context',root)?.checked?context:null},request.signal);
   if(request.signal.aborted)return;
   history.push({role:'user',content:question},{role:'assistant',content:text});
   if(history.length>40)history.splice(0,history.length-40);
   if(workspace.drafts[p.id]===submitted)workspace.drafts[p.id]='';
  }catch(error){
   if(!request.signal.aborted)chatErrors.set(p.id,error);
  }finally{
   if(pendingChats.get(p.id)===request){
    pendingChats.delete(p.id);
    window.dispatchEvent(new CustomEvent('portfolio-chat-update',{detail:p.id}));
   }
  }
 };
 const refresh=event=>{
  if(event.detail!==p.id||signal?.aborted)return;
  message.value=state.drafts[p.id]||'';
  showStatus();show();toggle();
 };
 window.addEventListener('portfolio-chat-update',refresh);
 enabled=await connected();
 if(signal?.aborted){window.removeEventListener('portfolio-chat-update',refresh);return;}
 $('#ai-connection',root).textContent=enabled?'AI connected. Messages are sent only when you choose Send.':'Live AI is currently unavailable. The built-in study guide and the portfolio game’s practice scenarios still work.';
 toggle();
 return ()=>window.removeEventListener('portfolio-chat-update',refresh);
}
// Rounds are saved only when someone presses the button.
async function saveRound(game,button,status){
 button.disabled=true;status.className='status';status.textContent='Saving…';
 const saved=await keep.game(game);button.disabled=false;
 status.textContent=saved?'Saved at '+new Date().toLocaleTimeString(undefined,{timeStyle:'short'})+'. Save again to keep later changes.':'Not saved yet. The message at the top of the page says why.';
}
async function gameView(root,signal){
 state.game??=deal();const game=state.game;if(features.ai)choices(root,()=>render('game',root));
 // Drawing replaces every card, so afterwards turn over the new picks and move focus to the neighbouring card, or to the company just revealed once all three are picked.
 const draw=picked=>{
  render('game',root);const chosen=$('#game-body > .grid',root),shown=picked.map(i=>chosen?chosen.children[game.selected.indexOf(i)]:$('[data-card="'+i+'"]',root));
  shown.forEach(turnOver);
  const free=[...root.querySelectorAll('[data-card]:not(:disabled)')],next=chosen?$('h3',shown[0]):free.find(card=>Number(card.dataset.card)>picked[0])??free.at(-1);
  if(chosen)next.tabIndex=-1;next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});
 };
 root.insertAdjacentHTML('beforeend','<p class="muted">An imaginary $10,000 learning round. Broad company labels are research prompts, not current financial facts, prices or recommendations.</p><div id="game-body"></div>');const box=$('#game-body',root);
 if(game.selected.length<3){box.innerHTML='<h2>Pick three face-down cards · '+game.selected.length+'/3</h2><div class="card-deck">'+game.deck.map((c,i)=>{const revealed=game.selected.includes(i);return '<button class="company-card '+(revealed?'revealed':'')+'" data-card="'+i+'"'+(revealed?' disabled':'')+'><span>'+(revealed?'↗':'◈')+'</span><strong>'+(revealed?esc(c.name):'Card '+(i+1))+'</strong><small>'+(revealed?esc(c.business):'Company unknown')+'</small></button>';}).join('')+'</div><p><button class="quiet" id="surprise">Pick the remaining cards randomly</button></p><p class="muted">Ten distinct companies are dealt randomly. The clock starts on the third reveal.</p>';
 box.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.card);pick(game,i);draw([i]);});$('#surprise',box).onclick=()=>{const picked=[],remaining=game.deck.map((_,i)=>i).filter(i=>!game.selected.includes(i));while(game.selected.length<3){const j=Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/4294967296*remaining.length),[i]=remaining.splice(j,1);pick(game,i);picked.push(i);}draw(picked);};return;
 }
 box.innerHTML='<div class="grid">'+game.selected.map(i=>'<section class="panel"><h3>'+esc(game.deck[i].name)+'</h3><p>'+esc(game.deck[i].business)+'</p></section>').join('')+'</div><div id="round"></div>';const round=$('#round',box);
 if(!game.submission){round.innerHTML='<section class="panel"><span class="eyebrow">PLANNING TIME REMAINING</span><div class="timer" id="timer"></div><p class="status" id="timer-status"></p><p class="muted">The clock continues across pages. Overtime is allowed as labeled practice. No real money or leaderboard.</p><h3>Make a considered plan</h3><p>Explain your objective and horizon; a thesis and counterargument for each business; sizing and cash; shared risks; missing evidence; and what would trigger a revision. Zero allocation is allowed.</p><form id="plan-form"><div class="grid">'+[...game.selected.map(i=>game.deck[i].name),'Cash'].map((name,i)=>'<label>'+esc(name)+' (%)<input data-allocation="'+i+'" type="number" min="0" max="100" step="any" value="'+(game.allocations[i]??'')+'" required></label>').join('')+'</div><p class="status" id="allocation-total"></p><label>Your investment game plan<textarea id="game-plan" maxlength="8000" rows="10" required></textarea></label><div class="inline-actions"><button type="button" class="quiet" id="save-draft">Save draft</button><button type="button" class="quiet" id="download-draft">Download draft</button><button>Lock plan for review</button></div><p id="game-error" role="status"></p></form></section>';
 const plan=$('#game-plan',round);plan.value=game.draft;plan.oninput=()=>game.draft=plan.value;
 const total=()=>$('#allocation-total',round).textContent=game.allocations.some(value=>value===null)?'Enter all four allocations.':'Allocated: '+game.allocations.reduce((a,b)=>a+b,0).toFixed(1)+'% of the imaginary $10,000.';
 round.querySelectorAll('[data-allocation]').forEach(input=>input.oninput=()=>{game.allocations[Number(input.dataset.allocation)]=input.value===''?null:Number(input.value);total();});total();
 const tick=()=>{if(!round.isConnected)return;const left=Math.min(900,Math.max(0,Math.ceil((game.deadline-Date.now())/1000)));$('#timer',round).textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');$('#timer-status',round).textContent=left?'':'Time is up. Submission will be marked overtime practice.';};tick();const timer=setInterval(tick,1000);
 $('#save-draft',round).onclick=event=>{const status=$('#game-error',round);if(keep.game)saveRound(game,event.currentTarget,status);else status.textContent='Draft saved in this tab. Download it before refreshing.';};
 $('#download-draft',round).onclick=()=>download('portfolio_game_draft.txt',game.draft,'text/plain');
 $('#plan-form',round).onsubmit=e=>{e.preventDefault();try{game.draft=plan.value;submit(game);clearInterval(timer);render('game',root);}catch(error){errorBox($('#game-error',round),error);}};return ()=>clearInterval(timer);
 }
 const submission=game.submission;
 round.innerHTML='<section class="panel"><span class="pill">'+(submission.on_time?'Plan locked · within 15 minutes':'Plan locked · overtime practice')+'</span><p>Elapsed: '+Math.floor(submission.elapsed_seconds/60)+'m '+submission.elapsed_seconds%60+'s</p><details open><summary>Read your submitted plan</summary><p id="submitted-plan" style="white-space:pre-wrap"></p>'+table(['Company / cash','Allocation'],Object.entries(submission.allocation_percent).map(([name,v])=>[name,v.toFixed(1)+'%']))+'</details><div'+(features.ai?'':' hidden')+'><p class="notice" id="game-connection">Checking the AI connection…</p><label class="check"><input id="game-consent" type="checkbox"'+(game.consent?' checked':'')+'>Send this locked plan and its company cards to OpenAI for feedback</label><button id="review-plan" disabled>Ask '+esc(persona().name)+' to review</button></div><p class="status" id="review-status" role="status"></p><div id="review"></div><div class="inline-actions">'+(keep.game?'<button class="quiet" id="save-round">Save this round</button>':'')+'<button class="quiet" id="download-round">Download this round</button><button class="quiet" id="new-round">Deal a new round</button></div><p id="save-round-status" role="status"></p><p class="muted">A new deal replaces the current round. '+(keep.game?'Save it first to keep it. Saved rounds are listed under <a href="#/portfolio/saved">Saved studies</a>.':'Download first to keep it.')+(features.ai?' Feedback reviews reasoning and missing evidence, not predicted performance.':'')+'</p></section>';
 round.insertAdjacentHTML('beforeend','<div id="game-practice"></div>');
 mountRoundPractice($('#game-practice',round),game);
 $('#submitted-plan',round).textContent=submission.plan;const consent=$('#game-consent',round),review=$('#review-plan',round),reviewStatus=$('#review-status',round);let enabled=false;
 function show(){if(!game.feedback)return;const display=$('#review',round);display.replaceChildren();const heading=document.createElement('h3'),text=document.createElement('div'),voice=document.createElement('div');heading.textContent=game.feedback.character.name+' · AI review';text.className='chat-message';richText(text,game.feedback.text);display.append(heading,text,voice);speech(voice,game.feedback.text,game.feedback.character);review.hidden=true;}
 function showStatus(){
  if(game.reviewError){errorBox(reviewStatus,game.reviewError);return;}
  reviewStatus.className='status';reviewStatus.textContent=game.pending?'Reading your plan…':game.feedback?'Feedback can be mistaken; check claims against reliable evidence.':'';
 }
 const toggle=()=>review.disabled=!enabled||!consent.checked||Boolean(game.pending);consent.onchange=()=>{game.consent=consent.checked;toggle();};
 review.onclick=async()=>{
  if(!enabled||!consent.checked||game.pending||game.feedback)return;
  const request=new AbortController(),character={...persona()};game.pending=request;game.reviewError=null;toggle();showStatus();
  try{const text=await ask({mode:'game',character,submission},request.signal);if(!request.signal.aborted)game.feedback={character,text};}
  catch(error){if(!request.signal.aborted)game.reviewError=error;}
  finally{if(game.pending===request){game.pending=null;window.dispatchEvent(new CustomEvent('portfolio-game-update',{detail:game.id}));}}
 };
 if(keep.game)$('#save-round',round).onclick=event=>saveRound(game,event.currentTarget,$('#save-round-status',round));
 $('#download-round',round).onclick=()=>download('portfolio_card_round.json',JSON.stringify({submission,feedback:game.feedback,practice:game.practice},null,2));
 $('#new-round',round).onclick=()=>{game.pending?.abort();state.game=deal();render('game',root);};const refresh=event=>{if(signal?.aborted||event.detail!==game.id)return;show();showStatus();toggle();};window.addEventListener('portfolio-game-update',refresh);show();showStatus();enabled=features.ai&&await connected();if(signal?.aborted){window.removeEventListener('portfolio-game-update',refresh);return;}$('#game-connection',round).textContent=enabled?'AI review is available after you consent.':'Live AI review is currently unavailable. The practice scenarios below use your locked allocation.';toggle();return ()=>window.removeEventListener('portfolio-game-update',refresh);
}
let cleanup=()=>{},version=0,routeSignal=null;
export async function render(route,root,{signal:externalSignal}={}){
 if(externalSignal?.aborted)return;
 if(externalSignal)routeSignal=externalSignal;
 const parentSignal=routeSignal;if(parentSignal?.aborted)return;
 const current=++version,signal={get aborted(){return parentSignal?.aborted||current!==version;}};
 cleanup();cleanup=()=>{};if('speechSynthesis' in window)speechSynthesis.cancel();
 root.innerHTML='<header class="page-head"><h1>'+esc(route==='game'?'Portfolio game':'AI studio')+'</h1><p>'+esc(route==='game'?'Three company cards, fifteen minutes, and a written investment plan.':'Explore research questions with your chosen teaching character.')+'</p></header>';
 const dispose=await (route==='game'?gameView(root,signal):studio(root,signal))||(()=>{});
 if(signal.aborted){dispose();return ()=>{};}cleanup=dispose;
 return ()=>{if(routeSignal===parentSignal){cleanup();cleanup=()=>{};}else dispose();if('speechSynthesis' in window)speechSynthesis.cancel();};
}

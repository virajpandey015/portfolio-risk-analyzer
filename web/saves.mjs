import {keep,sectionState} from './state.mjs';
import {restoreWorkspace,workspace} from './workspaces.mjs';
import {findingsFor,showStudy} from './research.mjs';
import {restoreAttempt,stories} from './story-model.mjs';
import {restoreRound} from './characters.mjs';
import {$,download} from './ui.mjs';
// The sample has one saved copy per person. A fixed ID means a second tab or device meets that copy instead of adding another.
const practiceId='00000000-0000-4000-8000-000000000001';
const sectionFor=id=>id===practiceId?'understanding':'portfolio';
// A copy made from the sample stays where it is open until it is closed.
const studySection=id=>['understanding','portfolio'].map(sectionState).find(section=>section.saved?.id===id)||sectionState(sectionFor(id));
// Each story has one saved copy too. Its ID spells out the story's name, so every tab and device agrees on it.
const storyId=story=>[...story.id.padEnd(16,'\0')].map(letter=>letter.charCodeAt(0).toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
const storyOf=id=>stories.find(story=>storyId(story)===id),tales=sectionState('story'),learning=sectionState('understanding');
const saves=new Set(),opening={};
// What is on screen: understanding, portfolio, story or game.
let owner=null,bar=null,openProblem=null,view='';

async function call(method,input,{timeout=20000}={}){
 const get=method==='GET',body=get?undefined:JSON.stringify({owner,...input}),size=body?new Blob([body]).size:0;
 const tooLarge=()=>Object.assign(Error('It is too large to save.'),{code:'too_large'});
 // The host refuses requests over 4.5 MB.
 if(size>4400000)throw tooLarge();
 let reply,result={};
 try{
  reply=await fetch('/api/items'+(get?'?'+new URLSearchParams({owner,...input}):''),{method,body,cache:'no-store',signal:AbortSignal.timeout(timeout),
   headers:get?{}:{'Content-Type':'application/json'},
   // Small saves finish even if the page is closing. Browsers refuse larger ones.
   keepalive:size>0&&size<60000});
  result=await reply.json();
 }catch{if(reply?.status!==413)throw Object.assign(Error('We can’t reach your saved work right now.'),{code:'offline'});}
 if(reply.ok)return result;
 if(reply.status===413)throw tooLarge();
 throw Object.assign(Error(result.error||'We can’t reach your saved work right now.'),{code:result.code||'offline'});
}
// Tells the owners' private report that something happened: the action's name and nothing else. A failure never matters to the page.
function track(action){fetch('/api/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner,action}),keepalive:true}).catch(()=>{});}
const opened={};
function trackSection(section){
 // The database also allows one an hour, which covers refreshes and other tabs.
 if(Date.now()-opened[section]<3600000)return;
 opened[section]=Date.now();track('opened_'+section);
}
const packed=(name,content)=>({name,content,text:JSON.stringify([name,content])});
// The three kinds of saved work: where each is open, what gets saved, and how a saved copy goes back on screen.
// put() returns what the copy looks like once open, so opening alone never counts as a change.
const kinds={
 study:{
  save:id=>studySection(id).saved,hash:id=>'#/'+(studySection(id)===learning?'understanding':'portfolio')+'/overview',
  // Everything that can change after an import. Prices never do, so they are sent once.
  pack(section){const {prices,name,...content}=workspace(section.study,section.notes,findingsFor(section.study,section));return {...packed(name,content),name:name.trim()||'Untitled study'};},
  restore:(row,prices)=>restoreWorkspace(JSON.stringify({...row.content,name:row.name,prices})),
  put(study,save){const section=studySection(save.id);save.prices=study.data;showStudy(section,study,save);return this.pack(section);},
  rename(id,name){studySection(id).study.name=name;},
  close:id=>showStudy(studySection(id))
 },
 story:{
  save:id=>tales.attempts[storyOf(id).id]?.saved,hash:()=>'#/story/chapter',
  pack:({story,attempt:{choices,draft,reflection,feedback}})=>packed(story.title,{choices,draft,reflection,feedback}),
  restore:row=>({story:storyOf(row.id),attempt:restoreAttempt(storyOf(row.id),row.content)}),
  put(tale,save){tales.attempts[tale.story.id]?.pending?.abort();tales.attempts[tale.story.id]=Object.assign(tale.attempt,{saved:save});return this.pack(tale);}
 },
 game:{
  save:()=>learning.game?.saved,hash:()=>'#/understanding/game',
  // Cards are saved by name and a locked plan by when it was locked. Opening the round works out the rest again.
  pack({id,deck,selected,started,draft,allocations,submission,feedback,practice,name}){
   return packed(name||'Round · '+selected.map(i=>deck[i].name).join(', '),{id,deck:deck.map(card=>card.name),selected,started,draft,allocations,submitted_at:submission?.submitted_at,feedback,practice});
  },
  restore:row=>({...restoreRound(row.content),name:row.name}),
  put(game,save){learning.game?.pending?.abort();learning.game=Object.assign(game,{saved:save});return this.pack(game);},
  rename(id,name){learning.game.name=name;},
  close(){learning.game?.pending?.abort();learning.game=null;}
 }
};
const isOpen=save=>kinds[save.kind].save(save.id)===save;
function newSave(kind,id,extra){const save={kind,id,version:0,text:null,next:null,sent:null,busy:null,problem:null,timer:0,waits:0,...extra};saves.add(save);return save;}
const unsaved=save=>Boolean(save.next||save.sent);
function queue(save,next){
 save.next=next.text===(save.sent?.text??save.text)?null:next;
 // A full account or an oversized study may fit after this change, so those are worth trying again.
 if(['content_size','prices_too_large','storage_limit','too_large'].includes(save.problem?.code))save.problem=null;
 if(!unsaved(save))save.problem=null;
}
function autosave(save,next){
 queue(save,next);
 // Prices are too big to send while a page closes, so a new study starts saving at once.
 if(!save.problem)later(save,save.prices&&!save.version?0:2000);
 show();
}
function studyChanged(section){
 if(!section.study)return;
 section.saved??=newSave('study',section===learning?practiceId:crypto.randomUUID(),{prices:section.study.data});
 autosave(section.saved,kinds.study.pack(section));
}
function storyChanged(story,attempt){
 // Late AI feedback may belong to an attempt that has since been replaced.
 if(tales.attempts[story.id]!==attempt)return;
 attempt.saved??=newSave('story',storyId(story),{story_id:story.id});
 autosave(attempt.saved,kinds.story.pack({story,attempt}));
}
// Nothing in the game is saved until someone presses Save. True once it is safely stored.
async function saveGame(game){
 const save=game.saved??=newSave('game',crypto.randomUUID());
 queue(save,kinds.game.pack(game));if(save.problem?.code==='item_limit')save.problem=null;
 await settle(save);return !unsaved(save);
}
function later(save,wait){clearTimeout(save.timer);save.timer=setTimeout(send,wait,save);}
function send(save){
 clearTimeout(save.timer);
 return save.busy??=(async()=>{
  if(!unsaved(save)||save.problem)return;
  // After a lost reply, repeat exactly the same save first. The server can then tell it already has it.
  const sent=save.sent??=save.next;if(save.next===sent)save.next=null;
  show();
  try{
   const reply=await (save.version?call('PATCH',{id:save.id,version:save.version,name:sent.name,content:sent.content}):
    call('POST',{id:save.id,kind:save.kind,story_id:save.story_id,name:sent.name,content:sent.content,prices:save.prices},{timeout:60000}));
   if(!save.version){
    if(save.kind==='game')track('saved_game');
    // Editing the sample is not the person's own study.
    if(save.kind==='study'&&save.id!==practiceId)track('created_study');
   }
   Object.assign(save,{version:reply.version,text:sent.text,sent:null,waits:0});
  }catch(error){
   save.problem=error;
   if(error.code==='offline'){clearTimeout(save.timer);save.timer=setTimeout(retry,Math.min(60000,5000*2**save.waits++),save);}
   else{save.next??=sent;save.sent=null;}
  }
 })().finally(()=>{save.busy=null;if(save.next&&!save.problem)later(save,2000);show();});
}
function retry(save){save.problem=null;return send(save);}
const waiting=save=>['offline','signed_out'].includes(save.problem?.code);
async function settle(save){if(waiting(save))save.problem=null;while(unsaved(save)&&!save.problem)await send(save);}
// Tries everything once more. True when nothing is left unsaved.
export async function flush(){
 await Promise.all([...saves].map(settle));
 return ![...saves].some(unsaved);
}
// A round is saved only on request, so the one in this tab may hold work that exists nowhere else.
const roundChanged=game=>game?.selected.length===3&&kinds.game.pack(game).text!==game.saved?.text;
// Small waiting saves are still sent as the page closes. The browser asks first about work that would be lost.
const atRisk=save=>unsaved(save)&&(save.problem||save.sent&&save.next||save.prices&&!save.version);
function warn(event){if([...saves].some(atRisk)||roundChanged(learning.game))event.preventDefault();}
// Signing out or deleting the account leaves without asking.
export function stopWarning(){removeEventListener('beforeunload',warn);}
function forget(save){clearTimeout(save.timer);save.next=save.sent=null;saves.delete(save);}

function putBack(row,kind,prices){
 // Restoring checks the copy first, so a damaged one never replaces what is open.
 const place=kinds[kind],copy=place.restore(row,prices),old=[...saves].find(save=>save.id===row.id);
 if(old)forget(old);
 const save=newSave(kind,row.id,{version:row.version,story_id:kind==='story'?storyOf(row.id).id:undefined});
 save.text=place.put(copy,save).text;
}
// True once the saved copy is on screen. False when the person moved on while it was loading, so nothing is replaced.
async function open(id,kind='study',signal){
 const place=kinds[kind],was=place.save(id),pending=[...saves].find(save=>save.id===id);
 if(pending){
  await settle(pending);
  if(unsaved(pending))throw Error('“'+(pending.next||pending.sent).name+'” has changes that are not saved yet. Sort those out first.');
 }
 const [row,prices]=await Promise.all([call('GET',{id}),kind==='study'?call('GET',{id,part:'prices'}):null]);
 if(signal?.aborted||place.save(id)!==was)return false;
 putBack(row,kind,prices?.prices);
 if(openProblem?.view===(kind==='study'?sectionFor(id):kind))openProblem=null;
 show();return true;
}
const list=async(input={})=>(await call('GET',input)).items;
async function openLatest(name){
 if(name==='story'){
  const rows=(await list({kind:'story'})).filter(row=>storyOf(row.id)&&!kinds.story.save(row.id));
  for(const row of rows)putBack(row,'story');
  if(rows.length)tales.activeId??=storyOf(rows[0].id).id;
  return;
 }
 const items=await list();
 if(name==='game'){
  const item=items.find(row=>row.kind==='game');
  // A round with cards already turned stays. The saved ones are still in the list.
  if(item&&!learning.game?.selected.length)await open(item.id,'game');
  return;
 }
 // A copy of the sample is not the person's own portfolio, so it opens only when they choose it.
 const item=items.find(row=>row.kind==='study'&&sectionFor(row.id)===name&&!(name==='portfolio'&&row.source?.startsWith('Synthetic')));
 if(item&&!sectionState(name).saved)await open(item.id);
}
// Brings back the latest work, once per part of the site and never over work already open.
export function start(user,name){
 view=name;
 if(!owner){
  owner=user;Object.assign(keep,{study:studyChanged,story:storyChanged,game:saveGame,track});
  bar=document.createElement('div');bar.id='save-bar';bar.innerHTML='<p class="save-state"></p><div class="notice" hidden><p role="status"></p><div class="inline-actions"></div></div>';$('#page').before(bar);
  addEventListener('online',()=>{for(const save of saves)if(waiting(save))retry(save);});
  addEventListener('beforeunload',warn);
 document.addEventListener('visibilitychange',()=>{for(const save of saves)if(!waiting(save))send(save);else if(!document.hidden)retry(save);});
 }
 trackSection(name==='game'?'understanding':name);
 return opening[name]??=openLatest(name).then(()=>{if(openProblem?.view===name)openProblem=null;},error=>{openProblem={view:name,error};});
}
const reload=()=>dispatchEvent(new Event('hashchange'));

const button=(text,onclick)=>{const node=document.createElement('button');node.type='button';node.className='quiet';node.textContent=text;node.onclick=onclick;return node;};
const link=(text,href)=>{const node=document.createElement('a');node.className='btn quiet';node.textContent=text;node.href=href;return node;};
export function show(){
 if(!bar)return;
 for(const save of saves)if(!unsaved(save)&&!isOpen(save))saves.delete(save);
 const current=view==='story'?tales.attempts[tales.activeId]?.saved:view==='game'?learning.game?.saved:sectionState(view).saved;
 // Work that was replaced while unsaved still matters, so its problem stays on screen too.
 const save=current?.problem?current:[...saves].find(item=>item.problem),state=$('.save-state',bar),box=$('.notice',bar);
 // Pages that don't show the study, such as the game or paper trading, must not look saved.
 const covered=view==='story'||view!=='game'&&!document.querySelector('#study-controls').hidden;
 state.textContent=!covered||!current||current.problem?'':unsaved(current)?'Saving…':current.version?'Saved':'';
 const message=save?'“'+(save.next||save.sent).name+'” is not saved. '+save.problem.message:
  openProblem?.view===view?'Your saved work could not be opened. '+openProblem.error.message:'';
 const key=message+(save?.id||'');
 if(box.dataset.key===key)return;
 box.dataset.key=key;box.hidden=!message;$('p',box).textContent=message;
 $('.inline-actions',box).replaceChildren(...!message?[]:save?actions(save):[button('Try again',()=>{delete opening[view];openProblem=null;reload();})]);
}
function actions(save){
 const {code}=save.problem,place=kinds[save.kind],mine=()=>save.next||save.sent;
 const keepFile=button('Download my version',()=>{const {name,content}=mine();download(save.kind==='study'?'research_workspace.json':'my_'+save.kind+'.json',JSON.stringify({...content,name,prices:save.prices}));});
 const copy=button('Keep mine as a copy',()=>{
  // The original stays as it is on the server. This version carries on under its own ID.
  const latest=mine(),name=latest.name.slice(0,70).trim()+' (my copy)',onScreen=isOpen(save);
  if(onScreen)place.rename(save.id,name);
  Object.assign(save,{id:crypto.randomUUID(),version:0,text:null,sent:null,problem:null,next:packed(name,latest.content)});
  send(save);reload();
 });
 // A story has only one saved copy, so keeping this version replaces the other one.
 const replace=button('Keep mine instead',async event=>{
  const pressed=event.currentTarget;pressed.disabled=true;
  try{const version=await call('GET',{id:save.id}).then(row=>row.version,error=>{if(error.code==='gone')return 0;throw error;});Object.assign(save,{version,text:null,next:mine(),sent:null,problem:null});send(save);}
  catch(error){$('p',$('.notice',bar)).textContent=error.message+' Your version is still in this tab.';pressed.disabled=false;}
 });
 const mineToo=save.kind==='story'?replace:copy;
 if(code==='clash')return [button('Open the newer one',async event=>{
  const pressed=event.currentTarget;pressed.disabled=true;const held={next:save.next,sent:save.sent};
  // Let go of this version only once the newer one has opened.
  try{save.next=save.sent=null;if(!await open(save.id,save.kind))throw Error('Something else was opened first.');if(save.kind==='story')tales.activeId=save.story_id;const target=place.hash(save.id);if(location.hash===target)reload();else location.hash=target;}
  catch(error){Object.assign(save,held);saves.add(save);$('p',$('.notice',bar)).textContent=error.message+' Your version is still in this tab.';pressed.disabled=false;}
 }),mineToo,keepFile];
 if(code==='gone')return [mineToo,keepFile];
 if(code==='signed_out'){const node=link('Sign in again','/#/portfolio/saved');node.target='_blank';return [node,button('Try again',()=>retry(save)),keepFile];}
 if(code==='other_account')return [keepFile];
 if(code==='offline')return [button('Try again',()=>retry(save)),keepFile];
 return [link('See saved studies','#/portfolio/saved'),button('Try again',()=>retry(save)),keepFile];
}

const when=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
export async function render(route,root,{signal}){
 root.innerHTML='<header class="page-head"><h1 tabindex="-1">Saved studies</h1><p>Studies save by themselves while you work. Game rounds you save are here too. Open one to carry on where you left off.</p></header><p id="saved-status" role="status"></p><div id="saved-list"></div>';
 const status=$('#saved-status',root),box=$('#saved-list',root);
 const say=(text,problem=false)=>{status.className=problem?'error':'status';status.textContent=text;};
 if(!owner){say('Saved studies are not available.');return;}
 say('Opening your saved studies…');await flush();if(signal.aborted)return;
 async function draw(focus){
  let items;
  try{items=await list();}
  catch(error){if(signal.aborted)return;say(error.message,true);box.replaceChildren(button('Try again',()=>{say('');draw();}));return;}
  if(signal.aborted)return;
  if(status.textContent.endsWith('…'))say('');
  if(!items.length){box.innerHTML='<section class="panel"><h2>Nothing saved yet</h2><p>Upload your holdings, or change something in the sample, and it will appear here.</p><div class="inline-actions"><a class="btn" href="#/portfolio/import">Upload holdings</a><a class="btn quiet" href="#/understanding/overview">Explore the sample</a></div></section>';if(focus)$('h1',root).focus();return;}
  box.replaceChildren(...items.map(row));
  if(focus)(box.querySelector('[data-id="'+focus+'"] button')||$('h1',root)).focus();
 }
 function row(item){
  const node=document.createElement('section'),title=document.createElement('h2'),detail=document.createElement('p'),actions=document.createElement('div');
  const place=kinds[item.kind],here=()=>place.save(item.id)?.id===item.id,isOpen=here();
  node.className='panel saved-study';node.dataset.id=item.id;title.textContent=item.name;detail.className='muted';
  detail.textContent=(item.kind==='game'?'Portfolio game':item.id===practiceId?'Practice copy of the sample':item.source)+' · Saved '+when.format(new Date(item.updated_at))+(isOpen?' · Open in this tab':'');
  actions.className='inline-actions';node.append(title,detail,actions);
  const act=(text,run)=>{const control=button(text,run);control.setAttribute('aria-label',text+' '+item.name);return control;};
  const attempt=async run=>{for(const control of node.querySelectorAll('button'))control.disabled=true;try{await run();}catch(error){if(signal.aborted)return;say(error.message,true);for(const control of node.querySelectorAll('button'))control.disabled=false;}};
  function buttons(focus=false){
   actions.replaceChildren(
    act('Open',()=>attempt(async()=>{if(!isOpen){
     const game=learning.game;
     if(item.kind==='game'&&roundChanged(game)&&!confirm('Open this round? The round in this tab has changes you have not saved.')){buttons(true);return;}
     say('Opening…');if(!await open(item.id,item.kind,signal))return;
    }
    if(!signal.aborted)location.hash=place.hash(item.id);})),
    act('Rename',rename),act('Delete',remove));
   if(focus)$('button',actions).focus();
  }
  function rename(){
   const form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input');
   form.className='inline-actions';label.textContent='New name';input.maxLength=80;input.required=true;input.value=item.name;label.append(input);
   const save=button('Save name');save.type='submit';form.append(label,save,button('Cancel',()=>buttons(true)));actions.replaceChildren(form);input.select();
   form.onsubmit=event=>{event.preventDefault();const name=input.value.trim();if(!name)return;attempt(async()=>{
    const save=place.save(item.id);
    // The open study may have moved on since this list was drawn, so rename it through its own save.
    if(isOpen&&item.kind==='study'){const section=studySection(item.id);place.rename(item.id,name);studyChanged(section);await settle(section.saved);if(unsaved(section.saved))throw Error('The new name is not saved yet.');}
    else{
     const {version}=await call('PATCH',{id:item.id,version:item.version,name});
     // An open round takes the name without saving anything else in it.
     if(here()&&save.version===item.version){const same=place.pack(learning.game).text===save.text;place.rename(item.id,name);save.version=version;if(same)save.text=place.pack(learning.game).text;}
    }
    say('Renamed to “'+name+'”.');await draw(item.id);
   });};
  }
  function remove(){
   const ask=document.createElement('p');ask.textContent='Delete “'+item.name+'” for good? This can’t be undone.'+(isOpen?' It will also close in this tab.':'');
   const no=button('Keep it',()=>buttons(true));
   const yes=act('Delete for good',()=>attempt(async()=>{
    const save=[...saves].find(entry=>entry.id===item.id);if(save){await save.busy;clearTimeout(save.timer);}
    try{await call('DELETE',{id:item.id});}catch(error){if(save&&(!save.problem||waiting(save)))retry(save);throw error;}
    if(save)forget(save);
    // That may have made room for a study that did not fit.
    await Promise.all([...saves].filter(entry=>['item_limit','storage_limit'].includes(entry.problem?.code)).map(retry));
    // Another study may have been opened while this one was being deleted.
    if(here()){place.close(item.id);if(signal.aborted)reload();}
    show();say('Deleted “'+item.name+'”.');await draw('none');
   }));
   actions.replaceChildren(ask,yes,no);no.focus();
  }
  buttons();return node;
 }
 await draw();
}

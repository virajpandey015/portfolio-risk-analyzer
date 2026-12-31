import {onStudyChange,sectionState} from './state.mjs';
import {restoreWorkspace,workspace} from './workspaces.mjs';
import {findingsFor,showStudy} from './research.mjs';
import {$,download} from './ui.mjs';
// The sample has one saved copy per person. A fixed ID means a second tab or device meets that copy instead of adding another.
const practiceId='00000000-0000-4000-8000-000000000001';
const sectionFor=id=>id===practiceId?'understanding':'portfolio';
const saves=new Set(),opening={};
let owner=null,bar=null,openProblem=null;

async function call(method,input,{timeout=20000}={}){
 const get=method==='GET',body=get?undefined:JSON.stringify({owner,...input}),size=body?new Blob([body]).size:0;
 const tooLarge=()=>Object.assign(Error('This study is too large to save.'),{code:'too_large'});
 // The host refuses requests over 4.5 MB.
 if(size>4400000)throw tooLarge();
 let reply,result={};
 try{
  reply=await fetch('/api/items'+(get?'?'+new URLSearchParams({owner,...input}):''),{method,body,cache:'no-store',signal:AbortSignal.timeout(timeout),
   headers:get?{}:{'Content-Type':'application/json'},
   // Small saves finish even if the page is closing. Browsers refuse larger ones.
   keepalive:size>0&&size<60000});
  result=await reply.json();
 }catch{if(reply?.status!==413)throw Object.assign(Error('We can’t reach your saved studies right now.'),{code:'offline'});}
 if(reply.ok)return result;
 if(reply.status===413)throw tooLarge();
 throw Object.assign(Error(result.error||'We can’t reach your saved studies right now.'),{code:result.code||'offline'});
}
// Everything that can change after an import. Prices never do, so they are sent once.
function snapshot(section){
 const {prices,name,...content}=workspace(section.study,section.notes,findingsFor(section.study,section));
 return {name:name.trim()||'Untitled study',content,text:JSON.stringify([name,content])};
}
const newSave=(id,prices)=>({id,prices,version:0,text:null,next:null,sent:null,busy:null,problem:null,timer:0,waits:0});
const unsaved=save=>Boolean(save.next||save.sent);
function changed(section){
 if(!section.study)return;
 const practice=section===sectionState('understanding');
 if(!section.saved){section.saved=newSave(practice?practiceId:crypto.randomUUID(),section.study.data);saves.add(section.saved);}
 const save=section.saved,next=snapshot(section);
 save.next=next.text===(save.sent?.text??save.text)?null:next;
 // A full account or an oversized study may fit after this change, so those are worth trying again.
 if(['content_size','prices_too_large','storage_limit','too_large'].includes(save.problem?.code))save.problem=null;
 // Prices are too big to send while a page closes, so a new study starts saving at once.
 if(!unsaved(save))save.problem=null;
 if(!save.problem)later(save,save.version?2000:0);
 show();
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
    call('POST',{id:save.id,name:sent.name,content:sent.content,prices:save.prices},{timeout:60000}));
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
function forget(save){clearTimeout(save.timer);save.next=save.sent=null;saves.delete(save);}

// True once the study is on screen. False when the person moved on while it was loading, so nothing is replaced.
async function open(id,signal){
 const section=sectionState(sectionFor(id)),was=section.saved;
 const pending=[...saves].find(save=>save.id===id);
 if(pending){
  await settle(pending);
  if(unsaved(pending))throw Error('This study has changes that are not saved yet. Sort those out first.');
 }
 const [row,{prices}]=await Promise.all([call('GET',{id}),call('GET',{id,part:'prices'})]);
 if(signal?.aborted||section.saved!==was)return false;
 const study=restoreWorkspace(JSON.stringify({...row.content,name:row.name,prices}));
 if(pending)forget(pending);
 const save=Object.assign(newSave(id,study.data),{version:row.version});
 showStudy(section,study,save);saves.add(save);if(openProblem?.name===sectionFor(id))openProblem=null;
 // Compare later changes with the study as it opened, so opening alone never saves.
 save.text=snapshot(section).text;show();return true;
}
const list=async()=>(await call('GET',{})).items;
// Brings back the practice copy or the latest study, once per section and never over work already open.
export function start(user,name){
 if(!owner){
  owner=user;onStudyChange(changed);
  bar=document.createElement('div');bar.id='save-bar';bar.innerHTML='<p class="save-state"></p><div class="notice" hidden><p role="status"></p><div class="inline-actions"></div></div>';$('#page').before(bar);
  addEventListener('online',()=>{for(const save of saves)if(waiting(save))retry(save);});
  document.addEventListener('visibilitychange',()=>{for(const save of saves)if(!waiting(save))send(save);else if(!document.hidden)retry(save);});
 }
 return opening[name]??=(async()=>{
  try{
   // A copy of the sample is not the person's own portfolio, so it opens only when they choose it.
   const item=(await list()).find(row=>sectionFor(row.id)===name&&!(name==='portfolio'&&row.source?.startsWith('Synthetic')));
   if(item&&!sectionState(name).saved)await open(item.id);
   openProblem=null;
  }catch(error){openProblem={name,error};}
  show();
 })();
}
const reload=()=>dispatchEvent(new Event('hashchange'));

const button=(text,onclick)=>{const node=document.createElement('button');node.type='button';node.className='quiet';node.textContent=text;node.onclick=onclick;return node;};
const link=(text,href)=>{const node=document.createElement('a');node.className='btn quiet';node.textContent=text;node.href=href;return node;};
function show(){
 if(!bar)return;
 const section=document.querySelector('#app').dataset.section,current=sectionState(section)?.saved;
 const open=['understanding','portfolio'].map(name=>sectionState(name).saved);
 for(const save of saves)if(!unsaved(save)&&!open.includes(save))saves.delete(save);
 // A study that was replaced while unsaved still matters, so its problem stays on screen too.
 const save=current?.problem?current:[...saves].find(item=>item.problem),state=$('.save-state',bar),box=$('.notice',bar);
 state.textContent=!current||current.problem?'':unsaved(current)?'Saving…':'Saved';
 const message=save?'“'+(save.next||save.sent).name+'” is not saved. '+save.problem.message:
  openProblem?.name===section?'Your saved work could not be opened. '+openProblem.error.message:'';
 const key=message+(save?.id||'');
 if(box.dataset.key===key)return;
 box.dataset.key=key;box.hidden=!message;$('p',box).textContent=message;
 $('.inline-actions',box).replaceChildren(...!message?[]:save?actions(save):[button('Try again',()=>{delete opening[section];openProblem=null;reload();})]);
}
function actions(save){
 const {code}=save.problem,mine=()=>save.next||save.sent;
 const keep=button('Download my version',()=>{const {name,content}=mine();download('research_workspace.json',JSON.stringify({...content,name,prices:save.prices}));});
 const copy=button('Keep mine as a copy',()=>{
  // The original stays as it is on the server. This version carries on under its own ID.
  const latest=mine(),name=latest.name.slice(0,70).trim()+' (my copy)',section=['understanding','portfolio'].map(sectionState).find(item=>item.saved===save);
  Object.assign(save,{id:crypto.randomUUID(),version:0,text:null,sent:null,problem:null,next:{...latest,name,text:JSON.stringify([name,latest.content])}});
  if(section)section.study.name=name;
  send(save);reload();
 });
 if(code==='clash')return [button('Open the newer one',async event=>{
  const pressed=event.currentTarget;pressed.disabled=true;const held={next:save.next,sent:save.sent};
  // Let go of this version only once the newer one has opened.
  try{save.next=save.sent=null;if(!await open(save.id))throw Error('Another study was opened first.');const target='#/'+sectionFor(save.id)+'/overview';if(location.hash===target)reload();else location.hash=target;}
  catch(error){Object.assign(save,held);saves.add(save);$('p',$('.notice',bar)).textContent=error.message+' Your version is still in this tab.';pressed.disabled=false;}
 }),copy,keep];
 if(code==='gone')return [copy,keep];
 if(code==='signed_out'){const node=link('Sign in again','/#/portfolio/saved');node.target='_blank';return [node,button('Try again',()=>retry(save)),keep];}
 if(code==='other_account')return [keep];
 if(code==='offline')return [button('Try again',()=>retry(save)),keep];
 return [link('See saved studies','#/portfolio/saved'),button('Try again',()=>retry(save)),keep];
}

const when=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
export async function render(route,root,{signal}){
 root.innerHTML='<header class="page-head"><h1 tabindex="-1">Saved studies</h1><p>Studies save by themselves while you work. Open one to carry on where you left off.</p></header><p id="saved-status" role="status"></p><div id="saved-list"></div>';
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
  const section=sectionState(sectionFor(item.id)),isOpen=section.saved?.id===item.id;
  node.className='panel saved-study';node.dataset.id=item.id;title.textContent=item.name;detail.className='muted';
  detail.textContent=(item.id===practiceId?'Practice copy of the sample':item.source)+' · Saved '+when.format(new Date(item.updated_at))+(isOpen?' · Open in this tab':'');
  actions.className='inline-actions';node.append(title,detail,actions);
  const act=(text,run)=>{const control=button(text,run);control.setAttribute('aria-label',text+' '+item.name);return control;};
  const attempt=async run=>{for(const control of node.querySelectorAll('button'))control.disabled=true;try{await run();}catch(error){if(signal.aborted)return;say(error.message,true);for(const control of node.querySelectorAll('button'))control.disabled=false;}};
  function buttons(focus=false){
   actions.replaceChildren(
    act('Open',()=>attempt(async()=>{if(!isOpen){say('Opening…');if(!await open(item.id,signal))return;}if(!signal.aborted)location.hash='#/'+sectionFor(item.id)+'/overview';})),
    act('Rename',rename),act('Delete',remove));
   if(focus)$('button',actions).focus();
  }
  function rename(){
   const form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input');
   form.className='inline-actions';label.textContent='New name';input.maxLength=80;input.required=true;input.value=item.name;label.append(input);
   const save=button('Save name');save.type='submit';form.append(label,save,button('Cancel',()=>buttons(true)));actions.replaceChildren(form);input.select();
   form.onsubmit=event=>{event.preventDefault();const name=input.value.trim();if(!name)return;attempt(async()=>{
    // The open study may have moved on since this list was drawn, so rename it through its own save.
    if(isOpen){section.study.name=name;changed(section);await settle(section.saved);if(unsaved(section.saved))throw Error('The new name is not saved yet.');}
    else await call('PATCH',{id:item.id,version:item.version,name});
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
    if(section.saved?.id===item.id){showStudy(section);if(signal.aborted)reload();}
    show();say('Deleted “'+item.name+'”.');await draw('none');
   }));
   actions.replaceChildren(ask,yes,no);no.focus();
  }
  buttons();return node;
 }
 await draw();
}

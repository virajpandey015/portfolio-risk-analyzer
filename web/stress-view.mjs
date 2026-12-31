import {normalize,path,sum} from './engine.mjs';
import {state,activeSection} from './state.mjs';
import {cashSymbol} from './holdings.mjs';
import {$,chart,download,errorBox,esc,metric,money,pct,table} from './ui.mjs';
import {rolling} from './roll.mjs';

export function shockOutcome(weights,shocks,base){
 const mix=normalize(weights);
 if(mix.length!==shocks.length||shocks.some(value=>!Number.isFinite(value)||value< -1||value>5))throw Error('Enter one shock per asset between −100% and +500%.');
 if(!Number.isFinite(base)||base<=0)throw Error('The modeled starting value is outside the supported range.');
 const contributions=mix.map((weight,i)=>weight*shocks[i]);
 const change=Math.max(-1,sum(contributions));
 const impact=base*change,ending=base+impact;
 if(!Number.isFinite(ending))throw Error('The modeled ending value is outside the supported range.');
 return {change,impact,ending,dollars:contributions.map(value=>value*base)};
}

export function renderStress(a,root,{panel,saveFinding,bindNote,settingsRecord}){
 const s=state.study,dates=a.data.dates,last=dates.length-1,replayDate=state.shockSnapshot?.study===s.id?state.shockSnapshot.date:null;
 const replayIndex=dates.indexOf(replayDate);
 const scope=s.id+':'+(replayIndex>=0?replayDate:'');
 if(state.shockDraft?.scope!==scope)state.shockDraft={scope,basis:replayIndex>=0?'replay':activeSection==='portfolio'?'start':'latest',shocks:a.data.columns.map(name=>name===cashSymbol?'0':'-20')};
 const draft=state.shockDraft;
 const bases=[['latest','Latest modeled holdings',last],['start','Applied allocation',0]];
 if(replayIndex>=0)bases.push(['replay','Replay date · '+replayDate,replayIndex]);
 const choose=(values,selected)=>values.map(value=>'<option'+(value===selected?' selected':'')+'>'+value+'</option>').join('');
 const fields=a.data.columns.map((name,i)=>'<label>'+esc(name)+' shock (%)<input name="shock'+i+'" type="number" min="-100" max="500" value="'+esc(draft.shocks[i])+'" step="any" required></label>').join('');
 root.insertAdjacentHTML('beforeend',panel('Try a price shock',
  '<p class="muted">Choose a hypothetical market decline or enter your own price changes. Results show the immediate modeled effect on the selected allocation.</p><form id="shocks"><div class="inline-actions"><button type="button" class="quiet" id="market-shock-10">Market −10%</button><button type="button" class="quiet" id="market-shock-20">Market −20%</button></div><label>Allocation basis<select name="basis" aria-label="Allocation basis">'+bases.map(([value,label])=>'<option value="'+value+'"'+(draft.basis===value?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label><div class="grid">'+fields+'</div>'+
  '<div class="inline-actions"><button>Apply hypothetical shock</button><button type="button" class="quiet" id="zero-shocks">Reset shocks to zero</button><button type="button" class="quiet" id="largest-shock">Largest priced holding −25%</button></div><p id="shock-error" class="status" role="status"></p></form><div id="shock-result"></div>')+
  panel('Resample historical joint returns','<p class="muted">Circular blocks keep assets together and retain dependence within each sampled block. The bands show percentiles at each horizon across the resampled paths.</p><form id="simulation"><div class="grid"><label>Horizon<select name="days">'+choose([63,126,252],252)+'</select></label><label>Paths<select name="count">'+choose([250,500,1000],500)+'</select></label><label>Block length<select name="block">'+choose([1,5,21],5)+'</select></label><label>Seed<input type="number" name="seed" min="0" max="4294967295" value="42" required></label><label>Initial allocation<select name="basis"><option value="Starting mix"'+(activeSection==='portfolio'?' selected':'')+'>Applied allocation</option><option value="Latest holdings"'+(activeSection!=='portfolio'?' selected':'')+'>Latest modeled holdings</option></select></label></div><p><button id="run-sim" class="quiet">Run resampling</button></p><p id="sim-status" role="status"></p></form><div id="sim-result"></div>'));
 const form=$('#shocks',root),status=$('#shock-error',root),result=$('#shock-result',root);
 const basisField=form.elements.namedItem('basis');
 const inputs=a.weights.map((_,i)=>form.elements.namedItem('shock'+i));
 const moneyValue=value=>money(value,s.currency,2);
 const weightsAt=(portfolio,weights,i)=>i===0?weights:portfolio.weights[i-1];
 const activeBasis=()=>bases.find(([value])=>value===basisField.value)||bases[0];
 let alternative=null;
 const figures=rolling(result);
 function edited(){
  draft.basis=basisField.value;draft.shocks=inputs.map(input=>input.value);
  figures.keep();result.replaceChildren();status.className='status';status.textContent='Apply the shock to update the results.';
 }
 form.oninput=edited;basisField.onchange=edited;
 for(const fall of [10,20])$('#market-shock-'+fall,root).onclick=()=>{inputs.forEach((input,i)=>input.value=a.data.columns[i]===cashSymbol?'0':String(-fall));edited();form.requestSubmit();};
 $('#zero-shocks',root).onclick=()=>{inputs.forEach(input=>input.value='0');edited();};
 $('#largest-shock',root).onclick=()=>{
  const weights=weightsAt(a.path,a.weights,activeBasis()[2]),priced=weights.map((value,i)=>a.data.columns[i]===cashSymbol?-1:value),largest=priced.indexOf(Math.max(...priced));
  inputs.forEach((input,i)=>input.value=i===largest?'-25':'0');
  edited();
 };
 form.onsubmit=e=>{
  e.preventDefault();figures.keep();result.replaceChildren();
  try{
   const [basis,,index]=activeBasis(),date=dates[index],shocks=inputs.map(input=>Number(input.value)/100);
   const weights=weightsAt(a.path,a.weights,index),base=s.capital*a.path.wealth[index],original=shockOutcome(weights,shocks,base);
   let other=null;
   if(basis==='replay'&&state.alternative){
    alternative??=path(a.assetReturns,dates.slice(1),state.alternative,a.settings.policy,a.settings.fee);
    const otherWeights=weightsAt(alternative,state.alternative,index),otherBase=s.capital*alternative.wealth[index];
    other={weights:otherWeights,base:otherBase,...shockOutcome(otherWeights,shocks,otherBase)};
   }
   const rows=a.data.columns.map((name,i)=>[name,pct(weights[i],2),pct(shocks[i],2),moneyValue(original.dollars[i]),...(other?[moneyValue(other.dollars[i])]:[])]);
   result.innerHTML='<div class="metrics">'+metric('Portfolio shock return',pct(original.change,2))+metric('Portfolio value before shock',moneyValue(base))+metric('Portfolio shock impact',moneyValue(original.impact))+metric('Portfolio value after shock',moneyValue(original.ending))+'</div>'+
    (other?table(['Replay path','Before shock','Shock return','Impact','After shock'],[['Original',moneyValue(base),pct(original.change,2),moneyValue(original.impact),moneyValue(original.ending)],['Comparison',moneyValue(other.base),pct(other.change,2),moneyValue(other.impact),moneyValue(other.ending)]]):'')+
    table(['Holding','Portfolio weight','Assumed move','Portfolio impact',...(other?['Replay comparison impact']:[])],rows)+
    '<p class="muted">This is one assumed move from modeled holdings on '+date+'. The result includes only the supplied price changes.</p>'+
    '<label>Shock scenario note<textarea id="shock-note" maxlength="1000"></textarea></label><div class="inline-actions"><button type="button" id="save-shock" class="quiet">Save scenario finding</button><button type="button" id="shock-back" class="quiet">Replay this date</button></div><p id="shock-saved" class="status" role="status"></p>';
   figures.roll();
   status.className='status';status.textContent='Hypothetical shock based on '+date+' holdings.';
   bindNote(result,'shock-note',JSON.stringify([date,weights,other?.weights,shocks,a.settings]));
   $('#save-shock',result).onclick=()=>saveFinding({
    type:'shock_scenario',date,basis,assets:a.data.columns,weights,shocks,base,portfolio:original,replay_comparison:other,annotation:$('#shock-note',result).value,
   },$('#shock-saved',result),'Scenario saved to the evidence notebook.');
   $('#shock-back',result).onclick=()=>{state.replayCursor=index;location.hash='/replay';};
  }catch(error){errorBox(status,error);}
 };
 if(draft.autoApply){delete draft.autoApply;form.requestSubmit();}
 const simForm=$('#simulation',root),run=$('#run-sim',root),simStatus=$('#sim-status',root),simResult=$('#sim-result',root);
 const signature=JSON.stringify([s.id,a.weights,a.settings,dates[0],dates[last]]);
 const saved=state.simulation?.signature===signature?state.simulation:null;
 const draftInputs=state.simulationDraft?.signature===signature?state.simulationDraft.values:saved?.parameters;
 if(draftInputs)for(const [name,value] of Object.entries(draftInputs))simForm.elements.namedItem(name).value=value;
 const simFigures=rolling(simResult);
 let worker=null;
 function stop(){
  worker?.terminate();worker=null;run.disabled=false;
 }
 function showSimulation(sim){
  const capital=s.capital*(sim.parameters.basis==='Latest holdings'?a.path.wealth[last]:1);
  const series=['5th percentile','Median','95th percentile'].map((name,i)=>({name,values:sim.bands.map(row=>row[i]*capital)}));
  simResult.innerHTML='<div class="metrics">'+metric('Sampled losing-path fraction',pct(sim.lossFraction))+metric('Terminal median change',pct(sim.terminalMedian))+'</div>'+chart(series,sim.bands.map((_,i)=>String(i)))+'<button id="sim-download" class="quiet">Download resampling evidence</button>';
  simFigures.roll();
  $('#sim-download',simResult).onclick=()=>download('resampling_evidence.json',JSON.stringify({settings:settingsRecord(),...sim},null,2));
 }
 function invalidate(){
  stop();simFigures.keep();simResult.replaceChildren();state.simulation=null;
  state.simulationDraft={signature,values:Object.fromEntries(new FormData(simForm))};
 }
 simForm.oninput=()=>{invalidate();simStatus.className='status';simStatus.textContent='Run resampling to update the results.';};
 simForm.onsubmit=e=>{
  e.preventDefault();invalidate();
  const fd=new FormData(e.currentTarget),parameters={days:Number(fd.get('days')),count:Number(fd.get('count')),block:Number(fd.get('block')),seed:Number(fd.get('seed')),basis:fd.get('basis')};
  try{
   const request=new Worker(new URL('./simulation-worker.mjs',import.meta.url),{type:'module'});
   worker=request;run.disabled=true;
   simStatus.className='status';simStatus.textContent='Resampling in the background…';
   request.onmessage=({data})=>{
    if(worker!==request)return;
    stop();
    if(data.error){errorBox(simStatus,Error(data.error));return;}
    try{
     state.simulation={signature,parameters,...data};
     showSimulation(state.simulation);
     simStatus.textContent='Finished. These fractions summarize the sampled paths.';
    }catch(error){errorBox(simStatus,error);}
   };
   request.onerror=()=>{
    if(worker!==request)return;
    stop();errorBox(simStatus,Error('Resampling could not finish. Try again or choose fewer paths.'));
   };
   request.postMessage({returns:a.assetReturns,weights:a.weights,initial:parameters.basis==='Latest holdings'?a.path.weights.at(-1):a.weights,settings:a.settings,...parameters});
  }catch(error){stop();errorBox(simStatus,error);}
 };
 if(saved){showSimulation(saved);simStatus.textContent='Finished. These fractions summarize the sampled paths.';}
 return stop;
}

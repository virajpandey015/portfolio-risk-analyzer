import {episodes} from './engine.mjs';
import {comparisonFor,latestRiskFor} from './workspaces.mjs';
import {state} from './state.mjs';
import {$,esc,num,pct} from './ui.mjs';

const questions=[
 ['drawdown','How far did the portfolio fall?'],
 ['risk','Which holding drove the most volatility?'],
 ['tail','How much data backs the loss estimate?'],
 ['comparison','How did it compare?'],
];

export function mountStudyGuide(root,study,a){
 root.innerHTML='<details><summary>Explore built-in study questions</summary><p>Choose a question to read an explanation calculated in this browser. Nothing here is sent to the assistant.</p>'+
  (a?'<p id="guide-source" class="muted"></p>':'<p class="muted">Open the notebook and apply a study to see answers with your numbers. <a href="#/overview">Open the notebook</a></p>')+
  '<div class="inline-actions" role="group" aria-label="Study questions">'+questions.map(([id,text])=>'<button type="button" class="quiet" data-question="'+id+'" aria-pressed="false">'+esc(text)+'</button>').join('')+'</div><div id="guide-answer" class="notice" role="status"></div></details>';
 if(a)$('#guide-source',root).textContent=study.source+' · '+a.data.dates[0]+' to '+a.data.dates.at(-1);
 const box=$('#guide-answer',root);
 function show(id){
  state.guideQuestion=id;
  root.querySelectorAll('[data-question]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.question===id)));
  let answer='',link=null,action=null;
  if(id==='drawdown'){
   const dip=a&&episodes(a.path.wealth)[0];
   answer='Drawdown measures how far value fell from a previous high.';
   if(a)answer+=dip?' The deepest fall was '+pct(dip.depth,2)+' from '+a.data.dates[dip.peak]+' to '+a.data.dates[dip.trough]+'.':' This sample had no drawdown episode.';
   if(dip){link=['#/replay','Replay the trough'];action=()=>{state.replayCursor=dip.trough;};}
  }else if(id==='risk'){
   answer='A holding can contribute more or less volatility than its portfolio weight suggests because its price moves with other holdings.';
   if(a){
    const weights=a.path.weights.at(-1),risk=latestRiskFor(a);
    const top=risk.shares.reduce((best,value,index)=>Number.isFinite(value)&&(best===-1||value>risk.shares[best])?index:best,-1);
    answer+=top===-1?' The modeled portfolio had too little variation for a reliable share calculation.':' '+a.data.columns[top]+' had the largest estimated risk share, '+pct(risk.shares[top],2)+', with a latest allocation of '+pct(weights[top],2)+'.';
    link=['#/risk','Open Risk & allocation'];
   }
  }else if(id==='tail'){
   answer='Historical expected shortfall averages the worst portion of the sample. Fewer observations in that tail make the estimate sensitive to individual days.';
   if(a){
    const tail=a.path.returns.length*(1-a.settings.confidence);
    answer+=' The '+pct(a.settings.confidence,0)+' confidence estimate uses the equivalent of '+num(tail,2)+' of '+a.path.returns.length+' daily returns.';
    link=['#/data','Review the data checks'];
   }
  }else{
   answer='A comparison gives you a reference for the same dates and starting value.';
   if(a){
    const other=comparisonFor(study,a),gap=a.path.wealth.at(-1)-other.path.wealth.at(-1);
    answer+=' The portfolio finished '+num(Math.abs(gap)*100,2)+' percentage points '+(gap<0?'below':'above')+' '+other.label+' over this sample.';
    if(Math.abs(gap)<.00005)answer='The portfolio and '+other.label+' finished within 0.005 percentage points of each other over this sample.';
    link=['#/detective','Open the return breakdown'];action=()=>{state.detectiveTab='breakdown';};
   }
  }
  box.textContent=answer;
  if(link){
   const a=document.createElement('a');a.href=link[0];a.textContent=link[1];a.onclick=action;box.append(' ',a);
  }
 }
 root.querySelectorAll('[data-question]').forEach(button=>button.onclick=()=>show(button.dataset.question));
 show(state.guideQuestion||'drawdown');
}

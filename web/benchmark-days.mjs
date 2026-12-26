import {csv,mean} from './engine.mjs';
import {$,download,errorBox,esc,metric,num,pct,table} from './ui.mjs';

const labels={down:'Comparison fell',flat:'Inside the band',up:'Comparison rose'};

export function benchmarkDays(portfolio,comparison,dates,band){
 if(!Number.isFinite(band)||band<0||band>.25)throw Error('Enter a daily comparison band from 0% to 25%.');
 if(portfolio.length!==comparison.length||dates.length!==portfolio.length+1||!portfolio.length)throw Error('The comparison needs matching daily returns.');
 const groups={down:[],flat:[],up:[]};
 for(let i=0;i<portfolio.length;i++){
  const original=portfolio[i],other=comparison[i],gap=original-other;
  const group=other< -band?'down':other>band?'up':'flat';
  groups[group].push({date:dates[i+1],index:i+1,original,other,gap,group});
 }
 return Object.entries(groups).map(([key,days])=>{
  if(!days.length)return {key,days,summary:null};
  const above=days.filter(row=>row.gap>1e-12).length;
  const below=days.filter(row=>row.gap< -1e-12).length;
  return {key,days,summary:{observations:days.length,mean_portfolio_return:mean(days.map(row=>row.original)),mean_comparison_return:mean(days.map(row=>row.other)),mean_gap:mean(days.map(row=>row.gap)),above,below,tied:days.length-above-below}};
 });
}

export function mountBenchmarkDays(root,{analysis:a,comparison,saveFinding,bindNote,replay,preferences}){
 root.innerHTML='<p>Group each day by how '+esc(comparison.label)+' moved. Compare its average daily return with the applied portfolio on those same dates.</p>'+
  '<form id="benchmark-day-form"><div class="controls"><label>Quiet band around zero (%)<input name="band" type="number" min="0" max="25" value="'+preferences.band+'" step="any" required></label><button>Group daily returns</button></div></form>'+
  '<p id="benchmark-day-status" class="status" role="status"></p><div id="benchmark-day-results"></div>';
 const form=$('#benchmark-day-form',root),status=$('#benchmark-day-status',root),results=$('#benchmark-day-results',root);
 const points=value=>(value>=.00005?'+':'')+num(value*100,2)+' pp';
 function show(band){
  const data=benchmarkDays(a.path.returns,comparison.path.returns,a.data.dates,band);
  status.className='status';status.textContent=a.path.returns.length+' matched daily returns. The middle group includes both boundaries at ±'+pct(band,2)+'.';
  results.hidden=false;
  results.innerHTML='<div class="benchmark-groups" role="group" aria-label="Daily return groups">'+data.map(group=>'<button type="button" class="quiet" data-day-group="'+group.key+'" aria-pressed="false"'+(group.days.length?'':' disabled')+'><strong>'+labels[group.key]+'</strong><span>'+group.days.length+' days</span></button>').join('')+'</div>'+
   '<div id="benchmark-group"></div><button type="button" class="quiet" id="download-benchmark-days">Download all grouped days</button>'+
   '<p class="muted">These groups use the comparison’s return on the same day. Group averages are descriptive because the selected days may be scattered through the study.</p>';
  const groupBox=$('#benchmark-group',results);
  function select(group){
   const {summary,days,key}=group;
   if(!summary)return;
   preferences.group=key;
   results.querySelectorAll('[data-day-group]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.dayGroup===key)));
   const ranked=[...days].sort((x,y)=>x.gap-y.gap||x.index-y.index),lowest=ranked[0],highest=ranked.at(-1);
   groupBox.innerHTML='<div class="metrics">'+metric('Mean portfolio return',pct(summary.mean_portfolio_return,2))+metric('Mean comparison return',pct(summary.mean_comparison_return,2))+metric('Mean gap',points(summary.mean_gap))+metric('Days ahead',summary.above+' / '+days.length)+'</div>'+
    '<p>'+summary.below+' behind · '+summary.tied+' tied. '+(days.length<10?'This group contains fewer than 10 observations.':'')+'</p>'+
    table(['Relative result','Date','Portfolio','Comparison','Gap'],[['Lowest gap',lowest],['Highest gap',highest]].map(([label,row])=>[label,row.date,pct(row.original,2),pct(row.other,2),points(row.gap)]))+
    '<label>Daily comparison note<textarea id="benchmark-day-note" maxlength="1000"></textarea></label>'+
    '<div class="inline-actions"><button type="button" id="save-benchmark-days" class="quiet">Save group finding</button><button type="button" class="quiet" id="replay-low-gap">Replay the lowest gap</button></div><p id="benchmark-day-saved" role="status"></p>';
   bindNote(groupBox,band,key);
   $('#save-benchmark-days',groupBox).onclick=()=>saveFinding({
    type:'benchmark_days',weights:a.weights,comparison:comparison.label,quiet_band:band,group:key,summary,
    lowest_gap:lowest,highest_gap:highest,annotation:$('#benchmark-day-note',groupBox).value,
   },$('#benchmark-day-saved',groupBox));
   $('#replay-low-gap',groupBox).onclick=()=>replay(lowest.index);
  }
  const first=data.find(group=>group.key===preferences.group&&group.summary)||data.find(group=>group.summary);
  results.querySelectorAll('[data-day-group]').forEach(button=>button.onclick=()=>select(data.find(group=>group.key===button.dataset.dayGroup)));
  $('#download-benchmark-days',results).onclick=()=>{
   const rows=data.flatMap(group=>group.days).sort((x,y)=>x.index-y.index);
   download('benchmark_grouped_days.csv',csv(['Date','Comparison','Group','Quiet band','Portfolio return','Comparison return','Return gap'],rows.map(row=>[row.date,comparison.label,labels[row.group],band,row.original,row.other,row.gap])),'text/csv');
  };
  select(first);
 }
 form.oninput=()=>{results.hidden=true;status.className='status';status.textContent='Group daily returns to use the new band.';};
 const run=()=>{
  try{
   const value=Number(form.elements.namedItem('band').value);
   show(value/100);preferences.band=value;
  }catch(error){results.hidden=true;errorBox(status,error);}
 };
 form.onsubmit=e=>{e.preventDefault();run();};
 run();
}

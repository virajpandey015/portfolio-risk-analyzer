import {$,chart,download,errorBox,metric,money,pct,table} from './ui.mjs';
import {csv} from './engine.mjs';
import {rolling} from './roll.mjs';

export function mountPolicyLab(root,{analysis:a,study,saveFinding,bindNote}){
 const dates=a.data.dates,currency=study.currency,capital=study.capital;
 root.innerHTML='<p>Start each policy with this study’s applied weights and price history. Change the fee to see how costs affect the same three choices.</p>'+
  '<form id="policy-form"><div class="controls"><label>Test fee per dollar traded (bps)<input name="fee" type="number" min="0" max="100" step="any" value="'+a.settings.fee+'" required></label><button class="quiet">Compare policies</button></div></form>'+
  '<p id="policy-status" class="status" role="status"></p><div id="policy-results"></div>';
 const form=$('#policy-form',root),status=$('#policy-status',root),results=$('#policy-results',root);
 const source=a.settings.policy;
 const figures=rolling(results);
 let worker=null;
 function clear(){
  worker?.terminate();
  worker=null;
  figures.keep();results.replaceChildren();
 }
 function show(policies,fee){
  const hold=policies[0];
  const rows=policies.map(p=>[
   p.policy+(p.policy===source?' · applied policy':''),
   pct(p.stats.total_return,2),
   pct(p.stats.max_drawdown,2),
   pct(p.stats.annualized_volatility,2),
   money(p.ending*capital,currency,2),
   money(p.fees*capital,currency,2),
   money((p.gross-p.ending)*capital,currency,2),
   money(p.traded*capital,currency,2),
   p.tradeEvents,
  ]);
  const headers=['Policy','Net return','Drawdown','Annualized volatility','Ending value','Fees paid','Ending value lost to fees','Total traded','Trading dates'];
  results.innerHTML='<div class="metrics">'+metric('Monthly vs. buy and hold',money((policies[1].ending-hold.ending)*capital,currency,2))+metric('Daily vs. buy and hold',money((policies[2].ending-hold.ending)*capital,currency,2))+'</div>'+
   table(headers,rows)+'<p class="muted">Total traded includes both purchases and sales. Fees paid are the sum of historical model charges. Ending value lost to fees compares each policy with its own zero-fee path and includes compounding. Initial purchases are excluded.</p>'+
   '<label>Chart measure<select id="policy-chart-measure" aria-label="Chart measure"><option value="wealth">Portfolio value</option><option value="drawdown">Drawdown</option></select></label><div id="policy-chart"></div>'+
   '<label>Policy comparison note<textarea id="policy-note" maxlength="1000"></textarea></label><div class="inline-actions"><button type="button" id="save-policy" class="quiet">Save policy comparison</button><button type="button" id="download-policy" class="quiet">Download policy comparison</button></div><p id="policy-saved" class="status" role="status"></p>';
  figures.roll();bindNote(results,fee);
  const chartMeasure=$('#policy-chart-measure',results);
  const draw=()=>{
   const dip=chartMeasure.value==='drawdown';
   const series=policies.map(p=>({name:p.policy,values:dip?p.drawdown:p.wealth.map(value=>value*capital)}));
   $('#policy-chart',results).innerHTML=chart(series,dates,{percent:dip,height:275});
  };
  chartMeasure.onchange=draw;draw();
  $('#save-policy',results).onclick=()=>{
   saveFinding({type:'rebalance_comparison',weights:a.weights,tested_fee_bps:fee,policies:policies.map(({wealth,drawdown,...summary})=>summary),annotation:$('#policy-note',results).value},$('#policy-saved',results));
  };
  $('#download-policy',results).onclick=()=>download('rebalance_comparison.csv',csv(['Fee (bps)','Currency',...headers],policies.map(p=>[fee,currency,p.policy,p.stats.total_return,p.stats.max_drawdown,p.stats.annualized_volatility,p.ending*capital,p.fees*capital,(p.gross-p.ending)*capital,p.traded*capital,p.tradeEvents])),'text/csv');
 }
 form.oninput=()=>{clear();status.className='status';status.textContent='Apply the fee to update the comparison.';};
 form.onsubmit=e=>{
  e.preventDefault();clear();
  const fee=Number(form.elements.namedItem('fee').value);
  try{
   const request=new Worker(new URL('./policy-worker.mjs',import.meta.url),{type:'module'});
   worker=request;
   status.className='status';
   status.textContent='Comparing the three rebalancing policies…';
   request.onerror=()=>{
    if(worker!==request)return;
    clear();errorBox(status,Error('The comparison could not start. Try again from Tradeoff Lab.'));
   };
   request.onmessage=({data})=>{
    if(worker!==request)return;
    clear();
    if(data.error){errorBox(status,Error(data.error));return;}
    try{
     show(data.policies,fee);
     status.textContent='All three paths use the same starting mix and '+fee+' bps per dollar traded.';
    }catch(error){clear();errorBox(status,error);}
   };
   request.postMessage({returns:a.assetReturns,dates:dates.slice(1),weights:a.weights,settings:a.settings,fee});
  }catch(error){clear();errorBox(status,error);}
 };
 return clear;
}

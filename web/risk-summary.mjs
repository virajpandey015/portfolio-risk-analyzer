import {episodes,sum} from './engine.mjs';
import {cashSymbol} from './holdings.mjs';
import {appliedRiskFor} from './workspaces.mjs';
import {state} from './state.mjs';
import {$,esc,money,pct,num,table} from './ui.mjs';
import {rolling} from './roll.mjs';
import {glide} from './slide.mjs';

// Measure the applied allocation, rather than mistaking a historical buy-and-hold path's drift for today's holdings.
export function riskSnapshot(analysis){
 const weights=analysis.weights,risks=appliedRiskFor(analysis);
 const holdings=analysis.data.columns.map((name,i)=>({name,weight:weights[i],share:risks.shares[i],volatility:Math.sqrt(Math.max(0,risks.cov[i][i])*analysis.settings.ppy),drawdown:episodes(analysis.data.values.map(row=>row[i]))[0]?.depth??0}));
 return {holdings,largest:[...holdings].sort((a,b)=>b.weight-a.weight)[0],driver:[...holdings].filter(row=>Number.isFinite(row.share)).sort((a,b)=>b.share-a.share)[0]??null,
  volatility:risks.volatility,effectiveHoldings:1/sum(weights.map(weight=>weight**2)),drawdown:episodes(analysis.path.wealth)[0]??null,
  invested:sum(holdings.filter(row=>row.name!==cashSymbol).map(row=>row.weight))};
}

export function mountRiskSummary(root,analysis,study){
 const snapshot=riskSnapshot(analysis),sample=study.source.startsWith('Synthetic'),weights=snapshot.holdings,imported=study.source.startsWith('Imported'),driver=snapshot.driver,largest=snapshot.largest;
 const context=state,moneyLabel=imported&&study.source.startsWith('Imported allocation weight')?'Illustrative starting value':imported?'Applied portfolio value':'Study starting value';
 const cards=[
  ['Estimated annual volatility',pct(snapshot.volatility),'How much this applied mix varied, based on its observed daily price returns.'],
  ['Largest historical drop',pct(analysis.metrics.max_drawdown),snapshot.drawdown?'From '+analysis.data.dates[snapshot.drawdown.peak]+' to '+analysis.data.dates[snapshot.drawdown.trough]+', in the reconstructed history.':'No peak-to-trough decline observed in this sample.'],
  ['Largest holding',largest.name,pct(largest.weight)+' of your applied allocation.'],
  ['Biggest risk contributor',driver?driver.name:'No measurable volatility',driver?pct(driver.share)+' of estimated volatility risk, including how the holdings move together.':'Risk contributions are undefined when the modeled portfolio has no measurable volatility.'],
 ];
 const facts=cards.map(([title,value,copy])=>'<article class="risk-fact"><h3>'+esc(title)+'</h3><strong>'+esc(value)+'</strong><p>'+esc(copy)+'</p></article>').join('');
 const bar=value=>Math.min(100,Math.max(0,Math.abs(value)*100));
 const rows=visible=>visible.map(row=>'<div class="exposure-row"><div class="exposure-name">'+esc(row.name)+'</div><div class="exposure-amount"><div><span>Weight</span><strong>'+pct(row.weight,1)+'</strong></div><div class="exposure-track"><i style="width:'+bar(row.weight)+'%"></i></div></div><div class="exposure-amount"><div><span>Risk share</span><strong>'+pct(row.share,1)+'</strong></div><div class="exposure-track risk-track"><i class="'+(row.share<0?'offset':'')+'" style="width:'+bar(Number.isFinite(row.share)?row.share:0)+'%"></i></div></div></div>').join('');
 const detail='<details class="risk-all-holdings"><summary>See all '+weights.length+' holdings</summary><div id="risk-holdings-table"></div></details>';
 root.innerHTML='<section class="risk-intro"><div><span class="risk-source-label">'+(sample?'Sample portfolio':imported?'Your uploaded portfolio':'Your portfolio study')+'</span><h2>Portfolio risk snapshot</h2><p>'+esc(moneyLabel)+' · '+esc(money(study.capital,study.currency))+' · '+weights.length+' holding'+(weights.length===1?'':'s')+' · '+analysis.path.returns.length+' daily observations</p></div><a class="btn risk-upload" href="'+(sample?'#/import':'#/data')+'">'+(sample?'Upload your holdings':'Save risk report')+'</a></section>'+(sample?'<p class="notice sample-notice">You’re viewing sample prices. Upload your own holdings to calculate risk for your investments.</p>':'')+'<div class="risk-facts">'+facts+'</div><div class="risk-overview-grid"><section class="panel exposure-panel"><h2>Where your risk comes from</h2><p>Compare the amount invested in each holding with its contribution to portfolio volatility.</p><label class="risk-sort">Rank holdings<select id="risk-rank"><option value="weight">By allocation</option><option value="risk">By absolute risk share</option></select></label><div class="exposure-list"></div>'+(driver?'<p class="risk-driver-sentence">'+esc(driver.name)+' represents '+pct(driver.weight,1)+' of the allocation and '+pct(driver.share,1)+' of its estimated volatility risk.</p>':'')+detail+'<p class="muted">Effective holdings by weight: '+num(snapshot.effectiveHoldings,1)+'. Risk shares can be negative when an asset offsets variation, or above 100% when others offset it. They describe the observed history.</p><a class="text-button" id="open-applied-risk" href="#/risk">Explore detailed allocation risk ↗</a></section><section class="panel risk-shock-panel"><h2>What if prices fell?</h2><p>Apply the same hypothetical price decline to every priced holding. Uninvested cash stays constant.</p><label for="quick-shock">Market decline <output id="shock-level" for="quick-shock">20%</output></label><input id="quick-shock" type="range" min="0" max="50" value="20" step="1"><div class="quick-loss" aria-live="polite"><span>Estimated immediate change</span><strong id="shock-loss"></strong><small id="shock-money"></small></div><a class="btn quiet" id="open-quick-shock" href="#/stress">Explore stress scenarios</a><p class="muted">This is a hypothetical arithmetic scenario with no forecast or probability.</p></section></div><p class="risk-method">Risk estimates use the applied weights and observed daily price changes. Historical performance below replays those weights from the first date with your selected rebalancing and cost assumptions. Market history does not include your actual deposits, trading history, taxes or FX conversion.</p>';
 const rank=$('#risk-rank',root);
 rank.value=context.riskSort??'weight';
 function drawHoldings(){
  context.riskSort=rank.value;
  const score=row=>rank.value==='risk'?Math.abs(row.share??0):row.weight;
  const ranked=[...weights].sort((a,b)=>score(b)-score(a)||b.weight-a.weight),visible=ranked.slice(0,5);
  if(ranked.length>5){const other=ranked.slice(5);visible.push({name:'Other '+other.length+' holdings',weight:sum(other.map(row=>row.weight)),share:other.every(row=>Number.isFinite(row.share))?sum(other.map(row=>row.share)):null});}
  const list=$('.exposure-list',root);
  glide(()=>[...list.children],row=>row.firstChild.textContent,()=>{list.innerHTML=rows(visible);});
  $('#risk-holdings-table',root).innerHTML=table(['Holding','Applied weight','Applied value','Estimated risk share','Asset annual volatility','Asset max drawdown'],ranked.map(row=>[row.name,pct(row.weight,2),money(study.capital*row.weight,study.currency,2),pct(row.share,2),pct(row.volatility,2),pct(row.drawdown,2)]));
 }
 rank.onchange=drawHoldings;drawHoldings();
 $('#open-applied-risk',root).onclick=()=>{context.riskBasis='applied';};
 const slider=$('#quick-shock',root);
 if(context.quickShock?.study===study.id)slider.value=context.quickShock.fall;
 const figures=rolling(root,'#shock-loss,#shock-money');
 function showShock(){figures.keep();const fall=Number(slider.value)/100,change=-fall*snapshot.invested;context.quickShock={study:study.id,fall:Number(slider.value)};$('#shock-level',root).value=pct(fall,0);$('#shock-loss',root).textContent=pct(change,1);$('#shock-money',root).textContent=money(change*study.capital,study.currency)+' change on '+money(study.capital,study.currency);figures.roll();}
 slider.oninput=showShock;showShock();
 $('#open-quick-shock',root).onclick=()=>{
  context.shockSnapshot=null;
  context.shockDraft={scope:study.id+':',basis:'start',shocks:analysis.data.columns.map(name=>name===cashSymbol?'0':String(-Number(slider.value))),autoApply:true};
 };
}

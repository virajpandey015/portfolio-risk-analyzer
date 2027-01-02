import {state,defaults,activeSection,sectionState,studyChanged,keep,features} from './state.mjs';
import {maxAssets,currencies,sum,mean,normalize,analyze,path,metrics,episodes,pathPeriod,rolling,monthly,riskShares,csv,priceCSV,validatePrices,alignPriceSeries,transfer} from './engine.mjs';
import {$,esc,pct,num,money,table,metric,chart,download,errorBox} from './ui.mjs';
import {analysisFor,restoreWorkspace,workspace,comparisonFor,maxWorkspaceBytes,latestRiskFor,appliedRiskFor} from './workspaces.mjs';
import {priceDiagnostics,largePriceMoves} from './data-quality.mjs';
import {findingLimit,findingTypes,mergeFindings,findingScope} from './findings.mjs';
import {cashSymbol} from './holdings.mjs';
import {mountRiskSummary} from './risk-summary.mjs';
import {mountStudyGuide} from './study-guide.mjs';
import {slideMarker,slideIn,glide} from './slide.mjs';

async function ensureStudy(target=state){
 if(target.study)return;
 target.init??=fetch(new URL('./demo.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Demo unavailable.');return r.json();}).then(data=>{
  if(target.study)return;target.study={id:crypto.randomUUID(),data,weights:normalize([.4,.2,.3,.1]),settings:{...defaults},capital:10000,currency:'USD',start:data.dates[0],end:data.dates.at(-1),source:'Synthetic demo · sample assets',name:'My portfolio notebook'};
 });
 try{await target.init;}catch(error){target.init=null;throw error;}
}
export function preload(){return ensureStudy(sectionState('understanding'));}
const panel=(title,body)=>'<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const fields=(weights,columns,prefix)=>columns.map((name,i)=>'<label>'+esc(name)+' (%)<input name="'+prefix+i+'" type="number" min="0" max="1000000000000" step="any" value="'+(Number((weights[i]*100).toFixed(4))||Number((weights[i]*100).toPrecision(4)))+'" required></label>').join('');
const opt=(values,current)=>values.map(v=>'<option'+(v===current?' selected':'')+'>'+esc(v)+'</option>').join('');
function settingsRecord(a){return {source:state.study.source,dataset_id:state.study.id,currency:state.study.currency,initial_value:state.study.capital,analysis_start:a.data.dates[0],analysis_end:a.data.dates.at(-1),rebalance:a.settings.policy,cost_bps_per_dollar_traded:a.settings.fee,periods_per_year:a.settings.ppy,annual_risk_free:a.settings.rf,loss_confidence:a.settings.confidence};}
function save(record,status,message='Finding saved to the evidence notebook.'){
 if(state.evidence.length>=findingLimit){errorBox(status,Error('This tab already holds 12 findings. Download your evidence and remove a finding to make room.'));return;}
 state.evidence.push({...record,finding_id:crypto.randomUUID()});
 status.className='status';status.textContent=message;studyChanged();
}
export const findingsFor=(study,target=state)=>target.evidence.filter(record=>record.settings.dataset_id===study.id);
const workspaceText=study=>JSON.stringify(workspace(study,state.notes,findingsFor(study)));
function noteDraft(root,id,scope=''){
 const context=state,input=$('#'+id,root),key=context.study.id+':'+id+':'+scope;
 input.value=context.drafts[key]??input.defaultValue;
 input.oninput=()=>{context.drafts[key]=input.value;};
}
function downloadEvidence(){download('evidence_notebook.json',JSON.stringify(state.evidence,null,2));}
const replaced=()=>({studyDraft:null,pinnedStudy:null,riskBasis:null,alternative:null,trial:null,simulation:null,simulationDraft:null,replayCursor:0});
// A study with its own saved copy keeps its findings there, so the next study starts without them.
const carriedFindings=()=>state.saved?[]:state.evidence;
function applyStudy(next){
 const {findings=[],notes='',...inputs}=next,id=crypto.randomUUID();
 if(findings.length){
  const merged=mergeFindings(carriedFindings(),findings,id);
  if(!merged)throw Error('This workspace contains findings that would exceed this tab’s 12-finding limit.');
  state.evidence=merged;
  state.lastRemovedEvidence=null;
 }else if(state.saved)Object.assign(state,{evidence:[],lastRemovedEvidence:null});
 // Without a saved copy of its own yet, so it never overwrites the last study's.
 Object.assign(state,replaced(),{study:{...inputs,id},notes,saved:null});studyChanged();
}
// Opens a saved study in place of a section's study and findings. With no study, closes what is open.
export function showStudy(target,next=null,saved=null){
 const {findings=[],notes='',...inputs}=next||{},id=crypto.randomUUID();
 Object.assign(target,replaced(),{study:next&&{...inputs,id},init:null,notes,evidence:mergeFindings([],findings,id),lastRemovedEvidence:null,saved});
}
function sourceLine(a){
 const s=state.study,demo=s.source.startsWith('Synthetic');
 const title=s.name&&s.name!=='My portfolio notebook'?'<strong>'+esc(s.name)+'</strong> · ':'';
 return '<div class="source"><span class="source-chip">'+(demo?'SAMPLE DATA':'RESEARCH DATA')+'</span><span>'+title+esc(s.source)+' · '+a.data.dates[0]+' — '+a.data.dates.at(-1)+' · '+a.path.returns.length+' observations'+(demo?' · Not actual investment performance.':'')+'</span></div><p id="study-pending" class="notice" role="status" hidden>Showing the applied study. Sidebar edits have not been applied to these results.</p>';
}
function studyControls(a){
 const s=state.study,sample=s.source.startsWith('Synthetic'),learning=activeSection==='understanding';
 return '<section class="sidebar-portfolio"><span class="portfolio-tag">'+(sample?'Sample portfolio':'Applied portfolio')+'</span><h2>'+esc(s.name==='My portfolio notebook'?(learning?'Practice portfolio':'Your portfolio'):s.name)+'</h2><p>'+a.data.columns.length+' holdings · '+esc(money(s.capital,s.currency))+'</p><a href="#/import" class="sidebar-upload">'+(learning?'Analyze your own portfolio':sample?'Upload your own holdings':'Replace portfolio')+'</a></section><details id="study-settings" class="study-settings"'+(state.studySettingsOpen?' open':'')+'><summary>Portfolio settings</summary><form id="study-form"><section class="sidebar-step"><h2>01 · Start with prices</h2><label>Price source<select id="price-source"><option value="current">'+esc(s.source.startsWith('Synthetic')?'Demo data':'Current study')+'</option><option value="import">Market data or upload</option><option value="workspace">Saved workspace</option></select></label><label>Market calendar<select name="ppy">'+[[252,'Weekday markets · 252'],[365,'Every-day markets · 365']].map(([v,label])=>'<option value="'+v+'"'+(v===s.settings.ppy?' selected':'')+'>'+label+'</option>').join('')+'</select></label><p>Sample prices are for learning. Bring market data for actual historical securities.</p></section>'+
 '<section class="sidebar-step"><h2>02 · Your mix</h2><label>Display currency<select name="currency">'+opt(currencies,s.currency)+'</select></label><details open><summary>Edit this study’s allocation and assumptions</summary><div class="allocation-fields">'+fields(a.weights,a.data.columns,'w')+'</div><p>Entries are scaled proportionally to 100%.</p></details><label>Starting value<input name="capital" type="number" min="1" max="1000000000000" step="any" value="'+s.capital+'" required></label></section>'+
 '<section class="sidebar-step"><h2>03 · Costs & assumptions</h2><label>Rebalance<select name="policy">'+opt(['Buy and hold','Monthly','Daily'],s.settings.policy)+'</select></label><label>Cost per dollar traded (bps)<input name="fee" type="number" min="0" max="100" step="any" value="'+s.settings.fee+'" required></label><details><summary>Risk assumptions</summary><label>Risk-free rate (%)<input name="rf" type="number" min="-5" max="30" step="any" value="'+Number((s.settings.rf*100).toPrecision(12))+'" required></label><label>Loss confidence<select name="confidence">'+opt([.9,.95,.99],s.settings.confidence)+'</select></label></details></section>'+
 '<section class="sidebar-step"><h2>04 · Period & comparison</h2><label>From<input name="start" type="date" value="'+s.start+'" min="'+s.data.dates[0]+'" max="'+s.data.dates.at(-1)+'" required></label><label>Through<input name="end" type="date" value="'+s.end+'" min="'+s.data.dates[0]+'" max="'+s.data.dates.at(-1)+'" required></label><label>Compare against<select name="comparison" aria-label="Compare against"><option value="">Equal weight · same assets</option>'+a.data.columns.map(n=>'<option value="'+esc(n)+'"'+(s.comparison===n?' selected':'')+'>'+esc(n)+' · single asset</option>').join('')+'</select></label><p>Equal weight uses the same policy and costs. A single-asset comparison is buy and hold with no rebalance fees. Currency changes labels, not exchange rates.</p><button type="submit">Apply study changes</button><button type="button" id="reset-study">Reset unapplied edits</button><p id="study-draft-status" role="status"></p><p id="study-error" role="status"></p></section></form></details>';
}
const descriptions={overview:'Understand how the holdings performed over the selected period.',guide:'Learn the basic ideas behind portfolio risk with examples you can explore.',replay:'Replay two allocations through the same history, one day at a time.',detective:'Inspect a drawdown, test a hypothesis, and keep the evidence.',tradeoff:'Compare a deliberate change to your starting allocation.',risk:'Where your money sits, and where your risk actually comes from.',stress:'Historical losses, custom shocks, and resampled paths.',import:'Upload a holdings export or paste a table. Review the positions, then analyze your portfolio risk.',data:'The prices, settings, and results behind this analysis.'};
const titles={overview:'Overview',guide:'Getting started',replay:'Time Machine',detective:'Risk Detective',tradeoff:'Tradeoff Lab',risk:'Risk & allocation',stress:'Stress lab',import:'Upload your portfolio',data:'Data & report'};
const pageHeader=route=>{const own=activeSection==='portfolio',title=own&&route==='overview'?'Risk overview':own&&route==='stress'?'Stress scenarios':titles[route];return '<header class="page-head"><h1 tabindex="-1">'+esc(title)+'</h1><p>'+esc(own&&route==='overview'?'Understand the risks in your applied allocation and how it behaved historically.':descriptions[route])+'</p></header>';};
function bindToolbar(root,route,a,signal){
 const form=$('#study-form');if(!form)return;
 const context=state,details=$('#study-settings');details.ontoggle=()=>{context.studySettingsOpen=details.open;};
 const original=Object.fromEntries(new FormData(form)),applied=JSON.stringify(original),draft=state.studyDraft;
 if(draft?.dataset===state.study.id)for(const [name,value] of Object.entries(draft.values)){const input=form.elements.namedItem(name);if(input)input.value=value;}
 function sync(){
  const values=Object.fromEntries(new FormData(form)),pending=JSON.stringify(values)!==applied;
  state.studyDraft=pending?{dataset:state.study.id,values}:null;
  $('#study-draft-status').textContent=pending?'Unapplied edits are kept in this tab. Apply to update results, or reset to discard.':'All study changes applied.';
  $('#reset-study').disabled=!pending;$('#study-pending',root).hidden=!pending;
 }
 form.oninput=sync;form.onchange=sync;sync();
 $('#reset-study').onclick=()=>{state.studyDraft=null;render(route,root,{signal});};
 $('#price-source').onchange=e=>{if(e.target.value!=='current'){sectionState('portfolio').importAdvanced=true;location.hash='/portfolio/import';}};
 form.onsubmit=async e=>{e.preventDefault();try{const fd=new FormData(form),old=state.study,weights=old.data.columns.some((_,i)=>fd.get('w'+i)!==original['w'+i])?normalize(old.weights.map((weight,i)=>fd.get('w'+i)===original['w'+i]?weight*100:Number(fd.get('w'+i)))):old.weights;
  const candidate={...old,weights,capital:Number(fd.get('capital')),currency:fd.get('currency'),comparison:fd.get('comparison')||null,start:fd.get('start'),end:fd.get('end'),settings:{ppy:Number(fd.get('ppy')),policy:fd.get('policy'),fee:Number(fd.get('fee')),rf:Number(fd.get('rf'))/100,confidence:Number(fd.get('confidence'))}};
  if(!Number.isFinite(candidate.capital)||candidate.capital<1||candidate.capital>1e12||candidate.start>=candidate.end)throw Error('Check starting capital and analysis dates.');
  const next=analysisFor(candidate);
  const previousDate=a.data.dates[Math.min(state.replayCursor,a.data.dates.length-1)];
  const replayIndex=next.data.dates.findIndex(date=>date>=previousDate);
  state.replayCursor=replayIndex<0?next.data.dates.length-1:replayIndex;
  state.study=candidate;state.studyDraft=null;studyChanged();
  const drawerOpen=document.body.classList.contains('controls-open');
  if(drawerOpen){
   document.body.classList.remove('controls-open');
   $('#toggle-controls').setAttribute('aria-expanded','false');
  }
  await render(route,root,{signal});
  if(drawerOpen&&!signal?.aborted){window.scrollTo(0,0);$('h1',root)?.focus({preventScroll:true});}
 }catch(error){errorBox($('#study-error'),error);}};
}
function analystNote(a,route,equal=null){
 const m=a.metrics,s=state.study;
 let text='',next='';
 if(route==='overview'){
  const gap=m.total_return-(equal.wealth.at(-1)-1);
  text='A starting '+money(s.capital,s.currency)+' became '+money(a.path.wealth.at(-1)*s.capital,s.currency)+' over this sample ('+pct(m.total_return)+'). The total return was '+num(Math.abs(gap)*100,1)+' percentage points '+(gap>=0?'above':'below')+' '+comparisonLabel()+'. The deepest drawdown was '+pct(m.max_drawdown)+'.';
  next='Open Time Machine to inspect a turning point, or Risk Detective to save its evidence.';
 }else if(route==='risk'){
  const {basis,weights,risk}=riskAllocation(a),ranked=risk.shares.map((v,i)=>({v,i})).filter(x=>Number.isFinite(x.v)).sort((x,y)=>y.v-x.v),top=ranked[0];
  text=top?a.data.columns[top.i]+' accounts for '+pct(top.v)+' of estimated volatility risk contribution, with a '+(basis==='applied'?'applied':'latest modeled')+' holding weight of '+pct(weights[top.i])+'. Shares depend on volatility and co-movement, as well as allocation.':'The sample has no measurable portfolio volatility, so variance contributions are undefined.';
  next='Compare a deliberate allocation change in Tradeoff Lab; these sample estimates are not a forecast.';
 }else if(route==='stress'){
  text='The worst observed daily return was '+pct(m.worst_day,2)+'. At '+pct(a.settings.confidence,0)+' confidence, historical one-day VaR is a signed loss of '+pct(m.daily_var,2)+', or '+money(m.daily_var*s.capital,s.currency)+' on the starting value. Negative VaR represents a gain threshold.';
  next='Test a joint shock below. A historical threshold is not a maximum future loss.';
 }
 const term=route==='overview'?['Drawdown','the fall from a previous high to a later low: the dip you would have had to sit through.']:route==='risk'?['Risk share','a holding’s contribution to portfolio volatility, including how holdings move together.']:['Value at risk','an empirical signed loss threshold, not a maximum future loss.'];
 return text?'<section class="analyst-note" aria-label="Calculated analyst note"><span class="eyebrow">ANALYST’S NOTE</span><p class="analyst-read">'+esc(text)+'</p><p class="analyst-next"><span>NEXT</span> '+esc(next)+'</p><p class="analyst-term"><b>'+esc(term[0])+':</b> '+esc(term[1])+'</p><p class="analyst-signature">— The analyst <small>'+a.data.dates[0]+' — '+a.data.dates.at(-1)+'</small></p><p class="analyst-disclosure">Written from your numbers by fixed rules. Not investment advice.</p></section>':'';
}
const comparisonLabel=()=>state.study.comparison?state.study.comparison+' (buy and hold)':'Equal weight';
function overviewMargins(a,equal){
 const s=state.study,delta=a.metrics.total_return-(equal.wealth.at(-1)-1),risk=latestRiskFor(a),ranked=risk.shares.map((v,i)=>({v,i})).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v),top=ranked[0],dip=episodes(a.path.wealth)[0];
 const note=(label,title,text)=>'<section class="margin-note"><span class="eyebrow">'+esc(label)+'</span><h3>'+esc(title)+'</h3><p>'+esc(text)+'</p></section>';
 return '<div class="margin-grid">'+note('RETURN COMPARISON',(delta>=0?'+':'−')+num(Math.abs(delta)*100,1)+' percentage points','Total return versus '+comparisonLabel()+' on identical observation dates.')+note('LATEST MODELED RISK DRIVER',top?a.data.columns[top.i]:'No measurable volatility',top?pct(top.v,0)+' of modeled volatility at latest weights, versus '+pct(a.path.weights.at(-1)[top.i],0)+' of capital.':'Risk shares are undefined for an effectively flat portfolio.')+note('DRAWDOWN RECOVERY',dip?'Trough · '+a.data.dates[dip.trough]:'No drawdown in this sample',dip?(dip.recovery===null?'Still below that peak at the end of the sample.':'Recovered on '+a.data.dates[dip.recovery]+'.'):'A smooth historical path does not guarantee low future risk.')+'</div>';
}
function overview(a,root){
 const m=a.metrics,s=state.study,selected=s.comparison==null?-1:0,equal=comparisonFor(s,a).path,own=activeSection==='portfolio';
 if(own){root.insertAdjacentHTML('beforeend','<div id="risk-summary"></div><section class="historical-heading"><h2>Historical reconstruction</h2><p>See how the applied allocation would have behaved over the selected dates.</p></section>');mountRiskSummary($('#risk-summary',root),a,s);}
 else root.insertAdjacentHTML('beforeend','<div class="learning-banner"><div><h2>Learn by exploring a sample portfolio</h2><p>Read the analyst’s note, change the sample allocation in Portfolio settings, and choose a lesson from the section menu.</p></div><a class="btn" href="#/understanding/guide">Getting started</a></div>');
 root.insertAdjacentHTML('beforeend','<div class="metrics">'+metric('Ending value · '+s.currency,money(a.path.wealth.at(-1)*s.capital,s.currency))+metric('Annualized growth',pct(m.annualized_return))+metric('Annualized volatility',pct(m.annualized_volatility))+metric('Deepest drawdown',pct(m.max_drawdown))+'</div>'+analystNote(a,'overview',equal)+
 panel('Portfolio value vs. '+comparisonLabel(),'<p class="chart-caption">'+esc(s.currency)+' · '+esc(s.settings.policy.toLowerCase())+' · '+s.settings.fee+' bps per dollar traded</p>'+chart([{name:'Your portfolio',values:a.path.wealth.map(v=>v*s.capital)},{name:comparisonLabel(),dash:true,values:equal.wealth.map(v=>v*s.capital)}],a.data.dates)+'<p class="muted">'+(selected<0?'Same assets, dates, policy and costs.':'The comparison holds only '+esc(s.comparison)+' over the same dates, without rebalancing fees.')+' Reconstructed history excludes deposits, withdrawals, taxes and initial purchases.</p>')+
 '<details class="panel overview-advanced" id="overview-advanced"'+((state.overviewAdvanced??!own)?' open':'')+'><summary>More historical research and comparisons</summary>'+overviewMargins(a,equal)+'<div id="pinned-study"></div><div class="inline-actions research-links"><a class="btn quiet" href="#/replay">Replay this mix</a><a class="btn quiet" href="#/detective">Open a Risk Detective case →</a><a class="btn quiet" href="#/detective" id="open-breakdown">Explain the return gap</a></div></details><div class="inline-actions"><a class="btn quiet" href="#/data">Save & export</a></div>');
 const context=state;$('#overview-advanced',root).ontoggle=e=>{context.overviewAdvanced=e.target.open;};
 $('#open-breakdown',root).onclick=()=>{state.detectiveTab='breakdown';};
 pinnedComparison(a,$('#pinned-study',root));
}
function guide(a,root){
 const topics=[
  ['Portfolio weight','The proportion of the starting value assigned to one holding. A 60% weight means 60 of every 100 units is in that holding.','overview','See the starting mix'],
  ['Return and volatility','Return measures how value changes. Volatility measures the variability of daily returns, annualized using the selected market calendar.','overview','Read the sample performance'],
  ['Drawdown','A decline from a previous portfolio high. The maximum drawdown is the largest observed peak-to-trough drop.','replay','Replay a difficult period'],
  ['Correlation and diversification','Correlation describes how two return series move together. Holdings may offset or amplify one another’s fluctuations.','risk','Compare holdings and correlations'],
  ['Risk contribution','Measures how much each holding contributes to portfolio volatility, including co-movement with other assets. A holding can offset some variation.','risk','Inspect risk contributions'],
  ['Stress scenarios','An assumed price change or resampled historical path. It lets you explore the arithmetic impact of shocks on an allocation.','stress','Try a hypothetical shock'],
 ];
 root.insertAdjacentHTML('beforeend','<section class="learning-banner"><div><h2>Learn the language of portfolio risk</h2><p>Work through these concepts with the sample study. Your uploaded portfolio belongs in the separate Upload portfolio section.</p></div><a class="btn" href="#/understanding/overview">Open the sample</a></section><div class="lesson-grid">'+topics.map(([title,copy,route,label])=>'<article class="panel lesson-card"><h2>'+esc(title)+'</h2><p>'+esc(copy)+'</p><a class="btn quiet" href="#/understanding/'+route+'">'+esc(label)+'</a></article>').join('')+'</div><section class="panel" id="study-guide" aria-label="Built-in study guide"></section>');
 mountStudyGuide($('#study-guide',root),state.study,a);
}
function pinnedComparison(a,box){
 const s=state.study,p=state.pinnedStudy,matching=p&&p.dataset===s.id&&p.start===a.data.dates[0]&&p.end===a.data.dates.at(-1);
 box.innerHTML=panel('Compare another allocation','<p class="muted">Pin the applied allocation, then change your mix in the sidebar. Unapplied edits are not included. The pin is session-only. Download it before refreshing; loading another study clears it.</p><div class="inline-actions"><button id="pin-study" class="quiet">Pin this allocation for comparison</button>'+(p?'<button id="clear-pin" class="quiet">Clear pinned comparison</button>':'')+'</div><div id="pinned-result"></div>');
 $('#pin-study',box).onclick=()=>{state.pinnedStudy={dataset:s.id,start:a.data.dates[0],end:a.data.dates.at(-1),weights:[...a.weights],settings:{...a.settings}};pinnedComparison(a,box);};
 if(!p)return;
 $('#clear-pin',box).onclick=()=>{state.pinnedStudy=null;pinnedComparison(a,box);};
 if(!matching){$('#pinned-result',box).innerHTML='<p class="notice">The pin uses '+esc(p.start)+' — '+esc(p.end)+'. Restore that analysis range or pin the current study to compare on identical dates.</p>';return;}
 const pinned=analyze(a.data,p.weights,p.settings),m=a.metrics,b=pinned.metrics;
 const rows=[['Total return',pct(m.total_return),pct(b.total_return)],['Annualized volatility',pct(m.annualized_volatility),pct(b.annualized_volatility)],['Deepest drawdown',pct(m.max_drawdown),pct(b.max_drawdown)],['Ending value · '+s.currency,money(a.path.wealth.at(-1)*s.capital,s.currency),money(pinned.path.wealth.at(-1)*s.capital,s.currency)]];
 $('#pinned-result',box).innerHTML=table(['Measure','Current applied mix','Pinned mix'],rows)+'<p class="muted">Current: '+esc(a.settings.policy)+' · '+a.settings.fee+' bps. Pinned: '+esc(p.settings.policy)+' · '+p.settings.fee+' bps. Same dates and common starting value of '+money(s.capital,s.currency)+'. Each mix keeps its recorded policy and costs; initial purchases are excluded.</p>'+table(['Asset','Current starting weight','Pinned starting weight'],a.data.columns.map((name,i)=>[name,pct(a.weights[i]),pct(p.weights[i])]))+'<button id="download-pin" class="quiet">Download pinned comparison</button>';
 $('#download-pin',box).onclick=()=>download('pinned_allocation_comparison.json',JSON.stringify({type:'pinned_allocation_comparison',source:s.source,dates:[p.start,p.end],currency:s.currency,common_starting_value:s.capital,current:{weights:a.weights,settings:a.settings,metrics:m},pinned:{weights:p.weights,settings:p.settings,metrics:b},notes:'Retrospective reconstruction on the same dates with each mix’s recorded policy and costs. No initial-purchase costs, actual account performance or forecasts.'},null,2));
}
function replay(a,root){
 const s=state.study;state.alternative??=a.weights.map(()=>1/a.weights.length);
 const b=path(a.assetReturns,a.data.dates.slice(1),state.alternative,s.settings.policy,s.settings.fee);
 const last=a.data.dates.length-1,worst=episodes(a.path.wealth)[0];
 const timeline=[{name:'Original',values:a.path.wealth.map(v=>v*s.capital)},{name:'Comparison',values:b.wealth.map(v=>v*s.capital)}];
 root.insertAdjacentHTML('beforeend',panel('Choose the other timeline','<form id="alternative"><div class="grid">'+fields(state.alternative,a.data.columns,'b')+'</div><p><button class="quiet">Update comparison</button></p><p id="alternative-error" role="status"></p></form>')+
 panel('Replay the same history','<div class="controls"><label>Jump to date<input id="replay-jump" type="date" min="'+a.data.dates[0]+'" max="'+a.data.dates[last]+'" title="Uses the first observation on or after this date."></label><label>Playback pace<select id="replay-pace">'+[[600,'Slow'],[180,'Steady'],[60,'Quick']].map(([value,label])=>'<option value="'+value+'"'+(value===(state.replayPace||180)?' selected':'')+'>'+label+'</option>').join('')+'</select></label></div><label>Replay date<input id="cursor" type="range" min="0" max="'+last+'" value="'+Math.min(state.replayCursor,last)+'"></label><div class="inline-actions"><button id="play">Play</button><button id="previous" class="quiet">Previous observation</button><button id="next" class="quiet">Next observation</button><button id="restart" class="quiet">Restart</button><button id="worst-dip" class="quiet"'+(worst?'':' disabled')+'>Deepest drawdown</button><button id="stress-replay" class="quiet">Stress this date</button></div><div id="replay-readout"></div><div id="replay-chart"></div><div id="impacts"></div><label>Discovery note<textarea id="discovery-note" maxlength="1000"></textarea></label><p class="muted">Draft notes stay with this date and comparison in this tab. Focusing a note pauses playback.</p><div class="inline-actions"><button id="save-discovery" class="quiet">Save discovery</button><button id="download-timelines" class="quiet">Download both timelines</button></div><p id="discovery-status" role="status"></p>'));
 let interval=null;
 const range=$('#cursor',root),play=$('#play',root),jump=$('#replay-jump',root),pace=$('#replay-pace',root);
 function stop(){clearInterval(interval);interval=null;play.textContent='Play';}
 function update(){
  const i=Number(range.value);state.replayCursor=i;jump.value=a.data.dates[i];
  $('#previous',root).disabled=i===0;$('#next',root).disabled=i===last;
  $('#replay-readout',root).innerHTML='<div class="metrics">'+metric('Observation',a.data.dates[i])+metric('Original · '+s.currency,money(a.path.wealth[i]*s.capital,s.currency))+metric('Comparison · '+s.currency,money(b.wealth[i]*s.capital,s.currency))+metric('Original drawdown',pct(a.path.drawdown[i]))+metric('Comparison drawdown',pct(b.drawdown[i]))+'</div>';
  $('#replay-chart',root).innerHTML=chart(timeline,a.data.dates,{through:i});
  $('#impacts',root).innerHTML='<h3>Original path · daily dollar impacts</h3>'+table(['Holding / cost',s.currency],[...a.data.columns,'Trading costs'].map((name,j)=>[name,money(a.path.impacts[i][j]*s.capital,s.currency,2)]))+'<p class="muted">Contributions reconcile to the daily wealth change. They explain arithmetic, not economic causes. The lines reveal history through this date; axes use the full sample to stay still. Landmarks are selected with hindsight.</p>';
  noteDraft(root,'discovery-note',JSON.stringify([a.data.dates[i],a.weights,state.alternative,a.settings]));
 }
 $('#stress-replay',root).onclick=()=>{
  stop();
  const date=a.data.dates[Number(range.value)];
  state.shockSnapshot={study:s.id,date};
  if(state.shockDraft?.scope===s.id+':'+date)state.shockDraft.basis='replay';
  location.hash='/stress';
 };
 $('#replay-chart',root).addEventListener('focusin',stop);
 $('#replay-chart',root).addEventListener('pointerdown',stop);
 function seek(i){stop();range.value=Math.max(0,Math.min(last,i));update();}
 range.oninput=()=>seek(Number(range.value));
 jump.onchange=()=>{if(!jump.value)return;const i=a.data.dates.findIndex(d=>d>=jump.value);if(i>=0)seek(i);};
 pace.onchange=()=>{stop();state.replayPace=Number(pace.value);};
 play.onclick=()=>{
  if(interval){stop();return;}
  if(Number(range.value)>=last){range.value=0;update();}
  play.textContent='Pause';
  interval=setInterval(()=>{range.value=Number(range.value)+1;update();if(Number(range.value)>=last)stop();},Number(pace.value));
 };
 $('#previous',root).onclick=()=>seek(Number(range.value)-1);
 $('#next',root).onclick=()=>seek(Number(range.value)+1);
 $('#restart',root).onclick=()=>seek(0);
 $('#worst-dip',root).onclick=()=>{if(worst)seek(worst.trough);};
 $('#discovery-note',root).onfocus=stop;
 $('#alternative',root).onsubmit=e=>{e.preventDefault();stop();try{const fd=new FormData(e.currentTarget);state.alternative=normalize(a.weights.map((_,i)=>Number(fd.get('b'+i))));render('replay',root);}catch(error){errorBox($('#alternative-error',root),error);}};
 $('#save-discovery',root).onclick=()=>{const i=Number(range.value);save({type:'replay_discovery',settings:settingsRecord(a),date:a.data.dates[i],weights_a:a.weights,weights_b:state.alternative,value_a:a.path.wealth[i]*s.capital,value_b:b.wealth[i]*s.capital,annotation:$('#discovery-note',root).value},$('#discovery-status',root),'Discovery saved to the evidence notebook.');};
 $('#download-timelines',root).onclick=()=>download('portfolio_timelines.csv',csv(['Date','Original value','Comparison value','Original drawdown','Comparison drawdown','Original daily return','Comparison daily return'],a.data.dates.map((d,i)=>[d,a.path.wealth[i]*s.capital,b.wealth[i]*s.capital,a.path.drawdown[i],b.drawdown[i],i?a.path.returns[i-1]:0,i?b.returns[i-1]:0])),'text/csv');
 update();return stop;
}
function evidence(a,root,openTab){
 const filter=state.evidenceFilter??={query:'',kind:'',same:false};
 root.innerHTML='<h2>Evidence notebook</h2><p class="muted">Up to 12 session findings. Each retains its original dates and assumptions. Reopening a date or scenario uses the currently applied study.</p><div class="controls"><label>Search saved evidence<input id="evidence-search" placeholder="Asset, date, note, or assumption"></label><label>Finding type<select id="finding-type"><option value="">All findings</option>'+findingTypes.map(type=>'<option value="'+type+'">'+esc(type.replaceAll('_',' '))+'</option>').join('')+'</select></label><label class="check"><input type="checkbox" id="same-dataset">Only this dataset</label></div><div class="inline-actions"><button id="reset-evidence" class="quiet">Reset filters</button><button id="undo-evidence" class="quiet">Undo removal</button></div><p id="evidence-count" class="status" role="status"></p><div id="evidence-list"></div><div class="inline-actions"><button id="download-filtered">Download filtered findings</button><button id="download-index" class="quiet">Download findings index</button><button id="download-evidence" class="quiet">Download complete notebook</button></div>';
 const query=$('#evidence-search',root),kind=$('#finding-type',root),same=$('#same-dataset',root);
 query.value=filter.query;kind.value=filter.kind;same.checked=filter.same;
 const entries=$('#evidence-list',root),undoButton=$('#undo-evidence',root);
 // removed holds the place of the finding just taken out, for as long as its Undo row shows.
 let shown=[],removed=null;
 // The buttons under the list travel with it.
 const move=change=>glide(()=>[...entries.children,entries.nextElementSibling],el=>el.finding??el,change),list=()=>move(draw);
 const showEmpty=()=>{if(!shown.length&&!removed)entries.textContent='No findings match these filters.';};
 function undoRow(){
  const row=document.createElement('div'),text=document.createElement('span'),undo=document.createElement('button');
  row.className='undo-row';row.finding=removed;text.textContent='Finding removed.';undo.textContent='Undo';undo.className='quiet';undo.setAttribute('aria-label','Undo removing this finding');undo.onclick=restore;
  row.append(text,undo);return row;
 }
 function remove(record,index){
  state.lastRemovedEvidence={record,index};state.evidence.splice(index,1);studyChanged();const mine=removed={index};list();$('.undo-row button',entries).focus();
  setTimeout(()=>{
   if(removed!==mine||!entries.isConnected)return;
   const row=$('.undo-row',entries);if(row.contains(document.activeElement))undoButton.focus({preventScroll:true});
   removed=null;move(()=>{row.remove();showEmpty();});
  },6000);
 }
 function restore(){
  if(!state.lastRemovedEvidence||state.evidence.length>=findingLimit)return;
  const {record,index}=state.lastRemovedEvidence;state.evidence.splice(Math.min(index,state.evidence.length),0,record);state.lastRemovedEvidence=removed=null;studyChanged();list();
  ([...entries.children].find(el=>el.finding===record)?.querySelector('summary')??$('#reset-evidence',root)).focus();
 }
 function draw(){
  Object.assign(filter,{query:query.value,kind:kind.value,same:same.checked});
  shown=state.evidence.flatMap((record,i)=>(
   (!filter.same||record.settings.dataset_id===state.study.id)&&(!filter.kind||record.type===filter.kind)&&
   JSON.stringify(record).toLowerCase().includes(filter.query.trim().toLowerCase())?[{record,i}]:[]));
  const open=new Set([...entries.children].filter(el=>el.open).map(el=>el.finding));entries.replaceChildren();
  let place=removed&&undoRow();
  for(const {record,i} of shown){
   if(place&&i>=removed.index){entries.append(place);place=null;}
   const wrap=document.createElement('details'),summary=document.createElement('summary'),annotation=document.createElement('p'),source=document.createElement('p'),raw=document.createElement('details'),rawLabel=document.createElement('summary'),pre=document.createElement('pre'),removeButton=document.createElement('button');
   wrap.finding=record;wrap.open=open.has(record);
   summary.textContent=(i+1)+'. '+record.type.replaceAll('_',' ')+' · '+findingScope(record);
   annotation.textContent=record.annotation||'No annotation';annotation.className='finding-note';
   source.textContent=(record.restored?'Restored finding · ':'')+record.settings.source+' · '+record.settings.analysis_start+' → '+record.settings.analysis_end+' · '+record.settings.rebalance;source.className='muted';
   rawLabel.textContent='Inputs and evidence';pre.textContent=JSON.stringify(record,null,2);pre.className='evidence-json';raw.append(rawLabel,pre);
   removeButton.textContent='Remove this finding';removeButton.className='quiet';removeButton.onclick=()=>remove(record,i);
   const actions=document.createElement('div');actions.className='inline-actions';
   const action=(label,onclick,href=null)=>{
    const control=document.createElement(href?'a':'button');
    if(href)control.href=href;else control.type='button';
    control.textContent=label;control.className=href?'btn quiet':'quiet';control.onclick=onclick;
    actions.append(control);
   };
   if(record.settings.dataset_id===state.study.id){
    const dates=a.data.dates,day=record.date||record.trough||record.end||record.split_date||record.lowest_gap?.date;
    const observation=dates.indexOf(day);
    if(observation>=0)action('Replay '+day,()=>{state.replayCursor=observation;},'#/replay');
    if(record.type==='return_breakdown'&&dates.includes(record.start)&&dates.includes(record.end)){
     action('Reopen return breakdown',()=>{
      state.breakdown={dataset:state.study.id,start:record.start,end:record.end};
      openTab('breakdown');
      const heading=$('h2',root);heading.tabIndex=-1;heading.focus();
     });
    }
    if(record.type==='shock_scenario'&&observation>=0&&Array.isArray(record.shocks)&&record.shocks.length===a.weights.length&&record.shocks.every(value=>Number.isFinite(value)&&value>=-1&&value<=5)){
     action('Load these shock inputs',()=>{
      state.shockSnapshot={study:state.study.id,date:day};
      state.shockDraft={scope:state.study.id+':'+day,basis:'replay',shocks:record.shocks.map(value=>String(Number((value*100).toPrecision(15))))};
     },'#/stress');
    }
   }
   actions.append(removeButton);
   wrap.append(summary,annotation,source,raw,actions);entries.append(wrap);
  }
  if(place)entries.append(place);showEmpty();
  $('#evidence-count',root).textContent='Showing '+shown.length+' of '+state.evidence.length+' saved findings.';
  undoButton.disabled=!state.lastRemovedEvidence||state.evidence.length>=findingLimit;
  undoButton.title=state.evidence.length>=findingLimit?'Remove a finding before restoring another.':'Restore the last removed finding.';
  $('#download-filtered',root).disabled=!shown.length;$('#download-index',root).disabled=!shown.length;
 }
 query.oninput=list;kind.onchange=list;same.onchange=list;
 $('#reset-evidence',root).onclick=()=>{query.value='';kind.value='';same.checked=false;list();};
 undoButton.onclick=restore;
 $('#download-filtered',root).onclick=()=>download('filtered_evidence.json',JSON.stringify(shown.map(({record})=>record),null,2));
 $('#download-index',root).onclick=()=>download('findings_index.csv',csv(['Finding','Type','Date','Source','Annotation'],shown.map(({record,i})=>[i+1,record.type,record.date||record.end||record.trough||record.split_date||record.settings.analysis_end,record.settings.source,record.annotation||''])),'text/csv');
 $('#download-evidence',root).onclick=downloadEvidence;draw();
}
function detective(a,root){
 const tabs=[['cases','Case files'],['breakdown','Return breakdown'],['consistency','Consistency Lens'],['trial','Holdout challenge'],['evidence','Evidence notebook']];
 root.insertAdjacentHTML('beforeend','<div class="inline-actions">'+tabs.map(([id,label])=>'<button class="quiet" data-tab="'+id+'" aria-pressed="'+(state.detectiveTab===id)+'">'+label+'</button>').join('')+'</div><section class="panel" id="detective-panel"></section>');
 const box=$('#detective-panel',root);
 const renderTab=()=>{box.replaceChildren();if(state.detectiveTab==='evidence'){evidence(a,box,activate);return;}if(state.detectiveTab==='breakdown'){returnBreakdown(a,box);return;}if(state.detectiveTab==='consistency'){consistency(a,box);return;}if(state.detectiveTab==='trial'){trial(a,box);return;}
 const cases=episodes(a.path.wealth);box.innerHTML='<h2>Follow a drawdown</h2><p>Which holdings contributed to the decline? These are retrospective cases, not explanations of market news.</p>';
 if(!cases.length){box.insertAdjacentHTML('beforeend','<p>No drawdown episode in this sample. A rising past does not establish future safety.</p>');return;}
 box.insertAdjacentHTML('beforeend','<label>Choose a case<select id="case">'+cases.slice(0,8).map((c,i)=>'<option value="'+i+'">'+a.data.dates[c.peak]+' → '+a.data.dates[c.trough]+' · '+pct(c.depth)+'</option>').join('')+'</select></label><div id="case-body"></div>');
 function show(){const c=cases[Number($('#case',box).value)],impact=a.data.columns.map((_,j)=>sum(a.path.impacts.slice(c.peak+1,c.trough+1).map(r=>r[j]))*state.study.capital),cost=sum(a.path.impacts.slice(c.peak+1,c.trough+1).map(r=>r.at(-1)))*state.study.capital;
 $('#case-body',box).innerHTML='<div class="metrics">'+metric('Peak',a.data.dates[c.peak])+metric('Trough',a.data.dates[c.trough])+metric('Depth',pct(c.depth))+metric('Recovery',c.recovery===null?'Not in sample':a.data.dates[c.recovery])+'</div>'+table(['Holding / cost','Peak-to-trough impact · '+state.study.currency],[...a.data.columns.map((n,i)=>[n,num(impact[i],2)]),['Trading costs',num(cost,2)]])+chart([{name:'Value from case peak',values:a.path.wealth.slice(c.peak,c.end+1).map(v=>v/a.path.wealth[c.peak]*100)}],a.data.dates.slice(c.peak,c.end+1))+'<label>Case annotation<textarea id="case-note" maxlength="1000"></textarea></label><div class="inline-actions"><button id="save-case">Save case</button><button class="quiet" id="replay-case">Replay the trough</button></div><p id="case-status" role="status"></p>';
 noteDraft(box,'case-note',a.data.dates[c.peak]+':'+a.data.dates[c.trough]);
 $('#save-case',box).onclick=()=>{save({type:'drawdown_case',settings:settingsRecord(a),weights:a.weights,peak:a.data.dates[c.peak],trough:a.data.dates[c.trough],recovery:c.recovery===null?null:a.data.dates[c.recovery],depth:c.depth,dollar_impacts:impact.concat(cost),assets:a.data.columns,annotation:$('#case-note',box).value},$('#case-status',box),'Case saved.');};
 $('#replay-case',box).onclick=()=>{state.replayCursor=c.trough;location.hash='/replay';};}
 $('#case',box).onchange=show;show();};
 const buttons=root.querySelectorAll('[data-tab]');
 function activate(id){
  const at=id=>tabs.findIndex(tab=>tab[0]===id),was=at(state.detectiveTab),now=at(id);
  state.detectiveTab=id;
  buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===id)));
  slideMarker(buttons[was],buttons[now]);renderTab();slideIn(box,now-was);
 }
 buttons.forEach(button=>button.onclick=()=>activate(button.dataset.tab));renderTab();
}
function returnBreakdown(a,box){
 const dates=a.data.dates,study=state.study,last=dates.length-1,comparison=comparisonFor(study,a);
 const saved=state.breakdown?.dataset===study.id?state.breakdown:null;
 const firstDate=dates[0],lastDate=dates[last];
 const inRange=d=>d>=firstDate&&d<=lastDate;
 const dateField=(label,name,value)=>'<label>'+label+'<input type="date" name="'+name+'" min="'+firstDate+'" max="'+lastDate+'" value="'+value+'" required></label>';
 box.innerHTML='<h2>Explain the return gap</h2><p>Pick a period to see which holdings and trading costs pulled your portfolio ahead of or behind '+esc(comparison.label)+'.</p>'+
  '<form id="breakdown-form"><div class="controls">'+dateField('Period start','start',inRange(saved?.start)?saved.start:firstDate)+dateField('Period end','end',inRange(saved?.end)?saved.end:lastDate)+'<button>Compare this period</button></div></form>'+
  '<div class="inline-actions"><button type="button" id="breakdown-all" class="quiet">Full study</button><button type="button" id="breakdown-latest" class="quiet">Latest 21 returns</button></div>'+
  '<p id="breakdown-period" class="status" role="status"></p><div id="breakdown-result"></div>';
 const form=$('#breakdown-form',box),status=$('#breakdown-period',box),result=$('#breakdown-result',box);
 const startField=form.elements.namedItem('start'),endField=form.elements.namedItem('end');
 const points=value=>{
  const display=num(value*100,2);
  return (value>0&&display!=='0.00'?'+':'')+display+' pp';
 };
 function show(){
  status.className='status';
  result.replaceChildren();
  try{
   const start=dates.findIndex(d=>d>=startField.value),end=dates.findLastIndex(d=>d<=endField.value);
   const original=pathPeriod(a.path,start,end),other=pathPeriod(comparison.path,start,end);
   startField.value=dates[start];endField.value=dates[end];
   state.breakdown={dataset:study.id,start:dates[start],end:dates[end]};
   status.textContent='Comparing '+dates[start]+' to '+dates[end]+' · '+(end-start)+' daily returns.';
   const rows=[...a.data.columns,'Trading costs'].map((name,i)=>{
    const portfolio=original.contributions[i],benchmark=other.contributions[i];
    return {name,portfolio,benchmark,gap:portfolio-benchmark};
   }).sort((x,y)=>Math.abs(y.gap)-Math.abs(x.gap));
   const scale=Math.max(...rows.map(row=>Math.abs(row.gap)))||1;
   const bars=rows.map(row=>{
    const width=Math.abs(row.gap)/scale*50;
    const left=row.gap<0?50-width:50;
    return '<li><span>'+esc(row.name)+'</span><span class="gap-track" aria-hidden="true"><span class="'+(row.gap<0?'negative':'positive')+'" style="left:'+left+'%;width:'+width+'%"></span></span><strong>'+esc(points(row.gap))+'</strong></li>';
   }).join('');
   const gap=original.total-other.total;
   const series=[{name:'Applied portfolio',values:original.values.map(v=>v*100)},{name:comparison.label,values:other.values.map(v=>v*100)}];
   result.innerHTML='<div class="metrics">'+metric('Portfolio return',pct(original.total,2))+metric('Comparison return',pct(other.total,2))+metric('Return gap',points(gap))+metric('Portfolio drawdown in period',pct(original.drawdown,2))+'</div>'+
    chart(series,dates.slice(start,end+1),{height:270})+
    '<h3>What moved the gap</h3><ul class="gap-bars" aria-label="Return gap by holding and trading costs">'+bars+'</ul>'+
    '<p class="muted">Each line is the portfolio’s contribution minus the comparison’s. The lines add to the return gap before rounding. Positive values helped the portfolio relative to the comparison. Both paths start this chart at 100 and carry in their existing holdings and policies. Drawdown starts at the selected period’s first value.</p>'+
    '<details><summary>See the contribution from each path</summary>'+table(['Holding / cost','Portfolio contribution','Comparison contribution','Gap'],rows.map(row=>[row.name,points(row.portfolio),points(row.benchmark),points(row.gap)]))+'</details>'+
    '<label>Return breakdown note<textarea id="breakdown-note" maxlength="1000"></textarea></label><div class="inline-actions"><button id="save-breakdown" class="quiet">Save breakdown</button><button id="download-breakdown" class="quiet">Download breakdown CSV</button><button id="breakdown-replay" class="quiet">Replay the last date</button></div><p id="breakdown-saved" class="status" role="status"></p>';
   noteDraft(result,'breakdown-note',JSON.stringify([dates[start],dates[end],a.weights,a.settings,study.comparison]));
   $('#save-breakdown',result).onclick=()=>{
    save({type:'return_breakdown',settings:settingsRecord(a),start:dates[start],end:dates[end],weights:a.weights,comparison:{label:comparison.label,weights:comparison.weights,policy:comparison.policy,fee:comparison.fee},portfolio_return:original.total,comparison_return:other.total,return_gap:gap,contributions:rows,annotation:$('#breakdown-note',result).value},$('#breakdown-saved',result),'Breakdown saved to the evidence notebook.');
   };
   $('#download-breakdown',result).onclick=()=>download('return_breakdown.csv',csv(['Period start','Period end','Holding / cost','Portfolio contribution','Comparison contribution','Gap'],[...rows.map(row=>[dates[start],dates[end],row.name,row.portfolio,row.benchmark,row.gap]),[dates[start],dates[end],'Total return',original.total,other.total,gap]]),'text/csv');
   $('#breakdown-replay',result).onclick=()=>{state.replayCursor=end;location.hash='/replay';};
  }catch(error){errorBox(status,error);}
 }
 form.oninput=()=>{status.className='status';status.textContent='Choose Compare this period to apply the new dates.';result.hidden=true;};
 const compare=()=>{result.hidden=false;show();};
 form.onsubmit=e=>{e.preventDefault();compare();};
 function preset(start){startField.value=dates[start];endField.value=lastDate;compare();}
 $('#breakdown-all',box).onclick=()=>preset(0);
 $('#breakdown-latest',box).onclick=()=>preset(Math.max(0,last-21));
 show();
}
function consistency(a,box){
 const cells=monthly(a.path.returns,a.data.dates.slice(1)),years=[...new Set(cells.map(c=>c.month.slice(0,4)))],byMonth=new Map(cells.map(c=>[c.month,c]));
 let html='<h2>The monthly calendar</h2><p class="muted">Compounded daily returns including modeled costs. Missing months are blank. First and last months may be partial; calendar completeness is not certified.</p><div class="table-wrap"><table class="month-grid"><thead><tr><th>Year</th>'+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map(m=>'<th>'+m+'</th>').join('')+'</tr></thead><tbody>';
 years.forEach(y=>{html+='<tr><th>'+y+'</th>';for(let i=1;i<=12;i++){const c=byMonth.get(y+'-'+String(i).padStart(2,'0'));html+=c?'<td title="'+c.n+' observations'+(c.edge?' · sample-edge month':'')+'" class="'+(c.return>=0?'positive':'negative')+'">'+pct(c.return)+'</td>':'<td>—</td>';}html+='</tr>';});html+='</tbody></table></div><p><button class="quiet" id="monthly-download">Download monthly evidence</button></p>';
 const lengths=(a.settings.ppy===252?[21,63,126,252]:[30,90,180,365]).filter(n=>n<a.path.wealth.length);
 html+='<h2>The stretches inside the result</h2><div class="controls"><label>Window length<select id="window">'+lengths.map((n,i)=>'<option'+(i===lengths.length-1?' selected':'')+'>'+n+'</option>').join('')+'</select></label><label>Drawdown budget (%)<input id="window-budget" type="number" min="1" max="70" value="20"></label></div><div id="windows"></div>';box.innerHTML=html;
 $('#monthly-download',box).onclick=()=>download('monthly_returns.csv',csv(['Month','Return','Observations','Sample edge'],cells.map(c=>[c.month,c.return,c.n,c.edge])),'text/csv');
 function show(){const budget=Number($('#window-budget',box).value)/100;if(!Number.isFinite(budget)||budget<.01||budget>.7)return;const windows=rolling(a.path.wealth,Number($('#window',box).value),budget),worst=[...windows].sort((x,y)=>x.drawdown-y.drawdown).slice(0,5),best=[...windows].sort((x,y)=>y.return-x.return).slice(0,3),choices=[...new Map([...worst,...best].map(w=>[w.end,w])).values()];
 $('#windows',box).innerHTML='<div class="metrics">'+metric('Worst interval return',pct(Math.min(...windows.map(w=>w.return))))+metric('Best interval return',pct(Math.max(...windows.map(w=>w.return))))+metric('Deepest interval drawdown',pct(Math.min(...windows.map(w=>w.drawdown))))+metric('Intervals over budget',windows.filter(w=>w.over).length+' / '+windows.length)+'</div><p class="muted">Overlapping, retrospective intervals are not independent trials or future loss probabilities. Windows retain the original path’s drift and fees; each drawdown starts from its own interval peak.</p><label>Inspect a notable interval<select id="window-choice">'+choices.map((w,i)=>'<option value="'+i+'">'+a.data.dates[w.start]+' → '+a.data.dates[w.end]+' · return '+pct(w.return)+' · dip '+pct(w.drawdown)+'</option>').join('')+'</select></label><div id="window-chart"></div><label>Window finding<textarea id="window-note" maxlength="1000"></textarea></label><div class="inline-actions"><button id="save-window">Save window finding</button><button class="quiet" id="window-replay">Replay interval end</button><button class="quiet" id="window-csv">Download intervals</button></div><p id="window-status" role="status"></p>';
 const selected=()=>choices[Number($('#window-choice',box).value)];
 function display(){const w=selected();noteDraft(box,'window-note',a.data.dates[w.start]+':'+a.data.dates[w.end]);$('#window-chart',box).innerHTML=chart([{name:'Rebased value · 100',values:a.path.wealth.slice(w.start,w.end+1).map(v=>v/a.path.wealth[w.start]*100)}],a.data.dates.slice(w.start,w.end+1));}
 $('#window-choice',box).onchange=display;display();
 $('#save-window',box).onclick=()=>{const w=selected();save({type:'rolling_window',settings:settingsRecord(a),weights:a.weights,start:a.data.dates[w.start],end:a.data.dates[w.end],window_observations:w.end-w.start,return:w.return,drawdown:w.drawdown,budget,over_budget:w.over,annotation:$('#window-note',box).value},$('#window-status',box),'Interval finding saved.');};
 $('#window-replay',box).onclick=()=>{state.replayCursor=selected().end;location.hash='/replay';};
 $('#window-csv',box).onclick=()=>download('rolling_intervals.csv',csv(['Start','End','Return','Drawdown','Over budget'],windows.map(w=>[a.data.dates[w.start],a.data.dates[w.end],w.return,w.drawdown,w.over])),'text/csv');}
 $('#window',box).onchange=show;$('#window-budget',box).onchange=show;show();
}
function trial(a,box){
 const key=JSON.stringify([state.study.id,a.weights,a.settings,a.data.dates[0],a.data.dates.at(-1)]),locked=state.trial?.key===key?state.trial:null,n=a.assetReturns.length;
 box.innerHTML='<h2>Lock an idea, then inspect a later slice</h2><p class="muted">An exploratory historical split, not an independently unseen test: later dates may already be visible elsewhere. Both later portfolios start fresh at the split, without earlier wealth or drift.</p><form id="trial-form"><label>Earlier observations<input type="number" name="cut" min="10" max="'+(n-10)+'" value="'+(locked?.cut||Math.floor(n*.65))+'" required></label><h3>Comparison allocation</h3><div class="grid">'+fields(locked?.weights||a.weights.map(()=>1/a.weights.length),a.data.columns,'t')+'</div><label>My hypothesis<textarea id="trial-hypothesis" aria-label="My hypothesis" name="hypothesis" maxlength="1000">'+esc(locked?.hypothesis||'')+'</textarea></label><p><button'+(locked?' class="quiet"':'')+'>Lock this trial</button></p><p id="trial-error" role="status"></p></form><div id="trial-results"></div>';
 noteDraft(box,'trial-hypothesis',key);
 $('#trial-form',box).onsubmit=e=>{e.preventDefault();try{const fd=new FormData(e.currentTarget),cut=Number(fd.get('cut'));if(!Number.isInteger(cut)||cut<10||cut>n-10)throw Error('Keep at least 10 observations in both segments.');const weights=normalize(a.weights.map((_,i)=>Number(fd.get('t'+i))));state.trial={key,cut,weights,hypothesis:fd.get('hypothesis'),revealed:false};trial(a,box);}catch(error){errorBox($('#trial-error',box),error);}};
 if(!locked)return;const results=$('#trial-results',box),cut=locked.cut;
 const earlier=a.data.columns.map((name,j)=>{const m=metrics(a.assetReturns.slice(0,cut).map(r=>r[j]),a.settings.ppy,a.settings.rf,a.settings.confidence);return[name,pct(m.total_return),pct(m.annualized_volatility)];});
 results.innerHTML='<h3>Earlier-period evidence</h3>'+table(['Asset','Return','Volatility'],earlier)+'<p>Locked hypothesis: '+esc(locked.hypothesis||'No hypothesis supplied')+'</p><button id="reveal-trial">Reveal later-period results</button>';
 const reveal=()=>{const r=a.assetReturns.slice(cut),dates=a.data.dates.slice(cut+1),pa=path(r,dates,a.weights,a.settings.policy,a.settings.fee),pb=path(r,dates,locked.weights,a.settings.policy,a.settings.fee),ma=metrics(pa.returns,a.settings.ppy,a.settings.rf,a.settings.confidence),mb=metrics(pb.returns,a.settings.ppy,a.settings.rf,a.settings.confidence);
 results.innerHTML=table(['Later-period measure','Original','Locked comparison'],[['Return',pct(ma.total_return),pct(mb.total_return)],['Drawdown',pct(ma.max_drawdown),pct(mb.max_drawdown)],['Volatility',pct(ma.annualized_volatility),pct(mb.annualized_volatility)]])+chart([{name:'Original',values:pa.wealth},{name:'Comparison',values:pb.wealth}],a.data.dates.slice(cut))+'<p class="muted">Same new starting capital at '+a.data.dates[cut]+'. Initial purchases are excluded, subsequent rebalance costs included. Not a forecast or a safety rating.</p><button id="save-trial">Save trial finding</button><p id="saved-trial-status"></p>';
 $('#save-trial',results).onclick=()=>{save({type:'chronological_trial',settings:settingsRecord(a),split_date:a.data.dates[cut],weights_a:a.weights,weights_b:locked.weights,metrics_a:ma,metrics_b:mb,annotation:locked.hypothesis},$('#saved-trial-status',results),'Trial saved.');};};
 $('#reveal-trial',results).onclick=()=>{locked.revealed=true;reveal();};if(locked.revealed)reveal();
}
function tradeoff(a,root){
 if(a.weights.length<2){root.insertAdjacentHTML('beforeend',panel('A second asset helps','<p>Load at least two assets to compare allocation transfers.</p>'));return;}
 const donor=a.weights.indexOf(Math.max(...a.weights));
 root.insertAdjacentHTML('beforeend',panel('Move one part of the starting allocation','<form id="transfer"><div class="controls"><label>Move from<select name="from">'+a.data.columns.map((n,i)=>'<option value="'+i+'"'+(i===donor?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label><label>Move to<select name="to">'+a.data.columns.map((n,i)=>'<option value="'+i+'"'+(i===(donor===0?1:0)?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label><label>Move (% of portfolio)<input name="amount" type="number" min="0" max="100" step="any" value="'+Number(Math.min(5,a.weights[donor]*100).toPrecision(12))+'" required></label><button>Compare this change</button></div><p id="transfer-error" role="status"></p></form><div id="transfer-result"></div>'));
 function compare(){try{const fd=new FormData($('#transfer',root)),changed=transfer(a.weights,Number(fd.get('from')),Number(fd.get('to')),Number(fd.get('amount'))/100),b=path(a.assetReturns,a.data.dates.slice(1),changed,a.settings.policy,a.settings.fee),m=metrics(b.returns,a.settings.ppy,a.settings.rf,a.settings.confidence),original=a.metrics,box=$('#transfer-result',root),capital=state.study.capital,gap=b.wealth.map((v,i)=>(v-a.path.wealth[i])*capital);
 let streak=0,longest=0,ahead=0;for(let i=1;i<b.wealth.length;i++){const relative=b.wealth[i]/a.path.wealth[i]-1;if(relative < -1e-12)longest=Math.max(longest,++streak);else streak=0;if(relative>1e-12)ahead++;}
 const dates=a.path.returns.map((v,i)=>({v,i})).sort((x,y)=>x.v-y.v||x.i-y.i).slice(0,Math.ceil(a.path.returns.length*.05)),improved=dates.filter(d=>b.returns[d.i]>d.v+1e-12).length;
 box.innerHTML='<p class="muted">Hypothetical same-history comparison with identical starting capital, fees and policy. This is not a live-account switch or an optimized allocation. Initial purchases are excluded.</p>'+table(['Measure','Original','Experiment'],[['Total return',pct(original.total_return),pct(m.total_return)],['Deepest drawdown',pct(original.max_drawdown),pct(m.max_drawdown)],['Volatility',pct(original.annualized_volatility),pct(m.annualized_volatility)],['Ending value',money(a.path.wealth.at(-1)*capital,state.study.currency),money(b.wealth.at(-1)*capital,state.study.currency)],['Nominal rebalance costs',num(sum(a.path.costs)*capital,2),num(sum(b.costs)*capital,2)]])+chart([{name:'Original',values:a.path.wealth.map(v=>v*capital)},{name:'Experiment',values:b.wealth.map(v=>v*capital)}],a.data.dates)+chart([{name:'Experiment minus original · '+state.study.currency,values:gap}],a.data.dates,{height:210})+
 '<div class="metrics">'+metric('Observations ahead',ahead+' / '+a.path.returns.length)+metric('Longest stretch behind',longest+' observations')+metric('Original rough days improved',improved+' / '+dates.length)+metric('Mean rough-day return difference',pct(mean(dates.map(d=>b.returns[d.i]-d.v)),2)+' pts')+'</div><p class="muted">Rough dates are the original path’s lowest 5% daily returns, rounded up, selected retrospectively. They can be positive in a rising sample. Costs are nominal summed fees, not counterfactual ending-wealth drag. No measure predicts future protection.</p><label>Tradeoff finding<textarea id="transfer-note" maxlength="1000"></textarea></label><div class="inline-actions"><button id="save-transfer" class="quiet">Save tradeoff finding</button><button id="replay-transfer" class="quiet">Replay this experiment</button><button id="transfer-csv" class="quiet">Download both paths</button></div><p id="transfer-status" role="status"></p>';
 noteDraft(box,'transfer-note',JSON.stringify([a.weights,changed,a.settings,a.data.dates[0],a.data.dates.at(-1)]));
 $('#save-transfer',box).onclick=()=>{save({type:'allocation_transfer',settings:settingsRecord(a),weights_a:a.weights,weights_b:changed,metrics_a:original,metrics_b:m,from_asset:a.data.columns[Number(fd.get('from'))],to_asset:a.data.columns[Number(fd.get('to'))],amount:Number(fd.get('amount'))/100,rough_dates:dates.map(d=>a.data.dates[d.i+1]),annotation:$('#transfer-note',box).value},$('#transfer-status',box),'Experiment saved.');};
 $('#replay-transfer',box).onclick=()=>{state.alternative=changed;state.replayCursor=a.data.dates.length-1;location.hash='/replay';};
 $('#transfer-csv',box).onclick=()=>download('allocation_comparison.csv',csv(['Date','Original','Experiment'],a.data.dates.map((d,i)=>[d,a.path.wealth[i]*capital,b.wealth[i]*capital])),'text/csv');
 }catch(error){errorBox($('#transfer-error',root),error);}}
 $('#transfer',root).onsubmit=e=>{e.preventDefault();compare();};compare();
 root.insertAdjacentHTML('beforeend',panel('What does rebalancing cost?','<details id="policy-lab"><summary>Compare buy and hold, monthly, and daily policies</summary><div id="policy-lab-content"></div></details>'));
 const details=$('#policy-lab',root),host=$('#policy-lab-content',root);
 let open=true,dispose=()=>{};
 details.ontoggle=async()=>{
  if(!details.open||!open)return;
  details.ontoggle=null;host.textContent='Opening the policy comparison…';
  try{
   const {mountPolicyLab}=await import('./policy-lab.mjs');
   if(!open||!host.isConnected)return;
   dispose=mountPolicyLab(host,{
    analysis:a,study:state.study,
    saveFinding:(record,status)=>save({...record,settings:settingsRecord(a)},status,'Policy comparison saved to the evidence notebook.'),
    bindNote:(results,fee)=>noteDraft(results,'policy-note',JSON.stringify([a.weights,a.settings,a.data.dates[0],a.data.dates.at(-1),fee])),
   });
  }catch{
   if(open&&host.isConnected)errorBox(host,Error('The comparison could not open. Reopen Tradeoff Lab to try again.'));
  }
 };
 return ()=>{open=false;dispose();};

}
function riskAllocation(a){
 const basis=state.riskBasis??(activeSection==='portfolio'?'applied':'latest');
 return basis==='applied'?{basis,weights:a.weights,risk:appliedRiskFor(a)}:{basis,weights:a.path.weights.at(-1),risk:latestRiskFor(a)};
}
function risk(a,root){
 const initial=riskAllocation(a),fullRisk=initial.risk,latest=a.path.weights.at(-1);
 root.insertAdjacentHTML('beforeend',panel('Capital and risk are different questions',
  '<label>Risk allocation basis<select id="risk-basis" aria-label="Risk allocation basis"><option value="applied">Applied allocation</option><option value="latest">Latest modeled holdings</option></select></label><div id="risk-capital"></div><button type="button" class="quiet" id="risk-allocation-export">Download allocation risk CSV</button>')+
  panel('Observed correlations','<label>Correlation window<select id="correlation-window" aria-label="Correlation window"><option value="all">Full study</option>'+
   [21,63,126,252].filter(count=>count<a.assetReturns.length).map(count=>'<option value="'+count+'">Latest '+count+' observations</option>').join('')+
   '</select></label><p id="correlation-scope" class="status" role="status"></p><div id="correlation-insights" class="metrics"></div><div id="correlation-grid"></div><p id="correlation-change" class="muted"></p><button type="button" class="quiet" id="correlation-export">Download correlation matrix</button>'));
 const basisSelect=$('#risk-basis',root),names=a.data.columns,dates=a.data.dates;
 basisSelect.value=initial.basis;
 function capitalRows(risk){return names.map((name,i)=>[name,a.weights[i],latest[i],risk.shares[i],Math.sqrt(Math.max(0,risk.cov[i][i])*a.settings.ppy)]);}
 function drawCapital(){
  const {basis,weights,risk}=riskAllocation(a),independence=Math.sqrt(Math.max(0,sum(weights.map((weight,i)=>weight**2*risk.cov[i][i]))*a.settings.ppy)),effective=1/sum(weights.map(weight=>weight**2));
  $('#risk-capital',root).innerHTML='<div class="metrics">'+metric('Effective holdings by weight',num(effective,2))+metric(basis==='applied'?'Volatility at applied weights':'Volatility at latest weights',pct(risk.volatility,2))+metric('If returns moved independently',pct(independence,2))+'</div>'+
   '<p class="muted">The effective holdings count is 1 divided by the sum of squared weights. The independent estimate holds each asset’s volatility fixed and sets cross-asset covariance to zero.</p>'+
   table(['Asset','Applied weight','Latest modeled weight','Risk share','Asset annual volatility'],capitalRows(risk).map(([name,applied,last,share,volatility])=>[name,pct(applied,2),pct(last,2),pct(share,2),pct(volatility,2)]))+
   '<p class="muted">Risk shares use full-sample daily returns at the selected '+(basis==='applied'?'applied allocation.':'end-of-period modeled allocation.')+' Negative shares can reflect holdings that offset variation.</p>';
  const note=$('.analyst-note',root);if(note)note.outerHTML=analystNote(a,'risk');
 }
 basisSelect.onchange=()=>{state.riskBasis=basisSelect.value;drawCapital();};drawCapital();
 $('#risk-allocation-export',root).onclick=()=>{const allocation=riskAllocation(a);download('allocation_risk.csv',csv(['Start','End','Basis','Asset','Applied weight','Latest modeled weight','Risk share','Asset annual volatility'],capitalRows(allocation.risk).map(row=>[dates[0],dates.at(-1),allocation.basis,...row])),'text/csv');};
 const select=$('#correlation-window',root);
 if([...select.options].some(option=>option.value===state.correlationWindow))select.value=state.correlationWindow;
 let matrix=fullRisk.correlations,left=dates[0];
 function draw(){
  state.correlationWindow=select.value;
  const full=select.value==='all',count=full?a.assetReturns.length:Number(select.value);
  matrix=full?fullRisk.correlations:riskShares(a.assetReturns.slice(-count),a.weights,a.settings.ppy).correlations;
  left=dates[dates.length-1-count];
  $('#correlation-scope',root).textContent=count+' daily returns · '+left+' to '+dates.at(-1)+'.';
  let largest=null,highest=null,lowest=null;
  const cells=matrix.map((row,i)=>'<tr><th scope="row">'+esc(names[i])+'</th>'+row.map((value,j)=>{
   const original=fullRisk.correlations[i][j];
   if(j>i&&Number.isFinite(value)){
    const pair={i,j,value};
    if(!highest||value>highest.value)highest=pair;if(!lowest||value<lowest.value)lowest=pair;
   }
   if(j>i&&Number.isFinite(value)&&Number.isFinite(original)){
    const change=Math.abs(value-original);
    if(!largest||change>largest.change)largest={i,j,value,original,change};
   }
   if(value===null)return '<td class="numeric">—</td>';
   const tone=value<0?'negative':'positive',tint=Math.min(24,Math.abs(value)*24);
   return '<td class="numeric correlation-cell '+tone+'" style="--cell-tint:'+tint+'%">'+num(value,2)+'</td>';
  }).join('')+'</tr>').join('');
  const pairText=pair=>names[pair.i]+' & '+names[pair.j]+' · '+num(pair.value,2);
  $('#correlation-insights',root).innerHTML=highest?metric(highest===lowest?'Observed pair':'Highest observed correlation',pairText(highest))+(highest!==lowest?metric('Lowest observed correlation',pairText(lowest)):''):'<p class="muted">At least two varying price series are needed to compare correlations.</p>';
  $('#correlation-grid',root).innerHTML='<div class="table-wrap"><table class="correlation-table"><thead><tr><th scope="col">Asset</th>'+names.map(name=>'<th scope="col">'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+cells+'</tbody></table></div>';
  $('#correlation-change',root).textContent=!full&&largest&&largest.change>=.005?
   'Largest difference from the full sample: '+names[largest.i]+' and '+names[largest.j]+' shifted from '+num(largest.original,2)+' to '+num(largest.value,2)+'. Short windows are sensitive to individual days.':
   'Correlation ranges from −1 (opposite moves) to +1 (similar moves). A dash marks a series with too little variation for a correlation estimate.';
 }
 select.onchange=draw;draw();
 $('#correlation-export',root).onclick=()=>download('correlation_matrix.csv',csv(['Period start','Period end','Asset A','Asset B','Correlation'],matrix.flatMap((row,i)=>row.map((value,j)=>[left,dates.at(-1),names[i],names[j],value]))),'text/csv');
 root.insertAdjacentHTML('beforeend',panel('How did the portfolio behave on different days?','<details id="benchmark-days"><summary>Compare rising, quiet, and falling days</summary><div id="benchmark-days-content"></div></details>'));
 const details=$('#benchmark-days',root),host=$('#benchmark-days-content',root);
 let active=true;
 details.ontoggle=async()=>{
  if(!details.open||!active)return;
  details.ontoggle=null;
  host.textContent='Opening the daily comparison…';
  try{
   const {mountBenchmarkDays}=await import('./benchmark-days.mjs');
   if(!active||!host.isConnected)return;
   const study=state.study;
   const preferences=state.benchmarkDays??={band:.5,group:'down'};
   mountBenchmarkDays(host,{
    analysis:a,comparison:comparisonFor(study,a),preferences,
    saveFinding:(record,status)=>save({...record,settings:settingsRecord(a)},status,'Daily comparison saved to the evidence notebook.'),
    bindNote:(box,band,group)=>noteDraft(box,'benchmark-day-note',JSON.stringify([a.weights,a.settings,a.data.dates[0],a.data.dates.at(-1),study.comparison,band,group])),
    replay:index=>{state.replayCursor=index;location.hash='/replay';},
   });
  }catch{
   if(active&&host.isConnected)errorBox(host,Error('The daily comparison could not open. Reopen Risk & allocation to try again.'));
  }
 };
 return ()=>{active=false;};

}
async function importer(root,signal){
 root.insertAdjacentHTML('beforeend','<div class="import-intro"><a class="text-button" href="'+(state.study?'#/portfolio/overview':'#/understanding/overview')+'">'+(state.study?'Return to your risk overview':'Explore a sample portfolio')+' ↗</a></div>'+panel('Choose a holdings export','<div id="holdings-workspace"></div>')+'<details class="panel advanced-import" id="advanced-import"><summary>Other ways to import</summary>'+panel('Start with daily prices','<p>Upload adjusted daily prices (Date column, 1–'+maxAssets+' assets) or restore a saved study. Set a common calendar for your own prices.</p><div class="grid"><label>Daily prices CSV<input id="price-file" type="file" accept=".csv"></label><label>Saved research workspace<input id="workspace-file" type="file" accept=".json"></label><label>CSV currency<select id="price-currency" aria-label="CSV currency">'+opt(currencies,state.study?.currency??'USD')+'</select></label><label>Calendar<select id="import-calendar"><option value="252">Weekday markets · 252</option><option value="365">Every-day markets · 365</option></select></label></div><p id="file-status" role="status"></p><div id="workspace-actions"></div><details id="combine-price-files"><summary>Combine separate price files</summary><div id="price-file-combiner"></div></details>')+
 panel('Fetch adjusted historical prices','<form id="market"><label>Ticker symbols<input name="symbols" value="SPY, QQQ, IEF, GLD" maxlength="700" required></label><div class="grid"><label>From<input type="date" name="start" value="'+new Date(Date.now()-3*365*864e5).toISOString().slice(0,10)+'" required></label><label>Through (exclusive)<input type="date" name="end" value="'+new Date().toISOString().slice(0,10)+'" required></label></div><label>Quote currency<select name="currency">'+opt(currencies.filter(code=>code!=='Units'),state.study?.currency??'USD')+'</select></label><p class="muted">Choose the common pricing currency. Histories in different currencies require conversion before upload.</p><p><button class="quiet">Load historical prices</button></p><p id="market-status" role="status"></p></form>')+'</details><section class="import-privacy"><h2>What your file should contain</h2><p>Use a current positions table with a ticker and market value, number of shares, or percentage allocation. You can correct columns and rows before the analysis.</p><p>Supports up to '+maxAssets+' unique holdings. Stocks, ETFs, quoted funds and crypto need usable daily price history. For unsupported instruments or currencies, bring comparable daily prices through the other import options.</p><p>Remove any account numbers or personal details before uploading. Your uploaded file and amounts stay in this browser session; only reviewed tickers and dates are sent to fetch prices.</p></section>');
 const calendar=()=>Number($('#import-calendar',root).value);
 const context=state;
 if(context.importAdvanced)$('#advanced-import',root).open=true;
 $('#advanced-import',root).ontoggle=e=>{context.importAdvanced=e.target.open;};
 function begin(data,source,weights=null,capital=10000,currency='USD'){const ppy=data.ppy??calendar(),candidate={id:crypto.randomUUID(),data:validatePrices(data,ppy),weights:weights||data.columns.map(()=>1/data.columns.length),capital,currency,settings:{...defaults,ppy},start:data.dates[0],end:data.dates.at(-1),source,name:'My portfolio notebook',coverage:data.coverage};analysisFor(candidate);supersedeImports();applyStudy(candidate);location.hash='/overview';}
 const combine=$('#combine-price-files',root);
 combine.ontoggle=async()=>{
  if(!combine.open)return;
  combine.ontoggle=null;
  const host=$('#price-file-combiner',root);
  host.textContent='Opening the price file tools…';
  try{
   const {mountPriceFiles}=await import('./price-files.mjs');
   if(signal?.aborted)return;
   mountPriceFiles(host,{calendar,calendarInput:$('#import-calendar',root),begin,signal,supersedeImports});
  }catch{
   if(!signal?.aborted)errorBox(host,Error('The price file tools could not open. Reopen Upload portfolio and try again.'));
  }
 };
 let uploadVersion=0,priceOperation=null;
 function supersedeImports(){
  uploadVersion++;
  priceOperation?.abort();
  priceOperation=null;
  workspaceActions.replaceChildren();
 }
 const fileStatus=$('#file-status',root),workspaceActions=$('#workspace-actions',root);
 function nextUpload(){
  supersedeImports();fileStatus.className='status';fileStatus.textContent='';
  return uploadVersion;
 }
 async function loadCSV(f){
  const version=nextUpload();
  try{
   if(f.size>5000000)throw Error('Use a CSV under 5 MB.');
   const currency=$('#price-currency',root).value,ppy=calendar(),text=await f.text();
   if(signal?.aborted||version!==uploadVersion)return;
   if(currency!==$('#price-currency',root).value||ppy!==calendar())throw Error('The CSV settings changed. Review the new calendar and currency.');
   begin(priceCSV(text,ppy),'Uploaded CSV · '+f.name,null,10000,currency);
  }catch(error){
   if(signal?.aborted||version!==uploadVersion)return;
   errorBox(fileStatus,error);
   if(/calendar|CSV settings changed/i.test(error.message)){
    workspaceActions.innerHTML='<button type="button" class="quiet" id="retry-price-csv">Retry with selected calendar and currency</button>';
    $('#retry-price-csv',workspaceActions).onclick=()=>{if(version===uploadVersion&&!signal?.aborted)loadCSV(f);};
   }
  }
 }
 $('#price-file',root).onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)loadCSV(file);};
 $('#workspace-file',root).onchange=async e=>{
  const version=nextUpload();
  try{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   if(f.size>maxWorkspaceBytes)throw Error('Use a workspace up to 10 MB.');
   const text=await f.text();
   if(signal?.aborted||version!==uploadVersion)return;
   const candidate=restoreWorkspace(text);
   if(!mergeFindings(carriedFindings(),candidate.findings,'preview')){
    fileStatus.className='notice';
    fileStatus.textContent='The workspace has saved findings, and importing them would exceed this tab’s limit. Open it in a fresh tab to keep its findings, or open its research inputs here.';
    workspaceActions.innerHTML='<div class="inline-actions"><button type="button" id="download-open-findings" class="quiet">Download open findings</button><button type="button" id="restore-inputs-only">Open inputs without findings</button></div>';
    $('#download-open-findings',workspaceActions).onclick=downloadEvidence;
    $('#restore-inputs-only',workspaceActions).onclick=()=>{if(signal?.aborted||version!==uploadVersion)return;supersedeImports();applyStudy({...candidate,findings:[]});location.hash='/overview';};
    return;
   }
   applyStudy(candidate);location.hash='/overview';
  }catch(error){if(!signal?.aborted&&version===uploadVersion)errorBox(fileStatus,error);}
 };
 async function fetchMarket(symbols,start,end,{signal:operationSignal,autoCalendar=false,commonCurrency=null,includeCash=false,progress=()=>{}}={}){
  supersedeImports();
  workspaceActions.replaceChildren();fileStatus.textContent='';
  const request=new AbortController(),ppy=calendar();priceOperation=request;
  const priced=includeCash?symbols.filter(symbol=>symbol!==cashSymbol):symbols,seriesBySymbol=new Map(),quoteCurrencies=new Map();
  try{
   if(!priced.length)throw Error('Include at least one security with daily market prices.');
   // Keep provider requests bounded while allowing a larger reviewed portfolio.
   for(let i=0;i<priced.length;i+=12){
    const batch=priced.slice(i,i+12);let response,payload;
    try{response=await fetch('/api/prices?'+new URLSearchParams({symbols:batch.join(','),start,end}),{
     signal:AbortSignal.any([AbortSignal.timeout(20000),request.signal,signal,operationSignal].filter(Boolean)),
    });
    payload=await response.json();}
    catch(error){if(['AbortError','TimeoutError'].includes(error.name))throw error;throw Error('The price provider could not be reached. Check your connection and try again.');}
    if(request.signal.aborted||operationSignal?.aborted||signal?.aborted)throw Error('A newer import was selected.');
    if(!response.ok)throw Error(payload.error||'Price provider unavailable. Try again or use a CSV.');
    for(const symbol of batch){
     const member=payload.prices?.[symbol];
     if(!member||typeof member!=='object'||Array.isArray(member))throw Error('No daily prices were returned for '+symbol+'.');
     seriesBySymbol.set(symbol,new Map(Object.entries(member)));
     const currency=payload.currencies?.[symbol];if(typeof currency==='string')quoteCurrencies.set(symbol,currency);
    }
    progress(Math.min(i+batch.length,priced.length),priced.length);
   }
   if(!autoCalendar&&calendar()!==ppy)throw Error('The calendar changed while prices were loading. Review it and load prices again.');
   if(commonCurrency){
    const quoted=new Set(quoteCurrencies.values()),mismatches=[...quoteCurrencies].filter(([,code])=>commonCurrency!=='Units'&&code!==commonCurrency);
    if(quoted.size>1||mismatches.length)throw Error('Price currencies do not match the reviewed common currency ('+[...quoteCurrencies].map(([symbol,code])=>symbol+' '+code).join(', ')+'). Choose a matching currency for same-currency holdings, or upload daily price histories converted to one currency.');
   }
   if(includeCash&&symbols.includes(cashSymbol)){const dates=[...seriesBySymbol.get(priced[0]).keys()].filter(date=>priced.every(symbol=>seriesBySymbol.get(symbol).has(date)));seriesBySymbol.set(cashSymbol,new Map(dates.map(date=>[date,1])));}
   const series=symbols.map(symbol=>seriesBySymbol.get(symbol));
   const common=autoCalendar?[...series[0].keys()].filter(date=>series.every(history=>history.has(date))):[];
   const effective=autoCalendar?(common.some(date=>[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()))?365:252):ppy;
   const {data,coverage}=alignPriceSeries(symbols,series,effective);
   return {...data,coverage,ppy:effective,unverifiedCurrencies:commonCurrency?priced.filter(symbol=>!quoteCurrencies.has(symbol)):[]};
  }catch(error){
   if(request.signal.aborted)throw Error('A newer import was selected.');
   if(error.name==='TimeoutError')throw Error('The price provider took too long. Try again or supply your own daily prices.');
   throw error;
  }finally{
   if(priceOperation===request)priceOperation=null;
  }
 }

 const market=$('#market',root),marketButton=$('button',market);let marketVersion=0,marketRequest=null;
 const changedMarket=()=>{marketVersion++;marketRequest?.abort();marketRequest=null;marketButton.disabled=false;$('#market-status',root).className='status';$('#market-status',root).textContent='Request changed. Load prices to use these inputs.';};
 market.oninput=changedMarket;$('#import-calendar',root).addEventListener('change',changedMarket,{signal});
 market.onsubmit=async e=>{e.preventDefault();marketRequest?.abort();const controller=new AbortController(),version=++marketVersion;marketRequest=controller;marketButton.disabled=true;$('#market-status',root).className='status';$('#market-status',root).textContent='Fetching the selected history…';try{const fd=new FormData(e.currentTarget),symbols=fd.get('symbols').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);if(symbols.length<1||symbols.length>maxAssets||new Set(symbols).size!==symbols.length||symbols.some(s=>! /^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(s)))throw Error('Use 1–'+maxAssets+' unique supported ticker symbols.');const data=await fetchMarket(symbols,fd.get('start'),fd.get('end'),{signal:controller.signal,commonCurrency:fd.get('currency')});if(!signal?.aborted&&!controller.signal.aborted&&version===marketVersion)begin(data,'Yahoo adjusted closes · '+symbols.join(', ')+(data.unverifiedCurrencies.length?' · currency unreported for '+data.unverifiedCurrencies.length+' quote(s)':''),null,10000,fd.get('currency'));}catch(error){if(!signal?.aborted&&!controller.signal.aborted)errorBox($('#market-status',root),error);}finally{if(marketRequest===controller&&!signal?.aborted){marketRequest=null;marketButton.disabled=false;}}};
 const {mountHoldings}=await import('./holdings-view.mjs');if(signal?.aborted)return;
 const disposeHoldings=mountHoldings($('#holdings-workspace',root),{fetchMarket,begin,signal,supersedeImports});
 return ()=>{marketRequest?.abort();disposeHoldings();};
}

function dataChecks(a,root){
 const d=priceDiagnostics(a);
 root.insertAdjacentHTML('beforeend',panel('Data checks',table(['Check','Observed value'],[['Assets',d.assets],['Price observations',d.priceRows],['Daily return observations',d.returnObservations],['Largest spacing between dates',d.longestGapDays+' calendar days'],['Historical loss-tail support',num(d.tailObservations,2)+' return observations'],['Asset price moves larger than 50%',d.largeMoveCount]])+'<p class="muted">Included prices passed the app’s numeric and daily-calendar checks. This does not certify completeness, provider accuracy, split/dividend adjustment, or future safety. Market holidays can explain gaps between dates.</p>'+(d.tailObservations<10?'<p class="notice">The historical loss tail contains fewer than 10 observations. Tail estimates have limited sample support.</p>':'')+(d.largeMoveCount?'<h3>Review unusually large asset moves</h3><p>A large move can be real, an adjustment issue, or a data error. Check the source before interpreting risk. The app does not repair or remove these observations automatically.</p>'+table(['Date','Asset','Observed move','Prior price','Next price'],d.examples.map(r=>[r.date,r.asset,pct(r.change,2),num(r.before,4),num(r.after,4)]))+'<p class="muted">Showing the first '+d.examples.length+' of '+d.largeMoveCount+' flagged moves. The download includes all flagged moves.</p><div class="inline-actions"><button class="quiet" id="download-data-checks">Download flagged price moves</button><button class="quiet" id="replay-data-check">Replay the first flagged date</button></div>':'<p>No included asset move exceeded 50% in magnitude. This is a descriptive check, not evidence of low future risk.</p>')));
 if(d.largeMoveCount){$('#download-data-checks',root).onclick=()=>download('flagged_price_moves.csv',csv(['Date','Asset','Daily return','Prior price','Next price'],[...largePriceMoves(a)].map(r=>[r.date,r.asset,r.change,r.before,r.after])),'text/csv');$('#replay-data-check',root).onclick=()=>{state.replayCursor=d.examples[0].index;location.hash='/replay';};}
}
function dataView(a,root){
 const s=state.study;
 root.insertAdjacentHTML('beforeend',panel('Keep the research inputs','<label>Study name<input id="study-name" maxlength="80" value="'+esc(s.name)+'"></label><label>Research notes<textarea id="study-notes" aria-label="Research notes" maxlength="4000">'+esc(state.notes)+'</textarea></label><div class="inline-actions"><button id="save-workspace">Save research workspace</button><button class="quiet" id="save-prices">Aligned prices CSV</button><button class="quiet" id="save-results">Analysis JSON</button><button class="quiet" id="save-report">Offline HTML report</button><button class="quiet" id="save-pack">Complete research pack</button></div><p id="export-status" class="status" role="status"></p><p class="muted">Saved workspaces and complete research packs contain prices, weights, research notes and findings for this study. Restore recalculates current results and keeps saved findings as reference notes. Source labels in a file do not certify authenticity. '+(keep.study?'Uploaded data is saved to your account':'Uploaded data stays in this tab')+(features.ai?' unless you explicitly attach a summary to AI':'')+'.</p>')+panel('Saved evidence','<p>'+state.evidence.length+(state.evidence.length===1?' finding':' findings')+' in this tab. Records retain their own source, scope and assumptions.</p><button id="data-evidence" class="quiet">Download evidence notebook</button><p><a href="#/detective">Search and review your findings ↗</a></p>')+panel('Calculation conventions','<p>Daily simple returns. Self-financing fees on actual buys and sells, excluding initial purchases. Daily or calendar-month rebalancing uses only prior holdings. Annualized growth is geometric; volatility uses sample standard deviation. Drawdown includes starting capital. Historical VaR is an empirical signed loss quantile; expected shortfall averages the exact fractional loss tail.</p><p>No deposits, withdrawals, taxes, FX conversion or trading execution. Shared daily history and modeled paths are not actual account performance. Resampling does not represent unseen regimes.</p><p class="muted">'+(keep.study?'Studies save by themselves. Pinned comparisons and conversations are cleared when you refresh, so download those first.':'Research data and conversations are session-only. Download before refreshing. The separately loaded full Python notebook retains additional original workflows.')+'</p>'));
 if(s.coverage)root.insertAdjacentHTML('beforeend',panel('Price alignment',
  '<p>'+s.data.dates.length+' dates appeared in every source. The table describes the full imported dataset before applying the study’s date range.</p>'+
  table(['Asset','First source date','Last source date','Source rows','Excluded rows','Excluded inside shared dates'],s.coverage.map(row=>[row.name,row.start,row.end,row.total,row.excluded,row.inside]))+
  '<p class="muted">A row was excluded when the same date was absent from another asset. Each count belongs to one asset. The analysis uses observed shared prices.</p>'));
 dataChecks(a,root);
 const update=()=>{s.name=$('#study-name',root).value;state.notes=$('#study-notes',root).value;};$('#study-name',root).oninput=$('#study-notes',root).oninput=()=>{update();studyChanged();};
 const prices=()=>csv(['Date',...a.data.columns],a.data.dates.map((d,i)=>[d,...a.data.values[i]]));
 const result=()=>({settings:settingsRecord(a),weights:a.weights,metrics:a.metrics,evidence:findingsFor(s)});
 const report=async()=>{const payload={study:{...s,weights:[...s.weights],settings:{...s.settings}},analysis:a,notes:state.notes,evidence:findingsFor(s)};const {studyReport}=await import('./report.mjs');return studyReport(payload);};
 const exportWith=async(button,action)=>{const status=$('#export-status',root);button.disabled=true;status.textContent='Preparing your download…';try{await action();if(status.isConnected)status.textContent='Download prepared.';}catch(error){if(status.isConnected)errorBox(status,Error('Could not prepare this download. Your study is still in this tab; you can save a research workspace instead.'));}finally{button.disabled=false;}};
 $('#save-workspace',root).onclick=()=>{update();download('research_workspace.json',workspaceText(s));};
 $('#save-prices',root).onclick=()=>download('adjusted_prices.csv',prices(),'text/csv');
 $('#save-results',root).onclick=()=>download('analysis.json',JSON.stringify(result(),null,2));
 $('#save-report',root).onclick=e=>exportWith(e.currentTarget,async()=>{update();download('report.html',await report(),'text/html');keep.track?.('downloaded_report');});
 $('#data-evidence',root).onclick=downloadEvidence;
 $('#save-pack',root).onclick=e=>exportWith(e.currentTarget,async()=>{update();const savedWorkspace=workspaceText(s),savedResult=JSON.stringify(result(),null,2),savedPrices=prices(),savedEvidence=JSON.stringify(findingsFor(s),null,2),savedReport=report();const [{zip},htmlReport]=await Promise.all([import('./archive.mjs'),savedReport]),pack=zip({'research_workspace.json':savedWorkspace,'analysis.json':savedResult,'adjusted_prices.csv':savedPrices,'daily_results.csv':csv(['Date','Value','Drawdown','Daily return'],a.data.dates.map((d,i)=>[d,a.path.wealth[i]*s.capital,a.path.drawdown[i],i?a.path.returns[i-1]:0])),'report.html':htmlReport,'evidence_notebook.json':savedEvidence});download('portfolio_research.zip',pack,'application/zip');keep.track?.('downloaded_report');});

}
let activeCleanup=()=>{},renderVersion=0,routeSignal=null;
export async function render(route,root,{signal:externalSignal}={}){
 if(externalSignal?.aborted)return;
 if(externalSignal)routeSignal=externalSignal;
 const signal=routeSignal,version=++renderVersion;
 if(signal?.aborted)return;
 activeCleanup();activeCleanup=()=>{};
 // The shell owns the route's latest cleanup, including rerenders from in-page forms.
 function finish(dispose=()=>{}){
  if(signal?.aborted||version!==renderVersion){dispose();return;}
  activeCleanup=dispose;
  return ()=>{if(routeSignal===signal){activeCleanup();activeCleanup=()=>{};}else dispose();};
 }
 if(route==='import'){root.innerHTML=pageHeader(route);return finish(await importer(root,signal));}
 const stockTools=activeSection==='portfolio'&&route==='stress'?
  '<section class="learning-banner"><div><h2>Stock tools</h2><p>Look up a company or practice trading with a separate simulated account.</p></div><div class="inline-actions"><a class="btn quiet" href="#/portfolio/stock">Stock research</a><a class="btn quiet" href="#/portfolio/paper">Paper trading</a></div></section>':'';

 if(activeSection==='portfolio'&&!state.study){root.innerHTML=pageHeader(route)+'<section class="panel portfolio-empty"><h2>Upload holdings to start your analysis</h2><p>Review a current positions export or paste a table, then calculate risk for your own investments. To explore the sample portfolio, switch to Understanding.</p><div class="inline-actions"><a class="btn" href="#/portfolio/import">Upload holdings</a><a class="btn quiet" href="#/understanding/overview">Explore the sample</a></div></section>'+stockTools;$('#study-controls').innerHTML='';return;}
 if(activeSection==='understanding')await ensureStudy();
 const stress=route==='stress'?(await import('./stress-view.mjs')).renderStress:null;
 if(signal?.aborted||version!==renderVersion)return;

 try{const a=analysisFor(state.study);root.innerHTML=pageHeader(route)+sourceLine(a)+stockTools;$('#study-controls').innerHTML=studyControls(a);
 const unmatched=state.study.coverage?.some(row=>row.inside>0);
 if(unmatched&&route!=='data')root.insertAdjacentHTML('beforeend','<p class="notice">Some price dates inside the shared range were missing from one or more sources. <a href="#/data">See the price alignment</a>.</p>');
 const diagnostics=priceDiagnostics(a);if(diagnostics.largeMoveCount&&route!=='data')root.insertAdjacentHTML('beforeend','<p class="notice">Observed '+diagnostics.largeMoveCount+' asset price move'+(diagnostics.largeMoveCount===1?'':'s')+' larger than 50% in magnitude. <a href="#/data">Review data checks</a> before interpreting risk.</p>');
 if(a.path.returns.length<a.settings.ppy)root.insertAdjacentHTML('beforeend','<p class="muted">Less than one year of observations: annualized figures may be unstable. Small historical tails have limited support.</p>');
 bindToolbar(root,route,a,signal);const functions={overview,guide,replay,detective,tradeoff,risk,data:dataView};
 const cleanup=(stress?stress(a,root,{
  panel,saveFinding:(record,status,message)=>save({...record,settings:settingsRecord(a)},status,message),
  bindNote:noteDraft,settingsRecord:()=>settingsRecord(a),
 }):functions[route]?.(a,root))||(()=>{});if(['risk','stress'].includes(route))root.insertAdjacentHTML('beforeend',analystNote(a,route));return finish(cleanup);
 }catch(error){root.insertAdjacentHTML('beforeend','<p class="error">'+esc(error.message)+'</p><a class="btn" href="#/import">Load valid prices</a>');}
}


export function saveResearchInputs(){
 if(!state.study)throw Error('No applied study is available to save.');
 download('research_workspace.json',workspaceText(state.study));
}

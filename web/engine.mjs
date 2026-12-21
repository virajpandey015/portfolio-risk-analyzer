// Native research arithmetic: no framework, Python runtime, or network dependency.
export const maxAssets = 30;
export const currencies = ['USD','EUR','GBP','INR','CAD','AUD','CHF','JPY','HKD','SGD','NZD','SEK','NOK','DKK','KRW','BRL','MXN','ZAR','ILS','CNY','TWD','PLN','CZK','HUF','THB','IDR','MYR','PHP','TRY','AED','SAR','CLP','COP','PEN','Units'];
export const sum = a => a.reduce((s,v)=>s+v,0);
export const mean = a => sum(a)/a.length;
export const sd = a => {const m=mean(a);return Math.sqrt(sum(a.map(x=>(x-m)**2))/(a.length-1));};
export const normalize = w => {
 if(!Array.isArray(w)||!w.length||w.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0)||!Number.isFinite(sum(w))||sum(w)<=0)throw Error('Enter finite nonnegative allocations with a positive total.');
 const total=sum(w); return w.map(v=>v/total);
};
export const dateOK = d => typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function validatePrices(data,ppy=252,minimum=31) {
 if(!data||!Array.isArray(data.columns)||data.columns.length<1||data.columns.length>maxAssets||!Array.isArray(data.dates)||!Array.isArray(data.values)||data.values.length!==data.dates.length||data.dates.length<minimum||data.dates.length>20000)throw Error('Use 1–'+maxAssets+' assets and 31–20,000 daily price rows.');
 if(data.columns.length*data.dates.length>240000)throw Error('The price table is too large. Use a shorter history or fewer assets (up to 240,000 prices).');
 const columns=data.columns.map(c=>typeof c==='string'?c.trim():'');
 if(columns.some(c=>!c||c.length>60)||new Set(columns).size!==columns.length)throw Error('Asset names must be unique and have 1–60 characters.');
 if(![252,365].includes(ppy))throw Error('Choose a 252 or 365 observation calendar.');
 const rows=data.dates.map((d,i)=>{
  if(!dateOK(d)||!Array.isArray(data.values[i])||data.values[i].length!==columns.length||data.values[i].some(v=>typeof v!=='number'||!Number.isFinite(v)||v<=0))throw Error('Use valid daily dates and positive finite prices; repair missing rows before importing.');
  return {d,v:[...data.values[i]]};
 }).sort((a,b)=>a.d.localeCompare(b.d));
 if(new Set(rows.map(r=>r.d)).size!==rows.length)throw Error('Duplicate price dates are not allowed.');
 const weekends=rows.some(r=>[0,6].includes(new Date(r.d).getUTCDay()));
 if(ppy===252&&weekends)throw Error('Weekend prices require the 365-day calendar.');
 if(ppy===365&&!weekends)throw Error('The 365-day calendar needs daily weekend observations.');
 const gaps=rows.slice(1).map((r,i)=>(Date.parse(r.d)-Date.parse(rows[i].d))/86400000).sort((a,b)=>a-b);
 const median=gaps.length%2?gaps[(gaps.length-1)/2]:(gaps[gaps.length/2-1]+gaps[gaps.length/2])/2;
 if(gaps.some(g=>g>7)||median>(ppy===252?2:1))throw Error('Use daily observations, not weekly/monthly or widely spaced data.');
 return {columns,dates:rows.map(r=>r.d),values:rows.map(r=>r.v)};
}
export function alignPriceSeries(columns,series,ppy){
 if(columns.length!==series.length||!series.length)throw Error('Provide one daily series per asset.');
 const dates=[...series[0].keys()].filter(date=>series.every(prices=>prices.has(date))).sort();
 if(dates.length<31)throw Error('Only '+dates.length+' price dates appear for every asset. At least 31 common daily dates are needed.');
 const data=validatePrices({columns,dates,values:dates.map(date=>series.map(prices=>prices.get(date)))},ppy);
 const coverage=series.map((prices,i)=>{
  const ownDates=[...prices.keys()].sort();
  const within=ownDates.filter(date=>date>=dates[0]&&date<=dates.at(-1)).length;
  return {name:data.columns[i],start:ownDates[0],end:ownDates.at(-1),total:prices.size,excluded:prices.size-dates.length,inside:within-dates.length};
 });
 return {data,coverage};
}
export function assetReturns(data) {
 return data.values.slice(1).map((row,i)=>row.map((v,j)=>v/data.values[i][j]-1));
}
export function path(returns,dates,weights,policy='Buy and hold',fee=0,initialWeights=null) {
 const w=normalize(weights);
 if(!['Daily','Monthly','Buy and hold'].includes(policy)||!Number.isFinite(fee)||fee<0||fee>100)throw Error('Check the rebalance policy and fee (0–100 bps).');
 if(returns.length<2||dates.length!==returns.length||returns.some(r=>r.length!==w.length||r.some(v=>!Number.isFinite(v)||v<=-1)))throw Error('Use aligned finite daily returns above −100%.');
 const initial=initialWeights===null?w:normalize(initialWeights);if(initial.length!==w.length)throw Error('Initial holdings must match the assets.');
 let holdings=[...initial],previous=1,peak=1;
 const out={wealth:[1],drawdown:[0],returns:[],weights:[],impacts:[w.map(()=>0).concat(0)],costs:[],traded:0,tradeEvents:0};
 for(let i=0;i<returns.length;i++){
  let cost=0;
  if(i>0&&(policy==='Daily'||(policy==='Monthly'&&dates[i].slice(0,7)!==dates[i-1].slice(0,7)))){
   const tradedAt=amount=>w.reduce((total,weight,j)=>total+Math.abs(amount*weight-holdings[j]),0);
   if(fee)for(let k=0;k<12;k++)cost=tradedAt(previous-cost)*fee/10000;
   const traded=tradedAt(previous-cost);
   out.traded+=traded;
   if(traded/previous>1e-10)out.tradeEvents++;
   holdings=w.map(v=>(previous-cost)*v);
  }
  const impact=holdings.map((v,j)=>v*returns[i][j]);
  holdings=holdings.map((v,j)=>v*(1+returns[i][j]));
  const total=sum(holdings), change=total/previous-1;
  if(!Number.isFinite(total)||total<=0||!Number.isFinite(change)||change<=-1)throw Error('Prices exceed the supported numeric range.');
  peak=Math.max(peak,total);
  out.wealth.push(total);out.drawdown.push(total/peak-1);out.returns.push(change);
  out.weights.push(holdings.map(v=>v/total));out.impacts.push(impact.concat(-cost));out.costs.push(cost);
  previous=total;
 }
 return out;
}
export function metrics(r,ppy=252,rf=.04,confidence=.95) {
 if(r.length<2||r.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<=-1)||![252,365].includes(ppy)||!Number.isFinite(rf)||rf<=-1||rf>1||![.9,.95,.99].includes(confidence))throw Error('Unsupported returns or risk assumptions.');
 const m=mean(r),vol=sd(r),rfDaily=Math.expm1(Math.log1p(rf)/ppy);
 let wealth=1,peak=1,drawdown=0;
 for(const v of r){wealth*=1+v;peak=Math.max(peak,wealth);drawdown=Math.min(drawdown,wealth/peak-1);}
 const losses=r.map(v=>-v).sort((a,b)=>a-b),tail=(1-confidence)*r.length,k=Math.floor(tail),part=tail-k;
 let es=0;for(let i=0;i<k;i++)es+=losses[losses.length-1-i];
 if(part>0)es+=part*losses[losses.length-1-k];
 const downside=Math.sqrt(mean(r.map(v=>Math.min(v-rfDaily,0)**2)));
 const annualized=Math.expm1(sum(r.map(Math.log1p))*ppy/r.length);
 if(!Number.isFinite(annualized)||!Number.isFinite(wealth)||!Number.isFinite(vol))throw Error('Annualized values exceed the supported numeric range.');
 return {total_return:wealth-1,annualized_return:annualized,annualized_volatility:vol*Math.sqrt(ppy),
  max_drawdown:drawdown,daily_var:losses[Math.ceil(confidence*r.length)-1],daily_expected_shortfall:es/tail,
  sharpe_ratio:vol>1e-12?(m-rfDaily)/vol*Math.sqrt(ppy):null,
  sortino_ratio:downside>1e-12?(m-rfDaily)/downside*Math.sqrt(ppy):null,
  best_day:Math.max(...r),worst_day:Math.min(...r),positive_days:r.filter(v=>v>0).length/r.length,observations:r.length};
}
export function analyze(data,w,settings={}) {
 const s={ppy:252,policy:'Buy and hold',fee:0,rf:.04,confidence:.95,...settings};
 const clean=validatePrices(data,s.ppy),weights=normalize(w);
 if(weights.length!==clean.columns.length)throw Error('Use one allocation per asset.');
 const r=assetReturns(clean);
 const limit=Math.sqrt(Number.MAX_VALUE/(16*s.ppy*r.length));
 if(r.some(row=>row.some(value=>Math.abs(value)>limit)))throw Error('Asset returns exceed the supported numeric range. Review the daily prices.');
 const p=path(r,clean.dates.slice(1),weights,s.policy,s.fee);
 return {data:clean,weights,assetReturns:r,path:p,metrics:metrics(p.returns,s.ppy,s.rf,s.confidence),settings:s};
}
export function episodes(wealth) {
 let peak=wealth[0],peakIndex=0,active=null;const found=[];
 for(let i=1;i<wealth.length;i++){
  if(wealth[i]>=peak*(1-1e-12)){if(active){active.recovery=i;active.end=i;found.push(active);active=null;}peak=Math.max(peak,wealth[i]);peakIndex=i;}
  else {const depth=wealth[i]/peak-1;if(!active)active={peak:peakIndex,trough:i,depth,recovery:null,end:i};else if(depth<active.depth){active.trough=i;active.depth=depth;}active.end=i;}
 }
 if(active)found.push(active);return found.sort((a,b)=>a.depth-b.depth);
}
export function pathPeriod(p,start,end) {
 const base=p.wealth[start];
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>=p.wealth.length)throw Error('Choose at least two price dates in the study.');
 const contributions=p.impacts[0].map(()=>0);
 let peak=base,drawdown=0;
 const values=[1];
 for(let i=start+1;i<=end;i++){
  const value=p.wealth[i];
  values.push(value/base);
  peak=Math.max(peak,value);
  drawdown=Math.min(drawdown,value/peak-1);
  p.impacts[i].forEach((impact,j)=>{contributions[j]+=impact/base;});
 }
 if(!values.every(Number.isFinite)||!contributions.every(Number.isFinite))throw Error('This period exceeds the supported numeric range.');
 return {values,total:values.at(-1)-1,drawdown,contributions};
}
export function rolling(wealth,window,budget=.2) {
 if(!Number.isInteger(window)||window<2||window>=wealth.length||!Number.isFinite(budget)||budget<0||budget>1)throw Error('Choose a supported interval and drawdown budget.');
 const out=[];
 for(let start=0;start+window<wealth.length;start++){
  let peak=wealth[start],dip=0;
  for(let j=start;j<=start+window;j++){peak=Math.max(peak,wealth[j]);dip=Math.min(dip,wealth[j]/peak-1);}
  out.push({start,end:start+window,return:wealth[start+window]/wealth[start]-1,drawdown:dip,over:dip < -budget-1e-12});
 }
 return out;
}
export function monthly(returns,dates) {
 const cells=new Map();
 for(let i=0;i<returns.length;i++){const month=dates[i].slice(0,7),v=cells.get(month)||{month,log:0,n:0};v.log+=Math.log1p(returns[i]);v.n++;cells.set(month,v);}
 return [...cells.values()].map((v,i,a)=>({month:v.month,return:Math.expm1(v.log),n:v.n,edge:i===0||i===a.length-1}));
}
export function riskShares(returns,weights,ppy=252) {
 const n=returns.length,m=weights.length;
 const means=weights.map((_,j)=>returns.reduce((total,row)=>total+row[j],0)/n);
 const cov=weights.map(()=>Array(m).fill(0));
 for(let i=0;i<m;i++)for(let j=i;j<m;j++){
  let total=0;
  for(const row of returns)total+=(row[i]-means[i])*(row[j]-means[j]);
  cov[i][j]=cov[j][i]=total/(n-1);
 }
 const marginal=cov.map(row=>sum(row.map((v,j)=>v*weights[j]))),variance=sum(marginal.map((v,i)=>v*weights[i]));
 return {cov,shares:weights.map((w,i)=>variance>1e-24?w*marginal[i]/variance:null),
         correlations:cov.map((row,i)=>row.map((v,j)=>cov[i][i]>1e-24&&cov[j][j]>1e-24?Math.max(-1,Math.min(1,v/Math.sqrt(cov[i][i])/Math.sqrt(cov[j][j]))):null)),
         volatility:Math.sqrt(Math.max(0,variance)*ppy)};
}
export function csvRows(text,delimiter=',') {
 if(![',',';','\t'].includes(delimiter))throw Error('Use a comma, semicolon or tab delimiter.');
 if(typeof text!=='string'||new TextEncoder().encode(text).length>5000000)throw Error('Use a UTF-8 CSV under 5 MB.');
 text=text.replace(/^\uFEFF/,'');let rows=[],row=[],cell='',quoted=false,closed=false;
 const field=()=>{row.push(cell);cell='';closed=false;};
 const record=()=>{field();if(row.some(v=>v.trim()))rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){
   if(quoted){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}
   else if(!closed&&!cell.length)quoted=true;
   else throw Error('CSV quotes must surround an entire field.');
  }else if(!quoted&&c===delimiter)field();
  else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;record();}
  else if(closed){if(c!==' '&&c!=='\t')throw Error('Unexpected text after a quoted CSV field.');}
  else cell+=c;
 }
 if(quoted)throw Error('CSV has an unclosed quoted field.');record();return rows;
}
export function priceNumber(value){
 const raw=String(value??'').trim();
 return /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)?Number(raw):NaN;
}
export function priceCSV(text,ppy=252) {
 const rows=csvRows(text),header=rows.shift();if(!header||header[0].trim().toLowerCase()!=='date')throw Error('Use Date as the first column, then one price column per asset.');
 return validatePrices({columns:header.slice(1),dates:rows.map(r=>r[0].trim()),values:rows.map(r=>r.slice(1).map(priceNumber))},ppy);
}
export function csvCell(v){const s=String(v??''),safe=/^[\s]*[=+@-]/.test(s)&&typeof v!=='number'?"'"+s:s;return '"'+safe.replaceAll('"','""')+'"';}
export function csv(headers,rows){return [headers,...rows].map(row=>row.map(csvCell).join(',')).join('\n');}
export function transfer(weights,donor,receiver,amount){
 const w=normalize(weights);if(!Number.isInteger(donor)||!Number.isInteger(receiver)||donor===receiver||donor<0||receiver<0||donor>=w.length||receiver>=w.length||!Number.isFinite(amount)||amount<0||amount>w[donor]+1e-12)throw Error('Transfer no more than the source allocation between two different assets.');
 amount=Math.min(amount,w[donor]);w[donor]-=amount;w[receiver]+=amount;return w;
}

export function holdingAmount(value,comma=false){
 if(typeof value!=='string')throw Error('Enter a plain numeric holding amount.');
 let raw=value.trim();
 const invalid=()=>Error('Choose the correct decimal convention and use positive numeric amounts.');
 // A currency sign may be outside the number, but never embedded in its digits.
 if((raw.match(/[$£€₹]/g)||[]).length>1)throw invalid();
 raw=raw.replace(/^[$£€₹]\s*|\s*[$£€₹]$/,'').trim();
 if(/\s/.test(raw)){
  const spaced=comma?/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d+)?(?:[eE][+-]?\d+)?$/:/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
  if(!spaced.test(raw))throw invalid();
  raw=raw.replace(/[ \u00a0\u202f]/g,'');
 }
 const pattern=comma?/^(?:(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?|,\d+)(?:[eE][+-]?\d+)?$/:/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
 if(!pattern.test(raw))throw invalid();
 const result=Number(comma?raw.replaceAll('.','').replace(',','.'):raw.replaceAll(',',''));
 if(!Number.isFinite(result)||result<=0)throw Error('Enter a positive finite holding amount.');return result;
}

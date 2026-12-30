import {$,chart,esc,errorBox,metric,money,num,pct,table} from './ui.mjs';
import {normalizeHoldingSymbol,tickerOK} from './holdings.mjs';
import {state} from './state.mjs';
import {balance,canFill,maxPositions,paperBook,quoteStatus,startingCash,trade} from './paper-book.mjs';

const quotes=new Map(),histories=new Map(),filings=new Map();
const ranges={'1d':'1 day','1mo':'1 month','1y':'1 year'};
const fields={revenue:'Annual revenue',income:'Annual net income',dilutedEPS:'Annual diluted EPS',
 operatingCash:'Annual operating cash flow',cash:'Cash and equivalents',assets:'Total assets'};
let selected='',researchRange='1d',book=paperBook();

function timeLabel(seconds,zone,options){
 const date=new Date(seconds*1000);
 try{return new Intl.DateTimeFormat(undefined,{timeZone:zone,...options}).format(date);}
 catch{return new Intl.DateTimeFormat(undefined,options).format(date);}
}
const quoteDate=q=>timeLabel(q.time,q.zone,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const price=(value,currency)=>money(value,currency,Number.isFinite(value)&&Math.round(value*10000)%100!==0?4:2);
const signed=(value,formatter)=>Number.isFinite(value)&&value>0?'+'+formatter(value):formatter(value);
const compact=n=>new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2}).format(n);

async function marketData(path,params,signal){
 const response=await fetch('/api/'+path+'?'+new URLSearchParams(params),{
  signal:AbortSignal.any([signal,AbortSignal.timeout(17000)])
 });
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Error(data?.error||'Market data is temporarily unavailable. Try again.');
 return data;
}

function quoteView(q){
 const day=q.change===null?'—':signed(q.change,value=>pct(value,2));
 const delta=q.previousClose===null?'':signed(q.price-q.previousClose,value=>price(value,q.currency))+' · ';
 const spread=(low,high)=>low!==null&&high!==null?price(low,q.currency)+' – '+price(high,q.currency):'—';
 return '<div class="stock-quote-head"><div><div class="stock-label">'+esc([q.symbol,q.exchange,q.currency].filter(Boolean).join(' · '))+
  '</div><h2>'+esc(q.name)+'</h2></div><div class="stock-price"><strong>'+esc(price(q.price,q.currency))+
  '</strong> <span class="'+(q.change<0?'loss':'stock-positive')+'">'+esc(delta+day)+'</span></div></div>'+
  '<p class="stock-quote-meta">'+esc(quoteStatus(q))+' · Quote as of '+esc(quoteDate(q))+' · Yahoo Finance · May be delayed</p>'+
  '<div class="metrics stock-facts">'+metric('Previous close',price(q.previousClose,q.currency))+
  metric('Day range',spread(q.dayLow,q.dayHigh))+metric('52-week range',spread(q.yearLow,q.yearHigh))+
  metric('Session volume',q.volume===null?'—':compact(q.volume))+'</div>';
}

function financialView(data,symbol){
 const metrics=Object.entries(fields).flatMap(([key,title])=>{
  const fact=data?.financials?.[key];if(!fact)return [];
  const [currency]=fact.unit.split('/');
  const value=key==='dilutedEPS'?price(fact.value,currency):currency+' '+compact(fact.value);
  return [metric(title+' · '+fact.end,value)];
 });
 return (metrics.length?'<div class="metrics stock-facts">'+metrics.join('')+'</div><p class="muted">Reported figures from SEC filings. Each date is the end of the reported period.</p>':
  '<p class="muted">No standardized SEC figures are available here for this listing. Check the issuer’s financial reports for the full picture.</p>')+
  '<div class="inline-actions">'+(data?.cik?'<a class="btn quiet" href="https://www.sec.gov/edgar/browse/?CIK='+encodeURIComponent(data.cik)+'&amp;owner=exclude" target="_blank" rel="noopener noreferrer">SEC filings ↗</a>':'')+
  '<a class="btn quiet" href="https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/financials/" target="_blank" rel="noopener noreferrer">Financial statements ↗</a>'+
  '<a class="btn quiet" href="https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/news/" target="_blank" rel="noopener noreferrer">Company news ↗</a></div>';
}

export function render(route,root,{signal}){
 const paper=route==='paper';
 const tickers=(state.study?.data?.columns??[]).filter(tickerOK);
 root.innerHTML='<header class="page-head"><h1>'+ (paper?'Paper trading':'Stock research') +'</h1><p>'+
  (paper?'Practice buying and selling at the latest available regular-session quote with an imaginary $10,000.':
   'Look up a ticker to compare price trends, trading activity and reported company financials.')+'</p></header>'+
  (paper?'<section class="panel stock-account" aria-labelledby="practice-h"><h2 id="practice-h">Practice account</h2><div id="stock-balance"></div></section>':'')+
  '<section class="panel stock-toolbar"><form id="stock-search" class="stock-search"><label>Ticker symbol<input name="symbol" maxlength="30" placeholder="AAPL or RY.TO" autocapitalize="characters" autocomplete="off" spellcheck="false" required value="'+esc(selected)+'"></label>'+
  '<button type="submit"'+(paper?' class="quiet"':'')+'>Look up stock</button><button type="button" id="stock-refresh" class="quiet">Refresh quotes</button></form>'+
  (tickers.length?'<div class="stock-held"><span>Uploaded holdings</span>'+tickers.map(t=>'<button type="button" class="quiet" data-lookup="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div>':'')+
  '<p id="stock-status" class="status" role="status"></p></section>'+
  '<div class="stock-workbench'+(paper?' stock-paper':'')+'"><section class="panel stock-market" hidden aria-label="Stock quote and chart"><div id="stock-quote"></div>'+
  '<div class="stock-chart-title"><h3>Price trend</h3>'+(!paper?'<label>Chart range<select id="stock-range">'+Object.entries(ranges).map(([id,name])=>'<option value="'+id+'"'+(id===researchRange?' selected':'')+'>'+name+'</option>').join('')+'</select></label>':'')+'</div>'+
  '<div id="stock-chart"></div>'+(!paper?'<div class="inline-actions"><a class="btn quiet" href="#/portfolio/paper">Practice trading this stock</a></div>':'')+'</section>'+
  (paper?'<section class="panel stock-order" aria-labelledby="order-h"><h2 id="order-h">Practice order</h2><form id="stock-order"><label>Side<select name="side" aria-label="Side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label>'+
   '<label>Shares<input name="shares" type="number" min="1" max="1000000" step="1" value="1" required></label><p id="stock-estimate" class="muted"></p><button id="stock-place" type="submit">Place practice order</button></form>'+
   '<p id="stock-trade-status" class="status" role="status"></p><p class="muted">Whole shares of USD stocks and ETFs. Fills use the displayed quote and assume zero fees or slippage. All orders are simulated.</p></section>':'')+'</div>'+
  (paper?'<section class="panel"><h2>Open positions</h2><div id="stock-positions"></div></section><section class="panel"><h2>Trade history</h2><div id="stock-trades"></div>'+
   '<p class="muted">This practice account stays in this tab until you reload or close it. Up to '+maxPositions+' open positions.</p><button id="stock-reset" type="button" class="quiet">Reset practice account</button></section>':
   '<section class="panel stock-financials" hidden><h2>Company financials</h2><div id="stock-financials"></div><p class="muted">Use the company’s statements and your own research to put the price trend in context.</p></section>');

 const form=$('#stock-search',root),status=$('#stock-status',root),market=$('.stock-market',root),quoteBox=$('#stock-quote',root);
 const plot=$('#stock-chart',root),refresh=$('#stock-refresh',root),order=$('#stock-order',root),facts=$('.stock-financials',root);
 const failures=new Map(),pending=new Map();
 let plotted=null,plotKey='',lookingUp=false;
 const visibleRange=()=>paper?'1d':researchRange;

 function orderPreview(){
  if(!paper)return;
  const q=quotes.get(selected),shares=Number(order.elements.shares.value);
  const qty=book.positions.get(selected)?.shares??0;
  let message='Look up a stock to see its practice price.';
  if(q){
   if(q.currency!=='USD'||!['EQUITY','ETF'].includes(q.kind))message='This listing is available for research. Practice orders use USD stocks and ETFs.';
   else if(failures.has(selected))message='The last refresh failed. Refresh the quote before placing a practice order.';
   else if(!canFill(q))message=quoteStatus(q)+'. Practice fills resume when a recent regular-session quote is available.';
   else if(Number.isSafeInteger(shares)&&shares>0&&shares<=1000000){
    const amount=shares*(Math.round(q.price*10000)/10000);
    message=(order.elements.side.value==='buy'?'Estimated debit: ':'Estimated credit: ')+money(amount,'USD',2)+
     ' at '+price(q.price,'USD')+' per share · '+num(qty)+' shares held · Quote as of '+quoteDate(q);
   }else message='Enter a whole number of shares.';
  }
  $('#stock-estimate',root).textContent=message;
  $('#stock-place',root).disabled=lookingUp||failures.has(selected)||!canFill(q);
 }

 function account(){
  if(!paper)return;
  const value=balance(book,quotes),usd=n=>money(n,'USD',2),pl=n=>signed(n,usd);
  $('#stock-balance',root).innerHTML='<div class="metrics stock-facts">'+metric('Account value',usd(value.total))+
   metric('Available cash',usd(value.cash))+metric('Total gain / loss',pl(value.result))+
   metric('Total return',signed(value.result/startingCash,n=>pct(n,2)))+
   metric('Realized gain / loss',pl(value.realized))+metric('Unrealized gain / loss',pl(value.unrealized))+'</div>';
  $('#stock-positions',root).innerHTML=value.positions.length?
   table(['Ticker','Open gain / loss','Shares','Latest mark','Average cost','Market value','Quote time'],value.positions.map(row=>
    [row.symbol,pl(row.result),row.shares,price(row.price,'USD'),price(row.average,'USD'),usd(row.value),
     timeLabel(row.time,quotes.get(row.symbol)?.zone,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})]))+
    '<p class="muted">Account value uses the last available quote for each holding. A quote may be delayed, including when its market is closed.</p>':
   '<p class="muted">Your practice account has no open positions.</p>';
  orderPreview();
 }

 function trades(){
  if(!paper)return;
  $('#stock-trades',root).innerHTML=book.trades.length?
   table(['Time','Side','Ticker','Shares','Fill price','Order value'],book.trades.slice(0,50).map(fill=>
    [timeLabel(fill.time,undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}),
     fill.side==='buy'?'Buy':'Sell',fill.symbol,fill.shares,price(fill.price,'USD'),money(fill.value,'USD',2)]))+
   (book.trades.length>50?'<p class="muted">Showing the 50 most recent practice trades.</p>':''):
   '<p class="muted">Completed practice trades will appear here.</p>';
 }

 function draw(force=false){
  const q=quotes.get(selected);
  market.hidden=!q;
  if(!q)return;
  quoteBox.innerHTML=quoteView(q);
  const range=visibleRange(),key=selected+'|'+range,series=range==='1d'?q:histories.get(key);
  if(!force&&key===plotKey&&(series===plotted||plot.contains(document.activeElement)||$('.chart-controls:not([hidden])',plot)))return;
  plotKey=key;plotted=series;
  if(!series){plot.innerHTML='<p class="muted">Loading chart…</p>';return;}
  if(series.error){plot.textContent=series.error;return;}
  const points=series.points;
  if(!points?.length){plot.innerHTML='<p class="muted">No price observations are available for this range.</p>';return;}
  const values=points.map(([,value])=>value),change=values.at(-1)/values[0]-1;
  const dates=points.map(([time])=>timeLabel(time,series.zone,range==='1d'?{hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric',year:'2-digit'}));
  const label=change>0?'Up':change<0?'Down':'Flat';
  plot.innerHTML='<p class="stock-trend">'+label+' '+esc(signed(change,value=>pct(value,2)))+' over the displayed range · '+
   esc(range==='1d'?'Most recent regular session':'Daily prices')+' · '+esc(series.currency)+'</p>'+
   chart([{name:q.symbol+' price',values}],dates,{height:290});
 }

 function drawFacts(){
  if(paper)return;
  facts.hidden=!quotes.has(selected);
  if(facts.hidden)return;
  const data=filings.get(selected);
  const target=$('#stock-financials',root);
  target.innerHTML=data?financialView(data,selected):'<p class="muted">Loading financial statements…</p>';
  if(data?.error){
   const message=document.createElement('p');message.className='notice';message.textContent=data.error;target.prepend(message);
  }
 }

 async function chartHistory(){
  const symbol=selected,range=visibleRange(),key=symbol+'|'+range;
  if(!symbol||range==='1d'||!quotes.has(symbol))return;
  if(histories.has(key)&&!histories.get(key).error){draw(true);return;}
  try{histories.set(key,await marketData('stock',{symbol,range},signal));}
  catch(error){if(!signal.aborted)histories.set(key,{error:error.message});}
  if(!signal.aborted&&selected===symbol&&visibleRange()===range)draw(true);
 }

 async function companyFacts(){
  const symbol=selected;
  if(paper||!quotes.has(symbol))return;
  if(filings.has(symbol)&&!filings.get(symbol).error){drawFacts();return;}
  if(!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)){filings.set(symbol,{financials:null});drawFacts();return;}
  try{filings.set(symbol,await marketData('stock-financials',{symbol},signal));}
  catch(error){if(!signal.aborted)filings.set(symbol,{error:error.message});}
  if(!signal.aborted&&selected===symbol)drawFacts();
 }

 function quote(symbol,range){
  const key=symbol+'|'+range;
  if(pending.has(key))return pending.get(key);
  const task=marketData('stock',{symbol,range},signal).then(data=>{
   const previous=quotes.get(symbol);
   if(!previous||data.time>=previous.time)quotes.set(symbol,{...data,
    points:range==='1d'?data.points:previous?.points||[]});
   failures.delete(symbol);
  }).catch(error=>{
   if(!signal.aborted)failures.set(symbol,error.message);
  }).finally(()=>pending.delete(key));
  pending.set(key,task);
  return task;
 }

 async function update({manual=false,search=false}={}){
  const symbol=selected;
  const symbols=Array.from(new Set([symbol,...(paper?book.positions.keys():[])])).filter(Boolean);
  if(!symbols.length||signal.aborted)return;
  if(manual||search){refresh.disabled=true;status.className='status';status.textContent='Checking quotes…';}
  await Promise.all(symbols.map(ticker=>quote(ticker,ticker===symbol?'1d':'quote')));
  if(signal.aborted||selected!==symbol)return;
  refresh.disabled=false;
  const fault=failures.get(symbol);
  if(fault)errorBox(status,Error(fault+(quotes.has(symbol)?' Showing the last available quote.':'')));
  else{
   status.className='status';
   const otherFailures=symbols.filter(ticker=>failures.has(ticker));
   status.textContent=otherFailures.length?'Could not refresh '+otherFailures.join(', ')+'. Showing the last available marks.':
    paper?'Quotes refresh about every 30 seconds while this view is visible.':'The displayed quote refreshes about every 30 seconds while this view is visible.';
  }
  draw(search);drawFacts();account();
 }

 function lookup(value){
  const symbol=normalizeHoldingSymbol(value);
  if(!tickerOK(symbol)){
   errorBox(status,Error('Enter a stock ticker such as AAPL, RY.TO or VOD.L.'));return;
  }
  selected=symbol;form.elements.symbol.value=symbol;
  if(facts)facts.hidden=true;
  lookingUp=true;draw(true);orderPreview();
  if(paper){const message=$('#stock-trade-status',root);message.className='status';message.textContent='';}
  update({search:true}).then(()=>{
   if(signal.aborted||selected!==symbol)return;
   lookingUp=false;orderPreview();drawFacts();chartHistory();companyFacts();
  });
 }
 form.onsubmit=event=>{event.preventDefault();lookup(form.elements.symbol.value);};
 root.querySelectorAll('[data-lookup]').forEach(button=>{button.onclick=()=>lookup(button.dataset.lookup);});
 refresh.onclick=async()=>{
  await update({manual:true});if(!signal.aborted){chartHistory();companyFacts();}
 };
 refresh.disabled=!selected;
 if(!paper){
  $('#stock-range',root).onchange=event=>{researchRange=event.target.value;draw(true);chartHistory();};
 }else{
  const message=$('#stock-trade-status',root);
  order.oninput=orderPreview;
  order.onsubmit=event=>{
   event.preventDefault();
   if(lookingUp||failures.has(selected))return;
   try{
    const fill=trade(book,order.elements.side.value,quotes.get(selected),Number(order.elements.shares.value));
    message.className='status';message.textContent=(fill.side==='buy'?'Bought ':'Sold ')+num(fill.shares)+' '+fill.symbol+' at '+price(fill.price,'USD')+' per share in practice.';
    account();trades();
   }catch(error){errorBox(message,error);}
  };
  $('#stock-reset',root).onclick=()=>{
   if(!book.trades.length||!window.confirm('Reset the practice account to $10,000 and clear its trade history?'))return;
   book=paperBook();message.className='status';message.textContent='Practice account reset.';account();trades();
  };
  account();trades();
 }
 if(selected)lookup(selected);
 const tick=()=>{if(document.visibilityState==='visible'&&selected&&!lookingUp)update();};
 const timer=setInterval(tick,30000);
 document.addEventListener('visibilitychange',tick,{signal});
 return ()=>clearInterval(timer);
}

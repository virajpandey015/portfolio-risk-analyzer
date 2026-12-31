import {keep,state} from './state.mjs';
import {$,esc,pct,money,table,download,errorBox} from './ui.mjs';
import {csv,normalize,currencies,maxAssets} from './engine.mjs';
import {decodeTable,detectHoldings,readHoldings,reviewHoldings,basisForHeader,inferCurrency,inferDecimalComma,obviousNonHolding,cashSymbol,holdingsJSON,prepareHoldingsText,pricesForReviewedHoldings,amountCurrencyColumn} from './holdings.mjs';

const bases=['Position value','Allocation weight','Shares / units'];
const option=(value,selected,label=value)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(label)+'</option>';
export function mountHoldings(root,{fetchMarket,begin,signal,supersedeImports}){
 const d=state.holdingsImport??={text:'',draftText:'',source:'Pasted holdings',config:null,rows:null,basis:'Position value',comma:false,currency:'USD',years:3};
 let revision=0,request=null,busy=false,upload=0,current=null,workbook=null,customData=d.customData??null,customTicket=0;
 root.innerHTML='<details id="holdings-source-picker" class="source-picker" open><summary>Choose or replace holdings data</summary><div class="import-sources"><div class="import-source"><label class="holdings-drop" id="holdings-drop" for="holdings-file"><span class="upload-icon" aria-hidden="true">↑</span><strong>Drop a holdings file here</strong><span>or browse your files</span><small>CSV, TSV, TXT, Excel (.xlsx) or JSON</small><input type="file" id="holdings-file" aria-label="Holdings file" accept=".csv,.tsv,.txt,.xlsx,.json"></label></div><div class="import-source paste-source"><label for="holdings-paste">Paste a holdings table</label><textarea aria-label="Paste holdings table" id="holdings-paste" maxlength="5000000" placeholder="Symbol,Market Value\nSPY,6000\nIEF,4000">'+esc(d.draftText)+'</textarea><button class="quiet" id="preview-holdings">Review pasted holdings</button></div></div><div class="import-support"><span>Works with exported positions from brokers, investing apps and spreadsheets.</span><button id="holdings-template" type="button" class="text-button">Download an example CSV</button></div></details><div id="holdings-sheets" hidden></div><p id="holdings-source" class="status" role="status"></p><div id="holdings-preview"></div><p id="holdings-status" class="status" role="status"></p>';
 const preview=$('#holdings-preview',root),status=$('#holdings-status',root),paste=$('#holdings-paste',root),fileInput=$('#holdings-file',root),sheets=$('#holdings-sheets',root),picker=$('#holdings-source-picker',root);
 function stage(reviewing){document.querySelector('#app').dataset.importStage=reviewing?'review':'upload';picker.querySelector('summary').textContent=reviewing?'Change holdings file or pasted table':'Choose a file or paste holdings';const step=document.querySelector('#import-guide [data-step="'+(reviewing?'review':'upload')+'"]');document.querySelectorAll('#import-guide [data-step]').forEach(item=>item.removeAttribute('aria-current'));step?.setAttribute('aria-current','step');}
 stage(false);
 function changed(){revision++;customTicket++;customData=d.customData=null;const customInput=$('#own-prices-file',root);if(customInput)customInput.value='';const customStatus=$('#own-prices-status',root);if(customStatus)customStatus.textContent='';supersedeImports?.();request?.abort();request=null;busy=false;const confirm=$('#common-currency',root);if(confirm)confirm.checked=false;status.textContent='';status.className='status';validate();}
 function validate(){
  if(!$('#review-summary',root))return;
  current=reviewHoldings(d.rows||[],{comma:d.comma,basis:d.basis,currency:d.currency});
  if(d.symbol===d.amount)current.issues.unshift({row:'—',problem:'Choose different columns for symbols and amounts.'});
  if(d.basis==='Position value'&&[d.symbol,d.amount].includes(d.currencyColumn))current.issues.unshift({row:'—',problem:'Choose a different column for amount currency.'});
  if(d.unreviewedFile)current.issues.unshift({row:'—',problem:'The selected file has not been reviewed. Load a valid file, or preview the pasted table again.'});
  if(d.draftText!==d.text)current.issues.unshift({row:'—',problem:'The pasted text changed. Preview it again before applying this table.'});
  const valid=!current.issues.length;
  const validation=$('#holdings-validation-status',root);validation.textContent=valid?current.holdings.length+' asset'+(current.holdings.length===1?'':'s')+' ready to review.':current.issues.length+' issues need attention before importing.';validation.classList.toggle('visually-hidden',valid);
  const total=current.holdings.reduce((n,r)=>n+r.amount,0);
  const amounts=current.holdings.map((r,i)=>[r.symbol,d.basis==='Position value'?money(r.amount,d.currency,2):r.amount.toLocaleString(undefined,{maximumSignificantDigits:12}),...(current.weights?[pct(current.weights[i],2)]:[])]);
  $('#review-summary',root).innerHTML='<p class="review-count">'+current.excluded+' excluded rows · '+current.combined+' repeated-symbol rows combined.</p>'+(valid?'<h3>Ready to apply · '+current.holdings.length+' asset'+(current.holdings.length===1?'':'s')+'</h3>'+(d.basis==='Position value'?'<p class="review-total">Reviewed positions <strong>'+esc(money(total,d.currency,2))+'</strong></p>':'')+table(['Symbol',d.basis,...(current.weights?['Starting allocation']:[])],amounts)+(current.weights?'':'<p class="muted">Share counts are combined. Weights and starting value are calculated from the latest shared price date after loading prices.</p>'):'<h3>Fix or exclude these rows</h3>'+table(['Table row','Problem'],current.issues.map(i=>[i.row,i.problem])))+(valid&&current.holdings.some(r=>r.symbol===cashSymbol)?'<p class="notice">Uninvested cash is included at a constant value with no modeled interest.</p>':'')+'<p class="muted">Review all positions. Excluded rows are outside this risk analysis; duplicate tickers are combined.</p>';
  $('#common-currency',root).disabled=!valid||busy;
  const apply=$('#apply-holdings',root);apply.disabled=!valid||busy||!$('#common-currency',root).checked;apply.textContent=busy?'Loading price history…':'Analyze portfolio risk';$('#cancel-holdings-fetch',root).hidden=!busy;
  $('#clean-holdings',root).disabled=!valid||busy;$('#own-prices-template',root).disabled=!valid;$('#apply-own-prices',root).disabled=!valid||busy||!customData||!$('#common-currency',root).checked;
  const exclude=$('#exclude-summary-rows',root);exclude.hidden=!(d.rows||[]).some(r=>r.include&&obviousNonHolding(r.symbol,r.amount));
  if(current.issues.some(issue=>Number.isInteger(issue.row)))$('#holding-row-editor',root).open=true;
 }
 function drawRows(){
  const body=$('#review-rows',root);body.innerHTML='<div class="table-wrap review-edit-table"><table><thead><tr><th scope="col">Include</th><th scope="col">Row</th><th scope="col">Ticker / cash label</th><th scope="col">Amount</th>'+(d.currencyColumn>=0?'<th scope="col">Amount currency</th>':'')+'</tr></thead><tbody>'+(d.rows||[]).map((r,i)=>'<tr><td><input aria-label="Include holding row '+(i+1)+'" type="checkbox" data-include="'+i+'"'+(r.include?' checked':'')+'></td><td>'+r.row+'</td><td><input aria-label="Holding symbol '+(i+1)+'" data-symbol="'+i+'" value="'+esc(r.symbol)+'"></td><td><input aria-label="Holding amount '+(i+1)+'" data-amount="'+i+'" value="'+esc(r.amount)+'"></td>'+ (d.currencyColumn>=0?'<td><input aria-label="Holding currency '+(i+1)+'" data-currency="'+i+'" value="'+esc(r.amountCurrency)+'"></td>':'')+'</tr>').join('')+'</tbody></table></div>';
  body.oninput=e=>{const input=e.target;if(input.dataset.include!==undefined)d.rows[Number(input.dataset.include)].include=input.checked;else if(input.dataset.symbol!==undefined)d.rows[Number(input.dataset.symbol)].symbol=input.value;else if(input.dataset.amount!==undefined)d.rows[Number(input.dataset.amount)].amount=input.value;else if(input.dataset.currency!==undefined)d.rows[Number(input.dataset.currency)].amountCurrency=input.value;else return;changed();};
  validate();
 }
 function map(reset=false,guess=false){
  try{
   const parsed=readHoldings(d.text,d.config);d.symbol=reset?parsed.symbol:(d.symbol??parsed.symbol);d.amount=reset?parsed.amount:(d.amount??parsed.amount);
   if(d.symbol>=parsed.names.length)d.symbol=parsed.symbol;if(d.amount>=parsed.names.length)d.amount=parsed.amount;
   if(reset||d.currencyColumn==null||d.currencyColumn>=parsed.names.length)d.currencyColumn=amountCurrencyColumn(parsed.names,d.amount);
   const colOptions=selected=>parsed.names.map((h,i)=>option(i,selected,h)).join('');
   preview.innerHTML='<section class="holdings-review"><div class="review-heading"><h2 tabindex="-1">Review your positions</h2><p>Check the amount type, currency and normalized holdings. Edit rows or the column mapping if anything looks wrong.</p><p class="mapping-caption">Using <strong>'+esc(parsed.names[d.symbol])+' &amp; '+esc(parsed.names[d.amount])+(d.currencyColumn>=0?' &amp; '+esc(parsed.names[d.currencyColumn]):'')+'</strong>.</p></div><div class="grid review-options"><label>Amount means<select id="amount-basis" aria-label="Amount means">'+bases.map(value=>option(value,d.basis)).join('')+'</select></label><label>Common currency label<select id="holdings-currency" aria-label="Common currency label">'+currencies.map(value=>option(value,d.currency)).join('')+'</select></label><label>History to use<select id="history-years">'+[1,3,5].map(n=>option(n,d.years??3,'Last '+n+' year'+(n===1?'':'s'))).join('')+'</select></label></div><details id="holdings-mapping" class="mapping"'+(!parsed.recognized?' open':'')+'><summary>Column mapping and number format</summary><div class="grid"><label>Column names are on table row (0 for no header)<input id="header-row" type="number" min="0" max="50" value="'+d.config.header+'"></label><label>Column separator<select id="holdings-delimiter" aria-label="Column separator">'+[[',','Comma'],[';','Semicolon'],['\t','Tab']].map(([value,label])=>option(value,d.config.delimiter,label)).join('')+'</select></label><label>Symbol column<select id="symbol-col" aria-label="Symbol column">'+colOptions(d.symbol)+'</select></label><label>Amount column<select id="amount-col" aria-label="Amount column">'+colOptions(d.amount)+'</select></label><label>Amount currency column<select id="currency-col" aria-label="Amount currency column">'+option(-1,d.currencyColumn,'No currency column')+colOptions(d.currencyColumn)+'</select></label></div><label class="check"><input id="decimal-comma" type="checkbox"'+(d.comma?' checked':'')+'>Amounts use a decimal comma (example: 1.234,56)</label><p class="muted">Changing the header, separator or mapped columns resets row edits. Select the amount currency column if position values have currency codes. Review exchange suffixes for international listings.</p></details><details class="row-editor" id="holding-row-editor"><summary>Edit individual rows</summary><div id="review-rows"></div><div class="inline-actions review-edit-actions"><button type="button" id="exclude-summary-rows" class="quiet" hidden>Exclude detected summary rows</button><button type="button" id="reset-holdings" class="quiet">Reset table edits</button><button type="button" id="clean-holdings" class="quiet">Download cleaned holdings CSV</button></div></details><p id="holdings-validation-status" class="status" role="status"></p><div id="review-summary"></div><div class="import-confirm"><label class="check"><input id="common-currency" type="checkbox">I reviewed these positions and confirmed their amounts use one common currency.</label><button id="apply-holdings" disabled>Analyze portfolio risk</button><button id="cancel-holdings-fetch" type="button" class="quiet" hidden>Cancel price loading</button><p class="muted">Only tickers and the date range are sent to fetch adjusted prices. '+(keep.study?'Your percentages, total value and prices are saved to your account. The file itself is not.':'Amounts, files and the risk calculation stay in your browser.')+'</p><details id="own-price-history" class="own-price-history"><summary>Use my own daily price history</summary><p class="muted">For a security the price provider cannot find, use a table of daily adjusted prices in the confirmed common currency. Include Date (YYYY-MM-DD) and one column for every reviewed security. Use decimal points in numeric prices; cash is added automatically.</p><button type="button" id="own-prices-template" class="quiet">Download matching price columns</button><label>Daily prices for reviewed holdings<input type="file" id="own-prices-file" accept=".csv,.tsv,.txt"></label><p id="own-prices-status" role="status" class="status"></p><button type="button" id="apply-own-prices" class="quiet" disabled>Analyze with supplied prices</button></details></div></section>';
   function rebuildRows(guessBasis=false){
    $('.mapping-caption strong',root).textContent=[parsed.names[d.symbol],parsed.names[d.amount],...(d.currencyColumn>=0?[parsed.names[d.currencyColumn]]:[])].join(' & ');
    d.rows=parsed.body.map((row,i)=>({row:d.config.header+i+1,symbol:row[d.symbol]||'',amount:row[d.amount]||'',amountCurrency:row[d.currencyColumn]||'',include:true}));
    if(guessBasis){d.basis=basisForHeader(parsed.names[d.amount])||parsed.basis;d.currency=inferCurrency(parsed.names[d.amount],d.basis==='Position value'?d.rows:[])||'USD';d.comma=inferDecimalComma(d.rows);$('#amount-basis',root).value=d.basis;$('#holdings-currency',root).value=d.currency;$('#decimal-comma',root).checked=d.comma;}
    drawRows();
   }
   if(reset||!d.rows)rebuildRows(guess);else drawRows();
   $('#symbol-col',root).onchange=e=>{d.symbol=Number(e.target.value);rebuildRows();changed();};
   $('#amount-col',root).onchange=e=>{d.amount=Number(e.target.value);d.currencyColumn=amountCurrencyColumn(parsed.names,d.amount);$('#currency-col',root).value=d.currencyColumn;rebuildRows(true);changed();};
   $('#currency-col',root).onchange=e=>{d.currencyColumn=Number(e.target.value);rebuildRows();if(d.basis==='Position value'){d.currency=inferCurrency(parsed.names[d.amount],d.rows)||d.currency;$('#holdings-currency',root).value=d.currency;}changed();};
   $('#header-row',root).onchange=e=>{if(e.target.value==='')return;d.config.header=Number(e.target.value);d.rows=null;changed();map(true,true);};
   $('#holdings-delimiter',root).onchange=e=>{d.config.delimiter=e.target.value;d.rows=null;changed();map(true,true);};
   $('#amount-basis',root).onchange=e=>{d.basis=e.target.value;changed();};
   $('#holdings-currency',root).onchange=e=>{d.currency=e.target.value;changed();};
   $('#history-years',root).onchange=e=>{d.years=Number(e.target.value);changed();};
   $('#decimal-comma',root).onchange=e=>{d.comma=e.target.checked;changed();};
   $('#common-currency',root).onchange=validate;
   $('#reset-holdings',root).onclick=()=>{rebuildRows();changed();};
   $('#exclude-summary-rows',root).onclick=()=>{d.rows.forEach(row=>{if(obviousNonHolding(row.symbol,row.amount))row.include=false;});drawRows();changed();};
   $('#clean-holdings',root).onclick=()=>{validate();if(!current.issues.length)download('cleaned_holdings.csv',csv(['Symbol',d.basis+' ('+d.currency+')'],current.holdings.map(r=>[r.symbol==='CASH'?'NASDAQ:CASH':r.symbol,r.amount])),'text/csv');};
   function reviewed(){return {holdings:current.holdings.map(r=>({...r})),excluded:current.excluded,basis:d.basis,currency:d.currency,years:d.years??3};}
   function complete(snapshot,data,sourceKind){
    const symbols=snapshot.holdings.map(r=>r.symbol),values=snapshot.holdings.map((r,i)=>r.amount*(snapshot.basis==='Shares / units'?data.values.at(-1)[i]:1)),total=values.reduce((a,b)=>a+b,0);
    if(!Number.isFinite(total)||total<=0||total>1e12)throw Error('Holdings total is outside the supported range. Check amounts and the latest shared prices.');
    const source='Imported '+snapshot.basis.toLowerCase()+' · '+sourceKind+(snapshot.excluded?' · '+snapshot.excluded+' excluded row'+(snapshot.excluded===1?'':'s'):'')+(symbols.includes(cashSymbol)?' · cash modeled at constant value':'')+(data.unverifiedCurrencies?.length?' · currency confirmed by user for '+data.unverifiedCurrencies.length+' unreported quote(s)':'');
    begin(data,source,normalize(values),snapshot.basis==='Allocation weight'?10000:Math.max(1,total),snapshot.currency);
   }
   $('#own-prices-template',root).onclick=()=>{validate();if(!current.issues.length)download('price_columns.csv',csv(['Date',...current.holdings.filter(row=>row.symbol!==cashSymbol).map(row=>row.symbol)],[]),'text/csv');};
   function showCustomPrices(){
    const customStatus=$('#own-prices-status',root);
    customStatus.className='status';customStatus.textContent=customData.dates.length+' shared price dates · '+customData.dates[0]+' to '+customData.dates.at(-1)+'. Ready to analyze.';
   }
   if(customData){$('#own-price-history',root).open=true;showCustomPrices();}
   $('#own-prices-file',root).onchange=async e=>{
    const file=e.target.files[0],ticket=++customTicket,version=revision,customStatus=$('#own-prices-status',root);
    customData=d.customData=null;request?.abort();request=null;busy=false;supersedeImports?.();validate();
    if(!file)return;
    try{
     if(current.issues.length)throw Error('Review the holdings table before supplying price data.');
     if(file.size>5000000)throw Error('Use a daily price table under 5 MB.');
     const symbols=current.holdings.map(row=>row.symbol),text=decodeTable(await file.arrayBuffer());
     if(signal?.aborted||ticket!==customTicket||version!==revision)return;
     customData=d.customData=pricesForReviewedHoldings(text,symbols);showCustomPrices();validate();
    }catch(error){if(!signal?.aborted&&ticket===customTicket){customData=d.customData=null;errorBox(customStatus,error);validate();}}
   };
   $('#apply-own-prices',root).onclick=()=>{validate();if(!current.issues.length&&customData&&$('#common-currency',root).checked&&!busy)try{complete(reviewed(),customData,'user-supplied daily prices');}catch(error){errorBox($('#own-prices-status',root),error);}};
   $('#cancel-holdings-fetch',root).onclick=()=>{
    request?.abort();request=null;busy=false;supersedeImports?.();status.className='status';status.textContent='Price loading canceled. Your reviewed holdings are ready to try again.';validate();$('#apply-holdings',root).focus();
   };
   $('#apply-holdings',root).onclick=async()=>{
    validate();if(current.issues.length||!$('#common-currency',root).checked||busy)return;
    const version=revision,snapshot=reviewed(),controller=new AbortController();request=controller;busy=true;validate();status.textContent='Loading the reviewed holdings…';
    try{
     const symbols=snapshot.holdings.map(r=>r.symbol),end=new Date().toISOString().slice(0,10),start=new Date(Date.now()-snapshot.years*365*864e5).toISOString().slice(0,10);
     const data=await fetchMarket(symbols,start,end,{signal:controller.signal,autoCalendar:true,commonCurrency:snapshot.currency,includeCash:true,progress:(done,total)=>{if(request===controller&&!controller.signal.aborted&&revision===version){status.textContent='Loaded history for '+done+' of '+total+' priced holdings…';$('#apply-holdings',root).textContent='Loading prices · '+done+' of '+total;}}});
     if(signal?.aborted||controller.signal.aborted||revision!==version)return;
     complete(snapshot,data,'adjusted historical prices');
    }catch(error){if(!signal?.aborted&&!controller.signal.aborted){errorBox(status,Error(error.message+' Review the affected ticker or supply your own comparable daily prices above.'));if(/No adjusted prices|No daily prices|currencies do not match|provider|Could not retrieve/.test(error.message))$('#own-price-history',root).open=true;}}finally{if(request===controller&&!signal?.aborted){request=null;busy=false;validate();}}
   };
   validate();
  }catch(error){preview.innerHTML='<p class="error">'+esc(error.message)+'</p><label>Column names are on table row (0 for no header)<input id="retry-header" type="number" min="0" max="50" value="'+d.config.header+'"></label><label>Column separator<select id="retry-delimiter">'+[[',','Comma'],[';','Semicolon'],['\t','Tab']].map(([v,label])=>option(v,d.config.delimiter,label)).join('')+'</select></label><div class="inline-actions"><button id="retry-holdings" class="quiet">Detect header and separator again</button><button id="retry-mapping" class="quiet">Apply mapping</button></div>';$('#retry-holdings',root).onclick=()=>{d.config=detectHoldings(d.text);map(true,true);if($('#review-summary',root)){picker.open=false;stage(true);}};$('#retry-mapping',root).onclick=()=>{d.config={header:Number($('#retry-header',root).value),delimiter:$('#retry-delimiter',root).value};map(true,true);if($('#review-summary',root)){picker.open=false;stage(true);}};}
 }
 function load(text,source){changed();d.unreviewedFile=false;text=prepareHoldingsText(text);d.text=text;d.draftText=text;d.source=source;d.config=detectHoldings(text);d.rows=null;d.symbol=null;d.amount=null;paste.value=text;$('#holdings-source',root).textContent=source;status.textContent='';status.className='status';map(true,true);if($('#review-summary',root)){picker.open=false;stage(true);$('#holdings-preview h2',root)?.focus({preventScroll:true});$('#holdings-preview',root).scrollIntoView({block:'nearest'});}}
 function clearWorkbook(){workbook=null;sheets.hidden=true;sheets.replaceChildren();}
 async function loadSheet(index,ticket,filename){
  d.unreviewedFile=true;changed();status.textContent='Reading worksheet…';
  try{const text=await workbook.table(index);if(ticket!==upload||signal?.aborted)return;load(text,'Uploaded holdings · '+filename+' · '+workbook.sheets[index]);}
  catch(error){if(!signal?.aborted&&ticket===upload)errorBox(status,error);}
 }
 async function loadFile(file){
  if(!file)return;
  const ticket=++upload;clearWorkbook();d.unreviewedFile=true;changed();status.textContent='Reading '+file.name+'…';
  try{
   const excel=/\.xlsx$/i.test(file.name);if(!excel&&!/\.(csv|tsv|txt|json)$/i.test(file.name))throw Error('Use a CSV, TSV, TXT, JSON or .xlsx holdings export. For PDFs, screenshots and older spreadsheets, export or paste the positions table.');
   if(file.size>(excel?8:5)*1024*1024)throw Error('Use a CSV under 5 MB or Excel workbook under 8 MB.');
   const buffer=await file.arrayBuffer();if(ticket!==upload||signal?.aborted)return;
   if(excel){const {openWorkbook}=await import('./xlsx-grid.mjs');const book=await openWorkbook(buffer);if(ticket!==upload||signal?.aborted)return;workbook=book;
    const preferred=book.sheets.findIndex(name=>/holdings|positions|portfolio|investments/i.test(name)),index=preferred<0?0:preferred;
    sheets.innerHTML='<label>Holdings worksheet<select id="holdings-sheet">'+book.sheets.map((name,i)=>option(i,index,name)).join('')+'</select></label>';sheets.hidden=false;
    $('#holdings-sheet',root).onchange=e=>loadSheet(Number(e.target.value),++upload,file.name);await loadSheet(index,ticket,file.name);
   }else {const text=decodeTable(buffer);load(/\.json$/i.test(file.name)?holdingsJSON(text):text,'Uploaded holdings · '+file.name);}
  }catch(error){if(!signal?.aborted&&ticket===upload)errorBox(status,error);}
 }
 $('#holdings-template',root).onclick=()=>download('holdings_template.csv','Symbol,Market Value\nSPY,6000\nIEF,3000\nGLD,1000\n','text/csv');
 fileInput.onchange=e=>loadFile(e.target.files[0]);
 const drop=$('#holdings-drop',root);
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag-over');};
 drop.ondragleave=()=>drop.classList.remove('drag-over');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag-over');if(e.dataTransfer.files.length!==1){errorBox(status,Error('Choose one holdings export at a time.'));return;}loadFile(e.dataTransfer.files[0]);};
 paste.oninput=e=>{upload++;clearWorkbook();d.draftText=e.target.value;changed();};
 $('#preview-holdings',root).onclick=()=>{try{upload++;clearWorkbook();load(paste.value,'Pasted holdings');}catch(error){errorBox(status,error);}};
 if(d.text){$('#holdings-source',root).textContent=d.source+' · restored in this tab';map();if($('#review-summary',root)&&!d.unreviewedFile&&d.draftText===d.text){picker.open=false;stage(true);}}
 return ()=>{upload++;request?.abort();};
}

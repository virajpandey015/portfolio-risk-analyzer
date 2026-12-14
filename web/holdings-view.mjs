import {state} from './state.mjs';
import {$,esc,pct,num,table,download,errorBox} from './ui.mjs';
import {csv,normalize} from './engine.mjs';
import {decodeHoldings,detectHoldings,readHoldings,reviewHoldings} from './holdings.mjs';
export function mountHoldings(root,{fetchMarket,begin,signal}){
 const d=state.holdingsImport??={text:'',draftText:'',source:'Pasted holdings',config:null,rows:null,basis:'Position value',comma:false,currency:'USD'};
 let revision=0,request=null,busy=false,upload=0,current=null;
 root.innerHTML='<div class="inline-actions"><button id="holdings-template" class="quiet">Download holdings template</button></div><label>Holdings CSV<input type="file" id="holdings-file" accept=".csv,.tsv,.txt"></label><label>Or paste CSV<textarea id="holdings-paste" maxlength="5000000" placeholder="Symbol,Value\nSPY,6000\nIEF,4000">'+esc(d.draftText)+'</textarea></label><button class="quiet" id="preview-holdings">Preview pasted holdings</button><p id="holdings-source" class="status"></p><div id="holdings-preview"></div><p id="holdings-status" role="status"></p>';
 const preview=$('#holdings-preview',root),status=$('#holdings-status',root);
 function changed(){revision++;request?.abort();request=null;busy=false;const confirm=$('#common-currency',root);if(confirm)confirm.checked=false;status.textContent='';status.className='status';validate();}
 function inputRows(){return d.rows||[];}
 function validate(){
  if(!$('#review-summary',root))return;
  current=reviewHoldings(inputRows(),{comma:d.comma,basis:d.basis});
  if(d.symbol===d.amount)current.issues.unshift({row:'—',problem:'Choose different columns for symbols and amounts.'});
  if(d.unreviewedFile)current.issues.unshift({row:'—',problem:'The selected file has not been reviewed. Load a valid file, or preview the pasted table again.'});
  if(d.draftText!==d.text)current.issues.unshift({row:'—',problem:'The pasted text changed. Preview it again before applying this table.'});
  const valid=!current.issues.length;$('#holdings-validation-status',root).textContent=valid?current.holdings.length+' assets ready to review.':current.issues.length+' issues need attention before importing.';
  $('#review-summary',root).innerHTML='<p>'+current.excluded+' excluded rows · '+current.combined+' repeated-symbol rows combined.</p>'+(valid?'<h3>Ready to apply · '+current.holdings.length+' assets</h3>'+table(['Symbol',d.basis,...(current.weights?['Starting allocation']:[])],current.holdings.map((r,i)=>[r.symbol,r.amount.toLocaleString(undefined,{maximumSignificantDigits:12}),...(current.weights?[pct(current.weights[i],2)]:[])]))+(current.weights?'':'<p class="muted">Share counts are combined. Weights and starting value are calculated from the latest shared price date after loading prices.</p>'):'<h3>Fix or exclude these rows</h3>'+table(['Table row','Problem'],current.issues.map(i=>[i.row,i.problem])))+'<p class="muted">Cash, totals and unsupported positions must be excluded deliberately. Repeated symbols are combined, never silently discarded. Original file contents stay unchanged.</p>';
  $('#common-currency',root).disabled=!valid||busy;
  $('#apply-holdings',root).disabled=!valid||busy||!$('#common-currency',root).checked;
  $('#clean-holdings',root).disabled=!valid||busy;
 }
 function drawRows(){
  const body=$('#review-rows',root);body.innerHTML='<div class="table-wrap"><table><thead><tr><th scope="col">Include</th><th scope="col">Table row</th><th scope="col">Symbol (editable)</th><th scope="col">Amount (editable)</th></tr></thead><tbody>'+inputRows().map((r,i)=>'<tr><td><input aria-label="Include holding row '+(i+1)+'" type="checkbox" data-include="'+i+'"'+(r.include?' checked':'')+'></td><td>'+r.row+'</td><td><input aria-label="Holding symbol '+(i+1)+'" data-symbol="'+i+'" value="'+esc(r.symbol)+'"></td><td><input aria-label="Holding amount '+(i+1)+'" data-amount="'+i+'" value="'+esc(r.amount)+'"></td></tr>').join('')+'</tbody></table></div>';
  body.oninput=e=>{const input=e.target;if(input.dataset.include!==undefined)d.rows[Number(input.dataset.include)].include=input.checked;else if(input.dataset.symbol!==undefined)d.rows[Number(input.dataset.symbol)].symbol=input.value;else if(input.dataset.amount!==undefined)d.rows[Number(input.dataset.amount)].amount=input.value;else return;changed();};
  validate();
 }
 function map(reset=false){
  try{
   const parsed=readHoldings(d.text,d.config);d.symbol=reset?parsed.symbol:(d.symbol??parsed.symbol);d.amount=reset?parsed.amount:(d.amount??parsed.amount);
   if(d.symbol>=parsed.names.length)d.symbol=parsed.symbol;if(d.amount>=parsed.names.length)d.amount=parsed.amount;
   preview.innerHTML='<div class="grid"><label>Column names are on table row<input id="header-row" type="number" min="1" max="50" value="'+d.config.header+'"></label><label>Column separator<select id="holdings-delimiter" aria-label="Column separator">'+[[',','Comma'],[';','Semicolon'],['\t','Tab']].map(([value,label])=>'<option value="'+esc(value)+'"'+(d.config.delimiter===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label></div><div class="grid"><label>Symbol column<select id="symbol-col" aria-label="Symbol column">'+parsed.names.map((h,i)=>'<option value="'+i+'"'+(i===d.symbol?' selected':'')+'>'+esc(h)+'</option>').join('')+'</select></label><label>Amount column<select id="amount-col" aria-label="Amount column">'+parsed.names.map((h,i)=>'<option value="'+i+'"'+(i===d.amount?' selected':'')+'>'+esc(h)+'</option>').join('')+'</select></label><label>Amount means<select id="amount-basis" aria-label="Amount means">'+['Position value','Allocation weight','Shares / units'].map(v=>'<option'+(v===d.basis?' selected':'')+'>'+v+'</option>').join('')+'</select></label><label>Common currency label<select id="holdings-currency" aria-label="Common currency label">'+['USD','EUR','GBP','INR','Units'].map(v=>'<option'+(v===d.currency?' selected':'')+'>'+v+'</option>').join('')+'</select></label></div><label class="check"><input id="decimal-comma" type="checkbox"'+(d.comma?' checked':'')+'>Amounts use a decimal comma (example: 1.234,56)</label><p class="muted">Changing the header, separator or mapped columns resets table edits. Currency changes labels, not exchange rates. Table row numbers count nonempty CSV records.</p><div id="review-rows"></div><div class="inline-actions"><button id="reset-holdings" class="quiet">Reset table edits</button><button id="clean-holdings" class="quiet">Download cleaned holdings CSV</button></div><p id="holdings-validation-status" class="status" role="status"></p><div id="review-summary"></div><label class="check"><input id="common-currency" type="checkbox">I checked symbols and rows; amounts and prices use one common currency.</label><button id="apply-holdings" disabled>Load prices and apply portfolio</button>';
   function rebuildRows(){d.rows=parsed.body.map((row,i)=>({row:d.config.header+i+1,symbol:row[d.symbol]||'',amount:row[d.amount]||'',include:true}));drawRows();}
   if(reset||!d.rows)rebuildRows();else drawRows();
   $('#symbol-col',root).onchange=e=>{d.symbol=Number(e.target.value);rebuildRows();changed();};
   $('#amount-col',root).onchange=e=>{d.amount=Number(e.target.value);rebuildRows();changed();};
   $('#header-row',root).onchange=e=>{d.config.header=Number(e.target.value);d.rows=null;changed();map(true);};
   $('#holdings-delimiter',root).onchange=e=>{d.config.delimiter=e.target.value;d.rows=null;changed();map(true);};
   $('#amount-basis',root).onchange=e=>{d.basis=e.target.value;changed();};
   $('#holdings-currency',root).onchange=e=>{d.currency=e.target.value;changed();};
   $('#decimal-comma',root).onchange=e=>{d.comma=e.target.checked;changed();};
   $('#common-currency',root).onchange=validate;
   $('#reset-holdings',root).onclick=()=>{rebuildRows();changed();};
   $('#clean-holdings',root).onclick=()=>{validate();if(!current.issues.length)download('cleaned_holdings.csv',csv(['Symbol',d.basis],current.holdings.map(r=>[r.symbol,r.amount])),'text/csv');};
   $('#apply-holdings',root).onclick=async()=>{
    validate();if(current.issues.length||!$('#common-currency',root).checked||busy)return;
    const version=revision,snapshot={holdings:current.holdings.map(r=>({...r})),basis:d.basis,currency:d.currency},controller=new AbortController();request=controller;busy=true;validate();status.textContent='Loading the reviewed holdings…';
    try{
     const symbols=snapshot.holdings.map(r=>r.symbol),end=new Date().toISOString().slice(0,10),start=new Date(Date.now()-3*365*864e5).toISOString().slice(0,10),data=await fetchMarket(symbols,start,end,{signal:controller.signal});
     if(signal?.aborted||controller.signal.aborted||revision!==version)return;
     const values=snapshot.holdings.map((r,i)=>r.amount*(snapshot.basis==='Shares / units'?data.values.at(-1)[i]:1)),total=values.reduce((a,b)=>a+b,0);
     if(!Number.isFinite(total)||total<=0||total>1e12)throw Error('Holdings total is outside the supported range. Check amounts and the latest shared prices.');
     begin(data,'Imported '+snapshot.basis.toLowerCase()+' · Yahoo hypothetical history',normalize(values),snapshot.basis==='Allocation weight'?10000:Math.max(1,total),snapshot.currency);
    }catch(error){if(!signal?.aborted&&!controller.signal.aborted)errorBox(status,error);}finally{if(request===controller&&!signal?.aborted){request=null;busy=false;validate();}}
   };
   validate();
  }catch(error){preview.innerHTML='<p class="error">'+esc(error.message)+'</p><button id="retry-holdings" class="quiet">Detect header and separator again</button>';$('#retry-holdings',root).onclick=()=>{d.config=detectHoldings(d.text);map(true);};}
 }
 function load(text,source){revision++;request?.abort();request=null;busy=false;d.unreviewedFile=false;d.text=text;d.draftText=text;d.source=source;d.config=detectHoldings(text);d.rows=null;d.symbol=null;d.amount=null;$('#holdings-paste',root).value=text;$('#holdings-source',root).textContent=source;status.textContent='';status.className='status';map(true);}
 $('#holdings-template',root).onclick=()=>download('holdings_template.csv','Symbol,Market Value\nSPY,6000\nIEF,3000\nGLD,1000\n','text/csv');
 $('#holdings-file',root).onchange=async e=>{const f=e.target.files[0],ticket=++upload;if(!f)return;d.unreviewedFile=true;changed();try{if(f.size>5*1024*1024)throw Error('Use a holdings file under 5 MB.');const text=decodeHoldings(await f.arrayBuffer());if(ticket!==upload||signal?.aborted)return;load(text,'Uploaded holdings · '+f.name);}catch(error){if(!signal?.aborted)errorBox(status,error);}};
 $('#holdings-paste',root).oninput=e=>{d.draftText=e.target.value;changed();};
 $('#preview-holdings',root).onclick=()=>{try{load($('#holdings-paste',root).value,'Pasted holdings');}catch(error){errorBox(status,error);}};
 document.querySelector('#import-calendar').addEventListener('change',changed,{signal});
 if(d.text){$('#holdings-source',root).textContent=d.source+' · restored in this tab';map();}
 return ()=>{upload++;request?.abort();};
}

import {csv,csvRows,dateOK,holdingAmount,validatePrices} from './engine.mjs';
import {decodeTable} from './holdings.mjs';
import {$,download,errorBox,esc,num,table} from './ui.mjs';

const headerKey=value=>value.toLowerCase().replace(/[^a-z]/g,'');
const dateHeaders=['date','tradingdate'];
const priceHeaders=['adjustedclose','adjclose','adjustedprice','totalreturnprice','price','close'];

export function parsePriceTable(text){
 for(const delimiter of [',',';','\t']){
  let records;
  try{records=csvRows(text,delimiter);}catch{continue;}
  const names=records[0]?.map(label=>label.trim());
  if(!names||names.length<2||!names.some(label=>dateHeaders.includes(headerKey(label))))continue;
  if(names.length>50||names.some(label=>!label||label.length>80)||new Set(names).size!==names.length)throw Error('Use 2–50 distinct header names of 1–80 characters.');
  const rows=records.slice(1);
  if(rows.length<31||rows.length>20000)throw Error('Each price file needs 31–20,000 daily rows.');
  const bad=rows.findIndex(row=>row.length!==names.length);
  if(bad>=0)throw Error('Row '+(bad+2)+' does not match the header’s column count.');
  const date=names.findIndex(label=>dateHeaders.includes(headerKey(label)));
  const guess=priceHeaders.map(header=>names.findIndex(label=>headerKey(label)===header)).find(i=>i>=0&&i!==date);
  return {names,rows,date,guess};
 }
 throw Error('Use a CSV or tab-separated file with Date and price columns on the first row, and check the field quotes.');
}

export function alignPriceTables(files,ppy){
 if(files.length<2||files.length>12)throw Error('Choose 2–12 files, one per asset.');
 const names=files.map(file=>file.name.trim());
 if(names.some(name=>!name||name.length>60)||new Set(names).size!==names.length)throw Error('Give each asset a distinct name of 1–60 characters.');
 const series=files.map((file,i)=>{
  if(!Number.isInteger(file.price)||file.price<0||file.price>=file.names.length||file.price===file.date)throw Error(names[i]+': choose a price column.');
  const prices=new Map();
  for(const [index,row] of file.rows.entries()){
   const date=row[file.date].trim();
   if(!dateOK(date))throw Error(names[i]+': row '+(index+2)+' needs a YYYY-MM-DD date.');
   if(prices.has(date))throw Error(names[i]+': duplicate date '+date+'.');
   const raw=row[file.price].trim();
   try{
    if(/[\s$£€₹]/.test(raw))throw Error('Use numeric prices.');
    prices.set(date,holdingAmount(raw,file.decimalComma));
   }
   catch{throw Error(names[i]+': row '+(index+2)+' needs a positive numeric price in the selected decimal convention.');}
  }
  return prices;
 });
 const dates=[...series[0].keys()].filter(date=>series.every(prices=>prices.has(date))).sort();
 if(dates.length<31)throw Error('Only '+dates.length+' price dates appear in every file. At least 31 common daily dates are needed.');
 const data=validatePrices({columns:names,dates,values:dates.map(date=>series.map(prices=>prices.get(date)))},ppy);
 const coverage=series.map((prices,i)=>{
  const ownDates=[...prices.keys()].sort();
  const within=ownDates.filter(date=>date>=dates[0]&&date<=dates.at(-1)).length;
  return {name:names[i],start:ownDates[0],end:ownDates.at(-1),total:prices.size,excluded:prices.size-dates.length,inside:within-dates.length};
 });
 return {data,coverage};
}

export function mountPriceFiles(root,{calendar,calendarInput,begin,signal}){
 root.innerHTML='<p>Choose one file per asset, each with Date (YYYY-MM-DD) and a price column. Use comparable daily series from the same market calendar. Only dates present in every selected file are kept.</p>'+
  '<label>Separate daily price files<input id="price-files" type="file" multiple accept=".csv,.tsv,.txt"></label><p id="price-files-status" class="status" role="status"></p><form id="price-files-options" hidden></form><div id="price-files-preview"></div>';
 const input=$('#price-files',root),form=$('#price-files-options',root),status=$('#price-files-status',root),preview=$('#price-files-preview',root);
 let files=[],selection=0;
 function invalidate(){
  preview.replaceChildren();
  status.className='status';
  status.textContent='Check the mappings, then preview the aligned dates.';
 }
 input.onchange=async()=>{
  const current=++selection;
  const chosen=[...input.files];
  files=[];form.hidden=true;form.replaceChildren();preview.replaceChildren();
  status.className='status';status.textContent='';
  if(!chosen.length)return;
  try{
   if(chosen.length<2||chosen.length>12)throw Error('Choose 2–12 files, one per asset.');
   if(chosen.reduce((total,file)=>total+file.size,0)>5000000)throw Error('Choose files totaling up to 5 MB.');
   status.textContent='Reading the price files…';
   const raw=await Promise.all(chosen.map(file=>file.arrayBuffer()));
   if(signal?.aborted||current!==selection)return;
   files=raw.map((buffer,i)=>{
    try{return parsePriceTable(decodeTable(buffer));}
    catch(error){throw Error(chosen[i].name+': '+error.message);}
   });
   form.innerHTML=files.map((file,i)=>{
    const options=file.names.map((name,j)=>j===file.date?'':'<option value="'+j+'"'+(j===file.guess?' selected':'')+'>'+esc(name)+'</option>').join('');
    const name=chosen[i].name.replace(/\.[^.]+$/,'').slice(0,60);
    return '<fieldset class="price-file"><legend>'+esc(chosen[i].name)+'</legend><div class="grid"><label>Asset name<input name="asset'+i+'" maxlength="60" value="'+esc(name)+'" required></label><label>Price column<select name="price'+i+'" aria-label="Price column" required><option value="">Choose a column</option>'+options+'</select></label><label>Decimal convention<select name="decimal'+i+'" aria-label="Decimal convention"><option value="dot">Point · 1234.56</option><option value="comma">Comma · 1234,56</option></select></label></div></fieldset>';
   }).join('')+'<button>Preview aligned prices</button>';
   form.hidden=false;invalidate();
  }catch(error){if(!signal?.aborted&&current===selection)errorBox(status,error);}
 };
 form.oninput=invalidate;
 calendarInput.addEventListener('change',()=>{if(files.length)invalidate();},{signal});
 form.onsubmit=e=>{
  e.preventDefault();preview.replaceChildren();
  try{
   const fields=new FormData(form);
   const mapped=files.map((file,i)=>({...file,name:fields.get('asset'+i),price:Number(fields.get('price'+i)),decimalComma:fields.get('decimal'+i)==='comma'}));
   const {data,coverage}=alignPriceTables(mapped,calendar());
   const rows=data.dates.map((date,i)=>[date,...data.values[i]]);
   preview.innerHTML='<h3>Review the common dates</h3><p>'+data.dates.length+' shared rows · '+data.dates[0]+' to '+data.dates.at(-1)+'. Excluded dates stay out of the study. No prices are filled or interpolated.</p>'+
    table(['Asset','File start','File end','File rows','Excluded rows','Excluded within common span'],coverage.map(r=>[r.name,r.start,r.end,r.total,r.excluded,r.inside]))+
    '<details><summary>Preview the first and last prices</summary>'+table(['Date',...data.columns],[...rows.slice(0,3),...rows.slice(-3)].map(([date,...prices])=>[date,...prices.map(price=>num(price,4))]))+'</details>'+
    '<form id="apply-price-files"><label>Display currency<select name="currency" aria-label="Display currency"><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option><option>Units</option></select></label><label class="check"><input type="checkbox" required>These are comparable, adjusted prices or total return series in a common currency.</label><div class="inline-actions"><button>Use these aligned prices</button><button class="quiet" id="export-price-files" type="button">Download aligned CSV</button></div></form>';
   $('#export-price-files',preview).onclick=()=>download('aligned_daily_prices.csv',csv(['Date',...data.columns],rows),'text/csv');
   $('#apply-price-files',preview).onsubmit=event=>{
    event.preventDefault();
    try{begin(data,'Aligned price files · '+data.columns.join(', '),null,10000,new FormData(event.currentTarget).get('currency'));}
    catch(error){errorBox(status,error);}
   };
   status.className='status';status.textContent=data.dates.length+' shared price rows ready to review.';
  }catch(error){errorBox(status,error);}
 };
}

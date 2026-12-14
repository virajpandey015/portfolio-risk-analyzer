import {csvRows,holdingAmount,normalize} from './engine.mjs';
export const tickerOK=s=>typeof s==='string'&&/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(s);
const compact=s=>s.toLowerCase().replace(/[^a-z]/g,'');
const symbolNames=new Set(['symbol','ticker','tickersymbol','securitysymbol']);
const amountNames=new Set(['value','marketvalue','currentvalue','positionvalue','amount','weight','allocation','shares','quantity','units']);
export function decodeHoldings(buffer){
 const bytes=new Uint8Array(buffer),encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
 try{return new TextDecoder(encoding,{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}catch{throw Error('Save this holdings export as UTF-8 or UTF-16 CSV and try again.');}
}
export function detectHoldings(text){
 let best={delimiter:',',header:1,score:-1};
 for(const delimiter of [',',';','\t']){
  let rows;try{rows=csvRows(text,delimiter);}catch{continue;}
  for(let i=0;i<Math.min(50,rows.length);i++){
   const names=rows[i].map(compact),score=(names.some(n=>symbolNames.has(n))?10:0)+(names.some(n=>amountNames.has(n))?5:0)+(names.length>=2&&names.length<=100?1:0);
   if(score>best.score)best={delimiter,header:i+1,score};
  }
 }
 return {delimiter:best.delimiter,header:best.header};
}
export function readHoldings(text,{delimiter=',',header=1}={}){
 if(!Number.isInteger(header)||header<1||header>50)throw Error('Choose a header row between 1 and 50.');
 const rows=csvRows(text,delimiter),names=rows[header-1]?.map(s=>s.trim()),body=rows.slice(header);
 if(!names||names.length<2||names.length>100||names.some(n=>!n)||new Set(names).size!==names.length)throw Error('Choose the row with 2–100 unique, nonempty column names.');
 if(!body.length||body.length>1000)throw Error('Use a current-holdings table with 1–1,000 rows, not a transaction ledger.');
 const broken=body.findIndex(row=>row.length!==names.length);
 if(broken>=0)throw Error('Table row '+(header+broken+1)+' has '+body[broken].length+' columns; the header has '+names.length+'. Remove incomplete footers or fix the CSV.');
 const symbol=Math.max(0,names.findIndex(n=>symbolNames.has(compact(n)))),amountGuess=names.findIndex(n=>amountNames.has(compact(n))),amount=amountGuess>=0?amountGuess:(symbol===0?1:0);
 return {names,body,symbol,amount};
}
export function reviewHoldings(rows,{comma=false,basis='Position value'}={}){
 const issues=[],amounts=new Map();let included=0,excluded=0,validRows=0;
 for(const row of rows){
  if(!row.include){excluded++;continue;}included++;
  const symbol=String(row.symbol??'').trim().toUpperCase();let value;
  if(!tickerOK(symbol))issues.push({row:row.row,problem:'Enter one supported ticker, or exclude this row.'});
  try{value=holdingAmount(String(row.amount??''),comma);}catch(error){issues.push({row:row.row,problem:error.message});}
  if(tickerOK(symbol)&&Number.isFinite(value)){validRows++;
   const combined=(amounts.get(symbol)||0)+value;
   if(!Number.isFinite(combined))issues.push({row:row.row,problem:'The combined amount is too large.'});else amounts.set(symbol,combined);
  }
 }
 if(!included)issues.push({row:'—',problem:'Include at least one holding.'});
 if(amounts.size>12)issues.push({row:'—',problem:'Include at most 12 unique assets.'});
 const holdings=[...amounts].map(([symbol,amount])=>({symbol,amount})),total=holdings.reduce((s,r)=>s+r.amount,0);
 if(included&&(!Number.isFinite(total)||total<=0||(basis!=='Shares / units'&&total>1e12)))issues.push({row:'—',problem:'The combined total must be positive and within the supported range (up to 1 trillion).'});
 return {issues,holdings:issues.length?[]:holdings,excluded,combined:validRows-amounts.size,weights:!issues.length&&basis!=='Shares / units'?normalize(holdings.map(r=>r.amount)):null};
}

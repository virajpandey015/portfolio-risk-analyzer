import {csvRows,holdingAmount,normalize,maxAssets,currencies,validatePrices,priceNumber} from './engine.mjs';
import {strictJSON} from './workspaces.mjs';
export const tickerOK=s=>typeof s==='string'&&/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(s);
export const cashSymbol='Cash (uninvested)';
const compact=s=>String(s).toLowerCase().replace(/[^a-z]/g,'');
const labelKey=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const symbolNames=new Set(['symbol','ticker','tickersymbol','securitysymbol','stockcode','instrument','instrumentsymbol','securityticker','tradingsymbol','tradingsymbolcode','sharesymbol','symbolticker','symbolcusip','tickercode']);
const amountHeaders={
 'Position value':['marketvalue','currentmarketvalue','currentvalue','positionvalue','totalmarketvalue','marketvaluelocal','localmarketvalue','totalpositionvalue','currentpositionvalue','currentmarketvaluation','marketval','mktvalue','mktval','marketvaluation','value','holdingvalue','holdingsvalue','totalvalue','netmarketvalue','marketpricevalue','accountvalue','amount'],
 'Allocation weight':['weight','weighting','allocation','allocationweight','portfolioallocation','portfolioweight','portfolioallocationpercent','portfolioallocationpercentage','percentportfolio','portfolioallocationpct','allocationpct','weightpct','percentofportfolio','percentageofportfolio','percentofaccount','percentageofaccount','portfolio','ofportfolio','ofaccount','accountweight','allocationpercent','allocationpercentage','weightpercent','weightpercentage','percentweight'],
 'Shares / units':['shares','sharequantity','sharecount','numberofshares','quantity','qty','units','unitquantity','quantityheld','holdingquantity','positionquantity','position','numberofunits','numberofsharesheld','heldquantity','sharesquantity','totalshares','currentquantity','sharesheld','sharesunits']
};
const byCurrency=currencies.filter(value=>value!=='Units');
function headerCurrency(label){
 const text=String(label);
 if(/(?:\(Units\)|\[Units\])\s*$/i.test(text))return 'Units';
 return text.toUpperCase().match(new RegExp('\\b('+byCurrency.join('|')+')\\b'))?.[1]??null;
}
export function amountCurrencyColumn(names,amount){
 const explicit=names.findIndex(name=>['amountcurrency','marketvaluecurrency','positionvaluecurrency','valuecurrency','holdingvaluecurrency'].includes(labelKey(name)));
 if(explicit>=0&&explicit!==amount)return explicit;
 return headerCurrency(names[amount])?-1:names.findIndex((name,i)=>i!==amount&&['currency','currencycode','ccy','localcurrency'].includes(labelKey(name)));
}
function headerKey(value){
 return compact(String(value).replace(/\s*(?:\(Units\)|\[Units\])\s*$/i,'').replace(new RegExp('(?:\\(|\\[|\\s)('+byCurrency.join('|')+')(?:\\)|\\])?\\s*$','i'),''));
}
export function basisForHeader(label){
 const key=headerKey(label);
 for(const [basis,aliases] of Object.entries(amountHeaders))if(aliases.includes(key))return basis;
 return null;
}
const cashLabels=new Set(['cashbalance','uninvestedcash','cashandcashequivalents','cashcashequivalents','cashandcash','cashequivalents','cashuninvested','availablecash','settledcash']);
const totals=new Set(['total','subtotal','grandtotal','totalholdings','totalmarketvalue','totalaccountvalue','accounttotal','accountbalance','netaccountvalue','accountsummary','portfoliototal']);
const classShares={'BRK.A':'BRK-A','BRK.B':'BRK-B','BF.A':'BF-A','BF.B':'BF-B'};
const exchangeSuffix={NYSE:'',NASDAQ:'',AMEX:'',NYSEARCA:'',ARCA:'',LSE:'.L',TSX:'.TO',TSXV:'.V',ASX:'.AX',NSE:'.NS',BSE:'.BO',XETRA:'.DE',HKEX:'.HK',SGX:'.SI'};
export function normalizeHoldingSymbol(raw){
 const value=String(raw??'').trim(),key=labelKey(value);
 if(cashLabels.has(key))return cashSymbol;
 if(totals.has(key))return '';
 const upper=value.toUpperCase(),qualified=upper.match(/^([A-Z]+):([A-Z0-9.^=-]+)$/);
 if(qualified&&Object.hasOwn(exchangeSuffix,qualified[1])){const suffix=exchangeSuffix[qualified[1]],ticker=qualified[2];return suffix?(ticker.endsWith(suffix)?ticker:ticker+suffix):(classShares[ticker]??ticker);}
 return classShares[upper]??upper;
}
export function obviousNonHolding(raw,amount){
 const key=labelKey(raw);
 return totals.has(key)||(!String(raw??'').trim()&&!String(amount??'').trim())||key==='pendingactivity'||key==='accountsummary';
}
export function holdingsJSON(text){
 let data;
 try{data=strictJSON(text);}catch{throw Error('This JSON file is incomplete or invalid. Export the positions again.');}
 if(data?.format==='portfolio-lab-workspace')throw Error('This is a saved Portfolio Lab workspace. Open Other ways to import and choose Saved research workspace.');
 const rows=Array.isArray(data)?data:[data?.holdings,data?.positions,data?.assets,data?.portfolio?.holdings,data?.portfolio?.positions].find(Array.isArray);
 if(!rows||!rows.length||rows.length>1000||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw Error('Use a JSON array of current positions or an object containing holdings or positions.');
 const keys=[...new Set(rows.flatMap(row=>Object.keys(row).filter(key=>row[key]==null||['string','number'].includes(typeof row[key]))))];
 if(keys.length<2||keys.length>100)throw Error('The JSON positions need 2–100 usable columns.');
 const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
 const lines=[keys,...rows.map(row=>keys.map(key=>Object.hasOwn(row,key)&&['string','number'].includes(typeof row[key])?row[key]:''))];
 return lines.map(row=>row.map(quote).join('\t')).join('\n');
}
export function prepareHoldingsText(text){
 // Some sites copy a simple position list as whitespace-separated columns.
 if(/[\t;]/.test(text))return text;
 const lines=text.trim().split(/\r?\n/).filter(line=>line.trim());
 const first=lines[0]?.trim().match(/^(\S+)\s+(.+)$/),header=first&&symbolNames.has(headerKey(first[1]))&&basisForHeader(first[2]);
 const positions=lines.slice(header?1:0).map(line=>line.trim().match(/^(\S+)\s+([+-]?[\d$£€₹][\d.,\s%$£€₹]*)$/));
 if(positions.length&&positions.every(row=>row&&tickerOK(normalizeHoldingSymbol(row[1]))))return [...(header?[first[1]+'\t'+first[2]]:[]),...positions.map(row=>row[1]+'\t'+row[2].trim())].join('\n');
 return text;
}
export function decodeTable(buffer){
 const bytes=new Uint8Array(buffer),encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
 try{return new TextDecoder(encoding,{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}catch{throw Error('Save this file as UTF-8 or UTF-16 CSV, or export an Excel workbook and try again.');}
}
function findColumns(names){
 const symbol=names.findIndex(name=>symbolNames.has(headerKey(name)));
 const amount=Object.keys(amountHeaders).map(basis=>names.findIndex(name=>basisForHeader(name)===basis)).find(index=>index>=0)??-1;
 return {symbol,amount};
}
function looksLikeHolding(row){
 if(row.length<2||row.length>100)return false;
 const symbol=normalizeHoldingSymbol(row[0]);
 return tickerOK(symbol)||symbol===cashSymbol;
}
function numericAmount(row){
 if(row.length<2||row.length>100)return false;
 const amount=String(row[1]).trim().replace(new RegExp('^(?:'+byCurrency.join('|')+')\\s*','i'),'');
 return /^[+-]?\s*[$£€₹]?\s*(?:\d|[.,]\d)/.test(amount);
}
const hasAmounts=row=>looksLikeHolding(row)&&numericAmount(row);
export function detectHoldings(text){
 let best={delimiter:',',header:1,score:-1};
 for(const delimiter of [',',';','\t']){
  let rows;try{rows=csvRows(text,delimiter);}catch{continue;}
  if(rows.length&&(numericAmount(rows[0])||(looksLikeHolding(rows[0])&&rows.slice(1,8).some(hasAmounts)))){
   const score=rows.slice(0,8).filter(hasAmounts).length===Math.min(8,rows.length)?9:3;
   if(score>best.score)best={delimiter,header:0,score};
  }
  for(let i=0;i<Math.min(50,rows.length);i++){
   const {symbol,amount}=findColumns(rows[i]),score=(symbol>=0?10:0)+(amount>=0?5:0)+(rows[i].length>=2&&rows[i].length<=100?1:0);
   if(score>best.score)best={delimiter,header:i+1,score};
  }
 }
 return {delimiter:best.delimiter,header:best.header};
}
export function readHoldings(text,{delimiter=',',header=1}={}){
 if(!Number.isInteger(header)||header<0||header>50)throw Error('Choose a header row between 1 and 50, or 0 for a table without headers.');
 const rows=csvRows(text,delimiter),names=header?rows[header-1]?.map((s,i)=>s.trim()||'Column '+(i+1)):rows[0]?.map((_,i)=>'Column '+(i+1)),body=rows.slice(header);
 if(!names||names.length<2||names.length>100||names.some(n=>!n)||new Set(names).size!==names.length)throw Error('Choose the row with 2–100 unique, nonempty column names.');
 if(!body.length||body.length>1000)throw Error('Use a current-holdings table with 1–1,000 rows, not a transaction ledger.');
 const broken=body.findIndex(row=>row.length>names.length&&row.slice(names.length).some(cell=>cell.trim()));
 if(broken>=0)throw Error('Table row '+(header+broken+1)+' has '+body[broken].length+' columns; the header has '+names.length+'. Check the separator or quotes around amounts.');
 const guesses=findColumns(names),symbol=Math.max(0,guesses.symbol),amount=guesses.amount>=0?guesses.amount:(symbol===0?1:0);
 return {names,body:body.map(row=>names.map((_,i)=>row[i]??'')),symbol,amount,basis:basisForHeader(names[amount])||(body.every(row=>/\%\s*$/.test(row[amount]??''))?'Allocation weight':'Position value'),recognized:guesses.symbol>=0&&guesses.amount>=0};
}
const symbolCurrencies={'€':'EUR','£':'GBP','₹':'INR'};
const dollarCurrencies=new Set(['USD','CAD','AUD','NZD','SGD','HKD','MXN','TWD','CLP','COP','BRL']);
function currencyInfo(amount){
 const raw=String(amount??'').trim();
 const prefix=raw.match(/^([A-Za-z]{3})\s*(?=[\d$€£₹])/),suffix=raw.match(/(?:[\d$€£₹]|\s)([A-Za-z]{3})$/);
 const named=[prefix?.[1],suffix?.[1]].filter(Boolean).map(code=>code.toUpperCase()).filter(code=>byCurrency.includes(code));
 const codes=new Set([...named,...Object.entries(symbolCurrencies).filter(([symbol])=>raw.includes(symbol)).map(([,code])=>code)]);
 return {named,codes,dollar:raw.includes('$')};
}
export function inferCurrency(label,rows){
 const header=headerCurrency(label);
 if(header)return header;
 const found=new Set(rows.flatMap(row=>[...currencyInfo(row.amount).codes,...(byCurrency.includes(String(row.amountCurrency??'').trim().toUpperCase())?[String(row.amountCurrency).trim().toUpperCase()]:[])]));
 return found.size===1?[...found][0]:null;
}
export function inferDecimalComma(rows){
 const values=rows.map(row=>String(row.amount).replace(/[^\d.,]/g,''));
 return values.some(v=>/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(v))&&!values.some(v=>/^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{1,2}$/.test(v));
}
export function pricesForReviewedHoldings(text,symbols){
 let rows;
 for(const delimiter of [',',';','\t']){
  try{const candidate=csvRows(text,delimiter);if(candidate[0]?.[0]?.trim().toLowerCase()==='date'&&candidate[0].length>1){rows=candidate;break;}}catch{}
 }
 if(!rows)throw Error('Use a daily price table with Date as the first column and one column per reviewed security.');
 const headers=rows.shift(),names=headers.slice(1).map(normalizeHoldingSymbol),priced=symbols.filter(symbol=>symbol!==cashSymbol);
 if(new Set(names).size!==names.length||names.length!==priced.length||priced.some(symbol=>!names.includes(symbol)))throw Error('Price columns must match all reviewed securities: '+priced.join(', ')+'. Cash is added automatically.');
 if(rows.some(row=>row.length!==headers.length))throw Error('Each price row must contain a date and one value for every security.');
 const dates=rows.map(row=>row[0].trim()),ppy=dates.some(date=>[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()))?365:252;
 const indices=symbols.map(symbol=>names.indexOf(symbol)+1),values=rows.map(row=>symbols.map((symbol,i)=>symbol===cashSymbol?1:priceNumber(row[indices[i]])));
 return {...validatePrices({columns:symbols,dates,values},ppy),ppy};
}
export function reviewHoldings(rows,{comma=false,basis='Position value',currency=null}={}){
 const issues=[],amounts=new Map(),explicitCurrencies=new Set();let included=0,excluded=0,validRows=0,hasDollar=false;const percentStyles=new Set();
 for(const row of rows){
  if(!row.include){excluded++;continue;}included++;
  const raw=String(row.amount??'').trim(),money=currencyInfo(raw),symbol=normalizeHoldingSymbol(row.symbol),validSymbol=tickerOK(symbol)||symbol===cashSymbol;let value;
  if(!validSymbol)issues.push({row:row.row,problem:'Enter a supported ticker, or exclude this non-holding row.'});
  if(String(row.symbol??'').trim().toUpperCase()==='CASH')issues.push({row:row.row,problem:'Use Cash balance for uninvested cash, or NASDAQ:CASH for the quoted stock. Confirm which this row represents.'});
  if(symbol===cashSymbol&&basis==='Shares / units')issues.push({row:row.row,problem:'Cash is a value, not a share count. Map the position value column to include it.'});
  if(basis!=='Position value'&&(money.codes.size||money.dollar))issues.push({row:row.row,problem:'Shares and allocation weights must be plain quantities or percentages, without currency marks.'});
  if(basis==='Position value'){
   const columnCode=String(row.amountCurrency??'').trim().toUpperCase();
   if(columnCode){
    if(!byCurrency.includes(columnCode))issues.push({row:row.row,problem:'Unsupported amount currency '+columnCode+'. Review the currency column.'});
    else money.codes.add(columnCode);
   }
   for(const code of money.codes)explicitCurrencies.add(code);
   hasDollar||=money.dollar;
   if(money.codes.size>1||money.named.length>1)issues.push({row:row.row,problem:'This amount contains conflicting or repeated currency labels.'});
   else if(currency&&currency!=='Units'&&[...money.codes].some(code=>code!==currency))issues.push({row:row.row,problem:'Amount is labeled '+[...money.codes][0]+'; the selected common currency is '+currency+'.'});
   if(money.dollar&&([...money.codes].some(code=>!dollarCurrencies.has(code))||(currency&&currency!=='Units'&&!dollarCurrencies.has(currency))))issues.push({row:row.row,problem:'The dollar sign conflicts with the marked or selected currency.'});
  }
  try{
   const code=money.named[0];let amount=code?raw.replace(new RegExp('^'+code+'\\s*|\\s*'+code+'$','i'),''):raw;
   if(basis==='Allocation weight'){percentStyles.add(/%\s*$/.test(amount));amount=amount.replace(/%\s*$/,'');}
   value=holdingAmount(amount,comma);
  }catch(error){issues.push({row:row.row,problem:error.message});}
  if(validSymbol&&Number.isFinite(value)){validRows++;
   const combined=(amounts.get(symbol)||0)+value;
   if(!Number.isFinite(combined))issues.push({row:row.row,problem:'The combined amount is too large.'});else amounts.set(symbol,combined);
  }
 }
 if(explicitCurrencies.size>1||(hasDollar&&[...explicitCurrencies].some(code=>!dollarCurrencies.has(code))))issues.push({row:'—',problem:'The included amounts use more than one currency. Convert them to a common currency before applying.'});
 if(percentStyles.size>1)issues.push({row:'—',problem:'Use either percentages (20%) or plain numbers throughout the allocation column. Mixing the two can change the proportions.'});
 if(!included)issues.push({row:'—',problem:'Include at least one holding.'});
 if(amounts.size>maxAssets)issues.push({row:'—',problem:'Include at most '+maxAssets+' unique assets.'});
 if(amounts.size===1&&amounts.has(cashSymbol))issues.push({row:'—',problem:'Include at least one priced security alongside cash to establish a historical date range.'});
 const holdings=[...amounts].map(([symbol,amount])=>({symbol,amount})),total=holdings.reduce((s,r)=>s+r.amount,0);
 if(included&&(!Number.isFinite(total)||total<=0||(basis!=='Shares / units'&&total>1e12)))issues.push({row:'—',problem:'The combined total must be positive and within the supported range (up to 1 trillion).'});
 return {issues,holdings:issues.length?[]:holdings,excluded,combined:validRows-amounts.size,weights:!issues.length&&basis!=='Shares / units'?normalize(holdings.map(r=>r.amount)):null};
}

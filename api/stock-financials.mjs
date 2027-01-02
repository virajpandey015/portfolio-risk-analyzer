const SEC='Portfolio Lab (+https://portfolio-notebook-lab.vercel.app/)';
const annual=/^(10-K|20-F|40-F)(\/A)?$/;
const quarters=/^(10-Q|10-K|20-F|40-F)(\/A)?$/;
let directory,expires=0;

async function sec(url) {
 const response=await fetch(url,{headers:{'User-Agent':SEC,Accept:'application/json'},signal:AbortSignal.timeout(8000)});
 if(response.status===404)return null;
 if(!response.ok)throw Error('Filings unavailable');
 return response.json();
}

async function companies() {
 if(!directory||Date.now()>=expires){
  expires=Date.now()+86400000;
  directory=sec('https://www.sec.gov/files/company_tickers.json').then(list=>{if(!list)throw Error('Company list missing');return list;}).catch(error=>{directory=null;throw error;});
 }
 return directory;
}

function latest(taxonomy,tags,kind) {
 let best=null;
 for(const tag of tags){
  for(const [unit,rows] of Object.entries(taxonomy[tag]?.units||{})){
   if(!/^[A-Z]{3}(\/shares)?$/.test(unit))continue;
   for(const row of rows){
    if(!Number.isFinite(row.val)||!row.end||!row.filed)continue;
    if(kind==='annual'){
     const days=(Date.parse(row.end)-Date.parse(row.start))/86400000;
     if(!annual.test(row.form)||!(days>=350&&days<=380))continue;
    }else if(!quarters.test(row.form)||row.start)continue;
    if(!best||row.end>best.end||(row.end===best.end&&row.filed>best.filed)){
     best={value:row.val,unit,end:row.end,filed:row.filed};
    }
   }
  }
 }
 return best;
}

export function companyFinancials(facts) {
 const gaap=facts?.['us-gaap']||{},ifrs=facts?.['ifrs-full']||{},taxonomy={...ifrs,...gaap};
 return {
  revenue:latest(taxonomy,['RevenueFromContractWithCustomerExcludingAssessedTax','Revenues','SalesRevenueNet','Revenue'],'annual'),
  income:latest(taxonomy,['NetIncomeLoss','ProfitLoss','ProfitLossAttributableToOwnersOfParent'],'annual'),
  dilutedEPS:latest(taxonomy,['EarningsPerShareDiluted','DilutedEarningsLossPerShare'],'annual'),
  operatingCash:latest(taxonomy,['NetCashProvidedByUsedInOperatingActivities','CashFlowsFromUsedInOperatingActivities'],'annual'),
  cash:latest(taxonomy,['CashAndCashEquivalentsAtCarryingValue','CashAndCashEquivalents'],'balance'),
  assets:latest(taxonomy,['Assets'],'balance')
 };
}

export default async function handler(req,res) {
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 const {symbol}=req.query;
 if(typeof symbol!=='string'||!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)){
  return res.status(400).json({error:'Enter a valid stock ticker.'});
 }
 try{
  const index=await companies();
  const issuer=Object.values(index).find(row=>row.ticker?.replaceAll('.','-')===symbol.replaceAll('.','-'));
  if(!Number.isSafeInteger(issuer?.cik_str)||issuer.cik_str<=0){
   res.setHeader('Cache-Control','public, max-age=0, s-maxage=3600');
   return res.status(200).json({financials:null});
  }
  const cik=String(issuer.cik_str).padStart(10,'0');
  const result=await sec('https://data.sec.gov/api/xbrl/companyfacts/CIK'+cik+'.json');
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=3600');
  return res.status(200).json({cik,financials:result?companyFinancials(result.facts):null});
 }catch{
  return res.status(502).json({error:'SEC filings are temporarily unavailable.'});
 }
}

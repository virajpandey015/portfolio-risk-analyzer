import {quoteCurrency,yahooChart} from '../server/market-feed.mjs';

const intervals={quote:'15m','1d':'1m','1mo':'1d','1y':'1d'};
const positive=value=>Number.isFinite(value)&&value>0;
const price=(value,scale)=>positive(value)?value*scale:null;
const number=value=>Number.isFinite(value)?value:null;
const label=(value,fallback)=>typeof value==='string'&&value.trim()?value.trim().slice(0,120):fallback;

export function stockSnapshot(symbol, result, range) {
 const meta=result?.meta;
 if(!positive(meta?.regularMarketPrice)||!positive(meta?.regularMarketTime))return null;
 const {currency,scale}=quoteCurrency(meta.currency);
 if(!currency)return null;
 const time=meta.regularMarketTime, last=meta.regularMarketPrice*scale;
 const intraday=range==='quote'||range==='1d';
 const prior=intraday?price(meta.previousClose??meta.chartPreviousClose,scale):null;
 const change=number(meta.regularMarketChangePercent);
 const period=meta.currentTradingPeriod?.regular;
 const closes=result.indicators?.quote?.[0]?.close||[];
 const points=[];
 if(range!=='quote'){
  for(const [i,timestamp] of (result.timestamp||[]).entries()){
   if(positive(timestamp)&&positive(closes[i])&&timestamp>(points.at(-1)?.[0]??0))points.push([timestamp,closes[i]*scale]);
  }
  // During the current minute, the quote can arrive before its chart bar.
  const end=points.at(-1);
  if(range==='1d'&&end&&time>=end[0]&&time-end[0]<=300){
   if(time===end[0])end[1]=last;
   else points.push([time,last]);
  }
 }
 return {symbol,name:label(meta.longName??meta.shortName,symbol),exchange:label(meta.fullExchangeName??meta.exchangeName,''),
  kind:label(meta.instrumentType,''),zone:label(meta.exchangeTimezoneName,'UTC'),currency,price:last,time,
  change:prior!==null?(last-prior)/prior:change===null?null:change/100,previousClose:prior,
  openTime:number(period?.start),closeTime:number(period?.end),dayLow:price(meta.regularMarketDayLow,scale),
  dayHigh:price(meta.regularMarketDayHigh,scale),yearLow:price(meta.fiftyTwoWeekLow,scale),
  yearHigh:price(meta.fiftyTwoWeekHigh,scale),volume:number(meta.regularMarketVolume),points};
}

export default async function handler(req,res) {
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 const {symbol,range='1d'}=req.query;
 if(typeof symbol!=='string'||!/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(symbol)||typeof range!=='string'||!Object.hasOwn(intervals,range)){
  return res.status(400).json({error:'Enter a ticker and a supported chart range.'});
 }
 try{
  const response=await yahooChart(symbol,{range:range==='quote'?'1d':range,interval:intervals[range],includePrePost:'false'});
  if(response.status===404)return res.status(404).json({error:'No quote found. Check the ticker and exchange suffix.'});
  if(!response.ok)throw Error('Provider unavailable');
  const data=stockSnapshot(symbol,(await response.json()).chart?.result?.[0],range);
  if(!data)return res.status(404).json({error:'No usable quote found for this symbol.'});
  res.setHeader('Cache-Control',range==='quote'||range==='1d'?'public, max-age=0, s-maxage=15':'public, max-age=0, s-maxage=300');
  return res.status(200).json(data);
 }catch{
  return res.status(502).json({error:'The quote provider is temporarily unavailable. Try refreshing in a moment.'});
 }
}

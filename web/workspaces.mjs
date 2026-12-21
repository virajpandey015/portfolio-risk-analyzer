import {currencies,validatePrices,normalize,dateOK,analyze,path,riskShares} from './engine.mjs';
import {restoreFindings} from './findings.mjs';
export const maxWorkspaceBytes=10*1024*1024;
export function strictJSON(text){
 if(typeof text!=='string'||text.length>maxWorkspaceBytes||new TextEncoder().encode(text).length>maxWorkspaceBytes)throw Error('Use a workspace up to 10 MB.');
 let i=0;const space=()=>{while(i<text.length&&' \t\r\n'.includes(text[i]))i++;};
 const number=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
 function string(){const start=i++;while(i<text.length){if(text[i]==='\\'){i+=2;continue;}if(text[i++]==='"')return JSON.parse(text.slice(start,i));}throw Error('Unclosed JSON string.');}
 function value(depth=0){if(depth>30)throw Error('JSON nesting is too deep.');space();const c=text[i];
 if(c==='"')return string();
 if(c==='{'||c==='['){const object=c==='{',out=object?Object.create(null):[],keys=new Set();i++;space();if(text[i]===(object?'}':']')){i++;return out;}while(i<text.length){let key;if(object){space();if(text[i]!=='"')throw Error('Invalid JSON key.');key=string();if(keys.has(key))throw Error('Duplicate JSON keys are not allowed.');keys.add(key);space();if(text[i++]!==':')throw Error('Invalid JSON object.');}const v=value(depth+1);if(object)out[key]=v;else out.push(v);space();if(text[i]===(object?'}':']')){i++;return out;}if(text[i++]!==',')throw Error('Invalid JSON separator.');}throw Error('Unclosed JSON.');}
 for(const [word,v] of [['true',true],['false',false],['null',null]])if(text.slice(i,i+word.length)===word){i+=word.length;return v;}
 number.lastIndex=i;const match=number.exec(text);if(!match)throw Error('Invalid JSON value.');i=number.lastIndex;const n=Number(match[0]);if(!Number.isFinite(n))throw Error('Nonfinite numbers are not allowed.');return n;
 }const out=value();space();if(i!==text.length)throw Error('Unexpected trailing JSON data.');return out;
}
function bounded(v,low,high,label){if(typeof v!=='number'||!Number.isFinite(v)||v<low||v>high)throw Error('Invalid '+label+'.');return v;}
function text(v,max,label){if(typeof v!=='string'||v.length>max||v.includes('\0'))throw Error('Invalid '+label+'.');return v;}
function restoreCoverage(value,data){
 if(value===undefined)return undefined;
 if(!Array.isArray(value)||value.length!==data.columns.length)throw Error('The price alignment record must match the workspace assets.');
 return value.map((row,i)=>{
  if(!row||row.name!==data.columns[i]||!dateOK(row.start)||!dateOK(row.end)||row.start>data.dates[0]||row.end<data.dates.at(-1)||
     !Number.isSafeInteger(row.total)||!Number.isSafeInteger(row.excluded)||!Number.isSafeInteger(row.inside)||
     row.excluded!==row.total-data.dates.length||row.inside<0||row.inside>row.excluded)
   throw Error('The price alignment record has invalid dates or row counts.');
  return {name:row.name,start:row.start,end:row.end,total:row.total,excluded:row.excluded,inside:row.inside};
 });
}
export function restoreWorkspace(raw){
 const obj=strictJSON(raw);if(obj?.format!=='portfolio-lab-workspace'||obj.version!==1)throw Error('Choose a Portfolio Lab research workspace, not a results export.');
 const s=obj.settings;
 if(!s||![252,365].includes(s.periods_per_year)||!['Buy and hold','Monthly','Daily'].includes(s.rebalance)||![.9,.95,.99].includes(s.loss_confidence))throw Error('Unsupported research assumptions.');
 const settings={ppy:s.periods_per_year,policy:s.rebalance,fee:bounded(s.cost_bps_per_dollar_traded,0,100,'fee'),rf:bounded(s.annual_risk_free,-.05,.3,'risk-free assumption'),confidence:s.loss_confidence};
 const data=validatePrices(obj.prices,settings.ppy);
 if(!Array.isArray(obj.weights)||obj.weights.length!==data.columns.length||obj.weights.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0)||Math.abs(obj.weights.reduce((a,b)=>a+b,0)-1)>1e-6)throw Error('Workspace weights must sum to 100%.');
 if(!dateOK(s.analysis_start)||!dateOK(s.analysis_end)||s.analysis_start<data.dates[0]||s.analysis_end>data.dates.at(-1)||s.analysis_start>=s.analysis_end)throw Error('Analysis dates must fall within the price history.');
 if(obj.comparison_asset!=null&&!data.columns.includes(obj.comparison_asset))throw Error('The comparison asset must belong to this dataset.');
 if(!currencies.includes(obj.currency))throw Error('Unknown currency label.');
 const study={data,weights:normalize(obj.weights),settings,capital:bounded(obj.starting_value,1,1e12,'starting value'),currency:obj.currency,comparison:obj.comparison_asset??null,
  start:s.analysis_start,end:s.analysis_end,source:text(obj.source_label,1000,'source label'),name:text(obj.name,80,'study name'),notes:text(obj.notes,4000,'notes'),findings:restoreFindings(obj.findings,data.dates),coverage:restoreCoverage(obj.price_alignment,data)};
 analysisFor(study);return study;
}
const analyses=new WeakMap(),comparisons=new WeakMap(),latestRisks=new WeakMap(),appliedRisks=new WeakMap();
export function analysisFor(study){
 // Applying new research inputs replaces the study object.
 let result=analyses.get(study);
 if(!result){
  const {columns,dates,values}=study.data;
  const keep=dates.flatMap((date,i)=>date>=study.start&&date<=study.end?[i]:[]);
  result=analyze({columns,dates:keep.map(i=>dates[i]),values:keep.map(i=>values[i])},study.weights,study.settings);
  analyses.set(study,result);
 }
 return result;
}
export function appliedRiskFor(a){
 let risk=appliedRisks.get(a);
 if(!risk){risk=riskShares(a.assetReturns,a.weights,a.settings.ppy);appliedRisks.set(a,risk);}
 return risk;
}
export function latestRiskFor(a){
 let risk=latestRisks.get(a);
 if(!risk){
  risk=riskShares(a.assetReturns,a.path.weights.at(-1),a.settings.ppy);
  latestRisks.set(a,risk);
 }
 return risk;
}
export function workspace(study,notes='',findings=[]){
 return {format:'portfolio-lab-workspace',version:1,name:study.name||'Untitled study',source_label:study.source,notes,...(findings.length?{findings}:{}),...(study.coverage?{price_alignment:study.coverage}:{}),
  prices:study.data,weights:study.weights,starting_value:study.capital,currency:study.currency,comparison_asset:study.comparison??null,
  settings:{periods_per_year:study.settings.ppy,rebalance:study.settings.policy,cost_bps_per_dollar_traded:study.settings.fee,
   annual_risk_free:study.settings.rf,loss_confidence:study.settings.confidence,analysis_start:study.start,analysis_end:study.end}};
}

export function comparisonFor(study,a=analysisFor(study)){
 const index=study.comparison==null?-1:a.data.columns.indexOf(study.comparison);
 if(study.comparison!=null&&index<0)throw Error('The comparison asset must belong to this dataset.');
 const cached=comparisons.get(a);
 if(cached?.index===index)return cached.result;
 const weights=index<0?a.weights.map(()=>1/a.weights.length):a.weights.map((_,i)=>i===index?1:0),policy=index<0?a.settings.policy:'Buy and hold',fee=index<0?a.settings.fee:0;
 const result={label:index<0?'Equal weight':study.comparison+' (buy and hold)',path:path(a.assetReturns,a.data.dates.slice(1),weights,policy,fee),weights,policy,fee};
 comparisons.set(a,{index,result});
 return result;
}

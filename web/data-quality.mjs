export function* largePriceMoves(a){
 for(let i=0;i<a.assetReturns.length;i++)for(let j=0;j<a.data.columns.length;j++){
  const change=a.assetReturns[i][j];
  if(Math.abs(change)>.5)yield {index:i+1,date:a.data.dates[i+1],asset:a.data.columns[j],change,before:a.data.values[i][j],after:a.data.values[i+1][j]};
 }
}
const diagnostics=new WeakMap();
export function priceDiagnostics(a){
 if(diagnostics.has(a))return diagnostics.get(a);
 let largeMoveCount=0,longestGapDays=0;const examples=[];
 for(const record of largePriceMoves(a)){largeMoveCount++;if(examples.length<100)examples.push(record);}
 for(let i=1;i<a.data.dates.length;i++)longestGapDays=Math.max(longestGapDays,(Date.parse(a.data.dates[i])-Date.parse(a.data.dates[i-1]))/86400000);
 const result={priceRows:a.data.dates.length,returnObservations:a.path.returns.length,assets:a.data.columns.length,longestGapDays,tailObservations:a.path.returns.length*(1-a.settings.confidence),largeMoveCount,examples};
 diagnostics.set(a,result);
 return result;
}

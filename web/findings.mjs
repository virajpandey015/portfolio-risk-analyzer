export const findingTypes=['replay_discovery','drawdown_case','return_breakdown','rolling_window','chronological_trial','allocation_transfer','rebalance_comparison','benchmark_days','shock_scenario'];
export const findingLimit=12;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function restoreFindings(value,dates){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>findingLimit)throw Error('A workspace can contain up to 12 saved findings.');
 const validDates=new Set(dates),ids=new Set();
 return value.map(record=>{
  const s=record?.settings;
  if(!record||!findingTypes.includes(record.type)||typeof record.finding_id!=='string'||!uuid.test(record.finding_id)||ids.has(record.finding_id)||
     typeof record.annotation!=='string'||record.annotation.length>1000||JSON.stringify(record).length>64000||
     !s||typeof s.source!=='string'||s.source.length>1000||!['Buy and hold','Monthly','Daily'].includes(s.rebalance)||
     !Number.isFinite(s.cost_bps_per_dollar_traded)||s.cost_bps_per_dollar_traded<0||s.cost_bps_per_dollar_traded>100||
     !validDates.has(s.analysis_start)||!validDates.has(s.analysis_end)||s.analysis_start>=s.analysis_end)
   throw Error('A saved finding has an invalid type, ID, note or study range.');
  for(const key of ['date','start','end','peak','trough','recovery','split_date']){
   if(record[key]!=null&&!validDates.has(record[key]))throw Error('A saved finding refers to a date outside the workspace.');
  }
  ids.add(record.finding_id);
  return {...record,restored:true};
 });
}

export function mergeFindings(existing,incoming,datasetId){
 const ids=new Set(incoming.map(record=>record.finding_id));
 const keep=existing.filter(record=>!ids.has(record.finding_id));
 if(keep.length+incoming.length>findingLimit)return null;
 return [...keep,...incoming.map(record=>({...record,restored:true,settings:{...record.settings,dataset_id:datasetId}}))];
}

export function findingScope(record){
 if(record.start&&record.end)return record.start+' to '+record.end;
 if(record.peak&&record.trough)return record.peak+' to '+record.trough;
 if(record.date)return record.date;
 if(record.split_date)return 'Split on '+record.split_date;
 return record.settings.analysis_start+' to '+record.settings.analysis_end;
}

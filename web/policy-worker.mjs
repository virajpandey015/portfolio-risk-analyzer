import {metrics,path,sum} from './engine.mjs';

export function comparePolicies({returns,dates,weights,settings,fee}){
 return ['Buy and hold','Monthly','Daily'].map(policy=>{
  const applied=path(returns,dates,weights,policy,fee);
  const ending=applied.wealth.at(-1);
  const gross=fee&&applied.traded>0?path(returns,dates,weights,policy,0).wealth.at(-1):ending;
  const stats=metrics(applied.returns,settings.ppy,settings.rf,settings.confidence);
  return {policy,ending,gross,fees:sum(applied.costs),traded:applied.traded,tradeEvents:applied.tradeEvents,stats,wealth:applied.wealth,drawdown:applied.drawdown};
 });
}
if(typeof self!=='undefined')self.onmessage=({data})=>{
 try{self.postMessage({policies:comparePolicies(data)});}
 catch(error){self.postMessage({error:error.message});}
};

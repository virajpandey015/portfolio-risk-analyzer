import {path} from './engine.mjs';
export function simulate(input){
 const {returns,weights,initial,settings,days,count,block,seed}=input;
 if(![63,126,252].includes(days)||![250,500,1000].includes(count)||![1,5,21].includes(block)||!Number.isInteger(seed)||seed<0||seed>4294967295||!Array.isArray(returns)||returns.length<2)throw Error('Choose supported simulation inputs.');
 let x=seed>>>0;const random=()=>{x=(x+0x6d2b79f5)>>>0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
 const months=settings.ppy===365?30:21,dates=Array.from({length:days},(_,i)=>'2030-'+String(Math.floor(i/months)+1).padStart(2,'0')+'-'+String(i%months+1).padStart(2,'0'));
 const rows=Array.from({length:days+1},()=>[]),terminal=[];
 for(let j=0;j<count;j++){let start=0;const sample=Array.from({length:days},(_,i)=>{if(i%block===0)start=Math.floor(random()*returns.length);return returns[(start+i%block)%returns.length];});const p=path(sample,dates,weights,settings.policy,settings.fee,initial);p.wealth.forEach((v,i)=>rows[i].push(v));terminal.push(p.wealth.at(-1)-1);}
 const quantile=(values,q)=>{const a=[...values].sort((a,b)=>a-b),i=(a.length-1)*q,low=Math.floor(i),fraction=i-low;return a[low]*(1-fraction)+a[Math.min(low+1,a.length-1)]*fraction;};
 return {bands:rows.map(row=>[quantile(row,.05),quantile(row,.5),quantile(row,.95)]),lossFraction:terminal.filter(v=>v< -1e-12).length/count,terminalMedian:quantile(terminal,.5)};
}
if(typeof self!=='undefined')self.onmessage=e=>{try{self.postMessage(simulate(e.data));}catch(error){self.postMessage({error:error.message});}};

// Homepage lab: replays the invented demo for a chosen stocks/bonds split with the research engine.
import {analyze,riskShares,episodes} from './engine.mjs';

// Stocks split 2:1 between Equity and Growth; Gold stays at 10%, as in the demo's 40/20/30/10 default.
export const mixFor=stocks=>[stocks*2/3,stocks/3,90-stocks,10].map(v=>v/100);
const money=v=>'$'+Math.round(v).toLocaleString('en-US'),minus=v=>(v<0?'−':'')+Math.abs(v*100).toFixed(1)+'%';
export const mixLabel=stocks=>'Stocks '+stocks+'% · Bonds '+(90-stocks)+'% · Gold 10%';

export function study(data,stocks){
 const a=analyze(data,mixFor(stocks)),deepest=episodes(a.path.wealth)[0];
 // Same convention as the notebook's risk view: shares at the latest drifted weights.
 const shares=riskShares(a.assetReturns,a.path.weights.at(-1),a.settings.ppy).shares,top=shares.indexOf(Math.max(...shares));
 const endValue=10000*a.path.wealth.at(-1),dropValue=a.metrics.max_drawdown;
 return {wealth:a.path.wealth,trough:deepest?deepest.trough:0,endValue,dropValue,end:money(endValue),drop:minus(dropValue),top:a.data.columns[top]+' · '+Math.round(shares[top]*100)+'%'};
}

// Fixed scale for every mix, so the line visibly calms or swings as the slider moves.
// Every mix samples the same days, so one shape can morph into the next point by point.
const W=600,H=200,LO=.83,HI=1.15,y=v=>4+(HI-v)/(HI-LO)*(H-8);
function shape(r){
 const n=r.wealth.length-1,days=[];for(let i=0;i<n;i+=3)days.push(i);days.push(n);
 return {xs:days.map(i=>i/n*W),ys:days.map(i=>y(r.wealth[i])),lx:r.trough/n*W,ly:y(r.wealth[r.trough]),end:r.endValue,drop:r.dropValue};
}
const points=s=>s.xs.map((x,i)=>x.toFixed(1)+','+s.ys[i].toFixed(1)).join(' ');
export function chart(r){
 const s=shape(r),p=points(s);
 return '<line class="base" x1="0" x2="'+W+'" y1="'+y(1).toFixed(1)+'" y2="'+y(1).toFixed(1)+'"/><polygon class="area" points="0,'+H+' '+p+' '+W+','+H+'"/><polyline class="line" points="'+p+'"/><circle class="low" cx="'+s.lx.toFixed(1)+'" cy="'+s.ly.toFixed(1)+'" r="6"/>';
}

export async function mount(root){
 const input=root.querySelector('#mix'),svg=root.querySelector('svg'),out=root.querySelector('output'),live=root.querySelector('.lab-live');
 const data=await fetch(new URL('./demo.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Demo unavailable.');return r.json();});
 const cache=new Map(),get=stocks=>{if(!cache.has(stocks))cache.set(stocks,study(data,stocks));return cache.get(stocks);};
 const stat=key=>root.querySelector('[data-k='+key+']'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let shown=shape(get(Number(input.value))),frame=0;
 svg.innerHTML=chart(get(Number(input.value)));
 const [area,line,low]=['.area','.line','.low'].map(s=>svg.querySelector(s));
 const paint=s=>{const p=points(s);line.setAttribute('points',p);area.setAttribute('points','0,'+H+' '+p+' '+W+','+H);low.setAttribute('cx',s.lx.toFixed(1));low.setAttribute('cy',s.ly.toFixed(1));stat('end').textContent=money(s.end);stat('drop').textContent=minus(s.drop);};
 // Glide from whatever is on screen now, so a new drag mid-motion redirects instead of restarting.
 const glide=target=>{
  cancelAnimationFrame(frame);
  if(reduce.matches){shown=target;paint(target);return;}
  const from=shown,start=performance.now(),mix=(a,b,e)=>a+(b-a)*e;
  const step=now=>{const t=Math.min(1,(now-start)/220),e=1-(1-t)**3;
   shown={xs:target.xs,ys:from.ys.map((v,i)=>mix(v,target.ys[i],e)),lx:mix(from.lx,target.lx,e),ly:mix(from.ly,target.ly,e),end:mix(from.end,target.end,e),drop:mix(from.drop,target.drop,e)};
   paint(shown);if(t<1)frame=requestAnimationFrame(step);};
  frame=requestAnimationFrame(step);
 };
 const show=announce=>{
  const stocks=Number(input.value),r=get(stocks);
  glide(shape(r));stat('top').textContent=r.top;out.value=mixLabel(stocks);input.setAttribute('aria-valuetext',mixLabel(stocks));
  svg.setAttribute('aria-label','Value of $10,000 over the demo year for '+mixLabel(stocks)+': ended at '+r.end+', worst drop '+r.drop);
  if(announce)live.textContent=mixLabel(stocks)+'. Ended at '+r.end+'. Worst drop '+r.drop+'.';
 };
 input.oninput=()=>show(false);input.onchange=()=>show(true);
 root.querySelector('.lab-control').hidden=false;
}

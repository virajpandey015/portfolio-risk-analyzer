// Homepage product window: replays the invented demo for a chosen stocks/bonds split with the research engine.
import {analyze,riskShares,episodes} from './engine.mjs';

// Stocks split 2:1 between Equity and Growth; Gold stays at 10%, as in the demo's 40/20/30/10 default.
export const mixFor=stocks=>[stocks*2/3,stocks/3,90-stocks,10].map(v=>v/100);
const money=v=>'$'+Math.round(v).toLocaleString('en-US'),signed=v=>(v<0?'−':'+')+money(Math.abs(v));
const minus=v=>(v<0?'−':'')+Math.abs(v*100).toFixed(1)+'%',plus=v=>(v<0?'−':'+')+Math.abs(v*100).toFixed(1)+'%';
// One frame of a stat rolling from text a to text b. Dates and other words switch straight to b.
const num=t=>/^[−+]?\$?[\d,.]+%?$/.test(t)?Number(t.replace('−','-').replace(/[+$,%]/g,'')):NaN;
export function between(a,b,e){
 const v=num(a)+(num(b)-num(a))*e;if(e>=1||a===b||Number.isNaN(v))return b;
 return (v<0?'−':/\+/.test(a+b)?'+':'')+(b.endsWith('%')?Math.abs(v).toFixed(1)+'%':money(Math.abs(v)));
}
export const mixLabel=stocks=>'Stocks '+stocks+'% · Bonds '+(90-stocks)+'% · Gold 10%';

export function study(data,stocks){
 const a=analyze(data,mixFor(stocks)),wealth=a.path.wealth,deepest=episodes(wealth)[0]||{peak:0,trough:0,recovery:null};
 // Same convention as the notebook's risk view: shares at the latest drifted weights.
 const last=a.path.weights.at(-1),shares=riskShares(a.assetReturns,last,a.settings.ppy).shares,top=shares.indexOf(Math.max(...shares));
 const endValue=10000*wealth.at(-1),dropValue=a.metrics.max_drawdown;
 // Each holding's dollar change from the deepest peak to its trough; the parts add up to the drop.
 const by=data.columns.map(()=>0);
 for(let i=deepest.peak+1;i<=deepest.trough;i++)by.forEach((_,j)=>by[j]+=10000*a.path.impacts[i][j]);
 const equal=analyze(data,data.columns.map(()=>1)).path.wealth;
 const shocks=[['Stocks fall 20%',-.2*(last[0]+last[1])],['Bonds fall 6%',-.06*last[2]],['Gold falls 10%',-.1*last[3]]].map(([k,v])=>[k,v*endValue]);
 return {wealth,equal,peak:deepest.peak,trough:deepest.trough,recovery:deepest.recovery,by,shocks,endValue,dropValue,dates:a.data.dates,columns:a.data.columns,
  end:money(endValue),drop:minus(dropValue),growth:plus(wealth.at(-1)-1),low:money(10000*Math.min(...wealth)),
  top:a.data.columns[top]+' · '+Math.round(shares[top]*100)+'%',biggest:Math.max(...a.assetReturns.flat().map(Math.abs))};
}

// Fixed scale for every mix, so the line visibly calms or swings as the slider moves.
// Every mix samples the same days, so one shape can morph into the next point by point.
const W=600,H=200,LO=.83,HI=1.15,y=v=>4+(HI-v)/(HI-LO)*(H-8);
const days=n=>{const d=[];for(let i=0;i<n;i+=3)d.push(i);d.push(n);return d;};
function shape(r){
 const n=r.wealth.length-1,d=days(n);
 return {xs:d.map(i=>i/n*W),ys:d.map(i=>y(r.wealth[i])),lx:r.trough/n*W,ly:y(r.wealth[r.trough]),py:y(r.wealth[r.peak])};
}
const points=s=>s.xs.map((x,i)=>x.toFixed(1)+','+s.ys[i].toFixed(1)).join(' ');
const line=w=>points({xs:days(w.length-1).map(i=>i/(w.length-1)*W),ys:days(w.length-1).map(i=>y(w[i]))});
const base='<line class="base" x1="0" x2="'+W+'" y1="'+y(1).toFixed(1)+'" y2="'+y(1).toFixed(1)+'"/>';
export function chart(r){
 const s=shape(r),p=points(s);
 return base+'<polygon class="area" points="0,'+H+' '+p+' '+W+','+H+'"/><line class="ddh" x1="0" x2="'+W+'" y1="'+s.ly.toFixed(1)+'" y2="'+s.ly.toFixed(1)+'"/><line class="dd" x1="'+s.lx.toFixed(1)+'" x2="'+s.lx.toFixed(1)+'" y1="'+s.py.toFixed(1)+'" y2="'+s.ly.toFixed(1)+'"/><polyline class="line" points="'+p+'"/><line class="xh" x1="0" x2="0" y1="0" y2="'+H+'"/>';
}
const stat=(k,label,v,cls='')=>'<div><dt>'+label+'</dt><dd data-k="'+k+'"'+(cls?' class="'+cls+'"':'')+'>'+v+'</dd></div>';
const bars=(rows,note)=>{const max=Math.max(1,...rows.map(r=>Math.abs(r[1])));return '<ul class="lp-bars">'+rows.map(([k,v])=>'<li><span>'+k+'</span><i><b class="'+(v<0?'neg':'pos')+'" style="width:'+(Math.abs(v)/max*100).toFixed(0)+'%"></b></i><span class="'+(v<0?'neg':'pos')+'">'+signed(v)+'</span></li>').join('')+'</ul><p class="lab-note">'+note+'</p>';};
export const views={
 overview:r=>'<dl class="lab-stats">'+stat('end','Ending value',r.end)+stat('growth','Growth',r.growth,r.endValue<10000?'neg':'pos')+stat('drop','Max drawdown',r.drop,'neg')+stat('low','Lowest value',r.low)+'</dl><svg class="lab-chart" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="Value of $10,000 over the sample year: ended at '+r.end+', worst drop '+r.drop+'">'+chart(r)+'</svg><p class="lab-tip" aria-hidden="true"></p>',
 replay:r=>'<dl class="lab-stats">'+stat('end','Your mix',r.end)+stat('equal','Equal weight',money(10000*r.equal.at(-1)))+stat('gap','Difference',signed(r.endValue-10000*r.equal.at(-1)),r.endValue<10000*r.equal.at(-1)?'neg':'pos')+'</dl><p class="lp-key"><span></span>Your mix <span class="alt"></span>Equal weight</p><svg class="lab-chart tall" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="Your mix and an equal-weight mix replayed over the same sample year">'+base+'<polyline class="line alt" points="'+line(r.equal)+'"/><polyline class="line" points="'+line(r.wealth)+'"/></svg>',
 detective:r=>'<dl class="lab-stats">'+stat('drop','Deepest dip',r.drop,'neg')+stat('peak','Peak',r.dates[r.peak])+stat('trough','Trough',r.dates[r.trough])+stat('rec','Recovered',r.recovery===null?'Not by year end':r.dates[r.recovery])+'</dl><p class="lp-sub">Case file · what drove the dip</p>'+bars(r.columns.map((c,i)=>[c,r.by[i]]),'Contributions add up to the drop from peak to trough. They show which holdings fell, not why.'),
 stress:r=>{const total=r.shocks.reduce((t,s)=>t+s[1],0);return '<dl class="lab-stats">'+stat('end','Value at year end',r.end)+stat('shock','All shocks at once',signed(total),'neg')+stat('after','After shocks',money(r.endValue+total))+'</dl><p class="lp-sub">One-day shocks to the year-end mix</p>'+bars(r.shocks,'Hypothetical moves applied to the year-end holdings. Not a forecast.');},
 data:r=>'<dl class="lp-checks"><div><dt>Price source</dt><dd>Sample prices</dd></div><div><dt>Observations</dt><dd>'+r.wealth.length+' days</dd></div><div><dt>Calendar</dt><dd>252 trading days a year</dd></div><div><dt>Missing prices</dt><dd>None</dd></div><div><dt>Largest one-day move</dt><dd>'+(r.biggest*100).toFixed(1)+'%</dd></div></dl>'
};

export async function mount(root){
 const input=root.querySelector('#mix'),out=root.querySelector('output'),live=root.querySelector('.lab-live'),panel=root.querySelector('[role=tabpanel]'),list=root.querySelector('[role=tablist]');
 const data=await fetch(new URL('./demo.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Demo unavailable.');return r.json();});
 const cache=new Map(),get=stocks=>{if(!cache.has(stocks))cache.set(stocks,study(data,stocks));return cache.get(stocks);};
 const reduce=matchMedia('(prefers-reduced-motion: reduce)'),tabs=[...list.querySelectorAll('[role=tab]')],ind=list.querySelector('.tabind');
 let view='overview',shown=null,painted={},frame=0,svg=null;
 const k=key=>panel.querySelector('[data-k='+key+']');
 const paint=s=>{const p=points(s),[area,dd,ddh,ln]=['.area','.dd','.ddh','.line'].map(q=>svg.querySelector(q));
  ln.setAttribute('points',p);area.setAttribute('points','0,'+H+' '+p+' '+W+','+H);ddh.setAttribute('y1',s.ly.toFixed(1));ddh.setAttribute('y2',s.ly.toFixed(1));
  dd.setAttribute('x1',s.lx.toFixed(1));dd.setAttribute('x2',s.lx.toFixed(1));dd.setAttribute('y1',s.py.toFixed(1));dd.setAttribute('y2',s.ly.toFixed(1));};
 const cells=()=>[...panel.querySelectorAll('[data-k]')],note=()=>{painted=Object.fromEntries(cells().map(n=>[n.dataset.k,n.textContent]));};
 // The final numbers are already in the page; frames only roll them there from what was last on screen.
 // Glide from whatever is on screen now, so a new drag mid-motion redirects instead of restarting.
 const glide=target=>{
  cancelAnimationFrame(frame);
  if(reduce.matches){if(target){shown=target;paint(target);}note();return;}
  const from=shown,old=painted,ends=cells().map(n=>[n,n.textContent]),start=performance.now(),mix=(a,b,e)=>a+(b-a)*e;
  const step=now=>{const t=Math.max(0,Math.min(1,(now-start)/220)),e=1-(1-t)**3;
   for(const [n,end] of ends)n.textContent=between(old[n.dataset.k],end,e);note();
   if(target){shown={xs:target.xs,ys:from.ys.map((v,i)=>mix(v,target.ys[i],e)),lx:mix(from.lx,target.lx,e),ly:mix(from.ly,target.ly,e),py:mix(from.py,target.py,e)};
   paint(shown);}if(t<1)frame=requestAnimationFrame(step);};
  frame=requestAnimationFrame(step);
 };
 const side=stocks=>{for(const [key,v] of [['stocks',stocks],['bonds',90-stocks],['gold',10]]){root.querySelector('[data-mix='+key+']').textContent=v+'%';root.querySelector('[data-bar='+key+']').style.width=v+'%';}};
 const render=()=>{cancelAnimationFrame(frame);const r=get(Number(input.value));panel.innerHTML=views[view](r);svg=view==='overview'?panel.querySelector('svg'):null;shown=svg?shape(r):null;};
 const place=instant=>{const b=tabs.find(t=>t.getAttribute('aria-selected')==='true');ind.style.transition=instant||reduce.matches?'none':'';ind.style.transform='translateX('+b.offsetLeft+'px) scaleX('+b.offsetWidth/100+')';};
 const pick=(tab,focus)=>{const step=tabs.indexOf(tab)-tabs.findIndex(t=>t.dataset.view===view);tabs.forEach(t=>{const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;});view=tab.dataset.view;panel.setAttribute('aria-labelledby',tab.id);render();note();place(false);if(focus)tab.focus();
  // Later tabs arrive from the right, earlier ones from the left; mirrored in right-to-left pages.
  if(step&&!reduce.matches)panel.animate({opacity:[0,1],transform:['translateX('+16*Math.sign(step)*(getComputedStyle(panel).direction==='rtl'?-1:1)+'px)','none']},{duration:180,easing:'cubic-bezier(.23,1,.32,1)'});};
 tabs.forEach((t,i)=>{t.onclick=()=>pick(t);t.onkeydown=e=>{const j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];if(j===undefined)return;e.preventDefault();pick(tabs[(j+tabs.length)%tabs.length],true);};});
 const show=announce=>{
  const stocks=Number(input.value),r=get(stocks);
  if(svg){k('end').textContent=r.end;k('drop').textContent=r.drop;k('growth').textContent=r.growth;k('growth').className=r.endValue<10000?'neg':'pos';k('low').textContent=r.low;svg.setAttribute('aria-label','Value of $10,000 over the sample year for '+mixLabel(stocks)+': ended at '+r.end+', worst drop '+r.drop);glide(shape(r));}else{render();glide(null);}
  side(stocks);out.value='Stocks '+stocks+'%';input.setAttribute('aria-valuetext',mixLabel(stocks));
  if(announce)live.textContent=mixLabel(stocks)+'. Ended at '+r.end+'. Worst drop '+r.drop+'.';
 };
 // Crosshair: point at the chart to read that day's value, as on a quote page.
 const day=d=>new Date(d+'T00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
 const hide=()=>{svg?.classList.remove('hot');panel.querySelector('.lab-tip')?.classList.remove('on');};
 panel.addEventListener('pointermove',e=>{
  if(!svg)return;const b=svg.getBoundingClientRect(),f=(e.clientX-b.left)/b.width;
  if(f<0||f>1||e.clientY<b.top||e.clientY>b.bottom)return hide();
  const r=get(Number(input.value)),n=r.wealth.length-1,i=Math.round(f*n),x=(i/n*W).toFixed(1),xh=svg.querySelector('.xh'),tip=panel.querySelector('.lab-tip');
  xh.setAttribute('x1',x);xh.setAttribute('x2',x);svg.classList.add('hot');
  tip.textContent=day(r.dates[i])+' · '+money(10000*r.wealth[i]);const pb=panel.getBoundingClientRect();tip.style.top=(b.top-pb.top+6)+'px';
  tip.style.left=Math.min(Math.max(b.left-pb.left+i/n*b.width,70),panel.clientWidth-70)+'px';tip.classList.add('on');
 });
 panel.addEventListener('pointerleave',hide);
 input.oninput=()=>show(false);input.onchange=()=>show(true);
 svg=panel.querySelector('svg');shown=shape(get(Number(input.value)));note();
 list.hidden=false;root.querySelector('.lab-control').hidden=false;place(true);
 addEventListener('resize',()=>place(true));document.fonts?.ready.then(()=>place(true));
}

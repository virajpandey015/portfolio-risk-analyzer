export const $=(s,root=document)=>root.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const pct=(n,d=1)=>Number.isFinite(n)?(Number((n*100).toFixed(d))===0?(0).toFixed(d):(n*100).toFixed(d)).replace('-', '−')+'%':'—';
export const num=(n,d=0)=>Number.isFinite(n)?(Number(n.toFixed(d))===0?0:n).toLocaleString(undefined,{maximumFractionDigits:d,minimumFractionDigits:d}).replace('-', '−'):'—';
export function money(n,currency='USD',d=0){
 if(!Number.isFinite(n))return '—';
 const sign=Number(n.toFixed(d))<0?'−':'';
 return sign+({USD:'$',EUR:'€',GBP:'£',INR:'₹',Units:''}[currency]??currency+' ')+num(Math.abs(n),d);
}
export function download(name,text,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>{const numeric=typeof c==='number'||/^[−+\-]?[$€£₹]?\d[\d,.]*%?$/.test(String(c));return '<td'+(numeric?' class="numeric'+(/^[−-]/.test(String(c))?' loss':'')+'"':'')+'>'+esc(c)+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div>';}
export function metric(label,value){return '<div class="metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';}
export function errorBox(node,error){node.textContent=error.message||String(error);node.className='error';}
const chartDomains=new WeakMap();
function extremes(values,start,end){
 let low=start,high=start;
 for(let i=start+1;i<end;i++){
  if(values[i]<values[low])low=i;
  if(values[i]>values[high])high=i;
 }
 return low<=high?[low,high]:[high,low];
}
function chartDomain(series,count){
 const cached=chartDomains.get(series);
 if(cached?.count===count)return cached;
 let low=Infinity,high=-Infinity;
 const step=Math.max(1,Math.ceil(count/600));
 const bins=series.map(({values})=>{
  for(const value of values){
   if(!Number.isFinite(value))throw Error('Chart values must be finite.');
   low=Math.min(low,value);high=Math.max(high,value);
  }
  const sample=[];
  if(step>1)for(let start=1;start<values.length-1;start+=step)sample.push(extremes(values,start,Math.min(start+step,values.length-1)));
  return sample;
 });
 const result={count,low,high,step,bins};
 chartDomains.set(series,result);
 return result;
}
function plotIndices(values,last,step,bins){
 if(step===1)return Array.from({length:last+1},(_,i)=>i);
 const points=[0];
 for(let start=1;start<last;start+=step){
  const end=Math.min(start+step,last);
  const [first,second]=end===start+step?bins[(start-1)/step]:extremes(values,start,end);
  points.push(first);
  if(second!==first)points.push(second);
 }
 if(last>0)points.push(last);
 return points;
}
let chartCounter=0;
export function chart(series,dates,{percent=false,height=360,through=dates.length-1,interactive=true}={}){
 const last=Math.min(dates.length-1,Math.floor(through),...series.map(s=>s.values.length-1));
 if(!series.length||last<0)return '<p class="empty">No chart observations in this range.</p>';
 const width=interactive?(typeof document==='undefined'?960:Math.min(960,Math.max(320,document.querySelector('#page')?.clientWidth||960))):680;
 const pad=interactive?42:72;
 let {low,high,step,bins}=chartDomain(series,dates.length);
 if(low===high){const margin=Math.max(Math.abs(low)*.01,percent?.001:.01);low-=margin;high+=margin;}
 const span=high-low,x=i=>pad+i*(width-pad*2)/Math.max(1,dates.length-1),y=v=>height-pad-(v-low)/span*(height-pad*2);
 const axisDecimals=percent?(span<.01?2:span<.2?1:0):(span<1?3:span<10?2:span<100?1:0),compact=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
 const axis=v=>percent?pct(v,axisDecimals):Math.abs(v)>=1e12?v.toExponential(1).replace('e+','e'):Math.abs(v)>=100000?compact.format(v):num(v,axisDecimals);
 const id='portfolio-chart-'+(++chartCounter),label=series.map(s=>s.name).join(' compared with '),color=(s,j)=>s.color||'var(--series-'+j%3+')';
 let svg='<svg class="chart" viewBox="0 0 '+width+' '+height+'" role="img"'+(interactive?' tabindex="0"':'')+' aria-label="'+esc(label)+'"'+(interactive?' aria-describedby="'+id+'-help"':'')+'>';
 for(let i=0;i<4;i++){const v=low+span*i/3;svg+='<line x1="'+pad+'" x2="'+(width-pad)+'" y1="'+y(v)+'" y2="'+y(v)+'" class="chart-gridline" stroke="#dfe1d4"/><text x="0" y="'+(y(v)+4)+'">'+esc(axis(v))+'</text>';}
 series.forEach((s,j)=>{
  const points=plotIndices(s.values,last,step,bins[j]).map(i=>x(i)+','+y(s.values[i]));
  svg+='<polyline fill="none" stroke="'+color(s,j)+'"'+(s.dash?' stroke-dasharray="2 5"':'')+' stroke-width="2" points="'+points.join(' ')+'"/>';
 });
 svg+='<g class="chart-cursor" hidden aria-hidden="true"><line y1="'+pad+'" y2="'+(height-pad)+'"/><g>'+series.map((s,j)=>'<circle r="4" fill="'+color(s,j)+'"/>').join('')+'</g></g><text x="'+pad+'" y="'+(height-7)+'">'+esc(dates[0])+'</text><text text-anchor="end" x="'+(width-pad)+'" y="'+(height-7)+'">'+esc(dates.at(-1))+'</text></svg>';
 const legend='<div class="chart-legend">'+series.map((s,j)=>'<span><i style="background:'+color(s,j)+'"></i>'+esc(s.name)+'</span>').join('')+'</div>';
 if(!interactive)return '<figure class="report-chart">'+svg+legend+'</figure>';
 if(typeof document!=='undefined')queueMicrotask(()=>{const host=document.getElementById(id);if(host)inspectChart(host,series,dates,{last,x,y,width,percent});});
 return '<figure class="interactive-chart" id="'+id+'">'+svg+'<div class="chart-tooltip" hidden></div><div class="chart-legend">'+series.map((s,j)=>'<span><i style="background:'+color(s,j)+'"></i>'+esc(s.name)+'</span>').join('')+'</div><button type="button" class="quiet chart-inspect" aria-expanded="false" aria-controls="'+id+'-controls" aria-label="Inspect chart values: '+esc(label)+'">Inspect chart values</button><div class="chart-controls" id="'+id+'-controls" hidden><p id="'+id+'-help" class="muted">Move over the plot, tap a point, or use the observation slider. Arrow keys and Home/End work on the plot too.</p><label>Observation<input type="range" min="0" max="'+last+'" value="'+last+'" aria-label="Observation in '+esc(label)+'"></label><div class="chart-readout" role="status"></div><button type="button" class="quiet chart-download">Download chart values</button></div></figure>';
}
function inspectChart(host,series,dates,{last,x,y,width,percent}){
 const svg=$('svg',host),toggle=$('.chart-inspect',host),controls=$('.chart-controls',host),range=$('input[type=range]',host),cursor=$('.chart-cursor',host),tooltip=$('.chart-tooltip',host),readout=$('.chart-readout',host);let index=last;
 const text=i=>dates[i]+' · '+series.map(s=>s.name+': '+(percent?pct(s.values[i],Math.abs(s.values[i])>0&&Math.abs(s.values[i])<.0001?4:2):Math.abs(s.values[i])>0&&Math.abs(s.values[i])<.00001?s.values[i].toExponential(4):num(s.values[i],2))).join(' · ');
 function select(i,keyboard=false){
  index=Math.max(0,Math.min(last,Math.round(i)));range.value=index;range.setAttribute('aria-valuetext',text(index));
  cursor.removeAttribute('hidden');const line=$('line',cursor);line.setAttribute('x1',x(index));line.setAttribute('x2',x(index));
  cursor.querySelectorAll('circle').forEach((point,j)=>{point.setAttribute('cx',x(index));point.setAttribute('cy',y(series[j].values[index]));});
  readout.setAttribute('aria-live',keyboard?'polite':'off');readout.textContent=text(index);tooltip.textContent=text(index);
 }
 function open(value){controls.hidden=!value;toggle.setAttribute('aria-expanded',String(value));if(value){select(index,true);tooltip.hidden=true;}else{cursor.setAttribute('hidden','');tooltip.hidden=true;}}
 toggle.onclick=()=>{open(controls.hidden);if(!controls.hidden)range.focus();};
 range.oninput=()=>select(Number(range.value),true);
 const point=e=>{const bounds=svg.getBoundingClientRect(),pad=42;return ((e.clientX-bounds.left)/bounds.width*width-pad)/(width-pad*2)*Math.max(1,dates.length-1);};
 svg.onpointermove=e=>{select(point(e));tooltip.hidden=!controls.hidden;};
 svg.onpointerleave=()=>{tooltip.hidden=true;if(controls.hidden)cursor.setAttribute('hidden','');};
 svg.onpointerdown=e=>{select(point(e));open(true);};
 svg.onkeydown=e=>{const next={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:last}[e.key];if(next!==undefined){e.preventDefault();open(true);select(next,true);}};
 host.onkeydown=e=>{if(e.key==='Escape'){open(false);toggle.focus();}};
 $('.chart-download',host).onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{const {csv}=await import('./engine.mjs');download('chart_values.csv',csv(['Observation',...series.map(s=>s.name)],dates.slice(0,last+1).map((date,i)=>[date,...series.map(s=>s.values[i])])),'text/csv');}catch{readout.textContent='Chart values could not be downloaded. Reopen this view and try again.';}finally{button.disabled=false;}};
 select(last);cursor.setAttribute('hidden','');
}

export function richText(node,text){
 node.replaceChildren();
 for(const line of String(text).split('\n')){
  const heading=line.match(/^#{1,4}\s+(.+)/),element=document.createElement(heading?'h3':'div'),value=heading?heading[1]:line.replace(/^\s*[-*]\s+/,'• ');
  element.style.cssText=heading?'font-size:18px;margin:16px 0 7px':'min-height:8px;white-space:pre-wrap';
  const pieces=value.split(/(\*\*[^*]+\*\*)/g);
  for(const piece of pieces){if(piece.startsWith('**')&&piece.endsWith('**')){const strong=document.createElement('b');strong.textContent=piece.slice(2,-2);element.append(strong);}else element.append(document.createTextNode(piece));}
  node.append(element);
 }
}

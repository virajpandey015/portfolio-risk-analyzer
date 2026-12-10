export const $=(s,root=document)=>root.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const pct=(n,d=1)=>Number.isFinite(n)?(n*100).toFixed(d)+'%':'—';
export const num=(n,d=0)=>Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
export function download(name,text,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
export function metric(label,value){return '<div class="metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';}
export function errorBox(node,error){node.textContent=error.message||String(error);node.className='error';}
export function chart(series,dates,{percent=false,height=260}={}){
 const width=typeof document===\u0027undefined\u0027?960:Math.min(960,Math.max(320,document.querySelector(\u0027#page\u0027)?.clientWidth||960)),pad=42,all=series.flatMap(s=>s.values),low=Math.min(...all),high=Math.max(...all),span=high-low||1;
 const x=i=>pad+i*(width-pad*2)/Math.max(1,dates.length-1),y=v=>height-pad-(v-low)/span*(height-pad*2);
 const step=Math.max(1,Math.ceil(dates.length/1200));
 let svg='<svg class="chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+esc(series.map(s=>s.name).join(' compared with '))+'">';
 for(let i=0;i<4;i++){const v=low+span*i/3;svg+='<line x1="'+pad+'" x2="'+(width-pad)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dfe1d4"/><text x="0" y="'+(y(v)+4)+'">'+esc(percent?pct(v,0):num(v))+'</text>';}
 series.forEach((s,j)=>{let points=[];for(let i=0;i<s.values.length;i+=step)points.push(x(i)+','+y(s.values[i]));const last=s.values.length-1;if(last%step)points.push(x(last)+','+y(s.values[last]));svg+='<polyline fill="none" stroke="'+(s.color||['#3f7569','#ae8b4e','#ad7258'][j%3])+'" stroke-width="2" points="'+points.join(' ')+'"/>';});
 svg+='<text x="'+pad+'" y="'+(height-7)+'">'+esc(dates[0])+'</text><text text-anchor="end" x="'+(width-pad)+'" y="'+(height-7)+'">'+esc(dates.at(-1))+'</text></svg>';
 return svg+'<div class="chart-legend">'+series.map((s,j)=>'<span><i style="background:'+(s.color||['#3f7569','#ae8b4e','#ad7258'][j%3])+'"></i>'+esc(s.name)+'</span>').join('')+'</div>';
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

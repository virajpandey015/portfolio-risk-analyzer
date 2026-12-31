// Rolling numbers, shared by the homepage demo and the workspace.
const read=text=>{const m=/^([−+]?)(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\D*|\s.*)$/.exec(text);
 return m&&{value:(m[1]==='−'?-1:1)*Number(m[3].replaceAll(',','')+(m[4]??'')),before:m[2],after:m[5],places:m[4]?m[4].length-1:0};};
// One frame, e from 0 to 1, of text a rolling to text b in b's own format. Dates, words and unlike formats switch straight to b.
export function between(a,b,e){
 const from=read(a),to=read(b);
 if(e>=1||!from||!to||from.before!==to.before||from.after!==to.after||from.places!==to.places)return b;
 const value=from.value+(to.value-from.value)*e,places=to.places;
 return (value<0?'−':/^\+/.test(a)||/^\+/.test(b)?'+':'')+to.before+Math.abs(value).toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places,useGrouping:(a+b).includes(',')})+to.after;
}
// What el shows now, even mid-roll.
const shown=el=>el.dataset.roll??el.textContent,frames=new WeakMap();
// el already holds its final text, so readers, copying and screen readers never meet a half-way number. The roll is drawn over it from data-roll.
function roll(el,from){
 cancelAnimationFrame(frames.get(el));delete el.dataset.roll;const to=el.textContent;
 if(from===undefined||between(from,to,0)===to||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const start=performance.now(),step=now=>{
  const t=Math.max(0,Math.min(1,(now-start)/220));if(t===1){delete el.dataset.roll;return;}
  el.dataset.roll=between(from,to,1-(1-t)**3);frames.set(el,requestAnimationFrame(step));
 };
 step(start);
}
// Rolls the figures matching selector inside box. Call keep() before they change or are cleared, and roll() once the new ones are in.
export function rolling(box,selector='.metric strong'){
 let last=[];const figures=()=>[...box.querySelectorAll(selector)];
 return {keep(){const now=figures();if(now.length)last=now.map(shown);},roll(){figures().forEach((el,i)=>roll(el,last[i]));}};
}

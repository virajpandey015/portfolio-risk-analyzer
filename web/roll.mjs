// Rolling numbers, shared by the homepage demo and the workspace.
const read=text=>{const m=/^([−+]?)(\D*?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\D*)$/.exec(text);
 return m&&{value:(m[1]==='−'?-1:1)*Number(m[3].replaceAll(',','')+(m[4]??'')),before:m[2],after:m[5],places:m[4]?m[4].length-1:0};};
// One frame, e from 0 to 1, of text a rolling to text b in b's own format. Dates, words and unlike formats switch straight to b.
export function between(a,b,e){
 const from=read(a),to=read(b);
 if(e>=1||!from||!to||from.before!==to.before||from.after!==to.after||from.places!==to.places)return b;
 const value=from.value+(to.value-from.value)*e,places=to.places;
 return (value<0?'−':/^\+/.test(a)||/^\+/.test(b)?'+':'')+to.before+Math.abs(value).toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places,useGrouping:(a+b).includes(',')})+to.after;
}

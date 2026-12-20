// Read the selected .xlsx worksheet locally: no formula evaluation, macros or network requests.
import {crc32} from './archive.mjs';
const maxPart=8*1024*1024,maxFile=8*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
const fail=()=>Error('This workbook could not be read. Save the holdings sheet as CSV and try again.');
function zipEntries(buffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer),entries=new Map();
 if(bytes.length>maxFile||bytes.length<22)throw fail();
 let end=bytes.length-22;
 for(;end>=Math.max(0,bytes.length-65557);end--){if(view.getUint32(end,true)===0x06054b50&&end+22+view.getUint16(end+20,true)===bytes.length)break;}
 if(end<Math.max(0,bytes.length-65557)||view.getUint16(end+4,true)!==0||view.getUint16(end+6,true)!==0)throw fail();
 const count=view.getUint16(end+10,true),centralOffset=view.getUint32(end+16,true),centralSize=view.getUint32(end+12,true);
 if(!count||count!==view.getUint16(end+8,true)||count>2000||centralOffset+centralSize>end)throw fail();
 let offset=centralOffset;
 for(let i=0;i<count;i++){
  if(offset+46>end||view.getUint32(offset,true)!==0x02014b50)throw fail();
  const crc=view.getUint32(offset+16,true),flags=view.getUint16(offset+8,true),method=view.getUint16(offset+10,true),length=view.getUint32(offset+20,true),size=view.getUint32(offset+24,true);
  const nameLength=view.getUint16(offset+28,true),extra=view.getUint16(offset+30,true),comment=view.getUint16(offset+32,true),local=view.getUint32(offset+42,true);
  const next=offset+46+nameLength+extra+comment;
  if(next>end||local+30>centralOffset||entries.size>2000)throw fail();
  const name=decoder.decode(bytes.subarray(offset+46,offset+46+nameLength));
  if(entries.has(name))throw fail();
  entries.set(name,{crc,flags,method,length,size,local});offset=next;
 }
 return async name=>{
  const entry=entries.get(name);
  if(!entry||entry.flags&1||entry.size>maxPart||entry.length>maxFile||![0,8].includes(entry.method))throw fail();
  const {local,length,size,method,crc}=entry;
  if(view.getUint32(local,true)!==0x04034b50)throw fail();
  const first=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
  if(first+length>centralOffset)throw fail();
  const packed=bytes.subarray(first,first+length);
  if(method===0){if(packed.length!==size||crc32(packed)!==crc)throw fail();return decoder.decode(packed);}
  // The advertised ZIP size is untrusted. Stop decompression if it exceeds the bounded destination.
  const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const output=new Uint8Array(size);let written=0;
  try{
   while(true){const {done,value}=await reader.read();if(done)break;if(written+value.length>size){await reader.cancel();throw fail();}output.set(value,written);written+=value.length;}
  }finally{reader.releaseLock();}
  if(written!==size||crc32(output)!==crc)throw fail();
  return decoder.decode(output);
 };
}
function xml(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw fail();
 const document=new DOMParser().parseFromString(text,'application/xml');
 if(document.getElementsByTagName('parsererror').length)throw fail();
 return document;
}
const all=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
const stringValue=node=>all(node,'t').filter(t=>t.parentElement?.localName!=='rPh').map(t=>t.textContent).join('');
function part(target){
 if(!target)throw fail();
 const url=new URL(target,'https://workbook.invalid/xl/workbook.xml');
 if(url.origin!=='https://workbook.invalid'||url.search||url.hash)throw fail();
 return decodeURIComponent(url.pathname.slice(1));
}
function columnIndex(reference){
 const letters=reference?.match(/^[A-Z]+/)?.[0];
 if(!letters)return null;
 return [...letters].reduce((index,letter)=>index*26+letter.charCodeAt(0)-64,0)-1;
}
function worksheetTable(document,shared){
 const rows=[];let width=0;
 for(const row of all(document,'row')){
  const record=[];let next=0;
  for(const cell of all(row,'c')){
   const index=columnIndex(cell.getAttribute('r'))??next;next=index+1;
   const type=cell.getAttribute('t'),raw=all(cell,'v')[0]?.textContent??'';
   const value=type==='s'&&/^\d+$/.test(raw)?shared[Number(raw)]??'':type==='inlineStr'?stringValue(cell):raw;
   if(!value.trim())continue;
   if(index<0||index>=100)throw Error('Use a holdings sheet with at most 100 columns.');
   record[index]=value;width=Math.max(width,index+1);
  }
  if(record.some(cell=>cell?.trim()))rows.push(record);
  if(rows.length>1050)throw Error('Use a holdings sheet with up to 1,000 positions plus header rows.');
 }
 if(!rows.length||width<2)throw Error('This worksheet has no holdings table. Choose another sheet or paste your holdings.');
 const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
 // TSV preserves values and avoids ambiguities with comma-formatted amounts.
 const table=rows.map(row=>Array.from({length:width},(_,i)=>quote(row[i])).join('\t')).join('\n');
 if(new TextEncoder().encode(table).length>5000000)throw Error('Use a smaller holdings sheet (up to 5 MB of table data).');
 return table;
}
export async function openWorkbook(buffer){
 try{
  const read=zipEntries(buffer),workbook=xml(await read('xl/workbook.xml')),relationships=xml(await read('xl/_rels/workbook.xml.rels'));
  const links=new Map(all(relationships,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r]));
  const sheets=all(workbook,'sheet').filter(s=>!['hidden','veryHidden'].includes(s.getAttribute('state'))).map(sheet=>{
   const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
   const link=links.get(id);
   return link?.getAttribute('Type')?.endsWith('/worksheet')?{name:sheet.getAttribute('name'),file:part(link.getAttribute('Target'))}:null;
  }).filter(Boolean);
  if(!sheets.length||sheets.length>100)throw fail();
  const stringLink=[...links.values()].find(r=>r.getAttribute('Type')?.endsWith('/sharedStrings'));
  const shared=stringLink?all(xml(await read(part(stringLink.getAttribute('Target')))),'si').map(stringValue):[];
  return {sheets:sheets.map(s=>s.name),async table(index){if(!sheets[index])throw fail();return worksheetTable(xml(await read(sheets[index].file)),shared);}};
 }catch(error){throw Error(error.message?.startsWith('Use a holdings')?error.message:fail().message);}
}

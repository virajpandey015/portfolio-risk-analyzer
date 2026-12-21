const session=crypto.randomUUID();
let statusPromise=null;
export async function connected(){
 const pending=statusPromise??=fetch('/api/coach',{signal:AbortSignal.timeout(7000)}).then(response=>{
  if(!response.ok)throw Error('Connection check failed.');
  return response.json();
 }).catch(()=>({enabled:false}));
 const result=await pending;if(result?.enabled!==true&&statusPromise===pending)statusPromise=null;return result?.enabled===true;
}
export async function ask(payload,signal){
 const timeout=AbortSignal.timeout(45000);
 const response=await fetch('/api/coach',{method:'POST',headers:{'Content-Type':'application/json','x-session-id':session},body:JSON.stringify({...payload,consent:true}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'The assistant is unavailable.');
 if(typeof data.text!=='string'||!data.text.trim())throw Error('The assistant returned an empty reply. Try sending again.');
 return data.text;
}

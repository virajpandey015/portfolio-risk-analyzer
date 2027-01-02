// Shared by the account endpoints. The underscore keeps Vercel from serving this file at a web address.
export const accountsOn=()=>process.env.ACCOUNTS_ON==='true';
// Every answer costs the owner money, so the AI is only for people who signed in.
export const aiOn=()=>accountsOn()&&Boolean(process.env.OPENAI_API_KEY);
export function cookies(req){
 return (req.headers.cookie||'').split(/;\s*/).filter(Boolean).map(pair=>{const at=pair.indexOf('=');return {name:pair.slice(0,at),value:pair.slice(at+1)};});
}
export const cookie=(req,name)=>cookies(req).find(c=>c.name===name)?.value;
// The library's own cookies can be read by page scripts, so every cookie goes through here instead.
export function setCookie(res,name,value,maxAge){
 // Every value we store is base64url, a listed address or a flag, so none needs escaping.
 res.appendHeader('Set-Cookie',name+'='+value+'; Max-Age='+maxAge+'; Path=/; HttpOnly; Secure; SameSite=Lax');
}
// Browsers always send Origin on a POST. Refuse a request without one, so no other site can act for a customer.
export function sameOrigin(req){
 const {origin,host}=req.headers;
 return Boolean(origin&&host)&&(origin==='https://'+host||origin==='http://'+host);
}
// The age question comes before every way in. When someone can't go on, this sends the reply and returns false.
export function ageAllowed(req,res,{month,year}){
 // Months since the birth month. The month someone turns 13 is refused, because we don't ask for the day.
 const now=new Date(),months=(now.getUTCFullYear()-year)*12+now.getUTCMonth()+1-month;
 if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(year)||months<0||months>1440){res.status(400).json({error:'Choose the month and year you were born.'});return false;}
 // The answer itself is never stored or logged. The flag stops a second try with another date for a day.
 const refused=cookie(req,'pl-demo');if(!refused&&months>156)return true;
 if(!refused)setCookie(res,'pl-demo','1',86400);
 res.status(403).json({error:'You can’t create an account right now. The demo on the homepage is open to everyone.'});return false;
}
// For the private usage report. A problem or a slow reply here never stops the sign-in.
export async function recordSignIn(client){
 try{const {error}=await client.from('events').insert({action:'signed_in'}).abortSignal(AbortSignal.timeout(2000));if(error)report('usage',error);}catch(error){report('usage',error);}
}
// For the server log only. These messages describe the fault and never carry a name, email or birth date.
export const report=(where,error)=>console.error('accounts '+where+':',error?.code||error?.status||'',error?.message||'');
export async function supabase(req,res){
 // Loaded here so the site never touches the login library while accounts are off.
 const {createServerClient}=await import('@supabase/ssr');
 return createServerClient(process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY,{
  cookies:{getAll:()=>cookies(req),setAll:list=>{for(const {name,value,options} of list)setCookie(res,name,value,options.maxAge);}}
 });
}
// Who is asking, or null when signed out. An outage or a rate limit is not "signed out", so it throws instead of guessing.
export async function customer(client){
 const {data:{user},error}=await client.auth.getUser();
 if(error&&(!(error.status>=400&&error.status<500)||error.status===429))throw error;
 return user;
}
export function unreachable(res,where,error){
 report(where,error);
 // A rate limit while renewing makes the library drop the login. Keep it, so Retry works. A renewed login still goes out.
 res.setHeader('Set-Cookie',[res.getHeader('Set-Cookie')||[]].flat().filter(line=>!line.includes('; Max-Age=0;')));
 return res.status(503).json({error:'We can’t reach accounts right now.'});
}

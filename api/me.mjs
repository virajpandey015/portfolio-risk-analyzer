import {accountsOn,report,supabase} from './_session.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 // Only the exact word turns accounts on, so a typo or "false" leaves them off.
 const reply={accounts:accountsOn(),ai:Boolean(process.env.OPENAI_API_KEY),user:null};
 if(!reply.accounts)return res.status(200).json(reply);
 try{
  const {data:{user},error}=await (await supabase(req,res)).auth.getUser();
  // A refused session means signed out. An outage or a rate limit does not, so say so instead of guessing.
  if(error&&(!(error.status>=400&&error.status<500)||error.status===429))throw error;
  if(user)reply.user={id:user.id,name:user.user_metadata?.full_name||user.user_metadata?.name||'',email:user.email||''};
  return res.status(200).json(reply);
 }catch(error){
  report('me',error);
  // A rate limit while renewing makes the library drop the login. Keep it, so Retry works. A renewed login still goes out.
  res.setHeader('Set-Cookie',[res.getHeader('Set-Cookie')||[]].flat().filter(line=>!line.includes('; Max-Age=0;')));
  return res.status(503).json({error:'We can’t reach accounts right now.'});
 }
}

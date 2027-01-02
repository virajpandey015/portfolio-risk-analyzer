import {accountsOn,customer,supabase,unreachable} from './_session.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 // Only the exact word turns accounts on, so a typo or "false" leaves them off.
 const reply={accounts:accountsOn(),ai:Boolean(process.env.OPENAI_API_KEY),user:null};
 if(!reply.accounts)return res.status(200).json(reply);
 // Email sign-in is offered only once its bot check is set up. This key is public; its secret stays at Supabase.
 reply.emailKey=process.env.TURNSTILE_SITE_KEY;
 try{
  const user=await customer(await supabase(req,res));
  if(user)reply.user={id:user.id,name:user.user_metadata?.full_name||user.user_metadata?.name||'',email:user.email||''};
  return res.status(200).json(reply);
 }catch(error){return unreachable(res,'me',error);}
}

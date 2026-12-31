import {accountsOn,cookie,report,setCookie,supabase} from './_session.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 // Set only after the age question, and gone after 10 minutes. No cookie means this sign-in did not start on our page.
 const wanted=cookie(req,'pl-start'),{code,error:refused,error_code:reason}=req.query;
 const goTo=problem=>res.status(303).setHeader('Location','/'+(problem?'?signin='+problem:'')+'#/'+(/^[a-z]+\/[a-z]+$/.test(wanted)?wanted:'understanding/overview')).end();
 setCookie(res,'pl-start','',0);
 if(refused==='access_denied')return goTo('cancelled');
 if(!wanted||typeof code!=='string'){report('callback',{code:!wanted?'no_start_cookie':/^[a-z_]{1,60}$/.test(reason)?reason:'no_code'});return goTo('failed');}
 try{
  const client=await supabase(req,res),{error}=await client.auth.exchangeCodeForSession(code);
  if(error)throw error;
  // For the private usage report. A problem or a slow reply here never stops the sign-in.
  try{const {error}=await client.from('events').insert({action:'signed_in'}).abortSignal(AbortSignal.timeout(2000));if(error)report('usage',error);}catch(error){report('usage',error);}
  return goTo();
 }catch(error){report('callback',error);return goTo('failed');}
}

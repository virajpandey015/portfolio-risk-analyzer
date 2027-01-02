import {accountsOn,ageAllowed,recordSignIn,report,sameOrigin,supabase} from './_session.mjs';
// Sign in with an email and password. One emailed code both creates an account and replaces a forgotten password,
// so no reply reveals who has an account, and nobody can choose a password for an email they can't read.
const mismatch=[400,'That email and password don’t match. If you forgot the password or never set one, use “Email me a code”.'];
const problems={
 captcha_failed:[400,'The bot check didn’t pass. Try again.'],
 invalid_credentials:mismatch,email_not_confirmed:mismatch,
 otp_expired:[400,'That code is wrong or has expired. Check it, or send another.'],
 weak_password:[400,'That password is too easy to guess. Send another code, then choose a different one.'],
 email_address_invalid:[400,'Check the email address.'],
 validation_failed:[400,'Check the email address.']
};
function refuse(res,step,error){
 const [status,message]=problems[error.code]||(error.status===429?[429,'Too many tries. Wait a minute, then try again.']:[503,'We can’t reach accounts right now. Try again in a minute.']);
 if(status===503)report('email '+step,{code:error.code,status:error.status});
 return res.status(status).json({error:message});
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn()||!process.env.TURNSTILE_SITE_KEY)return res.status(404).json({error:'Email sign-in is not available.'});
 if(req.method!=='POST')return res.status(405).setHeader('Allow','POST').json({error:'Use the sign-in page.'});
 if(!sameOrigin(req))return res.status(403).json({error:'Sign in from this website.'});
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{}
 const {step,email,password,code,captchaToken}=body||{},text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max;
 if(!['code','password','finish'].includes(step))return res.status(400).json({error:'Reload the page and try again.'});
 if(!text(email,254)||!/^[^\s@]+@[^\s@]+$/.test(email))return res.status(400).json({error:'Check the email address.'});
 // Supabase can't store more than 72 bytes of a password.
 if(step!=='code'&&(!text(password,72)||Buffer.byteLength(password)>72))return res.status(400).json({error:'Enter a password of up to 72 characters.'});
 if(step==='finish'){
  if(password.length<10)return res.status(400).json({error:'Use at least 10 characters for your password.'});
  if(!/^\d{8}$/.test(code))return res.status(400).json({error:'Enter the 8-digit code from the email.'});
 }else{
  if(!ageAllowed(req,res,body))return;
  if(!text(captchaToken,2048))return refuse(res,step,{code:'captcha_failed'});
 }
 try{
  const client=await supabase(req,res);
  if(step==='code'){
   const {error}=await client.auth.signInWithOtp({email,options:{captchaToken}});
   return error?refuse(res,step,error):res.status(200).json({sent:true});
  }
  const {error}=await (step==='password'?client.auth.signInWithPassword({email,password,options:{captchaToken}}):client.auth.verifyOtp({email,token:code,type:'email'}));
  if(error)return refuse(res,step,error);
  if(step==='finish'){
   // This also signs out every other device, so a stolen password stops working everywhere.
   const {error}=await client.auth.updateUser({password});
   if(error&&error.code!=='same_password'){res.removeHeader('Set-Cookie');return refuse(res,step,error);}
  }
  await recordSignIn(client);
  return res.status(200).json({signedIn:true});
 }catch(error){res.removeHeader('Set-Cookie');return refuse(res,step,error);}
}

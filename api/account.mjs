import {accountsOn,cookies,customer,sameOrigin,setCookie,supabase,unreachable} from './_session.mjs';
// POST signs this browser out. DELETE removes the account and everything saved in it.
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(!['POST','DELETE'].includes(req.method))return res.status(405).setHeader('Allow','POST, DELETE').json({error:'Use the account page.'});
 if(!sameOrigin(req))return res.status(403).json({error:'Use the account page on this website.'});
 if(req.method==='DELETE'){
  let owner;try{owner=(typeof req.body==='string'?JSON.parse(req.body):req.body)?.owner;}catch{}
  try{
   const client=await supabase(req,res),user=await customer(client);
   if(!user)return res.status(401).json({error:'You are signed out. If you just deleted your account, it is gone. Otherwise, sign in and try again.'});
   // Another tab may have signed in as someone else. Never delete an account the person isn't looking at.
   if(user.id!==owner)return res.status(403).json({error:'A different account is signed in now. Reload the page first.'});
   const {error}=await client.rpc('delete_account');if(error)throw error;
  }catch(error){return unreachable(res,'delete',error);}
 }
 // Ends this device's session at Supabase. If that fails, the cookies below still go, so this browser is signed out.
 else try{await (await supabase(req,res)).auth.signOut({scope:'local'});}catch{}
 res.removeHeader('Set-Cookie');
 for(const {name} of cookies(req))if(name.startsWith('sb-'))setCookie(res,name,'',0);
 return res.status(200).json({signedOut:true});
}

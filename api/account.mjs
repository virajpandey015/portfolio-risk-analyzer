import {accountsOn,cookies,sameOrigin,setCookie,supabase} from './_session.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(req.method!=='POST')return res.status(405).setHeader('Allow','POST').json({error:'Use the sign-out button.'});
 if(!sameOrigin(req))return res.status(403).json({error:'Sign out from this website.'});
 // Ends this device's session at Supabase. If that fails, the cookies below still go, so this browser is signed out.
 try{await (await supabase(req,res)).auth.signOut({scope:'local'});}catch{}
 res.removeHeader('Set-Cookie');
 for(const {name} of cookies(req))if(name.startsWith('sb-'))setCookie(res,name,'',0);
 return res.status(200).json({signedOut:true});
}

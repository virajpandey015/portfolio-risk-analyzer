import {accountsOn,ageAllowed,report,sameOrigin,setCookie,supabase} from './_session.mjs';
const providers=['google'];
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(req.method!=='POST')return res.status(405).setHeader('Allow','POST').json({error:'Use the sign-in page.'});
 if(!sameOrigin(req))return res.status(403).json({error:'Sign in from this website.'});
 let body;try{body=req.body;if(typeof body==='string')body=JSON.parse(body);}catch{}
 const {provider,section,route}=body||{};
 if(!providers.includes(provider)||![section,route].every(part=>/^[a-z]{1,20}$/.test(part??'')))return res.status(400).json({error:'Reload the page and try again.'});
 if(!ageAllowed(req,res,body))return;
 try{
  const {data,error}=await (await supabase(req,res)).auth.signInWithOAuth({provider,options:{redirectTo:req.headers.origin+'/api/auth-callback',queryParams:{prompt:'select_account'}}});
  if(error)throw error;
  setCookie(res,'pl-start',section+'/'+route,600);
  return res.status(200).json({url:data.url});
 }catch(error){report('start',error);return res.status(503).json({error:'We can’t reach accounts right now. Try again in a minute.'});}
}

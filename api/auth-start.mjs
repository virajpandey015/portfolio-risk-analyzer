import {accountsOn,cookie,report,sameOrigin,setCookie,supabase} from './_session.mjs';
const providers=['google'];
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(req.method!=='POST')return res.status(405).setHeader('Allow','POST').json({error:'Use the sign-in page.'});
 if(!sameOrigin(req))return res.status(403).json({error:'Sign in from this website.'});
 let body;try{body=req.body;if(typeof body==='string')body=JSON.parse(body);}catch{}
 const {month,year,provider,section,route}=body||{},now=new Date();
 // Months since the birth month. The month someone turns 13 is refused, because we don't ask for the day.
 const months=(now.getUTCFullYear()-year)*12+now.getUTCMonth()+1-month;
 if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(year)||months<0||months>1440)return res.status(400).json({error:'Choose the month and year you were born.'});
 if(!providers.includes(provider)||![section,route].every(part=>/^[a-z]{1,20}$/.test(part??'')))return res.status(400).json({error:'Reload the page and try again.'});
 // The answer itself is never stored or logged. The flag stops a second try with another date for a day.
 const refused=cookie(req,'pl-demo');
 if(refused||months<=156){if(!refused)setCookie(res,'pl-demo','1',86400);return res.status(403).json({error:'You can’t create an account right now. The demo on the homepage is open to everyone.'});}
 try{
  const {data,error}=await (await supabase(req,res)).auth.signInWithOAuth({provider,options:{redirectTo:req.headers.origin+'/api/auth-callback',queryParams:{prompt:'select_account'}}});
  if(error)throw error;
  setCookie(res,'pl-start',section+'/'+route,600);
  return res.status(200).json({url:data.url});
 }catch(error){report('start',error);return res.status(503).json({error:'We can’t reach accounts right now. Try again in a minute.'});}
}

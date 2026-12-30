export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).setHeader('Allow','GET').end();
 // Only the exact word turns accounts on, so a typo or "false" leaves them off. No sign-in exists yet, so user is always null.
 return res.status(200).json({accounts:process.env.ACCOUNTS_ON==='true',ai:Boolean(process.env.OPENAI_API_KEY),user:null});
}

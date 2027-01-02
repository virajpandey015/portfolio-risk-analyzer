import {accountsOn,sameOrigin,supabase,unreachable} from './_session.mjs';
// Records one listed action for the owners' private report. Only the action's name is kept, never holdings, tickers, file names or text.
// "signed_in" is missing because only the sign-in itself may record it.
const actions=['opened_understanding','opened_portfolio','opened_story','created_study','finished_story','saved_game','downloaded_report'];
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(!accountsOn())return res.status(404).json({error:'Accounts are not available.'});
 if(req.method!=='POST')return res.status(405).setHeader('Allow','POST').end();
 if(!sameOrigin(req))return res.status(403).json({error:'Use this website.'});
 let input;try{input=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{}
 const {owner,action}=input||{};
 if(typeof owner!=='string'||!actions.includes(action))return res.status(400).json({error:'Unknown action.'});
 try{
  // The database refuses a record for anyone but the signed-in customer, so no separate check is needed.
  const {error}=await (await supabase(req,res)).from('events').insert({owner,action});
  if(error?.code==='42501')return res.status(403).json({error:'You are signed out, or signed in as someone else.'});
  if(error)throw error;
  return res.status(204).end();
 }catch(error){return unreachable(res,'events',error);}
}

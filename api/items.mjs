import {accountsOn,customer,sameOrigin,supabase,unreachable} from './_session.mjs';
// Saved studies. The database rules keep customers apart; the checks here give clear answers.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const named=value=>typeof value==='string'&&value.trim().length>0&&value.length<=80&&!value.includes('\0');
const limits={
 item_limit:'You already have 20 saved studies. Delete one to make room.',
 storage_limit:'Your saved studies have used all their space. Delete one to make room.',
 prices_too_large:'This study has too much price history to save.',
 content_size:'This study’s notes and findings are too large to save.'
};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const refuse=(status,code,error,extra)=>res.status(status).json({code,error,...extra});
 if(!accountsOn())return refuse(404,'off','Accounts are not available.');
 const method=req.method;
 if(!['GET','POST','PATCH','DELETE'].includes(method))return res.status(405).setHeader('Allow','GET, POST, PATCH, DELETE').end();
 if(method!=='GET'&&!sameOrigin(req))return refuse(403,'origin','Save from this website.');
 let input;try{input=method==='GET'?req.query:req.body;if(typeof input==='string')input=JSON.parse(input);}catch{}
 const {owner,id,name,content,prices,version,part}=input||{};
 const valid=typeof owner==='string'&&(id===undefined?method==='GET':typeof id==='string'&&uuid.test(id))&&(
  method==='GET'?[undefined,'prices'].includes(part):method==='DELETE'||named(name)&&(
   method==='POST'?record(content)&&record(prices):Number.isInteger(version)&&(content===undefined||record(content))));
 if(!valid)return refuse(400,'invalid','This study could not be saved. Download it to keep it.');
 try{
  const client=await supabase(req,res),user=await customer(client);
  if(!user)return refuse(401,'signed_out','You are signed out.');
  // Another tab may have signed in as someone else. Never mix two people’s work.
  if(user.id!==owner)return refuse(403,'other_account','A different account is signed in now.');
  const studies=()=>client.from('saved_items'),run=async query=>{const {data,error}=await query;if(error)throw error;return data;};
  const open=async columns=>(await run(studies().select(columns).eq('kind','study').eq('id',id)))[0];
  const saved=row=>res.status(200).json({version:row.version,updated_at:row.updated_at});
  if(method==='GET'&&!id)return res.status(200).json({items:await run(studies().select('id,name,version,updated_at,source:content->>source_label').eq('kind','study').order('updated_at',{ascending:false}))});
  if(method==='GET'){
   // Prices travel alone, because one reply cannot carry the largest prices and content together.
   const row=await open(part||'id,name,version,updated_at,content');
   return row?res.status(200).json(row):refuse(404,'gone','This study was deleted.');
  }
  if(method==='DELETE'){await run(studies().delete().eq('kind','study').eq('id',id));return res.status(200).json({deleted:true});}
  let row;
  if(method==='POST')try{[row]=await run(studies().insert({id,kind:'study',name,content,prices}).select('version,updated_at'));}
  catch(error){if(error.code!=='23505')throw error;}
  else [row]=await run(studies().update({name,content}).eq('kind','study').eq('id',id).eq('version',version).select('version,updated_at'));
  if(row)return saved(row);
  // Nothing was written. If the saved copy is already identical, an earlier save worked and only its reply was lost.
  const current=await open('name,version,updated_at,content');
  if(!current)return refuse(404,'gone','This study was deleted on another tab or device.');
  if(current.name===name&&(content===undefined||JSON.stringify(current.content)===JSON.stringify(content)))return saved(current);
  return refuse(409,'clash','This study was changed on another tab or device.');
 }catch(error){
  const limit=error.code==='23514'&&Object.keys(limits).find(key=>error.message.includes(key));
  if(limit)return refuse(422,limit,limits[limit]);
  if(error.code==='PGRST301'||error.code==='PGRST303')return refuse(401,'signed_out','You are signed out.');
  return unreachable(res,'items',error);
 }
}

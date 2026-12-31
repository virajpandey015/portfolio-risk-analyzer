import {accountsOn,customer,sameOrigin,supabase,unreachable} from './_session.mjs';
// Saved studies, stories and game rounds. The database rules keep customers apart; the checks here give clear answers.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const named=value=>typeof value==='string'&&value.trim().length>0&&value.length<=80&&!value.includes('\0');
const limits={
 item_limit:'You already have 20 saved studies. Delete one to make room.',
 storage_limit:'Your saved work has used all its space. Delete a study to make room.',
 prices_too_large:'This study has too much price history to save.',
 content_size:'The notes and findings are too large to save.'
};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const refuse=(status,code,error,extra)=>res.status(status).json({code,error,...extra});
 if(!accountsOn())return refuse(404,'off','Accounts are not available.');
 const method=req.method;
 if(!['GET','POST','PATCH','DELETE'].includes(method))return res.status(405).setHeader('Allow','GET, POST, PATCH, DELETE').end();
 if(method!=='GET'&&!sameOrigin(req))return refuse(403,'origin','Save from this website.');
 let input;try{input=method==='GET'?req.query:req.body;if(typeof input==='string')input=JSON.parse(input);}catch{}
 const {owner,id,name,content,prices,version,part,story_id,kind='study'}=input||{};
 const valid=typeof owner==='string'&&(id===undefined?method==='GET':typeof id==='string'&&uuid.test(id))&&(
  method==='GET'?[undefined,'prices'].includes(part)&&['study','story'].includes(kind):method==='DELETE'||named(name)&&(
   method==='POST'?record(content)&&['study','story','game'].includes(kind)&&(kind==='study'?record(prices):prices===undefined)&&(kind==='story'?named(story_id):story_id===undefined):Number.isInteger(version)&&(content===undefined||record(content))));
 if(!valid)return refuse(400,'invalid','This could not be saved. Download it to keep it.');
 try{
  const client=await supabase(req,res),user=await customer(client);
  if(!user)return refuse(401,'signed_out','You are signed out.');
  // Another tab may have signed in as someone else. Never mix two people’s work.
  if(user.id!==owner)return refuse(403,'other_account','A different account is signed in now.');
  const items=()=>client.from('saved_items'),run=async query=>{const {data,error}=await query;if(error)throw error;return data;};
  const open=async columns=>(await run(items().select(columns).eq('id',id)))[0];
  const saved=row=>res.status(200).json({version:row.version,updated_at:row.updated_at});
  if(method==='GET'&&!id){
   // Stories are small and there are only a few, so they arrive whole. Studies and rounds are opened one at a time.
   const rows=kind==='story'?items().select('id,name,version,updated_at,content').eq('kind','story'):
    items().select('id,kind,name,version,updated_at,source:content->>source_label').in('kind',['study','game']);
   return res.status(200).json({items:await run(rows.order('updated_at',{ascending:false}))});
  }
  if(method==='GET'){
   // Prices travel alone, because one reply cannot carry the largest prices and content together.
   const row=await open(part||'id,name,version,updated_at,content');
   return row?res.status(200).json(row):refuse(404,'gone','It was deleted.');
  }
  if(method==='DELETE'){await run(items().delete().eq('id',id));return res.status(200).json({deleted:true});}
  let row;
  if(method==='POST')try{[row]=await run(items().insert({id,kind,name,content,prices,story_id}).select('version,updated_at'));}
  catch(error){if(error.code!=='23505')throw error;}
  else [row]=await run(items().update({name,content}).eq('id',id).eq('version',version).select('version,updated_at'));
  if(row)return saved(row);
  // Nothing was written. If the saved copy is already identical, an earlier save worked and only its reply was lost.
  const current=await open('name,version,updated_at,content');
  if(!current)return refuse(404,'gone','It was deleted on another tab or device.');
  if(current.name===name&&(content===undefined||JSON.stringify(current.content)===JSON.stringify(content)))return saved(current);
  return refuse(409,'clash','It was changed on another tab or device.');
 }catch(error){
  const limit=error.code==='23514'&&Object.keys(limits).find(key=>error.message.includes(key));
  if(limit)return refuse(422,limit,kind==='game'?limits[limit].replace('saved studies','saved rounds'):limits[limit]);
  if(error.code==='PGRST301'||error.code==='PGRST303')return refuse(401,'signed_out','You are signed out.');
  return unreachable(res,'items',error);
 }
}

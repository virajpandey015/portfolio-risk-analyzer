import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// The parts of a Supabase project the setup file relies on, including its generous default grants.
const supabase=`
create role anon nologin;create role authenticated nologin;
create schema auth;grant usage on schema auth,public to anon,authenticated;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,created_at timestamptz default now(),last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
alter default privileges in schema public grant all on tables to anon,authenticated;
alter default privileges in schema public grant all on sequences to anon,authenticated;
alter default privileges in schema public grant all on functions to anon,authenticated;`;
export async function openDatabase(){
 const db=new PGlite();await db.exec(supabase);for(const file of ['sign-in-schema','usage-rules','delete-account'])await db.exec(await readFile('database/'+file+'.sql','utf8'));return db;
}
// Runs one statement exactly as the public API would for this customer (null means signed out).
export const runAs=(db,user,sql,values=[])=>db.transaction(async tx=>{
 await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user??'']);
 await tx.exec('set local role '+(user?'authenticated':'anon'));return tx.query(sql,values);
});
// Answers the few requests our endpoints make, the way Supabase's data API does, on the real tables and rules.
export async function answer(db,user,req,body){
 if(req.url.endsWith('/rpc/delete_account')){try{await runAs(db,user,'select delete_account()');return [200,null];}catch(error){return [403,{code:error.code,message:error.message}];}}
 const url=new URL(req.url,'http://x'),table=url.pathname.split('/').pop(),values=[],put=value=>'$'+values.push(value!==null&&typeof value==='object'?JSON.stringify(value):value);
 // Supabase writes a renamed JSON field as name:column->>key.
 const columns=(url.searchParams.get('select')||'*').replace(/(\w+):(\w+)->>(\w+)/g,"$2->>'$3' as $1"),order=url.searchParams.get('order');
 const where=[...url.searchParams].filter(([,value])=>/^(eq|in)\./.test(value)).map(([key,value])=>value.startsWith('eq.')?key+'='+put(value.slice(3)):key+' in ('+value.slice(4,-1).split(',').map(put)+')').join(' and ')||'true';
 const fields=body?Object.keys(JSON.parse(body)):[],given=body?Object.values(JSON.parse(body)):[];
 const sql={GET:()=>`select ${columns} from ${table} where ${where}`+(order?' order by '+order.replace('.',' '):''),
  POST:()=>`insert into ${table}(${fields}) values(${given.map(put)})`+(url.searchParams.has('select')?' returning '+columns:''),
  PATCH:()=>`update ${table} set ${fields.map((name,i)=>name+'='+put(given[i]))} where ${where} returning ${columns}`,
  DELETE:()=>`delete from ${table} where ${where}`}[req.method]();
 try{const {rows}=await runAs(db,user,sql,values);return [req.method==='POST'?201:200,rows];}
 catch(error){return [error.code==='23505'?409:400,{code:error.code,message:error.message,details:error.detail??null,hint:null}];}
}

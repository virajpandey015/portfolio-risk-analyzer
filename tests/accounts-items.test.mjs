import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import items from '../api/items.mjs';
import events from '../api/events.mjs';
import account from '../api/account.mjs';
import {answer,openDatabase,runAs} from './accounts-database.mjs';
// The real endpoint, login library, tables and rules. Only Supabase's own web servers are stood in for.
const A=randomUUID(),B=randomUUID(),site='https://portfolio.test',print=console.error;
let db,supabase,app,base,saved,down,dropReply,log;
const listen=handler=>new Promise(resolve=>{const server=createServer(handler);server.listen(0,'127.0.0.1',()=>resolve(server));});
const read=async req=>{let body='';for await(const part of req)body+=part;return body;};
const token=user=>['{"alg":"HS256","typ":"JWT"}',JSON.stringify({sub:user,exp:Math.floor(Date.now()/1000)+3600}),'signature'].map(part=>Buffer.from(part).toString('base64url')).join('.');
before(async()=>{
 saved={...process.env};db=await openDatabase();
 await db.query("insert into auth.users(id,email) values($1,'a@example.com'),($2,'b@example.com')",[A,B]);
 supabase=await listen(async(req,res)=>{
  const body=await read(req),send=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  // Without a login the library sends only the public key, which carries no customer.
  const login=req.headers.authorization?.split('.')[1],user=login?JSON.parse(Buffer.from(login,'base64url')).sub:null;
  if(req.url.startsWith('/auth/'))return down==='auth'?send(503,{msg:'Down'}):send(200,{id:user,email:'a@example.com'});
  if(down==='data')return send(503,{message:'Down'});
  const [code,value]=await answer(db,user,req,body);
  if(dropReply){dropReply=false;return req.socket.destroy();}
  send(code,value);
 });
 app=await listen(async(req,res)=>{
  const body=await read(req);req.query=Object.fromEntries(new URL(req.url,site).searchParams);req.body=body;req.headers.host='portfolio.test';
  res.status=code=>{res.statusCode=code;return res;};res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));return res;};
  await ({'/api/events':events,'/api/account':account}[req.url]||items)(req,res);
 });
 base='http://127.0.0.1:'+app.address().port;
});
after(async()=>{supabase.close();app.close();await db.close();process.env=saved;console.error=print;});
beforeEach(async()=>{
 down='';dropReply=false;log='';console.error=(...parts)=>{log+=parts.map(String).join(' ')+'\n';};
 Object.assign(process.env,{ACCOUNTS_ON:'true',SUPABASE_URL:'http://127.0.0.1:'+supabase.address().port,SUPABASE_PUBLISHABLE_KEY:'test-key'});
 for(const user of [A,B])await runAs(db,user,'delete from saved_items');
});
async function call(user,method,input={},{origin=site,owner=user}={}){
 const session={access_token:token(user),refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user}};
 const headers={cookie:user?'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'):''};if(origin)headers.origin=origin;
 const get=method==='GET',reply=await fetch(base+'/api/items'+(get?'?'+new URLSearchParams({owner,...input}):''),{method,headers,body:get?undefined:typeof input==='string'?input:JSON.stringify({owner,...input})});
 assert.equal(reply.headers.get('cache-control'),'private, no-store');const text=await reply.text();return {status:reply.status,...(text?JSON.parse(text):{})};
}
const study=(extra={})=>({id:randomUUID(),name:'Plan',content:{notes:'private',source_label:'Uploaded CSV · a.csv'},prices:{columns:['SPY']},...extra});

test('a study is created, listed, opened in two parts, saved, renamed and deleted',async()=>{
 const one=study(),made=await call(A,'POST',one);assert.equal(made.status,200);assert.equal(made.version,1);
 const {items:[listed]}=await call(A,'GET');assert.deepEqual([listed.id,listed.name,listed.version,listed.source],[one.id,'Plan',1,'Uploaded CSV · a.csv']);assert.ok(!('content' in listed));
 const opened=await call(A,'GET',{id:one.id});assert.deepEqual(opened.content,one.content);assert.ok(!('prices' in opened));
 assert.deepEqual((await call(A,'GET',{id:one.id,part:'prices'})).prices,one.prices);
 assert.equal((await call(A,'PATCH',{id:one.id,version:1,name:'Plan',content:{notes:'new'}})).version,2);
 assert.equal((await call(A,'PATCH',{id:one.id,version:2,name:'Renamed'})).version,3);
 const after=await call(A,'GET',{id:one.id});assert.deepEqual([after.name,after.content],['Renamed',{notes:'new'}],'renaming keeps the content');
 assert.equal((await call(A,'DELETE',{id:one.id})).status,200);assert.deepEqual((await call(A,'GET')).items,[]);
 assert.equal((await call(A,'GET',{id:one.id})).code,'gone');assert.equal((await call(A,'PATCH',{id:one.id,version:3,name:'x'})).code,'gone');
});
test('stories arrive whole, rounds are listed with studies, and each story has one copy',async()=>{
 const story={id:randomUUID(),kind:'story',story_id:'tuition',name:'The tuition deadline',content:{choices:{},reflection:'mine'}},round={id:randomUUID(),kind:'game',name:'Round',content:{draft:'plan'}},one=study();
 for(const item of [story,round,one])assert.equal((await call(A,'POST',item)).status,200);
 const {items:stories}=await call(A,'GET',{kind:'story'});assert.deepEqual(stories.map(row=>[row.id,row.content]),[[story.id,story.content]]);
 const {items:others}=await call(A,'GET');assert.deepEqual(others.map(row=>row.kind).sort(),['game','study']);assert.ok(others.every(row=>!('content' in row)));
 assert.deepEqual((await call(A,'GET',{id:round.id})).content,round.content);assert.equal((await call(A,'PATCH',{id:round.id,version:1,name:'Round',content:{draft:'longer'}})).version,2);
 assert.equal((await call(A,'POST',{...story,content:{choices:{},reflection:'other tab'}})).code,'clash');assert.equal((await call(A,'POST',story)).status,200,'repeating the same save is fine');
 assert.deepEqual((await call(B,'GET',{kind:'story'})).items,[]);
 for(const bad of [{...story,story_id:undefined},{...round,story_id:'tuition'},{...round,prices:{columns:[]}},{...round,kind:'chat'},{...one,prices:undefined}])assert.equal((await call(A,'POST',{...bad,id:randomUUID()})).code,'invalid');
 assert.equal((await call(A,'GET',{kind:'chat'})).code,'invalid');
});
test('the most recently saved study is listed first',async()=>{
 const first=study(),second=study();await call(A,'POST',first);await call(A,'POST',second);assert.equal((await call(A,'GET')).items[0].id,second.id);
 await call(A,'PATCH',{id:first.id,version:1,name:'Newer'});assert.equal((await call(A,'GET')).items[0].id,first.id);
});
test('an old copy is refused, and a save whose reply was lost is not mistaken for a clash',async()=>{
 const one=study();await call(A,'POST',one);const change={id:one.id,version:1,name:'Plan',content:{b:1.5,a:'é'}};
 dropReply=true;assert.equal((await call(A,'PATCH',change)).status,503);
 assert.deepEqual([(await call(A,'PATCH',change)).status,(await call(A,'PATCH',change)).version],[200,2]);
 const clash=await call(A,'PATCH',{...change,content:{other:1}});assert.deepEqual([clash.status,clash.code],[409,'clash']);assert.deepEqual((await call(A,'GET',{id:one.id})).content,change.content);
 const two=study();dropReply=true;assert.equal((await call(A,'POST',two)).status,503);assert.equal((await call(A,'POST',two)).version,1);
 assert.equal((await call(A,'POST',{...two,content:{other:1}})).code,'clash');assert.equal((await call(A,'GET')).items.length,2);
});
test('customer B reaches nothing of customer A’s, even with the same ID',async()=>{
 const one=study();await call(A,'POST',one);
 assert.deepEqual((await call(B,'GET')).items,[]);for(const part of [{},{part:'prices'}])assert.equal((await call(B,'GET',{id:one.id,...part})).code,'gone');
 assert.equal((await call(B,'PATCH',{id:one.id,version:1,name:'Stolen'})).code,'gone');await call(B,'DELETE',{id:one.id});
 assert.equal((await call(B,'POST',{...one,name:'B'})).status,200);await call(B,'DELETE',{id:one.id});assert.equal((await call(A,'GET',{id:one.id})).name,'Plan');
});
test('signed-out people, other accounts and other websites are refused',async()=>{
 const one=study();
 for(const [method,input] of [['GET',{}],['POST',one],['PATCH',{id:one.id,version:1,name:'x'}],['DELETE',{id:one.id}]]){
  assert.equal((await call(null,method,input,{owner:A})).code,'signed_out',method);
  assert.equal((await call(B,method,input,{owner:A})).code,'other_account',method);
  if(method!=='GET')for(const origin of [null,'https://evil.example'])assert.equal((await call(A,method,input,{origin})).status,403,method);
 }
 assert.equal((await call(A,'PUT',one)).status,405);process.env.ACCOUNTS_ON='false';assert.equal((await call(A,'GET')).status,404);
});
test('malformed requests never reach the database',async()=>{
 const one=study();
 for(const wrong of [{id:'x'},{id:undefined},{id:[one.id]},{name:''},{name:'  '},{name:'x'.repeat(81)},{name:5},{content:[]},{content:null},{prices:undefined},{prices:'x'}])assert.equal((await call(A,'POST',{...one,...wrong})).status,400,JSON.stringify(wrong));
 for(const wrong of [{version:'1'},{version:undefined},{content:'x'}])assert.equal((await call(A,'PATCH',{id:one.id,version:1,name:'x',...wrong})).status,400);
 for(const body of ['no','null','[]',''])assert.equal((await call(A,'POST',body)).status,400);
 assert.equal((await call(A,'GET',{id:one.id,part:'owner'})).status,400);assert.equal((await call(A,'DELETE',{})).status,400);assert.deepEqual((await call(A,'GET')).items,[]);
});
test('limits give a reason, and an outage is not mistaken for one',async()=>{
 const mb=1024*1024;assert.equal((await call(A,'POST',study({prices:{t:'x'.repeat(4*mb)}}))).code,'prices_too_large');
 assert.equal((await call(A,'POST',study({content:{t:'x'.repeat(1.5*mb)}}))).code,'content_size');
 for(let i=0;i<20;i++)assert.equal((await call(A,'POST',study())).status,200);
 const full=await call(A,'POST',study());assert.deepEqual([full.status,full.code],[422,'item_limit']);assert.match(full.error,/20 saved studies/);
 for(down of ['auth','data'])for(const method of ['GET','POST'])assert.equal((await call(A,method,method==='GET'?{}:study())).status,503,down);
 assert.match(log,/accounts items:/);assert.ok(!/private|@/.test(log),'the log never holds anyone’s work or email');
});
test('a listed action is recorded for the signed-in customer only, and problems stay quiet',async()=>{
 const send=async(user,body,{origin=site,method='POST'}={})=>{
  const session={access_token:token(user),refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user}};
  const headers={cookie:user?'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'):''};if(origin)headers.origin=origin;
  return (await fetch(base+'/api/events',{method,headers,body:method==='GET'?undefined:JSON.stringify(body)})).status;
 };
 const stored=async()=>(await db.query('select owner,action from events order by id')).rows;
 assert.equal(await send(A,{owner:A,action:'created_study',ticker:'AAPL'}),204);assert.deepEqual(await stored(),[{owner:A,action:'created_study'}]);
 for(const [user,body,options,status] of [[A,{owner:A,action:'signed_in'},{},400],[A,{owner:A,action:'bought AAPL'},{},400],[A,{action:'saved_game'},{},400],[A,{owner:A,action:'saved_game'},{origin:'https://evil.test'},403],[A,{owner:A,action:'saved_game'},{origin:null},403],[A,{},{method:'GET'},405],[B,{owner:A,action:'saved_game'},{},403],[null,{owner:A,action:'saved_game'},{},403]])assert.equal(await send(user,body,options),status,JSON.stringify(body));
 assert.equal(log,'','someone else or nobody signed in is not an outage');
 down='data';assert.equal(await send(A,{owner:A,action:'saved_game'}),503);process.env.ACCOUNTS_ON='false';assert.equal(await send(A,{owner:A,action:'saved_game'}),404);
 assert.equal((await stored()).length,1);assert.ok(!log.includes(A)&&!log.includes('@'),'the log never says who');
});
test('deleting an account removes that person’s rows only, and signs them out',async()=>{
 const C=randomUUID(),count=async user=>(await db.query('select (select count(*) from auth.users where id=$1)::int+(select count(*) from saved_items where owner=$1)::int+(select count(*) from events where owner=$1)::int n',[user])).rows[0].n;
 await db.query("insert into auth.users(id,email) values($1,'c@example.com')",[C]);await db.query("insert into events(owner,action) values($1,'signed_in')",[C]);
 for(const user of [B,C])assert.equal((await call(user,'POST',study())).status,200);
 const before=await count(B);assert.equal(await count(C),3);
 const remove=async(user,body,origin=site)=>{
  const session={access_token:token(user),refresh_token:'r',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user}};
  const headers={cookie:user?'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'):''};if(origin)headers.origin=origin;
  const reply=await fetch(base+'/api/account',{method:'DELETE',headers,body:JSON.stringify(body)});return {status:reply.status,cookies:reply.headers.getSetCookie()};
 };
 for(const [user,body,origin,status] of [[C,{owner:C},null,403],[C,{owner:C},'https://evil.example',403],[C,{owner:B},site,403],[C,{},site,403],[C,null,site,403],[null,{owner:C},site,401]])assert.equal((await remove(user,body,origin)).status,status,JSON.stringify([body,origin]));
 for(down of ['auth','data']){const failed=await remove(C,{owner:C});assert.equal(failed.status,503);assert.deepEqual(failed.cookies,[],'a failed delete does not sign anyone out');}
 down='';assert.equal(await count(C),3);
 const done=await remove(C,{owner:C});assert.equal(done.status,200);assert.match(done.cookies[0],/^sb-127-auth-token=; Max-Age=0;/);
 assert.equal(await count(C),0);assert.equal(await count(B),before);assert.notEqual((await call(C,'POST',study())).status,200,'a save that arrives late brings nothing back');assert.equal(await count(C),0);
});

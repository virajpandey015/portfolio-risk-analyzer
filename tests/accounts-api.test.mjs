import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import me from '../api/me.mjs';
import start from '../api/auth-start.mjs';
import callback from '../api/auth-callback.mjs';
import email from '../api/auth-email.mjs';
import account from '../api/account.mjs';
import coach from '../api/coach.mjs';
import {profile} from '../web/characters.mjs';

// A pretend Supabase that keeps one customer, and a real local server that runs our endpoints the way Vercel does.
const site='https://portfolio.test',customer={id:'customer-a',email:'a@example.com',user_metadata:{full_name:'Customer A'}};
const routes={me,'auth-start':start,'auth-callback':callback,'auth-email':email,account,coach};
let supabase,app,base,calls,down,status,reason,saved,log,slow;const print=console.error;
const token=expires=>['{"alg":"HS256","typ":"JWT"}',JSON.stringify({sub:customer.id,exp:expires}),'signature'].map(part=>Buffer.from(part).toString('base64url')).join('.');
const session=(life=3600)=>{const expires=Math.floor(Date.now()/1000)+life;return {access_token:token(expires),refresh_token:'refresh',token_type:'bearer',expires_in:life,expires_at:expires,user:customer};};
const listen=handler=>new Promise(resolve=>{const server=createServer(handler);server.listen(0,'127.0.0.1',()=>resolve(server));});
before(async()=>{
 saved={...process.env};
 supabase=await listen(async(req,res)=>{
  let body='';for await(const part of req)body+=part;
  const url=new URL(req.url,'http://x'),name=url.pathname.replace('/auth/v1/','')+(url.searchParams.get('grant_type')?':'+url.searchParams.get('grant_type'):'');
  calls.push({name,body:body?JSON.parse(body):null});
  const send=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(down&&(!status||status===name))return send(down,{error_code:reason,msg:'Refused'});
  if(name==='user')return status==='gone'?send(403,{code:'session_not_found',msg:'Session gone'}):send(200,customer);
  if(name==='logout')return send(204);
  if(name==='/rest/v1/events'){calls.at(-1).login=req.headers.authorization;return slow?undefined:send(201);}
  if(name==='token:pkce')return JSON.parse(body).auth_code==='good'?send(200,session()):send(400,{code:'bad_code',msg:'Bad code'});
  return send(200,session());
 });
 app=await listen(async(req,res)=>{
  let body='';for await(const part of req)body+=part;
  const url=new URL(req.url,site);req.query=Object.fromEntries(url.searchParams);req.body=body;req.headers.host='portfolio.test';
  res.status=code=>{res.statusCode=code;return res;};res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));return res;};
  await routes[url.pathname.slice(5)](req,res);
 });
 base='http://127.0.0.1:'+app.address().port;
});
after(()=>{supabase.close();app.close();process.env=saved;console.error=print;});
beforeEach(()=>{
 calls=[];down=0;status='';reason=undefined;log='';slow=false;console.error=(...parts)=>{log+=parts.map(String).join(' ')+'\n';};
 Object.assign(process.env,{ACCOUNTS_ON:'true',SUPABASE_URL:'http://127.0.0.1:'+supabase.address().port,SUPABASE_PUBLISHABLE_KEY:'test-key',TURNSTILE_SITE_KEY:'site-key'});
});

// Remembers cookies between requests, like a browser.
function browser(){
 const jar=new Map(),set=[];
 return {jar,set,async send(path,{method='GET',body,origin=site}={}){
  const headers={cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')};if(origin)headers.origin=origin;
  const reply=await fetch(base+path,{method,headers,body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body),redirect:'manual'});
  for(const line of reply.headers.getSetCookie()){set.push(line);const [,name,value]=line.match(/^([^=]+)=([^;]*)/);if(/Max-Age=0;/.test(line))jar.delete(name);else jar.set(name,value);}
  assert.equal(reply.headers.get('cache-control'),'private, no-store');
  const text=await reply.text();return {status:reply.status,location:reply.headers.get('location'),body:text?JSON.parse(text):null};
 }};
}
const today=new Date(),born=(yearsAgo,monthsLater=0)=>{const d=new Date(Date.UTC(today.getUTCFullYear()-yearsAgo,today.getUTCMonth()+monthsLater,1));return {month:d.getUTCMonth()+1,year:d.getUTCFullYear()};};
const adult={...born(30),provider:'google',section:'portfolio',route:'import'};
const post=(b,path,body,extra)=>b.send('/api/'+path,{method:'POST',body,...extra});
async function signIn(){const b=browser();await post(b,'auth-start',adult);await b.send('/api/auth-callback?code=good');return b;}

test('with accounts off, sign-in is closed and nobody is asked for one',async()=>{
 process.env.ACCOUNTS_ON='false';const b=browser();
 assert.deepEqual((await b.send('/api/me')).body,{accounts:false,ai:false,user:null});
 for(const path of ['auth-start','account'])assert.equal((await post(b,path,adult)).status,404);
 assert.equal((await b.send('/api/auth-callback?code=good')).status,404);assert.deepEqual(calls,[]);assert.deepEqual(b.set,[]);
});
test('a customer signs in, lands on the page they wanted, and signs out',async()=>{
 const b=browser();assert.equal((await b.send('/api/me')).body.user,null);
 const begun=await post(b,'auth-start',adult),url=new URL(begun.body.url);
 assert.equal(url.searchParams.get('provider'),'google');assert.equal(url.searchParams.get('redirect_to'),site+'/api/auth-callback');assert.ok(url.searchParams.get('code_challenge'));
 const back=await b.send('/api/auth-callback?code=good');assert.equal(back.status,303);assert.equal(back.location,'/#/portfolio/import');
 assert.deepEqual((await b.send('/api/me')).body.user,{id:'customer-a',name:'Customer A',email:'a@example.com'});
 assert.equal((await post(b,'account',{})).status,200);assert.ok(calls.some(call=>call.name==='logout'));
 assert.deepEqual([...b.jar.keys()].filter(name=>name.startsWith('sb-')),[]);assert.equal((await b.send('/api/me')).body.user,null);
 // Page scripts must never be able to read any cookie we set.
 assert.ok(b.set.length>4);for(const line of b.set)assert.match(line,/; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
});
test('the age question is enforced here, and the birth date is never kept',async()=>{
 for(const date of [born(12),born(13),born(13,1)]){
  const b=browser(),no=await post(b,'auth-start',{...adult,...date});
  assert.equal(no.status,403);assert.ok(!/\b(13|age|old|young)\b/i.test(no.body.error));assert.deepEqual(b.set,['pl-demo=1; Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax']);
  assert.equal((await post(b,'auth-start',adult)).status,403,'a second try with an older date is refused for a day');
  assert.equal((await b.send('/api/auth-callback?code=good')).location,'/?signin=failed#/understanding/overview');
 }
 assert.deepEqual(calls,[],'nobody refused ever reaches Supabase');
 const b=browser();assert.equal((await post(b,'auth-start',{...adult,...born(13,-1)})).status,200);
 assert.ok(!b.set.join().includes(String(born(13,-1).year)));
});
test('bad dates, pages, providers and bodies are refused without blocking the person',async()=>{
 const b=browser();
 for(const wrong of [{month:0},{month:13},{month:'5'},{month:null},{year:null},{year:1800},{year:today.getUTCFullYear()+1},{year:2000.5},{provider:'other'},{section:undefined},{route:'//evil.example'},{section:'a;b'}])
  assert.equal((await post(b,'auth-start',{...adult,...wrong})).status,400,JSON.stringify(wrong));
 for(const body of ['not json','null','[]',''])assert.equal((await post(b,'auth-start',body||undefined)).status,400);
 assert.deepEqual(b.set,[]);
});
test('other websites cannot start a sign-in or sign someone out',async()=>{
 const b=await signIn();
 for(const origin of [null,'null','https://evil.example','https://portfolio.test.evil.example'])for(const path of ['auth-start','account'])
  assert.equal((await post(b,path,adult,{origin})).status,403,path+' '+origin);
 assert.ok((await b.send('/api/me')).body.user);assert.equal((await b.send('/api/account')).status,405);assert.equal((await b.send('/api/auth-start')).status,405);
});
test('cancelled, forged, reused and tampered returns never sign anyone in',async()=>{
 const cancelled=browser();await post(cancelled,'auth-start',adult);
 assert.equal((await cancelled.send('/api/auth-callback?error=access_denied')).location,'/?signin=cancelled#/portfolio/import');
 const bad=browser();await post(bad,'auth-start',adult);assert.equal((await bad.send('/api/auth-callback?code=bad')).location,'/?signin=failed#/portfolio/import');
 assert.equal((await bad.send('/api/auth-callback?code=good')).location,'/?signin=failed#/understanding/overview');
 assert.match(log,/accounts callback: 400 Bad code/);
 const secret=browser();await post(secret,'auth-start',adult);await secret.send('/api/auth-callback?error=server_error&error_code=unexpected_failure&error_description=a@example.com');assert.match(log,/accounts callback: unexpected_failure/);assert.ok(!/@|Customer A/.test(log),'the log never names anyone');
 const forged=browser();assert.match((await forged.send('/api/auth-callback?code=good')).location,/^\/\?signin=failed#/);
 forged.jar.set('pl-start','portfolio/import');assert.match((await forged.send('/api/auth-callback?code=good')).location,/^\/\?signin=failed#/);
 const moved=browser();await post(moved,'auth-start',adult);moved.jar.set('pl-start','//evil.example');assert.equal((await moved.send('/api/auth-callback?code=good')).location,'/#/understanding/overview');
 for(const b of [cancelled,bad,forged])assert.equal((await b.send('/api/me')).body.user,null);
});
test('an expired session renews itself and the new cookie reaches the browser',async()=>{
 const b=await signIn(),name=[...b.jar.keys()].find(key=>/auth-token$/.test(key));
 const old='base64-'+Buffer.from(JSON.stringify(session(-60))).toString('base64url');b.jar.set(name,old);
 down=429;assert.equal((await b.send('/api/me')).status,503);assert.equal(b.jar.get(name),old,'a rate limit while renewing keeps the login');
 status='user';assert.equal((await b.send('/api/me')).status,503);assert.notEqual(b.jar.get(name),old,'a renewed login is kept even when the next step fails');
 b.jar.set(name,old);down=0;status='';
 assert.equal((await b.send('/api/me')).body.user.id,'customer-a');assert.ok(calls.some(call=>call.name==='token:refresh_token'));assert.notEqual(b.jar.get(name),old);
});
test('an outage is reported as an outage, a removed account as signed out',async()=>{
 const b=await signIn();
 for(down of [500,503,429]){assert.equal((await b.send('/api/me')).status,503,String(down));assert.ok([...b.jar.keys()].some(name=>name.startsWith('sb-')),'the session survives');}
 down=0;status='gone';assert.equal((await b.send('/api/me')).body.user,null);
 status='';const away=await signIn();down=503;assert.equal((await post(away,'account',{})).status,200);assert.deepEqual([...away.jar.keys()].filter(name=>name.startsWith('sb-')),[]);
 delete process.env.SUPABASE_URL;assert.equal((await browser().send('/api/me')).status,503);assert.equal((await post(browser(),'auth-start',adult)).status,503);
 assert.match(log,/accounts me: .*URL and Key are required/s);assert.match(log,/accounts start: /);
});
test('each sign-in is recorded once, and a fault or a slow reply there never stops it',async()=>{
 const usage=()=>calls.filter(call=>call.name==='/rest/v1/events');
 await signIn();assert.deepEqual(usage().map(call=>call.body),[{action:'signed_in'}]);assert.match(usage()[0].login,/^Bearer ey.+\./,'recorded as the customer');
 const b=browser();await post(b,'auth-start',adult);await b.send('/api/auth-callback?code=bad');assert.equal(usage().length,1,'a failed sign-in is not recorded');
 down=503;status='/rest/v1/events';assert.equal((await (await signIn()).send('/api/me')).body.user.id,'customer-a');assert.match(log,/accounts usage/);
 down=0;status='';slow=true;assert.equal((await (await signIn()).send('/api/me')).body.user.id,'customer-a');
});
const mail={...born(30),email:'a@example.com',password:'correct horse battery',captchaToken:'person'},finish={step:'finish',email:mail.email,code:'12345678',password:mail.password};
const names=()=>calls.map(call=>call.name);
test('an emailed code creates the account or replaces the password, then the password works',async()=>{
 const b=browser();assert.equal((await b.send('/api/me')).body.emailKey,'site-key');
 assert.deepEqual((await post(b,'auth-email',{...mail,step:'code'})).body,{sent:true});
 const asked=calls.find(call=>call.name==='otp').body;assert.equal(asked.email,mail.email);assert.equal(asked.gotrue_meta_security.captcha_token,'person');assert.ok(!JSON.stringify(calls).includes(mail.password),'a password is never stored before the email is proven');
 assert.equal((await b.send('/api/me')).body.user,null,'asking for a code signs nobody in');
 calls=[];assert.deepEqual((await post(b,'auth-email',finish)).body,{signedIn:true});assert.deepEqual(names(),['verify','user','/rest/v1/events']);assert.equal(calls[0].body.token,'12345678');assert.equal(calls[1].body.password,mail.password);
 assert.equal((await b.send('/api/me')).body.user.id,'customer-a');
 const other=browser();calls=[];assert.equal((await post(other,'auth-email',{...mail,step:'password'})).status,200);assert.deepEqual(names(),['token:password','/rest/v1/events']);assert.equal(calls[0].body.gotrue_meta_security.captcha_token,'person');
 assert.equal((await other.send('/api/me')).body.user.id,'customer-a');
 for(const line of [...b.set,...other.set])assert.match(line,/; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
});
test('email sign-in keeps the age question, the bot check and the address check',async()=>{
 for(const step of ['code','password']){
  const young=browser();assert.equal((await post(young,'auth-email',{...mail,...born(12),step})).status,403);assert.equal((await post(young,'auth-email',{...mail,step})).status,403,'the refusal lasts');assert.equal((await post(young,'auth-start',adult)).status,403,'and covers Google too');
  for(const wrong of [{month:0},{captchaToken:''},{captchaToken:undefined},{email:'nobody'},{email:'a b@example.com'},{email:['a@example.com']},{email:'a'.repeat(250)+'@x.co'}])assert.equal((await post(browser(),'auth-email',{...mail,step,...wrong})).status,400,JSON.stringify(wrong));
 }
 for(const wrong of [{code:'123456'},{code:12345678.5},{code:undefined},{password:'short'},{password:undefined},{password:'é'.repeat(40)},{step:'other'}])assert.equal((await post(browser(),'auth-email',{...finish,...wrong})).status,400,JSON.stringify(wrong));
 for(const body of ['not json','null','[]'])assert.equal((await post(browser(),'auth-email',body)).status,400);
 for(const origin of [null,'https://evil.example'])assert.equal((await post(browser(),'auth-email',finish,{origin})).status,403);
 assert.equal((await browser().send('/api/auth-email')).status,405);
 delete process.env.TURNSTILE_SITE_KEY;assert.equal((await post(browser(),'auth-email',finish)).status,404,'no bot check, no email sign-in');assert.equal((await browser().send('/api/me')).body.emailKey,undefined);
 assert.deepEqual(calls,[]);
});
test('a refused email sign-in explains itself, signs nobody in and logs no one',async()=>{
 for(const [step,at,code,because,shown,says] of [['password','token:password',400,'invalid_credentials',400,/don’t match/],['password','token:password',400,'email_not_confirmed',400,/don’t match/],['password','token:password',400,'captcha_failed',400,/bot check/],['code','otp',429,'over_email_send_rate_limit',429,/Wait a minute/],['code','otp',500,'unexpected_failure',503,/can’t reach/],['finish','verify',403,'otp_expired',400,/wrong or has expired/],['finish','user',422,'weak_password',400,/too easy/],['finish','user',500,undefined,503,/can’t reach/]]){
  const b=browser();down=code;status=at;reason=because;const reply=await post(b,'auth-email',{...mail,...finish,step});
  assert.equal(reply.status,shown,because);assert.match(reply.body.error,says);assert.deepEqual([...b.jar.keys()].filter(name=>/auth-token(\.\d+)?$/.test(name)),[],step+' '+because);
 }
 down=422;status='user';reason='same_password';assert.equal((await post(browser(),'auth-email',finish)).status,200,'keeping the old password is fine');
 assert.match(log,/accounts email code: 500/);assert.ok(!/@|battery|12345678/.test(log));
});

test('only someone signed in reaches the AI, one question at a time, and its key never leaks',async t=>{
 const key=process.env.OPENAI_API_KEY,real=globalThis.fetch,asked=[],question={mode:'chat',character:profile('rowan'),consent:true,question:'Explain risk.'};
 t.after(()=>{if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;});
 process.env.OPENAI_API_KEY='test-private-token';const a=await signIn();
 t.mock.method(globalThis,'fetch',async(url,options)=>{if(!String(url).startsWith('https://api.openai.com'))return real(url,options);asked.push(options);throw Error('test-private-token raw error');});
 assert.equal((await post(browser(),'coach',question)).status,401);
 assert.equal((await post(a,'coach',question,{origin:null})).status,403);
 down=500;status='user';assert.equal((await post(a,'coach',question)).status,503);down=0;
 assert.equal(asked.length,0);assert.deepEqual((await a.send('/api/coach')).body,{enabled:true});
 const reply=await post(a,'coach',question);assert.equal(reply.status,502);assert.equal(asked.length,1);assert.doesNotMatch(JSON.stringify(reply.body)+log,/test-private-token/);
 assert.equal((await post(a,'coach',question)).status,429);assert.equal(asked.length,1,'the limit follows the account');
 process.env.ACCOUNTS_ON='false';assert.deepEqual((await a.send('/api/coach')).body,{enabled:false});assert.equal((await post(a,'coach',question)).status,503);
});

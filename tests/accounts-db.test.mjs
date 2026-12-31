import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {openDatabase,runAs} from './accounts-database.mjs';
const A=randomUUID(),B=randomUUID();let db;
before(async()=>{
 db=await openDatabase();
 await db.query(`insert into auth.users(id,email,raw_user_meta_data) values($1,'a@example.com','{"full_name":"Customer A"}'),($2,'b@example.com','{"name":"Customer B"}')`,[A,B]);
});
after(()=>db?.close());
const as=(...query)=>runAs(db,...query);
const create=(user,item={})=>{
 const row={id:randomUUID(),kind:'study',name:'My study',content:{notes:'private'},...item};
 if(row.kind==='study'&&!('prices' in row))row.prices={columns:['SPY']};
 const keys=Object.keys(row),values=keys.map(key=>row[key]&&typeof row[key]==='object'?JSON.stringify(row[key]):row[key]);
 return as(user,`insert into saved_items(${keys}) values(${keys.map((_,i)=>'$'+(i+1))}) on conflict do nothing`,values).then(result=>({id:row.id,added:result.affectedRows}));
};
const count=async(user,where='true')=>(await as(user,'select count(*)::int n from saved_items where '+where)).rows[0].n;
const denied=/permission denied|row-level security/;

test('a customer can create, open, save and delete their own work',async()=>{
 const {id}=await create(A);
 const [row]=(await as(A,'select * from saved_items where id=$1',[id])).rows;
 assert.equal(row.owner,A);assert.equal(row.version,1);assert.deepEqual(row.prices,{columns:['SPY']});
 assert.equal((await as(A,`update saved_items set name='Renamed',content='{"notes":"new"}' where id=$1 and version=1`,[id])).affectedRows,1);
 const [saved]=(await as(A,'select * from saved_items where id=$1',[id])).rows;
 assert.equal(saved.version,2);assert.deepEqual(saved.content,{notes:'new'});assert.deepEqual(saved.prices,row.prices);
 assert.equal((await as(A,'delete from saved_items where id=$1',[id])).affectedRows,1);assert.equal(await count(A),0);
});
test('customer B can never see, change, delete or plant customer A’s work',async()=>{
 const {id}=await create(A);
 assert.equal(await count(B),0);
 assert.equal((await as(B,"update saved_items set name='Stolen'")).affectedRows,0);
 assert.equal((await as(B,'delete from saved_items')).affectedRows,0);
 await assert.rejects(create(B,{owner:A}),denied);
 await assert.rejects(as(B,'update saved_items set owner=$1',[A]),denied);
 // Reusing A's ID works normally for B, so it neither fails nor reveals that A has it.
 assert.equal((await create(B,{id,name:'B copy'})).added,1);
 assert.equal((await as(A,'select name from saved_items where id=$1',[id])).rows[0].name,'My study');
 await as(A,'delete from saved_items');await as(B,'delete from saved_items');
});
test('signed-out visitors reach nothing',async()=>{
 for(const sql of ['select * from saved_items','delete from saved_items','select * from events',"insert into events(action) values('signed_in')",'select * from reporting.customers','select * from auth.users'])await assert.rejects(as(null,sql),denied,sql);
 await assert.rejects(create(null),denied);
});
test('prices, versions, dates and kinds cannot be changed after creation',async()=>{
 const {id}=await create(A);
 for(const change of ["prices='{}'",'version=9','created_at=now()','updated_at=now()',"kind='game'",'id=gen_random_uuid()',"story_id='x'"])await assert.rejects(as(A,'update saved_items set '+change),denied,change);
 await assert.rejects(create(A,{version:9}),denied);await assert.rejects(create(A,{created_at:'2020-01-01'}),denied);
 await assert.rejects(as(A,'truncate saved_items'),denied);
 await as(A,'delete from saved_items where id=$1',[id]);
});
test('an old copy cannot overwrite a newer one',async()=>{
 const {id}=await create(A),save=name=>as(A,'update saved_items set name=$1 where id=$2 and version=1',[name,id]);
 assert.equal((await save('First device')).affectedRows,1);assert.equal((await save('Second device')).affectedRows,0);
 assert.equal((await as(A,'select name from saved_items')).rows[0].name,'First device');await as(A,'delete from saved_items');
});
test('each customer keeps at most 20 of each kind, and a repeated create adds nothing',async()=>{
 let last;for(let i=0;i<20;i++)last=await create(A);
 await assert.rejects(create(A),/item_limit/);assert.equal((await create(A,{id:last.id})).added,0);assert.equal(await count(A),20);
 assert.equal((await create(B)).added,1);assert.equal((await create(A,{kind:'game'})).added,1);
 await as(A,'delete from saved_items where id=$1',[last.id]);assert.equal((await create(A)).added,1);
 await as(A,'delete from saved_items');await as(B,'delete from saved_items');
});
test('stories keep one copy each and only studies carry prices',async()=>{
 const story={kind:'story',story_id:'tuition'};
 assert.equal((await create(A,story)).added,1);assert.equal((await create(A,story)).added,0);
 assert.equal((await create(A,{...story,story_id:'other'})).added,1);assert.equal((await create(B,story)).added,1);
 for(const bad of [{kind:'story'},{kind:'study',story_id:'tuition'},{kind:'study',prices:null},{kind:'game',prices:{}},{kind:'chat'},{name:''},{name:'x'.repeat(81)},{prices:[1]}])await assert.rejects(create(A,bad),/check constraint/,JSON.stringify(bad));
 await as(A,'delete from saved_items');await as(B,'delete from saved_items');
});
test('size limits hold on create and on every save',async()=>{
 const mb=1024*1024,text=size=>({t:'x'.repeat(size)});
 const {id}=await create(A,{content:text(1.5*mb-100),prices:text(4*mb-100)});
 await assert.rejects(create(A,{content:text(1.5*mb)}),/content_size/);await assert.rejects(create(A,{prices:text(4*mb)}),/prices_too_large/);
 await assert.rejects(as(A,'update saved_items set content=$1 where id=$2',[JSON.stringify(text(1.5*mb)),id]),/content_size/);
 await as(A,'delete from saved_items');
});
test('one customer can store 25 MB in total, counted on create and on every save',async()=>{
 const random=mb=>({t:randomBytes(mb*786432).toString('base64')}),small=[];
 for(let i=0;i<4;i++)small.push((await create(A,{kind:'game'})).id);
 for(let i=0;i<6;i++)await create(A,{prices:random(3.9)});
 const grow=id=>as(A,'update saved_items set content=$1 where id=$2',[JSON.stringify(random(1.2)),id]);
 await assert.rejects(create(A,{prices:random(3.9)}),/storage_limit/);await grow(small[0]);await assert.rejects(grow(small[1]),/storage_limit/);
 assert.equal((await as(A,"update saved_items set name='Still editable'")).affectedRows,10);assert.equal((await create(B,{prices:random(3.9)})).added,1);
 await as(A,'delete from saved_items');await as(B,'delete from saved_items');
});
test('saved work comes back exactly as it was sent',async()=>{
 const raw='{"b":1.50,"a":[1,2],"10":true}';await as(A,"insert into saved_items(id,kind,name,content) values(gen_random_uuid(),'game','g',$1)",[raw]);
 assert.equal((await as(A,'select content::text raw from saved_items')).rows[0].raw,raw);await as(A,'delete from saved_items');
});
test('creates still wait their turn',async()=>{
 // PGlite has one connection, so it cannot run the race itself; this only guards the line that prevents it.
 const {rows}=await db.query("select prosrc from pg_proc where proname='before_item_write'");assert.match(rows[0].prosrc,/perform pg_advisory_xact_lock/);
});
test('usage records take only the eight listed actions, for yourself, and cannot be read back',async()=>{
 const record=(user,action,owner=user)=>as(user,'insert into events(owner,action) values($1,$2)',[owner,action]);
 for(const action of ['signed_in','opened_understanding','opened_portfolio','opened_story','created_study','finished_story','saved_game','downloaded_report'])await record(A,action);
 await record(A,'signed_in');await assert.rejects(record(A,'bought AAPL'),/check constraint/);await assert.rejects(record(B,'signed_in',A),denied);
 for(const sql of ['select * from events','delete from events',"update events set action='saved_game'","insert into events(action,at) values('signed_in','2020-01-01')"])await assert.rejects(as(A,sql),denied,sql);
});
test('the customer report is private and has one correct row each',async()=>{
 for(const user of [A,B])for(const sql of ['select * from reporting.customers','select private.before_item_write()'])await assert.rejects(as(user,sql),denied,sql);
 const {rows}=await db.query('select * from reporting.customers order by email');assert.equal(rows.length,2);
 assert.equal(rows[0].name,'Customer A');assert.equal(rows[0].actions.signed_in,2);assert.equal(rows[0].actions.saved_game,1);assert.ok(rows[0].last_visit);
 assert.equal(rows[1].name,'Customer B');assert.deepEqual(rows[1].actions,{});assert.equal(rows[1].last_visit,null);
});
test('opening a section counts once an hour, and actions are deleted after 12 months',async()=>{
 const record=(user,action,owner=user)=>as(user,'insert into events(owner,action) values($1,$2)',[owner,action]),total=async(user,action)=>(await db.query('select count(*)::int n from events where owner=$1 and action=$2',[user,action])).rows[0].n;
 await db.query('delete from events');
 for(let i=0;i<3;i++){await record(A,'opened_story');await record(A,'created_study');}
 assert.deepEqual([await total(A,'opened_story'),await total(A,'created_study')],[1,3]);
 await record(B,'opened_story');await record(A,'opened_portfolio');assert.equal(await total(B,'opened_story'),1);
 // Trying to record for someone else fails the same way whether or not they were just here.
 await assert.rejects(record(B,'opened_portfolio',A),denied);
 await db.query("update events set at=now()-interval '61 minutes' where action='opened_story'");await record(A,'opened_story');assert.equal(await total(A,'opened_story'),2);
 await db.query("update events set at=now()-interval '13 months' where action='created_study'");await record(B,'saved_game');assert.equal(await total(A,'created_study'),0);assert.equal(await total(A,'opened_story'),2);
});
test('the check file for a real project passes, and the later files can be run twice',async()=>{
 for(const file of ['usage-rules','delete-account'])await db.exec(await readFile('database/'+file+'.sql','utf8'));
 const results=await db.exec(await readFile('database/sign-in-schema-check.sql','utf8'));assert.match(results.at(-1).rows[0].result,/^ALL \d+ CHECKS PASSED$/);console.log(results.at(-1).rows[0].result);
});
test('every public table is locked by default and the only open function is deleting yourself',async()=>{
 const open=await db.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and not relrowsecurity");assert.deepEqual(open.rows,[]);
 const extra=await db.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind in ('v','m','f') union all select proname from pg_proc where pronamespace='public'::regnamespace");assert.deepEqual(extra.rows,[{relname:'delete_account'}]);
});
test('deleting an account removes every row',async()=>{
 await assert.rejects(as(null,'select delete_account()'),denied);
 await create(A);await create(B);await as(A,'select delete_account()');
 for(const table of ['saved_items','events'])assert.equal((await db.query(`select count(*)::int n from ${table} where owner=$1`,[A])).rows[0].n,0,table);
 assert.equal(await count(A),0);await assert.rejects(create(A),/foreign key/);assert.equal(await count(B),1);
});

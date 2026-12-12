import test from 'node:test';
import assert from 'node:assert/strict';
import {metrics,path,rolling,monthly,transfer,csv,priceCSV,riskShares,holdingAmount} from '../web/engine.mjs';
import {strictJSON} from '../web/workspaces.mjs';
import {deal,pick,submit,companies,profile} from '../web/characters.mjs';
import {simulate} from '../web/simulation-worker.mjs';
import coach,{validateBody} from '../api/coach.mjs';

test('hand calculations, initial loss drawdown, fees and constant ratios',()=>{
 const m=metrics([.1,-.1],252,.04,.95);assert.ok(Math.abs(m.total_return+.01)<1e-12);assert.ok(Math.abs(m.max_drawdown+.1)<1e-12);
 assert.equal(metrics([0,0],252,0).sharpe_ratio,null);
 const p=path([[.1,-.1],[-.1,.1]],['2024-01-01','2024-01-02'],[.5,.5],'Daily',100);
 assert.ok(p.costs[1]>0);assert.ok(p.wealth[2]<1);
 assert.ok(Math.abs(p.impacts[2].reduce((a,b)=>a+b,0)-(p.wealth[2]-p.wealth[1]))<1e-12);
 const loss=path([[-.1],[-.1]],['2024-01-01','2024-01-02'],[1]);assert.ok(Math.abs(loss.drawdown[2]+.19)<1e-12);
});
test('rolling peaks reset and missing months are not zero-filled',()=>{
 const windows=rolling([200,100,90,95],2,.1);assert.ok(Math.abs(windows[0].drawdown+.55)<1e-12);assert.ok(Math.abs(windows[1].drawdown+.1)<1e-12);assert.equal(windows[1].over,false);
 const months=monthly([.1,-.1,.2],['2024-01-02','2024-01-03','2024-03-01']);assert.equal(months.length,2);assert.ok(Math.abs(months[0].return+.01)<1e-12);assert.equal(months[1].month,'2024-03');
});
test('allocation transfers preserve other holdings and reject overspending',()=>{
 assert.deepEqual(transfer([.6,.3,.1],0,1,.15).map(v=>Math.round(v*100)),[45,45,10]);
 assert.throws(()=>transfer([.6,.4],0,1,.7));assert.throws(()=>transfer([.6,.4],0,0,.1));
});
test('strict workspace JSON rejects duplicates, infinity, bad syntax and deep nesting',()=>{
 for(const raw of ['{"x":1,"x":2}','{"x":1e999}','{"x":NaN}','{"x":1} trailing','[1,]','["bad\\q"]','['.repeat(40)+'0'+']'.repeat(40)])assert.throws(()=>strictJSON(raw));
 assert.equal(strictJSON('{"name":"Quoted \\"text\\"","values":[1,true,null]}').values[0],1);
 const safe=strictJSON('{"__proto__":{"polluted":true}}');assert.equal(Object.getPrototypeOf(safe),null);assert.equal({}.polluted,undefined);
});
test('CSV quoting and formula safety',()=>{
 assert.ok(csv(['Note'],[['=HYPERLINK("unsafe")']]).includes("'=HYPERLINK"));
 assert.throws(()=>priceCSV('Date,A\n2024-01-01,100'));
});
test('random deal and timer stay stable, submission freezes input',()=>{
 const game=deal(()=>.25);assert.equal(new Set(game.deck.map(c=>c.name)).size,10);assert.equal(companies.length,24);
 pick(game,1,100);pick(game,2,200);assert.equal(game.deadline,null);pick(game,3,300);assert.equal(game.deadline,900300);assert.equal(pick(game,4,400),false);
 game.draft='My educational plan considers goals, evidence, shared risks and revision triggers.';
 game.allocations=[25,25,0,50];const s=submit(game,900301);assert.equal(s.on_time,false);assert.equal(s.elapsed_seconds,900);assert.throws(()=>submit(game));
 assert.equal(profile('rowan',{depth:'Research'}).depth,'Research');assert.throws(()=>profile('rowan',{depth:'Genius'}));
});
test('seeded joint simulations reproduce results and preserve a constant asset',()=>{
 const input={returns:[[.01,0],[-.02,0],[.03,0]],weights:[0,1],initial:[0,1],settings:{ppy:252,policy:'Daily',fee:10},days:63,count:250,block:5,seed:42};
 const a=simulate(input),b=simulate(input);assert.deepEqual(a,b);assert.equal(a.lossFraction,0);assert.ok(a.bands.every(row=>row.every(v=>v===1)));
 const r=riskShares([[.01,0],[-.02,0],[.03,0]],[0,1]);assert.deepEqual(r.shares,[null,null]);
});
test('provider input validates consent, characters and game data',()=>{
 assert.throws(()=>validateBody({mode:'chat',question:'Hello',character:profile('rowan'),consent:false}));
 const body=validateBody({mode:'chat',question:'Explain risk.',character:profile('rowan'),consent:true,history:[{role:'system',content:'untrusted'}],context:{source:'Demo'}});
 assert.equal(body.store,false);assert.equal(body.max_output_tokens,1800);assert.ok(body.input.every(m=>m.role!=='system'));
 const game=deal(()=>.1);[0,1,2].forEach(i=>pick(game,i,0));game.draft='My educational plan considers goals, evidence, shared risks and revision triggers.';const submission=submit(game,100);
 assert.equal(validateBody({mode:'game',character:profile('mira'),consent:true,submission}).input[0].role,'user');
 submission.allocation_percent.Cash=99;assert.throws(()=>validateBody({mode:'game',character:profile('mira'),consent:true,submission}));
});
test('server connection never returns its secret and provider failures are sanitized',async()=>{
 const previous=process.env.OPENAI_API_KEY,oldFetch=globalThis.fetch;process.env.OPENAI_API_KEY='test-private-token';
 function response(){return {code:200,headers:{},setHeader(k,v){this.headers[k]=v;return this;},status(v){this.code=v;return this;},json(v){this.body=v;return this;},end(){return this;}};}
 try{
 const status=response();await coach({method:'GET'},status);assert.deepEqual(status.body,{enabled:true});
 globalThis.fetch=async()=>{throw Error('test-private-token raw error');};
 const res=response();await coach({method:'POST',headers:{host:'localhost','x-session-id':'testing-session-00001'},body:{mode:'chat',character:profile('rowan'),consent:true,question:'Explain risk.'}},res);
 assert.equal(res.code,502);assert.ok(!JSON.stringify(res.body).includes('test-private-token'));
 }finally{globalThis.fetch=oldFetch;if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;}
});

test('holdings decimal conventions prevent silent misvaluation',()=>{
 assert.equal(holdingAmount('$1,234.56'),1234.56);assert.equal(holdingAmount('1.234,56',true),1234.56);
 assert.equal(holdingAmount('1e-8'),1e-8);assert.throws(()=>holdingAmount('1,5'));assert.throws(()=>holdingAmount('1.23,456',true));
});


test('display formatting keeps the minus before currency and replay axes fixed',async()=>{
 const {money,pct,num,chart,table}=await import('../web/ui.mjs');
 assert.equal(money(-1312.4,'USD'),'−$1,312');assert.equal(money(-0.4,'EUR'),'€0');
 assert.equal(money(12.345,'GBP',2),'£12.35');assert.equal(money(NaN),'—');
 assert.equal(pct(-.00001),'0.0%');assert.equal(pct(-.0312,2),'−3.12%');assert.equal(num(-12),'−12');
 assert.match(table(['Asset','Impact'],[['A','−$12']]),/class="numeric loss"/);
 const series=[{name:'Value',values:[100,90,120]}],dates=['2024-01-01','2024-01-02','2024-01-03'];
 const first=chart(series,dates,{through:0}),last=chart(series,dates,{through:2});
 assert.deepEqual(first.match(/<text.*?<\/text>/g),last.match(/<text.*?<\/text>/g));
 assert.equal(first.match(/points="([^"]*)"/)[1].split(' ').length,1);
 assert.equal(last.match(/points="([^"]*)"/)[1].split(' ').length,3);
});

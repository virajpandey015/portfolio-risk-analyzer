import test from 'node:test';
import assert from 'node:assert/strict';
import {metrics,path,rolling,monthly,transfer,csv,priceCSV,riskShares,holdingAmount} from '../web/engine.mjs';
import {strictJSON} from '../web/workspaces.mjs';
import {deal,pick,submit,companies,profile} from '../web/characters.mjs';
import {simulate} from '../web/simulation-worker.mjs';
import coach,{validateBody} from '../api/coach.mjs';
import me from '../api/me.mjs';
import {study,views,mixFor} from '../web/home-lab.mjs';
import {between} from '../web/roll.mjs';
import {readdirSync,readFileSync} from 'node:fs';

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
test('account status stays off by default, follows the AI key and is never cached',async()=>{
 const saved={ACCOUNTS_ON:process.env.ACCOUNTS_ON,OPENAI_API_KEY:process.env.OPENAI_API_KEY};
 async function ask(env={},method='GET'){
  for(const key of Object.keys(saved)){delete process.env[key];if(key in env)process.env[key]=env[key];}
  const res={headers:{},getHeader(k){return this.headers[k];},setHeader(k,v){this.headers[k]=v;return this;},status(v){this.code=v;return this;},json(v){this.body=v;return this;},end(){return this;}};
  await me({method},res);assert.equal(res.headers['Cache-Control'],'private, no-store');return res;
 }
 try{
  const off=await ask();assert.equal(off.code,200);assert.deepEqual(off.body,{accounts:false,ai:false,user:null});
  assert.deepEqual((await ask({OPENAI_API_KEY:'test-private-token'})).body,{accounts:false,ai:true,user:null});
  assert.equal((await ask({ACCOUNTS_ON:'true'})).code,503,'accounts on without their settings must not look signed in or switched off');
  assert.equal((await ask({ACCOUNTS_ON:'false'})).body.accounts,false);
  const post=await ask({},'POST');assert.equal(post.code,405);assert.equal(post.headers.Allow,'GET');assert.equal(post.body,undefined);
 }finally{for(const [key,value] of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value;}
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

test('holdings review detects export formats, reports every bad row and combines duplicates',async()=>{
 const {decodeTable,detectHoldings,readHoldings,reviewHoldings}=await import('../web/holdings.mjs');
 const text='Account export\nSymbol;Market Value\nSPY;"1.234,50"\nSPY;"765,50"\nIEF;"500,00"';
 assert.deepEqual(detectHoldings(text),{delimiter:';',header:2});const parsed=readHoldings(text,detectHoldings(text));assert.deepEqual(parsed.names,['Symbol','Market Value']);
 const rows=parsed.body.map((r,i)=>({row:i+3,symbol:r[0],amount:r[1],include:true}));
 const good=reviewHoldings(rows,{comma:true});assert.deepEqual(good.holdings,[{symbol:'SPY',amount:2000},{symbol:'IEF',amount:500}]);assert.deepEqual(good.weights,[.8,.2]);assert.equal(good.combined,1);
 const bad=reviewHoldings([...rows,{row:6,symbol:'Bad symbol',amount:'oops',include:true},{row:7,symbol:'TOTAL',amount:'100',include:false}],{comma:true});
 assert.equal(bad.issues.length,2);assert.deepEqual(bad.holdings,[]);assert.equal(bad.excluded,1);
 assert.equal(reviewHoldings(rows.map(r=>({...r,include:false}))).issues.length,1);
 assert.throws(()=>readHoldings('Symbol,Value\nSPY,10,extra'),/has 3 columns/);
 assert.throws(()=>readHoldings('Symbol,Symbol\nSPY,10'),/unique/);
 assert.deepEqual(detectHoldings('Ticker\tShares\nSPY\t10'),{delimiter:'\t',header:1});
 const raw=new Uint8Array([255,254,...Array.from('Symbol,Value').flatMap(c=>[c.charCodeAt(0),0])]);assert.equal(decodeTable(raw.buffer),'Symbol,Value');
 assert.throws(()=>decodeTable(new Uint8Array([255]).buffer),/UTF-8 or UTF-16/);
});


test('CSV rejects malformed quotes instead of silently changing amounts',async()=>{
 const {csvRows}=await import('../web/engine.mjs');
 assert.deepEqual(csvRows('Symbol;Value;Note\nSPY;"1.234,50";"First line\nsecond ""quoted"" line"',';'),[['Symbol','Value','Note'],['SPY','1.234,50','First line\nsecond "quoted" line']]);
 for(const raw of ['Symbol,Value\nSPY,1""000','Symbol,Value\nSPY,"100"oops','Symbol,Value\nSPY,"100'])assert.throws(()=>csvRows(raw),/CSV|quoted/);
 assert.deepEqual(csvRows('A,B\r\n"one" ,two\r\n'),[['A','B'],['one','two']]);
});


test('chart ticks remain readable for small differences, flat values and large portfolios',async()=>{
 const {chart}=await import('../web/ui.mjs');
 const dates=['2024-01-01','2024-01-02'];
 assert.ok(chart([{name:'Relative value',values:[1,1.005]}],dates).includes('1.005'));
 assert.ok(chart([{name:'Flat',values:[0,0]}],dates,{percent:true}).includes('0.10%'));
 const large=chart([{name:'Large value',values:[1e12,1.1e12]}],dates);assert.ok(large.includes('1.0e12'));assert.ok(!large.includes('Infinity'));
 assert.match(chart([],dates),/No chart observations/);assert.throws(()=>chart([{name:'Invalid',values:[1,NaN]}],dates),/finite/);
});

test('reports use the selected comparison and remain self-contained with escaped notes',async()=>{
 const {analyze}=await import('../web/engine.mjs'),{comparisonFor}=await import('../web/workspaces.mjs'),{studyReport}=await import('../web/report.mjs');
 const dates=[];for(let i=0;dates.length<40;i++){const d=new Date(Date.UTC(2024,0,1+i));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));}
 const data={columns:['A<img src=x>','B'],dates,values:dates.map((_,i)=>[100+i,100])},settings={ppy:252,policy:'Daily',fee:100,rf:.04,confidence:.95},a=analyze(data,[.8,.2],settings),study={id:'test',data,settings,weights:[.8,.2],start:dates[0],end:dates.at(-1),capital:10000,currency:'USD',comparison:'B',name:'Study <img src=x>',source:'Uploaded <script>unsafe</script>'};
 const comparison=comparisonFor(study,a);assert.equal(comparison.label,'B (buy and hold)');assert.equal(comparison.fee,0);assert.equal(comparison.path.wealth.at(-1),1);
 assert.throws(()=>comparisonFor({...study,comparison:'Missing'},a),/belong/);
 const html=studyReport({study,analysis:a,notes:'<script>unsafe()</script>\nA saved note.'});
 assert.ok(html.includes('Results at a glance'));assert.ok(html.includes('&lt;img src=x&gt;'));assert.ok(html.includes('&lt;script&gt;unsafe()&lt;/script&gt;'));
 assert.ok(!/<script|<img|chart-inspect|aria-describedby=/.test(html));assert.equal((html.match(/<svg /g)||[]).length,2);assert.ok(html.includes('B (buy and hold)'));
});

test('data checks retain real observation indices and cap examples without losing the count',async()=>{
 const {priceDiagnostics,largePriceMoves}=await import('../web/data-quality.mjs');
 const a={data:{columns:['A','B'],dates:['2024-01-05','2024-01-08','2024-01-09'],values:[[100,100],[200,100],[200,25]]},assetReturns:[[1,0],[0,-.75]],path:{returns:[.5,-.375]},settings:{confidence:.95}};
 const d=priceDiagnostics(a);assert.equal(d.largeMoveCount,2);assert.equal(d.longestGapDays,3);assert.deepEqual(d.examples.map(r=>[r.index,r.asset,r.change]),[[1,'A',1],[2,'B',-.75]]);assert.ok(Math.abs(d.tailObservations-.1)<1e-12);
 const many={...a,data:{columns:['A','B'],dates:Array.from({length:101},(_,i)=>new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10)),values:Array.from({length:101},()=>[1,2])},assetReturns:Array.from({length:100},()=>[1,-.75]),path:{returns:Array(100).fill(0)}};
 assert.equal(priceDiagnostics(many).largeMoveCount,200);assert.equal(priceDiagnostics(many).examples.length,100);assert.equal([...largePriceMoves(many)].length,200);
});

test('period contributions include drift and fees and reconcile to the return gap',async()=>{
 const {pathPeriod}=await import('../web/engine.mjs');
 const dates=['2024-01-02','2024-01-03','2024-02-01','2024-02-02'];
 const returns=[[.2,0],[-.05,.1],[-.2,.05],[.03,-.09]];
 const portfolio=path(returns,dates,[.75,.25],'Monthly',75);
 const benchmark=path(returns,dates,[0,1],'Buy and hold',0);
 const a=pathPeriod(portfolio,2,4),b=pathPeriod(benchmark,2,4);
 assert.equal(a.values[0],1);
 assert.equal(a.values.length,3);
 assert.equal(a.total,portfolio.wealth[4]/portfolio.wealth[2]-1);
 assert.ok(a.contributions.at(-1)<0);
 assert.equal(b.contributions[0],0);
 assert.equal(b.contributions.at(-1),0);
 assert.ok(Math.abs(b.contributions[1]-(1.05*.91-1))<1e-12);
 const gap=a.contributions.reduce((total,value,i)=>total+value-b.contributions[i],0);
 assert.ok(Math.abs(gap-(a.total-b.total))<1e-12);
 assert.ok(a.drawdown<0);
 assert.throws(()=>pathPeriod(portfolio,2,2),/two price dates/);
});

test('price file alignment keeps only common dates and reports missing rows without filling',async()=>{
 const {parsePriceTable,alignPriceTables}=await import('../web/price-files.mjs');
 const dates=[];
 for(let i=0;dates.length<38;i++){
  const date=new Date(Date.UTC(2024,0,1+i));
  if(![0,6].includes(date.getUTCDay()))dates.push(date.toISOString().slice(0,10));
 }
 const first=parsePriceTable('Date,Close,Adjusted Close\n'+dates.map((date,i)=>date+','+(50+i)+','+(100+i)).join('\n'));
 const second=parsePriceTable('Date;Adjusted Close\n'+dates.slice(2).filter(date=>date!==dates[10]).map(date=>date+';50,5').join('\n'));
 assert.equal(first.guess,2);
 const files=[{...first,name:'A',price:first.guess},{...second,name:'B',price:second.guess,decimalComma:true}];
 const {data,coverage}=alignPriceTables(files,252);
 assert.equal(data.dates.length,35);
 assert.deepEqual(data.values[0],[102,50.5]);
 assert.equal(data.dates.includes(dates[10]),false);
 assert.deepEqual(coverage.map(({excluded,inside})=>[excluded,inside]),[[3,1],[0,0]]);
 assert.throws(()=>alignPriceTables([files[0],{...files[1],name:'A'}],252),/distinct/);
 assert.throws(()=>alignPriceTables([files[0],{...files[1],rows:[...second.rows,second.rows[0]]}],252),/duplicate date/);
});

test('maximum-size legacy and compact workspaces can be restored',async()=>{
 const {restoreWorkspace,workspace}=await import('../web/workspaces.mjs');
 const dates=Array.from({length:20000},(_,i)=>new Date(Date.UTC(1950,0,1+i)).toISOString().slice(0,10));
 const columns=Array.from({length:12},(_,i)=>'Series '+(i+1));
 const values=dates.map((_,i)=>columns.map((__,j)=>Math.exp(-14+Math.sin(i*.01+j)*.12)));
 const study={data:{dates,columns,values},weights:columns.map(()=>1/12),settings:{ppy:365,policy:'Buy and hold',fee:0,rf:.04,confidence:.95},capital:10000,currency:'USD',start:dates[0],end:dates.at(-1),source:'Long daily sample',name:'Large study'};
 const legacy=JSON.stringify(workspace(study,'Preserve the notes.'),null,2);
 assert.ok(Buffer.byteLength(legacy)>5*1024*1024);
 const restored=restoreWorkspace(legacy);
 assert.deepEqual(restored.data.values.at(-1),study.data.values.at(-1));
 assert.equal(restored.data.dates.length,20000);
 assert.equal(restored.notes,'Preserve the notes.');
 assert.deepEqual(restoreWorkspace(JSON.stringify(workspace(restored,restored.notes))).data.columns,columns);
});

test('policy comparisons reuse the same history and expose compounding and zero-fee trades',async()=>{
 const {comparePolicies}=await import('../web/policy-worker.mjs');
 const input={dates:['2024-01-30','2024-01-31','2024-02-01','2024-02-02'],returns:[[.1,-.1],[.1,-.1],[-.1,.1],[-.1,.1]],weights:[.5,.5],settings:{ppy:252,rf:.04,confidence:.95},fee:100};
 const [hold,monthly,daily]=comparePolicies(input);
 assert.equal(hold.traded,0);
 assert.equal(hold.gross,hold.ending);
 assert.equal(monthly.tradeEvents,1);
 assert.equal(daily.tradeEvents,3);
 assert.ok(monthly.gross>monthly.ending);
 assert.ok(daily.gross>daily.ending);
 assert.ok(Math.abs(monthly.fees-monthly.traded*.01)<1e-12);
 const free=comparePolicies({...input,fee:0});
 assert.equal(free[2].fees,0);
 assert.ok(free[2].traded>0);
 assert.equal(free[2].ending,daily.gross);
 assert.equal(free[1].ending,monthly.gross);
});

test('practice uses the locked allocations and preserves cash under fictional shocks',async()=>{
 const {practiceOutcome}=await import('../web/game-practice.mjs');
 const submission={companies:[{name:'A'},{name:'B'},{name:'C'}],allocation_percent:{A:50,B:15,C:10,Cash:25},hypothetical_capital:10000};
 const broad=practiceOutcome(submission,'broad','A'),company=practiceOutcome(submission,'single','A');
 assert.equal(broad.change,-1500);
 assert.equal(broad.ending_value,8500);
 assert.equal(company.change,-1750);
 assert.equal(company.holdings.find(row=>row.name==='Cash').impact,0);
 assert.equal(submission.allocation_percent.A,50);
 assert.throws(()=>practiceOutcome(submission,'single','D'),/Choose a practice scenario/);
});

test('large chart sampling preserves outliers without exposing future points in replay',async()=>{
 const {chart}=await import('../web/ui.mjs');
 const values=Array(2001).fill(100),dates=values.map((_,index)=>String(index));
 values[503]=120;values[504]=80;
 const series=[{name:'Sample',values}];
 const ys=markup=>markup.match(/points="([^"]*)"/)[1].split(' ').map(point=>Number(point.split(',')[1]));
 const through=ys(chart(series,dates,{through:503}));
 assert.ok(through.includes(42));
 assert.ok(!through.includes(318));
 const full=ys(chart(series,dates));
 assert.ok(full.includes(42));
 assert.ok(full.includes(318));
 assert.ok(full.length<1202);
});

test('portable findings retain their original evidence and remap only their dataset association',async()=>{
 const {restoreFindings,mergeFindings}=await import('../web/findings.mjs');
 const dates=['2024-01-02','2024-01-03','2024-01-04'];
 const finding={type:'drawdown_case',finding_id:crypto.randomUUID(),peak:dates[0],trough:dates[1],annotation:'Check costs.',settings:{source:'Synthetic demo',rebalance:'Daily',cost_bps_per_dollar_traded:5,analysis_start:dates[0],analysis_end:dates[2],dataset_id:'old'}};
 const restored=restoreFindings([finding],dates);
 assert.equal(restored[0].restored,true);
 assert.throws(()=>restoreFindings([finding,finding],dates),/invalid type/);
 assert.throws(()=>restoreFindings([{...finding,trough:'2040-01-01'}],dates),/outside/);
 const merged=mergeFindings([finding],restored,'new');
 assert.equal(merged.length,1);
 assert.equal(merged[0].settings.dataset_id,'new');
 assert.equal(finding.settings.dataset_id,'old');
 assert.equal(merged[0].annotation,finding.annotation);
 assert.equal(mergeFindings(Array.from({length:12},()=>({...finding,finding_id:crypto.randomUUID()})),restored,'new'),null);
});

test('benchmark groups pair same-day returns and include the exact band limits in quiet days',async()=>{
 const {benchmarkDays}=await import('../web/benchmark-days.mjs');
 const dates=['2024-01-01','2024-01-02','2024-01-03','2024-01-04','2024-01-05','2024-01-08'];
 const result=benchmarkDays([-.02,.004,-.005,.025,0],[-.03,.005,-.005,.02,0],dates,.005);
 assert.deepEqual(result.map(group=>group.days.map(row=>row.date)),[[dates[1]],[dates[2],dates[3],dates[5]],[dates[4]]]);
 assert.equal(result[0].summary.above,1);
 assert.equal(result[1].summary.tied,2);
 assert.equal(result[1].summary.below,1);
 assert.ok(Math.abs(result[0].summary.mean_gap-.01)<1e-12);
 assert.equal(benchmarkDays([0],[0],dates.slice(0,2),0)[0].summary,null);
 assert.throws(()=>benchmarkDays([0],[0],dates.slice(0,2),-.01),/daily comparison band/);
});

test('one-day shock contributions reconcile and a total loss stops at zero',async()=>{
 const {shockOutcome}=await import('../web/stress-view.mjs');
 const result=shockOutcome([.6,.25,.15],[-.3,.12,0],10000);
 assert.equal(result.ending,8500);
 assert.ok(Math.abs(result.dollars.reduce((a,b)=>a+b,0)-result.impact)<1e-9);
 assert.equal(shockOutcome([1,1,1],[-1,-1,-1],10000).ending,0);
 assert.throws(()=>shockOutcome([.6,.4],[-1.1,0],10000),/between/);
});

test('homepage snapshot and sample figures match the engine on the demo prices',()=>{
 const [head,...rows]=readFileSync(new URL('../examples/synthetic_prices.csv',import.meta.url),'utf8').trim().split('\n').map(line=>line.split(','));
 const data={columns:head.slice(1),dates:rows.map(r=>r[0]),values:rows.map(r=>r.slice(1).map(Number))};
 assert.deepEqual(mixFor(60),[.4,.2,.3,.1]);
 const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8'),r=study(data,60);
 // Stale snapshot? Paste views.overview(study(data,60)) into #pw-panel and recheck the card and method figures in web/index.html.
 assert.ok(html.includes(views.overview(r)),'product window snapshot is stale');
 assert.deepEqual([r.end,r.drop,r.growth,r.low,r.top],['$9,571','−13.8%','−4.3%','$9,370','Equity · 58%']);
 const usd=v=>(v<0?'−':'+')+'$'+Math.round(Math.abs(v)).toLocaleString('en-US'),stocks=r.by[0]+r.by[1],rest=r.by[2]+r.by[3];
 const peak=10000*r.wealth[r.peak],trough=10000*r.wealth[r.trough];
 assert.equal(Math.round(stocks+rest),Math.round(trough-peak));
 for(const v of [usd(stocks),usd(rest),usd(trough-peak),'$'+Math.round(peak).toLocaleString('en-US'),'$'+Math.round(trough).toLocaleString('en-US'),'Not by year end'])assert.ok(html.includes(v),v+' missing from the homepage');
 assert.equal(r.recovery,null);assert.deepEqual([r.dates[r.peak],r.dates[r.trough]],['2022-09-22','2022-12-14']);
 // Hand-typed figures: the ticker's drawdown and the backdrop's price axis (same scale as candles() in web/build.py).
 assert.ok(html.includes('Max drawdown '+r.drop),'ticker drawdown is stale');
 const first=data.values.map(row=>row[0]),low=Math.min(...first),high=Math.max(...first);
 // The axis is 235vh tall, so a label at y% sits at y*2.35vh; it runs down to a 0.00 baseline.
 const labels=[...html.matchAll(/<text x="100%" y="([\d.]+)%" dx="-24" dy="-7">([\d.]+)</g)].map(m=>[Number(m[1])*2.35,Number(m[2])]);
 assert.ok(labels.length>10&&labels.at(-1)[1]===0,'axis should end at 0.00');
 for(const [vh,label] of labels)assert.ok(Math.abs(label-Math.max(0,low+(880-10*vh)/480*(high-low)))<0.011,'axis label '+label+' at '+vh.toFixed(1)+'vh is stale');
});

test('broker header detection prefers market values and handles weights, international symbols, cash, and headerless tables',async()=>{
 const {detectHoldings,readHoldings,reviewHoldings,normalizeHoldingSymbol,inferCurrency,inferDecimalComma,prepareHoldingsText,holdingsJSON,cashSymbol}=await import('../web/holdings.mjs');
 const text='Broker report\nTicker;Quantity;Current Value (EUR);\nNASDAQ:AAPL;10;1.234,56;\nBRK.B;2;765,44;\nCash balance;;500,00;\nTotal';
 const parsed=readHoldings(text,detectHoldings(text));assert.equal(parsed.amount,2);assert.equal(parsed.basis,'Position value');
 const rows=parsed.body.map((row,i)=>({row:i+3,symbol:row[parsed.symbol],amount:row[parsed.amount],include:i<3}));
 assert.equal(inferCurrency(parsed.names[2],rows),'EUR');assert.equal(inferDecimalComma(rows),true);
 const review=reviewHoldings(rows,{currency:'EUR',comma:true,basis:parsed.basis});
 assert.deepEqual(review.holdings,[{symbol:'AAPL',amount:1234.56},{symbol:'BRK-B',amount:765.44},{symbol:cashSymbol,amount:500}]);
 assert.equal(review.excluded,1);assert.equal(normalizeHoldingSymbol('LSE:VOD'),'VOD.L');assert.equal(normalizeHoldingSymbol('CASH'),'CASH');
 assert.match(reviewHoldings([{row:2,symbol:'CASH',amount:'200',include:true}]).issues[0].problem,/Cash balance/);
 assert.equal(reviewHoldings([{row:2,symbol:'NASDAQ:CASH',amount:'200',include:true}]).holdings[0].symbol,'CASH');
 assert.equal(readHoldings('Trading Symbol,Qty\nSPY,5').basis,'Shares / units');
 const weights=readHoldings('Ticker,% of Portfolio\nSPY,70%\nGLD,30%');assert.equal(weights.basis,'Allocation weight');
 const weighted=weights.body.map((row,i)=>({row:i+2,symbol:row[0],amount:row[1],include:true}));
 assert.deepEqual(reviewHoldings(weighted,{basis:weights.basis}).weights,[.7,.3]);
 assert.match(reviewHoldings([{...weighted[0],amount:'0.7'},weighted[1]],{basis:weights.basis}).issues[0].problem,/mixing/i);
 assert.match(reviewHoldings([{row:2,symbol:'SPY',amount:'EUR 400',include:true}],{currency:'USD'}).issues[0].problem,/EUR/);
 assert.ok(reviewHoldings([{row:2,symbol:'Cash balance',amount:'20',include:true}],{basis:'Shares / units'}).issues.length);
 const pasted=prepareHoldingsText('AAPL 5\nMSFT 35');assert.equal(detectHoldings(pasted).header,0);
 const imported=holdingsJSON('{"positions":[{"ticker":"SPY","marketValue":6000,"extra":{"account":"local"}},{"ticker":"GLD","marketValue":4000}]}');
 assert.equal(readHoldings(imported,detectHoldings(imported)).basis,'Position value');assert.ok(!imported.includes('local'));
 assert.throws(()=>holdingsJSON('{"positions":[{"ticker":"SPY","ticker":"GLD","value":8}]}'),/invalid/);
});

test('risk snapshot measures applied weights and per-asset risk, including constant cash',async()=>{
 const {analyze,validatePrices,maxAssets}=await import('../web/engine.mjs');
 const {riskSnapshot}=await import('../web/risk-summary.mjs');
 const {cashSymbol}=await import('../web/holdings.mjs');
 const dates=Array.from({length:45},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)).filter(date=>![0,6].includes(new Date(date).getUTCDay()));
 const prices={columns:['AAPL','SPY',cashSymbol],dates,values:dates.map((_,i)=>[100*(1+i/40)*(i%2?1.02:1),100+i/10,1])};
 const weights=[.5,.3,.2],a=analyze(prices,weights,{ppy:252,policy:'Buy and hold',fee:0,rf:.04,confidence:.95}),summary=riskSnapshot(a);
 assert.equal(summary.largest.weight,.5);assert.ok(a.path.weights.at(-1)[0]>.5);assert.equal(summary.holdings[2].volatility,0);assert.equal(summary.holdings[2].drawdown,0);assert.ok(Math.abs(summary.invested-.8)<1e-12);assert.ok(summary.holdings[0].share>0);
 const columns=Array.from({length:maxAssets},(_,i)=>'Asset '+i),large={columns,dates,values:dates.map((_,i)=>columns.map((_,j)=>100+i/(j+1)))};
 assert.equal(validatePrices(large).columns.length,30);
 assert.throws(()=>validatePrices({...large,columns:[...columns,'Extra']}),/1–30/);
});

test('market prices include quote currency and normalize minor units',async t=>{
 const {default:handler}=await import('../api/prices.mjs');
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({chart:{result:[{meta:{exchangeTimezoneName:'Europe/London',currency:'GBp'},timestamp:[Date.UTC(2025,0,2,12)/1000],indicators:{adjclose:[{adjclose:[125.5]}]}}]}}),{status:200}));
 let payload;const res={setHeader(){return this;},status(code){this.code=code;return this;},json(value){payload=value;return this;}};
 await handler({method:'GET',query:{symbols:'VOD.L',start:'2025-01-01',end:'2025-01-03'}},res);
 assert.equal(res.code,200);assert.equal(payload.currencies['VOD.L'],'GBP');assert.ok(Math.abs(payload.prices['VOD.L']['2025-01-02']-1.255)<1e-12);
});

test('supplied price history retains every reviewed holding, reorders columns and inserts cash at constant value',async()=>{
 const {pricesForReviewedHoldings,cashSymbol}=await import('../web/holdings.mjs');
 const dates=Array.from({length:45},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)).filter(date=>![0,6].includes(new Date(date).getUTCDay()));
 const text='Date;PRIVATE;SPY\n'+dates.map((date,i)=>date+';'+(120+i)+';'+(100+i)).join('\n');
 const data=pricesForReviewedHoldings(text,['SPY',cashSymbol,'PRIVATE']);
 assert.deepEqual(data.columns,['SPY',cashSymbol,'PRIVATE']);assert.deepEqual(data.values[0],[100,1,120]);assert.equal(data.ppy,252);
 assert.throws(()=>pricesForReviewedHoldings(text,['SPY','MISSING']),/must match all reviewed/);
 assert.throws(()=>pricesForReviewedHoldings(text.replace(';SPY\n',';PRIVATE\n'),['SPY','PRIVATE']),/must match all reviewed/);
});

test('review refuses misleading currency signs and malformed holding numbers',async()=>{
 const {reviewHoldings,normalizeHoldingSymbol,obviousNonHolding,inferCurrency}=await import('../web/holdings.mjs');
 const row=(amount,symbol='SPY')=>({row:2,symbol,amount,include:true});
 for(const [amount,options] of [['€100',{currency:'USD'}],['USD €100',{currency:'USD'}],['€10%',{basis:'Allocation weight'}],['$50',{basis:'Shares / units'}],['USD 100 USD',{currency:'USD'}],['1$23',{}],['1 2',{}]]){
  assert.ok(reviewHoldings([row(amount)],options).issues.length,amount);
 }
 assert.ok(reviewHoldings([row('100 EUR'),row('100 CAD','IEF')],{currency:'Units'}).issues.length);
 assert.ok(reviewHoldings([row('€100'),row('$100','IEF')],{currency:'Units'}).issues.length);
 for(const [amount,currency,value] of [['USD100','USD',100],['CAD $1,000','CAD',1000],['100 CAD','CAD',100],['€100','EUR',100],['1\u202f234.56','USD',1234.56],['.5','USD',.5]]){
  const result=reviewHoldings([row(amount)],{currency});assert.deepEqual(result.issues,[],amount);assert.equal(result.holdings[0].amount,value);
 }
 assert.equal(inferCurrency('Market Value USD',[row('€100')]),'USD');
 assert.equal(normalizeHoldingSymbol('NYSE:BRK.B'),'BRK-B');assert.equal(normalizeHoldingSymbol('LSE:VOD.L'),'VOD.L');assert.equal(normalizeHoldingSymbol('TOTAL1'),'TOTAL1');assert.equal(obviousNonHolding('TOTAL1','100'),false);
});

test('price imports reject hexadecimal values and unsafe covariance ranges',async()=>{
 const {pricesForReviewedHoldings}=await import('../web/holdings.mjs');
 const {analyze}=await import('../web/engine.mjs');
 const dates=Array.from({length:50},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)).filter(date=>![0,6].includes(new Date(date).getUTCDay()));
 const text='Date,SPY\n'+dates.map((date,i)=>date+','+(i===0?'0x10':100+i)).join('\n');
 assert.throws(()=>priceCSV(text),/positive finite prices/);assert.throws(()=>pricesForReviewedHoldings(text,['SPY']),/positive finite prices/);
 const values=dates.map((_,i)=>[100+i,i===0?1e-300:i===1?1e-100:1e100]);
 assert.throws(()=>analyze({columns:['SPY','BAD'],dates,values},[1,0]),/numeric range/);
});

test('holding import retains invalid first positions and recognizes currency-tagged cleaned share exports',async()=>{
 const {detectHoldings,readHoldings,prepareHoldingsText,reviewHoldings,inferCurrency,amountCurrencyColumn}=await import('../web/holdings.mjs');
 for(const source of ['SPY,0\nIEF,100','SPY,-100\nIEF,200','SPY,N/A\nIEF,200','Bad symbol,100\nIEF,200',',100\nIEF,200','SPY -100\nIEF 200']){
  const text=prepareHoldingsText(source),config=detectHoldings(text),parsed=readHoldings(text,config);
  assert.equal(config.header,0,source);assert.equal(parsed.body.length,2);
  const rows=parsed.body.map((row,i)=>({row:i+1,symbol:row[0],amount:row[1],include:true}));assert.equal(reviewHoldings(rows).issues[0].row,1);
 }
 for(const [basis,code] of [['Shares / units','GBP'],['Allocation weight','EUR'],['Position value','Units']]){
  const text=csv(['Symbol',basis+' ('+code+')'],[['SPY',3],['IEF',2]]),p=readHoldings(text,detectHoldings(text));
  assert.equal(p.basis,basis);assert.equal(inferCurrency(p.names[p.amount],[]),code);
 }
 const p=readHoldings('Symbol,Market Value,Currency\nSPY,100,USD\nVOD.L,200,GBP');
 const column=amountCurrencyColumn(p.names,p.amount);assert.equal(column,2);
 const rows=p.body.map((row,i)=>({row:i+2,symbol:row[p.symbol],amount:row[p.amount],amountCurrency:row[column],include:true}));
 assert.ok(reviewHoldings(rows,{currency:'USD'}).issues.length);assert.ok(reviewHoldings(rows,{currency:'Units'}).issues.length);
 assert.equal(inferCurrency('Market Value',[rows[1]]),'GBP');assert.deepEqual(reviewHoldings([rows[1]],{currency:'GBP'}).issues,[]);
 assert.ok(reviewHoldings([{...rows[1],amount:'USD 100'}],{currency:'GBP'}).issues.length);
 assert.ok(reviewHoldings([{...rows[1],amountCurrency:'XYZ'}],{currency:'GBP'}).issues.length);
 assert.equal(amountCurrencyColumn(['Symbol','Market Value (USD)','Currency'],1),-1);
});

test('offline reports identify applied allocation risk separately from modeled holdings drift',async()=>{
 const {analyze}=await import('../web/engine.mjs'),{studyReport}=await import('../web/report.mjs'),{pct}=await import('../web/ui.mjs');
 const dates=Array.from({length:50},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)).filter(date=>![0,6].includes(new Date(date).getUTCDay()));
 const values=dates.map((_,i)=>[100*1.02**i*(1+.02*Math.sin(i)),100*(1+.03*Math.cos(i*2))]);
 const data={columns:['A','B'],dates,values},weights=[.5,.5],settings={ppy:252,policy:'Buy and hold',fee:0,rf:.04,confidence:.95},study={id:'test',data,weights,settings,start:dates[0],end:dates.at(-1),capital:10000,currency:'USD',name:'Risk report',source:'Imported position value'},a=analyze(data,weights,settings);
 const applied=riskShares(a.assetReturns,weights,252),latest=riskShares(a.assetReturns,a.path.weights.at(-1),252);assert.notEqual(pct(applied.shares[0],2),pct(latest.shares[0],2));
 const html=studyReport({study,analysis:a});assert.match(html,/Applied risk share/);assert.match(html,/Latest modeled risk share/);assert.ok(html.includes(pct(applied.shares[0],2)));assert.ok(html.includes(pct(latest.shares[0],2)));
});

test('correlation remains in the mathematically valid interval even for identical series',()=>{
 const returns=Array.from({length:100},(_,i)=>{const value=Math.sin(i)*.01;return [value,value,-value,0];});
 const covariance=riskShares(returns,[.4,.3,.2,.1]);
 for(const row of covariance.correlations)for(const value of row)if(value!==null)assert.ok(value>=-1&&value<=1);
 assert.equal(covariance.correlations[0][1],1);assert.equal(covariance.correlations[0][2],-1);assert.equal(covariance.correlations[0][3],null);
});

test('fictional story chapters reconcile savings, expenses, modeled changes and revised goals',async()=>{
 const {stories,storyById,goalMath,revisions,evaluateStory,storyFeedback}=await import('../web/story-model.mjs');
 const maya=storyById('tuition'),choices={plan:{monthly:100,exposure:.5},event:{monthly:120,revision:'reduce'},finish:{exposure:0}};
 const outcome=evaluateStory(maya,choices);assert.equal(outcome.ledger[0].balance,2454);assert.equal(outcome.balance,3370.76);assert.equal(outcome.target,3200);assert.equal(outcome.originalDeadlineBalance,3370.76);assert.equal(outcome.originalGap,229.24);assert.equal(goalMath(maya).monthlyNeed,100);
 assert.equal(storyFeedback(maya,choices).rough.balance,3104.96);
 assert.equal(evaluateStory(maya,{plan:choices.plan}).ledger.length,1);assert.throws(()=>evaluateStory(maya,{event:choices.event}));
 for(const story of stories)for(const revision of revisions(story)){
  const chosen={plan:{monthly:story.budget,exposure:1},event:{monthly:story.budget/2,revision:revision.id},finish:{exposure:.5}};
  for(const adverse of [false,true]){const result=evaluateStory(story,chosen,{adverse});assert.equal(result.complete,true);assert.equal(result.elapsed,result.deadline);assert.ok(result.balance>=0);assert.ok(Math.abs(story.start+result.contributed+result.marketChange-result.expensePaid-result.balance)<.011);assert.ok(result.ledger.every(row=>row.balance>=0));}
  assert.throws(()=>evaluateStory(story,{...chosen,plan:{monthly:story.budget+1,exposure:.5}}));
 }
 assert.throws(()=>evaluateStory(maya,{...choices,event:{monthly:100,revision:'extend'}}));assert.throws(()=>evaluateStory(maya,{...choices,finish:{exposure:1.5}}));
 const body={mode:'story',character:profile('rowan'),consent:true,story_id:maya.id,choices,reflection:'The required saving amount is uncertain after the repair. I would revisit the goal.'};
 assert.equal(validateBody(body).input[0].role,'user');assert.match(validateBody(body).input[0].content,/3370\.76/);assert.throws(()=>validateBody({...body,consent:false}));assert.throws(()=>validateBody({...body,story_id:'unknown'}));assert.throws(()=>validateBody({...body,choices:{plan:choices.plan}}));assert.throws(()=>validateBody({...body,reflection:'short'}));
});

test('rolling stats keep their sign and format, and land exactly on the new value',()=>{
 assert.equal(between('$9,000','$10,000',.5),'$9,500');
 assert.equal(between('−4.3%','+1.7%',.5),'−1.3%');assert.equal(between('−4.3%','+1.7%',.9),'+1.1%');
 assert.equal(between('−$100','−$300',.5),'−$200');
 assert.equal(between('$9,571','$9,604',1),'$9,604');
 assert.equal(between('2022-09-22','2022-12-14',.5),'2022-12-14');assert.equal(between('Not by year end','2022-12-14',.1),'2022-12-14');
 assert.equal(between('€1,000.50','€2,000.50',.5),'€1,500.50');assert.equal(between('−4.32%','−4.10%',.5),'−4.21%');assert.equal(between('$999','$1,999',.5),'$1,499');
 assert.equal(between('−$2,000 change on $10,000','−$3,000 change on $10,000',.5),'−$2,500 change on $10,000');
 // Unlike formats never mix: a new currency, other decimals, or a missing value.
 assert.equal(between('$100','€200',.5),'€200');assert.equal(between('999','1.234',.5),'1.234');assert.equal(between('—','5.0%',.5),'5.0%');assert.equal(between(undefined,'$5',.5),'$5');
});

test('paper fills use the quoted price and reconcile cash, average cost and total gain or loss',async()=>{
 const {paperBook,trade,balance,canFill}=await import('../web/paper-book.mjs');
 const now=1800000000,book=paperBook(),q={symbol:'ABC',currency:'USD',kind:'EQUITY',price:100,time:now-10,openTime:now-3600,closeTime:now+3600};
 assert.equal(canFill({...q,time:now-1201},now),false);
 assert.equal(canFill({...q,closeTime:now},now),false);
 assert.equal(canFill({...q,currency:'CAD'},now),false);
 assert.throws(()=>trade(book,'sell',q,1,now),/already hold/);
 assert.throws(()=>trade(book,'buy',q,101,now),/available cash/);
 assert.throws(()=>trade(book,'buy',q,1.5,now),/whole number/);
 trade(book,'buy',q,10,now);
 trade(book,'buy',{...q,price:120},10,now);
 const mark={...q,price:125,time:now};
 assert.deepEqual([balance(book,new Map([['ABC',mark]])).result,book.trades.length],[300,2]);
 trade(book,'sell',mark,5,now);
 const b=balance(book,new Map([['ABC',mark]]));
 assert.deepEqual([b.total,b.cash,b.realized,b.unrealized,b.result,b.positions[0].average,b.positions[0].shares],
  [10300,8425,75,225,300,110,15]);
 trade(book,'sell',{...mark,price:80},15,now);
 assert.deepEqual([balance(book,new Map()).result,balance(book,new Map()).unrealized,book.positions.size],[-375,0,0]);
});

test('a missing SEC company list is an error that is tried again, not a day without figures',async t=>{
 const {default:financials}=await import('../api/stock-financials.mjs');let first=true;
 t.mock.method(globalThis,'fetch',async url=>{
  if(!url.includes('company_tickers'))return Response.json({facts:{}});
  if(first){first=false;return new Response('',{status:404});}
  return Response.json({0:{cik_str:320193,ticker:'AAPL'}});
 });
 const ask=async()=>{let code,body;const res={setHeader(){},status(value){code=value;return res;},json(value){body=value;}};await financials({method:'GET',query:{symbol:'AAPL'}},res);return [code,body.cik];};
 assert.deepEqual(await ask(),[502,undefined]);assert.deepEqual(await ask(),[200,'0000320193']);
});

test('stock snapshots use regular-session quotes and financials use annual rather than quarterly flows',async()=>{
 const {stockSnapshot}=await import('../api/stock.mjs');
 const {companyFinancials}=await import('../api/stock-financials.mjs');
 const result={meta:{currency:'GBp',regularMarketPrice:10100,previousClose:10000,regularMarketTime:160,
  regularMarketChangePercent:1,regularMarketDayLow:9900,fiftyTwoWeekHigh:11100,instrumentType:'EQUITY',
  currentTradingPeriod:{regular:{start:100,end:220}},fulldayPrice:45000},
  timestamp:[100,140,150],indicators:{quote:[{close:[10000,null,10050]}]}};
 const q=stockSnapshot('ABC.L',result,'1d');
 assert.deepEqual([q.price,q.previousClose,q.change,q.dayLow,q.yearHigh,q.currency,q.openTime],
  [101,100,.01,99,111,'GBP',100]);
 assert.deepEqual(q.points,[[100,100],[150,100.5],[160,101]]);
 assert.deepEqual(stockSnapshot('ABC.L',result,'quote').points,[]);
 const annual={start:'2024-10-01',end:'2025-09-30',filed:'2025-11-01',form:'10-K',val:1000};
 const quarter={start:'2025-10-01',end:'2025-12-31',filed:'2026-01-30',form:'10-Q',val:275};
 const data=companyFinancials({'us-gaap':{Revenues:{units:{USD:[annual,quarter]}},
  Assets:{units:{USD:[{...quarter,start:undefined,val:5000}]}},EarningsPerShareDiluted:{units:{'USD/shares':[{...annual,val:7}]}}}});
 assert.equal(data.revenue.value,1000);assert.equal(data.assets.value,5000);assert.equal(data.dilutedEPS.unit,'USD/shares');
});

test('saved stories and rounds are checked when they open',async()=>{
 const {storyById,restoreAttempt}=await import('../web/story-model.mjs'),{restoreRound}=await import('../web/characters.mjs');
 const story=storyById('tuition'),plan={monthly:100,exposure:.5},kept=restoreAttempt(story,{choices:{plan},draft:{revision:'reduce'},reflection:'Mine',feedback:{text:'ok'}});
 assert.deepEqual([kept.choices,kept.draft,kept.reflection,kept.feedback],[{plan},{revision:'reduce'},'Mine',null]);
 const reset=restoreAttempt(story,{choices:{plan:{monthly:99999,exposure:0}},reflection:'Still mine'});assert.deepEqual([reset.choices,reset.reflection],[{},'Still mine']);
 const game=deal();for(const i of [4,0,9])pick(game,i,1000);game.draft='x'.repeat(50);game.allocations=[40,30,20,10];
 const saved={id:game.id,deck:game.deck.map(card=>card.name),selected:game.selected,started:1000,draft:game.draft,allocations:game.allocations};
 assert.equal(restoreRound(saved).deadline,901000,'the first deadline is kept');assert.equal(restoreRound(saved).submission,null);
 submit(game,950000);const locked=restoreRound({...saved,submitted_at:950000});assert.deepEqual(locked.submission,game.submission);assert.equal(locked.submission.on_time,false);
 for(const bad of [{deck:saved.deck.slice(1)},{deck:[...saved.deck.slice(1),'Nobody Inc']},{selected:[1,1,2]},{selected:[1,2,30]},{started:null},{submitted_at:950000,draft:'short'}])assert.throws(()=>restoreRound({...saved,...bad}));
});
test('the built site holds no private keys',()=>{
 const key=/sb_secret_\w|service_role|\bsk-[\w-]{20}|eyJ[\w-]{20,}\.eyJ|PRIVATE KEY-----/,files=readdirSync('dist',{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>entry.parentPath+'/'+entry.name);
 assert.ok(files.length>20);assert.deepEqual(files.filter(file=>key.test(readFileSync(file,'latin1'))),[]);
 for(const leak of ['sb_secret_'+'abc','sk-'+'a'.repeat(24),'eyJ'+'a'.repeat(24)+'.eyJ'])assert.match(leak,key);
});

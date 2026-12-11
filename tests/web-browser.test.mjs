import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from '@playwright/test';
let server,browser,base;
const root=resolve('dist');
before(async()=>{
 server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost'),path=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!path.startsWith(root+'/'))throw Error('Not found');const body=await readFile(path),type={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.py':'text/plain'}[extname(path)]||'application/octet-stream';res.writeHead(200,{'Content-Type':type});res.end(body);}catch(e){res.writeHead(404);res.end('Not found');}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});await mkdir('test-results',{recursive:true});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve));});

test('homepage is readable without JavaScript and startup payload is bounded',async()=>{
 const context=await browser.newContext({javaScriptEnabled:false}),page=await context.newPage();
 await page.goto(base);await page.getByRole('heading',{name:'A little clarity. A better question.'}).waitFor();assert.equal(await page.getByRole('link',{name:'Open your notebook →'}).count(),1);
 await page.screenshot({path:'test-results/home-desktop.png',fullPage:true});await context.close();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const html=await readFile(root+'/index.html','utf8');assert.ok(!/stlite|pyodide|cdn.jsdelivr|plotly/i.test(html));
 assert.ok(manifest.assets['shell.mjs'].gzip_bytes+manifest.assets['site.css'].gzip_bytes<18000);
 assert.ok(manifest.assets['room.webp'].bytes<350000);assert.ok(manifest.assets['room-small.webp'].bytes<120000);
 console.log('Payload budgets: '+JSON.stringify({shellGzip:manifest.assets['shell.mjs'].gzip_bytes,cssGzip:manifest.assets['site.css'].gzip_bytes,desktopArt:manifest.assets['room.webp'].bytes,mobileArt:manifest.assets['room-small.webp'].bytes}));
});
test('cold homepage and normal research use no external CDN or Python runtime',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);await page.getByRole('link',{name:'Open your notebook →'}).click();
 await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();
 assert.ok(!requests.some(url=>/stlite|pyodide|\.wasm|\.whl|cdn.jsdelivr|notebook\.json/.test(url)));
 assert.ok(requests.every(url=>url.startsWith(base)));
 await page.getByRole('link',{name:'Tradeoff Lab',exact:true}).click();await page.getByRole('button',{name:'Compare this change'}).waitFor();await page.getByRole('button',{name:'Save tradeoff finding'}).click();
 await page.getByRole('link',{name:'Risk Detective',exact:true}).click();await page.getByRole('button',{name:'Consistency Lens',exact:true}).click();await page.getByRole('button',{name:'Save window finding'}).click();
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();await page.getByPlaceholder('Asset, date, note, or assumption').fill('allocation_transfer');
 assert.ok((await page.locator('#evidence-list').innerText()).includes('allocation transfer'));assert.ok(!(await page.locator('#evidence-list').innerText()).includes('rolling window'));
 await page.getByRole('link',{name:'Time Machine',exact:true}).click();await page.getByLabel('Replay date').evaluate(el=>{el.value='10';el.dispatchEvent(new Event('input'));});assert.ok((await page.locator('#replay-readout').innerText()).includes('Original'));
 await page.getByRole('button',{name:'Play',exact:true}).click();await page.getByRole('link',{name:'Data & report',exact:true}).click();
 const saved=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();const file=await saved;assert.ok(file.suggestedFilename().endsWith('.json'));
 const zip=page.waitForEvent('download');await page.getByRole('button',{name:'Complete research pack',exact:true}).click();assert.ok((await zip).suggestedFilename().endsWith('.zip'));
 assert.deepEqual(errors,[]);await context.close();
});
test('market data is fetched only on request, restored settings remain atomic',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/#/import');
 await page.getByRole('heading',{name:'Start with daily prices'}).waitFor();
 await page.getByLabel('Saved research workspace').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"portfolio-lab-workspace","version":1,"version":2}')});
 await page.locator('#file-status').getByText('Duplicate JSON keys are not allowed.').waitFor();
 await page.getByRole('link',{name:'Overview',exact:true}).click();await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();
 assert.deepEqual(errors,[]);await context.close();
});
test('AI consent, context preview, separate characters and text rendering',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),sent=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/coach',async route=>{if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});sent.push(route.request().postDataJSON());return route.fulfill({json:{text:'Drawdown measures decline from a prior peak. <script>window.unsafe=true</script>'}});});
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();
 await page.getByRole('link',{name:'AI studio',exact:false}).click();await page.getByLabel('Message your assistant').waitFor();
 assert.equal(await page.getByRole('button',{name:'Send message',exact:true}).isDisabled(),true);
 await page.getByLabel('Send my messages to OpenAI to generate replies').check();await page.getByLabel('Message your assistant').fill('Explain drawdown.');
 await page.getByRole('button',{name:'Send message',exact:true}).click();await page.locator('.chat-message.assistant').waitFor();
 assert.equal(sent.length,1);assert.equal(sent[0].context,null);assert.equal(await page.evaluate(()=>window.unsafe),undefined);
 await page.getByRole('button',{name:'🧭 Mira',exact:true}).click();assert.equal(await page.locator('.chat-message').count(),0);
 await page.getByRole('button',{name:'🌿 Rowan',exact:true}).click();await page.locator('.chat-message.assistant').waitFor();assert.equal(await page.locator('.chat-message.assistant').count(),1);
 await page.getByLabel('Attach this study summary').check();await page.getByLabel('Message your assistant').fill('Which assumptions matter?');await page.getByRole('button',{name:'Send message',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.chat-message.assistant').length===2);
 assert.ok(sent[1].context.source.includes('Synthetic'));assert.equal(sent[1].context.prices,undefined);assert.equal(sent[1].context.capital,undefined);
 assert.deepEqual(errors,[]);await context.close();
});
test('card timer and draft survive navigation; failed review preserves locked plan',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let calls=0;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/coach',route=>{if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});calls++;return route.fulfill(calls===1?{status:502,json:{error:'Provider temporarily unavailable.'}}:{json:{text:'You stated a goal. Investigate shared exposures and a revision trigger.'}});});
 await page.goto(base+'/#/game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();
 const plan='My educational objective is long-term learning. I need evidence about shared risks, valuations and revision triggers.';
 await page.getByLabel('Your investment game plan').fill(plan);await page.getByRole('button',{name:'Save draft',exact:true}).click();
 const first=await page.locator('#timer').innerText();await page.getByRole('link',{name:'AI studio',exact:false}).click();await page.getByLabel('Message your assistant').waitFor();await page.getByRole('link',{name:'Portfolio game',exact:false}).click();
 assert.equal(await page.getByLabel('Your investment game plan').inputValue(),plan);const second=await page.locator('#timer').innerText();assert.ok(second<=first);
 await page.getByRole('button',{name:'Lock plan for review',exact:true}).click();assert.equal(calls,0);
 await page.getByLabel('Send this locked plan and its company cards to OpenAI for feedback').check();await page.getByRole('button',{name:/Ask .* to review/}).click();await page.getByText('Provider temporarily unavailable.',{exact:true}).waitFor();
 assert.equal(await page.locator('#submitted-plan').innerText(),plan);
 await page.getByRole('button',{name:/Ask .* to review/}).click();await page.getByRole('heading',{name:'Rowan · AI review',exact:true}).waitFor();
 assert.equal(calls,2);assert.deepEqual(errors,[]);await context.close();
});
test('mobile layout avoids horizontal page overflow',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),page=await context.newPage();await page.goto(base);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:'test-results/home-mobile.png',fullPage:true});console.log('MOBILE_HOME_PREVIEW:'+ (await page.screenshot({type:'jpeg',quality:65})).toString('base64'));
 await page.getByRole('link',{name:'Open your notebook →'}).click();await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:'test-results/workspace-mobile.png',fullPage:true});console.log('MOBILE_WORKSPACE_PREVIEW:'+ (await page.screenshot({type:'jpeg',quality:65})).toString('base64'));await page.getByRole('button',{name:'Dark mode',exact:true}).click();assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('theme-dark')),true);await context.close();
});

test('late idle demo loading cannot overwrite a restored study',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const data=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const saved={format:'portfolio-lab-workspace',version:1,name:'Restored input',source_label:'Restored study test',notes:'',prices:data,weights:[.1,.2,.3,.4],starting_value:12345,currency:'USD',comparison_asset:null,settings:{periods_per_year:252,rebalance:'Monthly',cost_bps_per_dollar_traded:10,annual_risk_free:.04,loss_confidence:.95,analysis_start:data.dates[0],analysis_end:data.dates.at(-1)}};
 await page.route('**/demo.*.json',async route=>{await new Promise(resolve=>setTimeout(resolve,900));await route.continue();});
 await page.goto(base,{waitUntil:'load'});await page.locator('a[href="#/import"]').first().click();await page.getByLabel('Saved research workspace').setInputFiles({name:'study.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
 await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();await page.waitForTimeout(1100);
 assert.ok((await page.locator('.source').innerText()).includes('Restored study test'));await page.locator('summary').filter({hasText:'Edit this study'}).click();assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'12345');
 await context.close();
});

test('room animation, rain, pause and reduced-motion remain accessible',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.goto(base);
 await page.locator('.train-puff').first().waitFor({state:'attached'});
 assert.equal(await page.locator('.train-puff').count(),5);
 assert.equal(await page.locator('.room-star').count(),4);
 await page.getByRole('button',{name:'Rain at the window · Off',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Rain at the window · On',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.window-rain').evaluate(el=>getComputedStyle(el).display),'block');
 await page.getByRole('button',{name:'Pause scene motion',exact:true}).click();
 assert.equal(await page.locator('.scene img').evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
 assert.equal(await page.locator('.train-puff').first().evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
 await page.getByRole('button',{name:'Room light · Evening',exact:true}).click();
 assert.ok(await page.locator('body').evaluate(el=>el.classList.contains('light-warm')));
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.train-puff').first().evaluate(el=>getComputedStyle(el).animationName),'none');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await context.close();
});

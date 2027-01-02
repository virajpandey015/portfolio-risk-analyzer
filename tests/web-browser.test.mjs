import {test,before,after,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium,firefox,webkit} from '@playwright/test';
const browserName=process.env.TEST_BROWSER||'chromium',results='test-results/'+browserName;
let server,browser,base;
// Every test runs under the live site's own protection headers. Anything the browser blocks is reported here and fails the run.
const headers=Object.fromEntries(JSON.parse(await readFile('vercel.json','utf8')).headers.filter(rule=>rule.source.startsWith('/(')).flatMap(rule=>rule.headers.map(({key,value})=>[key,value]))),blocked=[];
headers['Content-Security-Policy']+='; report-uri /blocked';
const root=resolve('dist');
before(async()=>{
 server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/me'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store'});return res.end(JSON.stringify({accounts:true,ai:true,user:{id:'test-customer',name:'Test Customer',email:'customer@example.com'}}));}
  if(url.pathname==='/blocked'){let body='';for await(const part of req)body+=part;blocked.push(body);res.writeHead(204);return res.end();}
  if(url.pathname==='/api/events'){res.writeHead(204);return res.end();}
  // Saves work but nothing is kept, so one test never sees another's studies.
  if(url.pathname==='/api/items'){let body='';for await(const part of req)body+=part;const sent=body?JSON.parse(body):{};res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(req.method==='GET'?{items:[]}:{version:(sent.version||0)+1,updated_at:new Date().toISOString()}));}
  const path=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!path.startsWith(root+'/'))throw Error('Not found');const body=await readFile(path),type={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.py':'text/plain'}[extname(path)]||'application/octet-stream';res.writeHead(200,{'Content-Type':type,...headers});res.end(body);}catch(e){res.writeHead(404);res.end('Not found');}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;const type={chromium,firefox,webkit}[browserName];if(!type)throw Error('Choose chromium, firefox or webkit for TEST_BROWSER.');browser=await type.launch({headless:true});await mkdir(results,{recursive:true});
});
after(async()=>{await browser?.close();await new Promise(resolve=>server?.close(resolve));
 // The test below blocks something on purpose, and browsers may report it late.
 const surprises=blocked.filter(report=>!/injected/.test(report));if(surprises.length)announce(browserName+' blocked: '+surprises.join('\n'));assert.deepEqual(surprises,[]);
});

// GitHub shows these lines to everyone, while its full logs need a sign-in.
const announce=text=>{if(process.env.GITHUB_ACTIONS)console.log('\n::error::'+text.slice(0,3000).replaceAll('%','%25').replaceAll('\n','%0A'));};
afterEach(t=>{if(t.error)announce(browserName+': '+t.name+'\n'+(t.error.cause?.stack??t.error.stack));});
test('the protection headers block injected scripts',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),reply=await page.goto(base+'/?injected');
 // Asking a browser about a frame it refused can hang, so check the rule itself.
 assert.match(reply.headers()['content-security-policy'],/frame-ancestors 'none'/);assert.equal(reply.headers()['x-frame-options'],'DENY');
 await page.evaluate(()=>{const script=document.createElement('script');script.textContent='window.injected=true';document.body.append(script);});assert.equal(await page.evaluate(()=>window.injected),undefined);
 for(let i=0;!blocked.length&&i<50;i++)await page.waitForTimeout(100);assert.ok(blocked.some(report=>/script-src/.test(report)),'blocked scripts are reported');
 await context.close();
});
async function openSidebar(page){
 const sidebar=page.locator('#research-sidebar');
 if(!await sidebar.isVisible())await page.locator('#toggle-controls').click();
}
async function openDetails(page,selector){
 if(selector==='#study-settings')await openSidebar(page);
 const details=page.locator(selector);await details.waitFor({state:'attached'});
 if(!(await details.evaluate(element=>element.open)))await details.locator('> summary').click();
}
async function mainSection(page,section){
 const link=page.locator('#section-'+section);
 if(await page.locator('#app').getAttribute('data-section')!==section){await link.click();await page.waitForFunction(section=>document.querySelector('#app').dataset.section===section,section);}
}
async function notebookLink(page,name){
 if(name==='Upload portfolio'){await mainSection(page,'portfolio');name='Upload holdings';}
 if(name==='AI studio'||name==='Portfolio game'||name==='Getting started')await mainSection(page,'understanding');
 const section=await page.locator('#app').getAttribute('data-section');
 if(section==='understanding'&&name==='Risk overview')name='Overview';
 if(section==='understanding'&&name==='Stress scenarios')name='Stress lab';
 await openSidebar(page);
 await page.locator('[data-section-nav="'+section+'"]').getByRole('link',{name,exact:true}).click();
}

test('homepage is readable without JavaScript and startup payload is bounded',async()=>{
 const context=await browser.newContext({javaScriptEnabled:false}),page=await context.newPage();
 await page.goto(base);await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();assert.equal(await page.getByRole('link',{name:'Enter the lab →'}).count(),1);assert.equal(await page.locator('#lab [data-k=drop]').innerText(),'−13.8%');assert.equal(await page.getByRole('tablist').isVisible(),false);
 await page.screenshot({path:results+'/home-desktop.png',fullPage:true});await context.close();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const html=await readFile(root+'/index.html','utf8');assert.ok(!/stlite|pyodide|cdn.jsdelivr|plotly/i.test(html));
 assert.ok(manifest.assets['shell.mjs'].gzip_bytes+manifest.assets['site.css'].gzip_bytes+manifest.assets['void-field.mjs'].gzip_bytes<20000);
 assert.ok(manifest.assets['room.webp'].bytes<350000);
 console.log('Payload budgets: '+JSON.stringify({shellGzip:manifest.assets['shell.mjs'].gzip_bytes,cssGzip:manifest.assets['site.css'].gzip_bytes,desktopArt:manifest.assets['room.webp'].bytes}));
});
test('cold homepage and normal research use no external CDN or Python runtime',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);const mix=page.getByLabel('Move money between stocks and bonds');await mix.fill('20');
 await page.locator('#lab [data-k=drop]',{hasText:'−2.8%'}).waitFor({timeout:3000});
 await page.getByRole('link',{name:'Enter the lab →'}).first().click();
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 assert.ok(!requests.some(url=>/stlite|pyodide|\.wasm|\.whl|cdn.jsdelivr|notebook\.json/.test(url)));
 assert.ok(requests.every(url=>url.startsWith(base)));
 assert.ok(!requests.some(url=>/room(-small)?\.[a-f0-9]+\.webp/.test(url)));
 await notebookLink(page,'Tradeoff Lab');await page.getByRole('button',{name:'Compare this change'}).waitFor();await page.getByRole('button',{name:'Save tradeoff finding'}).click();
 await notebookLink(page,'Risk Detective');await page.getByRole('button',{name:'Consistency Lens',exact:true}).click();await page.getByRole('button',{name:'Save window finding'}).click();
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();await page.getByPlaceholder('Asset, date, note, or assumption').fill('allocation_transfer');
 assert.ok((await page.locator('#evidence-list').innerText()).includes('allocation transfer'));assert.ok(!(await page.locator('#evidence-list').innerText()).includes('rolling window'));
 await notebookLink(page,'Time Machine');await page.getByLabel('Replay date').evaluate(el=>{el.value='10';el.dispatchEvent(new Event('input'));});assert.ok(/original/i.test(await page.locator('#replay-readout').innerText()));
 await page.getByRole('button',{name:'Play',exact:true}).click();await notebookLink(page,'Data & report');
 const saved=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();const file=await saved;assert.ok(file.suggestedFilename().endsWith('.json'));
 const zip=page.waitForEvent('download');await page.getByRole('button',{name:'Complete research pack',exact:true}).click();assert.ok((await zip).suggestedFilename().endsWith('.zip'));
 assert.deepEqual(errors,[]);await context.close();
});
test('market data is fetched only on request, restored settings remain atomic',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/#/import');
 await openDetails(page,'#advanced-import');await page.getByRole('heading',{name:'Start with daily prices'}).waitFor();
 await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"portfolio-lab-workspace","version":1,"version":2}')});
 await page.locator('#file-status').getByText('Duplicate JSON keys are not allowed.').waitFor();
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 assert.deepEqual(errors,[]);await context.close();
});
test('AI consent, context preview, separate characters and text rendering',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),sent=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/coach',async route=>{if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});sent.push(route.request().postDataJSON());return route.fulfill({json:{text:'Drawdown measures decline from a prior peak. <script>window.unsafe=true</script>'}});});
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 await notebookLink(page,'AI studio');await page.getByLabel('Message your assistant').waitFor();
 assert.equal(await page.getByRole('button',{name:'Send message',exact:true}).isDisabled(),true);
 await page.getByLabel('Send my messages to OpenAI to generate replies').check();await page.getByLabel('Message your assistant').fill('Explain drawdown.');
 await page.getByRole('button',{name:'Send message',exact:true}).click();await page.locator('.chat-message.assistant').waitFor();
 assert.equal(sent.length,1);assert.equal(sent[0].context,null);assert.equal(await page.evaluate(()=>window.unsafe),undefined);
 await page.getByRole('button',{name:'Mira',exact:true}).click();assert.equal(await page.locator('.chat-message').count(),0);
 await page.getByRole('button',{name:'Rowan',exact:true}).click();await page.locator('.chat-message.assistant').waitFor();assert.equal(await page.locator('.chat-message.assistant').count(),1);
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
 const first=await page.locator('#timer').innerText();await notebookLink(page,'AI studio');await page.getByLabel('Message your assistant').waitFor();await notebookLink(page,'Portfolio game');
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
 await page.screenshot({path:results+'/home-mobile.png',fullPage:true});
 await page.getByRole('link',{name:'Enter the lab →'}).first().click();await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:results+'/workspace-mobile.png',fullPage:true});await page.getByRole('button',{name:'Sections & settings',exact:true}).click();await page.locator('.display-prefs > summary').click();await page.getByRole('button',{name:'Light mode',exact:true}).click();assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('theme-light')),true);await context.close();
});

test('late idle demo loading cannot overwrite a restored study',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const data=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const saved={format:'portfolio-lab-workspace',version:1,name:'Restored input',source_label:'Restored study test',notes:'',prices:data,weights:[.1,.2,.3,.4],starting_value:12345,currency:'USD',comparison_asset:null,settings:{periods_per_year:252,rebalance:'Monthly',cost_bps_per_dollar_traded:10,annual_risk_free:.04,loss_confidence:.95,analysis_start:data.dates[0],analysis_end:data.dates.at(-1)}};
 await page.route('**/demo.*.json',async route=>{await new Promise(resolve=>setTimeout(resolve,900));await route.continue();});
 await page.goto(base,{waitUntil:'load'});await page.locator('a[href="#/portfolio/import"]').first().click();await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace').setInputFiles({name:'study.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();await page.waitForTimeout(1100);
 assert.ok((await page.locator('.source').innerText()).includes('Restored study test'));assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'12345');
 await context.close();
});

test('the backdrop has no streak canvas, pauses on request, and hides its control under reduced motion',async()=>{
 const context=await browser.newContext({viewport:{width:800,height:600}}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base);
 assert.equal(await page.locator('#home canvas').count(),0);
 const pause=page.getByRole('button',{name:'Pause scene motion',exact:true});
 await pause.click();
 assert.equal(await page.locator('#home.scene-paused').count(),1);
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.lp-candles'),'::after').animationPlayState),'paused');
 await page.getByRole('button',{name:'Resume scene motion',exact:true}).click();
 assert.equal(await page.locator('#home.scene-paused').count(),0);
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('.void-controls').isVisible(),false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 await context.close();
});

test('homepage product window, motion and fonts stay local and accessible',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),fonts=[],errors=[];
 page.on('request',r=>{if(r.resourceType()==='font')fonts.push(r.url());});page.on('pageerror',e=>errors.push(e.message));await page.goto(base);
 const tabs=page.getByRole('tablist',{name:'Workspace views'});await tabs.waitFor();
 await tabs.getByRole('tab',{name:'Risk Detective'}).click();await page.locator('#pw-panel',{hasText:'Not by year end'}).waitFor();
 await page.keyboard.press('ArrowRight');assert.equal(await tabs.getByRole('tab',{name:'Stress lab'}).getAttribute('aria-selected'),'true');
 await page.locator('#pw-panel',{hasText:'Stocks fall 20%'}).waitFor();
 await tabs.getByRole('tab',{name:'Overview'}).click();const chart=page.locator('#pw-panel .lab-chart');await chart.scrollIntoViewIfNeeded();
 const box=await chart.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 const tip=page.locator('#pw-panel .lab-tip.on');await tip.waitFor();const tb=await tip.boundingBox();
 assert.match(await tip.textContent(),/^\d{1,2} [A-Z][a-z]{2} 2022 · \$\d{1,2},\d{3}$/);assert.ok(tb.x>=box.x-1&&tb.x+tb.width<=box.x+box.width+1&&tb.y>=box.y-1,'crosshair label sits outside the chart');
 await page.mouse.move(0,0);await tip.waitFor({state:'hidden'});
 await page.evaluate(()=>document.fonts.ready);assert.ok(fonts.length>0&&fonts.every(url=>url.startsWith(base)&&url.endsWith('.woff2')));
 assert.equal(await page.locator('.lp-tape > div').evaluate(el=>getComputedStyle(el).animationName),'lp-mq');
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const selector of ['.lp-tape > div','.lp-w > span','.lp-loop'])assert.equal(await page.locator(selector).first().evaluate(el=>getComputedStyle(el).animationName),'none');
 assert.equal(await page.locator('.lp-candles').first().evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);await context.close();
});

test('homepage motion plays once, rolls stats, follows the pointer within bounds and stops on request',async()=>{
 const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'no-preference'}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));await page.goto(base);await page.locator('#lab .lp-tabs').waitFor();
 const endless=()=>page.evaluate(()=>document.getAnimations().filter(a=>a.effect.getTiming().iterations===Infinity).map(a=>a.animationName).sort());
 assert.deepEqual(await endless(),['lp-mq','lp-tape']);
 const card=page.locator('.lp-card').first();assert.equal(await card.evaluate(el=>el.classList.contains('seen')),false);
 await card.scrollIntoViewIfNeeded();await page.locator('.lp-card.seen').first().waitFor();
 const values=await page.getByLabel('Move money between stocks and bonds').evaluate(async input=>{
  const cell=document.querySelector('#lab [data-k=end]'),shown=[cell.textContent];input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));shown.push(cell.textContent);
  for(let i=0;i<40;i++){await new Promise(requestAnimationFrame);shown.push(cell.textContent);}return shown;
 });
 assert.equal(values.at(-1),values[1]);assert.ok(values.slice(2).some(v=>v!==values[0]&&v!==values.at(-1)),'the ending value rolls between old and new');
 for(const link of ['.lp-hero .lp-actions .lp-gold','.lp-hero .lp-actions .lp-ghost','.lp-tool'])
  assert.match(await page.locator(link).first().evaluate(el=>getComputedStyle(el).transitionProperty),/transform/,link+' eases its press');
 // The last moment of closing: no height left, content not dropped yet. A margin leaking out here would end in a jump.
 const [shut,last]=await page.locator('.lp-faq details').first().evaluate(el=>{
  const style=document.createElement('style'),h=()=>el.getBoundingClientRect().height,still='details::details-content{transition:none!important';document.head.append(style);
  el.open=false;style.textContent=still+'}';const shut=h();style.textContent=still+';content-visibility:visible!important}';const last=h();style.remove();return [shut,last];
 });
 assert.equal(last,shut,'answers close without a jump');
 await page.evaluate(()=>scrollTo(0,0));const cta=page.getByRole('link',{name:'Enter the lab →'}),box=await cta.boundingBox();
 if(await page.evaluate(()=>matchMedia('(hover:hover) and (pointer:fine)').matches)){
  await page.mouse.move(box.x+box.width-2,box.y+box.height-2);const pull=await cta.evaluate(el=>el.style.translate.split(' ').map(parseFloat));
  assert.ok(Math.hypot(...pull)>1&&Math.hypot(...pull)<=6,'the pull stays within 6px: '+pull);
  await page.mouse.move(5,300);assert.equal(await cta.evaluate(el=>el.style.translate),'');
 }
 await page.getByRole('button',{name:'Pause scene motion',exact:true}).click();
 assert.equal(await page.locator('.lp-tool .lp-loop').evaluate(el=>getComputedStyle(el).animationName),'none','a paused page shows finished drawings');
 await page.getByRole('button',{name:'Resume scene motion',exact:true}).click();
 assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.effect.target.matches('.lp-card.seen *')).length),0,'Play does not redraw cards already seen');
 assert.deepEqual(errors,[]);await context.close();
});

test('selected markers slide from the last item, redirect mid-way, and Risk Detective panels arrive from the side you moved toward',async()=>{
 for(const reducedMotion of ['no-preference','reduce']){
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/#/understanding/detective');await page.locator('[data-tab=cases]').waitFor();const moves=reducedMotion==='no-preference';
  // Where the visible marker is drawn before a click, at the moment the selection changes, and a little later.
  const go=(target,row)=>page.evaluate(async([target,row,moves])=>{
   const marker=()=>{const el=document.querySelector(row+':is([aria-current],[aria-pressed=true])'),b=el.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(el,'::after').transform);return {x:b.left+m.e,y:b.top+m.f,w:b.width*m.a};};
   const changed=new Promise(done=>new MutationObserver((_,o)=>{o.disconnect();done(marker());}).observe(document.querySelector('#app'),{subtree:true,attributeFilter:['aria-current','aria-pressed']}));
   const before=marker();document.querySelector(target).click();const start=await changed,panel=document.querySelector('#detective-panel');
   const x=panel?new DOMMatrix(getComputedStyle(panel).transform).e:0;
   // Wait for the first drawn movement rather than a fixed time, since a busy browser can skip frames.
   let mid=marker();for(const t=performance.now();performance.now()-t<(moves?1500:100)&&mid.x===start.x&&mid.y===start.y;mid=marker())await new Promise(requestAnimationFrame);
   return {before,start,mid,x};
  },[target,row,moves]);
  const rest=row=>page.evaluate(async row=>{await new Promise(r=>setTimeout(r,320));const el=document.querySelector(row+':is([aria-current],[aria-pressed=true])');return [el.textContent,getComputedStyle(el,'::after').transform,getComputedStyle(el,'::after').opacity];},row);
  const right=await go('[data-tab=trial]','[data-tab]'),back=await go('[data-tab=cases]','[data-tab]');
  if(moves){
   assert.ok(right.start.x<right.mid.x&&Math.abs(right.start.x-right.before.x)<2,'starts at the old tab '+JSON.stringify(right));assert.ok(right.x>0,'later panels come from the right');
   assert.ok(Math.abs(back.start.x-back.before.x)<30&&back.mid.x<back.before.x,'a second tap redirects from mid-slide '+JSON.stringify(back));assert.ok(back.x<0,'earlier panels come from the left');
  }else{assert.equal(right.start.x,right.mid.x);assert.equal(right.x,0);}
  assert.deepEqual(await rest('[data-tab]'),['Case files','none','1']);
  const side=await go('.section-nav:not([hidden]) [data-route=data]','.section-nav:not([hidden]) a');
  if(moves)assert.ok(side.start.y<side.mid.y&&Math.abs(side.start.y-side.before.y)<2,'the sidebar marker travels '+JSON.stringify(side));else assert.equal(side.start.y,side.mid.y);
  assert.deepEqual(await rest('.section-nav:not([hidden]) a'),['Data & report','none','1']);
  const top=await go('#section-story','.main-sections a');
  if(moves)assert.ok(top.start.x<top.mid.x&&Math.abs(top.start.x-top.before.x)<8,'the header underline travels '+JSON.stringify(top));else assert.equal(top.start.x,top.mid.x);
  assert.deepEqual(await rest('.main-sections a'),['Story Mode','none','1']);
  assert.deepEqual(errors,[]);await context.close();
 }
});

test('evidence findings glide, stay open, and a removed one leaves an Undo in its place for six seconds',async()=>{
 for(const reducedMotion of ['no-preference','reduce']){
  const context=await browser.newContext({viewport:{width:390,height:800},reducedMotion}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{const real=window.setTimeout;window.setTimeout=(run,ms,...rest)=>ms===6000?(window.expire=run,0):real(run,ms,...rest);});
  await page.goto(base+'/#/understanding/detective');
  for(const n of ['0','1','2']){await page.locator('#case').selectOption(n);await page.locator('#case-note').fill('Note '+n);await page.locator('#save-case').click();}
  await page.locator('[data-tab=evidence]').click();const entry=n=>page.locator('#evidence-list > details').filter({hasText:'Note '+n}),row=page.locator('.undo-row');
  await entry(1).locator('> summary').click();await entry(2).locator('> summary').click();await page.waitForTimeout(350);
  // Runs a click and reads how many items the list set moving, and where the last finding was drawn before and just after.
  const act=selector=>page.evaluate(selector=>{
   const last=()=>[...document.querySelectorAll('#evidence-list > details')].at(-1).getBoundingClientRect().top,before=last();document.querySelector(selector).click();
   return {before,after:last(),moving:document.getAnimations().filter(a=>a.effect.target?.closest?.('#evidence-list')&&a.effect.getKeyframes().some(k=>k.transform||k.opacity)).length};
  },selector);
  const settle=()=>page.waitForTimeout(350),names=()=>page.locator('#evidence-list > *').evaluateAll(els=>els.map(el=>el.className||el.querySelector('.finding-note').textContent));
  const removed=await act('#evidence-list > details:nth-child(2) > .inline-actions button:last-child');
  if(reducedMotion==='reduce')assert.equal(removed.moving,0);else{assert.ok(removed.moving>0);assert.ok(Math.abs(removed.after-removed.before)<2,'the next finding starts where it was '+JSON.stringify(removed));}
  assert.deepEqual(await names(),['Note 0','undo-row','Note 2']);assert.equal(await entry(2).evaluate(el=>el.open),true,'other open findings stay open');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Undo');await settle();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await page.keyboard.press('Enter');await settle();assert.deepEqual(await names(),['Note 0','Note 1','Note 2']);
  assert.match(await page.evaluate(()=>document.activeElement.textContent),/^2\. drawdown case/);
  // An expired timer from the undone removal does nothing; a live one closes the row, keeps focus, and leaves the lasting Undo.
  await page.evaluate(()=>window.expire());assert.deepEqual(await names(),['Note 0','Note 1','Note 2']);
  await act('#evidence-list > details:nth-child(1) > .inline-actions button:last-child');await settle();assert.deepEqual(await names(),['undo-row','Note 1','Note 2']);
  await page.evaluate(()=>window.expire());await settle();assert.equal(await row.count(),0);assert.equal(await page.evaluate(()=>document.activeElement.id),'undo-evidence');
  await page.locator('#evidence-search').fill('Note 2');await settle();assert.deepEqual(await names(),['Note 2']);
  await page.locator('#evidence-search').fill('');await page.locator('#undo-evidence').click();await settle();assert.deepEqual(await names(),['Note 0','Note 1','Note 2']);
  assert.deepEqual(errors,[]);await context.close();
 }
});

test('story chapters arrive from the right and only freshly picked company cards turn over',async()=>{
 for(const reducedMotion of ['no-preference','reduce']){
  const context=await browser.newContext({viewport:{width:390,height:800},reducedMotion}),page=await context.newPage(),errors=[],moves=reducedMotion==='no-preference';page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  // Clicks, then lists which elements started moving and their first frame.
  const act=selector=>page.evaluate(async selector=>{document.querySelector(selector).click();return document.getAnimations().filter(a=>a.effect.target.matches?.('#story-chapter,.company-card,#game-body > .grid > .panel')&&a.effect.getKeyframes()[0].transform).map(a=>[a.effect.target.id||a.effect.target.dataset.card||'panel',a.effect.getKeyframes()[0].transform]);},selector);
  await page.goto(base+'/#/story/stories');await page.locator('[data-story]').first().click();await page.locator('#story-choice-form').waitFor();
  const next='#story-choice-form .story-actions button',sideways=()=>page.evaluate(()=>document.documentElement.scrollWidth);
  assert.deepEqual(await act(next),moves?[['story-chapter','translateX(16px)']]:[]);assert.equal(await sideways(),390);
  assert.match(await page.evaluate(()=>document.activeElement.textContent),/^Chapter 2/);
  // Every new heading must land on screen, which Safari's engine does not do by itself.
  const headingSeen=async()=>{await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return document.activeElement.matches('h2')&&r.top>=0&&r.bottom<=innerHeight;}),true);};
  for(const name of ['Chapter 3 · The final stretch','How the story ended']){await headingSeen();await page.locator(next).focus();await page.keyboard.press('Enter');await page.getByRole('heading',{name}).waitFor();}
  await headingSeen();
  assert.deepEqual(await act('#story-restart'),moves?[['story-chapter','translateX(-16px)']]:[]);
  await page.goto(base+'/#/understanding/game');await page.locator('.company-card').first().waitFor();const turn='perspective(800px) rotateY(90deg)';
  assert.deepEqual(await act('[data-card="4"]'),moves?[['4',turn]]:[]);await page.waitForTimeout(300);
  assert.deepEqual(await act('[data-card="7"]'),moves?[['7',turn]]:[]);assert.equal(await sideways(),390);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.card),'8','focus moves to the neighbouring card');
  assert.deepEqual(await act('#surprise'),moves?[['panel',turn]]:[]);assert.equal(await page.locator('#game-body > .grid > .panel').count(),3);
  assert.equal(await page.evaluate(()=>document.activeElement===document.querySelectorAll('#game-body h3')[2]),true,'then to the company just revealed');
  assert.deepEqual(errors,[]);await context.close();
 }
});

test('shock and rebalancing figures roll to new results while their real text changes once',async()=>{
 for(const reducedMotion of ['no-preference','reduce']){
  const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Runs act, then records the real text and every number drawn over it until the roll is done.
  const watch=(selector,act)=>page.evaluate(async([selector,act])=>{
   const el=()=>document.querySelector(selector),before=el()?.textContent??'',drawn=new Set(),texts=new Set();
   if(act.fill){const input=document.querySelector(act.fill);input.value=act.value;input.dispatchEvent(new Event('input',{bubbles:true}));}if(act.click)document.querySelector(act.click).click();
   const started=performance.now();let since=null;
   while(performance.now()-started<8000){const now=el();if(now&&now.textContent!==before&&since===null)since=performance.now();if(since!==null){texts.add(now.textContent);if(now.dataset.roll)drawn.add(now.dataset.roll);else if(performance.now()-since>400)break;}await new Promise(requestAnimationFrame);}
   return {before,texts:[...texts],drawn:[...drawn],left:document.querySelectorAll('[data-roll]').length};
  },[selector,act]);
  const check=(name,run)=>{
   assert.equal(run.texts.length,1,name+' text changes once '+JSON.stringify(run));assert.equal(run.left,0,name+' leaves nothing drawn over');
   const rolled=run.drawn.filter(v=>v!==run.before&&v!==run.texts[0]);
   if(reducedMotion==='reduce')assert.deepEqual(run.drawn,[]);else assert.ok(rolled.length,name+' rolls '+JSON.stringify(run));
  };
  await page.goto(base+'/#/understanding/stress');await page.locator('#shocks').waitFor();
  await page.locator('#market-shock-10').click();await page.locator('#shock-result .metric strong').first().waitFor();await page.waitForTimeout(300);
  check('stress test',await watch('#shock-result .metric strong',{click:'#market-shock-20'}));
  await page.goto(base+'/#/understanding/tradeoff');await openDetails(page,'#policy-lab');const results=page.locator('#policy-results .metric strong').first();
  if(!await results.isVisible())await page.locator('#policy-form').getByRole('button',{name:'Compare policies'}).click();
  await results.waitFor();await page.waitForTimeout(300);
  check('rebalancing',await watch('#policy-results .metric strong',{fill:'#policy-form [name=fee]',value:'90',click:'#policy-form button'}));
  assert.deepEqual(errors,[]);await context.close();
 }
});

test('workspace buttons press in 100ms and details sections grow, reverse mid-way and never clip once open',async()=>{
 const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'no-preference'}),page=await context.newPage();
 await page.goto(base+'/#/data');await page.locator('#app main[aria-busy=false],#app [aria-busy=false]').first().waitFor();
 const button=page.locator('main button:not(:disabled)').first();await button.scrollIntoViewIfNeeded();const box=await button.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 assert.equal(await button.evaluate(el=>getComputedStyle(el).transitionDuration),'0.1s');await page.mouse.move(2,2);await page.mouse.up();
 await openSidebar(page);const details=page.locator('#study-settings');
 if(await details.evaluate(el=>el.open)){await details.locator('> summary').click();await page.waitForTimeout(260);}
 const run=await details.evaluate(async el=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),h=()=>el.getBoundingClientRect().height,clip=()=>getComputedStyle(el,'::details-content').overflowY,shut=h();
  el.open=true;const readable=el.innerText.includes('Your mix');await wait(60);
  // A busy machine may not have drawn the first step yet.
  for(let i=0;i<60&&h()<=shut;i++)await new Promise(requestAnimationFrame);
  const mid=h(),midClip=clip();el.open=false;await new Promise(requestAnimationFrame);const turn=h();
  await wait(300);const back=h();
  el.open=true;await wait(300);return {supported:CSS.supports('interpolate-size','allow-keywords'),readable,shut,mid,midClip,turn,back,full:h(),openClip:clip()};
 });
 assert.ok(run.full>run.shut+50,JSON.stringify(run));assert.ok(run.readable,'content is there as soon as it opens');assert.equal(run.back,run.shut);
 if(run.supported){assert.ok(run.mid>run.shut&&run.mid<run.full,'grows open '+JSON.stringify(run));assert.equal(run.midClip,'clip');assert.equal(run.openClip,'visible');
  // WebKit drops closed content at once, so only the others shrink.
  if(browserName!=='webkit')assert.ok(run.turn>run.shut,'shrinks from where it is '+JSON.stringify(run));}
 await context.close();
});

test('replay date navigation and scoped draft notes survive leaving the view',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#/replay');
 await page.getByLabel('Jump to date').fill('2022-01-08');
 await page.getByLabel('Jump to date').dispatchEvent('change');
 assert.equal(await page.getByLabel('Jump to date').inputValue(),'2022-01-10');
 await page.getByLabel('Discovery note').fill('Investigate the first observation after the weekend.');
 await page.getByRole('button',{name:'Next observation',exact:true}).click();
 assert.equal(await page.getByLabel('Jump to date').inputValue(),'2022-01-11');
 assert.equal(await page.getByLabel('Discovery note').inputValue(),'');
 await page.getByRole('button',{name:'Previous observation',exact:true}).click();
 assert.equal(await page.getByLabel('Discovery note').inputValue(),'Investigate the first observation after the weekend.');
 await notebookLink(page,'Data & report');
 await notebookLink(page,'Time Machine');
 assert.equal(await page.getByLabel('Jump to date').inputValue(),'2022-01-10');
 assert.equal(await page.getByLabel('Discovery note').inputValue(),'Investigate the first observation after the weekend.');
 await page.getByRole('button',{name:'Play',exact:true}).click();
 await page.getByLabel('Discovery note').focus();
 assert.equal(await page.getByRole('button',{name:'Play',exact:true}).count(),1);
 await page.getByRole('button',{name:'Deepest drawdown',exact:true}).click();
 assert.ok(Number(await page.getByLabel('Replay date').inputValue())>0);
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download both timelines',exact:true}).click();
 const file=await pending,text=await readFile(await file.path(),'utf8');
 assert.ok(text.startsWith('"Date","Original value","Comparison value"'));
 assert.ok(text.includes('"2022-01-03"'));
 assert.deepEqual(errors,[]);await context.close();
});
test('research drafts, evidence filters, filtered downloads and undo keep their scope',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#/detective');
 await page.getByLabel('Case annotation').fill('Case draft: investigate the concentrated loss.');
 await page.getByRole('button',{name:'Consistency Lens',exact:true}).click();
 await page.getByRole('button',{name:'Case files',exact:true}).click();
 assert.equal(await page.getByLabel('Case annotation').inputValue(),'Case draft: investigate the concentrated loss.');
 await page.getByRole('button',{name:'Save case',exact:true}).click();
 await page.getByRole('button',{name:'Consistency Lens',exact:true}).click();
 await page.locator('#window').selectOption('21');
 await page.getByLabel('Window finding').fill('Window draft: check this historical stretch.');
 await page.getByLabel('Inspect a notable interval').selectOption('1');
 assert.equal(await page.getByLabel('Window finding').inputValue(),'');
 await page.getByLabel('Inspect a notable interval').selectOption('0');
 assert.equal(await page.getByLabel('Window finding').inputValue(),'Window draft: check this historical stretch.');
 await page.getByRole('button',{name:'Save window finding',exact:true}).click();
 await page.getByRole('button',{name:'Holdout challenge',exact:true}).click();
 await page.getByLabel('My hypothesis').fill('Hypothesis draft: inspect the tradeoffs before changing this mix.');
 await page.getByRole('button',{name:'Case files',exact:true}).click();
 await page.getByRole('button',{name:'Holdout challenge',exact:true}).click();
 assert.equal(await page.getByLabel('My hypothesis').inputValue(),'Hypothesis draft: inspect the tradeoffs before changing this mix.');
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.locator('#finding-type').selectOption('drawdown_case');
 await page.getByPlaceholder('Asset, date, note, or assumption').fill('Case draft');
 assert.equal(await page.locator('#evidence-count').innerText(),'Showing 1 of 2 saved findings.');
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download filtered findings',exact:true}).click();
 const result=JSON.parse(await readFile(await (await pending).path(),'utf8'));
 assert.equal(result.length,1);assert.equal(result[0].type,'drawdown_case');
 assert.equal(result[0].annotation,'Case draft: investigate the concentrated loss.');
 await page.locator('#evidence-list > details > summary').first().click();
 await page.getByRole('button',{name:'Remove this finding',exact:true}).click();
 assert.equal(await page.locator('#evidence-count').innerText(),'Showing 0 of 1 saved findings.');
 await page.getByRole('button',{name:'Undo removal',exact:true}).click();
 assert.equal(await page.locator('#evidence-count').innerText(),'Showing 1 of 2 saved findings.');
 await notebookLink(page,'Data & report');
 await notebookLink(page,'Risk Detective');
 assert.equal(await page.getByPlaceholder('Asset, date, note, or assumption').inputValue(),'Case draft');
 assert.equal(await page.locator('#finding-type').inputValue(),'drawdown_case');
 await page.getByRole('button',{name:'Reset filters',exact:true}).click();
 assert.equal(await page.locator('#evidence-count').innerText(),'Showing 2 of 2 saved findings.');
 assert.deepEqual(errors,[]);await context.close();
});


test('workspace keeps notes optional and replay steady when changing themes',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base);
 await page.getByRole('link',{name:'Enter the lab →'}).first().click();
 await page.locator('.analyst-note').waitFor();
 assert.match(await page.locator('.metric strong').first().innerText(),/^\$/);
 await page.locator('.display-prefs > summary').click();await page.getByRole('button',{name:'Hide analyst notes',exact:true}).click();
 assert.equal(await page.locator('.analyst-note').isVisible(),false);
 await page.getByRole('button',{name:'Light mode',exact:true}).click();
 await notebookLink(page,'Risk & allocation');
 await page.getByRole('heading',{name:'Observed correlations'}).waitFor();
 assert.ok(await page.locator('td.numeric').count()>0);
 await page.getByRole('button',{name:'Show analyst notes',exact:true}).click();
 assert.match(await page.locator('.analyst-note').innerText(),/volatility risk contribution/);
 await notebookLink(page,'Time Machine');
 await page.locator('#replay-chart svg').waitFor();
 const ticks=await page.locator('#replay-chart svg text').allTextContents();
 const initial=await page.locator('#replay-chart polyline').first().getAttribute('points');
 await page.getByRole('button',{name:'Next observation',exact:true}).click();
 assert.deepEqual(await page.locator('#replay-chart svg text').allTextContents(),ticks);
 assert.notEqual(await page.locator('#replay-chart polyline').first().getAttribute('points'),initial);
 assert.deepEqual(errors,[]);await context.close();
});

test('workspace keeps controls in the sidebar and section tabs above the title',async()=>{
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.equal(await page.locator('#research-sidebar').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(7, 17, 13, 0.96)');
 assert.equal(await page.locator('#main #study-form').count(),0);
 assert.equal(await page.locator('#research-sidebar #study-form').count(),1);
 const tabs=await page.locator('.main-sections').boundingBox(),heading=await page.getByRole('heading',{name:'Overview',exact:true}).boundingBox(),side=await page.locator('.notebook-tabs').boundingBox();
 assert.ok(tabs.y+tabs.height<=heading.y);assert.ok(side.x+side.width<=heading.x);
 await page.screenshot({path:results+'/varun-layout-desktop.png',fullPage:true});
 const original=await page.locator('.metric strong').first().innerText();
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('20000');
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 assert.notEqual(await page.locator('.metric strong').first().innerText(),original);
 assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'20000');
 await page.locator('.display-prefs > summary').click();await page.getByRole('button',{name:'Light mode',exact:true}).click();
 await page.screenshot({path:results+'/varun-layout-dark.png',fullPage:true});
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'20000');
 await openDetails(page,'#study-settings');await page.getByLabel('Compare against',{exact:true}).selectOption('Bonds');await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Portfolio value vs. Bonds (buy and hold)',exact:true}).waitFor({timeout:6000});
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();
 const saved=await readFile(await (await downloading).path());assert.equal(JSON.parse(saved).comparison_asset,'Bonds');
 await notebookLink(page,'Upload portfolio');await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace').setInputFiles({name:'comparison.json',mimeType:'application/json',buffer:saved});
 await page.getByRole('heading',{name:'Portfolio value vs. Bonds (buy and hold)',exact:true}).waitFor({timeout:6000});
 await context.close();
});

test('unapplied sidebar edits survive navigation and reset without changing results',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/#/overview');
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 const ending=await page.locator('.metric strong').first().innerText();
 await openDetails(page,'#study-settings');await page.locator('#study-form [name=w0]').fill('70');await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('25000');
 await openDetails(page,'#study-settings');await page.getByLabel('Compare against',{exact:true}).selectOption('Bonds');
 assert.equal(await page.locator('#study-pending').isVisible(),true);assert.equal(await page.locator('.metric strong').first().innerText(),ending);
 await notebookLink(page,'Risk & allocation');await page.getByRole('heading',{name:'Observed correlations',exact:true}).waitFor();
 assert.equal(await page.locator('#study-form [name=w0]').inputValue(),'70');assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'25000');
 await notebookLink(page,'AI studio');await page.getByLabel('Message your assistant').waitFor();
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Compare against',{exact:true}).inputValue(),'Bonds');assert.equal(await page.locator('.metric strong').first().innerText(),ending);
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Reset unapplied edits',exact:true}).click();
 assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'10000');assert.equal(await page.locator('#study-pending').isVisible(),false);
 for(let i=0;i<4;i++)await page.locator('#study-form [name=w'+i+']').fill('0');
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();assert.match(await page.locator('#study-error').innerText(),/positive total/);
 assert.equal(await page.locator('.metric strong').first().innerText(),ending);assert.equal(await page.locator('#study-pending').isVisible(),true);
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Reset unapplied edits',exact:true}).click();assert.equal(await page.locator('#study-error').innerText(),'');
 assert.deepEqual(errors,[]);await context.close();
});

test('pinned comparison retains applied inputs, checks date scope and clears on new data',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/#/overview');await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).waitFor();
 await openDetails(page,'#study-settings');await page.locator('#study-form [name=w0]').fill('100');
 await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).click();
 assert.match(await page.locator('#pinned-result').innerText(),/Pinned mix/i);
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('20000');await openDetails(page,'#study-settings');await page.locator('#study-form [name=policy]').selectOption('Monthly');await openDetails(page,'#study-settings');await page.locator('#study-form [name=fee]').fill('10');
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 const downloading=page.waitForEvent('download');await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Download pinned comparison',exact:true}).click();
 const record=JSON.parse(await readFile(await (await downloading).path()));
 assert.deepEqual(record.pinned.weights,[.4,.2,.3,.1]);assert.equal(record.pinned.settings.policy,'Buy and hold');assert.equal(record.pinned.settings.fee,0);
 assert.equal(record.current.weights[0],.625);assert.equal(record.current.settings.policy,'Monthly');assert.equal(record.current.settings.fee,10);assert.equal(record.common_starting_value,20000);
 await openDetails(page,'#study-settings');await page.locator('#study-form [name=start]').fill('2022-06-01');await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 await page.locator('#pinned-result').getByText(/Restore that analysis range/).waitFor();assert.equal(await page.getByRole('button',{name:'Download pinned comparison',exact:true}).count(),0);
 await openDetails(page,'#study-settings');await page.locator('#study-form [name=start]').fill('2022-01-03');await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Download pinned comparison',exact:true}).waitFor();
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 const saving=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();const saved=await readFile(await (await saving).path());
 await notebookLink(page,'Upload portfolio');await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace').setInputFiles({name:'fresh-study.json',mimeType:'application/json',buffer:saved});
 await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Clear pinned comparison',exact:true}).count(),0);assert.equal(await page.locator('#study-pending').isVisible(),false);
 assert.deepEqual(errors,[]);await context.close();
});

test('holdings review maps exports, combines duplicates, excludes rows and applies only reviewed symbols',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),sent=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{const symbols=new URL(route.request().url()).searchParams.get('symbols').split(',');sent.push(symbols);return route.fulfill({json:{prices:Object.fromEntries(symbols.map((symbol,i)=>[symbol,Object.fromEntries(demo.dates.slice(0,70).map((date,j)=>[date,100+j*(i+1)]))]))}});});
 await page.goto(base+'/#/import');await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Account export\nSymbol;Market Value\nSPY;6000\nSPY;2000\nIEF;2000\nCash balance;0');
 await page.getByRole('button',{name:'Review pasted holdings',exact:true}).click();
 assert.equal(await page.locator('#header-row').inputValue(),'2');assert.equal(await page.getByLabel('Column separator',{exact:true}).inputValue(),';');assert.equal(sent.length,0);
 assert.match(await page.locator('#review-summary').innerText(),/Fix or exclude/);
 await openDetails(page,'#holding-row-editor');await page.getByLabel('Include holding row 4',{exact:true}).uncheck();
 assert.match(await page.locator('#review-summary').innerText(),/Ready to apply · 2 assets/);assert.match(await page.locator('#review-summary').innerText(),/1 repeated-symbol rows combined/);
 const downloading=page.waitForEvent('download');await openDetails(page,'#holding-row-editor');await page.getByRole('button',{name:'Download cleaned holdings CSV',exact:true}).click();const cleaned=await readFile(await (await downloading).path(),'utf8');
 assert.match(cleaned,/"SPY","8000"/);assert.match(cleaned,/"IEF","2000"/);assert.ok(!cleaned.includes('Account')&&!cleaned.includes('Cash'));
 await page.getByLabel('Common currency label',{exact:true}).selectOption('EUR');await page.locator('#common-currency').check();
 await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).click();await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.deepEqual(sent,[['SPY','IEF']]);assert.match(await page.locator('.metric strong').first().innerText(),/^€/);assert.equal(await page.locator('#study-form [name=w0]').inputValue(),'80');
 await notebookLink(page,'Upload portfolio');await page.locator('#review-summary').getByRole('heading',{name:'Ready to apply · 2 assets',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Include holding row 4',{exact:true}).isChecked(),false);
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Symbol,Value\nGLD,100');assert.match(await page.locator('#review-summary').innerText(),/pasted text changed/);assert.equal(await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).isDisabled(),true);
 assert.deepEqual(errors,[]);await context.close();
});

test('UTF-16 holdings are readable and an invalid replacement file cannot apply the old table',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.goto(base+'/#/import');
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Holdings file',{exact:true}).setInputFiles({name:'holdings.tsv',mimeType:'text/tab-separated-values',buffer:Buffer.from('\ufeffSymbol\tShares\nSPY\t10\nIEF\t5','utf16le')});
 await page.locator('#review-summary').getByRole('heading',{name:'Ready to apply · 2 assets',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Column separator',{exact:true}).inputValue(),'\t');
 await page.getByLabel('Amount means',{exact:true}).selectOption('Shares / units');assert.match(await page.locator('#review-summary').innerText(),/latest shared price date/);
 await page.locator('#common-currency').check();await openDetails(page,'#holdings-source-picker');await page.getByLabel('Holdings file',{exact:true}).setInputFiles({name:'broken.csv',mimeType:'text/csv',buffer:Buffer.from([255])});
 await page.locator('#holdings-status').getByText(/UTF-8 or UTF-16/).waitFor();assert.equal(await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).isDisabled(),true);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();assert.match(await page.locator('.source').innerText(),/Synthetic demo/);
 await context.close();
});

test('editing a holdings review cancels its pending price request and preserves the active study',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let started,release;
 const began=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve);
 page.on('pageerror',e=>errors.push(e.message));
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',async route=>{started();await gate;try{await route.fulfill({json:{prices:{SPY:Object.fromEntries(demo.dates.slice(0,70).map((d,i)=>[d,100+i]))}}});}catch{}});
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();const ending=await page.locator('.metric strong').first().innerText();
 await notebookLink(page,'Upload portfolio');await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Symbol,Value\nSPY,10000');await page.getByRole('button',{name:'Review pasted holdings',exact:true}).click();
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).click();await began;
 await openDetails(page,'#holding-row-editor');await page.getByLabel('Holding amount 1',{exact:true}).fill('20000');release();
 assert.equal(await page.locator('#common-currency').isChecked(),false);await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.equal(await page.locator('.metric strong').first().innerText(),ending);assert.match(await page.locator('.source').innerText(),/Synthetic demo/);
 assert.deepEqual(errors,[]);await context.close();
});

test('changed market requests and superseded file reads cannot replace newer inputs',async()=>{
 const context=await browser.newContext(),page=await context.newPage();let start,release;
 const began=new Promise(resolve=>start=resolve),gate=new Promise(resolve=>release=resolve),manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',async route=>{start();await gate;try{await route.fulfill({json:{prices:{SPY:Object.fromEntries(demo.dates.slice(0,70).map((d,i)=>[d,100+i]))}}});}catch{}});
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');await page.getByLabel('Ticker symbols',{exact:true}).fill('SPY');await openDetails(page,'#advanced-import');await page.getByRole('button',{name:'Load historical prices',exact:true}).click();await began;
 await openDetails(page,'#advanced-import');await page.getByLabel('Ticker symbols',{exact:true}).fill('GLD');release();assert.match(await page.locator('#market-status').innerText(),/Request changed/);
 await page.evaluate(()=>{const original=File.prototype.text;window.slowRead=new Promise(resolve=>window.releaseRead=resolve);File.prototype.text=async function(){const value=await original.call(this);if(this.name==='slow.csv'){window.readStarted=true;await window.slowRead;window.readFinished=true;}return value;};});
 const csv='Date,A\n'+demo.dates.slice(0,70).map((d,i)=>d+','+(100+i)).join('\n');await openDetails(page,'#advanced-import');await page.getByLabel('Daily prices CSV',{exact:true}).setInputFiles({name:'slow.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.waitForFunction(()=>window.readStarted);
 const workspace={format:'portfolio-lab-workspace',version:1,name:'Newest study',source_label:'Latest selected workspace',notes:'',prices:demo,weights:[.4,.2,.3,.1],starting_value:12345,currency:'USD',comparison_asset:null,settings:{periods_per_year:252,rebalance:'Buy and hold',cost_bps_per_dollar_traded:0,annual_risk_free:.04,loss_confidence:.95,analysis_start:demo.dates[0],analysis_end:demo.dates.at(-1)}};
 await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace',{exact:true}).setInputFiles({name:'newer.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(workspace))});await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 await page.evaluate(()=>window.releaseRead());await page.waitForFunction(()=>window.readFinished);assert.match(await page.locator('.source').innerText(),/Latest selected workspace/);assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'12345');
 await context.close();
});

test('chart inspection supports pointer, keyboard, safe labels and exact observation downloads',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const figure=page.locator('.interactive-chart').first(),svg=figure.locator('svg.chart');await svg.scrollIntoViewIfNeeded();const bounds=await svg.boundingBox();
 await page.mouse.move(bounds.x+bounds.width*.5,bounds.y+bounds.height*.5);assert.equal(await figure.locator('.chart-tooltip').isVisible(),true);assert.equal(await figure.locator('.chart-cursor').isVisible(),true);
 await figure.getByRole('button',{name:/Inspect chart values/}).click();const range=figure.getByRole('slider');await range.press('Home');
 assert.match(await figure.locator('.chart-readout').innerText(),new RegExp(demo.dates[0]));assert.match(await range.getAttribute('aria-valuetext'),/Your portfolio/);
 await range.press('End');assert.match(await figure.locator('.chart-readout').innerText(),new RegExp(demo.dates.at(-1)));
 const downloading=page.waitForEvent('download');await figure.getByRole('button',{name:'Download chart values',exact:true}).click();const exported=await readFile(await (await downloading).path(),'utf8');
 const {csvRows}=await import('../web/engine.mjs');const rows=csvRows(exported);assert.equal(rows.length,demo.dates.length+1);assert.deepEqual(rows[0],['Observation','Your portfolio','Equal weight']);assert.equal(Number(rows[1][1]),10000);
 await range.press('Escape');assert.equal(await figure.locator('.chart-controls').isVisible(),false);
 await svg.focus();await svg.press('Home');assert.equal(await figure.locator('.chart-controls').isVisible(),true);assert.equal(await range.inputValue(),'0');
 assert.deepEqual(errors,[]);await context.close();
});

test('replay chart inspection cannot reveal or export observations after its cursor',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844},...(browserName==='firefox'?{}:{isMobile:true}),hasTouch:true}),page=await context.newPage();
 await page.goto(base+'/#/replay');await page.locator('#replay-chart svg').waitFor();
 let figure=page.locator('#replay-chart .interactive-chart');await figure.getByRole('button',{name:/Inspect chart values/}).click();assert.equal(await figure.getByRole('slider').getAttribute('max'),'0');
 let downloading=page.waitForEvent('download');await figure.getByRole('button',{name:'Download chart values',exact:true}).click();let data=await readFile(await (await downloading).path(),'utf8');assert.equal(data.split('\n').length,2);
 await page.getByLabel('Replay date',{exact:true}).evaluate(el=>{el.value=10;el.dispatchEvent(new Event('input'));});figure=page.locator('#replay-chart .interactive-chart');
 await figure.getByRole('button',{name:/Inspect chart values/}).click();assert.equal(await figure.getByRole('slider').getAttribute('max'),'10');
 downloading=page.waitForEvent('download');await figure.getByRole('button',{name:'Download chart values',exact:true}).click();data=await readFile(await (await downloading).path(),'utf8');assert.equal(data.split('\n').length,12);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await context.close();
});

test('offline report is readable without JavaScript and safely preserves notes and comparison',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 await openDetails(page,'#study-settings');await page.getByLabel('Compare against',{exact:true}).selectOption('Bonds');await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();await page.getByRole('heading',{name:'Portfolio value vs. Bonds (buy and hold)',exact:true}).waitFor();
 await notebookLink(page,'Risk Detective');
 await page.getByLabel('Case annotation').fill('Finding <img src=x> travels with the report.');
 await page.getByRole('button',{name:'Save case',exact:true}).click();
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 const title='Research <img src=x onerror=unsafe()>',notes='<script>window.reportUnsafe=true</script>\nCompare costs carefully.';
 await page.getByLabel('Study name',{exact:true}).fill(title);await page.getByLabel('Research notes',{exact:true}).fill(notes);
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Offline HTML report',exact:true}).click();const html=await readFile(await (await downloading).path(),'utf8');
 assert.ok(!/<script|<img/.test(html));assert.ok(html.includes('Bonds (buy and hold)'));assert.ok(html.includes('Historical reconstruction'));
 const offline=await browser.newContext({javaScriptEnabled:false,viewport:{width:1000,height:900}}),report=await offline.newPage(),requests=[];report.on('request',r=>requests.push(r.url()));
 await report.route('**/offline-study.html',route=>route.fulfill({contentType:'text/html',body:html}));await report.goto(base+'/offline-study.html');
 await report.getByRole('heading',{name:title,exact:true}).waitFor();await report.getByRole('heading',{name:'Results at a glance',exact:true}).waitFor();assert.equal(await report.locator('svg.chart').count(),2);assert.equal(await report.locator('script,img').count(),0);assert.equal(await report.locator('.chart-inspect').count(),0);
 assert.ok((await report.locator('.notes').first().innerText()).includes('<script>'));
 assert.match(await report.locator('.report-findings').innerText(),/Finding <img src=x> travels with the report/);assert.ok(!requests.some(url=>/\/assets\/|\/api\/|cdn\./.test(url)));
 await report.screenshot({path:results+'/offline-report.png',fullPage:true});await report.setViewportSize({width:390,height:844});assert.ok(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await offline.close();await context.close();
});

test('a report module failure preserves the study and leaves workspace download available',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.route('**/report.*.mjs',route=>route.abort());
 await page.goto(base+'/#/data');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();await page.getByLabel('Research notes',{exact:true}).fill('Keep this note after an export failure.');
 await page.getByRole('button',{name:'Offline HTML report',exact:true}).click();await page.locator('#export-status').getByText(/Could not prepare this download/).waitFor();assert.equal(await page.getByRole('button',{name:'Offline HTML report',exact:true}).isEnabled(),true);
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();const saved=JSON.parse(await readFile(await (await downloading).path(),'utf8'));assert.equal(saved.notes,'Keep this note after an export failure.');
 await context.close();
});

test('large price moves are surfaced, downloadable and replayable without silently repairing prices',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const dates=demo.dates.slice(0,70),text='Date,A\n'+dates.map((d,i)=>d+','+(i<35?100:200)).join('\n');
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');await page.getByLabel('Daily prices CSV',{exact:true}).setInputFiles({name:'check-adjustments.csv',mimeType:'text/csv',buffer:Buffer.from(text)});await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 await page.getByRole('link',{name:'Review data checks',exact:true}).waitFor();
 await page.getByRole('link',{name:'Review data checks',exact:true}).click();await page.getByRole('heading',{name:'Data checks',exact:true}).waitFor();
 assert.match(await page.locator('#page').innerText(),/fewer than 10 observations/);
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Download flagged price moves',exact:true}).click();const csv=await readFile(await (await downloading).path(),'utf8');
 assert.ok(csv.includes('"'+dates[35]+'","A","1","100","200"'));
 await page.getByRole('button',{name:'Replay the first flagged date',exact:true}).click();await page.getByLabel('Jump to date',{exact:true}).waitFor();assert.equal(await page.getByLabel('Jump to date',{exact:true}).inputValue(),dates[35]);
 assert.equal(await page.getByLabel('Replay date',{exact:true}).inputValue(),'35');await context.close();
});

test('navigation resets the reading position and focuses the new page heading without making replay a live page',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 await openDetails(page,'#overview-advanced');await page.locator('.research-links').scrollIntoViewIfNeeded();await page.waitForFunction(()=>scrollY>0);
 await page.getByRole('link',{name:'Replay this mix',exact:true}).click();await page.getByLabel('Jump to date',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.activeElement===document.querySelector('#page h1'));assert.equal(await page.evaluate(()=>scrollY),0);assert.equal(await page.locator('#page').getAttribute('aria-live'),null);
 // Keyboard activation: WebKit, like Safari on macOS, does not focus buttons on mouse click.
 await page.getByRole('button',{name:'Next observation',exact:true}).press('Enter');assert.equal(await page.getByRole('button',{name:'Next observation',exact:true}).evaluate(el=>el===document.activeElement),true);
 await notebookLink(page,'Risk & allocation');await page.getByRole('heading',{name:'Observed correlations',exact:true}).waitFor();await page.waitForFunction(()=>document.activeElement?.textContent==='Risk & allocation');
 assert.equal(await page.locator('#page table thead th:not([scope=col])').count(),0);await page.locator('.skip').focus();await page.locator('.skip').press('Enter');assert.ok(page.url().endsWith('#/understanding/risk'));assert.equal(await page.locator('#app').isVisible(),true);assert.equal(await page.getByRole('heading',{name:'Risk & allocation',exact:true}).evaluate(el=>el===document.activeElement),true);await context.close();
});

test('late assistant availability cannot steal focus from a message already being typed',async()=>{
 const context=await browser.newContext(),page=await context.newPage();let release;
 const gate=new Promise(resolve=>release=resolve);await page.route('**/api/coach',async route=>{await gate;return route.fulfill({json:{enabled:false}});});
 await page.goto(base+'/#/assistant');await page.getByLabel('Message your assistant',{exact:true}).waitFor();await page.getByLabel('Message your assistant',{exact:true}).fill('Keep the cursor here while checking the connection.');
 release();await page.locator('#ai-connection').getByText(/currently unavailable/).waitFor();
 assert.equal(await page.getByLabel('Message your assistant',{exact:true}).evaluate(el=>el===document.activeElement),true);assert.equal(await page.getByLabel('Message your assistant',{exact:true}).inputValue(),'Keep the cursor here while checking the connection.');await context.close();
});

test('an older tab offers an applied-study download before a deliberate version reload',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/learning.*.mjs',route=>route.abort());await page.route('**/performance-manifest.json',route=>route.fulfill({json:{revision:'111111111111'}}));
 await page.goto(base+'/#/data');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();await page.getByLabel('Research notes',{exact:true}).fill('Keep this study when updating the site.');
 await notebookLink(page,'AI studio');await page.getByRole('heading',{name:'A newer version is available',exact:true}).waitFor();
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Save research inputs',exact:true}).click();const saved=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
 assert.equal(saved.notes,'Keep this study when updating the site.');assert.equal(saved.format,'portfolio-lab-workspace');assert.ok(page.url().endsWith('#/understanding/assistant'));assert.equal(await page.getByRole('button',{name:'Reload latest version',exact:true}).count(),1);
 assert.deepEqual(errors,[]);await context.close();
});

test('a connection failure on the current revision does not falsely request a version reload',async()=>{
 const context=await browser.newContext(),page=await context.newPage();await page.route('**/learning.*.mjs',route=>route.abort());
 const manifestResponse=page.waitForResponse(response=>response.url().endsWith('/performance-manifest.json'));await page.goto(base+'/#/assistant');await page.getByRole('button',{name:'Retry opening this view',exact:true}).waitFor();
 await manifestResponse;assert.equal(await page.getByRole('heading',{name:'A newer version is available',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Reload latest version',exact:true}).count(),0);
 await context.close();
});

test('return breakdown compares observed dates, saves evidence and reconciles its export',async()=>{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#/overview');
 await openDetails(page,'#overview-advanced');await page.getByRole('link',{name:'Explain the return gap',exact:true}).click();
 await page.getByRole('heading',{name:'What moved the gap',exact:true}).waitFor();
 await page.getByLabel('Period start',{exact:true}).fill('2022-01-08');
 await page.getByLabel('Period end',{exact:true}).fill('2022-02-05');
 assert.equal(await page.getByRole('button',{name:'Save breakdown',exact:true}).isVisible(),false);
 await page.getByRole('button',{name:'Compare this period',exact:true}).click();
 assert.equal(await page.getByLabel('Period start',{exact:true}).inputValue(),'2022-01-10');
 assert.equal(await page.getByLabel('Period end',{exact:true}).inputValue(),'2022-02-04');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByLabel('Return breakdown note',{exact:true}).fill('Reconcile the full gap before interpreting the drivers.');
 await page.getByRole('button',{name:'Save breakdown',exact:true}).click();
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download breakdown CSV',exact:true}).click();
 const csv=(await readFile(await (await pending).path(),'utf8')).split('\n');
 assert.ok(csv[0].includes('"Portfolio contribution"'));
 const values=csv.slice(1).map(row=>Number(row.split(',').at(-1).replaceAll('"','')));
 assert.ok(Math.abs(values.slice(0,-1).reduce((x,y)=>x+y,0)-values.at(-1))<1e-12);
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.getByRole('combobox',{name:'Finding type',exact:true}).selectOption('return_breakdown');
 assert.match(await page.locator('#evidence-list').innerText(),/return breakdown/);
 await page.locator('#evidence-list > details > summary').click();
 await page.getByRole('button',{name:'Reopen return breakdown',exact:true}).click();
 assert.equal(await page.getByLabel('Period start',{exact:true}).inputValue(),'2022-01-10');
 assert.equal(await page.getByLabel('Return breakdown note',{exact:true}).inputValue(),'Reconcile the full gap before interpreting the drivers.');
 await page.getByRole('button',{name:'Replay the last date',exact:true}).click();
 assert.equal(await page.getByLabel('Jump to date').inputValue(),'2022-02-04');
 assert.deepEqual(errors,[]);
 await ctx.close();
});

test('separate price files preview common dates, invalidate stale previews and load locally',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],prices=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',request=>{if(request.url().includes('/api/prices'))prices.push(request.url());});
 const days=[];
 for(let i=0;days.length<38;i++){
  const d=new Date(Date.UTC(2024,0,1+i));
  if(![0,6].includes(d.getUTCDay()))days.push(d.toISOString().slice(0,10));
 }
 const file=(name,text)=>({name,mimeType:'text/csv',buffer:Buffer.from(text)});
 const good=[file('One.csv','Date,Close,Adjusted Close\n'+days.map((d,i)=>[d,70+i,100+i].join(',')).join('\n')),file('Two.csv','Date;Price\n'+days.slice(2).map((d,i)=>d+';'+(50+i)+',25').join('\n'))];
 await page.goto(base+'/#/import');
 await openDetails(page,'#advanced-import');await page.getByText('Combine separate price files',{exact:true}).click();
 const input=page.getByLabel('Separate daily price files',{exact:true});
 await input.setInputFiles(good);
 await page.locator('#price-files-options').waitFor({state:'visible',timeout:5000}).catch(async error=>{error.message+=' / '+await page.locator('#price-files-status').innerText();throw error;});
 await page.getByLabel('Decimal convention',{exact:true}).nth(1).selectOption('comma');
 await page.getByRole('button',{name:'Preview aligned prices',exact:true}).click();
 await page.getByText(/36 shared rows/).waitFor();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download aligned CSV',exact:true}).click();
 const text=await readFile(await (await download).path(),'utf8');
 assert.ok(text.includes('"2024-01-03","102","50.25"'));
 await input.setInputFiles([good[0],file('Invalid.csv','Bad,Row\na,b')]);
 await page.getByText(/Invalid.csv: Use a CSV/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Use these aligned prices',exact:true}).count(),0);
 await input.setInputFiles(good);
 await page.getByLabel('Decimal convention',{exact:true}).nth(1).selectOption('comma');
 await page.getByRole('button',{name:'Preview aligned prices',exact:true}).click();
 await page.getByLabel('Asset name',{exact:true}).nth(1).fill('Second asset');
 assert.equal(await page.getByRole('button',{name:'Use these aligned prices',exact:true}).count(),0);
 await page.getByRole('button',{name:'Preview aligned prices',exact:true}).click();
 await page.getByLabel('These are comparable, adjusted prices or total return series in a common currency.').check();
 await page.getByRole('button',{name:'Use these aligned prices',exact:true}).click();
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 assert.match(await page.locator('.source').innerText(),/Aligned price files · One, Second asset/);
 assert.deepEqual(prices,[]);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('policy lab compares identical inputs with fees in a worker and saves its evidence',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),workers=[],errors=[];
 page.on('worker',worker=>workers.push(worker.url()));
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/tradeoff');
 await page.getByText('Compare buy and hold, monthly, and daily policies',{exact:true}).click();
 await page.getByLabel('Test fee per dollar traded (bps)',{exact:true}).fill('25');
 await page.getByRole('button',{name:'Compare policies',exact:true}).click();
 await page.getByText('All three paths use the same starting mix and 25 bps per dollar traded.',{exact:true}).waitFor();
 assert.equal(workers.length,1);
 assert.match(workers[0],/policy-worker/);
 const comparison=page.locator('#policy-results');
 assert.equal(await comparison.getByRole('row').count(),4);
 assert.ok(await comparison.getByRole('columnheader',{name:'Ending value lost to fees',exact:true}).isVisible());
 await page.getByLabel('Chart measure',{exact:true}).selectOption('drawdown');
 assert.ok(await comparison.locator('svg').isVisible());
 await page.getByLabel('Policy comparison note',{exact:true}).fill('Check if trading drag explains the net result.');
 await page.getByRole('button',{name:'Save policy comparison',exact:true}).click();
 await notebookLink(page,'Risk Detective');
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.getByRole('combobox',{name:'Finding type',exact:true}).selectOption('rebalance_comparison');
 assert.match(await page.locator('#evidence-list').innerText(),/rebalance comparison/);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('built-in study guide uses the applied study without sending data to AI',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),posts=[],errors=[];
 await page.route('**/api/coach',route=>{
  if(route.request().method()==='POST')posts.push(route.request().postData());
  return route.fulfill({json:{enabled:false}});
 });
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/overview');
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 await notebookLink(page,'AI studio');
 await page.getByText('Explore built-in study questions',{exact:true}).click();
 await page.getByRole('button',{name:'How much data backs the loss estimate?',exact:true}).click();
 assert.match(await page.locator('#guide-answer').innerText(),/equivalent of .* daily returns/);
 await page.getByRole('button',{name:'How did it compare?',exact:true}).click();
 await page.getByRole('link',{name:'Open the return breakdown',exact:true}).click();
 await page.getByRole('heading',{name:'What moved the gap',exact:true}).waitFor();
 assert.deepEqual(posts,[]);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('locked plans get a local stress debrief and retain reflection across navigation',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 let posts=0;
 await page.route('**/api/coach',route=>{
  if(route.request().method()==='POST')posts++;
  return route.fulfill({json:{enabled:false}});
 });
 await page.goto(base+'/#/game');
 await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();
 await page.getByLabel('Your investment game plan').fill('I would compare company risks and write down what triggers a change.');
 await page.getByRole('button',{name:'Lock plan for review',exact:true}).click();
 await page.getByRole('heading',{name:'Put your plan under pressure',exact:true}).waitFor();
 assert.match(await page.locator('#practice-results').innerText(),/8,500\.00/);
 await page.getByLabel('Practice scenario',{exact:true}).selectOption('single');
 assert.match(await page.locator('#practice-results').innerText(),/9,125\.00/);
 await page.getByLabel('What would make you revise your plan?',{exact:true}).fill('A new estimate of shared exposure.');
 await notebookLink(page,'AI studio');
 await notebookLink(page,'Portfolio game');
 assert.equal(await page.getByLabel('Practice scenario',{exact:true}).inputValue(),'single');
 assert.equal(await page.getByLabel('What would make you revise your plan?',{exact:true}).inputValue(),'A new estimate of shared exposure.');
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download this round',exact:true}).click();
 const saved=JSON.parse(await readFile(await (await pending).path(),'utf8'));
 assert.equal(saved.practice.outcome.ending_value,9125);
 assert.equal(saved.practice.note,'A new estimate of shared exposure.');
 assert.equal(posts,0);
 await context.close();
});

test('an assistant reply does not erase the next draft and a fresh chat cancels its pending reply',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),requests=[];
 const nextRequest=()=>new Promise(resolve=>requests.push(resolve));
 await page.route('**/api/coach',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});
  return new Promise(resolve=>requests.shift()(text=>route.fulfill({json:{text}}).catch(()=>{}).finally(resolve)));
 });
 await page.goto(base+'/#/assistant');
 await page.getByLabel('Send my messages to OpenAI to generate replies').check();
 const message=page.getByLabel('Message your assistant');
 const send=page.getByRole('button',{name:'Send message',exact:true});
 await message.fill('First question');
 const first=nextRequest();
 await send.click();
 await message.fill('Follow-up draft');
 await (await first)('First response');
 await page.getByText('First response',{exact:true}).waitFor();
 assert.equal(await message.inputValue(),'Follow-up draft');
 const second=nextRequest();
 await send.click();
 const reply=await second;
 await page.getByRole('button',{name:'Start a fresh chat with this character',exact:true}).click();
 await message.fill('New chat draft');
 await reply('Old response');
 assert.equal(await page.getByText('Old response',{exact:true}).count(),0);
 assert.equal(await message.inputValue(),'New chat draft');
 assert.equal(await page.locator('.chat-message').count(),0);
 await context.close();
});

test('mobile notebook reveals the selected tab after a direct visit',async()=>{
 const context=await browser.newContext({viewport:{width:320,height:720}}),page=await context.newPage();
 await page.goto(base+'/#/data');
 await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 await openSidebar(page);const active=page.getByRole('navigation',{name:'Notebook',exact:true}).locator('[aria-current=page]');
 assert.equal(await active.innerText(),'Data & report');
 assert.ok(await active.evaluate(link=>{
  const item=link.getBoundingClientRect(),nav=link.closest('nav').getBoundingClientRect();
  return item.left>=nav.left-1&&item.right<=nav.right+1;
 }));
 await context.close();
});

test('workspace downloads reopen saved findings and protect existing findings when full',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 // With accounts, each saved study keeps its own findings instead of sharing the tab's 12.
 await page.route('**/api/me',route=>route.fulfill({json:{accounts:false,ai:false,user:null}}));
 await page.goto(base+'/#/detective');
 await page.getByLabel('Case annotation').fill('A finding worth bringing to the next session.');
 await page.getByRole('button',{name:'Save case',exact:true}).click();
 await notebookLink(page,'Data & report');
 await page.getByLabel('Research notes',{exact:true}).fill('Notebook notes travel with me.');
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Save research workspace',exact:true}).click();
 const backup=JSON.parse(await readFile(await (await pending).path(),'utf8'));
 assert.equal(backup.findings.length,1);
 assert.equal(backup.findings[0].annotation,'A finding worth bringing to the next session.');
 const file=body=>({name:'notebook.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
 await notebookLink(page,'Upload portfolio');
 await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace',{exact:true}).setInputFiles(file(backup));
 await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();
 await notebookLink(page,'Risk Detective');
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.getByLabel('Only this dataset',{exact:true}).check();
 assert.equal(await page.locator('#evidence-count').innerText(),'Showing 1 of 1 saved findings.');
 assert.match(await page.locator('#evidence-list').textContent(),/Restored finding/);
 await notebookLink(page,'Upload portfolio');
 const many={...backup,findings:Array.from({length:12},()=>({...backup.findings[0],finding_id:randomUUID()}))};
 await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace',{exact:true}).setInputFiles(file(many));
 await page.getByText(/importing them would exceed this tab’s limit/).waitFor();
 await page.getByRole('button',{name:'Open inputs without findings',exact:true}).click();
 await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();
 await notebookLink(page,'Data & report');
 assert.equal(await page.getByLabel('Research notes',{exact:true}).inputValue(),'Notebook notes travel with me.');
 assert.match(await page.getByText('1 finding in this tab.',{exact:false}).innerText(),/1 finding/);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('benchmark day groups compare matched dates and replay the weakest relative day',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/risk');
 await page.getByText('Compare rising, quiet, and falling days',{exact:true}).click();
 await page.getByRole('button',{name:/Comparison fell.*days/}).click();
 const group=page.locator('#benchmark-group');
 await group.getByRole('row',{name:/Lowest gap/}).waitFor();
 assert.match(await group.innerText(),/Mean portfolio return/i);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const low=await group.getByRole('row',{name:/Lowest gap/}).getByRole('cell').nth(1).innerText();
 await page.getByLabel('Daily comparison note',{exact:true}).fill('Check which positions mattered on the down days.');
 await page.getByRole('button',{name:'Save group finding',exact:true}).click();
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download all grouped days',exact:true}).click();
 const rows=(await readFile(await (await pending).path(),'utf8')).split('\n');
 assert.ok(rows[0].includes('"Quiet band"'));
 assert.ok(rows.some(row=>row.startsWith('"'+low+'"')&&row.includes('"Comparison fell"')));
 await page.getByRole('button',{name:'Replay the lowest gap',exact:true}).click();
 assert.equal(await page.getByLabel('Jump to date',{exact:true}).inputValue(),low);
 await notebookLink(page,'Risk Detective');
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.getByRole('combobox',{name:'Finding type',exact:true}).selectOption('benchmark_days');
 assert.match(await page.locator('#evidence-list').innerText(),/benchmark days/);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('a replay snapshot can stress both holdings paths and save the selected date',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/replay');
 const date='2022-02-04';
 await page.getByLabel('Jump to date',{exact:true}).fill(date);
 await page.getByLabel('Jump to date',{exact:true}).dispatchEvent('change');
 await page.getByRole('button',{name:'Stress this date',exact:true}).click();
 assert.equal(await page.getByLabel('Allocation basis',{exact:true}).inputValue(),'replay');
 await page.getByRole('button',{name:'Largest priced holding −25%',exact:true}).click();
 await page.getByRole('button',{name:'Apply hypothetical shock',exact:true}).click();
 await page.getByText('Hypothetical shock based on '+date+' holdings.',{exact:true}).waitFor();
 assert.ok(await page.getByRole('columnheader',{name:'Replay comparison impact',exact:true}).isVisible());
 await page.getByLabel('Shock scenario note',{exact:true}).fill('A stress on the largest holding at the selected date.');
 await page.getByRole('button',{name:'Save scenario finding',exact:true}).click();
 await page.getByRole('button',{name:'Replay this date',exact:true}).click();
 assert.equal(await page.getByLabel('Jump to date',{exact:true}).inputValue(),date);
 await notebookLink(page,'Risk Detective');
 await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.getByRole('combobox',{name:'Finding type',exact:true}).selectOption('shock_scenario');
 assert.match(await page.locator('#evidence-list').innerText(),/shock scenario.*2022-02-04/);
 await page.locator('#evidence-list > details > summary').click();
 await page.getByRole('link',{name:'Load these shock inputs',exact:true}).click();
 assert.equal(await page.getByLabel('Allocation basis',{exact:true}).inputValue(),'replay');
 const shocks=await page.locator('#shocks input[type=number]').evaluateAll(inputs=>inputs.map(input=>Number(input.value)));
 assert.deepEqual(shocks.sort((a,b)=>a-b),[-25,0,0,0]);
 assert.deepEqual(errors,[]);
 await context.close();
});

test('a successful mobile sidebar update returns to the updated notebook',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 await page.goto(base+'/#/overview');
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 const controls=page.getByRole('button',{name:'Sections & settings',exact:true});
 await controls.click();
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('12000');
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.equal(await controls.getAttribute('aria-expanded'),'false');
 assert.equal(await page.locator('#research-sidebar').isVisible(),false);
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H1');
 await context.close();
});

test('card deck fits the narrower notebook at tablet widths',async()=>{
 const context=await browser.newContext({viewport:{width:768,height:1024}}),page=await context.newPage();
 await page.goto(base+'/#/game');
 await page.getByRole('heading',{name:'Pick three face-down cards · 0/3',exact:true}).waitFor();
 assert.equal(await page.locator('.company-card').count(),10);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await context.close();
});

test('correlation window changes the sample scope and the exported matrix together',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 await page.goto(base+'/#/risk');
 await page.getByRole('heading',{name:'Observed correlations',exact:true}).waitFor();
 await page.getByLabel('Correlation window',{exact:true}).selectOption('21');
 const scope=await page.locator('#correlation-scope').innerText();
 assert.match(scope,/^21 daily returns/);
 const match=scope.match(/(\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d)/);
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download correlation matrix',exact:true}).click();
 const rows=(await readFile(await (await pending).path(),'utf8')).split('\n');
 assert.equal(rows.length,17);
 assert.ok(rows.slice(1).every(row=>row.startsWith('"'+match[1]+'","'+match[2]+'"')));
 const pairs=rows.slice(1).map(line=>line.split(',').map(cell=>cell.slice(1,-1))).filter(row=>row[2]!==row[3]&&row[4]!=='').map(row=>Number(row[4]));
 const insights=page.locator('#correlation-insights .metric');assert.match(await insights.first().innerText(),new RegExp(Math.max(...pairs).toFixed(2).replace('.','\\.')+'$'));assert.match(await insights.last().innerText(),new RegExp(Math.min(...pairs).toFixed(2).replace('-','−').replace('.','\\.')+'$'));
 assert.ok(await page.getByText('If returns moved independently',{exact:true}).isVisible());
 await context.close();
});

test('market prices preserve an auditable common-date record through workspace restore',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),requests=[];
 const demoManifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const demo=JSON.parse(await readFile(root+'/assets/'+demoManifest.assets['demo.json'].file,'utf8'));
 const dates=demo.dates.slice(0,50),gap=dates[8];
 await page.route('**/api/prices?*',route=>{
  requests.push(new URL(route.request().url()).searchParams.get('symbols'));
  return route.fulfill({json:{prices:{
   AAA:Object.fromEntries(dates.map((date,i)=>[date,100+i])),
   BBB:Object.fromEntries(dates.filter(date=>date!==gap).map((date,i)=>[date,100+i])),
  }}});
 });
 await page.goto(base+'/#/import');
 await openDetails(page,'#advanced-import');await page.getByLabel('Ticker symbols',{exact:true}).fill('AAA, BBB');
 await openDetails(page,'#advanced-import');await page.getByRole('button',{name:'Load historical prices',exact:true}).click();
 await page.getByText(/Some price dates inside the shared range/).waitFor();
 await page.getByRole('link',{name:'See the price alignment',exact:true}).click();
 await page.getByRole('heading',{name:'Price alignment',exact:true}).waitFor();
 assert.ok(await page.getByText(/49 dates appeared in every source/).isVisible());
 const pending=page.waitForEvent('download');
 await page.getByRole('button',{name:'Save research workspace',exact:true}).click();
 const saved=JSON.parse(await readFile(await (await pending).path(),'utf8'));
 assert.equal(saved.prices.dates.includes(gap),false);
 assert.deepEqual(saved.price_alignment.map(({name,total,excluded,inside})=>[name,total,excluded,inside]),[['AAA',50,1,1],['BBB',49,0,0]]);
 await notebookLink(page,'Upload portfolio');
 await openDetails(page,'#advanced-import');await page.getByLabel('Saved research workspace',{exact:true}).setInputFiles({name:'aligned.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
 await page.getByRole('link',{name:'See the price alignment',exact:true}).click();
 await page.getByText(/49 dates appeared in every source/).waitFor();
 assert.deepEqual(requests,['AAA,BBB']);
 await context.close();
});

test('choosing a newer price file supersedes an in-flight market import',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8'));
 const demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const dates=demo.dates.slice(0,42),prices=Object.fromEntries(dates.map((date,i)=>[date,100+i]));
 let notify,release;
 const started=new Promise(resolve=>{notify=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 await page.route('**/api/prices?*',async route=>{
  notify();
  await gate;
  await route.fulfill({json:{prices:{AAA:prices}}}).catch(()=>{});
 });
 await page.goto(base+'/#/import');
 await page.evaluate(()=>{
  const original=File.prototype.text;
  File.prototype.text=async function(){
   if(this.name==='newer.csv')await new Promise(resolve=>{window.finishPriceRead=resolve;});
   return original.call(this);
  };
 });
 await openDetails(page,'#advanced-import');await page.getByLabel('Ticker symbols',{exact:true}).fill('AAA');
 await openDetails(page,'#advanced-import');await page.getByRole('button',{name:'Load historical prices',exact:true}).click();
 await started;
 await openDetails(page,'#advanced-import');await page.getByLabel('Daily prices CSV',{exact:true}).setInputFiles({name:'newer.csv',mimeType:'text/csv',buffer:Buffer.from('Date,New\n'+dates.map((day,i)=>day+','+(100+i)).join('\n'))});
 await page.waitForFunction(()=>typeof window.finishPriceRead==='function');
 release();
 await page.getByText('A newer import was selected.',{exact:true}).waitFor();
 assert.match(page.url(),/#\/portfolio\/import$/);
 await page.evaluate(()=>window.finishPriceRead());
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight',exact:true}).waitFor();
 assert.match(await page.locator('.source').innerText(),/Uploaded CSV · newer.csv/);
 await context.close();
});

test('portfolio-first navigation reads a compressed Excel export, reviews cash and opens the actual risk snapshot',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{const url=new URL(route.request().url()),symbols=url.searchParams.get('symbols').split(',');requests.push(url);return route.fulfill({json:{prices:Object.fromEntries(symbols.map((symbol,i)=>[symbol,Object.fromEntries(demo.dates.slice(0,70).map((day,j)=>[day,demo.values[j][i]]))])),currencies:Object.fromEntries(symbols.map(symbol=>[symbol,'USD']))}});});
 await page.goto(base);await page.getByRole('link',{name:'Upload my portfolio',exact:true}).first().click();
 await page.getByRole('heading',{name:'Upload your portfolio'}).waitFor();assert.equal(await page.locator('[data-section-nav=understanding]').isVisible(),false);assert.equal(await page.locator('#section-portfolio').getAttribute('aria-current'),'true');
 await page.getByLabel('Holdings file',{exact:true}).setInputFiles(resolve('tests/fixtures/broker-holdings.xlsx'));
 await page.getByRole('heading',{name:'Review your positions'}).waitFor();assert.equal(await page.locator('#holdings-sheet option:checked').innerText(),'Holdings');
 assert.equal(await page.getByLabel('Amount means',{exact:true}).inputValue(),'Position value');assert.equal(await page.locator('#holdings-source-picker').evaluate(el=>el.open),false);
 assert.equal(requests.length,0);assert.match(await page.locator('#review-summary').innerText(),/Fix or exclude/);
 await page.getByRole('button',{name:'Exclude detected summary rows'}).click();await page.getByRole('heading',{name:'Ready to apply · 3 assets'}).waitFor();
 assert.match(await page.locator('#review-summary').innerText(),/Cash \(uninvested\)/);assert.match(await page.locator('#review-summary').innerText(),/AAPL/);
 await page.getByLabel('Holdings worksheet').selectOption('2');await page.getByRole('heading',{name:'Ready to apply · 2 assets'}).waitFor();assert.equal(await page.getByLabel('Amount means',{exact:true}).inputValue(),'Allocation weight');
 await page.getByLabel('Holdings worksheet').selectOption('1');await page.getByRole('heading',{name:'Fix or exclude these rows'}).waitFor();await page.getByRole('button',{name:'Exclude detected summary rows'}).click();
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).click();
 await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();
 assert.equal(requests.length,1);assert.deepEqual(requests[0].searchParams.get('symbols').split(','),['AAPL','SPY']);assert.equal(requests[0].searchParams.has('amounts'),false);
 assert.match(await page.locator('.risk-intro').innerText(),/\$10,000.*3 holdings/);assert.match(await page.locator('.risk-driver-sentence').innerText(),/allocation/);
 await page.getByLabel('Market decline').fill('30');assert.equal(await page.locator('#shock-loss').innerText(),'−27.0%');
 // The result is a live region: its text must change once per move, however many numbers are drawn over it.
 const live=await page.evaluate(async()=>{
  const input=document.querySelector('#quick-shock'),loss=document.querySelector('#shock-loss'),drawn=new Set();let changes=0;await new Promise(r=>setTimeout(r,400));
  const watch=new MutationObserver(list=>{changes+=list.length;});watch.observe(loss,{childList:true,characterData:true,subtree:true});
  input.value='50';input.dispatchEvent(new Event('input',{bubbles:true}));
  for(const t=performance.now();performance.now()-t<3000;){if(loss.dataset.roll)drawn.add(loss.dataset.roll);else if(drawn.size)break;await new Promise(requestAnimationFrame);}
  input.value='30';input.dispatchEvent(new Event('input',{bubbles:true}));watch.disconnect();return {changes,drawn:drawn.size};
 });
 assert.equal(live.changes,1);assert.ok(live.drawn>1,'the loss rolls '+JSON.stringify(live));
 await openDetails(page,'.risk-all-holdings');assert.match(await page.locator('.risk-all-holdings').innerText(),/Asset annual volatility/i);assert.match(await page.locator('.risk-all-holdings').innerText(),/Cash \(uninvested\)/);
 await page.getByRole('link',{name:'Explore stress scenarios',exact:true}).click();await page.getByRole('heading',{name:'Try a price shock'}).waitFor();assert.equal(await page.getByLabel('Allocation basis').inputValue(),'start');assert.equal(await page.locator('#shocks [name=shock0]').inputValue(),'-30');assert.match(await page.locator('#shock-result').innerText(),/−27\.00%/);
 await page.getByRole('button',{name:'Market −20%',exact:true}).click();assert.match(await page.locator('#shock-result').innerText(),/−18\.00%/);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.equal(await page.getByLabel('Market decline').inputValue(),'30');
 // This portfolio ranks alike both ways, so start from shuffled rows to make the redraw move them.
 const ranked=await page.getByLabel('Rank holdings').evaluate(select=>{
  const list=document.querySelector('.exposure-list');list.append(list.firstChild);
  const rows=()=>[...document.querySelectorAll('.exposure-row')].map(row=>[row.firstChild.textContent,Math.round(row.getBoundingClientRect().top)]),before=new Map(rows()),order=[...before.keys()].join();
  select.value='risk';select.dispatchEvent(new Event('change',{bubbles:true}));const after=rows();return {reordered:after.map(r=>r[0]).join()!==order,jumped:after.filter(([name,top])=>before.has(name)&&Math.abs(before.get(name)-top)>1)};
 });
 assert.ok(ranked.reordered,'the redraw puts the rows back in order');assert.deepEqual(ranked.jumped,[],'each holding starts from its old place');
 await openDetails(page,'.risk-all-holdings');
 const applied=await page.locator('#risk-holdings-table tbody tr').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[row.cells[0].textContent,row.cells[3].textContent])));
 const order=Object.values(applied).map(value=>value==='—'?0:Math.abs(Number(value.replace('−','-').replace('%',''))));assert.deepEqual(order,[...order].sort((a,b)=>b-a));
 await page.getByRole('link',{name:'Explore detailed allocation risk'}).click();await page.getByRole('heading',{name:'Capital and risk are different questions'}).waitFor();
 assert.equal(await page.getByLabel('Risk allocation basis').inputValue(),'applied');
 const detail=()=>page.locator('#risk-capital tbody tr').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[row.cells[0].textContent,row.cells[3].textContent])));
 assert.deepEqual(await detail(),applied);await page.getByLabel('Risk allocation basis').selectOption('latest');assert.notDeepEqual(await detail(),applied);
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Download allocation risk CSV'}).click();const exported=await readFile(await (await downloading).path(),'utf8');assert.match(exported,/"latest","AAPL"/);assert.match(exported,/Risk share/);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.equal(await page.getByLabel('Rank holdings').inputValue(),'risk');await page.getByRole('link',{name:'Explore detailed allocation risk'}).click();assert.equal(await page.getByLabel('Risk allocation basis').inputValue(),'applied');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await context.close();
});

test('a thirty-position JSON export fetches in bounded ticker-only batches and preserves the full reviewed portfolio',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),batches=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{const url=new URL(route.request().url()),symbols=url.searchParams.get('symbols').split(',');batches.push(symbols);assert.ok(!url.href.includes('PRIVATE_ACCOUNT'));return route.fulfill({json:{prices:Object.fromEntries(symbols.map((symbol,i)=>[symbol,Object.fromEntries(demo.dates.slice(0,70).map((d,j)=>[d,100+j/(i+1)+((j+i)%3)*.2]))])),currencies:Object.fromEntries(symbols.map(symbol=>[symbol,'USD']))}});});
 const positions=Array.from({length:29},(_,i)=>({ticker:'S'+String(i+1).padStart(2,'0'),marketValue:1000,account:{number:'PRIVATE_ACCOUNT'}}));positions.push({ticker:'Cash balance',marketValue:1000,account:{number:'PRIVATE_ACCOUNT'}});
 await page.goto(base+'/#/import');await page.getByLabel('Holdings file',{exact:true}).setInputFiles({name:'positions.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({positions}))});
 await page.getByRole('heading',{name:'Ready to apply · 30 assets'}).waitFor();assert.equal(batches.length,0);assert.match(await page.locator('#review-summary').innerText(),/\$30,000/);
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk',exact:true}).click();await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();
 assert.deepEqual(batches.map(batch=>batch.length),[12,12,5]);assert.equal(new Set(batches.flat()).size,29);assert.match(await page.locator('.risk-intro').innerText(),/30 holdings/);
 await openDetails(page,'.risk-all-holdings');assert.equal(await page.locator('.risk-all-holdings tbody tr').count(),30);
 await notebookLink(page,'Data & report');const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Save research workspace',exact:true}).click();const saved=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
 assert.equal(saved.prices.columns.length,30);assert.equal(saved.weights.length,30);assert.ok(saved.prices.values.every(row=>row.at(-1)===1));assert.ok(!JSON.stringify(saved).includes('PRIVATE_ACCOUNT'));assert.deepEqual(errors,[]);await context.close();
});

test('mixed quote currencies and malformed Excel exports do not replace a working study',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let calls=0;
 page.on('pageerror',e=>errors.push(e.message));const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{calls++;const rows=Object.fromEntries(demo.dates.slice(0,70).map((date,i)=>[date,100+i]));return route.fulfill({json:{prices:{SPY:rows,'VOD.L':rows},currencies:{SPY:'USD','VOD.L':'GBP'}}});});
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await notebookLink(page,'Upload portfolio');await page.getByLabel('Paste holdings table').fill('Ticker Value\nSPY 6000\nLSE:VOD 4000');await page.getByRole('button',{name:'Review pasted holdings'}).click();await page.getByRole('heading',{name:'Ready to apply · 2 assets'}).waitFor();
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk'}).click();await page.locator('#holdings-status').getByText(/Price currencies do not match/).waitFor();assert.equal(calls,1);
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Holdings file').setInputFiles({name:'broken.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('not a workbook')});
 await page.locator('#holdings-status').getByText(/could not be read/).waitFor();assert.equal(await page.getByRole('button',{name:'Analyze portfolio risk'}).isDisabled(),true);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();await mainSection(page,'understanding');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();assert.match(await page.locator('.source').innerText(),/Synthetic demo/);assert.deepEqual(errors,[]);await context.close();
});

test('missing market prices can be replaced with user-supplied comparable history without losing allocation',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let calls=0;
 page.on('pageerror',e=>errors.push(e.message));const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{calls++;return route.fulfill({status:502,json:{error:'No adjusted prices for PRIVATE.'}});});
 await page.goto(base+'/#/import');await page.getByLabel('Paste holdings table').fill('Symbol,Market Value\nSPY,3000\nPRIVATE,6000\nCash balance,1000');await page.getByRole('button',{name:'Review pasted holdings'}).click();await page.getByRole('heading',{name:'Ready to apply · 3 assets'}).waitFor();
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk'}).click();await page.locator('#holdings-status').getByText(/No adjusted prices for PRIVATE/).waitFor();assert.equal(calls,1);
 const missing='Date,SPY\n'+demo.dates.slice(0,70).map((date,i)=>date+','+(100+i)).join('\n');
 await page.getByLabel('Daily prices for reviewed holdings').setInputFiles({name:'missing.csv',mimeType:'text/csv',buffer:Buffer.from(missing)});await page.locator('#own-prices-status').getByText(/must match all reviewed/).waitFor();assert.equal(await page.getByRole('button',{name:'Analyze with supplied prices'}).isDisabled(),true);
 const valid='Date,PRIVATE,SPY\n'+demo.dates.slice(0,70).map((date,i)=>date+','+(120+i)+','+(100+i)).join('\n');
 await page.getByLabel('Daily prices for reviewed holdings').setInputFiles({name:'complete.csv',mimeType:'text/csv',buffer:Buffer.from(valid)});await page.locator('#own-prices-status').getByText(/70 shared price dates/).waitFor();
 await openDetails(page,'#advanced-import');await page.locator('#import-calendar').selectOption('365');assert.equal(await page.locator('#common-currency').isChecked(),true);assert.match(await page.locator('#own-prices-status').innerText(),/70 shared price dates/);
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();await mainSection(page,'portfolio');await page.locator('#own-prices-status').getByText(/70 shared price dates/).waitFor();await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze with supplied prices'}).click();
 await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.match(await page.locator('.source').innerText(),/user-supplied daily prices/);assert.match(await page.locator('.risk-facts').innerText(),/PRIVATE/);assert.equal(await page.locator('#study-form [name=w1]').inputValue(),'60');assert.equal(calls,1);
 await notebookLink(page,'Stress scenarios');assert.equal(await page.locator('#simulation [name=basis]').inputValue(),'Starting mix');
 assert.deepEqual(errors,[]);await context.close();
});

test('Understanding and Upload portfolio keep separate studies, navigation history, settings and lesson tools',async()=>{
 const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/understanding/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 const top=page.getByRole('navigation',{name:'Main sections',exact:true});assert.equal(await top.getByRole('link').count(),3);assert.equal(await top.getByRole('link',{name:'Understanding'}).getAttribute('aria-current'),'true');
 assert.equal(await page.locator('[data-section-nav=understanding]').isVisible(),true);assert.equal(await page.locator('[data-section-nav=portfolio]').isVisible(),false);
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('18000');await page.getByRole('button',{name:'Apply study changes',exact:true}).click();
 await notebookLink(page,'Data & report');await page.getByLabel('Research notes',{exact:true}).fill('Learning notes stay here.');
 await mainSection(page,'portfolio');await page.getByRole('heading',{name:'Upload your portfolio'}).waitFor();
 assert.equal(await top.getByRole('link',{name:'Upload portfolio'}).getAttribute('aria-current'),'true');assert.equal(await page.locator('[data-section-nav=portfolio]').isVisible(),true);assert.equal(await page.locator('[data-section-nav=understanding]').isVisible(),false);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();assert.equal(await page.locator('#risk-summary').count(),0);
 await notebookLink(page,'Upload portfolio');await page.getByLabel('Paste holdings table').fill('Symbol,Market Value\nSPY,6500\nIEF,3500');await page.getByRole('button',{name:'Review pasted holdings'}).click();await page.getByRole('heading',{name:'Ready to apply · 2 assets'}).waitFor();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const prices='Date,SPY,IEF\n'+demo.dates.slice(0,70).map((date,i)=>date+','+demo.values[i][0]+','+demo.values[i][2]).join('\n');
 await page.locator('#common-currency').check();await openDetails(page,'#own-price-history');await page.getByLabel('Daily prices for reviewed holdings').setInputFiles({name:'positions.csv',mimeType:'text/csv',buffer:Buffer.from(prices)});await page.getByRole('button',{name:'Analyze with supplied prices'}).click();
 await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.match(await page.locator('.risk-intro').innerText(),/\$10,000.*2 holdings/);assert.equal(await page.locator('#study-form [name=w0]').inputValue(),'65');
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Keep the research inputs'}).waitFor();assert.equal(await page.getByLabel('Research notes',{exact:true}).inputValue(),'Learning notes stay here.');assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'18000');
 await notebookLink(page,'Getting started');await page.getByRole('heading',{name:'Learn the language of portfolio risk'}).waitFor();await openDetails(page,'#study-guide details');await page.getByRole('button',{name:'How far did the portfolio fall?'}).click();assert.match(await page.locator('#guide-answer').innerText(),/deepest fall/);
 await mainSection(page,'portfolio');await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'10000');assert.equal(await page.locator('#study-form [name=w0]').inputValue(),'65');assert.ok(page.url().endsWith('#/portfolio/overview'));
 await page.goBack();await page.getByRole('heading',{name:'Getting started',exact:true}).waitFor();assert.equal(await top.getByRole('link',{name:'Understanding'}).getAttribute('aria-current'),'true');
 await page.goForward();await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.deepEqual(errors,[]);await context.close();
});

test('replay stops on leaving home after its comparison is updated',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/replay');await page.locator('#alternative [name=b0]').fill('50');
 await page.getByRole('button',{name:'Update comparison'}).click();
 await page.getByLabel('Playback pace').selectOption('60');await page.getByRole('button',{name:'Play',exact:true}).click();
 await page.waitForFunction(()=>Number(document.querySelector('#cursor').value)>0);
 await page.locator('#app .wordmark').click();await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();
 const cursor=await page.locator('#cursor').inputValue();await page.waitForTimeout(350);assert.equal(await page.locator('#cursor').inputValue(),cursor);
 await page.goto(base+'/#/understanding/replay');await page.getByRole('button',{name:'Play',exact:true}).waitFor();assert.equal(await page.locator('#cursor').inputValue(),cursor);
 assert.deepEqual(errors,[]);await context.close();
});

test('mobile menu remains accessible when scrolled and closes after navigation or Escape',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844},...(browserName==='firefox'?{}:{isMobile:true}),hasTouch:true}),page=await context.newPage();
 await page.goto(base+'/#/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForFunction(()=>scrollY>100);
 const toggle=page.locator('#toggle-controls'),sidebar=page.locator('#research-sidebar');await toggle.click();await sidebar.waitFor({state:'visible'});
 const menu=await sidebar.boundingBox(),header=await page.locator('.app-header').boundingBox();assert.ok(menu.y>=header.y+header.height-1&&menu.y<844);assert.ok(menu.y+menu.height<=845);
 await page.locator('[data-section-nav=understanding]').getByRole('link',{name:'Risk & allocation',exact:true}).click();await page.getByRole('heading',{name:'Risk & allocation',exact:true}).waitFor();assert.equal(await sidebar.isVisible(),false);
 await toggle.click();await page.keyboard.press('Escape');assert.equal(await sidebar.isVisible(),false);assert.equal(await toggle.evaluate(el=>document.activeElement===el),true);
 await context.close();
});

test('direct market price imports require a matching quote currency',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 await page.route('**/api/prices?*',route=>{
  const symbols=new URL(route.request().url()).searchParams.get('symbols').split(',');
  return route.fulfill({json:{prices:Object.fromEntries(symbols.map(symbol=>[symbol,Object.fromEntries(demo.dates.slice(0,70).map((date,i)=>[date,100+i]))])),currencies:Object.fromEntries(symbols.map(symbol=>[symbol,symbol==='VOD.L'?'GBP':'USD']))}});
 });
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');await page.locator('#market [name=symbols]').fill('SPY,VOD.L');await page.getByRole('button',{name:'Load historical prices'}).click();await page.locator('#market-status').getByText(/Price currencies do not match/).waitFor();
 await page.locator('#market [name=symbols]').fill('VOD.L');await page.getByLabel('Quote currency').selectOption('GBP');await page.getByRole('button',{name:'Load historical prices'}).click();await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();
 assert.match(await page.locator('.risk-intro').innerText(),/£10,000/);assert.deepEqual(errors,[]);await context.close();
});

test('prices that cannot load get a plain message, and a saved rate reopens without stray decimals',async()=>{
 const context=await browser.newContext(),page=await context.newPage();let reply=route=>route.abort();await page.route('**/api/prices?*',route=>reply(route));
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');const load=page.getByRole('button',{name:'Load historical prices'}),status=page.locator('#market-status');
 await load.click();await status.getByText('The price provider could not be reached. Check your connection and try again.').waitFor();
 reply=route=>route.fulfill({status:504,contentType:'text/html',body:'<h1>Timeout</h1>'});await load.click();await status.getByText('Fetching').waitFor({state:'hidden'});assert.match(await status.innerText(),/^The price provider could not be reached/);
 await page.goto(base+'/#/understanding/overview');await openSidebar(page);await openDetails(page,'#study-settings');const rate=page.locator('#study-form [name=rf]');
 await rate.evaluate(el=>{el.closest('details').open=true;});await rate.fill('3.5');await page.getByRole('button',{name:'Apply study changes'}).click();await page.locator('#study-draft-status').getByText('All study changes applied.').waitFor();
 assert.equal(await rate.inputValue(),'3.5');await context.close();
});

test('opening separate price files cancels an older market request before it can replace the study',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const dates=demo.dates.slice(0,42),prices=Object.fromEntries(dates.map((date,i)=>[date,100+i]));
 let notify,release;const started=new Promise(resolve=>{notify=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 await page.route('**/api/prices?*',async route=>{notify();await gate;await route.fulfill({json:{prices:{AAA:prices},currencies:{AAA:'USD'}}}).catch(()=>{});});
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');await openDetails(page,'#combine-price-files');
 await page.getByLabel('Ticker symbols',{exact:true}).fill('AAA');await page.getByRole('button',{name:'Load historical prices',exact:true}).click();await started;
 const input=name=>({name,mimeType:'text/csv',buffer:Buffer.from('Date,Close\n'+dates.map((date,i)=>date+','+(100+i)).join('\n'))});
 await page.getByLabel('Separate daily price files').setInputFiles([input('one.csv'),input('two.csv')]);release();
 await page.locator('#market-status').getByText('A newer import was selected.',{exact:true}).waitFor();await page.getByRole('button',{name:'Preview aligned prices'}).click();
 await page.getByRole('heading',{name:'Review the common dates'}).waitFor();assert.match(page.url(),/#\/portfolio\/import$/);
 await context.close();
});

test('holdings review retains the first rejected position, checks currency columns and reopens cleaned share counts',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/import');await page.getByLabel('Paste holdings table').fill('SPY,0\nIEF,100');await page.getByRole('button',{name:'Review pasted holdings'}).click();
 assert.equal(await page.locator('#header-row').inputValue(),'0');assert.equal(await page.locator('#review-rows tbody tr').count(),2);assert.equal(await page.getByRole('button',{name:'Analyze portfolio risk'}).isDisabled(),true);
 await page.getByLabel('Include holding row 1',{exact:true}).uncheck();await page.getByRole('heading',{name:'Ready to apply · 1 asset'}).waitFor();
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Symbol,Market Value,Currency\nSPY,100,USD\nVOD.L,200,GBP');await page.getByRole('button',{name:'Review pasted holdings'}).click();
 assert.equal(await page.getByLabel('Amount currency column',{exact:true}).inputValue(),'2');assert.equal(await page.getByLabel('Holding currency 2',{exact:true}).inputValue(),'GBP');assert.match(await page.locator('#review-summary').innerText(),/more than one currency/);assert.equal(await page.locator('#common-currency').isDisabled(),true);
 await page.getByLabel('Include holding row 1',{exact:true}).uncheck();await page.getByLabel('Common currency label',{exact:true}).selectOption('GBP');await page.getByRole('heading',{name:'Ready to apply · 1 asset'}).waitFor();
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Symbol,Shares\nVOD.L,4\nHSBA.L,2');await page.getByRole('button',{name:'Review pasted holdings'}).click();await page.getByLabel('Common currency label',{exact:true}).selectOption('GBP');
 await openDetails(page,'#holding-row-editor');const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download cleaned holdings CSV'}).click();const cleaned=await readFile(await (await pending).path());
 await openDetails(page,'#holdings-source-picker');await page.getByLabel('Holdings file',{exact:true}).setInputFiles({name:'cleaned.csv',mimeType:'text/csv',buffer:cleaned});await page.getByRole('heading',{name:'Ready to apply · 2 assets'}).waitFor();
 assert.equal(await page.getByLabel('Amount means',{exact:true}).inputValue(),'Shares / units');assert.equal(await page.getByLabel('Common currency label',{exact:true}).inputValue(),'GBP');assert.deepEqual(errors,[]);await context.close();
});

test('resampling keeps completed assumptions across navigation and invalidates results on edits',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/#/stress');const form=page.locator('#simulation');await form.getByLabel('Horizon').selectOption('63');await form.getByLabel('Paths').selectOption('250');await form.getByLabel('Seed').fill('17');await form.getByLabel('Initial allocation').selectOption('Starting mix');
 await page.getByRole('button',{name:'Run resampling'}).click();await page.getByRole('button',{name:'Download resampling evidence'}).waitFor();
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download resampling evidence'}).click();const evidence=JSON.parse(await readFile(await (await pending).path(),'utf8'));assert.deepEqual(evidence.parameters,{days:63,count:250,block:5,seed:17,basis:'Starting mix'});assert.equal(evidence.bands.length,64);
 await notebookLink(page,'Overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();await notebookLink(page,'Stress lab');await page.getByRole('button',{name:'Download resampling evidence'}).waitFor();assert.equal(await form.getByLabel('Seed').inputValue(),'17');assert.equal(await form.getByLabel('Horizon').inputValue(),'63');
 await form.getByLabel('Seed').fill('18');assert.equal(await page.getByRole('button',{name:'Download resampling evidence'}).count(),0);assert.match(await page.locator('#sim-status').innerText(),/Run resampling to update/);
 await notebookLink(page,'Overview');await notebookLink(page,'Stress lab');await form.getByLabel('Seed').waitFor();assert.equal(await form.getByLabel('Seed').inputValue(),'18');assert.equal(await page.getByRole('button',{name:'Download resampling evidence'}).count(),0);assert.deepEqual(errors,[]);await context.close();
});

test('research packs include evidence only for the current applied study',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const prices='Date,SPY,IEF\n'+demo.dates.slice(0,70).map((date,i)=>date+','+demo.values[i][0]+','+demo.values[i][2]).join('\n');
 await page.route('**/api/me',route=>route.fulfill({json:{accounts:false,ai:false,user:null}}));
 const upload=async(name)=>{await notebookLink(page,'Upload portfolio');await openDetails(page,'#advanced-import');await page.getByLabel('Daily prices CSV',{exact:true}).setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(prices)});await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();};
 await page.goto(base+'/#/import');
 await upload('first.csv');await notebookLink(page,'Risk Detective');await page.getByLabel('Case annotation').fill('FIRST-STUDY-PRIVATE-FINDING');await page.getByRole('button',{name:'Save case',exact:true}).click();
 await upload('second.csv');await notebookLink(page,'Risk Detective');await page.getByLabel('Case annotation').fill('SECOND-STUDY-SHARED-FINDING');await page.getByRole('button',{name:'Save case',exact:true}).click();
 await notebookLink(page,'Data & report');const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Complete research pack'}).click();const pack=await readFile(await (await pending).path());assert.ok(pack.includes('SECOND-STUDY-SHARED-FINDING'));assert.ok(!pack.includes('FIRST-STUDY-PRIVATE-FINDING'));
 const all=page.waitForEvent('download');await page.getByRole('button',{name:'Download evidence notebook'}).click();const evidence=JSON.parse(await readFile(await (await all).path(),'utf8'));assert.equal(evidence.length,2);assert.ok(evidence.some(r=>r.annotation==='FIRST-STUDY-PRIVATE-FINDING'));await context.close();
});

test('game allocation blanks and pending feedback failures survive navigation',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let notify,release;
 page.on('pageerror',error=>errors.push(error.message));const started=new Promise(resolve=>{notify=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 await page.route('**/api/coach',async route=>{if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});notify();await gate;return route.fulfill({status:502,json:{error:'Review connection failed.'}}).catch(()=>{});});
 await page.goto(base+'/#/game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();const amount=page.locator('[data-allocation="0"]');await amount.fill('');await notebookLink(page,'AI studio');await page.getByLabel('Message your assistant').waitFor();await notebookLink(page,'Portfolio game');await amount.waitFor();assert.equal(await amount.inputValue(),'');assert.match(await page.locator('#allocation-total').innerText(),/Enter all four/);
 await amount.fill('25');await page.getByLabel('Your investment game plan').fill('I want to learn about shared exposures and investigate all the assumptions before deciding on a hypothetical allocation.');await page.getByRole('button',{name:'Lock plan for review'}).click();await page.getByLabel('Send this locked plan and its company cards to OpenAI for feedback').check();await page.getByRole('button',{name:/Ask .* to review/}).click();await started;
 await notebookLink(page,'Overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();release();await notebookLink(page,'Portfolio game');await page.getByText('Review connection failed.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/Ask .* to review/}).isEnabled(),true);assert.deepEqual(errors,[]);await context.close();
});

test('homepage risk readouts update even when chart animation frames are delayed',async()=>{
 const context=await browser.newContext({reducedMotion:'no-preference'}),page=await context.newPage();await page.goto(base);
 const mix=page.getByLabel('Move money between stocks and bonds');await mix.waitFor();
 const result=await mix.evaluate(input=>{
  const line=document.querySelector('#lab .lab-chart .line'),initial=line.getAttribute('points'),original=window.requestAnimationFrame,frames=[];
  try{
   window.requestAnimationFrame=callback=>{frames.push(callback);return 0;};
   input.value='20';input.dispatchEvent(new Event('input',{bubbles:true}));
   const drop=document.querySelector('#lab [data-k=drop]').textContent,before=line.getAttribute('points');
   const queued=frames.splice(0);queued.forEach(callback=>callback(performance.now()+300));
   return {drop,initial,before,after:line.getAttribute('points')};
  }finally{window.requestAnimationFrame=original;}
 });
 assert.equal(result.drop,'−2.8%');assert.equal(result.before,result.initial);assert.notEqual(result.after,result.initial);await context.close();
});

test('canceling price loading preserves the reviewed holdings and permits a successful retry',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];let signalStarted,release,calls=0;
 page.on('pageerror',error=>errors.push(error.message));const started=new Promise(resolve=>{signalStarted=resolve;}),gate=new Promise(resolve=>{release=resolve;});
 const manifest=JSON.parse(await readFile(root+'/performance-manifest.json','utf8')),demo=JSON.parse(await readFile(root+'/assets/'+manifest.assets['demo.json'].file,'utf8'));
 const prices={SPY:Object.fromEntries(demo.dates.slice(0,70).map((date,i)=>[date,demo.values[i][0]])),IEF:Object.fromEntries(demo.dates.slice(0,70).map((date,i)=>[date,demo.values[i][2]]))};
 await page.route('**/api/prices?*',async route=>{calls++;if(calls===1){signalStarted();await gate;}await route.fulfill({json:{prices,currencies:{SPY:'USD',IEF:'USD'}}}).catch(()=>{});});
 await page.goto(base+'/#/import');await page.getByLabel('Paste holdings table').fill('Symbol,Market Value\nSPY,6000\nIEF,4000');await page.getByRole('button',{name:'Review pasted holdings'}).click();
 await page.locator('#common-currency').check();await page.getByRole('button',{name:'Analyze portfolio risk'}).click();await started;
 await page.getByRole('button',{name:'Cancel price loading',exact:true}).click();await page.getByText(/Price loading canceled/).waitFor();assert.equal(await page.locator('#common-currency').isChecked(),true);assert.equal(await page.getByRole('button',{name:'Analyze portfolio risk'}).isEnabled(),true);assert.match(await page.locator('#review-summary').innerText(),/\$10,000/);release();
 await page.getByRole('button',{name:'Analyze portfolio risk'}).click();await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.equal(calls,2);assert.equal(await page.locator('#study-form [name=w0]').inputValue(),'60');assert.deepEqual(errors,[]);await context.close();
});

test('daily price CSVs can be retried after correcting the calendar without choosing the file again',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const dates=Array.from({length:42},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
 const text='Date,Example\n'+dates.map((date,i)=>date+','+(100+i)).join('\n');
 await page.goto(base+'/#/import');await openDetails(page,'#advanced-import');await page.getByLabel('Daily prices CSV',{exact:true}).setInputFiles({name:'daily.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
 await page.locator('#file-status').getByText(/Weekend prices require the 365-day calendar/).waitFor();await page.locator('#import-calendar').selectOption('365');await page.getByLabel('CSV currency',{exact:true}).selectOption('EUR');await page.getByRole('button',{name:'Retry with selected calendar and currency'}).click();
 await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.match(await page.locator('.risk-intro').innerText(),/€10,000/);assert.equal(await page.locator('#study-form [name=ppy]').inputValue(),'365');await context.close();
});

test('Story Mode has its own navigation, branching decisions, journal and consent-based review',async()=>{
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[],sent=[];let enabled=false;
 page.on('pageerror',error=>errors.push(error.message));await page.route('**/api/coach',route=>{if(route.request().method()==='GET')return route.fulfill({json:{enabled}});sent.push(route.request().postDataJSON());return route.fulfill({json:{text:'Consider how the expense changed the gap. <script>window.unsafe=true</script>'}});});
 await page.goto(base);await page.getByRole('link',{name:'Story Mode',exact:true}).click();await page.getByRole('heading',{name:'Every goal has a story.'}).waitFor();
 assert.equal(await page.getByRole('navigation',{name:'Main sections'}).getByRole('link').count(),3);assert.equal(await page.locator('#section-story').getAttribute('aria-current'),'true');assert.equal(await page.locator('.story-card').count(),6);assert.equal(await page.locator('#study-controls').isVisible(),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:results+'/story-library-mobile.png',fullPage:true});
 await page.locator('[data-story=tuition]').click();await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();await page.locator('[name=monthly]').fill('100');await page.locator('[name=exposure][value="0.5"]').check();
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();await mainSection(page,'story');await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();assert.equal(await page.locator('[name=monthly]').inputValue(),'100');assert.equal(await page.locator('[name=exposure][value="0.5"]').isChecked(),true);
 await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('heading',{name:'Chapter 2 · An unexpected event'}).waitFor();assert.match(await page.locator('.story-milestone').innerText(),/\$2,454\.00/);assert.ok(await page.getByText('A laptop repair costs $400', {exact:false}).isVisible());
 await page.locator('[name=revision][value=reduce]').check();await page.locator('[name=monthly]').fill('120');await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('heading',{name:'Chapter 3 · The final stretch'}).waitFor();await page.locator('[name=exposure][value="0"]').check();await page.getByRole('button',{name:'Reveal the outcome'}).click();await page.getByRole('heading',{name:'How the story ended'}).waitFor();assert.match(await page.locator('.story-result-stats').innerText(),/\$3,370\.76/);assert.ok(await page.getByText(/^Alternative rough path: the same savings/).isVisible());assert.equal(sent.length,0);await page.screenshot({path:results+'/story-debrief-mobile.png',fullPage:true});
 await page.getByLabel('What would you change if the story started again?').fill('I would recalculate the savings gap and reserve enough for the repair.');await openDetails(page,'.story-ai');await page.getByText(/Live AI feedback is currently unavailable/).waitFor();assert.equal(await page.getByRole('button',{name:'Request AI feedback'}).isDisabled(),true);await page.locator('#story-ai-consent').check();assert.equal(await page.getByRole('button',{name:'Request AI feedback'}).isDisabled(),true);enabled=true;await page.locator('.story-ai > summary').click();await openDetails(page,'.story-ai');await page.getByRole('button',{name:'Request AI feedback'}).click();await page.locator('#story-ai-feedback').getByText(/Consider how/).waitFor();assert.equal(sent.length,1);assert.equal(sent[0].story_id,'tuition');assert.equal(sent[0].mode,'story');assert.equal(await page.evaluate(()=>window.unsafe),undefined);
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download story journal entry'}).click();const exported=JSON.parse(await readFile(await (await pending).path(),'utf8'));assert.equal(exported.result.balance,3370.76);assert.equal(exported.choices.event.revision,'reduce');
 await page.getByRole('link',{name:'Open journal',exact:true}).click();await page.getByRole('heading',{name:'Story journal'}).waitFor();assert.equal(await page.locator('.story-card').count(),1);await page.getByRole('button',{name:'View debrief'}).click();await page.getByRole('heading',{name:'Story debrief'}).waitFor();assert.match(await page.locator('#story-reflection').inputValue(),/recalculate/);
 await mainSection(page,'portfolio');await page.getByRole('heading',{name:'Upload your portfolio'}).waitFor();await mainSection(page,'story');await page.getByRole('heading',{name:'How the story ended'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Replay this story'}).click();await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();assert.equal(await page.locator('[name=monthly]').inputValue(),'120');assert.deepEqual(errors,[]);await context.close();
});

test('all sections match the landing palette and share appearance and motion preferences',async()=>{
 const context=await browser.newContext({viewport:{width:1365,height:900},reducedMotion:'no-preference'}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));await page.goto(base);
 const landingColor=await page.locator('#home').evaluate(el=>getComputedStyle(el).backgroundColor);await page.getByRole('link',{name:'Story Mode',exact:true}).click();await page.getByRole('heading',{name:'Every goal has a story.'}).waitFor();
 const app=page.locator('#app'),backdrop=()=>app.evaluate(el=>{const style=getComputedStyle(el,'::after');return {name:style.animationName,play:style.animationPlayState,image:style.backgroundImage};});
 assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),landingColor);assert.equal(await page.locator('[data-story=tuition]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(201, 163, 91)');assert.match(await page.locator('.story-card h2').first().evaluate(el=>getComputedStyle(el).fontFamily),/Playfair Display/);assert.equal((await backdrop()).name,'workspace-market');assert.match((await backdrop()).image,/candles[^/]*\.svg/);
 await page.screenshot({path:results+'/story-themed-desktop.png',fullPage:true});
 await page.getByRole('button',{name:'Pause scene motion',exact:true}).click();assert.equal((await backdrop()).play,'paused');assert.equal(await page.getByRole('button',{name:'Resume scene motion',exact:true}).getAttribute('aria-pressed'),'true');
 await page.locator('[data-story=tuition]').click();await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();assert.equal((await backdrop()).play,'paused');
 await page.getByRole('button',{name:'Resume scene motion',exact:true}).click();assert.equal((await backdrop()).play,'running');
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();await openDetails(page,'.display-prefs');await page.getByRole('button',{name:'Pause backdrop',exact:true}).click();assert.equal((await backdrop()).play,'paused');
 await mainSection(page,'story');await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();assert.equal(await page.getByRole('button',{name:'Resume scene motion',exact:true}).getAttribute('aria-pressed'),'true');await page.getByRole('button',{name:'Resume scene motion',exact:true}).click();assert.equal((await backdrop()).play,'running');
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/story-themed-chapter-mobile.png',fullPage:true});
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.story-motion').isVisible(),false);assert.equal((await backdrop()).name,'none');
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),landingColor);assert.equal((await backdrop()).name,'none');
 await page.getByRole('button',{name:'Light mode',exact:true}).click();const lightColor='rgb(243, 238, 226)';assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),lightColor);
 await mainSection(page,'portfolio');await page.locator('#holdings-file').waitFor();assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),lightColor);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/upload-light-mobile.png',fullPage:true});
 await mainSection(page,'story');await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),lightColor);
 await page.reload();await page.getByRole('button',{name:'Dark mode',exact:true}).waitFor();assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),lightColor);
 await page.locator('.wordmark').click();await page.locator('#home').waitFor();assert.equal(await page.locator('#home').evaluate(el=>getComputedStyle(el).backgroundColor),lightColor);await page.screenshot({path:results+'/landing-light-mobile.png'});
 await page.getByRole('button',{name:'Dark mode',exact:true}).click();assert.equal(await page.locator('#home').evaluate(el=>getComputedStyle(el).backgroundColor),landingColor);
 await page.getByRole('link',{name:'Upload portfolio',exact:true}).click();await page.locator('#holdings-file').waitFor();assert.equal(await app.evaluate(el=>getComputedStyle(el).backgroundColor),landingColor);await page.setViewportSize({width:1365,height:900});await page.screenshot({path:results+'/upload-dark-desktop.png'});
 assert.deepEqual(errors,[]);await context.close();
});

test('each workspace view follows the shared brand rules in both themes',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 for(const theme of ['dark','light']){
  await page.goto(base);await page.evaluate(value=>localStorage.setItem('portfolio-theme',value),theme);
  for(const route of ['understanding/overview','understanding/guide','understanding/replay','understanding/detective','understanding/tradeoff','understanding/risk','understanding/stress','understanding/data','understanding/assistant','understanding/game','portfolio/import','portfolio/saved','story/stories']){
   await page.goto(base+'/#/'+route);await page.reload();await page.locator('#page[aria-busy=false]').waitFor();
   const seen=await page.evaluate(()=>{
    const shown=[...document.querySelectorAll('#app *')].filter(el=>el.checkVisibility());
    return {gold:shown.filter(el=>getComputedStyle(el).backgroundColor==='rgb(201, 163, 91)'&&el.matches('button,a')).map(el=>el.textContent),
     corners:shown.filter(el=>!['0px','2px','50%'].includes(getComputedStyle(el).borderTopLeftRadius)&&!el.matches('input')).map(el=>el.className),
     shadows:shown.filter(el=>getComputedStyle(el).boxShadow!=='none').map(el=>el.className)};
   });
   assert.ok(seen.gold.length<=1,route+' has several gold actions: '+seen.gold.join(', '));
   assert.deepEqual([seen.corners,seen.shadows],[[],[]],theme+' '+route);
  }
 }
 await context.close();
});

test('signed-out visitors keep the homepage, answer the age question, and go to Google',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],asked=[],sent=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/me',route=>{asked.push(1);return route.fulfill({json:{accounts:true,ai:true,user:null}});});
 let answer={status:403,json:{error:'You can’t create an account right now.'}};
 await page.route('**/api/auth-start',route=>{sent.push(route.request().postDataJSON());return route.fulfill(answer);});
 await page.goto(base);await page.locator('#lab .lp-tabs').waitFor();assert.equal(asked.length,0,'the homepage never asks who is visiting');
 await page.getByRole('link',{name:'Upload my portfolio'}).click();await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();
 assert.equal(await page.locator('#account').isVisible(),false);assert.equal(await page.locator('#import-guide').isVisible(),false);
 const month=page.getByRole('combobox',{name:'Month'}),year=page.getByRole('combobox',{name:'Year'});
 const start=page.getByRole('button',{name:'Continue with Google',exact:true}),go=page.getByRole('button',{name:'Continue to Google',exact:true});
 assert.equal(await month.isVisible(),false);
 await start.click();
 assert.equal(await month.evaluate(field=>field===document.activeElement),true);
 assert.equal(await month.inputValue(),'');assert.equal(await year.inputValue(),'');await go.click();assert.equal(sent.length,0,'an unanswered question is never sent');
 await month.selectOption('5');await year.selectOption('1990');await go.click();await page.getByText('You can’t create an account right now.',{exact:true}).waitFor();
 assert.deepEqual(sent[0],{month:5,year:1990,provider:'google',section:'portfolio',route:'import'});assert.equal(await go.isEnabled(),true);
 await page.getByRole('link',{name:'Try the demo',exact:true}).click();await page.locator('.lp-nav').getByRole('link',{name:'Story Mode',exact:true}).click();
 await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();assert.equal(asked.length,1);
 answer={json:{url:base+'/?arrived=1'}};await start.click();await month.selectOption('5');await year.selectOption('1990');await go.click();await page.waitForURL(/arrived=1/);assert.equal(sent[1].section,'story');
 await page.goto(base+'/?signin=cancelled#/understanding/overview');await page.getByText('Sign-in was cancelled. You can try again.',{exact:true}).waitFor();assert.equal(new URL(page.url()).search,'');
 for(const width of [1280,360]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/sign-in-'+width+'.png'});}
 assert.deepEqual(errors,[]);await context.close();
});
test('while AI is not connected, nothing offers it',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));
 let ai=false;await page.route('**/api/me',route=>route.fulfill({json:{accounts:false,ai,user:null}}));await page.route('**/api/coach',route=>{asked.push(route.request().method());return route.fulfill({json:{enabled:ai}});});
 await page.goto(base);assert.equal(await page.locator('.lp-tool').count(),7);assert.equal(await page.locator('#home').getByText(/\bAI\b/).count(),0);
 // An old bookmark lands somewhere useful instead of on a dead page.
 await page.goto(base+'/#/understanding/assistant');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();assert.ok(page.url().endsWith('#/understanding/overview'));
 await openSidebar(page);assert.equal(await page.locator('#assistant-link').isVisible(),false);
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();assert.doesNotMatch(await page.locator('#page').innerText(),/\bAI\b/);
 await notebookLink(page,'Portfolio game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();
 for(const [i,value] of ['40','30','20','10'].entries())await page.locator('[data-allocation="'+i+'"]').fill(value);
 await page.locator('#game-plan').fill('I would hold these companies for ten years and revisit the plan whenever my goal changes.');await page.locator('#plan-form button:not([type=button])').last().click();await page.getByText('Read your submitted plan').waitFor();
 assert.doesNotMatch(await page.locator('#page').innerText(),/\bAI\b|OpenAI/);assert.equal(await page.locator('.character-grid').count(),0);
 await page.goto(base+'/#/story/stories');await page.locator('[data-story=tuition]').click();for(const name of ['Continue to next chapter','Continue to next chapter','Reveal the outcome'])await page.getByRole('button',{name}).click();
 await page.getByRole('heading',{name:'How the story ended'}).waitFor();assert.equal(await page.locator('.story-ai').isVisible(),false);assert.deepEqual(asked,[],'nothing waits for an AI answer');
 ai=true;await page.reload();await page.goto(base+'/#/understanding/assistant');await page.getByLabel('Message your assistant').waitFor();assert.equal(await page.locator('#assistant-link').getAttribute('hidden'),null);
 assert.deepEqual(errors,[]);await context.close();
});
test('signing out clears the last person’s work, and a failed sign-out says so',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let user={id:'a',name:'<b>Ada</b>',email:'ada@example.com'},status=500;
 await page.route('**/api/me',route=>route.fulfill({json:{accounts:true,ai:true,user}}));
 await page.route('**/api/account',route=>{if(status===200)user=null;return route.fulfill({status,json:{}});});
 await page.goto(base+'/#/understanding/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 await openSidebar(page);assert.equal(await page.locator('#account-name').innerText(),'<b>Ada</b>');
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('54321');
 const other=await context.newPage();await other.route('**/api/me',route=>route.fulfill({json:{accounts:true,ai:true,user}}));await other.goto(base+'/#/understanding/risk');await other.locator('#study-form').waitFor({state:'attached'});
 const out=page.getByRole('button',{name:'Sign out',exact:true});await out.click();await page.getByText('Sign-out did not work.',{exact:false}).waitFor();assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'54321');
 // A site update removes the old files, and signing out must still work from a tab that was already open.
 await page.route('**/assets/**',route=>route.request().url().includes('account.')?route.fulfill({status:404,body:''}):route.continue());
 status=200;await out.click();for(const tab of [page,other]){await tab.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();assert.equal(await tab.locator('#study-form').count(),0);}
 await page.unroute('**/assets/**');
 await page.goto(base+'/#/understanding/overview');await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();assert.equal(await page.locator('#study-form').count(),0);assert.equal(await page.locator('#account').isVisible(),false);
 assert.deepEqual(errors,[]);await context.close();
});
test('deleting an account takes a typed word, and a failure keeps everything',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],sent=[],usage=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
 let user={id:'a',name:'<b>Ada</b>',email:'ada@example.com'},status=503;
 await context.route('**/api/me',route=>route.fulfill({json:{accounts:true,ai:false,user}}));
 await context.route('**/api/events',route=>{usage.push(route.request().postDataJSON().action);return route.fulfill({status:204});});
 await context.route('**/api/account',route=>{sent.push([route.request().method(),route.request().postDataJSON()]);if(status===200)user=null;return route.fulfill({status,json:status===200?{signedOut:true}:{error:'We can’t reach accounts right now.'}});});
 const other=await context.newPage();await other.goto(base+'/#/story/stories');await other.getByRole('heading',{name:'Every goal has a story.'}).waitFor();
 usage.length=0;await page.goto(base+'/#/portfolio/account');await page.getByRole('heading',{name:'Your account',exact:true}).waitFor();
 assert.equal(await page.locator('#account-details').innerText(),'<b>Ada</b> · ada@example.com');assert.deepEqual(usage,[],'looking at the account page is not using a section');
 const word=page.getByLabel('Type “delete” to confirm'),go=page.getByRole('button',{name:'Delete my account for good'});
 await go.click();await word.fill('yes');await go.click();await page.getByText('Type the word delete first. Nothing was deleted.').waitFor();assert.deepEqual(sent,[]);
 for(const width of [1280,360]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/account-'+width+'.png',fullPage:true});}
 await word.fill('Delete ');await go.click();await page.getByText('We can’t reach accounts right now.').waitFor();assert.deepEqual(sent,[['DELETE',{owner:'a'}]]);assert.equal(await go.isEnabled(),true);assert.deepEqual(dialogs,[]);
 status=200;await go.click();for(const tab of [page,other])await tab.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();
 assert.deepEqual(dialogs,['Your account and saved work are deleted.']);
 await page.goto(base+'/#/portfolio/account');await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();
 // With accounts off there is no account page to show.
 await context.route('**/api/me',route=>route.fulfill({json:{accounts:false,ai:false,user:null}}));await page.goto(base);await page.goto(base+'/#/portfolio/account');await page.waitForURL(/#\/understanding\/overview$/);
 assert.deepEqual(errors,[]);await context.close();
});
test('an account outage lets nobody in and Retry recovers; accounts off changes nothing',async()=>{
 const context=await browser.newContext(),page=await context.newPage();let reply={status:503,json:{}};
 await page.route('**/api/me',route=>route.fulfill(reply));
 await page.goto(base+'/#/understanding/overview');await page.getByText('We can’t reach accounts right now.',{exact:false}).waitFor();assert.equal(await page.locator('#study-form').count(),0);
 reply={json:{accounts:false,ai:false,user:null}};await page.getByRole('button',{name:'Retry opening this view'}).click();await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 assert.equal(await page.locator('#account').isVisible(),false);await context.close();
});
// Saved studies for one pretend customer, shared by every tab and device that uses it. The endpoint itself is tested in accounts-items.test.mjs.
function savedStudies(){
 const rows=new Map(),calls=[],box={rows,calls,fail:null,dropReply:false,count:method=>calls.filter(call=>call.method===method).length};
 box.use=target=>target.route('**/api/items**',async route=>{
  const request=route.request(),method=request.method(),input=method==='GET'?Object.fromEntries(new URL(request.url()).searchParams):request.postDataJSON();
  calls.push({method,...input});const row=rows.get(input.id),send=(status,json)=>route.fulfill({status,json});
  if(box.fail==='network')return route.abort();if(box.fail)return send(...box.fail);
  const listed=[...rows.values()].sort((a,b)=>b.order-a.order);
  if(method==='GET'&&!input.id)return send(200,{items:input.kind==='story'?listed.filter(row=>row.kind==='story'):listed.filter(row=>row.kind!=='story').map(({content,prices,...row})=>({...row,source:content.source_label}))});
  if(method==='GET')return row?send(200,row):send(404,{code:'gone',error:'This study was deleted.'});
  if(method==='DELETE'){rows.delete(input.id);return send(200,{});}
  const same=row&&row.name===input.name&&(!input.content||JSON.stringify(row.content)===JSON.stringify(input.content));
  if(method==='PATCH'&&!row)return send(404,{code:'gone',error:'This study was deleted on another tab or device.'});
  if(method==='POST'?row:row.version!==input.version)return same?send(200,{version:row.version}):send(409,{code:'clash',error:'This study was changed on another tab or device.'});
  const next={...row,...JSON.parse(JSON.stringify(input)),version:(row?.version||0)+1,updated_at:new Date().toISOString(),order:calls.length};rows.set(input.id,next);
  if(box.dropReply){box.dropReply=false;return route.abort();}
  return send(200,{version:next.version});
 });
 return box;
}
const practiceCopy='00000000-0000-4000-8000-000000000001';
const saveLine=page=>page.locator('.save-state'),saveProblem=page=>page.locator('#save-bar .notice');
const settled=page=>page.waitForFunction(()=>document.querySelector('.save-state')?.textContent==='Saved');
async function uploadPrices(page,name='mine.csv',shift=0){
 await page.goto(base+'/#/portfolio/import');await openDetails(page,'#advanced-import');
 const rows=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10)+','+(100+shift+i%7)+','+(50+i%5)).join('\n');
 await page.locator('#import-calendar').selectOption('365');await page.locator('#price-file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from('Date,AAA,BBB\n'+rows)});
 await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();
}
async function writeNotes(page,text){await notebookLink(page,'Data & report');await page.getByLabel('Research notes').fill(text);}

test('an uploaded study saves by itself and comes back after a refresh, without duplicates',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],store=savedStudies();page.on('pageerror',e=>errors.push(e.message));await store.use(context);
 await uploadPrices(page);await settled(page);assert.equal(store.rows.size,1);
 await notebookLink(page,'Tradeoff Lab');await page.getByRole('button',{name:'Save tradeoff finding'}).click();
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('54321');await page.getByRole('button',{name:'Apply study changes'}).click();
 await writeNotes(page,'Keep <b>this</b>');await page.getByLabel('Study name').fill('My real plan');assert.equal(await saveLine(page).innerText(),'Saving…');await settled(page);
 const [row]=store.rows.values();assert.deepEqual([row.name,row.content.notes,row.content.starting_value,row.content.findings.length],['My real plan','Keep <b>this</b>',54321,1]);
 assert.equal(store.count('POST'),1);assert.ok(store.calls.filter(call=>call.method==='PATCH').every(call=>!('prices' in call)),'prices are sent once');
 const before=store.calls.filter(call=>call.method!=='GET').length;
 for(let i=0;i<2;i++){
  await page.reload();await page.getByLabel('Research notes').waitFor();
  assert.equal(await page.getByLabel('Research notes').inputValue(),'Keep <b>this</b>');assert.equal(await page.getByLabel('Study name').inputValue(),'My real plan');
  await page.getByText('1 finding in this tab.',{exact:false}).waitFor();assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'54321');
 }
 await notebookLink(page,'Saved studies');await page.getByRole('button',{name:'Open My real plan'}).click();await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();
 await page.waitForTimeout(2300);assert.equal(store.calls.filter(call=>call.method!=='GET').length,before,'opening a study never saves it');
 // A second upload is a second study without the first one's findings, and removing or restoring a finding is a change worth saving.
 await uploadPrices(page,'other.csv',9);await settled(page);assert.equal(store.rows.size,2);await notebookLink(page,'Data & report');await page.getByText('0 findings in this tab.',{exact:false}).waitFor();assert.equal(store.rows.get(row.id).name,'My real plan');
 await notebookLink(page,'Saved studies');await page.getByRole('button',{name:'Open My real plan'}).click();await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();
 await notebookLink(page,'Risk Detective');await page.getByRole('button',{name:'Evidence notebook',exact:true}).click();
 await page.locator('#evidence-list summary').first().click();await page.getByRole('button',{name:'Remove this finding'}).click();await settled(page);assert.equal(store.rows.get(row.id).content.findings,undefined);
 await page.getByRole('button',{name:'Undo removal'}).click();await settled(page);assert.equal(store.rows.get(row.id).content.findings.length,1);
 assert.deepEqual(errors,[]);await context.close();
});
test('the sample saves only after an edit, as one practice copy that is never overwritten',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);
 await page.goto(base+'/#/understanding/overview');await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();await notebookLink(page,'Data & report');
 await page.waitForTimeout(2300);assert.deepEqual(store.calls.map(call=>call.method),['GET']);assert.equal(await saveLine(page).isVisible(),false);
 await writeNotes(page,'Practice');await settled(page);assert.deepEqual([...store.rows.keys()],[practiceCopy]);
 await page.reload();await page.getByLabel('Research notes').waitFor();assert.equal(await page.getByLabel('Research notes').inputValue(),'Practice');
 await mainSection(page,'portfolio');await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();
 // If the saved copy cannot be loaded, the fresh sample must not replace it.
 store.fail='network';await page.goto(base+'/#/understanding/data');await page.reload();await page.getByText('Your saved work could not be opened.',{exact:false}).waitFor();
 store.fail=null;await page.getByLabel('Research notes').fill('A fresh start');await page.getByRole('button',{name:'Open the newer one'}).waitFor();assert.equal(store.rows.get(practiceCopy).content.notes,'Practice');
 await context.close();
});
test('two tabs that change the same study never overwrite each other',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],store=savedStudies();await store.use(context);
 await uploadPrices(page);await writeNotes(page,'Start');await settled(page);const id=[...store.rows.keys()][0];
 const other=await context.newPage();for(const tab of [page,other])tab.on('pageerror',e=>errors.push(e.message));
 await other.goto(base+'/#/portfolio/data');await other.getByLabel('Research notes').waitFor();await other.getByLabel('Research notes').fill('Newer');await settled(other);
 await page.getByLabel('Research notes').fill('Mine');await saveProblem(page).getByText('changed on another tab or device',{exact:false}).waitFor();assert.equal(store.rows.get(id).content.notes,'Newer');
 // Typing on after the warning still belongs to this version.
 await page.getByLabel('Research notes').fill('Mine, longer');
 for(const width of [1280,360]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/save-clash-'+width+'.png'});}
 await page.setViewportSize({width:1280,height:800});
 await page.getByRole('button',{name:'Keep mine as a copy'}).click();await settled(page);assert.equal(store.rows.size,2);
 const copy=[...store.rows.values()].find(row=>row.id!==id);assert.equal(copy.content.notes,'Mine, longer');assert.match(copy.name,/\(my copy\)$/);assert.ok(copy.prices);assert.equal(store.rows.get(id).content.notes,'Newer');
 await page.waitForFunction(()=>/\(my copy\)$/.test(document.querySelector('#study-name')?.value));assert.equal(await saveProblem(page).isVisible(),false);
 // The other choice drops this version and shows the newer one.
 store.rows.get(id).version++;store.rows.get(id).content.notes='From the phone';await other.getByLabel('Research notes').fill('Lost');await other.getByRole('button',{name:'Open the newer one'}).click();
 await other.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();await notebookLink(other,'Data & report');assert.equal(await other.getByLabel('Research notes').inputValue(),'From the phone');
 await other.getByLabel('Research notes').fill('Carrying on');await settled(other);assert.equal(store.rows.get(id).content.notes,'Carrying on');
 store.rows.delete(id);await other.getByLabel('Research notes').fill('After a delete');await saveProblem(other).getByText('was deleted',{exact:false}).waitFor();await other.getByRole('button',{name:'Keep mine as a copy'}).click();await settled(other);assert.ok([...store.rows.values()].some(row=>row.content.notes==='After a delete'));
 assert.deepEqual(errors,[]);await context.close();
});
test('a lost connection, an expired session and a full account all keep the work open',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);
 await uploadPrices(page);await writeNotes(page,'One');await settled(page);const [row]=store.rows.values(),id=row.id;
 // The save arrives but its reply does not, and then more is typed.
 store.dropReply=true;await page.getByLabel('Research notes').fill('Two');await saveProblem(page).getByText('can’t reach your saved work',{exact:false}).waitFor();
 await page.getByLabel('Research notes').fill('Three');
 // The page also retries by itself after a few seconds, so on a slow computer the button may already be gone.
 await page.getByRole('button',{name:'Try again'}).click({timeout:3000}).catch(()=>{});await page.waitForFunction(()=>document.querySelector('.save-state').textContent==='Saved');
 assert.equal(store.rows.get(id).content.notes,'Three');assert.equal(store.rows.size,1);assert.equal(await saveProblem(page).isVisible(),false,'not mistaken for a clash');
 store.fail=[401,{code:'signed_out',error:'You are signed out.'}];await page.getByLabel('Research notes').fill('Four');const again=page.getByRole('link',{name:'Sign in again'});await again.waitFor();
 assert.equal(await again.getAttribute('target'),'_blank');assert.equal(await page.getByLabel('Research notes').inputValue(),'Four');
 // Signing out now would lose the change, so it asks first.
 let signedOut=0;await page.route('**/api/account',route=>{signedOut++;return route.fulfill({json:{}});});await openSidebar(page);await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByText('Your latest changes are not saved.',{exact:false}).waitFor();assert.equal(signedOut,0);
 store.fail=null;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await settled(page);assert.equal(store.rows.get(id).content.notes,'Four');
 store.fail=[422,{code:'item_limit',error:'You already have 20 saved studies. Delete one to make room.'}];await uploadPrices(page,'extra.csv');await saveProblem(page).getByText('20 saved studies',{exact:false}).waitFor();
 const file=page.waitForEvent('download');await page.getByRole('button',{name:'Download my version'}).click();const kept=JSON.parse(await readFile(await (await file).path(),'utf8'));assert.equal(kept.format,'portfolio-lab-workspace');assert.equal(kept.prices.columns[0],'AAA');
 store.fail=null;await page.getByRole('link',{name:'See saved studies'}).click();await page.getByRole('button',{name:/^Delete /}).first().click();await page.getByRole('button',{name:/^Delete for good/}).click();await page.getByText('Deleted “',{exact:false}).waitFor();
 await notebookLink(page,'Data & report');await settled(page);assert.equal(store.rows.size,1);assert.ok(!store.rows.has(id));
 await context.close();
});
test('work is sent straight away when the tab is hidden, and signing out waits for it',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);
 await uploadPrices(page);await writeNotes(page,'One');await settled(page);const [id]=store.rows.keys();
 await page.getByLabel('Research notes').fill('Hidden');const sent=page.waitForRequest(request=>request.method()==='PATCH',{timeout:1000});
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await sent;await settled(page);
 await page.route('**/api/account',route=>route.fulfill({json:{}}));await page.getByLabel('Research notes').fill('Last words');await openSidebar(page);await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();assert.equal(store.rows.get(id).content.notes,'Last words');
 await context.close();
});
test('a study that arrives late never replaces the one being worked on',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);
 await uploadPrices(page,'a.csv');await writeNotes(page,'Notes A');await page.getByLabel('Study name').fill('A');await settled(page);const [a]=store.rows.keys();
 await uploadPrices(page,'b.csv',5);await writeNotes(page,'Notes B');await page.getByLabel('Study name').fill('B');await settled(page);const b=[...store.rows.keys()].find(id=>id!==a);
 const hold=async id=>{let release,held=new Promise(resolve=>{release=resolve;});const wait=async route=>{await held;await route.fallback();};const match=url=>url.pathname==='/api/items'&&(!id||url.searchParams.get('id')===id);await context.route(match,wait);return ()=>{release();return context.unroute(match,wait);};};
 await notebookLink(page,'Saved studies');const open=page.getByRole('button',{name:'Open A',exact:true});await open.waitFor();let release=await hold(a);await open.click();
 await notebookLink(page,'Data & report');await page.getByLabel('Research notes').waitFor();await release();await page.waitForTimeout(300);await page.getByLabel('Research notes').fill('Notes B, more');await settled(page);
 assert.deepEqual([store.rows.get(a).content.notes,store.rows.get(b).content.notes],['Notes A','Notes B, more']);
 // Deleting the open study while leaving the page closes it there too, instead of leaving a dead copy on screen.
 await notebookLink(page,'Saved studies');await page.getByRole('button',{name:'Delete B',exact:true}).click();release=await hold();await page.getByRole('button',{name:'Delete for good B'}).click();
 await notebookLink(page,'Data & report');await page.getByLabel('Research notes').waitFor();await release();await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();assert.deepEqual([...store.rows.keys()],[a]);
 await context.close();
});
test('opening a study clears an earlier loading problem, and a copy of the sample never opens as the portfolio',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);
 await uploadPrices(page);await writeNotes(page,'Mine');await settled(page);const [row]=store.rows.values();
 store.fail='network';await page.goto(base+'/#/portfolio/saved');await page.reload();await saveProblem(page).getByText('Your saved work could not be opened.',{exact:false}).waitFor();
 store.fail=null;await page.locator('#saved-list').getByRole('button',{name:'Try again'}).click();await page.getByRole('button',{name:'Open '+row.name,exact:true}).click();await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();assert.equal(await saveProblem(page).isVisible(),false);
 row.content.source_label='Synthetic sample';await page.goto(base+'/#/portfolio/overview');await page.reload();await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();
 await context.close();
});
test('signing out always tries to save, even after an earlier warning',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);await page.route('**/api/account',route=>route.fulfill({json:{}}));
 await uploadPrices(page);await writeNotes(page,'One');await settled(page);const [id]=store.rows.keys(),out=page.getByRole('button',{name:'Sign out',exact:true});
 store.fail=[401,{code:'signed_out',error:'You are signed out.'}];await page.getByLabel('Research notes').fill('Two');await page.getByRole('link',{name:'Sign in again'}).waitFor();await openSidebar(page);await out.click();await page.getByText('Your latest changes are not saved.',{exact:false}).waitFor();
 store.fail=null;await page.getByRole('button',{name:'Try again'}).click();await settled(page);await page.getByLabel('Research notes').fill('Three');await out.click();
 await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();assert.equal(store.rows.get(id).content.notes,'Three');
 await context.close();
});
test('the saved studies page opens, renames and deletes, and explains an empty list or an outage',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],store=savedStudies();page.on('pageerror',e=>errors.push(e.message));await store.use(context);
 await page.goto(base+'/#/portfolio/saved');await page.getByRole('heading',{name:'Nothing saved yet'}).waitFor();
 await uploadPrices(page,'a.csv');await settled(page);await uploadPrices(page,'b.csv');await settled(page);const [first,second]=store.rows.values();first.name='<i>Old</i> plan';
 await notebookLink(page,'Saved studies');await page.getByRole('heading',{name:'<i>Old</i> plan',exact:true}).waitFor();assert.equal(await page.getByText('Open in this tab',{exact:false}).count(),1);
 await page.getByText('Uploaded CSV · a.csv · Saved',{exact:false}).waitFor();
 for(const width of [1280,360]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/saved-studies-'+width+'.png',fullPage:true});}
 await page.setViewportSize({width:1280,height:800});
 for(const [id,label,next] of [[first.id,'<i>Old</i> plan','Retirement'],[second.id,'My portfolio notebook','House deposit']]){
  await page.getByRole('button',{name:'Rename '+label,exact:true}).click();await page.getByLabel('New name').fill(next);await page.keyboard.press('Enter');await page.getByRole('heading',{name:next,exact:true}).waitFor();assert.equal(store.rows.get(id).name,next);
 }
 await page.getByRole('button',{name:'Delete House deposit',exact:true}).click();await page.getByText('It will also close in this tab.',{exact:false}).waitFor();await page.getByRole('button',{name:'Keep it'}).click();assert.equal(store.rows.size,2);
 await page.getByRole('button',{name:'Delete House deposit',exact:true}).click();await page.getByRole('button',{name:'Delete for good House deposit'}).click();await page.getByText('Deleted “House deposit”.').waitFor();assert.deepEqual([...store.rows.keys()],[first.id]);
 await notebookLink(page,'Risk overview');await page.getByRole('heading',{name:'Upload holdings to start your analysis'}).waitFor();
 store.fail='network';await notebookLink(page,'Saved studies');await page.getByText('can’t reach your saved work',{exact:false}).first().waitFor();store.fail=null;await page.getByRole('button',{name:'Try again'}).click();
 await page.getByRole('button',{name:'Open Retirement'}).click();await page.getByRole('heading',{name:'Risk overview',exact:true}).waitFor();assert.ok(await page.locator('#study-controls').isVisible());
 assert.deepEqual(errors,[]);await context.close();
});
// Safari’s engine reports a request that a refresh cancelled as a page error.
const cancelled=/due to access control checks/;
test('a story saves by itself, resumes after a refresh and never overwrites a newer copy',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],store=savedStudies();page.on('pageerror',e=>{if(!cancelled.test(e.message))errors.push(e.message);});await store.use(context);
 const begin=async tab=>{await tab.goto(base+'/#/story/stories');await tab.locator('[data-story=tuition]').click();await tab.getByLabel('Monthly savings ($)',{exact:false}).waitFor();};
 await begin(page);await page.waitForTimeout(2300);assert.equal(store.rows.size,0,'looking at a story saves nothing');
 await page.locator('[name=monthly]').fill('90');await settled(page);await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('heading',{name:'Chapter 2 · An unexpected event'}).waitFor();
 await page.locator('[name=revision][value=reduce]').check();await settled(page);const [row]=store.rows.values();assert.deepEqual([store.rows.size,row.kind,row.story_id,row.content.choices.plan.monthly],[1,'story','tuition',90]);
 const saves=store.count('PATCH');await page.goto(base+'/#/story/chapter');await page.reload();await page.getByRole('heading',{name:'Chapter 2 · An unexpected event'}).waitFor();assert.equal(await page.locator('[name=revision][value=reduce]').isChecked(),true);
 await page.waitForTimeout(2300);assert.equal(store.count('PATCH'),saves,'opening saves nothing');
 const other=await context.newPage();other.on('pageerror',e=>{if(!cancelled.test(e.message))errors.push(e.message);});await begin(other).catch(()=>{});
 await other.getByRole('heading',{name:'Chapter 2 · An unexpected event'}).waitFor();await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('button',{name:'Reveal the outcome'}).click();await page.getByLabel('What would you change',{exact:false}).fill('Start with a smaller goal.');await settled(page);
 await other.locator('[name=revision][value=keep]').check();await saveProblem(other).getByRole('button',{name:'Open the newer one'}).waitFor();assert.equal(row.id&&store.rows.get(row.id).content.reflection,'Start with a smaller goal.');assert.equal(await other.getByRole('button',{name:'Keep mine as a copy'}).count(),0);
 await other.getByRole('button',{name:'Open the newer one'}).click();await other.getByRole('heading',{name:'How the story ended'}).waitFor();assert.equal(await other.getByLabel('What would you change',{exact:false}).inputValue(),'Start with a smaller goal.');
 // Replaying replaces the one saved copy. The other choice keeps this tab's version.
 other.on('dialog',dialog=>dialog.accept());await other.getByRole('button',{name:'Replay this story'}).click();await other.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();await settled(other);assert.equal(store.rows.size,1);assert.deepEqual(store.rows.get(row.id).content.choices,{});
 await page.getByLabel('What would you change',{exact:false}).fill('Mine wins.');await page.getByRole('button',{name:'Keep mine instead'}).click();await settled(page);assert.equal(store.rows.get(row.id).content.reflection,'Mine wins.');assert.equal(store.rows.size,1);
 await notebookLink(page,'Story journal');await page.getByText('Stories save by themselves',{exact:false}).waitFor();assert.deepEqual(errors,[]);await context.close();
});
test('a game round is saved only on a click, keeps its first deadline and can be reopened from the list',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],store=savedStudies();page.on('pageerror',e=>{if(!cancelled.test(e.message))errors.push(e.message);});await store.use(context);
 const deal=()=>page.getByRole('button',{name:'Pick the remaining cards randomly'}).click(),plan=page.getByLabel('Your investment game plan');
 await page.goto(base+'/#/understanding/game');await deal();await plan.fill('A plan nobody asked to save');await page.waitForTimeout(2300);assert.equal(store.rows.size,0);
 await page.reload();await deal();await plan.fill('Draft kept on purpose, with a thesis for each company.');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Saved at',{exact:false}).waitFor();
 const [first]=store.rows.values(),started=first.content.started;assert.deepEqual([store.rows.size,first.kind],[1,'game']);assert.match(first.name,/^Round · /);assert.equal(await saveLine(page).textContent(),'');
 await plan.fill('Typed later and never saved');await page.waitForTimeout(2300);await page.reload();await plan.waitFor();assert.equal(await plan.inputValue(),'Draft kept on purpose, with a thesis for each company.');
 await page.getByRole('button',{name:'Lock plan for review'}).click();await page.getByRole('button',{name:'Save this round'}).click();await page.getByText('Saved at',{exact:false}).waitFor();
 assert.equal(store.rows.size,1);assert.equal(store.rows.get(first.id).content.started,started);assert.ok(store.rows.get(first.id).content.submitted_at);
 await page.reload();await page.getByText('Plan locked · within 15 minutes').waitFor();await page.getByRole('heading',{name:'Put your plan under pressure'}).waitFor();
 // A second round is its own copy. A failed save says so and can be tried again.
 await page.getByRole('button',{name:'Deal a new round'}).click();await deal();await plan.fill('Second round');store.fail='network';await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Not saved yet.',{exact:false}).waitFor();assert.equal(await saveProblem(page).isVisible(),true);
 store.fail=null;await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Saved at',{exact:false}).waitFor();assert.equal(store.rows.size,2);assert.equal(await saveProblem(page).isVisible(),false);
 // Renaming the open round keeps what was typed since, without saving it.
 await plan.fill('Second round, unsaved');await notebookLink(page,'Upload portfolio');await notebookLink(page,'Saved studies');const second=[...store.rows.values()].find(row=>row.id!==first.id);
 await page.getByRole('button',{name:'Rename '+second.name,exact:true}).click();await page.getByLabel('New name').fill('My second');await page.getByRole('button',{name:'Save name'}).click();await page.getByRole('button',{name:'Open My second',exact:true}).waitFor();assert.equal(store.rows.get(second.id).content.draft,'Second round');
 // Opening another round asks first, because this one holds unsaved work.
 let answer=false;const asked=[];page.on('dialog',dialog=>{asked.push(dialog.message());return answer?dialog.accept():dialog.dismiss();});
 const reopen=page.getByRole('button',{name:'Open '+first.name,exact:true});await reopen.click();await page.waitForTimeout(200);assert.equal(asked.length,1);assert.match(page.url(),/portfolio\/saved/);
 answer=true;await reopen.click();await page.getByText('Plan locked · within 15 minutes').waitFor();
 await page.goto(base+'/#/portfolio/saved');await page.screenshot({path:results+'/saved-rounds.png'});await page.getByRole('button',{name:'Delete '+first.name,exact:true}).click();await page.getByRole('button',{name:'Delete for good '+first.name}).click();await page.getByText('Deleted “',{exact:false}).waitFor();assert.deepEqual([...store.rows.keys()],[second.id]);
 await page.goto(base+'/#/understanding/game');await page.getByText('Pick three face-down cards · 0/3',{exact:false}).waitFor();
 assert.deepEqual(errors,[]);await context.close();
});
test('leaving asks first only when work would be lost, and never on sign-out',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies(),asked=[];await store.use(context);await context.route('**/api/account',route=>route.fulfill({json:{}}));
 page.on('dialog',dialog=>{asked.push(dialog.type());return dialog.accept();});const notes=page.getByLabel('Research notes'),open=async()=>{await page.goto(base+'/#/understanding/data');await notes.waitFor();};
 const count=()=>asked.length;
 await open();await notes.fill('One');await settled(page);await page.reload();await notes.waitFor();assert.equal(count(),0,'saved work never asks');
 await notes.fill('Two');await page.reload();await notes.waitFor();assert.equal(count(),0,'a small waiting save is sent on the way out');
 store.fail='network';await notes.fill('Three');await saveProblem(page).waitFor();await page.reload();await notes.waitFor();assert.deepEqual(asked,['beforeunload'],'a failed save asks');
 store.fail=null;await page.goto(base+'/#/understanding/game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();await page.getByLabel('Your investment game plan').fill('My plan');
 await page.reload();await page.getByRole('button',{name:'Pick the remaining cards randomly'}).waitFor();assert.equal(count(),2,'an unsaved round asks');
 await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();const other=await context.newPage();await other.goto(base+'/#/understanding/data');await openSidebar(other);await other.getByRole('button',{name:'Sign out',exact:true}).click();
 for(const tab of [page,other])await tab.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();assert.equal(count(),2,'signing out never asks');
 await context.close();
});

test('opening a saved round and leaving again never asks',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies(),asked=[];await store.use(context);page.on('dialog',dialog=>{asked.push(dialog.type());return dialog.accept();});
 await page.goto(base+'/#/understanding/game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();await page.getByLabel('Your investment game plan').fill('My plan has goals, evidence, shared risks and a reason to revise it.');
 await page.getByRole('button',{name:'Lock plan for review'}).click();await page.getByRole('button',{name:'Save this round'}).click();await page.getByText('Saved at',{exact:false}).waitFor();
 await page.goto(base+'/#/portfolio/saved');await page.reload();await page.getByRole('button',{name:/^Open Round/}).click();await page.locator('#practice-results table').waitFor();await page.reload();await page.locator('.page-head').waitFor();
 assert.deepEqual(asked,[]);await context.close();
});
test('only the eight agreed actions are reported, without any details, and a failure changes nothing',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],sent=[],store=savedStudies();page.on('pageerror',e=>{if(!cancelled.test(e.message))errors.push(e.message);});await store.use(context);
 await context.route('**/api/events',route=>{sent.push(route.request().postDataJSON());return sent.length%2?route.abort():route.fulfill({status:503,json:{}});});
 const actions=()=>sent.map(item=>item.action);
 await page.goto(base+'/#/understanding/data');await page.getByLabel('Research notes').fill('Sample');await settled(page);assert.deepEqual(actions(),['opened_understanding'],'the sample is not a new study');
 await uploadPrices(page,'secret-name.csv');await writeNotes(page,'Private words');await settled(page);await page.getByLabel('Research notes').fill('More');await settled(page);
 let file=page.waitForEvent('download');await page.locator('#save-report').click();await file;file=page.waitForEvent('download');await page.locator('#save-prices').click();await file;
 await mainSection(page,'story');await page.locator('[data-story=tuition]').click();await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('button',{name:'Reveal the outcome'}).click();await page.getByRole('heading',{name:'How the story ended'}).waitFor();
 await notebookLink(page,'Portfolio game');await page.getByRole('button',{name:'Pick the remaining cards randomly'}).click();const save=page.getByRole('button',{name:'Save draft',exact:true}),time=page.getByText('Saved at',{exact:false});await save.click();await time.waitFor();await page.getByLabel('Your investment game plan').fill('Changed');await save.click();await time.waitFor();
 assert.deepEqual(actions(),['opened_understanding','opened_portfolio','created_study','downloaded_report','opened_story','finished_story','saved_game']);
 for(const item of sent)assert.deepEqual(item,{owner:'test-customer',action:item.action},'nothing but the action is sent');
 assert.deepEqual(errors,[]);await context.close();
});
test('without accounts nothing about saving appears or runs',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),store=savedStudies();await store.use(context);await page.route('**/api/me',route=>route.fulfill({json:{accounts:false,ai:false,user:null}}));
 let usage=0;await page.route('**/api/events',route=>{usage++;return route.abort();});
 await uploadPrices(page);await writeNotes(page,'Only here');await page.waitForTimeout(2300);assert.equal(store.calls.length,0);assert.equal(usage,0);assert.equal(await page.locator('#save-bar').count(),0);assert.equal(await page.locator('#saved-link').isVisible(),false);
 await context.close();
});
test('stock research and paper trading share the selected ticker, show quote recency and reconcile live marks',async()=>{
 const context=await browser.newContext({viewport:{width:1365,height:900},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const epoch=1800000000;await page.clock.install({time:new Date(epoch*1000)});
 let price=100,closed=false,failed=false,requests=0;
 await page.route('**/api/stock?*',route=>{
  requests++;
  if(failed)return route.fulfill({status:502,json:{error:'Quote source unavailable.'}});
  const {searchParams}=new URL(route.request().url()),symbol=searchParams.get('symbol'),range=searchParams.get('range');
  return route.fulfill({json:{symbol,name:'Example Company',exchange:'Nasdaq',kind:'EQUITY',zone:'America/New_York',currency:'USD',
   price,time:epoch+Math.floor((price-100)/10),change:.025,previousClose:97.5,openTime:epoch-3600,closeTime:closed?epoch-1:epoch+3600,
   dayLow:96,dayHigh:123,yearLow:80,yearHigh:145,volume:450000,
   points:range==='1mo'?[[epoch-86400*20,89],[epoch-86400,95],[epoch,price]]:[[epoch-900,97],[epoch-300,99],[epoch,price]]}});
 });
 await page.route('**/api/stock-financials?*',route=>route.fulfill({json:{cik:'0000001234',financials:{
  revenue:{unit:'USD',value:1200000000,end:'2026-09-30'},income:{unit:'USD',value:98000000,end:'2026-09-30'}
 }}}));
 await page.goto(base+'/#/portfolio/import');await page.locator('#holdings-file').waitFor();
 await notebookLink(page,'Stress scenarios');await page.locator('#page').getByRole('link',{name:'Stock research',exact:true}).click();await page.getByRole('heading',{name:'Stock research',exact:true}).waitFor();
 assert.equal(requests,0);
 await page.getByLabel('Ticker symbol').fill('abc');await page.getByRole('button',{name:'Look up stock'}).click();
 await page.getByRole('heading',{name:'Example Company'}).waitFor();await page.getByText('Annual revenue · 2026-09-30',{exact:true}).waitFor();
 assert.match(await page.locator('#stock-quote').innerText(),/Regular session open.*Quote as of.*Yahoo Finance/s);
 const chartRequest=page.waitForResponse(r=>r.url().includes('range=1mo'));
 await page.getByLabel('Chart range').selectOption('1mo');await chartRequest;
 await page.getByText(/Daily prices · USD/).waitFor();await page.screenshot({path:results+'/stock-research.png'});
 await page.getByRole('link',{name:'Practice trading this stock'}).click();await page.getByRole('heading',{name:'Practice account'}).waitFor();
 assert.equal(await page.getByLabel('Ticker symbol').inputValue(),'ABC');
 await page.getByLabel('Shares',{exact:true}).fill('10');await page.getByRole('button',{name:'Place practice order'}).click();
 await page.getByText(/Bought 10 ABC at \$100.00/).waitFor();
 price=120;await page.clock.fastForward(31000);
 await page.waitForFunction(()=>document.querySelector('#stock-balance').textContent.includes('+$200.00'));
 await page.getByLabel('Side',{exact:true}).selectOption('sell');await page.getByLabel('Shares',{exact:true}).fill('4');
 await page.getByRole('button',{name:'Place practice order'}).click();await page.getByText(/Sold 4 ABC at \$120.00/).waitFor();
 const totals=page.locator('#stock-balance');
 for(const [label,value] of [['Total gain / loss','+$200.00'],['Realized gain / loss','+$80.00'],['Unrealized gain / loss','+$120.00']]){
  assert.equal(await totals.locator('.metric').filter({has:page.getByText(label,{exact:true})}).locator('strong').innerText(),value);
 }
 failed=true;await page.getByRole('button',{name:'Refresh quotes'}).click();await page.getByText(/Showing the last available quote/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Place practice order'}).isDisabled(),true);
 assert.match(await totals.innerText(),/\+\$200.00/);
 failed=false;closed=true;await page.getByRole('button',{name:'Refresh quotes'}).click();await page.getByText(/Regular session closed · Quote as of/).waitFor();
 assert.equal(await page.getByRole('button',{name:'Place practice order'}).isDisabled(),true);
 await notebookLink(page,'Upload holdings');await page.locator('#holdings-file').waitFor();
 const before=requests;await page.clock.fastForward(31000);assert.equal(requests,before);
 await notebookLink(page,'Paper trading');await page.getByRole('heading',{name:'Practice account'}).waitFor();assert.match(await totals.innerText(),/\+\$200.00/);
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Light mode',exact:true}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:results+'/paper-trading-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);await context.close();
});

test('dedicated sign-in keeps the requested workspace and handles retries and accounts-off builds',async()=>{
 const context=await browser.newContext({viewport:{width:360,height:800}}),page=await context.newPage(),sent=[];
 let accounts=true,user=null,fail=true;
 await page.route('**/api/me',route=>route.fulfill({json:{accounts,ai:false,user}}));
 await page.route('**/api/items?*',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/events',route=>route.fulfill({status:204}));
 await page.route('**/api/auth-start',route=>{
  sent.push(route.request().postDataJSON());
  if(fail)return route.fulfill({status:503,json:{error:'Try Google again in a minute.'}});
  user={id:'tester',name:'Test account',email:'test@example.com'};
  return route.fulfill({json:{url:base+'/?test-oauth=complete#/portfolio/import'}});
 });
 await page.goto(base);
 await page.getByRole('link',{name:'Enter the lab →',exact:true}).click();
 await page.waitForURL(/#\/sign-in\?next=understanding%2Foverview$/);
 await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();
 await page.getByText(/Use Google to create an account or return/).waitFor();
 assert.equal(await page.locator('#study-form').count(),0);
 await page.goto(base+'/?signin=cancelled#/portfolio/import');
 await page.waitForURL(/#\/sign-in\?next=portfolio%2Fimport$/);
 await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();
 await page.getByText('Sign-in was cancelled. You can try again.').waitFor();
 assert.equal(await page.locator('.main-sections').isVisible(),false);
 assert.equal(await page.locator('#research-sidebar').isVisible(),false);
 assert.equal(await page.locator('#page h1').evaluate(heading=>heading===document.activeElement),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:results+'/sign-in-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Light mode',exact:true}).click();
 assert.equal(await page.locator('body').evaluate(body=>body.classList.contains('theme-light')),true);
 await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
 assert.deepEqual(sent,[],'choosing Google opens the age check before sending a request');
 await page.locator('#sign-in select[name=month]').selectOption('1');
 await page.locator('#sign-in select[name=year]').selectOption('1990');
 const submit=page.getByRole('button',{name:'Continue to Google',exact:true});
 await submit.click();await page.getByText('Try Google again in a minute.').waitFor();
 assert.equal(await submit.isEnabled(),true);
 fail=false;await submit.click();
 await page.waitForURL(/#\/portfolio\/import$/);await page.locator('#holdings-file').waitFor();
 assert.deepEqual(sent,Array(2).fill({month:1,year:1990,provider:'google',section:'portfolio',route:'import'}));
 await page.goto(base+'/#/sign-in?next=https%3A%2F%2Foutside.invalid');
 await page.waitForURL(/#\/understanding\/overview$/);
 await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 accounts=false;user=null;
 await page.goto(base+'/#/');await page.reload();await page.goto(base+'/#/sign-in');
 await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();
 assert.equal(await page.locator('#sign-in').isVisible(),false);
 await context.close();
});
test('email sign-in: a code sets the password, a bot check guards it, and Google users never load it',async()=>{
 const context=await browser.newContext(),page=await context.newPage(),errors=[],sent=[],outside=[];page.on('pageerror',e=>errors.push(e.message));
 let user=null,answer={status:429,json:{error:'Too many tries. Wait a minute, then try again.'}},script='window.drawn=0;window.turnstile={render(box,options){drawn++;box.textContent="";setTimeout(()=>options.callback(options.sitekey+"-"+drawn));}};';
 await page.route('**/api/me',route=>route.fulfill({json:{accounts:true,ai:false,user,emailKey:'site-key'}}));await page.route('**/api/items?*',route=>route.fulfill({json:{items:[]}}));await page.route('**/api/events',route=>route.fulfill({status:204}));
 await page.route('https://challenges.cloudflare.com/**',route=>{outside.push(route.request().url());return script?route.fulfill({contentType:'text/javascript',body:script}):route.abort();});
 await page.route('**/api/auth-email',route=>{sent.push(route.request().postDataJSON());return route.fulfill(answer);});
 const open=async()=>{await page.goto(base+'/#/portfolio/import');await page.getByRole('heading',{name:'Or use your email'}).waitFor();};
 const age=async()=>{await page.getByRole('combobox',{name:'Month'}).selectOption('5');await page.getByRole('combobox',{name:'Year'}).selectOption('1990');};
 await open();const email=page.getByLabel('Email',{exact:true}),code=page.getByRole('button',{name:'Email me a code'}),status=page.locator('#email-status');
 await email.fill('ada@example.com');await code.click();assert.deepEqual(sent,[],'the age question comes first');assert.equal(await page.getByRole('combobox',{name:'Month'}).evaluate(field=>field===document.activeElement),true);assert.deepEqual(outside,[]);
 const good=script;script='';await age();await code.click();await status.getByText(/bot check couldn’t finish/).waitFor();assert.deepEqual(sent,[]);assert.equal(await code.isEnabled(),true);script=good;
 await code.click();await status.getByText(/Too many tries/).waitFor();assert.deepEqual(sent.pop(),{step:'code',email:'ada@example.com',month:5,year:1990,captchaToken:'site-key-1'});
 for(const width of [1280,360]){await page.setViewportSize({width,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:results+'/email-sign-in-'+width+'.png',fullPage:true});}
 answer={json:{sent:true}};await code.click();await status.getByText(/sent a code to ada@example.com/).waitFor();assert.equal(sent.pop().captchaToken,'site-key-2','each request has a new check');
 assert.equal(await page.getByLabel('8-digit code').evaluate(el=>el===document.activeElement),true);assert.equal(await page.getByRole('button',{name:'Sign in with email'}).isVisible(),false);
 await page.screenshot({path:results+'/email-code-360.png',fullPage:true});
 const save=page.getByRole('button',{name:'Save password and sign in'}),chosen=page.getByLabel(/Choose a password/);
 await page.getByLabel('8-digit code').fill('1234 5678');await chosen.fill('short');await save.click();assert.deepEqual(sent,[]);
 answer={status:400,json:{error:'That code is wrong or has expired.'}};await chosen.fill('correct horse battery');await save.click();await status.getByText(/wrong or has expired/).waitFor();
 assert.deepEqual(sent.pop(),{step:'finish',email:'ada@example.com',password:'correct horse battery',code:'12345678'});
 answer={json:{signedIn:true}};user={id:'a',name:'',email:'ada@example.com'};await save.click();await page.locator('#holdings-file').waitFor();assert.ok(page.url().endsWith('/#/portfolio/import'));sent.length=0;
 user=null;await page.reload();await open();await page.getByRole('button',{name:'Continue with Google',exact:true}).click();await age();await email.fill('ada@example.com');await page.getByLabel('Password',{exact:true}).fill('correct horse battery');user={id:'a',name:'',email:'ada@example.com'};
 await page.getByLabel('Password',{exact:true}).press('Enter');await page.locator('#holdings-file').waitFor();assert.deepEqual(sent,[{step:'password',email:'ada@example.com',password:'correct horse battery',month:5,year:1990,captchaToken:'site-key-1'}]);
 assert.deepEqual(errors,[]);await context.close();
});

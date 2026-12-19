import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from '@playwright/test';
test('public release loads anonymously without browser Python',async()=>{
 const config=JSON.parse(await readFile('web/live-check.json','utf8')),origin=new URL(config.url).origin;
 const local=JSON.parse(await readFile('dist/performance-manifest.json','utf8'));
 const expected=config.revision||local.revision;
 const manifestURL=new URL('/performance-manifest.json',config.url);
 let deployed;
 const deadline=Date.now()+120000;
 while(Date.now()<deadline){
  try{
   const manifestResponse=await fetch(manifestURL,{cache:'no-store',signal:AbortSignal.timeout(5000)});
   if(manifestResponse.ok)deployed=(await manifestResponse.json()).revision;
  }catch{}
  if(deployed===expected)break;
  await delay(3000);
 }
 assert.equal(deployed,expected,'The public address did not move to this release.');
 const response=await fetch(config.url),html=await response.text();
 console.log('Anonymous HTTP check: '+JSON.stringify({status:response.status,redirected:response.redirected,hostname:new URL(response.url).hostname,native:html.includes('id="stock-void"'),title:html.match(/<title[^>]*>([^<]*)/i)?.[1],stlite:html.includes('@stlite/browser'),contentType:response.headers.get('content-type'),cache:response.headers.get('x-vercel-cache'),bytes:html.length,snippet:html.slice(0,240)}));
 assert.equal(response.status,200);
 const browser=await chromium.launch({headless:true}),context=await browser.newContext(),page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto(config.url,{waitUntil:'networkidle'});console.log('Anonymous browser document: '+JSON.stringify({title:await page.title(),url:page.url(),native:(await page.content()).includes('id="stock-void"'),text:(await page.locator('body').innerText()).slice(0,300)}));await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();const manifestResponse=await page.request.get(manifestURL.href);const manifest=await manifestResponse.json();assert.equal(manifest.revision,expected);
 const paints=await page.evaluate(()=>Object.fromEntries(performance.getEntriesByType('paint').map(p=>[p.name,p.startTime])));
 const openingFrame=await page.locator('#stock-void').evaluate(el=>el.toDataURL());
 await page.waitForFunction(frame=>document.querySelector('#stock-void').toDataURL()!==frame,openingFrame);
 await page.getByRole('button',{name:'Pause scene motion',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Resume scene motion',exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#stock-void').count(),1);
 const homeRequests=[...requests],start=Date.now();await page.getByRole('link',{name:'Enter the lab →'}).first().click();await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 const notebookOpenMs=Date.now()-start;assert.equal(await page.getByRole('heading',{name:'A newer version is available',exact:true}).count(),0);
 assert.equal(await page.locator('#main #study-form').count(),0);assert.equal(await page.locator('#research-sidebar #study-form').count(),1);await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await page.locator('.analyst-note').waitFor();assert.match(await page.locator('.metric strong').first().innerText(),/^\$/);
 const plot=page.locator('.interactive-chart').first();await plot.getByRole('button',{name:/Inspect chart values/}).click();await plot.getByRole('slider').press('Home');assert.match(await plot.locator('.chart-readout').innerText(),/Your portfolio/);await plot.getByRole('slider').press('Escape');
 const ending=await page.locator('.metric strong').first().innerText();
 await page.getByLabel('Starting value',{exact:true}).fill('12000');assert.equal(await page.locator('#study-pending').isVisible(),true);
 await page.getByRole('link',{name:'Risk & allocation',exact:true}).click();await page.getByRole('heading',{name:'Observed correlations',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'12000');
 await page.getByRole('button',{name:'Reset unapplied edits',exact:true}).click();
 await page.getByRole('link',{name:'Overview',exact:true}).click();await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).waitFor();
 assert.equal(await page.locator('.metric strong').first().innerText(),ending);
 await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).click();await page.getByRole('button',{name:'Download pinned comparison',exact:true}).waitFor();
 await page.getByRole('button',{name:'Clear pinned comparison',exact:true}).click();
 await page.getByRole('link',{name:'Bring a portfolio',exact:true}).click();await page.getByLabel('Or paste CSV').fill('Symbol;Value\nSPY;6000\nSPY;2000\nIEF;2000');
 await page.getByRole('button',{name:'Preview pasted holdings',exact:true}).click();await page.locator('#review-summary').getByRole('heading',{name:'Ready to apply · 2 assets',exact:true}).waitFor();
 assert.match(await page.locator('#review-summary').innerText(),/1 repeated-symbol rows combined/);


 await page.getByRole('link',{name:'Time Machine',exact:true}).click();
 await page.getByLabel('Jump to date').waitFor();
 await page.getByLabel('Discovery note').fill('Temporary public browser check note.');
 await page.getByRole('link',{name:'Data & report',exact:true}).click();
 await page.getByRole('link',{name:'Time Machine',exact:true}).click();
 assert.equal(await page.getByLabel('Discovery note').inputValue(),'Temporary public browser check note.');
 await page.getByRole('link',{name:'Data & report',exact:true}).click();await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Data checks',exact:true}).waitFor();
 const downloadingReport=page.waitForEvent('download');await page.getByRole('button',{name:'Offline HTML report',exact:true}).click();const reportHTML=await readFile(await (await downloadingReport).path(),'utf8');assert.ok(reportHTML.includes('Results at a glance'));assert.ok(!reportHTML.includes('<script'));
 await page.getByRole('link',{name:'Time Machine',exact:true}).click();await page.getByLabel('Discovery note').waitFor();

 await page.getByRole('button',{name:'Deepest drawdown',exact:true}).click();
 await page.getByRole('button',{name:'Download both timelines',exact:true}).waitFor();

 assert.ok(!requests.some(url=>/stlite|pyodide|\.wasm|\.whl|cdn.jsdelivr|notebook\.json/.test(url)));assert.ok(requests.every(url=>url.startsWith(origin)),'Normal navigation must not require third-party frontend downloads.');
 const api=await page.request.get(new URL('/api/coach',config.url).href);assert.equal(api.status(),200);const status=await api.json();assert.equal(typeof status.enabled,'boolean');
 await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/live-workspace.png',fullPage:true});
 const report={url:config.url,revision:manifest.revision,firstContentfulPaintMs:Math.round(paints['first-contentful-paint']),notebookOpenMs,homepageRequests:homeRequests.length,allNavigationRequests:requests.length,aiConfigured:status.enabled,notes:'One fresh desktop Chromium session from the test host; not a promise for every network or device.'};
 await writeFile('test-results/live-performance.json',JSON.stringify(report,null,2));console.log('Live browser result: '+JSON.stringify(report));assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});

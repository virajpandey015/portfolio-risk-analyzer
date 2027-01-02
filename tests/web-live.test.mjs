import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from '@playwright/test';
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
 console.log('Anonymous HTTP check: '+JSON.stringify({status:response.status,redirected:response.redirected,hostname:new URL(response.url).hostname,native:html.includes('lp-candles'),title:html.match(/<title[^>]*>([^<]*)/i)?.[1],stlite:html.includes('@stlite/browser'),contentType:response.headers.get('content-type'),cache:response.headers.get('x-vercel-cache'),bytes:html.length,snippet:html.slice(0,240)}));
 assert.equal(response.status,200);
 const browser=await chromium.launch({headless:true}),context=await browser.newContext(),page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto(config.url,{waitUntil:'networkidle'});console.log('Anonymous browser document: '+JSON.stringify({title:await page.title(),url:page.url(),native:(await page.content()).includes('lp-candles'),text:(await page.locator('body').innerText()).slice(0,300)}));await page.getByRole('heading',{name:'Know how your portfolio really behaves.'}).waitFor();const manifestResponse=await page.request.get(manifestURL.href);const manifest=await manifestResponse.json();assert.equal(manifest.revision,expected);
 const paints=await page.evaluate(()=>Object.fromEntries(performance.getEntriesByType('paint').map(p=>[p.name,p.startTime])));
 await page.getByRole('button',{name:'Pause scene motion',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Resume scene motion',exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#home.scene-paused').count(),1);
 // With accounts on, a visitor meets the sign-in page. With accounts off, or after a rollback, the full walk below runs.
 const me=await (await page.request.get(new URL('/api/me',config.url).href)).json();
 if(me.accounts){
  assert.equal(me.user,null);assert.ok(!html.includes('no account'),'the wording and the switch must match');
  await page.getByRole('link',{name:'Enter the lab →'}).first().click();await page.getByRole('heading',{name:'Sign in or create an account',exact:true}).waitFor();assert.equal(await page.locator('#study-form').count(),0);
  assert.equal(await page.getByRole('combobox',{name:'Month',exact:true}).isVisible(),false);
  await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
  await page.getByRole('combobox',{name:'Month',exact:true}).waitFor();
  const privacy=await page.request.get(new URL('/privacy/',config.url).href);assert.equal(privacy.status(),200);assert.ok(!(await privacy.text()).includes('TO FILL'),'the privacy policy is finished');
  assert.equal((await page.request.get(new URL('/api/items?owner=x',config.url).href)).status(),401,'saved work needs a sign-in');
  assert.ok(requests.every(url=>url.startsWith(origin)));assert.deepEqual(errors,[]);return;
 }
 const homeRequests=[...requests],start=Date.now();await page.getByRole('link',{name:'Enter the lab →'}).first().click();await page.getByRole('heading',{name:'Portfolio value vs. Equal weight'}).waitFor();
 const notebookOpenMs=Date.now()-start;assert.equal(await page.getByRole('heading',{name:'A newer version is available',exact:true}).count(),0);
 assert.equal(await page.locator('#main #study-form').count(),0);assert.equal(await page.locator('#research-sidebar #study-form').count(),1);await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await page.locator('.analyst-note').waitFor();assert.match(await page.locator('.metric strong').first().innerText(),/^\$/);
 const plot=page.locator('.interactive-chart').first();await plot.getByRole('button',{name:/Inspect chart values/}).click();await plot.getByRole('slider').press('Home');assert.match(await plot.locator('.chart-readout').innerText(),/Your portfolio/);await plot.getByRole('slider').press('Escape');
 const ending=await page.locator('.metric strong').first().innerText();
 await openDetails(page,'#study-settings');await page.getByLabel('Starting value',{exact:true}).fill('12000');assert.equal(await page.locator('#study-pending').isVisible(),true);
 await notebookLink(page,'Risk & allocation');await page.getByRole('heading',{name:'Observed correlations',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Starting value',{exact:true}).inputValue(),'12000');
 await openDetails(page,'#study-settings');await page.getByRole('button',{name:'Reset unapplied edits',exact:true}).click();
 await notebookLink(page,'Risk overview');await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).waitFor();
 assert.equal(await page.locator('.metric strong').first().innerText(),ending);
 await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Pin this allocation for comparison',exact:true}).click();await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Download pinned comparison',exact:true}).waitFor();
 await openDetails(page,'#overview-advanced');await page.getByRole('button',{name:'Clear pinned comparison',exact:true}).click();
 await notebookLink(page,'Upload portfolio');await openDetails(page,'#holdings-source-picker');await page.getByLabel('Paste holdings table').fill('Symbol;Value\nSPY;6000\nSPY;2000\nIEF;2000');
 await page.getByRole('button',{name:'Review pasted holdings',exact:true}).click();await page.locator('#review-summary').getByRole('heading',{name:'Ready to apply · 2 assets',exact:true}).waitFor();
 assert.match(await page.locator('#review-summary').innerText(),/1 repeated-symbol rows combined/);
 assert.equal(await page.locator('[data-section-nav=understanding]').isVisible(),false);assert.equal(await page.locator('#section-portfolio').getAttribute('aria-current'),'true');
 await page.locator('#common-currency').check();await openDetails(page,'#own-price-history');
 const sample=JSON.parse(await readFile('dist/assets/'+local.assets['demo.json'].file,'utf8'));
 const priceTable='Date,SPY,IEF\n'+sample.dates.map((day,i)=>day+','+sample.values[i][0]+','+sample.values[i][2]).join('\n');
 await page.getByLabel('Daily prices for reviewed holdings').setInputFiles({name:'public-test-prices.csv',mimeType:'text/csv',buffer:Buffer.from(priceTable)});
 await page.locator('#own-prices-status').getByText(/Ready to analyze/).waitFor();await page.getByRole('button',{name:'Analyze with supplied prices'}).click();
 await page.getByRole('heading',{name:'Portfolio risk snapshot'}).waitFor();assert.match(await page.locator('.source').innerText(),/user-supplied daily prices/);assert.match(await page.locator('.risk-intro').innerText(),/2 holdings/);
 await page.getByLabel('Market decline').fill('25');assert.equal(await page.locator('#shock-loss').innerText(),'−25.0%');



 await notebookLink(page,'Time Machine');
 await page.getByLabel('Jump to date').waitFor();
 await page.getByLabel('Discovery note').fill('Temporary public browser check note.');
 await notebookLink(page,'Data & report');
 await notebookLink(page,'Time Machine');
 assert.equal(await page.getByLabel('Discovery note').inputValue(),'Temporary public browser check note.');
 await notebookLink(page,'Data & report');await page.getByRole('heading',{name:'Keep the research inputs',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Data checks',exact:true}).waitFor();
 const downloadingReport=page.waitForEvent('download');await page.getByRole('button',{name:'Offline HTML report',exact:true}).click();const reportHTML=await readFile(await (await downloadingReport).path(),'utf8');assert.ok(reportHTML.includes('Results at a glance'));assert.ok(!reportHTML.includes('<script'));
 await notebookLink(page,'Time Machine');await page.getByLabel('Discovery note').waitFor();

 await page.getByRole('button',{name:'Deepest drawdown',exact:true}).click();
 await page.getByRole('button',{name:'Download both timelines',exact:true}).waitFor();
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();assert.match(await page.locator('.source').innerText(),/Synthetic demo/);
 await mainSection(page,'portfolio');await page.getByRole('heading',{name:'Time Machine',exact:true}).waitFor();assert.match(await page.locator('.source').innerText(),/user-supplied daily prices/);
 assert.equal(await page.getByRole('navigation',{name:'Main sections',exact:true}).getByRole('link').count(),3);
 await mainSection(page,'story');await page.getByRole('heading',{name:'Every goal has a story.'}).waitFor();assert.equal(await page.locator('.story-card').count(),6);
 assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor),await page.locator('#home').evaluate(el=>getComputedStyle(el).backgroundColor));assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el,'::after').animationPlayState),'paused');assert.equal(await page.getByRole('button',{name:'Resume scene motion',exact:true}).getAttribute('aria-pressed'),'true');
 await page.locator('[data-story=tuition]').click();await page.getByRole('heading',{name:'Chapter 1 · Make a plan'}).waitFor();await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('heading',{name:'Chapter 2 · An unexpected event'}).waitFor();await page.getByRole('button',{name:'Continue to next chapter'}).click();await page.getByRole('heading',{name:'Chapter 3 · The final stretch'}).waitFor();await page.getByRole('button',{name:'Reveal the outcome'}).click();await page.getByRole('heading',{name:'How the story ended'}).waitFor();assert.match(await page.locator('.story-result-stats').innerText(),/\$3,560\.00/);
 await mainSection(page,'portfolio');await page.getByRole('heading',{name:'Time Machine',exact:true}).waitFor();assert.match(await page.locator('.source').innerText(),/user-supplied daily prices/);


 const darkColor=await page.locator('#home').evaluate(el=>getComputedStyle(el).backgroundColor);assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor),darkColor);
 await page.getByRole('button',{name:'Light mode',exact:true}).click();assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(243, 238, 226)');
 await mainSection(page,'understanding');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(243, 238, 226)');
 await page.getByRole('button',{name:'Dark mode',exact:true}).click();assert.equal(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor),darkColor);
 const shortcuts=page.getByRole('navigation',{name:'Stock tools',exact:true});
 for(const name of ['Stock research','Paper trading']){
  await page.locator('#app .wordmark').click();
  await shortcuts.getByRole('link',{name,exact:true}).click();
  await page.getByRole('heading',{name,exact:true}).waitFor();
  await page.getByLabel('Ticker symbol').waitFor();
 }
 assert.ok(!requests.some(url=>new URL(url).pathname==='/api/stock'),'Opening stock tools waits for a ticker before fetching a quote.');
 assert.ok(!requests.some(url=>/stlite|pyodide|\.wasm|\.whl|cdn.jsdelivr|notebook\.json/.test(url)));assert.ok(requests.every(url=>url.startsWith(origin)),'Normal navigation must not require third-party frontend downloads.');
 const api=await page.request.get(new URL('/api/coach',config.url).href);assert.equal(api.status(),200);const status=await api.json();assert.equal(typeof status.enabled,'boolean');
 await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/live-workspace.png',fullPage:true});
 const report={url:config.url,revision:manifest.revision,firstContentfulPaintMs:Math.round(paints['first-contentful-paint']),notebookOpenMs,homepageRequests:homeRequests.length,allNavigationRequests:requests.length,aiConfigured:status.enabled,notes:'One fresh desktop Chromium session from the test host; not a promise for every network or device.'};
 await writeFile('test-results/live-performance.json',JSON.stringify(report,null,2));console.log('Live browser result: '+JSON.stringify(report));assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});

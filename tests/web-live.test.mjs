import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
test('public release loads anonymously without browser Python',async()=>{
 const config=JSON.parse(await readFile('web/live-check.json','utf8')),origin=new URL(config.url).origin;
 const response=await fetch(config.url),html=await response.text();
 console.log('Anonymous HTTP check: '+JSON.stringify({status:response.status,redirected:response.redirected,hostname:new URL(response.url).hostname,native:html.includes('A little clarity.')}));
 assert.equal(response.status,200);assert.ok(html.includes('A little clarity.'),'Public URL must serve the native page without a Vercel sign-in.');
 const manifestResponse=await fetch(new URL('/performance-manifest.json',config.url)),manifest=await manifestResponse.json();assert.equal(manifest.revision,config.revision);
 const browser=await chromium.launch({headless:true}),context=await browser.newContext(),page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto(config.url,{waitUntil:'networkidle'});await page.getByRole('heading',{name:'A little clarity. A better question.'}).waitFor();
 const paints=await page.evaluate(()=>Object.fromEntries(performance.getEntriesByType('paint').map(p=>[p.name,p.startTime])));
 const homeRequests=[...requests],start=Date.now();await page.getByRole('link',{name:'Open your notebook →'}).click();await page.getByRole('heading',{name:'What happened to your starting pot?'}).waitFor();
 const notebookOpenMs=Date.now()-start;
 assert.ok(!requests.some(url=>/stlite|pyodide|\.wasm|\.whl|cdn.jsdelivr|notebook\.json/.test(url)));assert.ok(requests.every(url=>url.startsWith(origin)),'Normal navigation must not require third-party frontend downloads.');
 const api=await page.request.get(new URL('/api/coach',config.url).href);assert.equal(api.status(),200);const status=await api.json();assert.equal(typeof status.enabled,'boolean');
 await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/live-workspace.png',fullPage:true});
 const report={url:config.url,revision:config.revision,firstContentfulPaintMs:Math.round(paints['first-contentful-paint']),notebookOpenMs,homepageRequests:homeRequests.length,allNavigationRequests:requests.length,aiConfigured:status.enabled,notes:'One fresh desktop Chromium session from a GitHub runner; not a promise for every network or device.'};
 await writeFile('test-results/live-performance.json',JSON.stringify(report,null,2));console.log('Live browser result: '+JSON.stringify(report));assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});

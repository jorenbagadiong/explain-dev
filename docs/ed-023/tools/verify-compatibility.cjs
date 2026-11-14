/* eslint-disable @typescript-eslint/no-require-imports */
const fs=require('node:fs'),pw=require(process.env.PLAYWRIGHT_CORE||'/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core');
const engine=process.env.ENGINE||'chromium',base=process.env.BASE||'http://localhost:3118',build=JSON.parse(fs.readFileSync('.next/required-server-files.json','utf8')).config.env.NEXT_PUBLIC_LAB_BUILD_ID;
const out=`docs/ed-023/${engine}`;fs.mkdirSync(out,{recursive:true});const report={checks:[],errors:[]};const check=(name,passed,evidence)=>{report.checks.push({name,passed:!!passed,evidence});if(!passed)console.log('FAIL',name,JSON.stringify(evidence))};
const script=(scenario)=>`
const scenario=${JSON.stringify(scenario)},buildId=${JSON.stringify(build)},origin=${JSON.stringify(new URL(base).origin)};
const audit=(phase,source=false)=>parent.postMessage({ed23Audit:true,phase,source},origin);
const hello={channel:'explain-dev-lab',version:5,type:'hello',buildId};
if(scenario==='older')hello.version=4;if(scenario==='newer')hello.version=6;if(scenario==='missing-version')delete hello.version;if(scenario==='malformed-version')hello.version='5';
if(scenario==='missing-build')delete hello.buildId;if(scenario==='malformed-build')hello.buildId='invalid';if(scenario==='different-build')hello.buildId='f'.repeat(64);
addEventListener('message',event=>{if(event.source!==parent||event.origin!==origin||event.data?.type!=='probe')return;const probe=event.data,port=event.ports[0];audit('probe',!!probe.file);
if(scenario==='reload'){location.reload();return}
const ready={...probe,type:'ready'};port.onmessage=({data})=>{if(data.type!=='init')return;audit('init',typeof data.file?.code==='string');port.postMessage({channel:probe.channel,version:5,session:probe.session,runId:probe.runId,type:'rendered'});setInterval(()=>port.postMessage({channel:probe.channel,version:5,session:probe.session,runId:probe.runId,type:'heartbeat'}),500)};
if(scenario==='stale-ready')port.postMessage({...ready,session:'00000000-0000-4000-8000-000000000000'});
if(scenario==='future-run')port.postMessage({...ready,runId:probe.runId+1});
if(scenario==='window-ready')parent.postMessage(ready,origin);
if(scenario==='wrong-ready-build'){port.postMessage({...ready,buildId:'f'.repeat(64)});return}
setTimeout(()=>{audit('ready');port.postMessage(ready)},['delayed','stale-ready','future-run','window-ready'].includes(scenario)?800:0);
});parent.postMessage(hello,origin);if(scenario==='duplicate-hello')parent.postMessage(hello,origin);`;
(async()=>{const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||'/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'}:{});report.browser=browser.version();
try{for(const scenario of ['match','older','newer','missing-version','malformed-version','missing-build','malformed-build','different-build','delayed','stale-ready','future-run','window-ready','duplicate-hello','reload','wrong-ready-build']){
const ctx=await browser.newContext({viewport:{width:1440,height:900}});await ctx.addInitScript(()=>{window.__ed23Trace=[];addEventListener('message',event=>{if(event.data?.ed23Audit)window.__ed23Trace.push(event.data)})});const page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));await page.route('**/runtime*.js',route=>route.fulfill({contentType:'application/javascript',body:script(scenario)}));await page.goto(base+'/practice/react/use-state-counter',{waitUntil:'domcontentloaded'});await page.locator('.cm-content').waitFor();
const compatible=['match','delayed','stale-ready','future-run','window-ready','duplicate-hello'].includes(scenario);
if(['delayed','stale-ready','future-run','window-ready'].includes(scenario)){await page.waitForFunction(()=>window.__ed23Trace.some(row=>row.phase==='probe'));check(scenario+': probe contains no source and no init before verified ready',await page.evaluate(()=>!window.__ed23Trace.some(row=>row.source)));}
await page.waitForFunction(compatible=>['ready',...(compatible?[]:['failed','stopped'])].includes(document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')),compatible,{timeout:15000});
const trace=await page.evaluate(()=>window.__ed23Trace),state=await page.locator('[data-lab-workspace]').getAttribute('data-preview-status');
check(scenario+': correct terminal state',compatible?state==='ready':state!=='ready',state);
check(scenario+': source transfer is gated by verified port',compatible?trace.filter(row=>row.phase==='init').length===1&&trace.findIndex(row=>row.phase==='ready')<trace.findIndex(row=>row.phase==='init'):!trace.some(row=>row.source),trace);
if(scenario==='different-build'){let current='different-build';await page.unroute('**/runtime*.js');await page.route('**/runtime*.js',route=>route.fulfill({contentType:'application/javascript',body:script(current)}));current='match';await page.locator('[data-lab-run]').click();await page.waitForFunction(()=>document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='ready');check('retry after host update recovers without application reload',await page.locator('iframe').count()===1)}
await ctx.close();}
}finally{await browser.close();fs.writeFileSync(`${out}/compatibility.json`,JSON.stringify(report,null,2)+'\n')}
const failed=report.checks.filter(c=>!c.passed);console.log(JSON.stringify({checks:report.checks.length,failed,errors:report.errors}));if(failed.length||report.errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});

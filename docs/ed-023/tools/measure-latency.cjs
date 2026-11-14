/* eslint-disable @typescript-eslint/no-require-imports */
const fs=require('node:fs'),pw=require(process.env.PLAYWRIGHT_CORE||'/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core');
const engine=process.env.ENGINE||'chromium',base=process.env.BASE||'http://localhost:3118';
(async()=>{const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||'/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'}:{});const result={browser:browser.version(),runs:[]};
try{const c=await browser.newContext({viewport:{width:1440,height:1000}}),p=await c.newPage();const start=Date.now();await p.goto(base+'/practice/react/use-state-counter',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='ready');result.navigationToPreviewMs=Date.now()-start;
result.initialMarks=await p.evaluate(()=>performance.getEntriesByType('mark').filter(e=>e.name.startsWith('explain-dev-lab:')).map(e=>({name:e.name,ms:e.detail.ms})));
result.heapBefore=await p.evaluate(()=>performance.memory?.usedJSHeapSize??null);
for(let i=0;i<15;i++){const before=await p.locator('[data-preview-frame]').getAttribute('data-run-id'),start=Date.now();await p.locator('[data-lab-run]').click();await p.waitForFunction(before=>document.querySelector('[data-preview-frame]')?.getAttribute('data-run-id')!==before&&document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='ready',before);result.runs.push({elapsedMs:Date.now()-start,frames:await p.locator('iframe').count()})}
result.heapAfter=await p.evaluate(()=>performance.memory?.usedJSHeapSize??null);result.marks=await p.evaluate(()=>performance.getEntriesByType('mark').filter(e=>e.name.startsWith('explain-dev-lab:')).map(e=>({name:e.name,ms:e.detail.ms})));await c.close();
}finally{await browser.close();fs.mkdirSync(`docs/ed-023/${engine}`,{recursive:true});fs.writeFileSync(`docs/ed-023/${engine}/latency.json`,JSON.stringify(result,null,2)+'\n')}
if(result.runs.length!==15||result.runs.some(r=>r.frames!==1))process.exitCode=1;console.log(JSON.stringify({engine,navigationToPreviewMs:result.navigationToPreviewMs,runs:result.runs.length}));
})().catch(e=>{console.error(e);process.exitCode=1});

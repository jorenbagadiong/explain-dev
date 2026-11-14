/* eslint-disable @typescript-eslint/no-require-imports */
const fs=require('node:fs');const pw=require(process.env.PLAYWRIGHT_CORE||'/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core');
fs.mkdirSync('docs/ed-023/regression',{recursive:true});
const BUILD=JSON.parse(fs.readFileSync('.next/required-server-files.json','utf8')).config.env.NEXT_PUBLIC_LAB_BUILD_ID;
const engine=process.env.ENGINE||'chromium',base=process.env.BASE||'http://localhost:3118';const report={checks:[]};
const check=(name,passed)=>{report.checks.push({name,passed:!!passed});if(!passed)console.log('FAIL',name)};
const definitions={
 'react-use-state-counter':['initial-zero','increment','repeated-increment','decrement','reset','negative-values','combined-interactions'],
 'react-controlled-input':['input-initial','greeting-initial','typing','greeting-update','clearing','repeated-edits','empty-string'],
 'react-list-filtering':['all-items','query','case-insensitive','partial','empty-results','clear-query','fresh-results'],
 'react-conditional-rendering':['initial-hidden','first-toggle','second-toggle','repeated-toggle','dom-removal','button-accessibility','consistent-state'],
 'react-effect-cleanup':['effect-setup','mounted-ticks','unmount-cleanup','no-lingering','remount','repeated-cycles','interval-contract'],
};
(async()=>{const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||'/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'}:{});
try{for(const [challengeId,ids] of Object.entries(definitions))for(const scenario of ['malformed','markup','deadline','old-version','navigate']){
const ctx=await browser.newContext();const page=await ctx.newPage();
await page.route('**/runtime*.js',route=>route.fulfill({contentType:'application/javascript',body:`
const hello={channel:'explain-dev-lab',version:${scenario==='old-version'?4:5},type:'hello',buildId:${JSON.stringify(BUILD)}};
const ids=${JSON.stringify(ids)},scenario=${JSON.stringify(scenario)};
addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==${JSON.stringify(new URL(base).origin)}||event.data.type!=='probe')return;
 const probe=event.data,port=event.ports[0];port.onmessage=({data:init})=>{if(init.type!=='init')return;const env={channel:'explain-dev-lab',version:5,session:init.session,runId:init.runId};
 const result={challengeId:${JSON.stringify(challengeId)},runId:init.runId,results:ids.map(id=>({id,status:'passed',feedback:'Matched.',durationMs:1})),completed:true,durationMs:20};
 const msg={...env,type:'grading-result',result};const send=value=>port.postMessage(value);
 if(!init.gradingChallengeId){send(msg);send({...env,type:'rendered'});setInterval(()=>send({...env,type:'heartbeat'}),500);return}
 setInterval(()=>send({...env,type:'heartbeat'}),500);
 if(scenario==='deadline')return;
 if(scenario==='navigate'){setTimeout(()=>send(msg),1500);return}
 if(scenario==='markup'){result.results[0].feedback='<img src=x onerror=alert(1)><script>alert(2)</script>';send(msg);return}
 const clone=()=>structuredClone(msg);const bad=[];
 let m=clone();m.result.challengeId='invented';bad.push(m);
 m=clone();m.result.results=[];bad.push(m);
 m=clone();m.result.results.reverse();bad.push(m);
 m=clone();m.result.results[1]=m.result.results[0];bad.push(m);
 m=clone();m.result.completed=false;bad.push(m);
 m=clone();m.result.results[0].feedback='x'.repeat(501);bad.push(m);
 m=clone();m.result.durationMs=NaN;bad.push(m);
 m=clone();m.result.results[0].status='certified';bad.push(m);
 m=clone();m.result.html='<b>';bad.push(m);
 m=clone();m.session='00000000-0000-4000-8000-000000000000';bad.push(m);
 m=clone();m.runId++;m.result.runId++;bad.push(m);
 m=clone();m.result.runId++;bad.push(m);
 m=clone();m.result.challengeId=${JSON.stringify('react-use-state-counter')}===result.challengeId?'react-controlled-input':'react-use-state-counter';m.result.results=${JSON.stringify(definitions)}[m.result.challengeId].map(id=>({id,status:'passed',feedback:'Foreign challenge.',durationMs:1}));bad.push(m);
 for(const value of bad)send(value);
 setTimeout(()=>send(msg),1000);
};port.postMessage({...probe,type:'ready'});});parent.postMessage(hello,${JSON.stringify(new URL(base).origin)});` }));
await page.goto(base+'/practice/react/'+challengeId.replace(/^react-/, ''),{waitUntil:'networkidle'});
if(scenario==='old-version'){await page.waitForFunction(()=>document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='failed');check('v4 host fails closed after protocol change',await page.locator('iframe').count()===0);await ctx.close();continue}
await page.waitForFunction(()=>document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='ready');
check(scenario+' interactive preview cannot deliver grading results',await page.locator('[data-grading-status]').getAttribute('data-grading-status')==='idle');
await page.locator('[data-lab-tests]').click();
if(scenario==='navigate'){
 await page.getByRole('link',{name:'Practice',exact:true}).first().click();await page.waitForURL(base+'/practice');
 const next=Object.keys(definitions).find(id=>id!==challengeId);await page.locator(`a[href="/practice/react/${next.replace(/^react-/,'')}"]`).first().click();
 await page.waitForFunction(()=>document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status')==='ready');await page.waitForTimeout(1700);
 check(challengeId+' stale grading cannot appear after navigating to '+next,await page.locator('[data-test-id]').count()===0&&await page.locator('[data-grading-status]').getAttribute('data-grading-status')==='idle');
 check(challengeId+' stale completion never persists on another challenge',await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.includes(':challenge-progress:')).every(([,raw])=>JSON.parse(raw).completion===null)));
 await ctx.close();continue;
}

if(scenario==='malformed'){await page.waitForFunction(()=>Number(document.querySelector('[data-grading-frame]')?.getAttribute('data-rejected-messages'))===13);check('all 13 malformed/spoofed/foreign results rejected before display',await page.locator('[data-test-id]').count()===0)}
await page.waitForFunction(()=>['finished','blocked'].includes(document.querySelector('[data-grading-status]')?.getAttribute('data-grading-status')),null,{timeout:20000});
if(scenario==='deadline'){check('responsive malicious preview still has a bounded grading deadline',await page.locator('[data-grading-error]').innerText().then(t=>t.includes('stopped responding')||t.includes('execution limit')));check('deadline closes grading frame only',await page.locator('iframe').count()===1&&await page.locator('[data-lab-workspace]').getAttribute('data-preview-status')==='ready')}
else{check(scenario+' valid result eventually accepted',await page.locator('[data-test-id]').count()===7);if(scenario==='markup')check('grading feedback escaped as text',await page.locator('[data-grading-status] img,[data-grading-status] script').count()===0&&await page.locator('[data-grading-status]').innerText().then(t=>t.includes('<img')))}
await ctx.close();}
}finally{await browser.close();fs.writeFileSync(`docs/ed-023/regression/protocol-${engine}.json`,JSON.stringify(report,null,2)+'\n')}
console.log(JSON.stringify({checks:report.checks.length,failed:report.checks.filter(c=>!c.passed)}));if(report.checks.some(c=>!c.passed))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});

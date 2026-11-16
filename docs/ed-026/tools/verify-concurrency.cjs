/* eslint-disable @typescript-eslint/no-require-imports */
// Isolated, loopback-only audit harness. Actual storage modules are bundled with
// the already-installed Vite; no production page, dependency or fixture API changes.
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const { pathToFileURL } = require("node:url");
const pw = require(process.env.PLAYWRIGHT_CORE || "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core");
const engine = process.env.ENGINE || "chromium", root = process.cwd();
const out = path.join(process.env.OUT || "/tmp/explain-dev-ed026-final-audit", engine, "concurrency");
fs.mkdirSync(out, { recursive: true });
const report = { engine, checks: [], errors: [], realWebLocks: false };
const raceRepeats = Number(process.env.RACE_REPEATS || 1);
if (!Number.isSafeInteger(raceRepeats) || raceRepeats < 1 || raceRepeats > 10_000) throw new Error("RACE_REPEATS must be an integer from 1 to 10000");
const check = (name, passed, evidence) => { report.checks.push({ name, passed: Boolean(passed), evidence }); if (!passed) console.log("FAIL", name, JSON.stringify(evidence)); };
const source = (catalogData) => `
import * as activity from "@/lib/storage/lesson-activity";
import { browserProgressEnvironment } from "@/lib/storage/local-environment";
import { initialProgress, progressKey } from "@/lib/lab/progress-read";
import { createBackup, parseBackupText, BACKUP_FORMAT, BACKUP_FORMAT_VERSION } from "@/lib/progress/backup";
import { previewRestore, executeRestore } from "@/lib/progress/restore";
import { ChallengeProgressSession } from "@/lib/storage/challenge-progress";
const initialCatalog = ${JSON.stringify(catalogData)};
const buildProgressCatalog = () => structuredClone(initialCatalog);
const publishedLessonIdSet = catalog => new Set(catalog.lessons.map(lesson => lesson.id));
let catalog = buildProgressCatalog(), preview, imported, session;
const holds = new Map(), events = [], requested = [], writes = [];
let fault = null, sets = 0, gets = 0;
activity.subscribeLessonActivity(() => events.push(activity.readLessonActivity(env())));
function env(noLocks = false) {
  const native = browserProgressEnvironment();
  return { ...native, locks: noLocks ? null : { request(name, options, callback) { requested.push(name); return navigator.locks.request(name, options, callback); } },
    storage: () => ({
      getItem(key) { gets++; if(fault==='read-denied') throw new DOMException('Read denied','SecurityError'); if(fault==='mismatch'&&sets===1) return 'mismatched'; if(fault==='persistent-readback'&&sets>0) throw new DOMException('Readback denied','SecurityError'); return localStorage.getItem(key); },
      setItem(key,value) { sets++; if(fault==='write-denied') throw new DOMException('Write denied','SecurityError'); if(fault==='quota') throw new DOMException('Quota','QuotaExceededError'); if(fault==='rollback-denied'&&sets===2) throw new DOMException('Rollback denied','SecurityError'); writes.push(key); localStorage.setItem(key,fault==='rollback-denied'&&sets===1?value+' ':value); },
      removeItem(key) { writes.push('remove:'+key); localStorage.removeItem(key); }
    }) };
}
function payload() {
 const at=new Date().toISOString();
 return {format:BACKUP_FORMAT,formatVersion:BACKUP_FORMAT_VERSION,exportedAt:at,challenges:catalog.challenges.map(c=>({...initialProgress(c.definition),started:true,draftCode:'globalThis.__IMPORTED_EXECUTED__ = true; export default function App(){ return null; }',bestPassedCount:7,completion:{revision:c.definition.gradingRevision,at},verification:{passedCount:7,at},savedAt:at,lastEditedAt:at,writeRevision:8})),lessonActivity:{version:1,lessons:[{lessonId:'use-state',status:'completed',startedAt:at,completedAt:at,updatedAt:at,mode:'review'}]}};
}
const api={
 key:activity.LESSON_ACTIVITY_KEY,
 counterKey:progressKey('react-use-state-counter'),
 nativeUnavailable(){let getterError=null;try{void window.localStorage}catch(error){getterError=error.name};const native=browserProgressEnvironment();return {getterError,snapshot:activity.readLessonActivity(native),backup:createBackup(native,catalog)}},
 async reset() { if(session){session.dispose();session=null} for(const hold of holds.values()) hold.release(); holds.clear(); await new Promise(r=>setTimeout(r,0)); catalog=buildProgressCatalog(); localStorage.removeItem(activity.LESSON_ACTIVITY_KEY); for(const c of catalog.challenges)localStorage.removeItem(progressKey(c.id)); fault=null;sets=gets=0;requested.length=writes.length=events.length=0; preview=imported=null; localStorage.setItem('theme','preserve-theme');localStorage.setItem('explain-dev:v1:preferences','preserve-preferences'); },
 snapshot(){return activity.readLessonActivity(env())},
 raw(){return localStorage.getItem(activity.LESSON_ACTIVITY_KEY)},
 async act(type,lessonId,expectedRevision,noLocks=false){return activity.updateLessonActivity(env(noLocks),{type,lessonId,mode:'learn'},{publishedLessonIds:publishedLessonIdSet(catalog),expectedRevision})},
 async clear(expectedRevision,noLocks=false,discardInvalid=false){return activity.clearLessonActivity(env(noLocks),{expectedRevision,discardInvalid})},
 corrupt(recoverable=true){const current=activity.readLessonActivity(env());localStorage.setItem(activity.LESSON_ACTIVITY_KEY,recoverable?JSON.stringify({version:1,writeRevision:current.writeRevision,lessons:'damaged'}):'{damaged')},
 fault(value){fault=value;sets=gets=0},
 stats(){return {events:events.map(e=>({state:e.state,writeRevision:e.writeRevision})),requested:[...requested],writes:[...writes],sets,gets}},
 preserved(){return localStorage.getItem('theme')==='preserve-theme'&&localStorage.getItem('explain-dev:v1:preferences')==='preserve-preferences'},
 async hold(name){let release, acquired;const ready=new Promise(r=>acquired=r),wait=new Promise(r=>release=r);const done=navigator.locks.request(name,async()=>{acquired();await wait});holds.set(name,{release,done});await ready;return true},
 async release(name){const hold=holds.get(name);hold.release();await hold.done;holds.delete(name)},
 plan(selection){const parsed=parseBackupText(JSON.stringify(payload()),catalog);if(!parsed.ok)return parsed;imported=parsed.backup;const result=previewRestore(imported,selection,env(),catalog);preview=result.ok?result.preview:null;return result},
 execute(confirmed=true,noLocks=false){return executeRestore(preview,{confirmed},env(noLocks))},
 forged(){return executeRestore({...preview},{confirmed:true},env())},
 mutateImported(){if(imported.challenges.length){imported.challenges[0].progress.draftCode='MUTATED_AFTER_PREVIEW';if(imported.challenges[0].progress.completion)imported.challenges[0].progress.completion.revision='mutated'};if(imported.lessonActivity){imported.lessonActivity[0].mode='interview';imported.lessonActivity[0].status='started';imported.lessonActivity[0].completedAt=null}},
 inspect(){return {lesson:activity.readLessonActivity(env()),counter:JSON.parse(localStorage.getItem(progressKey('react-use-state-counter'))||'null'),executed:globalThis.__IMPORTED_EXECUTED__===true}},
 async connectSession(){const c=catalog.challenges.find(c=>c.id==='react-use-state-counter');session=new ChallengeProgressSession(c.definition);await session.connect({storage:()=>localStorage,acquire:callback=>navigator.locks.request(progressKey(c.id),{ifAvailable:true},lock=>callback(!!lock))});return {owner:session.getSnapshot().owner,code:session.getSnapshot().data.draftCode,verified:session.getSnapshot().data.verification}},
 async disconnectSession(){session.dispose();session=null;await new Promise(r=>setTimeout(r,0))},
 externalRestoreHead(){const current=activity.readLessonActivity(env()),at=new Date().toISOString();localStorage.setItem(activity.LESSON_ACTIVITY_KEY,JSON.stringify({version:1,writeRevision:current.writeRevision+1,lessons:[{lessonId:'use-effect',status:'started',startedAt:at,completedAt:null,updatedAt:at,mode:null}]}))}
};
globalThis.__ED026=api;
`;

async function run(browser, url, bundle) {
  const context = await browser.newContext(), a = await context.newPage(), b = await context.newPage();
  context.on("weberror", e => report.errors.push(e.error().message));
  await Promise.all([a.goto(url), b.goto(url)]);
  await Promise.all([a.waitForFunction(() => !!window.__ED026), b.waitForFunction(() => !!window.__ED026)]);
  report.realWebLocks = await a.evaluate(() => isSecureContext && typeof navigator.locks?.request === "function");
  check("real native Web Locks available on the isolated loopback origin", report.realWebLocks);
  if (!report.realWebLocks) throw new Error("Real Web Locks unavailable; audit cannot be substituted with fake locks");
  // Direct fixture removal is outside the service lock. Synchronize both views
  // before racing writers; likewise observe committed state on the retrying tab.
  const reset = async () => {
    await a.evaluate(() => window.__ED026.reset());
    await Promise.all([a,b].map(page => page.waitForFunction(() => window.__ED026.raw() === null)));
  };
  const act = (page, type, lessonId, revision, noLocks = false) => page.evaluate(([type,id,rev,noLocks]) => window.__ED026.act(type,id,rev,noLocks), [type,lessonId,revision,noLocks]);
  const snap = page => page.evaluate(() => window.__ED026.snapshot());
  const key = await a.evaluate(() => window.__ED026.key), counterKey = await a.evaluate(() => window.__ED026.counterKey);

  for (const [label, ids, type] of [...Array.from({ length: raceRepeats }, (_,i)=>["different lessons "+(i+1),["use-state","use-effect"],"start"]),["same lesson starts",["use-state","use-state"],"start"],["same lesson completion",["use-state","use-state"],"complete"]]) {
    await reset();
    const results = await Promise.all([act(a,type,ids[0],0),act(b,type,ids[1],0)]);
    const success = results.filter(r => r.ok), failure = results.find(r => !r.ok);
    check(label+": one writer succeeds and the stale/concurrent writer fails explicitly", success.length===1&&failure&&["locked","conflict"].includes(failure.error),results);
    if(ids[0]!==ids[1]) { const failed=results[0].ok?1:0;await Promise.all([a,b].map(page=>page.waitForFunction(()=>window.__ED026.snapshot().writeRevision===1)));const retryPage=failed?b:a;const head=await snap(retryPage);const retry=await act(retryPage,type,ids[failed],head.writeRevision);if(retry.ok)await Promise.all([a,b].map(page=>page.waitForFunction(()=>{const s=window.__ED026.snapshot();return s.writeRevision===2&&s.lessons.length===2})));const latest=await snap(a);check("fresh explicit retry preserves both different-lesson actions",retry.ok&&latest.lessons.length===2&&latest.writeRevision===2,latest); }
  }

  await reset(); await act(a,"start","use-state",0);
  const race=await Promise.all([act(a,"complete","use-state",1),act(b,"uncomplete","use-state",1)]),head=await snap(a);
  check("complete/uncomplete race never silently overwrites a changed revision",race.some(r=>r.ok)&&race.every(r=>r.ok||["locked","conflict"].includes(r.error)),race);
  const reversed=await act(b,"uncomplete","use-state",head.writeRevision);
  check("fresh reversal keeps completion reversible",reversed.ok&&(await snap(a)).lessons[0].status==='started');

  await reset();await act(a,"complete","use-state",0);await b.evaluate(()=>window.__ED026.clear(1));
  check("stale tab cannot resurrect a cleared lesson",(await act(a,"start","use-state",1)).error==='conflict'&&(await snap(b)).state==='cleared');
  await a.waitForFunction(()=>window.__ED026.stats().events.some(e=>e.state==='cleared'));
  check("cross-tab storage events report the real cleared tombstone",(await a.evaluate(()=>window.__ED026.stats())).events.some(e=>e.state==='cleared'));

  await reset();await a.evaluate(name=>window.__ED026.hold(name),key);
  check("real held activity lock refuses a second-tab write",(await act(b,"start","use-state",0)).error==='locked'&&(await snap(b)).state==='empty');
  await a.evaluate(name=>window.__ED026.release(name),key);
  check("activity write recovers after real lock release",(await act(b,"start","use-state",0)).ok);
  await reset();check("missing Web Locks fails closed without fallback",(await act(a,"start","use-state",0,true)).error==='locks-unavailable'&&(await snap(a)).state==='empty');

  await reset();await act(a,"start","use-state",0);const old=await snap(a);await b.evaluate(()=>window.__ED026.externalRestoreHead());
  check("storage changing after caller snapshot is a visible conflict",(await act(a,"complete","use-state",old.writeRevision)).error==='conflict'&&(await snap(a)).lessons[0].lessonId==='use-effect');

  for(const [fault,error] of [["write-denied","unavailable"],["quota","quota"],["read-denied","unavailable"]]) {
    await reset();await a.evaluate(fault=>window.__ED026.fault(fault),fault);const result=await act(a,"start","use-state",0);await a.evaluate(()=>window.__ED026.fault(null));check(fault+": error reported and valid store is not invented",result.error===error&&(await snap(a)).state==='empty',result);
  }
  for(const [fault,error] of [["mismatch","readback-mismatch"],["rollback-denied","recovery-required"],["persistent-readback","recovery-required"]]) {
    await reset();await act(a,"start","use-state",0);await a.evaluate(fault=>window.__ED026.fault(fault),fault);const result=await act(a,"complete","use-state",1);await a.evaluate(()=>window.__ED026.fault(null));check(fault+": readback/rollback result is truthful",result.error===error,result);
  }

  const lessons={challengeIds:[],lessonActivity:true},mixed={challengeIds:['react-use-state-counter'],lessonActivity:true};
  await reset();await act(a,"start","use-effect",0);const stale=await snap(a);await b.evaluate(selection=>window.__ED026.plan(selection),lessons);const restored=await b.evaluate(()=>window.__ED026.execute());const after=await snap(a);
  check("lesson restore keeps unrelated lessons and increments local revision",restored.status==='restored'&&after.lessons.length===2&&after.writeRevision===stale.writeRevision+1,after);
  check("stale tab cannot resurrect activity after restore",(await act(a,"complete","use-effect",stale.writeRevision)).error==='conflict');
  await reset();await act(a,"start","use-state",0);await b.evaluate(()=>window.__ED026.corrupt());
  const repaired=await b.evaluate(()=>window.__ED026.clear(0,false,true));
  check("explicit corrupt-record clear retains recovered revision history and rejects a stale tab",repaired.ok&&repaired.snapshot.writeRevision===2&&(await act(a,"complete","use-state",1)).error==='conflict'&&(await snap(a)).state==='cleared',repaired);
  await reset();await act(a,"start","use-state",0);await b.evaluate(()=>window.__ED026.corrupt());await b.evaluate(selection=>window.__ED026.plan(selection),lessons);
  const repairRestore=await b.evaluate(()=>window.__ED026.execute());
  check("restore into recoverably damaged activity cannot reuse the stale tab's revision",repairRestore.status==='restored'&&(await snap(a)).writeRevision===2&&(await act(a,"complete","use-state",1)).error==='conflict',repairRestore);
  await reset();await act(a,"start","use-state",0);await b.evaluate(()=>window.__ED026.corrupt(false));const damaged=await b.evaluate(()=>window.__ED026.raw());
  check("clear refuses corruption that erased revision history without writing",(await b.evaluate(()=>window.__ED026.clear(0,false,true))).error==='recovery-required'&&(await b.evaluate(()=>window.__ED026.raw()))===damaged);
  const unavailablePlan=await b.evaluate(selection=>window.__ED026.plan(selection),lessons);
  check("restore preview refuses corruption that erased revision history without writing",!unavailablePlan.ok&&unavailablePlan.error==='recovery-required'&&(await b.evaluate(()=>window.__ED026.raw()))===damaged,unavailablePlan);
  await reset();await b.evaluate(selection=>window.__ED026.plan(selection),mixed);await a.evaluate(name=>window.__ED026.hold(name),key);
  check("restore refuses a held activity lock before any selected write",(await b.evaluate(()=>window.__ED026.execute())).reason==='locked'&&(await snap(b)).state==='empty'&&(await b.evaluate(()=>window.__ED026.inspect())).counter===null);
  await a.evaluate(name=>window.__ED026.release(name),key);
  await reset();check("actual ChallengeProgressSession owns its real native lock",(await a.evaluate(()=>window.__ED026.connectSession())).owner);
  await b.evaluate(selection=>window.__ED026.plan(selection),mixed);check("an active real challenge session refuses restore",(await b.evaluate(()=>window.__ED026.execute())).reason==='locked');await a.evaluate(()=>window.__ED026.disconnectSession());

  await reset();await b.evaluate(selection=>window.__ED026.plan(selection),mixed);check("forged preview identity is rejected",(await b.evaluate(()=>window.__ED026.forged())).reason==='invalid-preview');
  await b.evaluate(()=>window.__ED026.mutateImported());const result=await b.evaluate(()=>window.__ED026.execute()),inspect=await b.evaluate(()=>window.__ED026.inspect());
  check("preview captures immutable planned data rather than mutable imported references",result.status==='restored'&&inspect.counter.draftCode.includes('__IMPORTED_EXECUTED__')&&inspect.lesson.lessons[0].status==='completed'&&inspect.lesson.lessons[0].mode==='review',result);
  check("restored current verification is invalidated and imported source never executes",inspect.counter.verification===null&&!inspect.executed);
  const connected=await b.evaluate(()=>window.__ED026.connectSession());check("actual challenge session loads imported draft only as inert unverified text",connected.owner&&connected.code.includes('__IMPORTED_EXECUTED__')&&connected.verified===null&&!(await b.evaluate(()=>window.__ED026.inspect())).executed);await b.evaluate(()=>window.__ED026.disconnectSession());
  check("a used preview cannot be replayed",(await b.evaluate(()=>window.__ED026.execute())).reason==='invalid-preview');
  const requests=(await b.evaluate(()=>window.__ED026.stats())).requested;check("selected restore locks use deterministic sorted order",requests.slice(-2).join('|')===[key,counterKey].sort().join('|'),requests);
  check("theme and dormant preferences remain untouched",await b.evaluate(()=>window.__ED026.preserved()));

  await reset();await b.evaluate(selection=>window.__ED026.plan(selection),mixed);await act(a,"start","use-effect",0);check("a changed preview snapshot refuses all selected writes",(await b.evaluate(()=>window.__ED026.execute())).reason==='changed'&&(await b.evaluate(()=>window.__ED026.inspect())).counter===null);
  await reset();await b.evaluate(selection=>window.__ED026.plan(selection),mixed);check("restore without confirmation writes nothing",(await b.evaluate(()=>window.__ED026.execute(false))).status==='canceled'&&(await b.evaluate(()=>window.__ED026.inspect())).counter===null);
  check("restore without Web Locks writes nothing",(await b.evaluate(()=>window.__ED026.execute(true,true))).reason==='locks-unavailable'&&(await b.evaluate(()=>window.__ED026.inspect())).counter===null);
  await context.close();

  // A fresh about:blank has an opaque origin. This exercises the browser's own
  // throwing localStorage getter, rather than the labeled failure-injection wrappers.
  const deniedContext=await browser.newContext(),denied=await deniedContext.newPage();
  await denied.addScriptTag({content:bundle.toString()});
  const nativeUnavailable=await denied.evaluate(()=>window.__ED026.nativeUnavailable());
  check("native opaque-origin localStorage getter throws SecurityError and activity reads unavailable",nativeUnavailable.getterError==='SecurityError'&&nativeUnavailable.snapshot.state==='unavailable',nativeUnavailable.snapshot);
  const unavailableBackup=nativeUnavailable.backup;
  check("native denied storage export reports every source unavailable and produces no backup data",!unavailableBackup.ok&&unavailableBackup.error==='no-data'&&!unavailableBackup.report.complete&&!unavailableBackup.report.hasData&&unavailableBackup.report.lessonActivity.status==='unavailable'&&unavailableBackup.report.challenges.skipped.length===5&&unavailableBackup.report.challenges.skipped.every(item=>item.reason==='unavailable'),unavailableBackup.report);
  await deniedContext.close();
}

(async()=>{
  const {build}=await import(pathToFileURL(require.resolve("vite")).href);
  // The catalog is constructed on Node, as it would be for a future server page.
  // Only stripped serializable metadata reaches the browser, not starter bundles.
  const catalogEntry=path.join(out,"catalog-entry.ts");
  fs.writeFileSync(catalogEntry,'export { buildProgressCatalog } from "@/lib/progress/catalog";');
  await build({configFile:false,root,publicDir:false,resolve:{alias:{"@":path.join(root,"src")}},ssr:{noExternal:true},define:{"process.env.NODE_ENV":JSON.stringify("production")},build:{ssr:catalogEntry,outDir:path.join(out,"catalog"),emptyOutDir:false,rollupOptions:{output:{entryFileNames:"catalog.mjs"}}},logLevel:"error"});
  const serverCatalog=await import(pathToFileURL(path.join(out,"catalog/catalog.mjs")).href);
  fs.writeFileSync(path.join(out,"entry.ts"),source(serverCatalog.buildProgressCatalog()));
  await build({configFile:false,root,publicDir:false,resolve:{alias:{"@":path.join(root,"src")}},define:{"process.env.NODE_ENV":JSON.stringify("production")},build:{outDir:path.join(out,"bundle"),emptyOutDir:false,minify:false,target:"es2022",lib:{entry:path.join(out,"entry.ts"),name:"ED026Audit",formats:["iife"],fileName:()=>"harness.js"}},logLevel:"error"});
  const bundle=fs.readFileSync(path.join(out,"bundle/harness.js"));
  const server=http.createServer((request,response)=>{response.setHeader("Cache-Control","no-store");if(request.url==='/harness.js'){response.setHeader("Content-Type","text/javascript");response.end(bundle)}else{response.setHeader("Content-Type","text/html");response.end('<!doctype html><html lang="en"><title>Isolated ED026 storage audit</title><body><script src="/harness.js"></script></body></html>')}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME_PATH||'/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'}:{});report.browser=browser.version();
  try{await run(browser,`http://127.0.0.1:${server.address().port}/`,bundle)}catch(error){report.errors.push(error.stack);console.error(error)}finally{await browser.close();await new Promise(resolve=>server.close(resolve));fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n')}
  const failed=report.checks.filter(row=>!row.passed);console.log(JSON.stringify({engine,realWebLocks:report.realWebLocks,checks:report.checks.length,failed,errors:report.errors}));if(failed.length||report.errors.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1});

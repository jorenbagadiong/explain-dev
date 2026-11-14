/* eslint-disable @typescript-eslint/no-require-imports */
// Read-only v1 -> v2 restoration regression. No output is written into the repository.
const fs = require('node:fs');
const pw = require(process.env.PLAYWRIGHT_CORE || '/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core');
const engine = process.env.ENGINE || 'chromium', base = process.env.BASE || 'http://localhost:3118';
const report = { engine, checks: [] }, check = (name, passed) => report.checks.push({ name, passed: Boolean(passed) });
(async () => {
  const browser = await pw[engine].launch(engine === 'chromium' ? { executablePath: process.env.CHROME_PATH || '/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome' } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const key = 'explain-dev:v1:challenge-progress:react-effect-cleanup', otherKey = 'explain-dev:v1:challenge-progress:react-use-state-counter';
    const at = '2026-11-12T00:00:00.000Z', source = 'export default function App(){return <p>INERT_OLD_REVISION_DRAFT</p>}';
    const stored = JSON.stringify({ version: 1, challengeId: 'react-effect-cleanup', gradingRevision: 'effect-cleanup-behavior-v1', starterRevision: 'effect-cleanup-starter-v1', draftCode: source, started: true, completion: { revision: 'effect-cleanup-behavior-v1', at }, verification: { passedCount: 7, at }, bestPassedCount: 7, totalTests: 7, revealedHintCount: 2, solutionRevealed: true, lastEditedAt: at, savedAt: at, writeRevision: 3 });
    const other = JSON.stringify({ version: 1, challengeId: 'react-use-state-counter', cleared: true, writeRevision: 4 });
    await context.addInitScript(({ key, otherKey, stored, other }) => {
      if (top !== self) return;
      if (!sessionStorage.getItem('ed022-migration-seeded')) { localStorage.setItem(key, stored); localStorage.setItem(otherKey, other); sessionStorage.setItem('ed022-migration-seeded', 'yes'); }
    }, { key, otherKey, stored, other });
    const page = await context.newPage(); await page.goto(base + '/practice/react/effect-cleanup', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('[data-lab-workspace]')?.getAttribute('data-preview-status') === 'ready');
    check('old draft text is restored intact', await page.locator('.cm-content').innerText() === source);
    check('old completion is historical and current verification invalidated', await page.locator('[data-progress-status]').innerText() === 'In Progress' && (await page.locator('[data-draft-verification]').innerText()).includes('Not verified') && (await page.locator('[data-historical-completion]').innerText()).includes('earlier challenge revision'));
    check('assistance survives without auto-revealing the solution', await page.locator('[data-revealed-hints] li').count() === 2 && await page.locator('pre[aria-label="Challenge reference solution"]').count() === 0 && (await page.locator('[data-reference-section]').innerText()).includes('previously viewed'));
    check('restored draft never executes', await page.frameLocator('iframe[title="Preview of App.tsx"]').locator('p').innerText() === 'Ticks: 0');
    check('restoration does not rewrite old data or another challenge', await page.evaluate(({ key, otherKey, stored, other }) => localStorage.getItem(key) === stored && localStorage.getItem(otherKey) === other, { key, otherKey, stored, other }));
    await context.close();
  } finally { await browser.close(); }
  if (process.env.REPORT_PATH) fs.writeFileSync(process.env.REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
  const failed = report.checks.filter(check => !check.passed); console.log(JSON.stringify({ checks: report.checks.length, failed })); if (failed.length || report.checks.length !== 5) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });

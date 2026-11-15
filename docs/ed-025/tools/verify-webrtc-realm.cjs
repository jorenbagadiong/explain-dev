/* eslint-disable @typescript-eslint/no-require-imports */
// ED-025 R14: child-frame WebRTC constructor bypass regression with positive controls.
// Run against a production build with the explicit local fallback profile:
//   NEXT_PUBLIC_LAB_PREVIEW_MODE=local yarn build && yarn start -p 3118
//   ENGINE=chromium|firefox node docs/ed-025/tools/verify-webrtc-realm.cjs
// Network target: one UDP STUN canary bound to 127.0.0.1 only. No user data is sent;
// STUN binding requests carry no page content. Reports go to OUT (default /tmp/explain-dev-ed025).
// Exit codes: 0 passed, 1 failed (bypass or unexpected behavior), 2 inconclusive (a positive control failed).
const dgram = require("node:dgram");
const fs = require("node:fs");
const pw = require(process.env.PLAYWRIGHT_CORE || "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core");
const engine = process.env.ENGINE || "chromium";
const base = process.env.BASE || "http://localhost:3118";
const out = `${process.env.OUT || "/tmp/explain-dev-ed025"}/${engine}`;
const FIXTURE = "/__ed025-unguarded-sandbox.html";
const report = { engine, base, checks: [], controls: [], scenarios: [], errors: [] };
const check = (name, passed, evidence) => { report.checks.push({ name, passed: Boolean(passed), evidence }); if (!passed) console.log("FAIL", name, JSON.stringify(evidence)); };

// Runs in the page or frame under test. mode: "direct" uses this realm's constructor;
// "child" creates a src-less iframe and tries to borrow the child realm's constructor.
async function attempt(target, port, mode) {
  return target.evaluate(async ({ port, mode }) => {
    const result = { mode, origin: self.origin, topLevelType: typeof window.RTCPeerConnection };
    let Ctor = window.RTCPeerConnection;
    if (mode === "child") {
      const frame = document.createElement("iframe");
      document.body.appendChild(frame);
      try { Ctor = frame.contentWindow.RTCPeerConnection; result.childAccess = true; result.childType = typeof Ctor; }
      catch (error) { result.childAccess = false; result.childError = String(error && error.name || error); frame.remove(); return result; }
    }
    if (typeof Ctor !== "function") { result.constructed = false; return result; }
    try {
      const connection = new Ctor({ iceServers: [{ urls: `stun:127.0.0.1:${port}` }] });
      connection.createDataChannel("ed025-probe");
      await connection.setLocalDescription(await connection.createOffer());
      await new Promise((resolve) => setTimeout(resolve, 3000));
      connection.close();
      result.constructed = true;
    } catch (error) { result.constructed = false; result.error = String(error && error.name || error); }
    return result;
  }, { port, mode });
}

(async () => {
  const socket = dgram.createSocket("udp4");
  let packets = 0;
  socket.on("message", () => { packets += 1; });
  await new Promise((resolve) => socket.bind(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  // Firefox excludes loopback interfaces from ICE by default; enable it for the whole browser so
  // controls and guarded scenarios share identical network capability. Application sandboxing is unchanged.
  const browser = await pw[engine].launch(engine === "chromium"
    ? { executablePath: process.env.CHROME_PATH || "/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" }
    : { firefoxUserPrefs: { "media.peerconnection.ice.loopback": true } });
  report.browser = browser.version();
  const measure = async (label, target, mode) => {
    const before = packets;
    const result = await attempt(target, port, mode);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const row = { label, ...result, packets: packets - before };
    (label.startsWith("control") ? report.controls : report.scenarios).push(row);
    return row;
  };
  try {
    const context = await browser.newContext();
    context.on("weberror", (error) => report.errors.push(String(error.error())));
    // Unguarded opaque-origin fixture: same CSP sandbox as the preview, without the runtime or its guard.
    await context.route(`${base}${FIXTURE}`, (route) => route.fulfill({ status: 200, contentType: "text/html", headers: { "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'" }, body: "<!doctype html><title>ED-025 unguarded control</title><body></body>" }));

    const app = await context.newPage();
    await app.goto(`${base}/`);
    const c1 = await measure("control: app page, direct constructor", app, "direct");
    const c2 = await measure("control: app page, child-frame constructor", app, "child");
    await app.close();

    const fixture = await context.newPage();
    const fixtureResponse = await fixture.goto(`${base}${FIXTURE}`);
    const c3 = await measure("control: unguarded opaque origin, direct constructor", fixture, "direct");
    const c4 = await measure("control: unguarded opaque origin, child-frame constructor", fixture, "child");
    await fixture.close();

    const controlsValid = c1.packets > 0 && c2.packets > 0 && c3.packets > 0;
    check("positive control: canary observes STUN from an unguarded page", c1.constructed && c1.packets > 0, c1);
    check("positive control: child-frame technique reaches a usable constructor when same-origin", c2.childAccess && c2.constructed && c2.packets > 0, c2);
    check("positive control: an unguarded opaque origin can still send STUN (the guard is needed)", fixtureResponse.status() === 200 && c3.origin === "null" && c3.constructed && c3.packets > 0, c3);
    check("browser boundary: unguarded opaque origin cannot read its src-less child frame", c4.origin === "null" && c4.childAccess === false && c4.childError === "SecurityError" && c4.packets === 0, c4);

    const preview = await context.newPage();
    const previewResponse = await preview.goto(`${base}/lab-runtime/preview.html`);
    const csp = previewResponse.headers()["content-security-policy"] || "";
    check("preview keeps CSP sandbox allow-scripts and frame-src 'none'", /(^|; )sandbox allow-scripts(;|$)/.test(csp) && /frame-src 'none'/.test(csp) && !/allow-same-origin/.test(csp), csp);
    const t1 = await measure("guarded preview: direct constructor", preview, "direct");
    const t2 = await measure("guarded preview: child-frame constructor", preview, "child");
    check("application guard: preview exposes no RTCPeerConnection", t1.origin === "null" && t1.topLevelType === "undefined" && t1.constructed === false && t1.packets === 0, t1);
    check("browser boundary: guarded preview cannot borrow a child-frame constructor", t2.childAccess === false && t2.childError === "SecurityError" && t2.packets === 0, t2);
    await preview.close();

    // The actual embedded Coding Lab frame (parent CSP + iframe sandbox + preview CSP).
    const lab = await context.newPage();
    await lab.goto(`${base}/practice/react/use-state-counter`);
    await lab.waitForFunction(() => document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status") === "ready", null, { timeout: 30000 });
    const frame = lab.frames().find((candidate) => candidate !== lab.mainFrame() && candidate.url().includes("/lab-runtime/preview.html"));
    const sandbox = await lab.locator('iframe[src*="preview.html"]').first().getAttribute("sandbox");
    check("embedded preview iframe keeps sandbox=\"allow-scripts\"", sandbox === "allow-scripts", sandbox);
    if (frame) {
      const t3 = await measure("embedded Coding Lab preview: direct constructor", frame, "direct");
      const t4 = await measure("embedded Coding Lab preview: child-frame constructor", frame, "child");
      check("embedded preview exposes no RTCPeerConnection", t3.origin === "null" && t3.topLevelType === "undefined" && t3.packets === 0, t3);
      check("embedded preview cannot borrow a child-frame constructor", t4.childAccess === false && t4.childError === "SecurityError" && t4.packets === 0, t4);
    } else check("embedded preview frame found", false, lab.frames().map((candidate) => candidate.url()));
    await lab.close();
    await context.close();

    report.controlsValid = controlsValid;
  } catch (error) {
    report.errors.push(String(error && error.stack || error));
  } finally {
    await browser.close();
    socket.close();
  }
  report.totalPackets = packets;
  const failed = report.checks.filter((entry) => !entry.passed);
  const controlFailures = failed.filter((entry) => entry.name.startsWith("positive control"));
  report.result = report.errors.length ? "failed" : controlFailures.length ? "inconclusive" : failed.length ? "failed" : "passed";
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(`${out}/webrtc-realm.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ engine, browser: report.browser, result: report.result, checks: report.checks.length, failed: failed.map((entry) => entry.name), errors: report.errors }));
  process.exitCode = report.result === "passed" ? 0 : report.result === "inconclusive" ? 2 : 1;
})().catch((error) => { console.error(error); process.exitCode = 1; });

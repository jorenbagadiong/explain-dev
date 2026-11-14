# Browser coverage

Local production app, explicit loopback preview profiles, Playwright core 1.64.1. Chromium 156.0.8078.4 and Firefox 157.0 ran automated suites. Exact counts, engine reports and commands are in [verification.md](verification.md). Viewport emulation covers 320, 375, 768, 1024 and 1440px, both light/dark themes. This is desktop browser emulation, not real device coverage.

The dedicated-host security matrix passes 162 Chromium / 159 Firefox checks. This exceeds the prior fallback baseline of 147 / 144 because dedicated-host protocol/unavailability scenarios are included. The five-challenge program suite has 63 checks, versus the earlier reported 60; current ED-022 baseline fixtures include the cleanup v2 rejection cases. Counts were investigated rather than forced to match old reports.

Firefox's finite native-regex probe blocked the parent for 2,806ms in this dedicated local configuration, indicating shared-thread behavior. The inherited suite therefore skips unbounded uninstrumented regex and navigation-during-native-hang scenarios there. Transformed loops/microtasks/allocation cases still run and terminate. Chromium ran the native-hang case with a responsive parent. Parent heap samples are available only in Chromium; neither engine's measurements prove bounded resources for arbitrary source.

One parallel Firefox navigation attempt was interrupted while the separate resource stress suite was running. Rerunning navigation alone completed all 171 checks after using actual Tab traversal for focus verification. No product navigation code was changed. Keep stress runs isolated from other browser tasks when reproducing.

## WebKit blocked — not passed

Installed WebKit 2370 was attempted but could not launch because required system shared libraries were missing. The already-installed, verified Playwright core 1.64.1 installer dry-run resolved **199 missing packages including transitive dependencies**, from configured signed Ubuntu Noble repositories. The exact list is preserved locally in `docs/ed-023/webkit-dependencies.txt` (generated evidence, excluded from the commit). It includes GTK4, Graphene, libatomic, libxslt and GStreamer dependencies.

Approval was requested for the exact existing installer command:

```sh
sudo node /home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core/cli.js install-deps webkit
```

The user chose **“Skip installation; document WebKit as blocked.”** No privileged installation was performed. WebKit editor, grading, storage, protocol, security and responsive suites remain blocked. Revisit only when system dependencies are approved/provided. See [Playwright browser system dependencies](https://playwright.dev/docs/browsers#install-system-dependencies) for the installer workflow; the local dry-run list is the exact evidence for this machine.

Automated WebKit would still not establish real Safari/iOS coverage. Real Safari, iOS/Android touch and virtual keyboard behavior, screen readers and deployed HTTPS isolation/header checks remain release prerequisites.

Fresh final-audit results are in [final-audit.md](final-audit.md). No WebKit installation or privileged package changes were attempted during that audit.

# ED-024 performance

Baseline was captured before modifying the compiled app: the existing production artifact at `68dc40d`, default blocked preview configuration, fresh Chromium contexts at 1440px. Final comparison uses the same default production configuration. Parent script response bodies include idle prefetch traffic; gzip is Node zlib level 9, not CDN/Brotli transfer size or a mobile benchmark. Sandbox frame scripts are excluded from parent totals.

Routes: unrelated ordinary lesson `/frontend/react/use-ref`, mapped `/frontend/react/use-state`, introduction `/frontend/react/introduction-to-react`, directory `/practice`, Counter `/practice/react/use-state-counter`. Raw route/chunk measurements are in `/tmp/explain-dev-ed024/before-assets.json` and `after-assets.json`.

| Route | Before raw B | After raw B | Before gzip B | After gzip B | Gzip delta B |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary useRef | 556,764 | 562,409 | 168,810 | 170,758 | +1,948 |
| Mapped useState | 556,764 | 562,409 | 168,810 | 170,758 | +1,948 |
| Introduction | 556,764 | 562,409 | 168,810 | 170,758 | +1,948 |
| Practice directory | 572,828 | 566,337 | 174,523 | 172,154 | −2,369 |
| Counter challenge | 1,070,486 | 1,072,701 | 340,188 | 341,252 | +1,064 |

The lesson increase is about 1.15% estimated gzip. Investigation found a replacement shared lesson chunk containing the mode URL synchronizer and small read-only progress graph; Turbopack shares that chunk across mapped and unmapped lessons. No editor/compiler/grading graph is introduced. The directory decreases because the decoder no longer imports grading validation; the challenge adds the controlled return-link island. These are small integration costs, not a new runtime payload.

Response-body inspection found no `cm-editor`, counter grading revision, runtime interval-grader or learner-source markers in lesson or directory scripts. The Counter route appropriately retains its editor chunk. Import-graph tests additionally prove that client progress modules cannot reach CodeMirror, Sucrase, Acorn, grading.ts, challenge registries or starter content. Browser article visits mount no editor/preview and do not acquire leases/write progress. No external runtime or compatibility logic is fetched.

Reproduce against a running default production build using `node docs/ed-024/tools/measure-assets.cjs after`. The tool measures parent script bodies only and writes to `/tmp/explain-dev-ed024/`. No new latency/CPU/mobile benchmark is claimed.

The static client import-graph tests explicitly prevent both progress indicators from reaching grading metadata, challenge/starter registries, editor, compiler or sandbox modules. Ordinary route checks remain enabled. Server relationship resolution can read full static metadata; only small progress definitions with empty starter text and validated return-link targets cross client boundaries. Lesson and related-lesson links disable prefetch.

The ordinary article's existing mode control gains only the small URL mode synchronizer. Mapped articles additionally hydrate the read-only shared codec/status island. The directory reuses that same decoder instead of eagerly pulling in grading validation. No CodeMirror, Sucrase, Acorn, grader execution, preview runtime, solutions or challenge starter code is needed to show article progress.

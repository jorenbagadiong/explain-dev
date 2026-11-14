// Deterministic runtime compatibility identity, shared by independent app and preview builds.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export function labBuildIdentity() {
  const runtime = readdirSync(path.join(root, 'src/lab-runtime')).filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts')).map(file => `src/lab-runtime/${file}`);
  const files = [...runtime, 'src/lib/lab/protocol.ts', 'src/lib/lab/grading.ts', 'src/lib/lab/compiler.ts', 'src/lib/lab/diagnostics.ts', 'vite.lab-runtime.config.mts', 'yarn.lock', 'scripts/lab-build.mjs'].sort();
  const hash = createHash('sha256');
  for (const file of files) { hash.update(file); hash.update('\0'); hash.update(readFileSync(path.join(root, file))); hash.update('\0'); }
  return hash.digest('hex');
}

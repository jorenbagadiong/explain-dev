import { fileURLToPath } from "node:url";
import { labBuildIdentity } from "./scripts/lab-build.mjs";
import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { "process.env.NEXT_PUBLIC_LAB_BUILD_ID": JSON.stringify(labBuildIdentity()) },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    unstubGlobals: true,
    restoreMocks: true,
  },
});

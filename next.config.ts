import type { NextConfig } from "next";
import { assertReleaseConfiguration, deploymentMarker, resolvePreviewConfiguration } from "./preview-host/config.mjs";
import { labBuildIdentity } from "./scripts/lab-build.mjs";
import { applicationHeaders } from "./src/lib/security/app-headers.mjs";

const preview = resolvePreviewConfiguration({
  previewOrigin: process.env.NEXT_PUBLIC_LAB_PREVIEW_ORIGIN,
  appOrigin: process.env.NEXT_PUBLIC_LAB_APP_ORIGIN,
  mode: process.env.NEXT_PUBLIC_LAB_PREVIEW_MODE,
  vercelEnvironment: process.env.VERCEL_ENV,
  vercel: process.env.VERCEL,
  deployment: deploymentMarker(process.env),
});
// A declared release build fails here rather than shipping blocked or local execution.
assertReleaseConfiguration(preview, process.env.LAB_RELEASE_PROFILE);
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_LAB_PREVIEW_CONFIGURATION: JSON.stringify(preview), NEXT_PUBLIC_LAB_BUILD_ID: labBuildIdentity() },
  async headers() {
    return applicationHeaders(preview);
  },
};
export default nextConfig;

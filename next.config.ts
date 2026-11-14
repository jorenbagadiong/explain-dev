import type { NextConfig } from "next";
import { previewSecurityHeaders } from "./preview-host/policy.mjs";
import { resolvePreviewConfiguration } from "./preview-host/config.mjs";
import { labBuildIdentity } from "./scripts/lab-build.mjs";

const preview = resolvePreviewConfiguration({
  previewOrigin: process.env.NEXT_PUBLIC_LAB_PREVIEW_ORIGIN,
  appOrigin: process.env.NEXT_PUBLIC_LAB_APP_ORIGIN,
  mode: process.env.NEXT_PUBLIC_LAB_PREVIEW_MODE,
  vercelEnvironment: process.env.VERCEL_ENV,
  vercel: process.env.VERCEL,
});
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_LAB_PREVIEW_CONFIGURATION: JSON.stringify(preview), NEXT_PUBLIC_LAB_BUILD_ID: labBuildIdentity() },
  async headers() {
    const frameSource = preview.mode === 'blocked' ? "'none'" : preview.origin ?? "'self'";
    return [
      { source: "/lab-runtime/:path*", headers: previewSecurityHeaders(["'self'"]) },
      { source: "/practice/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-src ${frameSource}` }] },
    ];
  },
};
export default nextConfig;

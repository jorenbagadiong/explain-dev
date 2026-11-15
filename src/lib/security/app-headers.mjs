// Response headers for the Next.js application (not the isolated preview host).
// Plain ESM so next.config.ts, Vitest and release tooling share one definition.
import { previewSecurityHeaders } from "../../../preview-host/policy.mjs";

// Next applies every matching rule. These two sources are disjoint, so each path gets exactly one CSP.
export const APP_PATH_SOURCE = "/:path((?!lab-runtime/).*)";
export const LAB_RUNTIME_SOURCE = "/lab-runtime/:path*";

export const APP_PERMISSIONS_POLICY = [
  "accelerometer=()",
  "camera=()",
  "display-capture=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "payment=()",
  "usb=()",
].join(", ");

export const HSTS_VALUE = "max-age=31536000";

/**
 * Directives that ordinary pages can enforce without nonces. Script and style
 * restrictions are intentionally absent: statically generated App Router pages
 * and the theme bootstrap rely on inline scripts (see docs/ed-025/security-headers.md).
 * @param {string} frameSource
 */
export function applicationContentSecurityPolicy(frameSource) {
  if (!/^(?:'none'|'self'|https?:\/\/[a-z0-9.-]+(?::\d{1,5})?)$/.test(frameSource)) throw new Error("Invalid frame-src source");
  return ["base-uri 'self'", "object-src 'none'", "form-action 'self'", "frame-ancestors 'none'", `frame-src ${frameSource}`].join("; ");
}

/** The only frame any application document may load: the configured Coding Lab preview. */
export function previewFrameSource(preview) {
  return preview.mode === "blocked" ? "'none'" : preview.origin ?? "'self'";
}

/**
 * Every application page carries the same CSP. A document keeps the CSP it was loaded with
 * across client-side navigation, so a lesson that soft-navigates to Practice must already
 * allow the preview frame; a per-route frame-src would block the Coding Lab (ED-025 finding).
 * @param {{ mode: string, origin?: string | null }} preview resolved preview configuration
 * @returns {{ source: string, headers: { key: string, value: string }[] }[]}
 */
export function applicationHeaders(preview) {
  const headers = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: APP_PERMISSIONS_POLICY },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Content-Security-Policy", value: applicationContentSecurityPolicy(previewFrameSource(preview)) },
  ];
  // Only a validated dedicated configuration proves the app is served from an HTTPS origin.
  if (preview.mode === "dedicated") headers.push({ key: "Strict-Transport-Security", value: HSTS_VALUE });
  return [
    { source: APP_PATH_SOURCE, headers },
    // Same-origin local fallback document: the preview policy, never the application's frame-ancestors 'none'.
    { source: LAB_RUNTIME_SOURCE, headers: previewSecurityHeaders(["'self'"]) },
  ];
}

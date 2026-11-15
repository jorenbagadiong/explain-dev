import { parseOrigin } from "./policy.mjs";

export const isLoopbackOrigin = (value) => {
  try { const url = new URL(value); return ["localhost", "127.0.0.1"].includes(url.hostname); } catch { return false; }
};
/** @param {string} reason @returns {{mode:"blocked",origin:null,url:null,reason:string}} */
const blocked = (reason) => ({ mode: "blocked", origin: null, url: null, reason });

/**
 * Build-environment variables set by common hosting/build platforms. Heuristic, not exhaustive:
 * an undetected host is still covered by LAB_RELEASE_PROFILE=production and the runtime loopback checks.
 */
export const DEPLOYMENT_MARKERS = Object.freeze(["VERCEL", "VERCEL_ENV", "NETLIFY", "CF_PAGES", "RENDER", "RAILWAY_ENVIRONMENT", "AWS_APP_ID", "FLY_APP_NAME"]);
/** @param {Record<string, string | undefined>} env @returns {string | undefined} the first marker name present (never its value) */
export function deploymentMarker(env) {
  return DEPLOYMENT_MARKERS.find((name) => typeof env[name] === "string" && env[name] !== "");
}

/** @typedef {{mode:"blocked",origin:null,url:null,reason:string} | {mode:"same-origin",origin:null,url:string} | {mode:"dedicated-local",origin:string,url:string} | {mode:"dedicated",origin:string,appOrigin:string,url:string}} PreviewConfiguration */
/** @param {{previewOrigin?:string, appOrigin?:string, mode?:string, vercelEnvironment?:string, vercel?:string, deployment?:string}} [options] @returns {PreviewConfiguration} */
// Pure and shared by the build configuration and tests. Raw invalid values never enter the public bundle.
export function resolvePreviewConfiguration({ previewOrigin, appOrigin, mode, vercelEnvironment, vercel, deployment } = {}) {
  if (mode && !["local", "production"].includes(mode)) return blocked("invalid-mode");
  if (mode === "local" && (vercelEnvironment || vercel || deployment)) return blocked("local-deployment");
  if (mode === "local" && appOrigin) {
    // A local build that names a public app origin is a deployment-intended build: never run the fallback.
    try { if (!isLoopbackOrigin(parseOrigin(appOrigin))) return blocked("local-origin"); } catch { return blocked("invalid-origin"); }
  }
  if (mode === "local") {
    if (!previewOrigin) return { mode: "same-origin", origin: null, url: "/lab-runtime/preview.html" };
    try {
      const origin = parseOrigin(previewOrigin);
      return isLoopbackOrigin(origin) ? { mode: "dedicated-local", origin, url: `${origin}/preview.html` } : blocked("local-origin");
    } catch { return blocked("invalid-origin"); }
  }
  if (!previewOrigin || !appOrigin) return blocked("missing-origin");
  try {
    const origin = parseOrigin(previewOrigin), parent = parseOrigin(appOrigin);
    const host = new URL(origin), app = new URL(parent);
    if (host.protocol !== "https:" || app.protocol !== "https:" || isLoopbackOrigin(origin) || isLoopbackOrigin(parent)) return blocked("production-https");
    if (origin === parent || host.hostname === app.hostname) return blocked("same-origin");
    // Conservative, no remotely fetched suffix logic: require clearly separate domain suffixes.
    // This can reject some safe public-suffix hosting pairs; see the release checklist.
    if (host.hostname.split('.').slice(-2).join('.') === app.hostname.split('.').slice(-2).join('.')) return blocked("same-site");
    return { mode: "dedicated", origin, appOrigin: parent, url: `${origin}/preview.html` };
  } catch { return blocked("invalid-origin"); }
}

export const RELEASE_PROFILES = Object.freeze(["production"]);

/**
 * Declared release builds (LAB_RELEASE_PROFILE=production) must resolve to the dedicated
 * cross-site configuration; anything else fails the build instead of shipping blocked execution.
 * @param {PreviewConfiguration} config @param {string | undefined} releaseProfile
 */
export function assertReleaseConfiguration(config, releaseProfile) {
  if (releaseProfile === undefined || releaseProfile === "") return;
  if (!RELEASE_PROFILES.includes(releaseProfile)) throw new Error("LAB_RELEASE_PROFILE must be \"production\" when set.");
  if (config.mode !== "dedicated") throw new Error(`LAB_RELEASE_PROFILE=production requires a dedicated HTTPS preview configuration (resolved: ${config.mode}${"reason" in config ? `, ${config.reason}` : ""}).`);
}

export const PREVIEW_HOST_PROFILES = Object.freeze(["development", "local", "production"]);

/**
 * Validates the preview host's parent allowlist for a build profile. Messages name
 * positions and rules, never raw environment values.
 * @param {{ profile: string, parentOrigins: readonly string[], deployment?: string, releaseProfile?: string }} options
 * @returns {string[]} problems; empty when the build may proceed
 */
export function previewHostProfileProblems({ profile, parentOrigins, deployment, releaseProfile }) {
  const problems = [];
  if (!PREVIEW_HOST_PROFILES.includes(profile)) return ["Unknown preview-host profile."];
  if (!parentOrigins.length) problems.push("At least one parent origin is required.");
  if (releaseProfile && releaseProfile !== "production") problems.push("LAB_RELEASE_PROFILE must be \"production\" when set.");
  if (profile !== "production") {
    if (deployment) problems.push(`The ${profile} profile cannot build in a hosting environment (${deployment} is set).`);
    if (releaseProfile) problems.push(`The ${profile} profile cannot be combined with LAB_RELEASE_PROFILE.`);
    parentOrigins.forEach((origin, index) => { if (!isLoopbackOrigin(origin)) problems.push(`Parent origin #${index + 1} must be http://localhost or http://127.0.0.1 for the ${profile} profile.`); });
  } else {
    parentOrigins.forEach((origin, index) => {
      if (isLoopbackOrigin(origin) || !origin.startsWith("https://")) problems.push(`Parent origin #${index + 1} must be a public https:// origin for a production preview host; use --local for loopback testing.`);
    });
  }
  return problems;
}

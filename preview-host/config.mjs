import { parseOrigin } from "./policy.mjs";

export const isLoopbackOrigin = (value) => {
  try { const url = new URL(value); return ["localhost", "127.0.0.1"].includes(url.hostname); } catch { return false; }
};
/** @param {string} reason @returns {{mode:"blocked",origin:null,url:null,reason:string}} */
const blocked = (reason) => ({ mode: "blocked", origin: null, url: null, reason });

/** @typedef {{mode:"blocked",origin:null,url:null,reason:string} | {mode:"same-origin",origin:null,url:string} | {mode:"dedicated-local",origin:string,url:string} | {mode:"dedicated",origin:string,appOrigin:string,url:string}} PreviewConfiguration */
/** @param {{previewOrigin?:string, appOrigin?:string, mode?:string, vercelEnvironment?:string, vercel?:string}} [options] @returns {PreviewConfiguration} */
// Pure and shared by the build configuration and tests. Raw invalid values never enter the public bundle.
export function resolvePreviewConfiguration({ previewOrigin, appOrigin, mode, vercelEnvironment, vercel } = {}) {
  if (mode && !["local", "production"].includes(mode)) return blocked("invalid-mode");
  if (mode === "local" && (vercelEnvironment || vercel)) return blocked("local-deployment");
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

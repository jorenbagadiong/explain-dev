import { isLoopbackOrigin, resolvePreviewConfiguration } from "../../../preview-host/config.mjs";

export { resolvePreviewConfiguration };
export type PreviewTarget =
  | { mode: "dedicated"; origin: string; appOrigin: string; url: string }
  | { mode: "dedicated-local"; origin: string; url: string }
  | { mode: "same-origin"; origin: null; url: string }
  | { mode: "blocked"; origin: null; url: null; reason: string };

// Compatibility export for callers/tests. Defaults fail closed; local fallback requires explicit mode.
export function resolvePreviewTarget(origin: string | undefined, mode?: string, appOrigin?: string): PreviewTarget {
  return resolvePreviewConfiguration({ previewOrigin: origin, mode, appOrigin });
}
function configuredTarget(): PreviewTarget {
  try {
    const value: unknown = JSON.parse(process.env.NEXT_PUBLIC_LAB_PREVIEW_CONFIGURATION ?? 'null');
    if (!value || typeof value !== 'object' || !('mode' in value)) return { mode: 'blocked', origin: null, url: null, reason: 'missing-origin' };
    if (!["blocked", "same-origin", "dedicated-local", "dedicated"].includes(String(value.mode))) return { mode: "blocked", origin: null, url: null, reason: "configuration" };
    const input = value as PreviewTarget;
    if (input.mode === 'blocked') return { mode: 'blocked', origin: null, url: null, reason: 'configuration' };
    return resolvePreviewTarget(input.origin ?? undefined, input.mode === 'dedicated' ? 'production' : 'local', input.mode === 'dedicated' ? input.appOrigin : undefined);
  } catch { return { mode: 'blocked', origin: null, url: null, reason: 'configuration' }; }
}
export const LAB_PREVIEW_TARGET = configuredTarget();
export function previewTargetAllowed(target: PreviewTarget, parentOrigin: string): boolean {
  return target.mode === 'dedicated' ? parentOrigin === target.appOrigin : target.mode !== 'blocked' && isLoopbackOrigin(parentOrigin);
}

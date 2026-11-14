import { describe, expect, it } from "vitest";
import { resolvePreviewConfiguration } from "../../../preview-host/config.mjs";
import { previewTargetAllowed, resolvePreviewTarget } from "./preview-target";
import { isHelloMessage, isIncompatibleHello, isProbeMessage, isReadyMessage, isInitMessage, LAB_BUILD_ID, LAB_CHANNEL, LAB_PROTOCOL_VERSION } from "./protocol";
const production = { previewOrigin: 'https://sandbox.example.net', appOrigin: 'https://learn.example.com' };
const envelope = { channel: LAB_CHANNEL, version: LAB_PROTOCOL_VERSION, buildId: LAB_BUILD_ID, session: '00000000-0000-4000-8000-000000000001', runId: 1 };
describe('release configuration fails closed', () => {
  it('requires both exact HTTPS production origins and a separate site', () => {
    expect(resolvePreviewConfiguration(production).mode).toBe('dedicated');
    expect(resolvePreviewConfiguration().mode).toBe('blocked');
    expect(resolvePreviewConfiguration({ previewOrigin: production.previewOrigin }).mode).toBe('blocked');
    expect(resolvePreviewConfiguration({ ...production, previewOrigin: production.appOrigin }).mode).toBe('blocked');
    expect(resolvePreviewConfiguration({ ...production, previewOrigin: 'https://lab.example.com' }).mode).toBe('blocked');
  });
  it.each(['https://user:secret@sandbox.example.net','https://sandbox.example.net/path','https://*.example.net','https://SANDBOX.example.net','https://sandbox.example.net/','javascript:alert(1)','http://evil.example.net','http://localhost:4100'])('rejects unsafe production origin %s without exposing it', previewOrigin => {
    const config = resolvePreviewConfiguration({ ...production, previewOrigin }); expect(config.mode).toBe('blocked'); expect(JSON.stringify(config)).not.toContain(previewOrigin);
  });
  it('allows explicit local loopback use but never a public local-profile deployment', () => {
    expect(resolvePreviewConfiguration({ mode: 'local' }).mode).toBe('same-origin');
    const target = resolvePreviewTarget('http://127.0.0.1:4100','local'); expect(target.mode).toBe('dedicated-local');
    expect(previewTargetAllowed(target,'http://localhost:3118')).toBe(true);
    expect(previewTargetAllowed(target,'https://learn.example.com')).toBe(false);
    for (const vercelEnvironment of ['preview','production','development']) expect(resolvePreviewConfiguration({ mode:'local',vercelEnvironment }).mode).toBe('blocked');
    expect(resolvePreviewConfiguration({ mode:'local',vercel:'1' }).mode).toBe('blocked');
    expect(resolvePreviewConfiguration({ mode:'local', previewOrigin:'https://sandbox.example.net' }).mode).toBe('blocked');
    const dedicated = resolvePreviewTarget(production.previewOrigin,'production',production.appOrigin);
    expect(previewTargetAllowed(dedicated,production.appOrigin)).toBe(true); expect(previewTargetAllowed(dedicated,'https://other.example.com')).toBe(false);
  });
});
describe('source-free build handshake schema', () => {
  it('accepts only a versioned build identity and nonce envelope', () => {
    expect(LAB_BUILD_ID).toMatch(/^[0-9a-f]{64}$/);
    expect(isHelloMessage({ channel:LAB_CHANNEL,version:LAB_PROTOCOL_VERSION,type:'hello',buildId:LAB_BUILD_ID })).toBe(true);
    expect(isProbeMessage({ ...envelope,type:'probe' })).toBe(true); expect(isReadyMessage({ ...envelope,type:'ready' })).toBe(true);
    expect(isProbeMessage({ ...envelope,type:'probe',file:{name:'App.tsx',code:'source'} })).toBe(false);
    expect(isReadyMessage({ ...envelope,type:'ready',session:'stale' })).toBe(false);
  });
  it.each([undefined, '', 'old', 'f'.repeat(64), 123])('rejects missing, malformed or different runtime identity %s', buildId => {
    expect(isIncompatibleHello({ channel:LAB_CHANNEL,version:LAB_PROTOCOL_VERSION,type:'hello',buildId })).toBe(true);
  });
  it.each([undefined, '5', 4, 6])('rejects missing, malformed, old or newer protocol %s', version => {
    expect(isIncompatibleHello({ channel:LAB_CHANNEL,version,type:'hello',buildId:LAB_BUILD_ID })).toBe(true);
  });
  it('keeps source validation in init and rejects unverified initializers', () => {
    const init = { ...envelope,type:'init',theme:'dark',file:{name:'App.tsx',code:''} }; expect(isInitMessage(init)).toBe(true);
    expect(isInitMessage({ ...init,buildId:undefined })).toBe(false); expect(isInitMessage({ ...init,capability:'extra' })).toBe(false);
  });
});

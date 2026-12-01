import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import type { SummaryProvider } from './jobs-summary-provider';

const payload = { from: ' From Ω ', to: ' To 雪 ', subject: ' Subject é ', html: ' <p>雪 &amp; é</p> ' };
const errorNames = ['missing_required_field', 'invalid_access', 'invalid_parameter', 'invalid_region', 'rate_limit_exceeded', 'missing_api_key', 'invalid_api_Key', 'invalid_from_address', 'validation_error', 'not_found', 'method_not_allowed', 'application_error', 'internal_server_error'];

function fixture() {
  const env: Record<string, string | undefined> = {};
  const read = vi.fn((name: string) => env[name]);
  const send = vi.fn(); const construct = vi.fn(); const fetch = vi.fn(() => { throw new Error('Unexpected fetch'); });
  let constructorError: Error | undefined;
  class FakeResend {
    emails = { send };
    constructor(key: string) { construct(key); if (constructorError) throw constructorError; }
  }
  const source = readFileSync(resolve('supabase/functions/_shared/jobs-summary-provider.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  runInNewContext(compiled, {
    module, exports: module.exports, fetch, Deno: { env: { get: read } },
    require: (specifier: string) => { if (specifier === 'npm:resend@4.0.0') return { Resend: FakeResend }; throw new Error('Unexpected import'); },
  }, { filename: 'jobs-summary-provider.ts' });
  const imported = module.exports as { createSummaryProvider(): SummaryProvider };
  return { env, read, send, construct, fetch, imported, setConstructorError: (error: Error) => { constructorError = error; } };
}

describe('summary provider', () => {
  it('does not read configuration or construct at import or factory time', () => {
    const f = fixture(); expect(f.read).not.toHaveBeenCalled(); expect(f.construct).not.toHaveBeenCalled();
    f.imported.createSummaryProvider(); expect(f.read).not.toHaveBeenCalled(); expect(f.construct).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled(); expect(f.fetch).not.toHaveBeenCalled();
  });
  it('forwards the payload and accepts a nonempty provider id', async () => {
    const f = fixture(); f.env.RESEND_API_KEY = 'mock-one'; f.send.mockResolvedValue({ data: { id: 'message' }, error: null });
    await expect(f.imported.createSummaryProvider().send(payload)).resolves.toEqual({ kind: 'accepted', id: 'message' });
    expect(f.construct).toHaveBeenCalledTimes(1); expect(f.construct).toHaveBeenCalledWith('mock-one'); expect(f.send).toHaveBeenCalledTimes(1); expect(f.send).toHaveBeenCalledWith({ from: payload.from, to: [payload.to], subject: payload.subject, html: payload.html }); expect(f.fetch).not.toHaveBeenCalled();
  });
  it.each([undefined, ''])('rejects a missing or empty setting locally', async key => {
    const f = fixture(); f.env.RESEND_API_KEY = key;
    await expect(f.imported.createSummaryProvider().send(payload)).resolves.toEqual({ kind: 'rejected', definite: true });
    expect(f.construct).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
  });
  it.each(errorNames)('maps remote error %s to unknown', async name => {
    const f = fixture(); f.env.RESEND_API_KEY = 'mock-one'; f.send.mockResolvedValue({ data: null, error: { name, message: 'mock error' } });
    await expect(f.imported.createSummaryProvider().send(payload)).resolves.toEqual({ kind: 'unknown' }); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it.each([
    { data: null, error: null }, { data: { id: 'message' }, error: { name: 'error' } },
    { data: {}, error: null }, { data: { id: '' }, error: null }, { data: { id: 123 }, error: null },
    null, undefined, 'scalar', 123,
  ])('maps malformed resolution %j to unknown', async response => {
    const f = fixture(); f.env.RESEND_API_KEY = 'mock-one'; f.send.mockResolvedValue(response);
    await expect(f.imported.createSummaryProvider().send(payload)).resolves.toEqual({ kind: 'unknown' }); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it('propagates constructor errors', async () => {
    const f = fixture(); f.env.RESEND_API_KEY = 'mock-one'; const error = new Error('constructor'); f.setConstructorError(error);
    await expect(f.imported.createSummaryProvider().send(payload)).rejects.toBe(error); expect(f.send).not.toHaveBeenCalled();
  });
  it('propagates send errors', async () => {
    const f = fixture(); f.env.RESEND_API_KEY = 'mock-one'; const error = new Error('send'); f.send.mockRejectedValue(error);
    await expect(f.imported.createSummaryProvider().send(payload)).rejects.toBe(error); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it.each([['mock-one', true], [undefined, false], ['', false]])('checks local presence during prepare', async (key, ok) => {
    const f = fixture(); f.env.RESEND_API_KEY = key;
    await expect(f.imported.createSummaryProvider().prepare()).resolves.toEqual({ ok }); expect(f.construct).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
  });
  it('reads the current setting for each send', async () => {
    const f = fixture(); const provider = f.imported.createSummaryProvider(); f.send.mockResolvedValue({ data: { id: 'message' }, error: null });
    f.env.RESEND_API_KEY = 'mock-one'; await provider.send(payload); f.env.RESEND_API_KEY = 'mock-two'; await provider.send(payload);
    expect(f.construct).toHaveBeenNthCalledWith(1, 'mock-one'); expect(f.construct).toHaveBeenNthCalledWith(2, 'mock-two'); expect(f.send).toHaveBeenCalledTimes(2); expect(f.read).toHaveBeenCalledTimes(2);
  });
});

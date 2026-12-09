// Shared test setup: a fake Storno API behind global fetch, and scratch files.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.STORNO_BASE_URL = 'http://api.test';
process.env.STORNO_TOKEN = 'test-token';
process.env.STORNO_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
delete process.env.STORNO_ALLOW_LOCAL_FILES;
delete process.env.STORNO_PUBLIC_URL;

export const COMPANY_ID = process.env.STORNO_COMPANY_ID;
export const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< >>\nendobj\ntrailer\n<< >>\n%%EOF\n');

const realFetch = globalThis.fetch;

/**
 * Replace global fetch for calls to the fake API. `respond(call)` returns
 * { status, json }. Calls to any other host go to the real fetch.
 * Returns the list of recorded API calls.
 */
export function mockApi(respond) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('http://api.test')) return realFetch(input, init);
    const call = { url, method: init.method ?? 'GET', headers: init.headers ?? {}, form: null };
    if (init.body instanceof FormData) {
      call.form = {};
      for (const [key, value] of init.body.entries()) {
        call.form[key] = typeof value === 'string' ? value : { name: value.name, bytes: Buffer.from(await value.arrayBuffer()) };
      }
    }
    calls.push(call);
    const { status = 200, json = {} } = respond(call) ?? {};
    return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}

export function restoreFetch() {
  globalThis.fetch = realFetch;
}

export function scratchFile(name, content) {
  const dir = mkdtempSync(join(tmpdir(), 'storno-cli-test-'));
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

export async function tool(name) {
  const { allTools } = await import('../dist/server.js');
  const found = allTools.find((t) => t.name === name);
  if (!found) throw new Error(`No tool named ${name}`);
  return found;
}

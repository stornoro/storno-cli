import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { COMPANY_ID, PDF_BYTES, mockApi, restoreFetch, tool } from './helpers.mjs';
import { setHosted } from '../dist/hosted.js';
import { sessionContext } from '../dist/context.js';
import { handleUploadRequest } from '../dist/upload-endpoint.js';
import { TICKET_MAX_ATTEMPTS, TICKET_TTL_MS, clearUploadTickets, createUploadTicket, ticketState } from '../dist/upload-tickets.js';

let server;
let base;

before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    handleUploadRequest(req, res, url.pathname.slice('/upload/'.length));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
afterEach(() => {
  restoreFetch();
  setHosted(false);
  clearUploadTickets();
});

/** Call a tool the way the hosted server does: session token and public address in context. */
function hostedCall(name, args, token = 'session-token') {
  setHosted(true);
  return sessionContext.run({ token, publicBaseUrl: base }, async () => (await tool(name)).handler(args));
}

function pdfForm(name = 'balanta.pdf', bytes = PDF_BYTES, field = 'file') {
  const form = new FormData();
  form.append(field, new Blob([bytes]), name);
  return form;
}

const accepted = { filename: 'balanta.pdf', success: true, id: '22222222-2222-4222-8222-222222222222', year: 2026, month: 10, status: 'pending', totalAccounts: null };

test('hosted balance_upload without a file returns an upload link and uploads nothing', async () => {
  const calls = mockApi(() => ({}));
  const out = JSON.parse(await hostedCall('balance_upload', {}));
  assert.match(out.uploadUrl, new RegExp(`^${base}/upload/[A-Za-z0-9_-]{43}$`));
  assert.equal(out.expiresInMinutes, 10);
  assert.equal(out.accepts, 'PDF, up to 10 MB');
  assert.match(out.next.join(' '), /balance_list/);
  assert.equal(calls.length, 0);
});

test('the link shows a page, takes the PDF and forwards it with the session token', async () => {
  const calls = mockApi(() => ({ status: 201, json: { results: [accepted] } }));
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));

  const page = await fetch(uploadUrl);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.match(await page.text(), /Balanță de verificare \(PDF\)/);

  const res = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.data, { results: [accepted] });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://api.test/api/v1/balances/upload');
  assert.equal(calls[0].headers['Authorization'], 'Bearer session-token');
  assert.equal(calls[0].headers['X-Company'], COMPANY_ID);
  assert.equal(calls[0].form['files[]'].name, 'balanta.pdf');
  assert.deepEqual(calls[0].form['files[]'].bytes, PDF_BYTES);
});

test('a link works for one successful upload', async () => {
  const calls = mockApi(() => ({ status: 201, json: { results: [accepted] } }));
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));
  assert.equal((await fetch(uploadUrl, { method: 'POST', body: pdfForm() })).status, 200);

  const again = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(again.status, 410);
  assert.match((await again.json()).error, /already uploaded through this link/);
  assert.equal((await fetch(uploadUrl)).status, 410);
  assert.equal(calls.length, 1);
});

test('a file the API refuses leaves the link usable, up to the attempt limit', async () => {
  const refused = { filename: 'balanta.pdf', success: false, error: 'Failed to parse PDF: x', code: 'PARSE_ERROR' };
  const calls = mockApi(() => ({ status: 201, json: { results: [refused] } }));
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));

  for (let i = 0; i < TICKET_MAX_ATTEMPTS; i++) {
    const res = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.data.results[0].code, 'PARSE_ERROR');
  }
  const last = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(last.status, 410);
  assert.equal(calls.length, TICKET_MAX_ATTEMPTS);
});

test('wrong type, fake PDF, oversized and malformed uploads never reach the API', async () => {
  const calls = mockApi(() => ({}));
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));

  const xlsx = await fetch(uploadUrl, { method: 'POST', body: pdfForm('balanta.xlsx') });
  assert.equal(xlsx.status, 422);
  assert.equal((await xlsx.json()).code, 'INVALID_TYPE');

  const fake = await fetch(uploadUrl, { method: 'POST', body: pdfForm('balanta.pdf', Buffer.from('not a pdf')) });
  assert.equal(fake.status, 422);
  assert.match((await fake.json()).error, /is not a PDF file/);

  const big = await fetch(uploadUrl, { method: 'POST', body: pdfForm('mare.pdf', Buffer.concat([PDF_BYTES, Buffer.alloc(10 * 1024 * 1024 + 70 * 1024)])) });
  assert.equal(big.status, 413);
  assert.equal((await big.json()).code, 'FILE_TOO_LARGE');

  const json = await fetch(uploadUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(json.status, 415);

  const noFile = new FormData();
  noFile.append('other', 'x');
  assert.equal((await fetch(uploadUrl, { method: 'POST', body: noFile })).status, 400);

  assert.equal((await fetch(uploadUrl, { method: 'DELETE' })).status, 405);
  assert.equal(calls.length, 0);
  // None of these counted against the link
  assert.equal(ticketState(uploadUrl.split('/').pop()).ticket.attempts, 0);
});

test('unknown and expired links are refused', async () => {
  const calls = mockApi(() => ({}));
  const unknown = await fetch(`${base}/upload/nope`, { method: 'POST', body: pdfForm() });
  assert.equal(unknown.status, 404);
  assert.equal((await fetch(`${base}/upload/nope`)).status, 404);

  const spec = { tool: 't', apiPath: '/x', fieldName: 'file', companyId: COMPANY_ID, extensions: ['pdf'], maxBytes: 1024, title: 'T', followUp: 'x' };
  const old = createUploadTicket(spec, 'tok', Date.now() - TICKET_TTL_MS - 1);
  const expired = await fetch(`${base}/upload/${old.id}`, { method: 'POST', body: pdfForm() });
  assert.equal(expired.status, 410);
  assert.match((await expired.json()).error, /expired/);
  assert.equal(ticketState(old.id).state, 'unknown');
  assert.equal(calls.length, 0);
});

test('API errors come back on the link: expired session, plan, permission', async () => {
  let status = 401;
  let json = { message: 'Expired JWT Token' };
  mockApi(() => ({ status, json }));
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));

  const expired = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(expired.status, 401);
  assert.match((await expired.json()).error, /session that asked for this link has expired/);

  status = 402;
  json = { error: 'Reports are not available on your plan.', code: 'PLAN_LIMIT' };
  const plan = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(plan.status, 402);
  assert.equal((await plan.json()).code, 'PLAN_LIMIT');

  status = 403;
  json = { error: 'Permission denied' };
  const denied = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, 'Permission denied');
});

test('a crash page of the API is not shown on the link', async () => {
  const { uploadUrl } = JSON.parse(await hostedCall('balance_upload', {}));
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) =>
    String(input).startsWith('http://api.test')
      ? new Response('<!DOCTYPE html><html>' + 'x'.repeat(5000), { status: 500, headers: { 'content-type': 'text/html' } })
      : real(input, init);
  const res = await fetch(uploadUrl, { method: 'POST', body: pdfForm() });
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, 'The Storno API could not store the file (HTTP 500). Nothing was uploaded; try again later.');
});

test('hosted import_upload keeps importType and source in the link', async () => {
  const calls = mockApi(() => ({ status: 201, json: { id: 'job-1', status: 'preview' } }));
  const out = JSON.parse(await hostedCall('import_upload', { importType: 'clients', source: 'generic' }));
  assert.equal(out.accepts, 'CSV, XLSX, XML, ZIP, up to 20 MB');

  const res = await fetch(out.uploadUrl, { method: 'POST', body: pdfForm('clienti.csv', Buffer.from('name;cui\nExemplu SRL;RO00000000\n')) });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { id: 'job-1', status: 'preview' });
  assert.equal(calls[0].url, 'http://api.test/api/v1/import/upload');
  assert.equal(calls[0].form.importType, 'clients');
  assert.equal(calls[0].form.source, 'generic');
  assert.equal(calls[0].form.file.name, 'clienti.csv');
});

test('hosted borderou_upload keeps its form fields in the link', async () => {
  const calls = mockApi(() => ({ status: 201, json: { transactions: [] } }));
  const out = JSON.parse(await hostedCall('borderou_upload', { sourceType: 'bank_statement', provider: 'generic_bank', currency: 'EUR', bankAccountId: 'acc-1' }));
  assert.equal(out.accepts, 'CSV, XLSX, XLS, PDF, up to 20 MB');

  const res = await fetch(out.uploadUrl, { method: 'POST', body: pdfForm('extras.pdf') });
  assert.equal(res.status, 200);
  assert.equal(calls[0].url, 'http://api.test/api/v1/borderou/upload');
  assert.deepEqual(
    { sourceType: calls[0].form.sourceType, provider: calls[0].form.provider, currency: calls[0].form.currency, bankAccountId: calls[0].form.bankAccountId },
    { sourceType: 'bank_statement', provider: 'generic_bank', currency: 'EUR', bankAccountId: 'acc-1' },
  );
  assert.equal(calls[0].form.file.name, 'extras.pdf');
});

test('local import_upload and borderou_upload still need filePath', async () => {
  const calls = mockApi(() => ({}));
  assert.match(await (await tool('import_upload')).handler({ importType: 'clients', source: 'generic' }), /^Error: filePath is required/);
  assert.match(await (await tool('borderou_upload')).handler({ sourceType: 'borderou', provider: 'x' }), /^Error: filePath is required/);
  assert.equal(calls.length, 0);
});

test('without a public address no link is issued', async () => {
  setHosted(true);
  const out = await sessionContext.run({ token: 'session-token' }, async () => (await tool('balance_upload')).handler({}));
  assert.match(out, /^Error: this server does not know its public address/);
});

test('the upload page escapes the ticket title', async () => {
  const spec = { tool: 't', apiPath: '/x', fieldName: 'file', companyId: COMPANY_ID, extensions: ['pdf'], maxBytes: 1024 * 1024, title: '<script>alert(1)</script>', followUp: 'x' };
  const t = createUploadTicket(spec, 'tok');
  const html = await (await fetch(`${base}/upload/${t.id}`)).text();
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

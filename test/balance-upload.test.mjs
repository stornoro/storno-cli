import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { COMPANY_ID, PDF_BYTES, mockApi, restoreFetch, scratchFile, tool } from './helpers.mjs';
import { annotationsFor } from '../dist/annotations.js';

const balanceUpload = await tool('balance_upload');
afterEach(restoreFetch);

const accepted = {
  filename: 'balanta.pdf',
  success: true,
  id: '22222222-2222-4222-8222-222222222222',
  year: 2026,
  month: 10,
  status: 'pending',
  totalAccounts: null,
};

test('sends the PDF as files[] for the company and reports the stored balance', async () => {
  const calls = mockApi(() => ({ status: 201, json: { results: [accepted] } }));
  const path = scratchFile('balanta.pdf', PDF_BYTES);

  const out = await balanceUpload.handler({ filePath: path });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://api.test/api/v1/balances/upload');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers['X-Company'], COMPANY_ID);
  assert.equal(calls[0].headers['Authorization'], 'Bearer test-token');
  assert.deepEqual(Object.keys(calls[0].form), ['files[]']);
  assert.equal(calls[0].form['files[]'].name, 'balanta.pdf');
  assert.deepEqual(calls[0].form['files[]'].bytes, PDF_BYTES);

  // The JSON block is the API answer, field for field
  const json = JSON.parse(out.slice(0, out.indexOf('\n\n')));
  assert.deepEqual(json, { results: [accepted] });
  assert.match(out, /stored for 2026-10, status pending/);
  assert.match(out, /balance_list with year 2026/);
  assert.match(out, /balance_rows with id 22222222-2222-4222-8222-222222222222/);
});

test('companyId overrides the default company', async () => {
  const calls = mockApi(() => ({ status: 201, json: { results: [accepted] } }));
  const other = '33333333-3333-4333-8333-333333333333';
  await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES), companyId: other });
  assert.equal(calls[0].headers['X-Company'], other);
});

test('a missing file is reported without calling the API', async () => {
  const calls = mockApi(() => ({}));
  const out = await balanceUpload.handler({ filePath: '/nonexistent/dir/balanta.pdf' });
  assert.match(out, /^Error: File not found: \/nonexistent\/dir\/balanta\.pdf/);
  assert.equal(calls.length, 0);
});

test('a missing filePath is an error when the connector runs locally', async () => {
  const calls = mockApi(() => ({}));
  const out = await balanceUpload.handler({});
  assert.match(out, /^Error: filePath is required/);
  assert.equal(calls.length, 0);
});

test('a file that is not a PDF is refused before the upload', async () => {
  const calls = mockApi(() => ({}));
  const byExtension = await balanceUpload.handler({ filePath: scratchFile('balanta.xlsx', PDF_BYTES) });
  assert.match(byExtension, /^Error: balanta\.xlsx is not a PDF/);
  const byContent = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', 'cont;debit;credit\n') });
  assert.match(byContent, /^Error: balanta\.pdf has the \.pdf extension but is not a PDF file/);
  const empty = await balanceUpload.handler({ filePath: scratchFile('gol.pdf', '') });
  assert.match(empty, /^Error: gol\.pdf is empty/);
  assert.equal(calls.length, 0);
});

test('company not found', async () => {
  mockApi(() => ({ status: 404, json: { error: 'Company not found.' } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.match(out, /^Error 404: Company not found\./);
  assert.match(out, /companies_list/);
});

test('missing permission', async () => {
  mockApi(() => ({ status: 403, json: { error: 'Permission denied' } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.match(out, /^Error 403: Permission denied\./);
  assert.match(out, /report\.view/);
});

test('plan without reports', async () => {
  mockApi(() => ({ status: 402, json: { error: 'Reports are not available on your plan.', code: 'PLAN_LIMIT' } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.match(out, /^Error 402 \(PLAN_LIMIT\)/);
});

test('a balance the API already parsed is reported as completed', async () => {
  mockApi(() => ({ status: 201, json: { results: [{ ...accepted, status: 'completed', totalAccounts: 81 }] } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.match(out, /stored and parsed for 2026-10, status completed\. Read the accounts with balance_rows, id 22222222/);
  assert.doesNotMatch(out, /in the background/);
});

test('a crash page of the API is not echoed back', async () => {
  globalThis.fetch = async () => new Response('<!DOCTYPE html><html>' + 'x'.repeat(5000), { status: 500, headers: { 'content-type': 'text/html' } });
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.match(out, /^Error 500: The Storno API failed while storing the balance/);
  assert.ok(out.length < 300);
});

test('other API errors pass through', async () => {
  mockApi(() => ({ status: 400, json: { error: 'No files uploaded.' } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
  assert.equal(out.split('\n')[0], 'Error 400: No files uploaded.');
});

for (const [code, expected] of [
  ['PARSE_ERROR', /parser could not read the document/],
  ['DUPLICATE_FILE', /already uploaded/],
  ['CUI_MISMATCH', /belongs to another company/],
  ['NO_YEAR', /year of the balance could not be read/],
  ['NO_MONTH', /month of the balance could not be read/],
  ['INVALID_TYPE', /not a PDF/],
  ['FILE_TOO_LARGE', /over 10 MB/],
]) {
  test(`a file refused by the API with ${code} is explained`, async () => {
    const refused = { filename: 'balanta.pdf', success: false, error: 'backend text', code };
    mockApi(() => ({ status: 201, json: { results: [refused] } }));
    const out = await balanceUpload.handler({ filePath: scratchFile('balanta.pdf', PDF_BYTES) });
    assert.deepEqual(JSON.parse(out.slice(0, out.indexOf('\n\n'))), { results: [refused] });
    assert.match(out, new RegExp(`balanta\\.pdf: refused \\(${code}\\)`));
    assert.match(out, expected);
  });
}

test('an unknown refusal code falls back to the API text', async () => {
  mockApi(() => ({ status: 201, json: { results: [{ filename: 'b.pdf', success: false, error: 'Something new.', code: 'NEW_CODE' }] } }));
  const out = await balanceUpload.handler({ filePath: scratchFile('b.pdf', PDF_BYTES) });
  assert.match(out, /b\.pdf: refused \(NEW_CODE\), Something new\./);
});

test('is annotated as a write', () => {
  const a = annotationsFor('balance_upload');
  assert.equal(a.readOnlyHint, false);
  assert.equal(a.destructiveHint, false);
  assert.equal(a.idempotentHint, false);
  assert.equal(a.openWorldHint, false);
});

test('the schema takes filePath and companyId, nothing else', () => {
  assert.deepEqual(Object.keys(balanceUpload.inputSchema.shape).sort(), ['companyId', 'filePath']);
});

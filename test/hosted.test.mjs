import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mockApi, restoreFetch } from './helpers.mjs';
import { allTools, createMcpServer } from '../dist/server.js';
import { LOCAL_PATH_PARAMS, localPathRefusal, publicBaseUrlFromHeaders, setHosted } from '../dist/hosted.js';

afterEach(() => {
  restoreFetch();
  setHosted(false);
  delete process.env.STORNO_ALLOW_LOCAL_FILES;
});

// Arguments whose name looks like a path but are not one.
const NOT_PATHS = new Set(['backup_create.includeFiles']);

test('every path-like argument of every tool is listed in LOCAL_PATH_PARAMS', () => {
  const pathLike = /(path|paths|file|files|dir)$/i;
  for (const t of allTools) {
    const found = Object.keys(t.inputSchema.shape).filter((k) => pathLike.test(k) && !NOT_PATHS.has(`${t.name}.${k}`));
    const listed = LOCAL_PATH_PARAMS[t.name]?.params ?? [];
    assert.deepEqual(found.sort(), [...listed].sort(), `${t.name}: path arguments ${found.join(', ') || 'none'} against listed ${listed.join(', ') || 'none'}`);
  }
  for (const name of Object.keys(LOCAL_PATH_PARAMS)) {
    assert.ok(allTools.some((t) => t.name === name), `${name} is listed but is not a tool`);
  }
});

test('local paths pass when the connector is not hosted', () => {
  assert.equal(localPathRefusal('import_upload', { filePath: '/etc/passwd' }), null);
});

test('hosted: reading and writing paths are refused, with the way out', () => {
  setHosted(true);
  assert.match(localPathRefusal('import_upload', { filePath: '/etc/passwd' }), /Call import_upload again without "filePath": it returns an upload link/);
  assert.match(localPathRefusal('document_generate', { outFile: '/root/x.pdf' }), /again without "outFile"/);
  assert.match(localPathRefusal('declaration_pdf', { attachmentPaths: ['/etc/shadow'], outFile: '/tmp/x' }), /"attachmentPaths", "outFile" are paths/);
  assert.match(localPathRefusal('spv_documents_download', { outputPath: '/root/.bashrc' }), /works only when the connector runs on the user's computer/);
  assert.match(localPathRefusal('agent_sign_pdf', { files: ['/root'] }), /"files" is a path/);
});

test('hosted: a call without a path argument is not refused', () => {
  setHosted(true);
  assert.equal(localPathRefusal('import_upload', { importType: 'clients', source: 'generic' }), null);
  assert.equal(localPathRefusal('document_generate', { type: 'x', outFile: '' }), null);
  assert.equal(localPathRefusal('declaration_pdf', { attachmentPaths: [] }), null);
  assert.equal(localPathRefusal('invoices_list', { filePath: '/etc/passwd' }), null);
});

test('STORNO_ALLOW_LOCAL_FILES=1 keeps local paths on an HTTP server', () => {
  setHosted(true);
  process.env.STORNO_ALLOW_LOCAL_FILES = '1';
  assert.equal(localPathRefusal('import_upload', { filePath: '/etc/passwd' }), null);
});

test('hosted: the server refuses the call before the handler reads the disk', async () => {
  setHosted(true);
  const calls = mockApi(() => ({ status: 201, json: {} }));
  const server = createMcpServer();
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);

  for (const [name, args] of [
    ['import_upload', { filePath: '/etc/passwd', importType: 'clients', source: 'generic' }],
    ['borderou_upload', { filePath: '/etc/passwd', sourceType: 'bank_statement', provider: 'generic_bank' }],
    ['balance_upload', { filePath: '/etc/passwd' }],
    ['document_generate', { type: 'declaratie_incetare_contract', fields: {}, outFile: '/tmp/storno-cli-must-not-exist.pdf' }],
  ]) {
    const res = await client.callTool({ name, arguments: args });
    assert.equal(res.isError, true, name);
    assert.match(res.content[0].text, /runs on a remote server/, name);
  }
  assert.equal(calls.length, 0);
  await client.close();
});

test('public base URL comes from the proxy headers', () => {
  assert.equal(publicBaseUrlFromHeaders({ 'x-forwarded-proto': 'https', 'x-forwarded-host': 'mcp.example.test', host: '127.0.0.1:3100' }), 'https://mcp.example.test');
  assert.equal(publicBaseUrlFromHeaders({ host: '127.0.0.1:3100' }), 'http://127.0.0.1:3100');
  assert.equal(publicBaseUrlFromHeaders({ 'x-forwarded-proto': 'https', 'x-forwarded-host': 'a b/c' }), undefined);
  assert.equal(publicBaseUrlFromHeaders(undefined), undefined);
});

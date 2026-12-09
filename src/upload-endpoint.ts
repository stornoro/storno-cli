/**
 * GET and POST /upload/<ticket> on the HTTP transport: the page where the user chooses
 * the file, and the multipart endpoint that forwards it to the Storno API.
 * See upload-tickets.ts.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { apiRequest, type ApiError } from './client.js';
import { sessionContext } from './context.js';
import { ticketState, type TicketState, type UploadTicket } from './upload-tickets.js';

/** Room for the multipart envelope around the file. */
const ENVELOPE_BYTES = 64 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'",
};

const STATE_MESSAGE: Record<Exclude<TicketState, 'ok'>, { status: number; ro: string; en: string }> = {
  unknown: { status: 404, ro: 'Linkul nu este valabil.', en: 'This upload link is not valid.' },
  expired: { status: 410, ro: 'Linkul a expirat.', en: 'This upload link has expired.' },
  used: { status: 410, ro: 'Fișierul a fost deja încărcat prin acest link.', en: 'A file was already uploaded through this link.' },
  exhausted: { status: 410, ro: 'Linkul a fost folosit de prea multe ori.', en: 'This upload link was tried too many times.' },
};
const ASK_AGAIN_RO = 'Cere-i asistentului un link nou.';
const ASK_AGAIN_EN = 'Ask the assistant for a new link.';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function pageShell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · Storno</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f6f7f9; color: #111827; margin: 0; padding: 48px 16px; }
  main { max-width: 480px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 28px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 8px 0; line-height: 1.5; color: #374151; }
  input[type=file] { display: block; width: 100%; margin: 20px 0 16px; }
  button { background: #2563eb; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-size: 15px; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  ul { padding-left: 18px; }
  .ok { color: #047857; } .err { color: #b91c1c; }
  .muted { color: #6b7280; font-size: 13px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function uploadPage(ticket: UploadTicket): string {
  const accept = ticket.extensions.map((e) => `.${e}`).join(',');
  const minutes = Math.max(1, Math.ceil((ticket.expiresAt - Date.now()) / 60000));
  const maxMb = Math.round(ticket.maxBytes / (1024 * 1024));
  // Backend error codes of the routes behind the links, in the user's language.
  const codes = {
    INVALID_TYPE: 'Fișierul nu este PDF.',
    FILE_TOO_LARGE: 'Fișierul depășește mărimea admisă.',
    DUPLICATE_FILE: 'Acest fișier a mai fost încărcat.',
    PARSE_ERROR: 'Documentul nu a putut fi citit.',
    CUI_MISMATCH: 'CUI-ul din document nu este al firmei selectate.',
    NO_YEAR: 'Anul nu a putut fi citit din document.',
    NO_MONTH: 'Luna nu a putut fi citită din document.',
    PLAN_LIMIT: 'Planul curent nu include această funcție.',
  };
  return pageShell(
    ticket.title,
    `<h1>${esc(ticket.title)}</h1>
<p>Alege fișierul de pe calculator. Ajunge în contul tău Storno, la firma pentru care a fost cerut linkul.</p>
<form id="f">
  <input type="file" id="file" name="file" accept="${esc(accept)}" required>
  <button type="submit" id="send">Încarcă</button>
</form>
<div id="out" role="status"></div>
<p class="muted">Formate: ${esc(ticket.extensions.map((e) => e.toUpperCase()).join(', '))}, cel mult ${maxMb} MB. Linkul mai este valabil ${minutes} min și acceptă o singură încărcare reușită.</p>
<script>
const CODES = ${JSON.stringify(codes)};
const form = document.getElementById('f'), out = document.getElementById('out'), send = document.getElementById('send');
function line(cls, text) { const p = document.createElement('p'); p.className = cls; p.textContent = text; out.appendChild(p); }
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const file = document.getElementById('file').files[0];
  if (!file) return;
  out.textContent = ''; send.disabled = true; send.textContent = 'Se încarcă…';
  let done = false;
  try {
    const body = new FormData(); body.append('file', file);
    const res = await fetch(location.href, { method: 'POST', body });
    const json = await res.json();
    done = json.ok === true;
    const results = json.data && Array.isArray(json.data.results) ? json.data.results : null;
    if (results) {
      for (const r of results) {
        if (r.success) line('ok', r.filename + ': încărcat.');
        else line('err', r.filename + ': ' + (CODES[r.code] || r.error || 'respins.'));
      }
    } else if (json.ok) {
      line('ok', file.name + ': încărcat.');
    } else {
      line('err', CODES[json.code] || json.error || 'Încărcarea nu a reușit.');
    }
    if (done) { line('', 'Te poți întoarce în conversație.'); form.hidden = true; }
  } catch (e) {
    line('err', 'Încărcarea nu a reușit. Verifică legătura la internet și încearcă din nou.');
  }
  if (!done) { send.disabled = false; send.textContent = 'Încarcă'; }
});
</script>`,
  );
}

/** Read the request body, giving up once it passes `limit` bytes. */
function readLimited(req: IncomingMessage, limit: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on('data', (chunk: Buffer) => {
      if (over) return;
      size += chunk.length;
      if (size > limit) {
        over = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** A backend answer counts as an upload when the call passed and no per-file list says otherwise. */
function uploadSucceeded(data: unknown): boolean {
  const results = (data as { results?: Array<{ success?: boolean }> } | null)?.results;
  if (!Array.isArray(results)) return true;
  return results.some((r) => r.success === true);
}

export async function handleUploadRequest(req: IncomingMessage, res: ServerResponse, ticketId: string): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, POST' });
    res.end('Method Not Allowed');
    return;
  }

  const { state, ticket } = ticketState(ticketId);
  if (state !== 'ok' || !ticket) {
    const m = STATE_MESSAGE[state as Exclude<TicketState, 'ok'>];
    if (req.method === 'POST') {
      req.resume();
      sendJson(res, m.status, { ok: false, error: `${m.en} ${ASK_AGAIN_EN}` });
    } else {
      res.writeHead(m.status, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pageShell('Link de încărcare', `<h1>${esc(m.ro)}</h1><p>${esc(ASK_AGAIN_RO)}</p>`));
    }
    return;
  }

  if (req.method === 'GET') {
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(uploadPage(ticket));
    return;
  }

  const contentType = req.headers['content-type'] || '';
  if (!contentType.startsWith('multipart/form-data')) {
    req.resume();
    sendJson(res, 415, { ok: false, error: 'Send the file as multipart/form-data in a field named "file", for example: curl -F "file=@/absolute/path" <link>' });
    return;
  }

  const maxMb = Math.round(ticket.maxBytes / (1024 * 1024));
  const raw = await readLimited(req, ticket.maxBytes + ENVELOPE_BYTES);
  if (!raw) {
    sendJson(res, 413, { ok: false, code: 'FILE_TOO_LARGE', error: `The file is larger than ${maxMb} MB.` });
    return;
  }

  let file: File | null = null;
  try {
    const form = await new Request('http://localhost/', { method: 'POST', headers: { 'content-type': contentType }, body: new Uint8Array(raw) }).formData();
    const entry = form.get('file') ?? form.get('files[]');
    if (entry && typeof entry !== 'string') file = entry as File;
  } catch {
    file = null;
  }
  if (!file || !file.name) {
    sendJson(res, 400, { ok: false, error: 'No file in the request. The multipart field must be named "file".' });
    return;
  }

  const data: Uint8Array<ArrayBuffer> = new Uint8Array(await file.arrayBuffer());
  const ext = extensionOf(file.name);
  if (!ticket.extensions.includes(ext)) {
    sendJson(res, 422, { ok: false, code: 'INVALID_TYPE', error: `${file.name} is not accepted here. Accepted: ${ticket.extensions.map((e) => e.toUpperCase()).join(', ')}.` });
    return;
  }
  if (ext === 'pdf' && Buffer.from(data.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    sendJson(res, 422, { ok: false, code: 'INVALID_TYPE', error: `${file.name} has the .pdf extension but is not a PDF file.` });
    return;
  }
  if (data.length === 0) {
    sendJson(res, 422, { ok: false, error: `${file.name} is empty.` });
    return;
  }
  if (data.length > ticket.maxBytes) {
    sendJson(res, 413, { ok: false, code: 'FILE_TOO_LARGE', error: `The file is larger than ${maxMb} MB.` });
    return;
  }

  // Only a file that reaches the API counts against the link.
  ticket.attempts += 1;
  const fileName = file.name;
  const result = await sessionContext.run({ token: ticket.token }, () =>
    apiRequest(ticket.apiPath, {
      method: 'POST',
      companyId: ticket.companyId,
      fileContent: { data, name: fileName },
      fileFieldName: ticket.fieldName,
      formFields: ticket.formFields,
    }),
  );

  if (!result.ok) {
    const failure = result as ApiError;
    const details = failure.details as { code?: string } | undefined;
    // A crash page of the API is not something to show or to hand back to the assistant
    const unreadable = failure.status >= 500 || failure.status === 0 || failure.error.length > 300 || failure.error.trimStart().startsWith('<');
    const error =
      failure.status === 401
        ? `The session that asked for this link has expired. ${ASK_AGAIN_EN}`
        : unreadable
          ? `The Storno API could not store the file (HTTP ${failure.status}). Nothing was uploaded; try again later.`
          : failure.error;
    sendJson(res, failure.status >= 400 && failure.status < 600 ? failure.status : 502, { ok: false, error, code: details?.code });
    return;
  }

  const ok = uploadSucceeded(result.data);
  if (ok) ticket.done = true;
  sendJson(res, ok ? 200 : 422, { ok, data: result.data, next: ok ? `Tell the assistant the file is uploaded; it continues with ${ticket.followUp}.` : undefined });
}

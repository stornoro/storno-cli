/**
 * Hosted mode: the server runs over HTTP on another machine than the user's.
 *
 * There a path argument names a file on the server, never on the user's computer, so
 * every tool argument that is a local path is refused before the handler runs. Without
 * this a caller could upload the server's own files into their account, or have a
 * download written anywhere the process may write.
 *
 * STORNO_ALLOW_LOCAL_FILES=1 turns the refusal off, for an HTTP server that runs on the
 * user's own computer.
 */

let hosted = false;

/** Called once by the HTTP transport. The stdio transport never sets it. */
export function setHosted(value: boolean): void {
  hosted = value;
}

export function isHosted(): boolean {
  return hosted && process.env.STORNO_ALLOW_LOCAL_FILES !== '1';
}

/** What the caller can do instead of passing a path. */
type Alternative = 'upload_link' | 'omit' | 'none';

interface PathRule {
  params: string[];
  alternative: Alternative;
}

/**
 * Every tool argument that names a local file or directory.
 * test/hosted.test.mjs fails when a tool gains a path-like argument that is not listed here.
 */
export const LOCAL_PATH_PARAMS: Record<string, PathRule> = {
  balance_upload: { params: ['filePath'], alternative: 'upload_link' },
  import_upload: { params: ['filePath'], alternative: 'upload_link' },
  borderou_upload: { params: ['filePath'], alternative: 'upload_link' },
  backup_restore: { params: ['filePath'], alternative: 'none' },
  companies_upload_logo: { params: ['filePath'], alternative: 'none' },
  declarations_upload: { params: ['filePath'], alternative: 'none' },
  declarations_download_pdf: { params: ['outFile'], alternative: 'none' },
  document_series_numbering_decision: { params: ['outFile'], alternative: 'omit' },
  dosare_stats: { params: ['csvOutFile'], alternative: 'omit' },
  dosare_files_upload: { params: ['path'], alternative: 'none' },
  dosare_files_download: { params: ['outFile'], alternative: 'none' },
  dosare_c168_create: { params: ['attachmentPaths'], alternative: 'omit' },
  dosare_registry_proposals: { params: ['pdfPath'], alternative: 'omit' },
  dosare_document: { params: ['outFile'], alternative: 'omit' },
  document_generate: { params: ['outFile'], alternative: 'omit' },
  declaration_pdf: { params: ['attachmentPaths', 'outFile'], alternative: 'omit' },
  spv_documents_download: { params: ['outputPath'], alternative: 'none' },
  agent_sign_pdf: { params: ['files', 'outDir'], alternative: 'none' },
  agent_submit_declaration_pdf: { params: ['file'], alternative: 'none' },
};

function isSet(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * The refusal text when a hosted call carries a local path, or null when the call may run.
 */
export function localPathRefusal(toolName: string, params: Record<string, unknown>): string | null {
  if (!isHosted()) return null;
  const rule = LOCAL_PATH_PARAMS[toolName];
  if (!rule) return null;
  const used = rule.params.filter((p) => isSet(params[p]));
  if (used.length === 0) return null;

  const lines = [
    `Error: ${used.map((p) => `"${p}"`).join(', ')} ${used.length > 1 ? 'are paths' : 'is a path'} on a computer, and this connector runs on a remote server that cannot read or write files on the user's computer.`,
    '',
  ];
  if (rule.alternative === 'upload_link') {
    lines.push(`Call ${toolName} again without "${used[0]}": it returns an upload link the user opens to choose the file.`);
  } else if (rule.alternative === 'omit') {
    lines.push(`Call ${toolName} again without ${used.map((p) => `"${p}"`).join(' and ')}: the tool then works from the data in the request and returns its result in the response.`);
  } else {
    lines.push(`${toolName} needs a local file, so it works only when the connector runs on the user's computer (npx storno-cli over stdio) or from the Storno web app.`);
  }
  return lines.join('\n');
}

/** Public base URL of this server, from the proxy headers of one request. */
export function publicBaseUrlFromHeaders(headers: Record<string, string | string[] | undefined> | undefined): string | undefined {
  if (!headers) return undefined;
  const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim();
  const host = first(headers['x-forwarded-host']) || first(headers['host']);
  if (!host) return undefined;
  const proto = first(headers['x-forwarded-proto']) || 'http';
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return undefined;
  }
}

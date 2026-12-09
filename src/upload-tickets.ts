/**
 * Upload links for the hosted server.
 *
 * A hosted tool cannot read the user's disk, so an upload tool called without a file
 * creates a ticket and returns https://<server>/upload/<ticket>. The user opens the link
 * and chooses the file (or a client with a shell posts it with curl); the server forwards
 * it to the Storno API with the token of the session that asked for the link.
 *
 * Tickets live in the memory of this process: a restart drops them, and a second process
 * behind the same address would not know them.
 */

import { randomBytes } from 'node:crypto';
import { sessionContext } from './context.js';

export const TICKET_TTL_MS = 10 * 60 * 1000;
/** A wrong file can be replaced a few times before the link stops answering. */
export const TICKET_MAX_ATTEMPTS = 5;
const MAX_LIVE_TICKETS = 5000;

export interface UploadSpec {
  /** Tool that issued the link, for the page and the logs. */
  tool: string;
  /** Storno API route the file is forwarded to. */
  apiPath: string;
  /** Multipart field the route reads the file from. */
  fieldName: string;
  formFields?: Record<string, string>;
  companyId: string;
  /** Lowercase extensions without the dot. */
  extensions: string[];
  maxBytes: number;
  /** Page heading, in Romanian: what the user is asked to upload. */
  title: string;
  /** Tool the assistant calls after the upload, shown to the caller. */
  followUp: string;
}

export interface UploadTicket extends UploadSpec {
  id: string;
  token: string;
  expiresAt: number;
  attempts: number;
  done: boolean;
}

const tickets = new Map<string, UploadTicket>();

function sweep(now: number): void {
  for (const [id, t] of tickets) {
    if (t.expiresAt <= now) tickets.delete(id);
  }
}

/** Create a ticket bound to a token. */
export function createUploadTicket(spec: UploadSpec, token: string, now = Date.now()): UploadTicket {
  sweep(now);
  if (tickets.size >= MAX_LIVE_TICKETS) {
    throw new Error('Too many upload links are waiting. Try again in a few minutes.');
  }
  const ticket: UploadTicket = {
    ...spec,
    id: randomBytes(32).toString('base64url'),
    token,
    expiresAt: now + TICKET_TTL_MS,
    attempts: 0,
    done: false,
  };
  tickets.set(ticket.id, ticket);
  return ticket;
}

export type TicketState = 'ok' | 'unknown' | 'expired' | 'used' | 'exhausted';

export function ticketState(id: string, now = Date.now()): { state: TicketState; ticket?: UploadTicket } {
  const ticket = tickets.get(id);
  if (!ticket) return { state: 'unknown' };
  if (ticket.expiresAt <= now) {
    tickets.delete(id);
    return { state: 'expired' };
  }
  if (ticket.done) return { state: 'used', ticket };
  if (ticket.attempts >= TICKET_MAX_ATTEMPTS) return { state: 'exhausted', ticket };
  return { state: 'ok', ticket };
}

/** For tests. */
export function clearUploadTickets(): void {
  tickets.clear();
}

function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${Math.round(n / (1024 * 1024))} MB` : `${Math.round(n / 1024)} KB`;
}

/**
 * The tool result of a hosted upload tool called without a file: the link and what to do
 * with it. `token` is the token of the calling session.
 */
export function uploadLinkResponse(spec: UploadSpec, token: string): string {
  const baseUrl = (process.env.STORNO_PUBLIC_URL || sessionContext.getStore()?.publicBaseUrl || '').replace(/\/$/, '');
  if (!baseUrl) {
    return 'Error: this server does not know its public address, so it cannot issue an upload link. Set STORNO_PUBLIC_URL on the server.';
  }
  let ticket: UploadTicket;
  try {
    ticket = createUploadTicket(spec, token);
  } catch (err) {
    return `Error: ${(err as Error).message}`;
  }
  const uploadUrl = `${baseUrl}/upload/${ticket.id}`;
  return JSON.stringify(
    {
      uploadUrl,
      expiresInMinutes: TICKET_TTL_MS / 60000,
      accepts: `${spec.extensions.map((e) => e.toUpperCase()).join(', ')}, up to ${formatBytes(spec.maxBytes)}`,
      next: [
        `Nothing was uploaded yet. Give the user this link: they open it in a browser and choose the file. With a shell on the user's computer you can post it yourself: curl -F "file=@/absolute/path" "${uploadUrl}"`,
        `The link works for one successful upload and expires in ${TICKET_TTL_MS / 60000} minutes. Anyone who has it can upload one file into this company, so share it only with the user.`,
        `After the user confirms the upload, call ${spec.followUp}.`,
      ],
    },
    null,
    2,
  );
}

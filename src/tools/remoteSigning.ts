import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated } from '../utils/errors.js';
import { getConfig } from '../config.js';

// Read-only on purpose. A sign request carries the token PIN, sealed on the person's own
// device, and a wrong PIN counts against the physical token: the API refuses API keys and
// OAuth tokens for anything that acts.
export const tools = [
  {
    name: 'remote_signing_agents',
    description:
      'Remote signing state for the signed-in user: whether the plan allows it (`available`, paid plans only), the limits (request lifetime, documents per request, file size), and the computers registered for it. Each computer reports `online`, `tokenPresent`, `locked` (blocked after wrong PINs, unlocked only at that computer) and the certificates it offers. Read-only: requests are sent from the mobile or web app, where the person types the PIN. Needs the `settings.view` scope.',
    inputSchema: z.object({}),
    handler: async (): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/remote-signing/agents');
      return formatResponse(res);
    },
  },
  {
    name: 'remote_signing_requests',
    description:
      "The user's last 20 remote sign requests with state (`pending`, `claimed`, `signed`, `failed`, `expired`, `cancelled`), failure reason, and per document: name, SHA-256 of the file sent, outcome and SHA-256 of the signed copy. Read-only. Needs the `settings.view` scope.",
    inputSchema: z.object({}),
    handler: async (): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/remote-signing/requests');
      return formatResponse(res);
    },
  },
  {
    name: 'remote_signing_request_get',
    description:
      'One remote sign request by id: state, failure reason and message, timestamps (created, expires, claimed, finished) and its documents. Read-only. Needs the `settings.view` scope.',
    inputSchema: z.object({
      id: z.string().describe('Sign request UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest(`/api/v1/remote-signing/requests/${encodeURIComponent(String(params.id))}`);
      return formatResponse(res);
    },
  },
];

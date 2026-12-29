import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated } from '../utils/errors.js';
import { getConfig } from '../config.js';

/** The admin list filters read 0 and 1, not true and false. */
function flag(value: boolean | undefined): string | undefined {
  return value === undefined ? undefined : value ? '1' : '0';
}

export const tools = [
  {
    name: 'admin_organizations',
    description:
      'List organizations across the platform with filters and sorting. Needs a super admin account. Use it to find a customer, to list trials or suspended organizations, or to see who is past due. Each row has the plan and effective plan, member and company counts, owner email, invoices used this month against the limit, subscription status, trial end, dunning date and whether a licence key exists.',
    inputSchema: z.object({
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .positive()
        .max(20)
        .optional()
        .describe('Items per page (default: 10, max: 20, larger values are clamped)'),
      search: z.string().optional().describe('Partial match on organization name or slug'),
      plan: z
        .string()
        .optional()
        .describe('Stored plan, for example freemium, starter, professional or business'),
      status: z
        .string()
        .optional()
        .describe(
          'Stripe subscription status: active, trialing, past_due, unpaid, canceled and so on. Use "none" for organizations that never had a subscription'
        ),
      active: z
        .boolean()
        .optional()
        .describe('true for active organizations, false for suspended ones'),
      trial: z
        .enum(['active', 'expired'])
        .optional()
        .describe('active: local trial still running. expired: trial end date is in the past'),
      sort: z.enum(['createdAt', 'name']).optional().describe('Sort field (default: createdAt)'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort direction (default: desc)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, search, plan, status, active, trial, sort, order } = params as {
        page?: number;
        limit?: number;
        search?: string;
        plan?: string;
        status?: string;
        active?: boolean;
        trial?: 'active' | 'expired';
        sort?: 'createdAt' | 'name';
        order?: 'asc' | 'desc';
      };

      const res = await apiRequest('/api/v1/admin/organizations', {
        query: {
          page,
          limit,
          search,
          plan,
          status,
          active: flag(active),
          trial,
          sort,
          order,
        },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_organization_get',
    description:
      'Get the full support file of one organization. Needs a super admin account. Use it before changing a plan or answering a billing question. Returns plan and effective plan, limits, usage percentages, Stripe ids, subscription status and billing interval, dunning state, licence keys without the key itself, members and companies. The email object has the daily limit, its override and ceiling, emails sent in the last 24 hours, the paused state and the bounce and complaint counts.',
    inputSchema: z.object({
      organizationId: z.string().describe('Organization UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { organizationId } = params as { organizationId: string };
      const res = await apiRequest(`/api/v1/admin/organizations/${encodeURIComponent(organizationId)}`);
      return formatResponse(res);
    },
  },

  {
    name: 'admin_organization_update',
    description:
      'Change the stored plan, the suspended state, the trial end, the daily email limit or the email pause of one organization. Needs a super admin account. The change is local to Storno: it does not call Stripe, and a later Stripe sync can overwrite the plan of an organization that has a subscription. Check the warnings in the answer: stripe_managed means Stripe owns the plan, plan_not_effective means the stored plan is not granted by the subscription state so it has no effect. The change is audit-logged. Fields you leave out are not changed.',
    inputSchema: z.object({
      organizationId: z.string().describe('Organization UUID'),
      plan: z
        .enum(['freemium', 'starter', 'professional', 'business'])
        .optional()
        .describe('New stored plan. freemium is the no-paid-plan value'),
      isActive: z
        .boolean()
        .optional()
        .describe('false suspends the organization, true reactivates it'),
      trialEndsAt: z
        .string()
        .nullable()
        .optional()
        .describe(
          'Trial end as YYYY-MM-DD (runs to the end of that day) or an ISO 8601 date-time with offset, at most one year ahead. null clears the trial'
        ),
      emailDailyLimit: z
        .number()
        .int()
        .nullable()
        .optional()
        .describe(
          'Document emails the organization may send per rolling 24 hours. null returns to the plan default. Through the platform sender the cap never exceeds 5000; with its own SMTP server it can be up to 500000. A value above the ceiling is refused with code EMAIL_OWN_SENDER_REQUIRED and the ceiling'
        ),
      emailSendingPaused: z
        .boolean()
        .optional()
        .describe('true pauses the document emails of the organization. false resumes them and restarts the bounce count'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { organizationId, ...fields } = params as {
        organizationId: string;
        plan?: string;
        isActive?: boolean;
        trialEndsAt?: string | null;
        emailDailyLimit?: number | null;
        emailSendingPaused?: boolean;
      };
      const body: Record<string, unknown> = {};
      if (fields.plan !== undefined) body.plan = fields.plan;
      if (fields.isActive !== undefined) body.isActive = fields.isActive;
      if (fields.trialEndsAt !== undefined) body.trialEndsAt = fields.trialEndsAt;
      if (fields.emailDailyLimit !== undefined) body.emailDailyLimit = fields.emailDailyLimit;
      if (fields.emailSendingPaused !== undefined) body.emailSendingPaused = fields.emailSendingPaused;

      const res = await apiRequest(`/api/v1/admin/organizations/${encodeURIComponent(organizationId)}`, {
        method: 'PATCH',
        body,
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_stats',
    description:
      'Get platform-wide statistics including user counts, organization metrics, company sync status, invoice totals, and system info. Needs a super admin account. Results are typically cached for 5 minutes.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const res = await apiRequest('/api/v1/admin/stats');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_users',
    description:
      'List users across the platform with filters and sorting. Needs a super admin account. Use it to find an account by name or email, to list unverified or inactive users, or to list the super admins. Each row has the account fields, last login and the organizations the user belongs to with plan and role.',
    inputSchema: z.object({
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .positive()
        .max(20)
        .optional()
        .describe('Items per page (default: 10, max: 20, larger values are clamped)'),
      search: z.string().optional().describe('Partial match on email, first name or last name'),
      active: z.boolean().optional().describe('true for active accounts, false for deactivated ones'),
      verified: z
        .boolean()
        .optional()
        .describe('true for accounts with a verified email, false for unverified ones'),
      role: z.enum(['super_admin']).optional().describe('super_admin lists only platform super admins'),
      sort: z
        .enum(['createdAt', 'lastConnectedAt', 'email'])
        .optional()
        .describe('Sort field (default: createdAt)'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort direction (default: desc)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, search, active, verified, role, sort, order } = params as {
        page?: number;
        limit?: number;
        search?: string;
        active?: boolean;
        verified?: boolean;
        role?: 'super_admin';
        sort?: 'createdAt' | 'lastConnectedAt' | 'email';
        order?: 'asc' | 'desc';
      };

      const res = await apiRequest('/api/v1/admin/users', {
        query: {
          page,
          limit,
          search,
          active: flag(active),
          verified: flag(verified),
          role,
          sort,
          order,
        },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_user_get',
    description:
      'Get the full file of one user. Needs a super admin account. Use it to debug a login problem or a compromised account. Returns memberships and companies, sign-in methods, 2FA and passkey state, devices, API tokens, OAuth apps, ANAF tokens, the count of active refresh tokens, the last 20 logins and the last 20 audit rows, and passwordLocked (true when the user cannot change or reset their own password). It never returns secrets or token values.',
    inputSchema: z.object({
      userId: z.string().describe('User UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { userId } = params as { userId: string };
      const res = await apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}`);
      return formatResponse(res);
    },
  },

  {
    name: 'admin_user_reset_2fa',
    description:
      'Remove the authenticator app (TOTP) and the backup codes of a user who is locked out. Needs a super admin account. Passkeys are kept unless passkeys is true. The password and the sessions already open are not touched. Refused for another super admin. The user can sign in with the password alone afterwards and set up 2FA again. Audit-logged.',
    inputSchema: z.object({
      userId: z.string().describe('User UUID'),
      passkeys: z
        .boolean()
        .optional()
        .describe('true also deletes every passkey of the user. Default false'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { userId, passkeys } = params as { userId: string; passkeys?: boolean };
      const res = await apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/reset-2fa`, {
        method: 'POST',
        body: passkeys === undefined ? {} : { passkeys },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_user_revoke_sessions',
    description:
      'Sign a user out everywhere: deletes all of their refresh tokens and raises their session version, so access tokens (JWT) already issued are refused at once. Needs a super admin account. Only a token issued before session versions existed can live until it expires, up to one hour, and the answer says when that is. API tokens and the password are not touched. Refused for another super admin. Audit-logged.',
    inputSchema: z.object({
      userId: z.string().describe('User UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { userId } = params as { userId: string };
      const res = await apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
        method: 'POST',
        body: {},
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_user_revoke_api_token',
    description:
      'Revoke one API token of a user, for example a leaked one. Needs a super admin account. Take the token id from admin_user_get, field apiTokens. Revoking is permanent and has the same effect as the owner deleting the token. A token that is already revoked answers with alreadyRevoked true. Refused for another super admin. Audit-logged.',
    inputSchema: z.object({
      userId: z.string().describe('UUID of the user who owns the token'),
      tokenId: z.string().describe('API token UUID, from admin_user_get'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { userId, tokenId } = params as { userId: string; tokenId: string };
      const res = await apiRequest(
        `/api/v1/admin/users/${encodeURIComponent(userId)}/api-tokens/${encodeURIComponent(tokenId)}/revoke`,
        { method: 'POST', body: {} }
      );
      return formatResponse(res);
    },
  },

  {
    name: 'admin_user_send_password_reset',
    description:
      'Email a password reset link to a user. Needs a super admin account. The link is valid for 2 hours and replaces any earlier unused link. It does not change the password and does not end open sessions, use admin_user_revoke_sessions for that. Answers 409 for an inactive or deleted user, and 409 with code PASSWORD_LOCKED for a user whose password is locked (passwordLocked is true in admin_user_get), and 403 for another super admin. Audit-logged.',
    inputSchema: z.object({
      userId: z.string().describe('User UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { userId } = params as { userId: string };
      const res = await apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/send-password-reset`, {
        method: 'POST',
        body: {},
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_audit_logs',
    description:
      'List platform audit log entries (create/update/delete/impersonate actions on invoices, clients, companies, users...). Needs a super admin account. Supports excluding known users (e.g. the admin\'s own account) and system actors so real customer activity stands out.',
    inputSchema: z.object({
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z.number().int().positive().max(100).optional().describe('Items per page (default: 25, max: 100)'),
      search: z.string().optional().describe('Partial match on entity type, entity id or user email'),
      action: z
        .enum(['create', 'update', 'delete', 'impersonate'])
        .optional()
        .describe('Filter by action'),
      entityType: z
        .string()
        .optional()
        .describe('Filter by entity short name, e.g. Invoice, Client, Company, User'),
      exclude: z
        .string()
        .optional()
        .describe(
          'Comma-separated user emails to hide, plus the keyword "system" to hide rows without a user (workers, webhooks, CLI). Example: "contact@example.com,system"'
        ),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, search, action, entityType, exclude } = params as {
        page?: number;
        limit?: number;
        search?: string;
        action?: string;
        entityType?: string;
        exclude?: string;
      };

      const res = await apiRequest('/api/v1/admin/audit-logs', {
        query: { page, limit, search, action, entityType, exclude },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_activity',
    description:
      'Per-user platform activity over the last N days, aggregated from the audit log: actions, active days, invoices created, invoices issued, last activity, organizations. Needs a super admin account. Use to find who uses the platform regularly and who issues invoices continuously; sorted by invoices issued, then invoices created and active days.',
    inputSchema: z.object({
      days: z.number().int().positive().max(365).optional().describe('Window in days (default: 30, max: 365)'),
      limit: z.number().int().positive().max(100).optional().describe('Max users returned (default: 25, max: 100)'),
      exclude: z
        .string()
        .optional()
        .describe('Comma-separated user emails to leave out, e.g. the admin\'s own account'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { days, limit, exclude } = params as { days?: number; limit?: number; exclude?: string };

      const res = await apiRequest('/api/v1/admin/activity', {
        query: { days, limit, exclude },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_version_overrides',
    description:
      'List the per-platform version-gate overrides for the mobile app. Needs a super admin account. Returns one entry per supported platform (ios/android/huawei) with the deploy-time YAML defaults, the live DB override (if any), and the merged effective values that drive /api/v1/version. Use admin_version_override_update to flip the kill switch.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/version-overrides');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_version_override_update',
    description:
      'Set or clear per-field version-gate overrides for one mobile platform. Needs a super admin account. Each override field is independent — set a string to override, set null to clear, omit to leave as-is. Audit-logged. Bumping `minOverride` to a value above the live install ratchets the in-app blocker on instantly without a redeploy.',
    inputSchema: z.object({
      platform: z
        .enum(['ios', 'android', 'huawei'])
        .describe('Mobile platform to override.'),
      minOverride: z
        .string()
        .nullable()
        .optional()
        .describe('Lowest supported semver, e.g. "1.4.5". null clears, omit to leave as-is.'),
      latestOverride: z
        .string()
        .nullable()
        .optional()
        .describe('Latest published semver. Bumping this promotes clients to the recommended-update prompt.'),
      storeUrlOverride: z
        .string()
        .nullable()
        .optional()
        .describe('Override the deep link the Update button opens (rare — only when a store URL changes mid-incident).'),
      releaseNotesUrlOverride: z
        .string()
        .nullable()
        .optional()
        .describe('Optional "what\'s new" URL shown next to the Update button.'),
      messageOverride: z
        .record(z.string())
        .nullable()
        .optional()
        .describe('Locale-keyed message shown under the prompt, e.g. {"ro": "Critical security update.", "en": "Critical security update."}. {} or null clears.'),
      notify: z
        .boolean()
        .optional()
        .describe('When true, fan out an in-app notification + push to every active user on the platform whose last reported version is below the new effective min/latest. Default off — pass true for ratchets, leave false for silent corrections.'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { platform, ...body } = params as {
        platform: 'ios' | 'android' | 'huawei';
        [key: string]: unknown;
      };
      const res = await apiRequest(`/api/v1/admin/version-overrides/${platform}`, {
        method: 'PUT',
        body,
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_email_log',
    description:
      'List lifecycle email log entries with filtering and pagination. Needs a super admin account. Returns sent/skipped/failed lifecycle emails across all categories (re_engagement, trial_ended, feature_drip, account_without_login, first_company_created, first_invoice_created, dunning, trial_expiration). Use to audit delivery, debug suppressions, or check drip cadence.',
    inputSchema: z.object({
      page: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .positive()
        .max(100)
        .optional()
        .describe('Items per page (default: 25, max: 100)'),
      category: z
        .string()
        .optional()
        .describe('Filter by email category, e.g. re_engagement, trial_ended, feature_drip'),
      recipientEmail: z
        .string()
        .optional()
        .describe('Filter by recipient email (partial match)'),
      userId: z
        .string()
        .optional()
        .describe('Filter by sender/associated user UUID'),
      organizationId: z
        .string()
        .optional()
        .describe(
          'Filter by organization UUID. Matches document emails of its companies and lifecycle emails sent to its members'
        ),
      status: z
        .enum(['queued', 'sent', 'failed', 'delivered', 'bounced'])
        .optional()
        .describe('Filter by delivery status'),
      dateFrom: z
        .string()
        .optional()
        .describe('Filter entries sent on or after this ISO 8601 date, e.g. 2026-05-01'),
      dateTo: z
        .string()
        .optional()
        .describe('Filter entries sent on or before this ISO 8601 date, e.g. 2026-05-31'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, category, recipientEmail, userId, organizationId, status, dateFrom, dateTo } = params as {
        page?: number;
        limit?: number;
        category?: string;
        recipientEmail?: string;
        userId?: string;
        organizationId?: string;
        status?: string;
        dateFrom?: string;
        dateTo?: string;
      };

      const res = await apiRequest('/api/v1/admin/email-log', {
        query: { page, limit, category, recipientEmail, userId, organizationId, status, dateFrom, dateTo },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_email_suppressions',
    description:
      'List the email addresses the platform no longer sends document emails to, because an earlier email bounced for good or an administrator added them. Needs a super admin account. Each row has id, email, reason (hard_bounce or manual), detail, emailLogId and createdAt, plus total, page and limit.',
    inputSchema: z.object({
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z.number().int().positive().max(100).optional().describe('Items per page (max: 100)'),
      search: z.string().optional().describe('Search by email address'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, search } = params as { page?: number; limit?: number; search?: string };
      const res = await apiRequest('/api/v1/admin/email-suppressions', {
        query: { page, limit, search },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_email_suppression_add',
    description:
      'Stop sending document emails to one address. Needs a super admin account. Returns the new row with reason manual, or the existing row when the address is already listed.',
    inputSchema: z.object({
      email: z.string().email().describe('Email address to suppress'),
      detail: z.string().optional().describe('Note on why the address is suppressed'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { email, detail } = params as { email: string; detail?: string };
      const res = await apiRequest('/api/v1/admin/email-suppressions', {
        method: 'POST',
        body: detail === undefined ? { email } : { email, detail },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_email_suppression_remove',
    description:
      'Remove one address from the suppression list so document emails can be sent to it again. Needs a super admin account. Take the id from admin_email_suppressions.',
    inputSchema: z.object({
      id: z.string().describe('Suppression row UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { id } = params as { id: string };
      const res = await apiRequest(`/api/v1/admin/email-suppressions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_health_summary',
    description:
      'Platform health in one call: counts of broken ANAF tokens, stale syncs, SPV errors, rejected invoices, failed e-Transport and declarations, the failed and pending message queue, and failed webhooks, imports, backups and push sends. Needs a super admin account. Use it first when asked whether anything is broken, then go to admin_health_anaf, admin_health_queue or admin_health_failures for the rows. Also returns the time windows the counts use.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/health/summary');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_health_anaf',
    description:
      'List companies that have an ANAF problem, worst first: token expired, expiring or missing, sync stale, SPV access error, rejected invoices, failed e-Transport or failed declarations. Needs a super admin account. Use it to find which customers to contact. Each row has the company, organization and owner email, the problem list, token and sync state and the latest error per kind. Filter to one problem with the problem parameter.',
    inputSchema: z.object({
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .positive()
        .max(20)
        .optional()
        .describe('Items per page (default: 10, max: 20, larger values are clamped)'),
      days: z
        .number()
        .int()
        .positive()
        .max(365)
        .optional()
        .describe('Window for counting failed documents (default: 30, max: 365)'),
      problem: z
        .enum(['token', 'sync', 'spv', 'invoices', 'etransport', 'declarations'])
        .optional()
        .describe('Only companies with this problem'),
      search: z.string().optional().describe('Partial match on company name or CUI'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { page, limit, days, problem, search } = params as {
        page?: number;
        limit?: number;
        days?: number;
        problem?: string;
        search?: string;
      };
      const res = await apiRequest('/api/v1/admin/health/anaf', {
        query: { page, limit, days, problem, search },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_health_anaf_company',
    description:
      'Get the ANAF health of one company in detail. Needs a super admin account. Use it after admin_health_anaf to see why a company is listed. Returns every token that could serve the company with its state and whether it is validated for the CUI, plus up to 20 failing invoices, e-Invoice submissions, e-Transport delivery notes and declarations with the full error text.',
    inputSchema: z.object({
      companyId: z.string().describe('Company UUID'),
      days: z
        .number()
        .int()
        .positive()
        .max(365)
        .optional()
        .describe('Window for failing documents (default: 30, max: 365)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { companyId, days } = params as { companyId: string; days?: number };
      const res = await apiRequest(`/api/v1/admin/health/anaf/${encodeURIComponent(companyId)}`, {
        query: { days },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_health_queue',
    description:
      'Inspect the failed message queue. Needs a super admin account. Use it when background work seems stuck. Returns the failed and pending counts, the async transport kind, the 50 latest failed messages with class, error and retry count, and a count of failed messages per class. It only reads: it does not retry or delete anything.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/health/queue');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_health_failures',
    description:
      'List failed background jobs of one kind across all customers, newest first: webhook deliveries, imports, backups or push notifications. Needs a super admin account. Use it after admin_health_summary shows a count above zero. Each row has the error, the organization, company and user, and details of the kind.',
    inputSchema: z.object({
      kind: z.enum(['webhook', 'import', 'backup', 'push']).describe('Which kind of failure to list'),
      days: z
        .number()
        .int()
        .positive()
        .max(365)
        .optional()
        .describe('Window in days (default: 7, max: 365)'),
      page: z.number().int().positive().optional().describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .positive()
        .max(20)
        .optional()
        .describe('Items per page (default: 10, max: 20, larger values are clamped)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { kind, days, page, limit } = params as {
        kind: 'webhook' | 'import' | 'backup' | 'push';
        days?: number;
        page?: number;
        limit?: number;
      };
      const res = await apiRequest('/api/v1/admin/health/failures', {
        query: { kind, days, page, limit },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_revenue',
    description:
      'Get the revenue view: MRR and ARR in bani (RON cents), subscriptions by billing interval, revenue by plan, trialing subscriptions and their pipeline, past due and canceling counts, organizations at risk, plan distribution and the latest subscriptions. Needs a super admin account. MRR counts only active subscriptions; check mrrEstimatedCount for how many amounts are an estimate.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/revenue');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_metrics',
    description:
      'Get SaaS metrics: MRR, ARR, churn rate, trial conversion rate, subscriptions by plan, trials expiring this week and platform totals. Needs a super admin account. The revenue figures are the same as in admin_revenue. Amounts are in bani (RON cents).',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/metrics');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_telemetry_instances',
    description:
      'List the self-hosted instances that report anonymous daily telemetry to the platform. Needs a super admin account. Returns a summary (total, established, verified, new, active in the last 7 and 30 days, instances per version and per edition), one row per instance (random instance id, edition, version, PHP version, first and last seen, verified flag, days reported, established flag, organization, user, company and invoice-this-month counts) and the usage events of the last 30 days. Established means reported on at least 3 different days in the last 90; new is total minus established. The active counts, the version and edition breakdowns and the events count established instances only. Verified means a licensed install whose report signature checked out; numbers from unverified instances are indicative. An empty list is normal right after the first release that reports.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const res = await apiRequest('/api/v1/admin/telemetry/instances');
      return formatResponse(res);
    },
  },

  {
    name: 'admin_api_usage',
    description:
      'See which API routes are used and how the traffic splits. Needs a super admin account. Returns totals (hits, 4xx and 5xx answers, denied 401 and 403, throttled 429, average milliseconds, distinct API keys, OAuth clients, users and anonymous IPs), a split per channel (web, mobile, api_key, oauth, anonymous), the status code counts, a zero-filled series (hourly up to 72 hours, daily above) and the busiest routes with share, errors, throttled count and average time. The route _unmatched groups requests that matched no route. Counters are kept per UTC hour for 90 days. Use admin_api_usage_actors to see who is calling.',
    inputSchema: z.object({
      hours: z
        .number()
        .int()
        .min(1)
        .max(2160)
        .optional()
        .describe('Window in hours (default: 24, max: 2160 which is 90 days)'),
      channel: z
        .enum(['web', 'mobile', 'api_key', 'oauth', 'anonymous'])
        .optional()
        .describe('Only count traffic of this channel'),
      routes: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe('How many routes to return (default: 50, max: 500)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { hours, channel, routes } = params as {
        hours?: number;
        channel?: string;
        routes?: number;
      };
      const res = await apiRequest('/api/v1/admin/api-usage', {
        query: { hours, channel, routes },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_api_usage_actors',
    description:
      'See who calls the API and who looks abusive. Needs a super admin account. A caller is an API key, an OAuth client, a signed-in user or the IP address of an unauthenticated request. Each row has request count, 4xx and 5xx counts, denied (401 and 403), throttled (429), average milliseconds, peak requests in one hour, last seen time and IP, label, owner user and organization, and whether the credential is revoked. The flags are rate_limited (at least one 429), auth_failures (20 or more 401 or 403 answers in the window), error_rate (at least 50 requests and half or more answered 4xx or 5xx) and high_volume (3000 or more requests in one hour). Flagged callers come first, then by request count. The label is null when the key, client or account was deleted since. The answer also returns the thresholds. Use the type and id of any row with admin_api_usage_actor to see its routes.',
    inputSchema: z.object({
      hours: z
        .number()
        .int()
        .min(1)
        .max(2160)
        .optional()
        .describe('Window in hours (default: 24, max: 2160 which is 90 days)'),
      type: z
        .enum(['api_key', 'oauth', 'user', 'ip'])
        .optional()
        .describe('Only list callers of this type'),
      flagged: z
        .boolean()
        .optional()
        .describe('true returns only callers with at least one flag'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe('Callers to return (default: 50, max: 200)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { hours, type, flagged, limit } = params as {
        hours?: number;
        type?: string;
        flagged?: boolean;
        limit?: number;
      };
      const res = await apiRequest('/api/v1/admin/api-usage/actors', {
        query: { hours, type, flagged: flag(flagged), limit },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_api_usage_credential',
    description:
      'See what one API key or OAuth client calls. Needs a super admin account. Use it after admin_api_usage_actors flags a credential. Returns the actor row (counts, flags, label, owner, revoked state), the request series for the window and the routes that credential called with hits, errors, throttled count and average time.',
    inputSchema: z.object({
      id: z.string().describe('UUID of the API key or OAuth client, the id of an api_key or oauth row from admin_api_usage_actors'),
      hours: z
        .number()
        .int()
        .min(1)
        .max(2160)
        .optional()
        .describe('Window in hours (default: 24, max: 2160 which is 90 days)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { id, hours } = params as { id: string; hours?: number };
      const res = await apiRequest(`/api/v1/admin/api-usage/credentials/${encodeURIComponent(id)}`, {
        query: { hours },
      });
      return formatResponse(res);
    },
  },

  {
    name: 'admin_api_usage_actor',
    description:
      'See which routes one caller used. Needs a super admin account. The caller is any row from admin_api_usage_actors: an API key, an OAuth client, a signed-in user or the IP address of an unauthenticated request. Returns the actor row (counts, flags, label, owner, revoked state), the request series for the window and the routes that caller used with hits, errors, throttled count and average time. Routes of users and IP addresses are counted from version 2.7.99 on, so for older hours their route list is shorter than their request count.',
    inputSchema: z.object({
      type: z.enum(['api_key', 'oauth', 'user', 'ip']).describe('Caller type, the type of the row from admin_api_usage_actors'),
      id: z
        .string()
        .describe('The id of the row from admin_api_usage_actors: a UUID for api_key, oauth and user, the IP address for ip'),
      hours: z
        .number()
        .int()
        .min(1)
        .max(2160)
        .optional()
        .describe('Window in hours (default: 24, max: 2160 which is 90 days)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { type, id, hours } = params as { type: string; id: string; hours?: number };
      const res = await apiRequest(
        `/api/v1/admin/api-usage/actors/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
        { query: { hours } },
      );
      return formatResponse(res);
    },
  },
];

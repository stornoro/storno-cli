import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated } from '../utils/errors.js';
import { getConfig, updateConfig } from '../config.js';

export const tools = [
  {
    name: 'companies_list',
    description:
      'List all companies belonging to the authenticated user\'s organization. Returns company details including CIF, addresses, bank info, sync settings, and ANAF token status. Use this to find company UUIDs for the companies_select tool.',
    inputSchema: z.object({}),
    handler: async (_params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const result = await apiRequest('/api/v1/companies');
      return formatResponse(result);
    },
  },

  {
    name: 'companies_get',
    description:
      'Get detailed information for a specific company by UUID. Returns all configuration settings, bank info, sync settings, and ANAF token validity status.',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/companies/${uuid}`);
      return formatResponse(result);
    },
  },

  {
    name: 'companies_create',
    description:
      'Add a company or an individual person to the organization. Company: give the CIF (with or without RO); ANAF supplies name, address and VAT status. Individual person (persoană fizică, the landlord who files D212 / C168 as a person): type "individual" with the CNP, full name, city and county (address optional); nothing is fetched from ANAF and the CNP is checked (13 digits, control digit). Never invent a CNP.',
    inputSchema: z.object({
      cif: z.string().optional().describe('Romanian tax identification number / CIF (e.g., "12345678" or "RO12345678") — companies only'),
      type: z.enum(['company', 'individual']).optional().describe('"individual" for an individual person identified by CNP (default company)'),
      cnp: z.string().optional().describe('The person\'s CNP (13 digits) — individuals only'),
      name: z.string().optional().describe('Full name — individuals only'),
      address: z.string().optional().describe('Street and number — individuals only'),
      city: z.string().optional().describe('City / localitate — individuals only (required)'),
      state: z.string().optional().describe('County / județ — individuals only (required)'),
      country: z.string().optional().describe('ISO country, default RO'),
      email: z.string().optional(),
      phone: z.string().optional(),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const p = params as { cif?: string; type?: string; cnp?: string };
      if (p.type === 'individual' || (p.cnp && !p.cif)) {
        const { cif: _cif, ...body } = params;
        return formatResponse(await apiRequest('/api/v1/companies', { method: 'POST', body: { ...body, type: 'individual' } }));
      }
      if (!p.cif) return 'Error: cif is required for a company; for an individual person pass type "individual" with cnp, name, city and state.';
      const result = await apiRequest('/api/v1/companies', {
        method: 'POST',
        body: { cif: p.cif },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_update',
    description:
      'Update configuration settings for a company. Note: core ANAF data (CIF, registration number, VAT status, official address) cannot be modified as they are synced from official ANAF sources. Only editable fields like contact info, bank details, and sync settings can be changed. Also sets the automatic overdue reminders: overdueRemindersEnabled turns them on, overdueReminderSteps sets when each email goes out and what it says. A step is sent on its day or up to 2 days late, never later, so turning the reminders on does not email clients about invoices that are long overdue. Exclude one client with clients_update (overdueRemindersDisabled) or one invoice with invoices_overdue_reminders.',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID'),
      name: z.string().optional().describe('Company display name'),
      bankName: z.string().optional().describe('Bank name'),
      bankAccount: z.string().optional().describe('IBAN account number'),
      bankBic: z.string().optional().describe('BIC/SWIFT code'),
      defaultCurrency: z
        .string()
        .optional()
        .describe('Default currency code (e.g., "RON", "EUR")'),
      phone: z.string().optional().describe('Contact phone number'),
      email: z.string().email().optional().describe('Contact email address'),
      syncDaysBack: z
        .number()
        .int()
        .min(1)
        .max(365)
        .optional()
        .describe('Number of days to sync back from ANAF (1-365)'),
      efacturaDelayHours: z
        .number()
        .int()
        .min(0)
        .max(72)
        .optional()
        .describe('Hours to delay e-Factura sync (0-72)'),
      overdueRemindersEnabled: z
        .boolean()
        .optional()
        .describe('Turn the automatic overdue reminders on or off (default off). When on, the client of each overdue, unpaid issued invoice gets one email per reminder step'),
      overdueReminderSteps: z
        .array(
          z.object({
            days: z.number().int().min(1).max(365).describe('Days after the due date when this step is sent (1-365, unique across the steps)'),
            subject: z.string().max(200).nullable().optional().describe('Email subject, one line, up to 200 characters, without < or >. Omit or null for the default subject'),
            body: z.string().max(5000).nullable().optional().describe('Email body, up to 5000 characters. Omit or null for the default body'),
          })
        )
        .min(1)
        .max(5)
        .nullable()
        .optional()
        .describe('Reminder steps, 1 to 5. null restores the default steps (3, 7 and 14 days). Subject and body take the variables [[client_name]], [[invoice_number]], [[total]], [[balance]], [[currency]], [[due_date]], [[issue_date]], [[days_overdue]], [[company_name]], [[client_outstanding]]'),
      archiveEnabled: z.boolean().optional().describe('Enable automatic archiving'),
      archiveRetentionYears: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe('Years to retain archived data (1-50)'),
      enabledModules: z
        .array(z.enum(['delivery_notes', 'receipts', 'proforma_invoices', 'recurring_invoices', 'reports', 'cash_register', 'efactura', 'spv_messages', 'pos']))
        .nullable()
        .optional()
        .describe('Array of enabled module keys for sidebar visibility (null = every module except pos). Valid keys: delivery_notes, receipts, proforma_invoices, recurring_invoices, reports, cash_register, efactura, spv_messages, pos. pos (mobile point of sale) is opt-in: it is off unless listed, so send the full list to turn it on without switching the others off'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid, ...rest } = params as { uuid: string } & Record<string, unknown>;
      const body: Record<string, unknown> = {};
      const fields = [
        'name',
        'bankName',
        'bankAccount',
        'bankBic',
        'defaultCurrency',
        'phone',
        'email',
        'syncDaysBack',
        'efacturaDelayHours',
        'overdueRemindersEnabled',
        'overdueReminderSteps',
        'archiveEnabled',
        'archiveRetentionYears',
        'enabledModules',
      ];
      for (const field of fields) {
        if (rest[field] !== undefined) body[field] = rest[field];
      }

      const result = await apiRequest(`/api/v1/companies/${uuid}`, {
        method: 'PATCH',
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_overdue_reminders_backlog',
    description:
      'Count or send the reminder backlog of a company: overdue, unpaid issued invoices that passed a reminder step before the daily run could send it (the reminders were off at the time, or the invoices were imported). The daily run never mails those. Calls POST /api/v1/companies/{uuid}/overdue-reminders/backlog. With dryRun true (the default here) nothing is sent: the result lists, per client, how many invoices and what balance an email would cover. With dryRun false each client gets one email listing all their backlog invoices, with the statement PDF attached, and every invoice is marked with the step it missed, so a second call sends nothing for them and the daily run continues with later steps. Clients and invoices excluded from reminders, clients without an email and unsubscribed recipients are left out and counted under skipped. Returns 422 REMINDERS_OFF when the company has the reminders off, 402 when the plan cannot send emails, 409 while another send is running. Requires company edit permission. Show the dry run to the user and get their confirmation before sending.',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID'),
      dryRun: z
        .boolean()
        .optional()
        .describe('true (default) = only count what would be sent; false = send the emails'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid, dryRun } = params as { uuid: string; dryRun?: boolean };
      const result = await apiRequest(`/api/v1/companies/${uuid}/overdue-reminders/backlog`, {
        method: 'POST',
        body: { dryRun: dryRun ?? true },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_delete',
    description:
      'Permanently delete a company and all associated data (invoices, clients, products, ANAF tokens). This triggers an asynchronous cascade deletion. Only Owner or Admin roles can delete companies. This action cannot be undone.',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID to delete'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/companies/${uuid}`, {
        method: 'DELETE',
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_upload_logo',
    description:
      'Upload a logo image for a company. Accepts PNG, JPG, or SVG files up to 2MB. The logo appears on PDF documents (invoices, proformas, delivery notes, receipts).',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID'),
      filePath: z.string().describe('Absolute path to the logo image file (PNG, JPG, or SVG)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid, filePath } = params as { uuid: string; filePath: string };
      const result = await apiRequest(`/api/v1/companies/${uuid}/logo`, {
        method: 'POST',
        filePath,
        fileFieldName: 'logo',
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_delete_logo',
    description:
      'Remove the logo from a company. PDFs will no longer include the company logo.',
    inputSchema: z.object({
      uuid: z.string().describe('Company UUID'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/companies/${uuid}/logo`, {
        method: 'DELETE',
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_toggle_sync',
    description:
      'Toggle ANAF SPV / e-Factura synchronization on or off for a specific company. Calls POST /api/v1/companies/{uuid}/toggle-sync — flips the company\'s syncEnabled boolean. Requires COMPANY_EDIT permission. Enabling fails with 422 (messageKey ERR_SYNC_ENABLE_NO_TOKEN) when the company has no valid ANAF OAuth token; connect via anaf_create_token_link first. Returns { syncEnabled, message }. To enable on a fresh company, the recipe is: companies_list → anaf_create_token_link (open the URL, complete OAuth) → anaf_validate_cif → companies_toggle_sync.',
    inputSchema: z.object({
      companyId: z
        .string()
        .describe('Company UUID. Use companies_list to find available UUIDs.'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const { companyId } = params as { companyId: string };
      const result = await apiRequest(`/api/v1/companies/${companyId}/toggle-sync`, {
        method: 'POST',
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_set_active',
    description:
      'Set the organization-level active company by UUID. Calls PUT /api/v1/companies/{uuid}/set-active on the server and returns the updated list of all companies with the new active company reflected. Requires COMPANY_EDIT permission. Use companies_list first to find available company UUIDs.',
    inputSchema: z.object({
      companyId: z
        .string()
        .describe('Company UUID to mark as the active company for the organization.'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { companyId } = params as { companyId: string };
      const result = await apiRequest(`/api/v1/companies/${companyId}/set-active`, {
        method: 'PUT',
      });
      return formatResponse(result);
    },
  },

  {
    name: 'companies_select',
    description:
      'Select the active company for the current session. This sets the X-Company header used by all subsequent invoice, client, product, and other company-scoped requests. Call companies_list first to find available company UUIDs.',
    inputSchema: z.object({
      companyId: z
        .string()
        .describe(
          'Company UUID to set as the active company for this session. All subsequent API calls will use this company context.'
        ),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      const { companyId } = params as { companyId: string };
      updateConfig({ companyId });

      return JSON.stringify(
        {
          success: true,
          message: `Active company set to: ${companyId}`,
          companyId,
        },
        null,
        2
      );
    },
  },
];

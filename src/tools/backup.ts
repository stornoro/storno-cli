import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated, noCompanySelected } from '../utils/errors.js';
import { getConfig } from '../config.js';

function getCompanyId(params: Record<string, unknown>): string | null {
  return (params.companyId as string) || getConfig().companyId;
}

export const tools = [
  {
    name: 'backup_create',
    description:
      'Create a new backup job for the active company. The backup is queued: the call returns the job (status pending) right away, and a worker builds the archive. Poll backup_status with the job ID until the status is completed, then call backup_download. It holds issued and received invoices (with lines, payments, attachments, share links and events), proformas, recurring invoices, delivery notes, clients, suppliers, products, document series, VAT rates, bank accounts, email templates and email history, e-Factura messages, borderou transactions and import jobs. It does not hold receipts, SPV documents, declarations, case files (dosare), the cash register, trial balances, company settings or members. Optionally include uploaded files (PDFs, XMLs).',
    inputSchema: z.object({
      includeFiles: z
        .boolean()
        .optional()
        .describe('Include uploaded files (PDFs, XMLs) in backup (default: true)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const body: Record<string, unknown> = {};
      if (params.includeFiles !== undefined) body.includeFiles = params.includeFiles;

      const result = await apiRequest('/api/v1/backup', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'backup_status',
    description:
      'Get the status of a backup job. Returns progress percentage and current step. Statuses: pending (queued), processing, completed (ready for backup_download), failed (see errorMessage). A job with no change for 3 hours is marked failed: its worker stopped, start a new one.',
    inputSchema: z.object({
      id: z.string().describe('Backup job ID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { id } = params as { id: string };
      const result = await apiRequest(`/api/v1/backup/${id}/status`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'backup_download',
    description:
      'Download a completed backup as a ZIP file. Returns base64-encoded binary data. The backup must be in "completed" status.',
    inputSchema: z.object({
      id: z.string().describe('Backup job ID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { id } = params as { id: string };
      const result = await apiRequest(`/api/v1/backup/${id}/download`, {
        companyId,
        binary: true,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'backup_restore',
    description:
      'Upload a backup ZIP file to restore company data. The restore is queued: the call returns the job (status pending) as soon as the upload is stored, and a worker runs the restore. Poll backup_restore_status with the job ID until the status is completed or failed; progress shows only at the end, because the restore runs in one transaction. Without purgeExisting, the restore only adds records the company is missing and leaves existing ones as they are; records deleted in the company stay deleted. WARNING: with purgeExisting true, the data types the backup holds (invoices, proformas, recurring invoices, delivery notes, payments, clients, suppliers, products, series, VAT rates, bank accounts, email templates and history, e-Factura messages, borderou transactions, import jobs) are deleted before restoring. Receipts, SPV documents, declarations, case files, the cash register, trial balances, settings and members are kept, but their links to records missing from the backup are cleared, and e-Factura submissions, product aliases and supplier mappings that point at such records are deleted. If the restore fails, nothing is deleted.',
    inputSchema: z.object({
      filePath: z.string().describe('Absolute path to the backup ZIP file to restore'),
      purgeExisting: z
        .boolean()
        .optional()
        .describe('Delete the company data of the types the backup holds before restoring; everything outside the backup stays (default: false)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { filePath, purgeExisting } = params as {
        filePath: string;
        purgeExisting?: boolean;
      };

      const formFields: Record<string, string> = {};
      if (purgeExisting !== undefined) formFields.purgeExisting = String(purgeExisting);

      const result = await apiRequest('/api/v1/backup/restore', {
        method: 'POST',
        companyId,
        filePath,
        formFields,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'backup_restore_status',
    description:
      'Get the status of a restore job started with backup_restore. Statuses: pending (queued), processing, completed (metadata holds the rows written per table), failed (see errorMessage; nothing was changed). A job with no change for 3 hours is marked failed.',
    inputSchema: z.object({
      id: z.string().describe('Restore job ID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { id } = params as { id: string };
      const result = await apiRequest(`/api/v1/backup/restore/${id}/status`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'backup_history',
    description:
      'List recent backup jobs for the active company. Returns job ID, status, creation date, file size, and whether files were included.',
    inputSchema: z.object({
      limit: z
        .number()
        .int()
        .optional()
        .describe('Number of results (max 50, default: 20)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { limit } = params as { limit?: number };
      const result = await apiRequest('/api/v1/backup/history', {
        companyId,
        query: { limit },
      });
      return formatResponse(result);
    },
  },
];

import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated, noCompanySelected } from '../utils/errors.js';
import { getConfig } from '../config.js';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import type { ApiError, ApiResponse } from '../client.js';
import { isHosted } from '../hosted.js';
import { uploadLinkResponse } from '../upload-tickets.js';

const BALANCE_MAX_BYTES = 10 * 1024 * 1024;

/** What to do about each per-file refusal of POST /api/v1/balances/upload. */
const BALANCE_UPLOAD_HINTS: Record<string, string> = {
  INVALID_TYPE: 'the file is not a PDF. Export the trial balance as PDF from the accounting program and upload that file.',
  FILE_TOO_LARGE: 'the file is over 10 MB. A trial balance PDF is normally under 1 MB; check that this is the right file.',
  DUPLICATE_FILE: 'this exact file is already uploaded for the company. Nothing changed; find it with balance_list.',
  PARSE_ERROR: 'the parser could not read the document. It must be the trial balance (balanta de verificare) exported as PDF with selectable text, not a scan or a photo.',
  CUI_MISMATCH: 'the tax id printed in the document belongs to another company. Pass the companyId of the company the balance is for (companies_list).',
  NO_YEAR: 'the year of the balance could not be read from the document. The period must be printed in the header of the PDF.',
  NO_MONTH: 'the month of the balance could not be read from the document. The period must be printed in the header of the PDF.',
};

interface BalanceUploadResult {
  filename: string;
  success: boolean;
  id?: string;
  year?: number;
  month?: number;
  status?: string;
  totalAccounts?: number | null;
  error?: string;
  code?: string;
}

/** The API answer as it came, followed by what each outcome means for the caller. */
export function formatBalanceUpload(res: ApiResponse<{ results?: BalanceUploadResult[] }> | ApiError): string {
  if (!res.ok) {
    if (res.status === 404) {
      return 'Error 404: Company not found. The companyId is wrong or the company is not in your organization; list the companies with companies_list.';
    }
    if (res.status === 403) {
      return 'Error 403: Permission denied. Uploading a trial balance needs the report.view permission on this company; an owner or admin of the organization can grant it (members_update).';
    }
    if (res.status === 402) {
      return 'Error 402 (PLAN_LIMIT): Reports are not available on the plan of this organization, and trial balances are part of reports. The upload works after an upgrade to a plan with reports.';
    }
    if (res.status >= 500) {
      return `Error ${res.status}: The Storno API failed while storing the balance. Nothing in the request was wrong; check balance_list for the state of that month and try again later.`;
    }
    return formatResponse(res);
  }

  const results = res.data?.results ?? [];
  const notes: string[] = [];
  for (const r of results) {
    if (r.success) {
      const period = `${r.year}-${String(r.month).padStart(2, '0')}`;
      if (r.status === 'completed') {
        notes.push(`${r.filename}: stored and parsed for ${period}, status completed. Read the accounts with balance_rows, id ${r.id}.`);
      } else {
        notes.push(`${r.filename}: stored for ${period}, status ${r.status}. The accounts are parsed in the background; call balance_list with year ${r.year} until the status is completed (or failed), then balance_rows with id ${r.id}.`);
      }
    } else {
      notes.push(`${r.filename}: refused (${r.code ?? 'no code'}), ${BALANCE_UPLOAD_HINTS[r.code ?? ''] ?? r.error ?? 'no reason given.'}`);
    }
  }
  return [JSON.stringify(res.data, null, 2), '', ...notes].join('\n');
}

/** A reason the local file cannot be sent, or null when it looks like a PDF within the size limit. */
function balanceFileProblem(abs: string): string | null {
  let size: number;
  try {
    const stat = statSync(abs);
    if (!stat.isFile()) return `Error: ${abs} is a directory, not a file. Pass the absolute path of the trial balance PDF.`;
    size = stat.size;
  } catch {
    return `Error: File not found: ${abs}. Pass the absolute path of the trial balance PDF on this computer.`;
  }
  const name = basename(abs);
  if (extname(abs).toLowerCase() !== '.pdf') {
    return `Error: ${name} is not a PDF. Only the trial balance exported as PDF is accepted; export it again as PDF from the accounting program.`;
  }
  if (size === 0) return `Error: ${name} is empty.`;
  if (size > BALANCE_MAX_BYTES) return `Error: ${name} is over 10 MB, the limit for a trial balance.`;
  const head = Buffer.alloc(5);
  const fd = openSync(abs, 'r');
  try {
    readSync(fd, head, 0, 5, 0);
  } finally {
    closeSync(fd);
  }
  if (head.toString('latin1') !== '%PDF-') {
    return `Error: ${name} has the .pdf extension but is not a PDF file. Export the trial balance again as PDF from the accounting program.`;
  }
  return null;
}

export const tools = [
  {
    name: 'reports_vat',
    description:
      'VAT (TVA) summary of a period: issued (collected) and received (deductible) invoices totalled and broken down by VAT rate, net VAT and invoice counts, in the invoice currencies. Period: year+month (default: current month), year+quarter, year+period=year (whole year) or from+to (YYYY-MM-DD). Filters: direction (outgoing|incoming), clientId, supplierId, currency (ISO code), vatRate (only the lines at that rate count), documentType (invoice|credit_note), finalOnly (default true: drafts, rejected and converted documents stay out; false includes them). The rate rows are the configured rates of the company legal in the period plus every rate the documents use, so a rate with no documents shows as zero; availableVatRates lists those rates (unaffected by the vatRate filter) for picking a vatRate. Requires X-Company header (companyId param or STORNO_COMPANY_ID env var).',
    inputSchema: z.object({
      year: z.number().int().min(2000).max(2100).optional().describe('Report year (default: current year)'),
      month: z.number().int().min(1).max(12).optional().describe('Report month (1–12); the default period when no quarter / period / range is given'),
      quarter: z.number().int().min(1).max(4).optional().describe('Quarter (1–4) instead of a month'),
      period: z.enum(['year']).optional().describe("'year' for the whole year"),
      from: z.string().optional().describe('Range start, YYYY-MM-DD (with to)'),
      to: z.string().optional().describe('Range end, YYYY-MM-DD (with from)'),
      direction: z.enum(['outgoing', 'incoming']).optional().describe('Only issued or only received invoices'),
      clientId: z.string().optional().describe('Only invoices of this client (UUID)'),
      supplierId: z.string().optional().describe('Only invoices of this supplier (UUID)'),
      currency: z.string().optional().describe('Only invoices in this currency (ISO code, e.g. RON)'),
      vatRate: z.number().optional().describe('Only the lines at this VAT rate (e.g. 21); totals are then summed from those lines'),
      documentType: z.enum(['invoice', 'credit_note']).optional().describe('Only invoices or only credit notes'),
      finalOnly: z.boolean().optional().describe('Default true: leave drafts, rejected and converted documents out. false includes them. Cancelled ones never count'),
      companyId: z.string().optional().describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { companyId, ...rest } = params as Record<string, unknown> & { companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const query: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(rest)) {
        if (v !== undefined && v !== null && v !== '') query[k] = v as string | number | boolean;
      }
      // Sent both ways so the result does not depend on the server default.
      query.finalOnly = query.finalOnly === false ? 0 : 1;

      const res = await apiRequest('/api/v1/reports/vat', {
        companyId: effectiveCompanyId,
        query,
      });
      return formatResponse(res);
    },
  },
  {
    name: 'reports_vat_oss',
    description:
      'Quarterly OSS (One Stop Shop, EU special scheme) view of the VAT: VAT charged to consumers in other EU member states, grouped by state of consumption, rate and invoice currency, converted to EUR at the ECB rate of the last day of the quarter (the D398 rule). Returns the payment due date (end of the month after the quarter), the unique reference RO/<vatCode>/Q<n>.<year> and the ANAF OSS account. EUR amounts are null while the quarter is still running (no ECB rate yet).',
    inputSchema: z.object({
      year: z.number().int().min(2000).max(2100).describe('Report year (e.g. 2026)'),
      quarter: z.number().int().min(1).max(4).describe('Quarter (1–4)'),
      companyId: z.string().optional().describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { year, quarter, companyId } = params as { year: number; quarter: number; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest('/api/v1/reports/vat/oss', {
        companyId: effectiveCompanyId,
        query: { year, quarter },
      });
      return formatResponse(res);
    },
  },
  {
    name: 'reports_sales_analysis',
    description:
      'Generate a sales analysis report for a date range. Returns KPI summary (annual total, invoiced, collected, outstanding), monthly revenue trends, recent invoices, top clients, and top products. kpiSummary.periodCollected is the money received in the range: every payment dated in the range on an issued invoice, partial ones included, whatever the invoice issue date; its count is the invoices paid and paymentCount the payments. Requires X-Company header (companyId param or STORNO_COMPANY_ID env var).',
    inputSchema: z.object({
      dateFrom: z
        .string()
        .describe('Start date in YYYY-MM-DD format (e.g. 2026-01-01)'),
      dateTo: z
        .string()
        .describe('End date in YYYY-MM-DD format (e.g. 2026-02-26)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { dateFrom, dateTo, companyId } = params as {
        dateFrom: string;
        dateTo: string;
        companyId?: string;
      };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest('/api/v1/reports/sales', {
        companyId: effectiveCompanyId,
        query: { dateFrom, dateTo },
      });
      return formatResponse(res);
    },
  },
  {
    name: 'balance_analysis',
    description:
      'Get balance analysis (Analiza Balante) for a year. Returns the standard indicator bag (revenue, expenses, profit, turnover, salaries, etc.), monthly evolution, top expenses, year-over-year comparison, plus 8 grouped financial-ratio sections: balanceSheet (raw figures), liquidity (current/quick/cash ratio + working capital + NFR + net cash), solvency (debt-to-equity, financial autonomy, debt ratio, general solvency, interest coverage), profitabilityRatios (gross/operating/EBITDA/net margins, ROA/ROE/ROCE, EBIT, EBITDA), efficiency (asset/fixed-asset/inventory turnover, DSO/DPO/CCC), fiscal (VAT payable, salary debts, state-budget debts, micro-enterprise EUR threshold, VAT RON threshold), cashflow (cash runway in months, burn rate, break-even, contribution rate, operating leverage), aging (receivables aging buckets 0-30/31-60/61-90/90+ with IFRS 9 simplified provision), concentration (top 5/10 client revenue share, top clients list), profitTaxEstimate (information only, from invoices alone: per quarter and year to date, revenue from issued invoices and expenses from received invoices in RON — invoice rate, else BNR monthly average — gross profit, 16% profit tax and the 1%/3% micro tax for comparison; salaries, payment fees and non-invoiced costs are missing, so the real tax is lower; with tips[] — sponsorship headroom, reinvested-profit lever for the running quarter, missing-expenses warning, dividends after taxes, employee benefits, R&D, advance payments). Each ratio carries status: normal|warning|critical|na. Trial-balance sections show hasData=false until balances are uploaded; aging, concentration and profitTaxEstimate come from invoice data. Requires X-Company header.',
    inputSchema: z.object({
      year: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .describe('Analysis year (e.g. 2025)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { year, companyId } = params as { year: number; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest('/api/v1/balances/analysis', {
        companyId: effectiveCompanyId,
        query: { year },
      });
      return formatResponse(res);
    },
  },
  {
    name: 'balance_upload',
    description:
      'Upload a trial balance (balanta de verificare) for a company. Accepts one PDF with selectable text, up to 10 MB, as exported by the accounting program; scans and spreadsheets are refused. The year and the month are read from the document, never passed in; when the document prints a tax id, it must be the one of the company. The call returns as soon as the file is stored, normally with status pending: the accounts are parsed in the background, so follow it with balance_list until the status is completed or failed, then read the accounts with balance_rows. A month that already has a balance is replaced without a warning: the old balance and its rows are deleted before the new file is parsed, so a file that later fails parsing leaves that month with a failed balance. The exact same file uploaded twice is refused (DUPLICATE_FILE). Other per-file refusals: INVALID_TYPE, FILE_TOO_LARGE, PARSE_ERROR, CUI_MISMATCH, NO_YEAR, NO_MONTH. Needs the report.view permission (403 otherwise) and a plan with reports (402 PLAN_LIMIT). When the connector runs on the user\'s computer, pass filePath. On the hosted connector (mcp.storno.ro) the server cannot read the user\'s disk: call the tool without filePath and it returns uploadUrl, a link valid 10 minutes for one upload, which the user opens to choose the PDF.',
    inputSchema: z.object({
      filePath: z
        .string()
        .optional()
        .describe('Absolute path of the PDF on the computer the connector runs on. Required there; leave it out on the hosted connector to get an upload link'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      const token = getConfig().token;
      if (!token) return notAuthenticated();

      const { filePath, companyId } = params as { filePath?: string; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      if (!filePath) {
        if (!isHosted()) {
          return 'Error: filePath is required: the absolute path of the trial balance PDF on this computer.';
        }
        return uploadLinkResponse(
          {
            tool: 'balance_upload',
            apiPath: '/api/v1/balances/upload',
            fieldName: 'files[]',
            companyId: effectiveCompanyId,
            extensions: ['pdf'],
            maxBytes: BALANCE_MAX_BYTES,
            title: 'Balanță de verificare (PDF)',
            followUp: 'balance_list for the year of the balance, until its status is completed',
          },
          token,
        );
      }

      const abs = resolve(filePath);
      const problem = balanceFileProblem(abs);
      if (problem) return problem;

      const res = await apiRequest<{ results?: BalanceUploadResult[] }>('/api/v1/balances/upload', {
        method: 'POST',
        companyId: effectiveCompanyId,
        filePath: abs,
        fileFieldName: 'files[]',
      });
      return formatBalanceUpload(res);
    },
  },
  {
    name: 'balance_list',
    description:
      'List uploaded trial balances (Balante de verificare) for a year. Shows upload status (pending/processing/completed/failed), month, account count, and source software for each uploaded balance.',
    inputSchema: z.object({
      year: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .describe('Year to list balances for (e.g. 2025)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { year, companyId } = params as { year: number; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest('/api/v1/balances', {
        companyId: effectiveCompanyId,
        query: { year },
      });
      return formatResponse(res);
    },
  },
  {
    name: 'balance_rows',
    description:
      'Get the parsed account rows for a trial balance. Returns all account codes, names, and 10 numeric columns (initial/previous/current/total/final debit & credit). Useful for verifying PDF parsing results.',
    inputSchema: z.object({
      id: z.string().describe('Trial balance UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { id, companyId } = params as { id: string; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest(`/api/v1/balances/${id}/rows`, {
        companyId: effectiveCompanyId,
      });
      return formatResponse(res);
    },
  },
  {
    name: 'balance_reprocess',
    description:
      'Reprocess a trial balance PDF. Re-parses the PDF file and updates the account rows. Useful after parser improvements.',
    inputSchema: z.object({
      id: z.string().describe('Trial balance UUID to reprocess'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { id, companyId } = params as { id: string; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest(`/api/v1/balances/${id}/reprocess`, {
        companyId: effectiveCompanyId,
        method: 'POST',
      });
      return formatResponse(res);
    },
  },
  {
    name: 'balance_delete',
    description:
      'Delete an uploaded trial balance by ID. This soft-deletes the balance and its parsed account rows.',
    inputSchema: z.object({
      id: z.string().describe('Trial balance UUID to delete'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID (overrides STORNO_COMPANY_ID env var)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();

      const { id, companyId } = params as { id: string; companyId?: string };
      const effectiveCompanyId = companyId || getConfig().companyId;
      if (!effectiveCompanyId) return noCompanySelected();

      const res = await apiRequest(`/api/v1/balances/${id}`, {
        companyId: effectiveCompanyId,
        method: 'DELETE',
      });
      return formatResponse(res);
    },
  },
];

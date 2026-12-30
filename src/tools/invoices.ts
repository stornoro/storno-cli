import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated, noCompanySelected } from '../utils/errors.js';
import { preparePayload } from '../utils/document-payload.js';
import { getConfig } from '../config.js';

const INVOICE_TYPE_CODES = [
  'standard',
  'reverse_charge',
  'exempt_with_deduction',
  'services_art_311',
  'sales_art_312',
  'non_taxable',
  'special_regime_art_314_315',
  'non_transfer',
  'simplified',
  'services_art_278',
  'exempt_art_294_ab',
  'exempt_art_294_cd',
  'self_billing',
] as const;

const lineUblExtensionsSchema = z
  .object({
    invoicePeriod: z
      .object({
        startDate: z.string().optional().describe('Period start date (YYYY-MM-DD)'),
        endDate: z.string().optional().describe('Period end date (YYYY-MM-DD)'),
      })
      .optional()
      .describe('Billing period for this line'),
    allowanceCharges: z
      .array(
        z.object({
          chargeIndicator: z.boolean().describe('false=allowance/discount, true=charge/surcharge'),
          reasonCode: z.string().optional().describe('Allowance/charge reason code'),
          reason: z.string().optional().describe('Reason text'),
          amount: z.string().describe('Allowance/charge amount (numeric string, e.g. "5.00")'),
          baseAmount: z.string().optional().describe('Base amount for percentage calculation'),
          multiplierFactorNumeric: z.string().optional().describe('Percentage (e.g. "10.00" for 10%)'),
        })
      )
      .optional()
      .describe('Line-level allowances/charges (max 10)'),
    additionalItemProperties: z
      .array(
        z.object({
          name: z.string().describe('Property name (max 50 chars)'),
          value: z.string().describe('Property value (max 100 chars)'),
        })
      )
      .optional()
      .describe('Additional item properties for UBL (max 20)'),
    originCountry: z
      .string()
      .optional()
      .describe('Item origin country code (ISO 3166-1 alpha-2, e.g. "DE")'),
  })
  .optional()
  .describe('UBL extension fields for this line item');

const documentUblExtensionsSchema = z
  .object({
    invoicePeriod: z
      .object({
        startDate: z.string().optional().describe('Period start date (YYYY-MM-DD)'),
        endDate: z.string().optional().describe('Period end date (YYYY-MM-DD)'),
        descriptionCode: z.string().optional().describe('Period description code (e.g. "35")'),
      })
      .optional()
      .describe('Invoice billing period (BT-73/BT-74/BT-8)'),
    delivery: z
      .object({
        actualDeliveryDate: z.string().optional().describe('Actual delivery date (YYYY-MM-DD)'),
        deliveryAddress: z
          .object({
            streetName: z.string().optional(),
            cityName: z.string().optional(),
            countrySubentity: z.string().optional().describe('e.g. "RO-CJ"'),
            countryCode: z.string().optional().describe('ISO 3166-1 alpha-2 (e.g. "RO")'),
          })
          .optional()
          .describe('Delivery location address'),
      })
      .optional()
      .describe('Delivery information (BG-13)'),
    allowanceCharges: z
      .array(
        z.object({
          chargeIndicator: z.boolean().describe('false=allowance/discount, true=charge/surcharge'),
          reasonCode: z.string().optional().describe('Allowance/charge reason code (e.g. "95")'),
          reason: z.string().optional().describe('Reason text (e.g. "Discount 10%")'),
          amount: z.string().describe('Amount (numeric string, e.g. "100.00")'),
          baseAmount: z.string().optional().describe('Base amount for percentage calculation'),
          multiplierFactorNumeric: z.string().optional().describe('Percentage (e.g. "10.00" for 10%)'),
          taxCategoryCode: z.string().describe('VAT category: S, Z, E, AE, K, G, or O'),
          taxRate: z.string().describe('VAT rate (e.g. "19.00")'),
        })
      )
      .optional()
      .describe('Document-level allowances/charges (max 20). Adjusts TaxTotal and LegalMonetaryTotal in generated UBL XML.'),
    prepaidAmount: z
      .string()
      .optional()
      .describe('Prepaid amount (numeric string >= 0). Reduces PayableAmount in UBL XML.'),
    additionalDocumentReferences: z
      .array(
        z.object({
          id: z.string().describe('Reference identifier (max 200 chars)'),
          documentTypeCode: z.string().optional().describe('Document type code (e.g. "916")'),
          documentDescription: z.string().optional().describe('Description (e.g. "Timesheet")'),
        })
      )
      .optional()
      .describe('Additional document references (max 10)'),
  })
  .optional()
  .describe(
    'UBL extension fields for advanced e-Factura compliance. These map directly to UBL XML elements not covered by the standard invoice fields.'
  );

const lineItemSchema = z.object({
  description: z.string().describe('Line item description (product or service name)'),
  quantity: z.number().describe('Quantity of items'),
  unitPrice: z.number().describe('Unit price per item (excluding VAT by default)'),
  vatRateId: z.string().optional().describe("VAT rate UUID from vat_rates_list: the line takes that rate's percentage and category. Send this or vatRate. With neither, the line gets 21% VAT, also when the company is not a VAT payer."),
  vatRate: z.number().optional().describe('VAT percentage for the line, e.g. 21, 11, 9 or 0. Wins over vatRateId. With neither sent the line gets 21%, so for a company that is not a VAT payer always send 0.'),
  vatCategoryCode: z.string().optional().describe('UBL VAT category code. Default S; a 0% rate becomes Z on its own. Set it only for special cases: O (not subject to VAT), E (exempt), AE (reverse charge), K (intra-community), G (export).'),
  unitOfMeasure: z
    .string()
    .optional()
    .describe('Unit of measure code (e.g., "BUC", "ORE", "KG"). From invoice-defaults.'),
  productId: z
    .string()
    .optional()
    .describe('Product UUID reference from products catalog (optional)'),
  discount: z.number().optional().describe('Fixed discount amount to subtract'),
  discountPercent: z
    .number()
    .optional()
    .describe('Discount as a percentage (e.g., 10 for 10%)'),
  vatIncluded: z
    .boolean()
    .optional()
    .describe('Whether unitPrice already includes VAT (default: false)'),
  productCode: z.string().optional().describe('Product code or SKU for reference'),
  ublExtensions: lineUblExtensionsSchema,
});

function getCompanyId(params: Record<string, unknown>): string | null {
  return (params.companyId as string) || getConfig().companyId;
}

export const tools = [
  {
    name: 'invoices_list',
    description:
      'List invoices for the active company with pagination, filtering, and sorting. Supports filtering by status (draft/issued/sent_to_provider/validated/rejected/cancelled), direction (incoming/outgoing), date range, client, and search term. Returns paginated results with totals.',
    inputSchema: z.object({
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      page: z.number().int().optional().describe('Page number (default: 1)'),
      limit: z
        .number()
        .int()
        .optional()
        .describe('Items per page, max 100 (default: 20)'),
      search: z
        .string()
        .optional()
        .describe('Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code'),
      status: z
        .enum([
          'draft',
          'issued',
          'sent_to_provider',
          'validated',
          'rejected',
          'cancelled',
        ])
        .optional()
        .describe('Filter by invoice status'),
      direction: z
        .enum(['incoming', 'outgoing'])
        .optional()
        .describe('Filter by direction: incoming or outgoing invoices'),
      dateFrom: z
        .string()
        .optional()
        .describe('Start date filter on the issue date, ISO 8601 (YYYY-MM-DD)'),
      dateTo: z
        .string()
        .optional()
        .describe('End date filter on the issue date, ISO 8601 (YYYY-MM-DD)'),
      clientId: z.string().optional().describe('Filter by client UUID'),
      sort: z
        .enum(['issueDate', 'number', 'total', 'dueDate'])
        .optional()
        .describe('Field to sort by (default: issueDate)'),
      order: z
        .enum(['asc', 'desc'])
        .optional()
        .describe('Sort order: asc or desc (default: desc)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const {
        page,
        limit,
        search,
        status,
        direction,
        dateFrom,
        dateTo,
        clientId,
        sort,
        order,
      } = params as Record<string, string | number | undefined>;

      const result = await apiRequest('/api/v1/invoices', {
        companyId,
        query: {
          page: page as number | undefined,
          limit: limit as number | undefined,
          search: search as string | undefined,
          status: status as string | undefined,
          direction: direction as string | undefined,
          dateFrom: dateFrom as string | undefined,
          dateTo: dateTo as string | undefined,
          clientId: clientId as string | undefined,
          sort: sort as string | undefined,
          order: order as string | undefined,
        },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_get',
    description:
      'Get complete details for a specific invoice by UUID, including all line items, payment history, events timeline, attachments, client and supplier info, XML/PDF generation status, and ANAF submission details.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_create',
    description:
      'Create a new draft invoice. Requires at least one line item and either a clientId or receiverName/receiverCif. The invoice starts in "draft" status and can be edited until issued. Use invoices_issue to finalize and generate XML/PDF.',
    inputSchema: z.object({
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      clientId: z
        .string()
        .optional()
        .describe('Client UUID (from clients_list). Either clientId or receiverName should be provided.'),
      receiverName: z
        .string()
        .optional()
        .describe('Receiver name (used when no client entity exists). Either clientId or receiverName should be provided.'),
      receiverCif: z
        .string()
        .optional()
        .describe('Receiver tax ID / CIF (used together with receiverName when no client entity exists)'),
      documentType: z
        .enum(['invoice', 'credit_note'])
        .optional()
        .describe('Document type (default: invoice)'),
      parentDocumentId: z
        .string()
        .optional()
        .describe('Parent document UUID (required for credit notes / refunds)'),
      issueDate: z
        .string()
        .describe('Invoice issue date in ISO 8601 format (YYYY-MM-DD)'),
      dueDate: z
        .string()
        .optional()
        .describe('Payment due date in ISO 8601 format (YYYY-MM-DD)'),
      seriesId: z
        .string()
        .optional()
        .describe('Invoice series UUID (from document_series_list). Uses default if not provided.'),
      currency: z
        .string()
        .optional()
        .describe('ISO 4217 currency code (default: RON)'),
      exchangeRate: z
        .number()
        .optional()
        .describe('RON per unit of the invoice currency. Omit it: the BNR rate for the tax date is stored when the invoice is issued. Send it only to force another rate.'),
      invoiceTypeCode: z
        .enum(INVOICE_TYPE_CODES)
        .optional()
        .describe(
          'Tax regime / invoice type code. standard = default commercial invoice; reverse_charge = taxare inversa; the other values map to specific Romanian tax-code articles.'
        ),
      notes: z
        .string()
        .optional()
        .describe('Public notes visible to the client'),
      paymentTerms: z
        .string()
        .optional()
        .describe('Payment terms description (e.g., "Net 30")'),
      deliveryLocation: z
        .string()
        .optional()
        .describe('Delivery address'),
      projectReference: z
        .string()
        .optional()
        .describe('Project reference number'),
      orderNumber: z
        .string()
        .optional()
        .describe('Purchase order number'),
      contractNumber: z
        .string()
        .optional()
        .describe('Contract reference number'),
      issuerName: z
        .string()
        .optional()
        .describe('Name of person issuing the invoice'),
      issuerId: z
        .string()
        .optional()
        .describe('Issuer ID number'),
      mentions: z
        .string()
        .optional()
        .describe('Additional legal mentions on the invoice'),
      internalNote: z
        .string()
        .optional()
        .describe('Internal note (not visible to the client)'),
      salesAgent: z
        .string()
        .optional()
        .describe('Sales agent name'),
      deputyName: z
        .string()
        .optional()
        .describe('Deputy/representative name'),
      deputyIdentityCard: z
        .string()
        .optional()
        .describe('Deputy ID card number'),
      deputyAuto: z
        .string()
        .optional()
        .describe('Deputy vehicle registration number'),
      tvaLaIncasare: z
        .boolean()
        .optional()
        .describe('VAT on collection / TVA la încasare (default: false)'),
      platitorTva: z
        .boolean()
        .optional()
        .describe('Whether sender is VAT payer (default: false)'),
      plataOnline: z
        .boolean()
        .optional()
        .describe('Enable online payment via Stripe (default: from company settings)'),
      showClientBalance: z
        .boolean()
        .optional()
        .describe('Show client balance on invoice (default: false)'),
      idempotencyKey: z
        .string()
        .optional()
        .describe('Idempotency key to prevent duplicate creation. Scoped to the company: the same key on another company creates a separate invoice. A retry with the same key returns the first invoice, and collect is not applied again once the invoice has a payment.'),
      // e-Factura BT fields (CIUS-RO schematron compliance)
      taxPointDate: z
        .string()
        .optional()
        .describe('Tax point date if different from issue date (YYYY-MM-DD)'),
      taxPointDateCode: z
        .string()
        .optional()
        .describe('Tax point date code'),
      buyerReference: z
        .string()
        .optional()
        .describe('Buyer reference identifier (BT-10)'),
      receivingAdviceReference: z
        .string()
        .optional()
        .describe('Receiving advice reference'),
      despatchAdviceReference: z
        .string()
        .optional()
        .describe('Despatch advice reference'),
      tenderOrLotReference: z
        .string()
        .optional()
        .describe('Tender or lot reference'),
      invoicedObjectIdentifier: z
        .string()
        .optional()
        .describe('Invoiced object identifier'),
      buyerAccountingReference: z
        .string()
        .optional()
        .describe('Buyer accounting reference'),
      businessProcessType: z
        .string()
        .optional()
        .describe('Business process type (e.g., "urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1")'),
      collect: z
        .union([
          z.boolean(),
          z.object({
            value: z.number().optional().describe('Payment amount (defaults to invoice total)'),
            type: z.enum(['bank_transfer', 'cash', 'card', 'other']).optional().describe('Payment method (default: bank_transfer)'),
            issueDate: z.string().optional().describe('Payment date (YYYY-MM-DD)'),
            documentNumber: z.string().optional().describe('Payment reference number'),
            mentions: z.string().optional().describe('Payment notes'),
          }),
        ])
        .optional()
        .describe(
          'Record an immediate payment. Pass true for full payment with defaults, or an object with value/type/issueDate/documentNumber/mentions for details.'
        ),
      penaltyEnabled: z
        .boolean()
        .optional()
        .describe('Enable late payment penalty (default: false)'),
      penaltyPercentPerDay: z
        .number()
        .optional()
        .describe('Daily penalty percentage (e.g., 0.05 for 0.05% per day)'),
      penaltyGraceDays: z
        .number()
        .int()
        .optional()
        .describe('Grace period in days before penalty starts applying'),
      language: z
        .enum(['ro', 'en', 'de', 'fr'])
        .optional()
        .describe('Document language for PDF generation (default: ro)'),
      autoApplyVatRules: z
        .boolean()
        .optional()
        .describe('Auto-apply VAT rules (reverse charge for VIES-valid EU clients, OSS destination rate for non-VIES EU clients). Default: false.'),
      vatIncluded: z
        .boolean()
        .optional()
        .describe('When used with autoApplyVatRules, sets whether unit prices include VAT on all lines. Ensures correct totals after VAT rules change rates.'),
      paymentMethod: z
        .enum(['bank_transfer', 'cash', 'card', 'cheque', 'other'])
        .optional()
        .describe('Payment method: bank_transfer (default), cash, card, cheque, other'),
      ublExtensions: documentUblExtensionsSchema,
      lines: z
        .array(lineItemSchema)
        .describe('Invoice line items (at least one required)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { companyId: _cid, ...body } = params;

      const result = await apiRequest('/api/v1/invoices', {
        method: 'POST',
        companyId,
        body: await preparePayload(body as Record<string, unknown>, companyId),
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_update',
    description:
      'Update an existing draft invoice. Only invoices with status "draft" can be updated. When updating the lines array, the entire array is replaced — include all lines you want to keep. Once issued, use invoices_cancel instead.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to update'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      clientId: z.string().optional().describe('Client UUID'),
      receiverName: z.string().optional().describe('Receiver name (when no client entity exists)'),
      receiverCif: z.string().optional().describe('Receiver tax ID / CIF'),
      documentType: z.enum(['invoice', 'credit_note']).optional().describe('Document type'),
      parentDocumentId: z.string().optional().describe('Parent document UUID (for credit notes)'),
      seriesId: z.string().optional().describe('Invoice series UUID'),
      issueDate: z
        .string()
        .optional()
        .describe('Invoice issue date (YYYY-MM-DD)'),
      dueDate: z
        .string()
        .optional()
        .describe('Payment due date (YYYY-MM-DD)'),
      currency: z.string().optional().describe('ISO 4217 currency code'),
      exchangeRate: z.number().optional().describe('RON per unit of the invoice currency. Omit it to keep the automatic BNR rate; a change of currency or tax date drops the stored rate.'),
      invoiceTypeCode: z.enum(INVOICE_TYPE_CODES).optional().describe('Tax regime / invoice type code'),
      notes: z.string().optional().describe('Public notes visible to the client'),
      paymentTerms: z.string().optional().describe('Payment terms description'),
      deliveryLocation: z.string().optional().describe('Delivery address'),
      projectReference: z.string().optional().describe('Project reference number'),
      orderNumber: z.string().optional().describe('Purchase order number'),
      contractNumber: z.string().optional().describe('Contract reference number'),
      issuerName: z.string().optional().describe('Name of person issuing the invoice'),
      issuerId: z.string().optional().describe('Issuer ID number'),
      mentions: z.string().optional().describe('Additional legal mentions'),
      internalNote: z.string().optional().describe('Internal note (not visible to client)'),
      salesAgent: z.string().optional().describe('Sales agent name'),
      deputyName: z.string().optional().describe('Deputy/representative name'),
      deputyIdentityCard: z.string().optional().describe('Deputy ID card number'),
      deputyAuto: z.string().optional().describe('Deputy vehicle registration'),
      tvaLaIncasare: z.boolean().optional().describe('VAT on collection / TVA la încasare'),
      platitorTva: z.boolean().optional().describe('Whether sender is VAT payer'),
      plataOnline: z.boolean().optional().describe('Enable online payment via Stripe'),
      showClientBalance: z.boolean().optional().describe('Show client balance on invoice'),
      // e-Factura BT fields
      taxPointDate: z.string().optional().describe('Tax point date (YYYY-MM-DD)'),
      taxPointDateCode: z.string().optional().describe('Tax point date code'),
      buyerReference: z.string().optional().describe('Buyer reference identifier'),
      receivingAdviceReference: z.string().optional().describe('Receiving advice reference'),
      despatchAdviceReference: z.string().optional().describe('Despatch advice reference'),
      tenderOrLotReference: z.string().optional().describe('Tender or lot reference'),
      invoicedObjectIdentifier: z.string().optional().describe('Invoiced object identifier'),
      buyerAccountingReference: z.string().optional().describe('Buyer accounting reference'),
      businessProcessType: z.string().optional().describe('Business process type'),
      penaltyEnabled: z.boolean().optional().describe('Enable late payment penalty'),
      penaltyPercentPerDay: z
        .number()
        .optional()
        .describe('Daily penalty percentage'),
      penaltyGraceDays: z
        .number()
        .int()
        .optional()
        .describe('Grace period before penalty applies'),
      language: z
        .enum(['ro', 'en', 'de', 'fr'])
        .optional()
        .describe('Document language for PDF generation (default: ro)'),
      autoApplyVatRules: z
        .boolean()
        .optional()
        .describe('Auto-apply VAT rules (reverse charge for VIES-valid EU clients, OSS destination rate for non-VIES EU clients). Default: false.'),
      vatIncluded: z
        .boolean()
        .optional()
        .describe('When used with autoApplyVatRules, sets whether unit prices include VAT on all lines. Ensures correct totals after VAT rules change rates.'),
      paymentMethod: z
        .enum(['bank_transfer', 'cash', 'card', 'cheque', 'other'])
        .optional()
        .describe('Payment method: bank_transfer, cash, card, cheque, other'),
      ublExtensions: documentUblExtensionsSchema,
      lines: z
        .array(lineItemSchema)
        .optional()
        .describe(
          'Invoice line items. WARNING: replaces all existing lines — include every line you want to keep.'
        ),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, companyId: _cid, ...rest } = params as { uuid: string } & Record<
        string,
        unknown
      >;

      const body: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(rest)) {
        if (value !== undefined) body[key] = value;
      }

      const result = await apiRequest(`/api/v1/invoices/${uuid}`, {
        method: 'PUT',
        companyId,
        body: await preparePayload(body, companyId),
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_delete',
    description:
      'Permanently delete a draft invoice. Only invoices with status "draft" can be deleted. This action is irreversible. For issued invoices, use invoices_cancel instead.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to delete'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}`, {
        method: 'DELETE',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_issue',
    description:
      'Issue a draft invoice. Validates the data, assigns a series number, generates UBL 2.1 XML, generates PDF (Pro plan), and changes status from "draft" to "issued". Once issued, the invoice cannot be edited. Use invoices_submit to send to ANAF e-Factura.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to issue'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/issue`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_efactura_message',
    description:
      'Send a message to the issuer of a RECEIVED e-Factura through SPV (ANAF "RASP"): dispute the invoice, ask for a corrected one, say it is not yours. ANAF delivers it to the seller under the invoice\'s upload index; the invoice itself is not changed. Needs a received invoice with an ANAF upload index and a valid e-Factura token on the company. Max 4000 characters.',
    inputSchema: z.object({
      uuid: z.string().describe('UUID of the received invoice'),
      message: z.string().min(1).max(4000).describe('Plain-text message for the issuer (Romanian, max 4000 characters)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, message } = params as { uuid: string; message: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/efactura-message`, {
        method: 'POST',
        companyId,
        body: { message },
      });
      return formatResponse(result);
    },
  },
  {
    name: 'invoices_submit',
    description:
      'Submit an issued invoice to the ANAF e-Factura system. The invoice must be in "issued" status. Changes status to "sent_to_provider". ANAF validates the invoice asynchronously — poll invoices_get or use invoices_events to check validation result.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to submit to ANAF'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/submit`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_validate',
    description:
      'Validate an invoice before issuing or submitting. Returns a list of errors and warnings. Use mode "quick" for fast validation (basic rules) or "full" for comprehensive UBL Schematron and CIUS-RO compliance checks.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to validate'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      mode: z
        .enum(['quick', 'full'])
        .optional()
        .describe(
          'Validation mode: "quick" for fast basic rules (default), "full" for UBL Schematron + CIUS-RO compliance (slower)'
        ),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, mode } = params as { uuid: string; mode?: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/validate`, {
        method: 'POST',
        companyId,
        query: mode ? { mode } : undefined,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_cancel',
    description:
      'Cancel an issued invoice. Requires a cancellation reason (minimum 10 characters). Changes status to "cancelled". Cancelled invoices remain in the system for record-keeping. Use invoices_restore to undo an accidental cancellation.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to cancel'),
      reason: z
        .string()
        .min(10)
        .describe('Reason for cancellation (minimum 10 characters)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, reason } = params as { uuid: string; reason: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/cancel`, {
        method: 'POST',
        companyId,
        body: { reason },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_sync_client',
    description:
      'Resync a single invoice with its client\'s current profile data (receiver name, CUI/CNP, buyer snapshot, VAT rules). Only allowed while the invoice has not been uploaded to ANAF (or was rejected) and is not cancelled. Cached XML/PDF files are invalidated so they regenerate with the corrected data. Use clients_sync_invoices to resync all unsent invoices of a client at once.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to resync with its client\'s current data'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/sync-client`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_overdue_reminders',
    description:
      'Turn the company\'s automatic overdue reminders off or back on for one invoice. Calls POST /api/v1/invoices/{uuid}/overdue-reminders and returns the invoice, with overdueRemindersDisabled, lastOverdueReminderDays and lastOverdueReminderAt. Works on issued invoices. Requires invoice edit permission. The reminders themselves are configured per company with companies_update (overdueRemindersEnabled, overdueReminderSteps); a whole client is excluded with clients_update (overdueRemindersDisabled). Sent reminders appear in invoices_email_history with category payment_reminder.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      enabled: z
        .boolean()
        .describe('false = this invoice gets no automatic overdue reminders; true = it gets them again'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, enabled } = params as { uuid: string; enabled: boolean };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/overdue-reminders`, {
        method: 'POST',
        companyId,
        body: { enabled },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_restore',
    description:
      'Restore a cancelled invoice back to "draft" status. Only for accidental cancellations. Cannot restore if the invoice was submitted to ANAF, has credit notes, or has recorded payments. The invoice can then be edited and reissued.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to restore from cancelled status'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/restore`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_pdf',
    description:
      'Download the PDF representation of an invoice. Returns base64-encoded binary data with content type. Requires Pro plan. PDF is generated automatically on issue or on-demand when first requested.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/pdf`, {
        companyId,
        binary: true,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_xml',
    description:
      'Download the UBL 2.1 XML file for an issued invoice. Returns the XML text content. The XML is the format required for ANAF e-Factura submission and conforms to CIUS-RO and EN 16931 standards.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/xml`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_email',
    description:
      'Send an invoice via email with optional PDF and XML attachments. Use invoices_email_defaults first to get pre-filled subject and body. Emails are sent asynchronously via queue. PDF attachment requires Pro plan. Recipients (to, cc, bcc) must be client emails registered on the company; other addresses are rejected with EMAIL_RECIPIENT_NOT_CLIENT.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID to email'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      to: z.string().email().describe('Recipient email address'),
      cc: z
        .string()
        .optional()
        .describe('CC email address (comma-separated for multiple)'),
      bcc: z
        .string()
        .optional()
        .describe('BCC email address (comma-separated for multiple)'),
      subject: z
        .string()
        .optional()
        .describe('Email subject (uses default template if not provided)'),
      body: z
        .string()
        .optional()
        .describe('Email body text (uses default template if not provided)'),
      attachPdf: z
        .boolean()
        .optional()
        .describe('Attach PDF invoice (default: true, requires Pro plan)'),
      attachXml: z
        .boolean()
        .optional()
        .describe('Attach UBL XML file (default: false)'),
      language: z
        .enum(['ro', 'en'])
        .optional()
        .describe('Email template language: ro (default) or en'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, companyId: _cid, ...rest } = params as { uuid: string } & Record<
        string,
        unknown
      >;

      const body: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(rest)) {
        if (value !== undefined) body[key] = value;
      }

      const result = await apiRequest(`/api/v1/invoices/${uuid}/email`, {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_email',
    description:
      'Email several invoices at once, each to the email address of its client. The emails are queued and sent in the background, so the answer does not mean they were delivered: follow the batch with invoices_bulk_email_status. At most 500 ids per call. Without templateId, subject or body the default text is used. The answer has batchId (null when nothing was queued), queued and errors, one per invoice that was not queued, with a code such as EMAIL_NO_RECIPIENT, EMAIL_RECIPIENT_SUPPRESSED, EMAIL_RECIPIENT_UNSUBSCRIBED, EMAIL_RECIPIENT_NOT_CLIENT, EMAIL_CONTENT_BLOCKED, EMAIL_DAILY_LIMIT, EMAIL_SENDING_PAUSED or PLAN_LIMIT. The last three apply to the whole organization, so every later invoice in the list gets the same error.',
    inputSchema: z.object({
      ids: z
        .array(z.string())
        .min(1)
        .max(500)
        .describe('Array of invoice UUIDs to email (1–500)'),
      templateId: z.string().optional().describe('Email template UUID'),
      subject: z.string().optional().describe('Email subject'),
      body: z.string().optional().describe('Email body text'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { ids, templateId, subject, body: text } = params as {
        ids: string[];
        templateId?: string;
        subject?: string;
        body?: string;
      };

      const body: Record<string, unknown> = { ids };
      if (templateId !== undefined) body.templateId = templateId;
      if (subject !== undefined) body.subject = subject;
      if (text !== undefined) body.body = text;

      const result = await apiRequest('/api/v1/invoices/bulk-email', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_email_status',
    description:
      'Follow a batch started by invoices_bulk_email. Returns total, queued, sent (includes delivered), delivered, bounced, failed, done (true when nothing is left in the queue) and the first 100 failures with invoice id, invoice number, recipient, status and error.',
    inputSchema: z.object({
      batchId: z.string().describe('Batch UUID returned by invoices_bulk_email'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { batchId } = params as { batchId: string };
      const result = await apiRequest(`/api/v1/invoices/bulk-email/${encodeURIComponent(batchId)}`, {
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_email_defaults',
    description:
      'Get pre-filled email content for an invoice based on the company email template. Returns suggested "to", "cc", "subject", and "body" with template variables already substituted. Use this to populate the email form before calling invoices_email.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      language: z
        .enum(['ro', 'en'])
        .optional()
        .describe('Email language: ro (default) or en'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, language } = params as { uuid: string; language?: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/email-defaults`, {
        companyId,
        query: language ? { language } : undefined,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_email_history',
    description:
      'Get the complete history of emails sent for an invoice, including delivery status, open/click tracking, bounce information, and who sent each email. Useful for audit trails and verifying client received the invoice.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/emails`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_events',
    description:
      'Get the complete timeline of events for an invoice: status changes, ANAF submissions, validations, emails sent, payments received, and user actions. Useful for audit trails, debugging, and understanding invoice lifecycle history.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/events`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_attachments',
    description:
      'Download a file attachment from an invoice. Returns base64-encoded binary data with the MIME type. Get attachment UUIDs from invoices_get (the "attachments" array). Supports PDF, images, Word, Excel, ZIP, and other file types.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      attachmentId: z.string().describe('Attachment UUID (from invoices_get attachments array)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, attachmentId } = params as { uuid: string; attachmentId: string };
      const result = await apiRequest(
        `/api/v1/invoices/${uuid}/attachments/${attachmentId}`,
        { companyId, binary: true }
      );
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_verify_signature',
    description:
      'Verify the ANAF digital signature on a validated invoice. Checks certificate validity, signature cryptographic integrity, and XML content integrity. Requires Pro plan and the invoice must be in "validated" status (ANAF-signed).',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID (must be ANAF-validated)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/verify-signature`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_csv',
    description:
      'Export a filtered list of invoices to CSV format. Accepts the same filters as invoices_list (status, direction, date range, client, etc.). Returns CSV text with UTF-8 BOM for Excel compatibility. Max 10,000 invoices; use invoices_export_zip for large exports with files. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      search: z.string().optional().describe('Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code'),
      status: z
        .enum([
          'draft',
          'issued',
          'sent_to_provider',
          'validated',
          'rejected',
          'cancelled',
        ])
        .optional()
        .describe('Filter by invoice status'),
      direction: z
        .enum(['incoming', 'outgoing'])
        .optional()
        .describe('Filter by direction'),
      dateFrom: z.string().optional().describe('Start date (YYYY-MM-DD, issue date)'),
      dateTo: z.string().optional().describe('End date (YYYY-MM-DD, issue date)'),
      clientId: z.string().optional().describe('Filter by client UUID'),
      sort: z
        .enum(['issueDate', 'number', 'total', 'dueDate'])
        .optional()
        .describe('Sort field'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort order'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { search, status, direction, dateFrom, dateTo, clientId, sort, order } = params as Record<
        string,
        string | undefined
      >;

      const result = await apiRequest('/api/v1/invoices/export/csv', {
        companyId,
        query: { search, status, direction, dateFrom, dateTo, clientId, sort, order },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_zip',
    description:
      'Export a set of invoices (by UUID list) to a ZIP archive containing PDFs, XMLs, and a CSV summary. Processed asynchronously — returns an exportId and statusUrl. Poll the statusUrl or wait for webhook. Max 100 invoices per export. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      invoiceIds: z
        .array(z.string())
        .max(100)
        .describe('Array of invoice UUIDs to include in the ZIP (max 100)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      includePdf: z
        .boolean()
        .optional()
        .describe('Include PDF files in ZIP (default: true, requires Pro plan)'),
      includeXml: z
        .boolean()
        .optional()
        .describe('Include UBL XML files in ZIP (default: true)'),
      includeCsv: z
        .boolean()
        .optional()
        .describe('Include CSV summary in ZIP (default: true)'),
      folderStructure: z
        .enum(['flat', 'by-client', 'by-month', 'by-series'])
        .optional()
        .describe(
          'ZIP folder organization: flat (default), by-client, by-month, or by-series'
        ),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { invoiceIds, includePdf, includeXml, includeCsv, folderStructure } =
        params as {
          invoiceIds: string[];
          includePdf?: boolean;
          includeXml?: boolean;
          includeCsv?: boolean;
          folderStructure?: string;
        };

      const body: Record<string, unknown> = { invoiceIds };
      if (includePdf !== undefined) body.includePdf = includePdf;
      if (includeXml !== undefined) body.includeXml = includeXml;
      if (includeCsv !== undefined) body.includeCsv = includeCsv;
      if (folderStructure !== undefined) body.folderStructure = folderStructure;

      const result = await apiRequest('/api/v1/invoices/export/zip', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_delete',
    description:
      'Delete multiple draft invoices in batch. Only invoices with status "draft" can be deleted. This action is irreversible. Returns count of deleted invoices and any per-item errors.',
    inputSchema: z.object({
      ids: z
        .array(z.string())
        .min(1)
        .max(100)
        .describe('Array of invoice UUIDs to delete (1–100). Only draft invoices are eligible.'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { ids } = params as { ids: string[] };
      const result = await apiRequest('/api/v1/invoices/bulk-delete', {
        method: 'POST',
        companyId,
        body: { ids },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_cancel',
    description:
      'Cancel multiple invoices in batch with an optional reason. Returns count of cancelled invoices and any per-item errors.',
    inputSchema: z.object({
      ids: z
        .array(z.string())
        .min(1)
        .max(100)
        .describe('Array of invoice UUIDs to cancel (1–100)'),
      reason: z
        .string()
        .optional()
        .describe('Reason for cancellation applied to all invoices in the batch'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { ids, reason } = params as { ids: string[]; reason?: string };
      const body: Record<string, unknown> = { ids };
      if (reason !== undefined) body.reason = reason;

      const result = await apiRequest('/api/v1/invoices/bulk-cancel', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_storno',
    description:
      'Create storno (refund/credit note) invoices for multiple invoices in batch. Only outgoing invoices with status "issued" or "validated" are eligible. Returns count of created storno invoices and any per-item errors.',
    inputSchema: z.object({
      ids: z
        .array(z.string())
        .min(1)
        .max(100)
        .describe(
          'Array of invoice UUIDs to storno (1–100). Only outgoing, issued/validated invoices are eligible.'
        ),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { ids } = params as { ids: string[] };
      const result = await apiRequest('/api/v1/invoices/bulk-storno', {
        method: 'POST',
        companyId,
        body: { ids },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_set_paid',
    description:
      'Mark one invoice as paid in full, or remove its payments. paid=true records one payment for the remaining balance (paymentMethod defaults to "bank_transfer"); paid=false deletes every payment on the invoice. Idempotent: an invoice already in the requested state is returned unchanged. For a partial payment use payments_create.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      paid: z.boolean().describe('true = settle the remaining balance, false = remove all payments'),
      paymentMethod: z
        .string()
        .optional()
        .describe('Payment method, with paid=true (default: bank_transfer)'),
      paidAt: z
        .string()
        .optional()
        .describe('Payment date in ISO 8601 format (YYYY-MM-DD), with paid=true. Defaults to now.'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, paid, paymentMethod, paidAt } = params as {
        uuid: string;
        paid: boolean;
        paymentMethod?: string;
        paidAt?: string;
      };

      const body: Record<string, unknown> = { paid };
      if (paymentMethod !== undefined) body.paymentMethod = paymentMethod;
      if (paidAt !== undefined) body.paidAt = paidAt;

      const result = await apiRequest(`/api/v1/invoices/${uuid}/payment`, {
        method: 'PATCH',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_bulk_mark_paid',
    description:
      'Mark multiple invoices as fully paid in batch. Creates payment records for each invoice\'s remaining balance. paymentMethod defaults to "bank_transfer". Returns count of updated invoices and any per-item errors.',
    inputSchema: z.object({
      ids: z
        .array(z.string())
        .min(1)
        .max(100)
        .describe('Array of invoice UUIDs to mark as paid (1–100)'),
      paymentMethod: z
        .string()
        .optional()
        .describe('Payment method applied to all invoices (default: bank_transfer)'),
      paidAt: z
        .string()
        .optional()
        .describe('Payment date in ISO 8601 format (YYYY-MM-DD). Defaults to today.'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { ids, paymentMethod, paidAt } = params as {
        ids: string[];
        paymentMethod?: string;
        paidAt?: string;
      };

      const body: Record<string, unknown> = { ids };
      if (paymentMethod !== undefined) body.paymentMethod = paymentMethod;
      if (paidAt !== undefined) body.paidAt = paidAt;

      const result = await apiRequest('/api/v1/invoices/bulk-mark-paid', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_saga_xml',
    description:
      'Export invoices in Saga XML format for accounting software integration (e.g., Saga C). Accepts the same filters as invoices_export_csv. Returns XML text content. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      search: z.string().optional().describe('Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code'),
      status: z
        .enum([
          'draft',
          'issued',
          'sent_to_provider',
          'validated',
          'rejected',
          'cancelled',
        ])
        .optional()
        .describe('Filter by invoice status'),
      direction: z
        .enum(['incoming', 'outgoing'])
        .optional()
        .describe('Filter by direction'),
      dateFrom: z.string().optional().describe('Start date (YYYY-MM-DD, issue date)'),
      dateTo: z.string().optional().describe('End date (YYYY-MM-DD, issue date)'),
      clientId: z.string().optional().describe('Filter by client UUID'),
      sort: z
        .enum(['issueDate', 'number', 'total', 'dueDate'])
        .optional()
        .describe('Sort field'),
      order: z.enum(['asc', 'desc']).optional().describe('Sort order'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { search, status, direction, dateFrom, dateTo, clientId, sort, order } = params as Record<
        string,
        string | undefined
      >;

      const result = await apiRequest('/api/v1/invoices/export/saga-xml', {
        companyId,
        query: { search, status, direction, dateFrom, dateTo, clientId, sort, order },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_receipts_saga_xml',
    description:
      'Export payment receipts (incasari) in Saga XML format. Exports the outgoing invoice payments in the given period (all of them when no period is passed) for accounting software integration. Use accountCash/accountBank/accountCard to override the chart-of-accounts for this export (defaults come from the company’s stored SAGA settings; SAGA requires the leaf analytic for cards, e.g. 5125.2). Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      dateFrom: z.string().optional().describe('Start date (YYYY-MM-DD, payment date). Pass a period: without one the whole history is exported.'),
      dateTo: z.string().optional().describe('End date (YYYY-MM-DD, payment date)'),
      accountCash: z.string().optional().describe('Override cash account (e.g. 5311)'),
      accountBank: z.string().optional().describe('Override bank transfer account (e.g. 5121)'),
      accountCard: z.string().optional().describe('Override card analytic account (e.g. 5125.2)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { dateFrom, dateTo, accountCash, accountBank, accountCard } = params as {
        dateFrom?: string;
        dateTo?: string;
        accountCash?: string;
        accountBank?: string;
        accountCard?: string;
      };

      const query: Record<string, string> = {};
      if (dateFrom) query.dateFrom = dateFrom;
      if (dateTo) query.dateTo = dateTo;
      if (accountCash) query.accountCash = accountCash;
      if (accountBank) query.accountBank = accountBank;
      if (accountCard) query.accountCard = accountCard;

      const result = await apiRequest('/api/v1/invoices/export/receipts-saga-xml', {
        companyId,
        query,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_payments_saga_xml',
    description:
      'Export supplier payments (plati) in Saga XML format. Exports the incoming invoice payments in the given period (all of them when no period is passed) for accounting software integration. Use accountCash/accountBank/accountCard to override the chart-of-accounts for this export (defaults come from the company’s stored SAGA settings). Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      dateFrom: z.string().optional().describe('Start date (YYYY-MM-DD, payment date). Pass a period: without one the whole history is exported.'),
      dateTo: z.string().optional().describe('End date (YYYY-MM-DD, payment date)'),
      accountCash: z.string().optional().describe('Override cash account (e.g. 5311)'),
      accountBank: z.string().optional().describe('Override bank transfer account (e.g. 5121)'),
      accountCard: z.string().optional().describe('Override card analytic account (e.g. 5125.2)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { dateFrom, dateTo, accountCash, accountBank, accountCard } = params as {
        dateFrom?: string;
        dateTo?: string;
        accountCash?: string;
        accountBank?: string;
        accountCard?: string;
      };

      const query: Record<string, string> = {};
      if (dateFrom) query.dateFrom = dateFrom;
      if (dateTo) query.dateTo = dateTo;
      if (accountCash) query.accountCash = accountCash;
      if (accountBank) query.accountBank = accountBank;
      if (accountCard) query.accountCard = accountCard;

      const result = await apiRequest('/api/v1/invoices/export/payments-saga-xml', {
        companyId,
        query,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_export_efactura_zip',
    description:
      'Export e-Factura XML files as a ZIP archive. For large batches (>100 invoices), the export is processed asynchronously and returns a job ID to poll for completion. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.',
    inputSchema: z.object({
      direction: z
        .enum(['outgoing', 'incoming'])
        .describe('Invoice direction to export'),
      dateFrom: z
        .string()
        .optional()
        .describe('Start date filter in ISO 8601 format (YYYY-MM-DD)'),
      dateTo: z
        .string()
        .optional()
        .describe('End date filter in ISO 8601 format (YYYY-MM-DD)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { direction, dateFrom, dateTo } = params as {
        direction: string;
        dateFrom?: string;
        dateTo?: string;
      };

      const body: Record<string, unknown> = { direction };
      if (dateFrom !== undefined) body.dateFrom = dateFrom;
      if (dateTo !== undefined) body.dateTo = dateTo;

      const result = await apiRequest('/api/v1/invoices/export/efactura-zip', {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_share_links_list',
    description:
      'List all share links for an invoice, including view counts, expiry info, and status (active/revoked/expired).',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid } = params as { uuid: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/share-links`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_share_links_create',
    description:
      'Create a new shareable link for an invoice. Returns the share URL, token, and expiry date. The link allows the recipient to view the invoice without authentication.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      expiryDays: z
        .number()
        .int()
        .optional()
        .describe('Number of days until the link expires (default: 30)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, expiryDays } = params as { uuid: string; expiryDays?: number };
      const body: Record<string, unknown> = {};
      if (expiryDays !== undefined) body.expiryDays = expiryDays;

      const result = await apiRequest(`/api/v1/invoices/${uuid}/share-links`, {
        method: 'POST',
        companyId,
        body,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'invoices_share_links_revoke',
    description:
      'Revoke/delete a share link for an invoice, making it permanently inaccessible. Get linkId from invoices_share_links_list.',
    inputSchema: z.object({
      uuid: z.string().describe('Invoice UUID'),
      linkId: z.string().describe('Share link ID to revoke (from invoices_share_links_list)'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, linkId } = params as { uuid: string; linkId: string };
      const result = await apiRequest(`/api/v1/invoices/${uuid}/share-links/${linkId}`, {
        method: 'DELETE',
        companyId,
      });
      return formatResponse(result);
    },
  },
];

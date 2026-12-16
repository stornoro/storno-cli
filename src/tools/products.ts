import { z } from 'zod';
import { apiRequest } from '../client.js';
import { formatResponse, notAuthenticated, noCompanySelected } from '../utils/errors.js';
import { getConfig } from '../config.js';

function getCompanyId(params: Record<string, unknown>): string | null {
  return (params.companyId as string) || getConfig().companyId;
}

export const tools = [
  {
    name: 'products_list',
    description:
      'List products for the active company. Products are sync-only and are automatically extracted from invoice line items during ANAF synchronization — they cannot be manually created or edited. Results can be filtered by active status and searched by name or code. Several invoice line texts can be grouped under one product (name variants). Set withSummary=true to also get nameVariants, an object of product id to number of texts for the products of the page that have more than one (products with one text are left out), plus catalog counts and the last invoiced date per product. Use products_aliases to see the texts of one product.',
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
        .describe('Items per page, max 200 (default: 50)'),
      search: z
        .string()
        .optional()
        .describe('Words in any order, matched against product name and code'),
      isActive: z
        .boolean()
        .optional()
        .describe('Filter by active status (true = active only, false = inactive only)'),
      withSummary: z
        .boolean()
        .optional()
        .describe('Also return counts, lastInvoiced and nameVariants (product id to number of line texts, only for products with more than one). Default: false'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { page, limit, search, isActive, withSummary } = params as {
        page?: number;
        limit?: number;
        search?: string;
        isActive?: boolean;
        withSummary?: boolean;
      };

      const result = await apiRequest('/api/v1/products', {
        companyId,
        query: {
          page,
          limit,
          search,
          isActive: isActive !== undefined ? String(isActive) : undefined,
          withSummary: withSummary !== undefined ? String(withSummary) : undefined,
        },
      });
      return formatResponse(result);
    },
  },

  {
    name: 'products_get',
    description:
      'Get detailed information about a specific product by UUID, including usage statistics (total usage count, total revenue generated, average quantity, first and last usage dates). A product that was merged from several invoice line texts has more than one name variant. They are not part of this response, use products_aliases to list them.',
    inputSchema: z.object({
      uuid: z.string().describe('Product UUID'),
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
      const result = await apiRequest(`/api/v1/products/${uuid}`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'products_update',
    description:
      'Update an existing product by UUID. All fields are optional — only provided fields are changed. Useful for assigning product codes (so sales can be grouped per plan/SKU), fixing names, or adjusting default prices on sync-created products. Pass code=null to clear a code.',
    inputSchema: z.object({
      uuid: z.string().describe('Product UUID to update'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
      name: z.string().optional().describe('Product name'),
      code: z
        .string()
        .nullable()
        .optional()
        .describe('Product code / SKU. Pass null to clear the existing code.'),
      description: z.string().nullable().optional().describe('Product description'),
      unitOfMeasure: z
        .string()
        .optional()
        .describe('Unit of measure code (e.g. "buc", "ore", "kg")'),
      defaultPrice: z
        .number()
        .optional()
        .describe('Default unit price'),
      currency: z.string().optional().describe('ISO 4217 currency code'),
      vatRate: z.number().optional().describe('VAT rate percentage (e.g. 19 for 19%)'),
      vatCategoryCode: z
        .string()
        .optional()
        .describe('VAT category code (e.g. "S", "Z", "E")'),
      ncCode: z.string().nullable().optional().describe('NC (Nomenclatura Combinata) code'),
      cpvCode: z.string().nullable().optional().describe('CPV code for public procurement'),
      color: z.string().nullable().optional().describe('Optional hex colour swatch shown on the POS product grid (e.g. "#1e40af"). Six-digit hex with or without leading "#"; pass null to clear.'),
      categoryId: z.string().nullable().optional().describe('UUID of a product_category for POS grid grouping; pass null to clear.'),
      sgrAmount: z.number().nullable().optional().describe('Romanian SGR (Sistem Garantie-Returnare) deposit per unit, e.g. 0.50 for plastic beverage bottles. Null clears it. The POS auto-injects a single VAT-exempt deposit line summing all SGR product quantities.'),
      isActive: z.boolean().optional().describe('Whether the product is active'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, companyId: _c, ...rest } = params as Record<string, unknown>;

      const result = await apiRequest(`/api/v1/products/${uuid}`, {
        method: 'PATCH',
        companyId,
        body: rest,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'products_aliases',
    description:
      'List the name variants of a product: the distinct invoice line texts (with unit of measure) grouped under it, each with its origin, a locked flag, how many invoice lines carry it and the first and last date it was seen. Newest first. A product with one variant has nothing to split. Use the id of a variant with products_alias_split. Needs product view permission.',
    inputSchema: z.object({
      uuid: z.string().describe('Product UUID'),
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
      const result = await apiRequest(`/api/v1/products/${uuid}/aliases`, { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'products_alias_split',
    description:
      'Split one name variant of a product into its own new product. The new product takes the variant text as its name and its unit of measure, copies the other settings, and takes the price and VAT of the latest invoice line with that text. Every invoice, proforma, delivery note and receipt line of this product with exactly that text moves to the new product, and the variant is locked so later syncs do not merge it back. It fails with 422 when the product has only one variant. There is no undo tool: the new product keeps its own id, and putting the texts back together needs a new merge. Needs product edit permission. Returns the new product and movedLines (the number of invoice lines moved).',
    inputSchema: z.object({
      uuid: z.string().describe('UUID of the product that holds the variant'),
      aliasId: z.string().describe('Variant id, from products_aliases'),
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const { uuid, aliasId } = params as { uuid: string; aliasId: string };
      const result = await apiRequest(`/api/v1/products/${uuid}/aliases/${aliasId}/split`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'products_grouping_suggestions',
    description:
      'List the open suggestions to merge products that look like one. Each has an id, the proposed name, a confidence, the reason it was not merged on its own, and the two or more products (id, name, code, unitOfMeasure). Suggestions whose products were deleted since are left out. Read-only. Decide each one with products_grouping_suggestion_accept or products_grouping_suggestion_dismiss. Needs product view permission.',
    inputSchema: z.object({
      companyId: z
        .string()
        .optional()
        .describe('Company UUID override (uses active company if not set)'),
    }),
    handler: async (params: Record<string, unknown>): Promise<string> => {
      if (!getConfig().token) return notAuthenticated();
      const companyId = getCompanyId(params);
      if (!companyId) return noCompanySelected();

      const result = await apiRequest('/api/v1/products/grouping-suggestions', { companyId });
      return formatResponse(result);
    },
  },

  {
    name: 'products_grouping_suggestion_accept',
    description:
      'Accept a grouping suggestion and merge its products into one. The product that fits best survives, the others are soft deleted, their invoice lines move to the survivor, and their texts become locked name variants of it. The survivor may be renamed to the proposed name and may get an automatic code. This cannot be undone as a single step: the merged products are not restored. Each text can be split out again into a new product with products_alias_split. Fails with 422 when fewer than two products still exist or when they have different codes, and with 409 when the suggestion was already decided. Show the user the products first. Needs product edit permission. Returns productId (the survivor), mergedProductIds, name (set only when renamed) and code (set only when a code was assigned).',
    inputSchema: z.object({
      id: z.string().describe('Suggestion UUID, from products_grouping_suggestions'),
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
      const result = await apiRequest(`/api/v1/products/grouping-suggestions/${id}/accept`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },

  {
    name: 'products_grouping_suggestion_dismiss',
    description:
      'Dismiss a grouping suggestion: record that its products are different. Nothing is merged. The decision is remembered, so no later run proposes that set, or a set that contains it, again. There is no tool to reopen a dismissed suggestion. Fails with 409 when the suggestion was already decided. Needs product edit permission. Returns the suggestion with its new status.',
    inputSchema: z.object({
      id: z.string().describe('Suggestion UUID, from products_grouping_suggestions'),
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
      const result = await apiRequest(`/api/v1/products/grouping-suggestions/${id}/dismiss`, {
        method: 'POST',
        companyId,
      });
      return formatResponse(result);
    },
  },
];

# Storno CLI - Complete Tool Reference

This document lists all MCP tools exposed by the Storno CLI server.
Each tool can be called by any MCP-compatible AI assistant (Claude Code, Cursor, Windsurf, etc.).

---

## Table of Contents

- [Authentication](#authentication)
- [Companies](#companies)
- [Invoices](#invoices)
- [Clients](#clients)
- [Products](#products)
- [Payments](#payments)
- [Invoice Defaults](#invoice-defaults)
- [VAT Rates](#vat-rates)
- [Bank Accounts](#bank-accounts)
- [Document Series](#document-series)
- [Proforma Invoices](#proforma-invoices)
- [Recurring Invoices](#recurring-invoices)
- [Delivery Notes](#delivery-notes)
- [Receipts](#receipts)
- [Suppliers](#suppliers)
- [Exchange Rates](#exchange-rates)
- [Email Templates](#email-templates)
- [E-Invoicing (Multi-Country)](#e-invoicing-multi-country)
- [ANAF Integration](#anaf-integration)
- [e-Factura Messages](#e-factura-messages)
- [Dashboard](#dashboard)
- [Members](#members)
- [Invitations](#invitations)
- [Notifications](#notifications)
- [Webhooks](#webhooks)
- [API Keys](#api-keys)
- [OAuth2 Apps](#oauth2-apps)
- [Reports](#reports)
- [Exports](#exports)
- [Admin](#admin)
- [Licensing](#licensing)
- [PDF Template Config](#pdf-template-config)
- [Company Registry](#company-registry)
- [System](#system)
- [Public Tools](#public-tools)
- [Accounting Export](#accounting-export)
- [Backup](#backup)
- [Borderou (Bank Reconciliation)](#borderou-bank-reconciliation)
- [Storage Config](#storage-config)
- [Import](#import)
- [CPV Codes](#cpv-codes)
- [NC Codes](#nc-codes)
- [Telemetry](#telemetry)
- [Tax Declarations](#tax-declarations)
- [SPV Inbox (ANAF documents)](#spv-inbox-anaf-documents)
- [Fiscal Calendar](#fiscal-calendar)
- [Partners (verification and rules)](#partners-verification-and-rules)
- [Fleet (parc auto) and expiry alerts](#fleet-parc-auto-and-expiry-alerts)
- [Calendar subscription](#calendar-subscription)
- [Integrations (partner platforms)](#integrations-partner-platforms)

**Total tools: 418**

### Tool annotations

Every tool is registered with the MCP annotations clients and directory reviews rely on, each hint an explicit boolean: `title` (e.g. *Invoices: bulk delete*), `readOnlyHint` (reads, renders, validations — 207 tools), `destructiveHint` (deletes, cancellations, revocations, `import_revert`, `backup_restore` — 49 tools), `idempotentHint` (repeating the call with the same arguments has no further effect: reads, updates, deletes, state flags) and `openWorldHint` (the tool reaches outside Storno: ANAF, VIES, BNR, the mail server, the local Storno Agent, a webhook endpoint, a provider test — 46 tools). A *storno* (credit note) is a write, not a delete: the original document stays. The mapping lives in `src/annotations.ts`; `npm run check:annotations -- --table` prints the full table and fails if any hint is missing.

---

## Authentication

### `auth_login`

Authenticate with the Storno.ro API using email and password. Returns JWT access and refresh tokens, and stores them in the session config for all subsequent requests. Must be called before any other tool if STORNO_TOKEN is not set.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `email` | string | Yes | User email address |
| `password` | string | Yes | User password |

### `auth_register`

Create a new Storno.ro user account. A default organization is automatically created. Returns JWT tokens on success.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `email` | string | Yes | Email address for the new account (must be unique) |
| `password` | string | Yes | Password (minimum 8 characters) |
| `firstName` | string | No | User's first name |
| `lastName` | string | No | User's last name |

### `auth_refresh`

Refresh an expired JWT access token using the refresh token. Both tokens are rotated. The new tokens are stored in the session config. Use when the current token has expired.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `refreshToken` | string | No | Refresh token to use. If omitted, uses the token stored in session config (STORNO_REFRESH_TOKEN). |

### `auth_me`

Get the current authenticated user profile including organization memberships and subscription plan. Returns flat JSON with user, organization, memberships, and subscription.

*No parameters required.*

### `auth_update_profile`

Update the authenticated user's profile. Can update name, phone, timezone, preferences, or change password (requires currentPassword when changing password).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `firstName` | string | No | User's first name |
| `lastName` | string | No | User's last name |
| `phone` | string | No | Phone number (E.164 format recommended, e.g., +40721234567) |
| `timezone` | string | No | Timezone in IANA format (e.g., Europe/Bucharest) |
| `preferences` | string | No | User preferences object (language, theme, notifications, etc.) |
| `password` | string | No | New password (requires currentPassword to also be provided) |
| `currentPassword` | string | No | Current password (required when changing password) |

### `auth_forgot_password`

Request a password reset email. Always returns success to prevent user enumeration — the email is only sent if the account exists. The reset link is valid for 1 hour.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `email` | string | Yes | Email address associated with the account |

### `auth_reset_password`

Reset a user password using the token received via email from auth_forgot_password. The token is single-use and expires after 1 hour. All existing sessions are revoked on success.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `token` | string | Yes | Password reset token received via email link (from URL query parameter) |
| `password` | string | Yes | New password (minimum 8 characters) |

---

## Companies

### `companies_list`

List all companies belonging to the authenticated user's organization. Returns company details including CIF, addresses, bank info, sync settings, and ANAF token status. Use this to find company UUIDs for the companies_select tool.

*No parameters required.*

### `companies_get`

Get detailed information for a specific company by UUID. Returns all configuration settings, bank info, sync settings, and ANAF token validity status.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID |

### `companies_create`

Add a company or an individual person. A company is created from its CIF (with or without RO): ANAF supplies the name, address and VAT status. An individual person (persoană fizică: the landlord who files the annual return D212 and registers rental contracts C168 as a person) is created with `type: "individual"`, the CNP, full name, city and county; nothing is fetched from ANAF, the CNP is checked (13 digits, control digit), VAT is never on. A CNP passed as `cif` is refused with `CNP_NOT_CIF`. Never invent a CNP.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `cif` | string | companies | Romanian tax identification number / CIF (e.g., "12345678" or "RO12345678") |
| `type` | `company` / `individual` | No | `individual` for an individual person |
| `cnp` | string | individuals | The person's CNP |
| `name` | string | individuals | Full name |
| `address` | string | No | Street and number |
| `city` | string | individuals | City |
| `state` | string | individuals | County |
| `country`, `email`, `phone` | string | No | |

The response carries `type` and `isIndividual`; `companies_update` edits a person's name and address directly (no ANAF refresh).

### `companies_update`

Update configuration settings for a company. Note: core ANAF data (CIF, registration number, VAT status, official address) cannot be modified as they are synced from official ANAF sources. Only editable fields like contact info, bank details, and sync settings can be changed.

Also sets the automatic overdue reminders. `overdueRemindersEnabled` turns them on; `overdueReminderSteps` sets when each email goes out and what it says. A step is sent on its day or up to 2 days late, never later, so turning the reminders on does not email clients about invoices that are long overdue. Exclude one client with `clients_update` (`overdueRemindersDisabled`) or one invoice with `invoices_overdue_reminders`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID |
| `name` | string | No | Company display name |
| `bankName` | string | No | Bank name |
| `bankAccount` | string | No | IBAN account number |
| `bankBic` | string | No | BIC/SWIFT code |
| `defaultCurrency` | string | No | Default currency code (e.g., "RON", "EUR") |
| `phone` | string | No | Contact phone number |
| `email` | string | No | Contact email address |
| `syncDaysBack` | number | No | Number of days to sync back from ANAF (1-365) |
| `efacturaDelayHours` | number | No | Hours to delay e-Factura sync (0-72) |
| `overdueRemindersEnabled` | boolean | No | Turn the automatic overdue reminders on or off (default off) |
| `overdueReminderSteps` | object[] \| null | No | 1 to 5 steps of `{ days, subject, body }`. `days` is 1-365 after the due date and unique; `subject` (one line, up to 200 characters, no `<` or `>`) and `body` (up to 5000 characters) are optional and fall back to the default text. `null` restores the default steps (3, 7 and 14 days). Variables: `[[client_name]]`, `[[invoice_number]]`, `[[total]]`, `[[balance]]`, `[[currency]]`, `[[due_date]]`, `[[issue_date]]`, `[[days_overdue]]`, `[[company_name]]`, `[[client_outstanding]]` |
| `archiveEnabled` | boolean | No | Enable automatic archiving |
| `archiveRetentionYears` | number | No | Years to retain archived data (1-50) |
| `enabledModules` | string[] \| null | No | Array of enabled module keys for sidebar visibility (null = every module except `pos`). Valid keys: `delivery_notes`, `receipts`, `proforma_invoices`, `recurring_invoices`, `reports`, `cash_register`, `efactura`, `spv_messages`, `pos`. `pos` (mobile point of sale) is opt-in: it is off unless listed, so send the full list to turn it on without switching the others off |

### `companies_overdue_reminders_backlog`

Count or send the reminder backlog of a company: overdue, unpaid issued invoices that passed a reminder step before the daily run could send it (the reminders were off at the time, or the invoices were imported). The daily run never mails those.

With `dryRun` true (the default) nothing is sent and the result lists, per client, how many invoices and what balance an email would cover. With `dryRun` false each client gets one email listing all their backlog invoices, with the statement PDF attached. Every invoice is then marked with the step it missed, so a second call sends nothing for it and the daily run continues with the later steps.

Clients and invoices excluded from reminders, clients without an email and unsubscribed recipients are left out and counted under `skipped`. Returns 422 `REMINDERS_OFF` when the reminders are off, 402 when the plan cannot send emails, 409 while another send is running. Requires company edit permission.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID |
| `dryRun` | boolean | No | `true` (default) = only count what would be sent; `false` = send the emails |

### `companies_delete`

Permanently delete a company and all associated data (invoices, clients, products, ANAF tokens). This triggers an asynchronous cascade deletion. Only Owner or Admin roles can delete companies. This action cannot be undone.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID to delete |

### `companies_upload_logo`

Upload a logo image for a company. Accepts PNG, JPG, or SVG files up to 2MB. The logo appears on PDF documents.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID |
| `filePath` | string | Yes | Absolute path to the logo image file (PNG, JPG, or SVG) |

### `companies_delete_logo`

Remove the logo from a company.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Company UUID |

### `companies_set_active`

Set the organization-level active company by UUID. Calls `PUT /api/v1/companies/{uuid}/set-active` on the server and returns the updated list of all companies with the new active company reflected. Requires COMPANY_EDIT permission. Use `companies_list` first to find available company UUIDs.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | Yes | Company UUID to mark as the active company for the organization. |

### `companies_select`

Select the active company for the current session. This sets the X-Company header used by all subsequent invoice, client, product, and other company-scoped requests. Call companies_list first to find available company UUIDs.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | Yes | Company UUID to set as the active company for this session. All subsequent API calls will use this company context. |

---

## Invoices

### `invoices_list`

List invoices for the active company with pagination, filtering, and sorting. Supports filtering by status (draft/issued/sent_to_provider/validated/rejected/cancelled), direction (incoming/outgoing), date range, client, and search term. Returns paginated results with totals.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page, max 100 (default: 20) |
| `search` | string | No | Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code |
| `status` | enum(draft, issued, sent_to_provider, validated, rejected, cancelled) | No | Filter by invoice status |
| `direction` | enum(incoming, outgoing) | No | Filter by direction: incoming or outgoing invoices |
| `dateFrom` | string | No | Start date filter on the issue date, ISO 8601 (YYYY-MM-DD) |
| `dateTo` | string | No | End date filter on the issue date, ISO 8601 (YYYY-MM-DD) |
| `clientId` | string | No | Filter by client UUID |
| `sort` | enum(issueDate, number, total, dueDate) | No | Field to sort by (default: issueDate) |
| `order` | enum(asc, desc) | No | Sort order: asc or desc (default: desc) |

### `invoices_get`

Get complete details for a specific invoice by UUID, including all line items, payment history, events timeline, attachments, client and supplier info, XML/PDF generation status, and ANAF submission details.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_create`

Create a new draft invoice. Requires a clientId and at least one line item. The invoice starts in "draft" status and can be edited until issued. Use invoices_issue to finalize and generate XML/PDF.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `clientId` | string | No | Client UUID (from clients_list). Either `clientId` or `receiverName` should be provided |
| `receiverName` | string | No | Receiver name (when no client entity exists) |
| `receiverCif` | string | No | Receiver tax ID / CIF (used with `receiverName`) |
| `documentType` | string | No | Document type: `invoice` (default), `credit_note` |
| `parentDocumentId` | string | No | Parent document UUID (required for credit notes / refunds) |
| `issueDate` | string | Yes | Invoice issue date in ISO 8601 format (YYYY-MM-DD) |
| `dueDate` | string | No | Payment due date in ISO 8601 format (YYYY-MM-DD) |
| `seriesId` | string | No | Invoice series UUID (from document_series_list). Uses default if not provided. |
| `currency` | string | No | ISO 4217 currency code (default: RON) |
| `exchangeRate` | number | No | RON per unit of the invoice currency. Omit it: the BNR rate for the tax date is stored when the invoice is issued. Send it only to force another rate. |
| `invoiceTypeCode` | string | No | UBL invoice type code: 380=commercial (default), 381=credit note, 384=corrected, 389=self-billed |
| `notes` | string | No | Public notes visible to the client |
| `paymentTerms` | string | No | Payment terms description (e.g., "Net 30") |
| `deliveryLocation` | string | No | Delivery address |
| `projectReference` | string | No | Project reference number |
| `orderNumber` | string | No | Purchase order number |
| `contractNumber` | string | No | Contract reference number |
| `issuerName` | string | No | Name of person issuing the invoice |
| `issuerId` | string | No | Issuer ID number |
| `mentions` | string | No | Additional legal mentions on the invoice |
| `internalNote` | string | No | Internal note (not visible to the client) |
| `salesAgent` | string | No | Sales agent name |
| `deputyName` | string | No | Deputy/representative name |
| `deputyIdentityCard` | string | No | Deputy ID card number |
| `deputyAuto` | string | No | Deputy vehicle registration number |
| `tvaLaIncasare` | boolean | No | VAT on collection / TVA la încasare (default: false) |
| `platitorTva` | boolean | No | Whether sender is VAT payer (default: false) |
| `plataOnline` | boolean | No | Enable online payment via Stripe (default: from company settings) |
| `showClientBalance` | boolean | No | Show client balance on invoice (default: false) |
| `idempotencyKey` | string | No | Idempotency key to prevent duplicate creation. Scoped to the company: the same key on another company creates a separate invoice. A retry with the same key returns the first invoice, and collect is not applied again once the invoice has a payment. |
| `collect` | boolean/object | No | Create an immediate payment. Pass `true` for full payment with defaults, or object with `value` (amount, defaults to total), `type` (payment method, defaults to `bank_transfer`), `issueDate` (YYYY-MM-DD), `documentNumber` (reference), `mentions` (notes) |
| `penaltyEnabled` | boolean | No | Enable late payment penalty (default: false) |
| `penaltyPercentPerDay` | number | No | Daily penalty percentage (e.g., 0.05 for 0.05% per day) |
| `penaltyGraceDays` | number | No | Grace period in days before penalty starts applying |
| `autoApplyVatRules` | boolean | No | Auto-apply VAT rules: reverse charge for VIES-valid EU clients, OSS destination rate for non-VIES EU clients (default: false) |
| `vatIncluded` | boolean | No | When used with `autoApplyVatRules`, sets whether unit prices include VAT on all lines |
| `paymentMethod` | enum | No | Payment method: `bank_transfer` (default), `cash`, `card`, `cheque`, `other` |
| `ublExtensions` | object | No | UBL extension fields for advanced e-Factura compliance. Supports: `invoicePeriod` (startDate, endDate, descriptionCode), `delivery` (actualDeliveryDate, deliveryAddress), `allowanceCharges` (array, max 20 — each with chargeIndicator, amount, taxCategoryCode, taxRate), `prepaidAmount`, `additionalDocumentReferences` (array, max 10 — each with id, documentTypeCode, documentDescription) |
| `lines` | array | Yes | Invoice line items (at least one required). Each line may include `ublExtensions` with: `invoicePeriod`, `allowanceCharges` (max 10), `additionalItemProperties` (max 20, name/value), `originCountry`. VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

**e-Factura BT fields (CIUS-RO schematron compliance):**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `taxPointDate` | string | No | Tax point date if different from issue date (YYYY-MM-DD) |
| `taxPointDateCode` | string | No | Tax point date code |
| `buyerReference` | string | No | Buyer reference identifier (BT-10) |
| `receivingAdviceReference` | string | No | Receiving advice reference |
| `despatchAdviceReference` | string | No | Despatch advice reference |
| `tenderOrLotReference` | string | No | Tender or lot reference |
| `invoicedObjectIdentifier` | string | No | Invoiced object identifier |
| `buyerAccountingReference` | string | No | Buyer accounting reference |
| `businessProcessType` | string | No | Business process type |

### `invoices_update`

Update an existing draft invoice. Only invoices with status "draft" can be updated. When updating the lines array, the entire array is replaced — include all lines you want to keep. Once issued, use invoices_cancel instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `clientId` | string | No | Client UUID |
| `receiverName` | string | No | Receiver name (when no client entity exists) |
| `receiverCif` | string | No | Receiver tax ID / CIF |
| `documentType` | string | No | Document type: `invoice`, `credit_note` |
| `parentDocumentId` | string | No | Parent document UUID (for credit notes) |
| `seriesId` | string | No | Invoice series UUID |
| `issueDate` | string | No | Invoice issue date (YYYY-MM-DD) |
| `dueDate` | string | No | Payment due date (YYYY-MM-DD) |
| `currency` | string | No | ISO 4217 currency code |
| `exchangeRate` | number | No | RON per unit of the invoice currency. Omit it to keep the automatic BNR rate; a change of currency or tax date drops the stored rate. |
| `invoiceTypeCode` | string | No | UBL invoice type code |
| `notes` | string | No | Public notes visible to the client |
| `paymentTerms` | string | No | Payment terms description |
| `deliveryLocation` | string | No | Delivery address |
| `projectReference` | string | No | Project reference number |
| `orderNumber` | string | No | Purchase order number |
| `contractNumber` | string | No | Contract reference number |
| `issuerName` | string | No | Name of person issuing the invoice |
| `issuerId` | string | No | Issuer ID number |
| `mentions` | string | No | Additional legal mentions |
| `internalNote` | string | No | Internal note (not visible to client) |
| `salesAgent` | string | No | Sales agent name |
| `deputyName` | string | No | Deputy/representative name |
| `deputyIdentityCard` | string | No | Deputy ID card number |
| `deputyAuto` | string | No | Deputy vehicle registration |
| `tvaLaIncasare` | boolean | No | VAT on collection / TVA la încasare |
| `platitorTva` | boolean | No | Whether sender is VAT payer |
| `plataOnline` | boolean | No | Enable online payment via Stripe |
| `showClientBalance` | boolean | No | Show client balance on invoice |
| `penaltyEnabled` | boolean | No | Enable late payment penalty |
| `penaltyPercentPerDay` | number | No | Daily penalty percentage |
| `penaltyGraceDays` | number | No | Grace period before penalty applies |
| `autoApplyVatRules` | boolean | No | Auto-apply VAT rules: reverse charge for VIES-valid EU clients, OSS destination rate for non-VIES EU clients (default: false) |
| `vatIncluded` | boolean | No | When used with `autoApplyVatRules`, sets whether unit prices include VAT on all lines |
| `paymentMethod` | enum | No | Payment method: `bank_transfer`, `cash`, `card`, `cheque`, `other` |
| `ublExtensions` | object | No | UBL extension fields (same schema as invoices_create). Pass `null` to clear. |
| `lines` | array | No | Invoice line items. WARNING: replaces all existing lines — include every line you want to keep. Each line may include `ublExtensions`. VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

**e-Factura BT fields:** Same as `invoices_create` (taxPointDate, taxPointDateCode, buyerReference, receivingAdviceReference, despatchAdviceReference, tenderOrLotReference, invoicedObjectIdentifier, buyerAccountingReference, businessProcessType).

### `invoices_delete`

Permanently delete a draft invoice. Only invoices with status "draft" can be deleted. This action is irreversible. For issued invoices, use invoices_cancel instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_issue`

Issue a draft invoice. Validates the data, assigns a series number, generates UBL 2.1 XML, generates PDF (Pro plan), and changes status from "draft" to "issued". Once issued, the invoice cannot be edited. Use invoices_submit to send to ANAF e-Factura.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to issue |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_efactura_message`

Message to the issuer of a **received** e-Factura through SPV (ANAF standard `RASP`): a dispute, a request for a corrected invoice, "this invoice is not ours". ANAF forwards it to the seller under the invoice's upload index; nothing changes on the invoice, the message is kept in the invoice events (`efactura_message_sent`).

| Parameter | Required | Description |
|---|---|---|
| `uuid` | yes | received invoice UUID |
| `message` | yes | plain text, max 4000 characters |
| `companyId` | no | company override |

Errors: `NOT_RECEIVED_INVOICE` (outgoing invoice), `NO_UPLOAD_INDEX` (invoice was not synced from SPV), `ANAF_TOKEN_REQUIRED` (connect the company to ANAF first), `ANAF_REJECTED`.

### `invoices_submit`

Submit an issued invoice to the ANAF e-Factura system. The invoice must be in "issued" status. Changes status to "sent_to_provider". ANAF validates the invoice asynchronously — poll invoices_get or use invoices_events to check validation result.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to submit to ANAF |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_validate`

Validate an invoice before issuing or submitting. Returns a list of errors and warnings. Use mode "quick" for fast validation (basic rules) or "full" for comprehensive UBL Schematron and CIUS-RO compliance checks.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to validate |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `mode` | enum(quick, full) | No | Validation mode: "quick" for fast basic rules (default), "full" for UBL Schematron + CIUS-RO compliance (slower) |

### `invoices_cancel`

Cancel an issued invoice. Requires a cancellation reason (minimum 10 characters). Changes status to "cancelled". Cancelled invoices remain in the system for record-keeping. Use invoices_restore to undo an accidental cancellation.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to cancel |
| `reason` | string | Yes | Reason for cancellation (minimum 10 characters) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_sync_client`

Resync a single invoice with its client's current profile data (receiver name, CUI/CNP, buyer snapshot, VAT rules). Only allowed while the invoice has not been uploaded to ANAF (or was rejected) and is not cancelled. Cached XML/PDF files are invalidated so they regenerate with the corrected data. Use `clients_sync_invoices` to resync all unsent invoices of a client at once.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to resync with its client's current data |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_overdue_reminders`

Turn the company's automatic overdue reminders off or back on for one invoice. Returns the invoice, with `overdueRemindersDisabled`, `lastOverdueReminderDays` and `lastOverdueReminderAt`. Works on issued invoices. Requires invoice edit permission. The reminders are configured per company with `companies_update`; a whole client is excluded with `clients_update` (`overdueRemindersDisabled`). Sent reminders appear in `invoices_email_history` with category `payment_reminder`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `enabled` | boolean | Yes | `false` = this invoice gets no automatic overdue reminders; `true` = it gets them again |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_restore`

Restore a cancelled invoice back to "draft" status. Only for accidental cancellations. Cannot restore if the invoice was submitted to ANAF, has credit notes, or has recorded payments. The invoice can then be edited and reissued.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to restore from cancelled status |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_pdf`

Download the PDF representation of an invoice. Returns base64-encoded binary data with content type. Requires Pro plan. PDF is generated automatically on issue or on-demand when first requested.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_xml`

Download the UBL 2.1 XML file for an issued invoice. Returns the XML text content. The XML is the format required for ANAF e-Factura submission and conforms to CIUS-RO and EN 16931 standards.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_email`

Send an invoice via email with optional PDF and XML attachments. Use invoices_email_defaults first to get pre-filled subject and body. Emails are sent asynchronously via queue. PDF attachment requires Pro plan. Recipients (to, cc, bcc) must be client emails registered on the company; other addresses are rejected with EMAIL_RECIPIENT_NOT_CLIENT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID to email |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `to` | string | Yes | Recipient email address |
| `cc` | string | No | CC email address (comma-separated for multiple) |
| `bcc` | string | No | BCC email address (comma-separated for multiple) |
| `subject` | string | No | Email subject (uses default template if not provided) |
| `body` | string | No | Email body text (uses default template if not provided) |
| `attachPdf` | boolean | No | Attach PDF invoice (default: true, requires Pro plan) |
| `attachXml` | boolean | No | Attach UBL XML file (default: false) |
| `language` | enum(ro, en) | No | Email template language: ro (default) or en |

### `invoices_email_defaults`

Get pre-filled email content for an invoice based on the company email template. Returns suggested "to", "cc", "subject", and "body" with template variables already substituted. Use this to populate the email form before calling invoices_email.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `language` | enum(ro, en) | No | Email language: ro (default) or en |

### `invoices_bulk_email`

Email several invoices at once, each to the email address of its client. The emails are queued and sent in the background, so the answer does not mean they were delivered: follow the batch with invoices_bulk_email_status. At most 500 ids per call. Without templateId, subject or body the default text is used. The answer has batchId (null when nothing was queued), queued and errors, one per invoice that was not queued, with a code such as EMAIL_NO_RECIPIENT, EMAIL_RECIPIENT_SUPPRESSED, EMAIL_RECIPIENT_UNSUBSCRIBED, EMAIL_RECIPIENT_NOT_CLIENT, EMAIL_CONTENT_BLOCKED, EMAIL_DAILY_LIMIT, EMAIL_SENDING_PAUSED or PLAN_LIMIT. The last three apply to the whole organization, so every later invoice in the list gets the same error.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of invoice UUIDs to email (1-500) |
| `templateId` | string | No | Email template UUID |
| `subject` | string | No | Email subject |
| `body` | string | No | Email body text |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_bulk_email_status`

Follow a batch started by invoices_bulk_email. Returns total, queued, sent (includes delivered), delivered, bounced, failed, done (true when nothing is left in the queue) and the first 100 failures with invoice id, invoice number, recipient, status and error.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `batchId` | string | Yes | Batch UUID returned by invoices_bulk_email |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_email_history`

Get the complete history of emails sent for an invoice, including delivery status, open/click tracking, bounce information, and who sent each email. Useful for audit trails and verifying client received the invoice.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_events`

Get the complete timeline of events for an invoice: status changes, ANAF submissions, validations, emails sent, payments received, and user actions. Useful for audit trails, debugging, and understanding invoice lifecycle history.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_attachments`

Download a file attachment from an invoice. Returns base64-encoded binary data with the MIME type. Get attachment UUIDs from invoices_get (the "attachments" array). Supports PDF, images, Word, Excel, ZIP, and other file types.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `attachmentId` | string | Yes | Attachment UUID (from invoices_get attachments array) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_verify_signature`

Verify the ANAF digital signature on a validated invoice. Checks certificate validity, signature cryptographic integrity, and XML content integrity. Requires Pro plan and the invoice must be in "validated" status (ANAF-signed).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID (must be ANAF-validated) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_export_csv`

Export a filtered list of invoices to CSV format. Accepts the same filters as invoices_list (status, direction, date range, client, etc.). Returns CSV text with UTF-8 BOM for Excel compatibility. Max 10,000 invoices; use invoices_export_zip for large exports with files. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `search` | string | No | Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code |
| `status` | enum(draft, issued, sent_to_provider, validated, rejected, cancelled) | No | Filter by invoice status |
| `direction` | enum(incoming, outgoing) | No | Filter by direction |
| `dateFrom` | string | No | Start date (YYYY-MM-DD, issue date) |
| `dateTo` | string | No | End date (YYYY-MM-DD, issue date) |
| `clientId` | string | No | Filter by client UUID |
| `sort` | enum(issueDate, number, total, dueDate) | No | Sort field |
| `order` | enum(asc, desc) | No | Sort order |

### `invoices_export_zip`

Export a set of invoices (by UUID list) to a ZIP archive containing PDFs, XMLs, and a CSV summary. Processed asynchronously — returns an exportId and statusUrl. Poll the statusUrl or wait for webhook. Max 100 invoices per export. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceIds` | array | Yes | Array of invoice UUIDs to include in the ZIP (max 100) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `includePdf` | boolean | No | Include PDF files in ZIP (default: true, requires Pro plan) |
| `includeXml` | boolean | No | Include UBL XML files in ZIP (default: true) |
| `includeCsv` | boolean | No | Include CSV summary in ZIP (default: true) |
| `folderStructure` | enum(flat, by-client, by-month, by-series) | No | ZIP folder organization: flat (default), by-client, by-month, or by-series |

### `invoices_bulk_delete`

Delete multiple draft invoices in batch. Only draft invoices can be deleted. Returns count of deleted and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of invoice UUIDs to delete (1-100) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_bulk_cancel`

Cancel multiple invoices in batch with optional reason. Returns count of cancelled and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of invoice UUIDs to cancel (1-100) |
| `reason` | string | No | Cancellation reason applied to all invoices |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_bulk_storno`

Create storno (refund/credit note) invoices for multiple invoices. Only outgoing, issued/validated invoices are eligible. Returns count of created storno invoices and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of invoice UUIDs to create storno for (1-100) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_set_paid`

Mark one invoice as paid in full, or remove its payments. Idempotent. For a partial payment use `payments_create`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `paid` | boolean | Yes | `true` records one payment for the remaining balance, `false` deletes every payment on the invoice |
| `paymentMethod` | string | No | Payment method, with `paid: true` (default: bank_transfer) |
| `paidAt` | string | No | Payment date in ISO 8601 format (YYYY-MM-DD), with `paid: true`. Defaults to now. |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_bulk_mark_paid`

Mark multiple invoices as fully paid. Creates payment records for the remaining balance on each invoice.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of invoice UUIDs to mark as paid (1-100) |
| `paymentMethod` | string | No | Payment method (default: bank_transfer) |
| `paidAt` | string | No | Payment date in ISO 8601 format (YYYY-MM-DD). Defaults to today. |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_export_saga_xml`

Export invoices in Saga XML format for accounting software integration (e.g., Saga C). Accepts the same filters as invoices_list. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `search` | string | No | Words in any order, each matched against number, party names, tax ids (CUI, with or without RO) and the linked client CNP or VAT code |
| `status` | enum(draft, issued, sent_to_provider, validated, rejected, cancelled) | No | Filter by invoice status |
| `direction` | enum(incoming, outgoing) | No | Filter by direction |
| `dateFrom` | string | No | Start date (YYYY-MM-DD, issue date) |
| `dateTo` | string | No | End date (YYYY-MM-DD, issue date) |
| `clientId` | string | No | Filter by client UUID |
| `sort` | enum(issueDate, number, total, dueDate) | No | Sort field |
| `order` | enum(asc, desc) | No | Sort order |

### `invoices_export_receipts_saga_xml`

Export payment receipts (incasari) in Saga XML format. Exports the outgoing invoice payments in the given period (all of them when no period is passed) for accounting integration. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `dateFrom` | string | No | Start date (YYYY-MM-DD, payment date). Pass a period: without one the whole history is exported. |
| `dateTo` | string | No | End date (YYYY-MM-DD, payment date) |

### `invoices_export_payments_saga_xml`

Export supplier payments (plati) in Saga XML format. Exports the incoming invoice payments in the given period (all of them when no period is passed) for accounting integration. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `dateFrom` | string | No | Start date (YYYY-MM-DD, payment date). Pass a period: without one the whole history is exported. |
| `dateTo` | string | No | End date (YYYY-MM-DD, payment date) |

### `invoices_export_efactura_zip`

Export e-Factura XML files as ZIP archive. For large batches (>100 invoices), processed asynchronously with notification. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `direction` | enum(outgoing, incoming) | Yes | Invoice direction |
| `dateFrom` | string | No | Start date filter (YYYY-MM-DD) |
| `dateTo` | string | No | End date filter (YYYY-MM-DD) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_share_links_list`

List all share links for an invoice with view counts, expiry info, and status.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_share_links_create`

Create a new shareable link for an invoice. Returns the share URL, token, and expiry date.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `expiryDays` | number | No | Number of days until link expires (default: 30) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `invoices_share_links_revoke`

Revoke/delete a share link, making it permanently inaccessible.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invoice UUID |
| `linkId` | string | Yes | Share link UUID to revoke |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Clients

### `clients_list`

List clients for the active company. Results are grouped alphabetically by name and can be filtered by type (company/individual) or searched by name, CUI/CNP, VAT code, email or contact person.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page, max 200 (default: 50) |
| `search` | string | No | Words in any order, matched against name, CUI (with or without RO), CNP, VAT code, email, ID number, registration number, client code and contact person |
| `type` | enum(company, individual) | No | Filter by client type: "company" or "individual" |

### `clients_get`

Get detailed information about a specific client by UUID, including invoice history, delivery note history, receipt history, and document counts.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Client UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_create`

Create a new client manually. Requires at least a name. If a CUI is provided and a client with that CUI already exists, returns the existing client instead of creating a duplicate.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `name` | string | Yes | Client name |
| `type` | enum(company, individual) | No | Client type (default: company) |
| `cui` | string | No | Tax identification number (CUI/CIF) |
| `cnp` | string | No | Personal identification number (for individuals) |
| `vatCode` | string | No | VAT code (e.g., RO12345678) |
| `isVatPayer` | boolean | No | Whether the client is a VAT payer |
| `registrationNumber` | string | No | Trade register number (Nr. Reg. Com.) |
| `address` | string | No | Street address |
| `city` | string | No | City |
| `county` | string | No | County/state |
| `country` | string | No | ISO country code (default: RO) |
| `postalCode` | string | No | Postal code |
| `email` | string | No | Contact email |
| `phone` | string | No | Contact phone |
| `bankName` | string | No | Bank name |
| `bankAccount` | string | No | IBAN or bank account number |
| `defaultPaymentTermDays` | number | No | Default payment term in days |
| `overdueRemindersDisabled` | boolean | No | `true` = the automatic overdue reminders of the company skip this client (default false) |
| `contactPerson` | string | No | Contact person name |
| `notes` | string | No | Internal notes |
| `idNumber` | string | No | Client identification number (personal ID, passport, etc.) |
| `currency` | string | No | Preferred currency (ISO 4217, e.g., EUR, USD, RON) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_update`

Update an existing client. Only provided fields are updated; omitted fields remain unchanged.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Client UUID to update |
| `name` | string | No | Client name |
| `type` | enum(company, individual) | No | Client type |
| `cui` | string | No | Tax identification number |
| `cnp` | string | No | Personal identification number |
| `vatCode` | string | No | VAT code |
| `isVatPayer` | boolean | No | Whether the client is a VAT payer |
| `registrationNumber` | string | No | Trade register number |
| `address` | string | No | Street address |
| `city` | string | No | City |
| `county` | string | No | County/state |
| `country` | string | No | ISO country code |
| `postalCode` | string | No | Postal code |
| `email` | string | No | Contact email |
| `phone` | string | No | Contact phone |
| `bankName` | string | No | Bank name |
| `bankAccount` | string | No | IBAN or bank account number |
| `defaultPaymentTermDays` | number | No | Default payment term in days |
| `overdueRemindersDisabled` | boolean | No | `true` = the automatic overdue reminders of the company skip this client (default false) |
| `contactPerson` | string | No | Contact person name |
| `notes` | string | No | Internal notes |
| `idNumber` | string | No | Client identification number (personal ID, passport, etc.) |
| `currency` | string | No | Preferred currency (ISO 4217, e.g., EUR, USD, RON) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_sync_invoices`

Resync all unsent invoices with the client's current profile data (name, CUI, tax details). Unlike the automatic propagation on client update (current month only), this also rewrites older invoices, as long as they were not uploaded to ANAF and are not cancelled. Cached XML/PDF files are invalidated so they regenerate with the new data. Returns the number of invoices updated.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Client UUID whose unsent invoices should be resynced |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_delete`

Soft-delete a client. The client is marked as deleted but remains in the database for historical records.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Client UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_bulk_delete`

Delete multiple clients in batch. Returns count of deleted and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of client UUIDs to delete (1-100) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_anaf_lookup`

Lookup company details by CUI in ANAF without creating a client. Returns pre-filled form data (name, address, VAT info, etc.) that can be used with clients_create.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `cui` | string | Yes | CUI/CIF to look up (with or without RO prefix) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_vies_lookup`

Validate a VAT code against the EU VIES system. Returns whether the VAT number is valid and the registered company name/address. Use this to verify EU intra-community VAT numbers before applying reverse charge.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `vatCode` | string | Yes | Full EU VAT code including country prefix (e.g., DE123456789, FR12345678901) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_from_registry`

Create a client from the ONRC registry with ANAF validation. Looks up the CUI in ANAF and auto-fills all available details. If a client with the same CUI already exists, returns the existing one.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `cui` | string | Yes | CUI/CIF of the company to add (with or without RO prefix) |
| `name` | string | No | Fallback name if ANAF lookup fails |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_export_csv`

Export all clients as a CSV file. Returns binary CSV data with UTF-8 BOM for Excel compatibility. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `clients_export_saga_xml`

Export clients in Saga XML format for accounting software integration (e.g., Saga C). Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `client_statement`

Customer statement (situație clienți) for one client: the unpaid outgoing invoices as of a date (number, issue/due date, total, paid, outstanding, days overdue), totals, the client balance and the outstanding amount split into aging bands (`current`, `days1_30`, `days31_60`, `days61_90`, `days91_120`, `days121_180`, `over180`), plus the company bank accounts. Storno/credit documents are listed as credits and reduce the balance; invoices in other currencies than the company default are listed but summarised separately in `otherCurrencies`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Client UUID |
| `asOf` | string | No | Reference date (YYYY-MM-DD). Invoices issued after it are ignored and days overdue are counted up to it. Default: today |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `client_statements`

Customer statements for every client of the company with a positive balance, sorted by balance descending, with company-wide totals and aging bands. Use it to see who owes money and how old the debt is before sending reminders with `client_statement_email`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `asOf` | string | No | Reference date (YYYY-MM-DD), default today |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `client_statement_email`

E-mail the statement of unpaid invoices ("Facturi neachitate {company}") with the PDF attached. Pass `uuid` to send to one client (to its e-mail, or `to` — which must be an address of one of your clients), or omit it to send to every client with a balance of at least `minBalance` and an e-mail address. Use `dryRun: true` first: it returns who would receive the statement and who is skipped (`no_email`, `below_min_balance`, `unsubscribed`) without sending anything. Requires the invoice-sending permission and a plan with e-mail sending. The bulk send stops at the plan's daily/burst e-mail limit and reports `stoppedReason`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | No | Client UUID. Omit to e-mail all clients with a balance |
| `to` | string | No | Recipient override for a single client (defaults to the client e-mail) |
| `message` | string | No | Optional plain-text message appended to the standard Romanian body (max 2000 chars) |
| `asOf` | string | No | Reference date (YYYY-MM-DD), default today |
| `minBalance` | number | No | Bulk only: minimum balance a client must owe to receive the statement (default 0.01) |
| `dryRun` | boolean | No | Do not send; return the recipients and the skip reasons (single client: the statement that would be sent) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Products

### `products_list`

List products for the active company. Products are sync-only and are automatically extracted from invoice line items during ANAF synchronization — they cannot be manually created or edited. Results can be filtered by active status and searched by name or code. Several invoice line texts can be grouped under one product (name variants). Set withSummary=true to also get nameVariants, an object of product id to number of texts for the products of the page that have more than one (products with one text are left out), plus catalog counts and the last invoiced date per product. Use products_aliases to see the texts of one product.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page, max 200 (default: 50) |
| `search` | string | No | Words in any order, matched against product name and code |
| `isActive` | boolean | No | Filter by active status (true = active only, false = inactive only) |
| `withSummary` | boolean | No | Also return counts, lastInvoiced and nameVariants (product id to number of line texts, only for products with more than one). Default: false |

### `products_get`

Get detailed information about a specific product by UUID, including usage statistics (total usage count, total revenue generated, average quantity, first and last usage dates). A product that was merged from several invoice line texts has more than one name variant. They are not part of this response, use products_aliases to list them.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Product UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `products_update`

Update an existing product by UUID. All fields are optional — only provided fields are changed. Useful for assigning product codes (so sales can be grouped per plan/SKU), fixing names, or adjusting default prices on sync-created products. Pass code=null to clear a code.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Product UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `name` | string | No | Product name |
| `code` | nullable string | No | Product code / SKU. Pass null to clear the existing code. |
| `description` | nullable string | No | Product description |
| `unitOfMeasure` | string | No | Unit of measure code (e.g. "buc", "ore", "kg") |
| `defaultPrice` | number | No | Default unit price |
| `currency` | string | No | ISO 4217 currency code |
| `vatRate` | number | No | VAT rate percentage (e.g. 19 for 19%) |
| `vatCategoryCode` | string | No | VAT category code (e.g. "S", "Z", "E") |
| `ncCode` | nullable string | No | NC (Nomenclatura Combinata) code |
| `cpvCode` | nullable string | No | CPV code for public procurement |
| `color` | nullable string | No | Optional hex colour swatch shown on the POS product grid (e.g. "#1e40af"). Six-digit hex with or without leading "#"; pass null to clear. |
| `categoryId` | nullable string | No | UUID of a product_category for POS grid grouping; pass null to clear. |
| `sgrAmount` | nullable number | No | Romanian SGR (Sistem Garantie-Returnare) deposit per unit, e.g. 0.50. Null clears. The POS auto-injects a single VAT-exempt deposit line summing all SGR product quantities. |
| `isActive` | boolean | No | Whether the product is active |

### `products_aliases`

List the name variants of a product: the distinct invoice line texts (with unit of measure) grouped under it, each with its origin, a locked flag, how many invoice lines carry it and the first and last date it was seen. Newest first. A product with one variant has nothing to split. Use the id of a variant with products_alias_split. Needs product view permission.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Product UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `products_alias_split`

Split one name variant of a product into its own new product. The new product takes the variant text as its name and its unit of measure, copies the other settings, and takes the price and VAT of the latest invoice line with that text. Every invoice, proforma, delivery note and receipt line of this product with exactly that text moves to the new product, and the variant is locked so later syncs do not merge it back. It fails with 422 when the product has only one variant. There is no undo tool: the new product keeps its own id, and putting the texts back together needs a new merge. Needs product edit permission. Returns the new product and movedLines (the number of invoice lines moved).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the product that holds the variant |
| `aliasId` | string | Yes | Variant id, from products_aliases |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `products_grouping_suggestions`

List the open suggestions to merge products that look like one. Each has an id, the proposed name, a confidence, the reason it was not merged on its own, and the two or more products (id, name, code, unitOfMeasure). Suggestions whose products were deleted since are left out. Read-only. Decide each one with products_grouping_suggestion_accept or products_grouping_suggestion_dismiss. Needs product view permission.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `products_grouping_suggestion_accept`

Accept a grouping suggestion and merge its products into one. The product that fits best survives, the others are soft deleted, their invoice lines move to the survivor, and their texts become locked name variants of it. The survivor may be renamed to the proposed name and may get an automatic code. This cannot be undone as a single step: the merged products are not restored. Each text can be split out again into a new product with products_alias_split. Fails with 422 when fewer than two products still exist or when they have different codes, and with 409 when the suggestion was already decided. Show the user the products first. Needs product edit permission. Returns productId (the survivor), mergedProductIds, name (set only when renamed) and code (set only when a code was assigned).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Suggestion UUID, from products_grouping_suggestions |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `products_grouping_suggestion_dismiss`

Dismiss a grouping suggestion: record that its products are different. Nothing is merged. The decision is remembered, so no later run proposes that set, or a set that contains it, again. There is no tool to reopen a dismissed suggestion. Fails with 409 when the suggestion was already decided. Needs product edit permission. Returns the suggestion with its new status.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Suggestion UUID, from products_grouping_suggestions |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `product_categories_list`

List all product categories for the active company, ordered by sortOrder then name. Categories appear as a chip strip above the POS product grid and double as fallback colour swatches for products that don't have their own colour.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `product_categories_create`

Create a new POS product category. Categories are scoped to a single company.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `name` | string | Yes | Display name, 1–100 characters |
| `color` | nullable string | No | Optional hex colour ("#RRGGBB" or "RRGGBB"); invalid values are silently dropped |
| `sortOrder` | number | No | Sort order in the chip strip (smaller = earlier; default 0) |

### `product_categories_update`

Update a product category. All fields optional; omitted fields stay unchanged. Pass color=null to clear the swatch.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Category UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `name` | string | No | Display name, 1–100 characters |
| `color` | nullable string | No | Hex colour swatch; null to clear |
| `sortOrder` | number | No | Sort order in the chip strip |

### `product_categories_delete`

Delete a product category. Products that were in the category lose the assignment (categoryId is set to null) but are not deleted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Category UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Payments

### `payments_list`

List all payments recorded for a specific invoice, ordered by payment date (most recent first). Returns payment amount, date, method, reference number, and notes. The sum of payments determines the invoice amountPaid and balance.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceId` | string | Yes | Invoice UUID to list payments for |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `payments_create`

Record a payment received for an invoice. Updates the invoice amountPaid and balance, and automatically changes invoice status to "partially_paid" or "paid" as appropriate. Supports partial payments with full details (method, reference, notes).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceId` | string | Yes | Invoice UUID to record payment for |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `amount` | number | Yes | Payment amount (must be greater than 0) |
| `paymentDate` | string | Yes | Date payment was received in ISO 8601 format (YYYY-MM-DD) |
| `paymentMethod` | enum(bank_transfer, cash, card, other) | No | Payment method: bank_transfer (default), cash, card, or other |
| `currency` | string | No | Currency code (ISO 4217). Defaults to invoice currency. Include if payment is in a different currency. |
| `reference` | string | No | Payment reference number (e.g., bank transfer reference, receipt number) |
| `notes` | string | No | Additional notes about this payment |

### `payments_receipt_issue`

Issue the chitanță (cash receipt) for a cash payment already recorded on an issued invoice: a number from the receipt series (the company default, or `seriesId`) and a date (default: the payment date). The receipt documents the existing payment and never records a second one — the invoice balance and the cash register keep the same single payment. Idempotent: a payment that already has a receipt keeps it. 422 for non-cash payments, received invoices, or when no receipt series exists.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceId` | string | Yes | Invoice UUID |
| `paymentId` | string | Yes | Payment UUID (from payments_list; paymentMethod must be cash) |
| `seriesId` | string | No | Receipt series UUID (type receipt); default: the company default receipt series |
| `date` | string | No | Receipt date YYYY-MM-DD (default: the payment date) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

### `payments_receipt_pdf`

Download the PDF of the chitanță issued for a cash payment (see `payments_receipt_issue`). A5 landscape: company, payer, amount in figures and in words, the invoice it settles, the payment date.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceId` | string | Yes | Invoice UUID |
| `paymentId` | string | Yes | Payment UUID with a receipt issued |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

### `payments_delete`

Permanently delete a recorded payment from an invoice. Updates the invoice amountPaid and balance, and may change the invoice status back to "unpaid" or "partially_paid". This action is irreversible — use with caution for corrections.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `invoiceId` | string | Yes | Invoice UUID |
| `paymentId` | string | Yes | Payment UUID to delete (from payments_list) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Invoice Defaults

### `defaults_invoice`

Get all default values and dropdown options needed for invoice creation. Returns VAT rates, currencies with symbols, payment terms (in days), units of measure, payment methods, and current BNR exchange rates for EUR/USD/GBP/CHF relative to RON. Always fetch this before creating invoices — never hardcode these values.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## VAT Rates

### `vat_category_codes_list`

List all available VAT category codes with their i18n message keys. Codes: S (standard rate), Z (zero-rated), E (exempt from tax), AE (reverse charge), K (exempt for export), L (intra-community supply), O (outside scope), M (margin scheme). Does not require authentication.

**Parameters:** None

### `vat_rates_list`

List all VAT rates configured for the active company, sorted by display position. Returns rate percentage, display label, e-Factura category code, and which rate is the default. Common Romanian rates: 19% (standard), 9% (reduced), 5% (super-reduced), 0% (exempt).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `vat_rates_create`

Create a new VAT rate for the active company. If isDefault is true, any existing default rate is demoted. If this is the first VAT rate, it automatically becomes the default. Category codes: S=standard, Z=zero-rated, E=exempt, AE=reverse charge, K=export, L=intra-community, O=outside scope, M=margin scheme.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `rate` | number | Yes | VAT percentage (e.g., 19 for 19%, 0 for exempt) |
| `label` | string | Yes | Display label shown in dropdowns (e.g., "TVA 19%", "Scutit") |
| `categoryCode` | string | No | e-Factura category code (default: "S"). Options: S, Z, E, AE, K, L, O, M |
| `isDefault` | boolean | No | Set this as the default VAT rate for new invoice lines (default: false) |
| `position` | number | No | Display order position in dropdowns (lower = first). Auto-assigned if not provided. |

### `vat_rates_update`

Update an existing VAT rate. Note: changing the rate percentage does not retroactively affect existing invoices — those preserve the original rate. Only updates display label, category code, default status, or position. At least one field must be provided.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | VAT rate UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `rate` | number | No | VAT percentage |
| `label` | string | No | Display label |
| `categoryCode` | string | No | e-Factura category code (S, AA, E, O, Z, AE) |
| `isDefault` | boolean | No | Set as default rate (demotes any existing default) |
| `position` | number | No | Display order position |

### `vat_rates_delete`

Soft-delete a VAT rate. The rate is marked as deleted but not physically removed, preserving historical invoice integrity. Cannot delete the default rate (set another as default first) or the last remaining rate. Existing invoices are not affected.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | VAT rate UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Bank Accounts

### `bank_accounts_list`

List all bank accounts configured for the active company. Returns IBAN, bank name, currency, and which account is the default per currency. Bank accounts appear on invoices as payment instructions.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `bank_accounts_create`

Add a new bank account to the active company. For type=bank, IBAN is required and must be unique within the company. For type=cash (the till that backs POS / cash-register reports), IBAN is optional and openingBalance/openingBalanceDate enable cash-register tracking. A company can have at most one cash account. If isDefault is true, any existing default account for that currency is demoted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `type` | enum(bank, cash) | No | Account type. "bank" (default) for IBAN-backed accounts; "cash" for the physical till that backs POS / cash-register reports. |
| `iban` | string | Conditional | International Bank Account Number. Required for type=bank, optional for type=cash. |
| `bankName` | string | No | Name of the bank (e.g., "BCR", "Banca Transilvania", "ING Bank") |
| `currency` | string | No | Currency code ISO 4217 (default: "RON"). Use "EUR" for Euro accounts. |
| `isDefault` | boolean | No | Set as default account for this currency (default: false) |
| `openingBalance` | number | No | Initial cash-on-hand. Required to enable cash-register reporting on cash accounts. Once set, locks and can only be modified via forward-going cash movements. Must be >= 0. |
| `openingBalanceDate` | string | No | Date the opening balance was taken (YYYY-MM-DD). Required when openingBalance is supplied. |

### `bank_accounts_update`

Update an existing bank account. Can update type, IBAN, bank name, currency, default status, or initial opening balance. Once openingBalance has been persisted with a value > 0 it locks — further changes are rejected and corrections must be made via cash movements. At least one field must be provided.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Bank account UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `type` | enum(bank, cash) | No | Account type. Switching after creation is allowed but should be avoided once movements exist. |
| `iban` | nullable string | No | New IBAN (must be valid and unique within company). Pass null to clear (only valid for cash accounts). |
| `bankName` | nullable string | No | Bank name (pass null to clear) |
| `currency` | string | No | Currency code ISO 4217 |
| `isDefault` | boolean | No | Set as default account for this currency |
| `openingBalance` | number | No | Initial cash-on-hand. Locks once set; correct via cash movements thereafter. |
| `openingBalanceDate` | string | No | Date the opening balance was taken (YYYY-MM-DD). Required when openingBalance is being set for the first time. |

### `bank_accounts_delete`

Permanently delete a bank account. Cannot delete the last bank account for a company or the default account (set another as default first). Existing invoices that referenced this account retain the IBAN in their stored data.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Bank account UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Cash Register

### `cash_register_balance`

Live snapshot of the till — opening balance, cash in/out since opening, manual movements, and current balance. Returns `{ configured: false }` if no cash-type bank account exists or its opening balance is not set.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `cash_register_ledger`

Daily cash ledger across the requested date range. Each day bucket includes opening balance, chronological entries (receipts, cash payments, manual movements), totals, and closing balance. Range capped at 366 days.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `from` | string | No | Start date YYYY-MM-DD (defaults to the cash account opening date or 30 days ago) |
| `to` | string | No | End date YYYY-MM-DD (defaults to today) |

### `cash_register_movements_list`

List manual cash movements (deposits, withdrawals, miscellaneous) in a date range. Receipts and invoice payments are NOT returned here — use `cash_register_ledger` for the full picture.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `from` | string | No | Start date YYYY-MM-DD |
| `to` | string | No | End date YYYY-MM-DD |

### `cash_register_movements_create`

Record a manual cash movement (deposit, withdrawal, or miscellaneous). Direction is auto-set for deposits (out) and withdrawals (in); for kind=other, direction must be supplied. movementDate cannot be earlier than the cash account opening date.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `kind` | enum(deposit, withdrawal, other) | Yes | deposit (cash leaves the till), withdrawal (cash put into the till), or other (miscellaneous; direction required) |
| `direction` | enum(in, out) | Conditional | Required only when kind=other; ignored otherwise |
| `amount` | number | Yes | Positive amount, >= 0.01 |
| `movementDate` | string | Yes | YYYY-MM-DD. Cannot be earlier than the cash account opening date. |
| `description` | string | No | Free-form note shown in the ledger |
| `documentNumber` | string | No | Reference number (e.g., bank slip / expense receipt) |

### `cash_register_movements_update`

Update a manual cash movement. All fields optional; omitted fields keep their current value. Currency cannot be changed. Changing `kind` between deposit/withdrawal re-applies auto-direction.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Movement UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `kind` | enum(deposit, withdrawal, other) | No | |
| `direction` | enum(in, out) | No | |
| `amount` | number | No | |
| `movementDate` | string | No | YYYY-MM-DD |
| `description` | nullable string | No | Pass null to clear |
| `documentNumber` | nullable string | No | Pass null to clear |

### `cash_register_movements_delete`

Permanently delete a manual cash movement. Receipts and invoice payments cannot be deleted via this endpoint — use their respective resources.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Movement UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Document Series

### `document_series_list`

List all document series for the active company, optionally filtered by type. Document series define the numbering prefixes for invoices (e.g., "FAC"), proformas ("PRO"), credit notes, and delivery notes. Each series tracks the current and next available number.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `type` | enum(invoice, proforma, credit_note, delivery_note) | No | Filter by document type: invoice, proforma, credit_note, or delivery_note |

### `document_series_create`

Create a new document series. The prefix must be unique per company and document type. Common patterns: "FAC" for invoices, "FAC2026" for annual series, "PRO" for proformas. Use currentNumber to set the starting number (default: 0, so first document gets number 1).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `prefix` | string | Yes | Series prefix (must be unique per company+type). Examples: "FAC", "FAC2026", "PRO", "AVZ" |
| `type` | enum(invoice, proforma, credit_note, delivery_note) | Yes | Document type this series is for |
| `currentNumber` | number | No | Starting number — the last used number (default: 0, meaning next document gets 1) |
| `active` | boolean | No | Whether the series is active and available for new documents (default: true) |

### `document_series_update`

Update an existing document series. Only "currentNumber" and "active" can be changed — prefix and type are immutable after creation. Use active=false to deactivate a series (e.g., at end of fiscal year). Changing currentNumber affects the next document number, use with extreme caution to avoid duplicates.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Document series UUID to update |
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `currentNumber` | number | No | Update the last used number (CAUTION: setting lower than max existing number may create duplicates) |
| `active` | boolean | No | Set series active or inactive (inactive = not available for new documents) |

### `document_series_delete`

Permanently delete a document series. Cannot delete a series that has been used for any documents. Consider marking as inactive (active=false) instead, to preserve referential integrity and the audit trail. Only delete if the series was created by mistake and never used.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Document series UUID to delete |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `document_series_set_default`

Set a document series as the default for its type. The default series is auto-selected when creating new documents of that type. Only one series can be default per type.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Document series UUID to set as default |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `document_series_numbering_decision`

Decizia de numerotare: the yearly internal decision (OMFP 2634/2015) that names the person responsible for allocating document numbers and lists, per document type, the series and the number range allocated for the year. Built from the company's document series: first number = the first number issued in that year (or the next free number), planned last number = first + rangeSize - 1 (extended to the highest number already issued). Returns the decision as JSON (company identification, legal basis, rows with firstNumber/lastNumber/format, warnings for a missing representative or registration number); pass `outFile` to save the print-ready PDF instead ("DECIZIA nr. … din …", table, signature block, Romanian).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |
| `year` | number | No | Year of the decision (default: current year) |
| `decisionNumber` | number | No | Decision number (default 1) |
| `decisionDate` | string | No | Decision date YYYY-MM-DD (default 1 January of the year) |
| `responsible` | string | No | Person responsible for numbering (default: the company representative) |
| `rangeSize` | number | No | Numbers allocated per series; planned last number = first + rangeSize - 1 (default 9999) |
| `outFile` | string | No | Where to write the PDF; when omitted the decision is returned as JSON |

---

## Proforma Invoices

### `proforma_invoices_list`

List proforma invoices for the selected company with optional filtering by status, date range, client, and search term. Returns paginated results.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `search` | string | No | Words in any order, matched against the number and the linked client name, CUI (with or without RO), CNP or VAT code |
| `status` | enum(draft, sent, accepted, rejected, converted, cancelled) | No | Filter by status |
| `from` | string | No | Start date filter (YYYY-MM-DD) |
| `to` | string | No | End date filter (YYYY-MM-DD) |
| `clientId` | string | No | Filter by client UUID |
| `sort` | string | No | Sort field |
| `order` | enum(asc, desc) | No | Sort order |

### `proforma_invoices_get`

Get complete details for a specific proforma invoice including all line items, client information, and calculated totals.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to retrieve |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `proforma_invoices_create`

Create a new proforma invoice in draft status with line items. Supports multiple currencies, discounts, and optional references.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | Yes | UUID of the client |
| `seriesId` | string | Yes | UUID of the invoice series configured for proforma invoices |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `dueDate` | string | Yes | Payment due date (YYYY-MM-DD) |
| `validUntil` | string | Yes | Valid until date (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency (default: 1.0 for RON) |
| `invoiceTypeCode` | string | No | Invoice type code (default: "380" - Commercial Invoice) |
| `notes` | string | No | Public notes visible to client |
| `paymentTerms` | string | No | Payment terms description (e.g., "Net 30") |
| `deliveryLocation` | string | No | Delivery address or location |
| `projectReference` | string | No | Related project reference |
| `orderNumber` | string | No | Client purchase order number |
| `contractNumber` | string | No | Related contract number |
| `issuerName` | string | No | Name of person issuing the proforma |
| `issuerId` | string | No | UUID of the issuer user |
| `mentions` | string | No | Additional mentions or notes |
| `internalNote` | string | No | Internal note (not visible to client) |
| `salesAgent` | string | No | Sales agent name |
| `lines` | array | Yes | Array of line items (minimum 1 required). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `proforma_invoices_update`

Update an existing proforma invoice. Only invoices in draft status can be updated. Replaces all line items with the provided array.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | Yes | UUID of the client |
| `seriesId` | string | Yes | UUID of the invoice series |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `dueDate` | string | Yes | Payment due date (YYYY-MM-DD) |
| `validUntil` | string | Yes | Valid until date (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency |
| `invoiceTypeCode` | string | No | Invoice type code |
| `notes` | string | No | Public notes visible to client |
| `paymentTerms` | string | No | Payment terms description |
| `deliveryLocation` | string | No | Delivery address or location |
| `projectReference` | string | No | Related project reference |
| `orderNumber` | string | No | Client purchase order number |
| `contractNumber` | string | No | Related contract number |
| `issuerName` | string | No | Name of person issuing the proforma |
| `issuerId` | string | No | UUID of the issuer user |
| `mentions` | string | No | Additional mentions or notes |
| `internalNote` | string | No | Internal note (not visible to client) |
| `salesAgent` | string | No | Sales agent name |
| `lines` | array | Yes | Array of line items (replaces all existing lines). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `proforma_invoices_delete`

Permanently delete a proforma invoice. Only draft proforma invoices can be deleted. Use cancel for sent/accepted/rejected proformas to preserve audit trail.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `proforma_invoices_send`

Mark a proforma invoice as sent to the client. Transitions status from draft to sent. Once sent, the proforma becomes read-only.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to mark as sent |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `proforma_invoices_accept`

Mark a proforma invoice as accepted by the client. Transitions status to accepted. Once accepted, the proforma is ready to be converted to a final invoice.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to mark as accepted |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `proforma_invoices_reject`

Mark a proforma invoice as rejected by the client. Optionally provide a rejection reason and notes. Once rejected, the proforma cannot be converted to an invoice.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to mark as rejected |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `rejectionReason` | string | No | Reason for rejection provided by the client |
| `rejectionNotes` | string | No | Internal notes about the rejection |

### `proforma_invoices_cancel`

Cancel a proforma invoice. Can be cancelled from any status except converted or already cancelled. Preserves historical record unlike deletion.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to cancel |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `cancellationReason` | string | No | Reason for cancellation |
| `cancellationNotes` | string | No | Internal notes about the cancellation |

### `proforma_invoices_convert`

Convert a proforma invoice into a final invoice. Creates a new invoice with all proforma data, marks proforma as converted, and links the two documents. Returns both the new invoice and updated proforma.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice to convert |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `invoiceSeriesId` | string | No | UUID of invoice series to use (if different from proforma series) |
| `issueDate` | string | No | Override issue date for the new invoice (default: today, YYYY-MM-DD) |
| `dueDate` | string | No | Override due date for the new invoice (default: proforma due date, YYYY-MM-DD) |

### `proforma_invoices_pdf`

Download the PDF of a proforma invoice. Returns base64-encoded binary data. Requires Pro plan.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the proforma invoice |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `proforma_invoices_bulk_delete`

Delete multiple proforma invoices in batch. Only draft proformas can be deleted. Returns count of deleted and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of proforma invoice UUIDs to delete (1-100) |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Recurring Invoices

### `recurring_invoices_list`

List recurring invoice templates for the selected company. Supports filtering by active status and frequency.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `search` | string | No | Words in any order, matched against the reference and the linked client name, CUI (with or without RO), CNP or VAT code |
| `isActive` | boolean | No | Filter by active status (true/false) |
| `frequency` | enum(weekly, biweekly, monthly, bimonthly, quarterly, semiannual, annual) | No | Filter by generation frequency |

### `recurring_invoices_get`

Get detailed information about a specific recurring invoice template including all line items used as a template for generated invoices.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the recurring invoice template |
| `companyId` | string | No | Company UUID (overrides configured default) |

### Template placeholders

Notes and line descriptions of a template are rendered on every issuance:

| Placeholder | Value |
|---|---|
| `[[luna]]`, `[[luna-1]]`, `[[luna+1]]` | the month in Romanian, with an offset |
| `[[luna_nr]]`, `[[an]]` (± N) | month number, year |
| `[[curs]]` | the BNR rate note of the issue date for every currency used (`Curs BNR 20.10.2026: 1 EUR = 5.0700 RON`) |
| `[[suma:EXPR]]` | an amount computed from `EXPR`, e.g. `[[suma:1900*curs]]`; names: `curs` (rate of the first reference currency of the lines, EUR otherwise), `curs_EUR`, `curs_USD`…, `sold`, `sold_anterior`, `rata`, `luna_nr`, `an`; `+ - * /` and parentheses |
| `[[sold]]`, `[[sold_anterior]]`, `[[rata]]` | with a running `balance`: what is left after this invoice, what there was before, what this invoice deducts |

Amounts print in Romanian format (`9.633,00`). A line with `priceRule: expression` and `priceExpression` (same names, document currency) gets its unit price computed the same way: a rent reduced by the balance pays `2000*curs - rata`, so the last month settles exactly what is left. A fixed line `discount` converted with the line's `referenceCurrency` works too while the balance is larger than the step.

### `recurring_invoices_create`

Create a new recurring invoice template. The system will automatically generate invoices based on the specified frequency and schedule. Supports fixed, exchange_rate, and markup pricing rules on line items.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | Yes | UUID of the client |
| `seriesId` | string | Yes | UUID of the document series |
| `reference` | string | No | Human-readable reference for this recurring invoice |
| `documentType` | enum(invoice, credit_note) | Yes | Document type to generate |
| `currency` | string | Yes | ISO 4217 currency code (e.g., RON, EUR) |
| `invoiceTypeCode` | string | Yes | e-Factura invoice type code (e.g., "380") |
| `frequency` | enum(weekly, biweekly, monthly, bimonthly, quarterly, semiannual, annual) | Yes | How often to generate invoices |
| `frequencyDay` | number | Yes | Day of month for generation (1-31) |
| `frequencyMonth` | number | No | Month for annual generation (1-12, required if frequency is annual) |
| `nextIssuanceDate` | string | Yes | ISO 8601 date for the first invoice generation (YYYY-MM-DD) |
| `stopDate` | string | No | ISO 8601 date to stop generation (YYYY-MM-DD) |
| `dueDateType` | enum(fixed, relative) | Yes | How due date is calculated |
| `dueDateDays` | number | No | Days after issue date for due date (required if dueDateType is relative) |
| `dueDateFixedDay` | number | No | Fixed day of month for due date (1-31, required if dueDateType is fixed) |
| `notes` | string | No | Notes printed on every generated document; supports the placeholders above |
| `paymentTerms` | string | No | Payment terms text |
| `balance` | number | No | Running balance in RON, reduced on every issuance by `balanceStep` and printed with `[[sold]]`; the template pauses at zero |
| `balanceStep` | string | No | Expression deducted per issuance, e.g. `1900*curs` (1,900 EUR at the BNR rate of the issue date); the last deduction is capped at what is left |
| `autoEmailEnabled` | boolean | No | Auto-send email on invoice generation (default: false) |
| `autoEmailTime` | string | No | Time to send email (HH:mm, default: "09:00") |
| `autoEmailDayOffset` | number | No | Days offset for email sending (default: 0) |
| `penaltyEnabled` | boolean | No | Enable late payment penalties (default: false) |
| `penaltyPercentPerDay` | number | No | Daily penalty percentage |
| `penaltyGraceDays` | number | No | Grace period in days before penalties apply |
| `lines` | array | Yes | Array of line items (minimum 1 required). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `recurring_invoices_update`

Update an existing recurring invoice template. All fields are optional but at least one must be provided. When updating lines, the entire lines array replaces existing lines.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the recurring invoice template to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | No | UUID of the client |
| `seriesId` | string | No | UUID of the document series |
| `reference` | string | No | Human-readable reference |
| `documentType` | enum(invoice, credit_note) | No | Document type to generate |
| `currency` | string | No | ISO 4217 currency code |
| `invoiceTypeCode` | string | No | e-Factura invoice type code |
| `frequency` | enum(weekly, biweekly, monthly, bimonthly, quarterly, semiannual, annual) | No | How often to generate invoices |
| `frequencyDay` | number | No | Day of month for generation (1-31) |
| `frequencyMonth` | number | No | Month for annual generation (1-12) |
| `nextIssuanceDate` | string | No | ISO 8601 date for next invoice generation (YYYY-MM-DD) |
| `stopDate` | nullable string | No | ISO 8601 date to stop generation (null to remove) |
| `dueDateType` | enum(fixed, relative) | No | How due date is calculated |
| `dueDateDays` | number | No | Days after issue date for due date |
| `dueDateFixedDay` | number | No | Fixed day of month for due date (1-31) |
| `notes` | nullable string | No | Notes with the placeholders above |
| `balance` | nullable number | No | Running balance in RON (null removes it) |
| `balanceStep` | nullable string | No | Expression deducted per issuance, e.g. `1900*curs` (null removes it) |
| `paymentTerms` | nullable string | No | Payment terms text |
| `autoEmailEnabled` | boolean | No | Auto-send email on invoice generation |
| `autoEmailTime` | string | No | Time to send email (HH:mm) |
| `autoEmailDayOffset` | number | No | Days offset for email sending |
| `penaltyEnabled` | boolean | No | Enable late payment penalties |
| `penaltyPercentPerDay` | number | No | Daily penalty percentage |
| `penaltyGraceDays` | number | No | Grace period in days before penalties apply |
| `lines` | array | No | Array of line items (replaces all existing lines). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `recurring_invoices_delete`

Permanently delete a recurring invoice template. Previously generated invoices from this template are not affected. Use toggle to temporarily pause instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the recurring invoice template to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `recurring_invoices_toggle`

Toggle the active status of a recurring invoice template to pause or resume automatic invoice generation. If active, it will be paused; if paused, it will be resumed.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the recurring invoice template to toggle |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `recurring_invoices_issue_now`

Manually trigger immediate invoice generation from a recurring invoice template, bypassing the scheduled generation. Useful for testing configurations or creating one-off invoices. Does not update the nextIssuanceDate.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the recurring invoice template to issue now |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `recurring_invoices_bulk_delete`

Delete multiple recurring invoice templates in a single request. Returns the count of deleted items and any errors for items that could not be deleted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of recurring invoice UUIDs to delete (1-100) |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `recurring_invoices_bulk_toggle_active`

Toggle the active/paused status of multiple recurring invoices at once. Set active=true to resume or active=false to pause invoice generation.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of recurring invoice UUIDs (1-100) |
| `active` | boolean | Yes | Set to true to activate, false to pause |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `recurring_invoices_bulk_issue_now`

Immediately generate invoices from multiple recurring invoice templates. Useful for triggering generation outside the normal schedule. Does not update the nextIssuanceDate.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of recurring invoice UUIDs (1-100) |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Delivery Notes

### `delivery_notes_list`

List delivery notes for the selected company with optional filtering by status, date range, client, and search term. Delivery notes document physical delivery of goods or completion of services.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `search` | string | No | Words in any order, matched against the number and the linked client name, CUI (with or without RO), CNP or VAT code |
| `status` | enum(draft, issued, converted, cancelled) | No | Filter by status |
| `from` | string | No | Start date filter (YYYY-MM-DD) |
| `to` | string | No | End date filter (YYYY-MM-DD) |
| `clientId` | string | No | Filter by client UUID |

### `delivery_notes_get`

Get complete details for a specific delivery note including all line items, client information, deputy details, and calculated totals.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to retrieve |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_create`

Create a new delivery note in draft status. Delivery notes document physical delivery of goods or services and can later be converted to invoices. Include deputy information for proof of delivery. A default delivery_note series is auto-assigned if neither seriesId nor documentSeriesId is provided.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | Yes | UUID of the client |
| `seriesId` | string | No | UUID of the delivery note series (uses default series if not provided) |
| `documentSeriesId` | string | No | UUID of the document series to use (alternative to seriesId; uses default delivery_note series if neither is provided) |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `dueDate` | string | Yes | Due date for invoicing (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency (default: 1.0 for RON) |
| `deliveryLocation` | string | No | Full address where goods were delivered |
| `projectReference` | string | No | Related project or order reference |
| `issuerName` | string | No | Name of person issuing the delivery note |
| `issuerId` | string | No | UUID of the issuer user |
| `salesAgent` | string | No | Sales agent name |
| `deputyName` | string | No | Name of person who received the delivery |
| `deputyIdentityCard` | string | No | ID card number of the deputy |
| `deputyAuto` | string | No | Vehicle registration number used for delivery |
| `notes` | string | No | Public notes about the delivery |
| `mentions` | string | No | Additional mentions or instructions |
| `internalNote` | string | No | Internal note (not visible to client) |
| `etransportOperationType` | number | No | Operation type: 10 (intra-EU acquisition), 12 (intra-EU delivery), 20 (domestic transaction), 30 (TTN), 40 (import), 50 (export), 60 (not released) |
| `etransportPostIncident` | boolean | No | Post-incident declaration |
| `etransportVehicleNumber` | string | No | Vehicle registration (3-20 uppercase alphanumeric, BR-031) |
| `etransportTrailer1` | string | No | First trailer registration number |
| `etransportTrailer2` | string | No | Second trailer registration number |
| `etransportTransporterCountry` | string | No | Transporter country (ISO 3166-1 alpha-2). Must be "RO" for TTN (BR-005) |
| `etransportTransporterCode` | string | No | Transporter CUI/CIF (numeric only, BR-002) |
| `etransportTransporterName` | string | No | Transporter legal name |
| `etransportTransportDate` | string | No | Transport start date (YYYY-MM-DD) |
| `etransportStartCounty` | number | No | Start county code (1-52 per ANAF nomenclature, BR-210) |
| `etransportStartLocality` | string | No | Start locality (2-100 chars, BR-214) |
| `etransportStartStreet` | string | No | Start street (2-100 chars, BR-215) |
| `etransportStartNumber` | string | No | Start street number |
| `etransportStartOtherInfo` | string | No | Start additional address info |
| `etransportStartPostalCode` | string | No | Start postal code |
| `etransportEndCounty` | number | No | End county code (1-52, BR-211) |
| `etransportEndLocality` | string | No | End locality (2-100 chars) |
| `etransportEndStreet` | string | No | End street (2-100 chars) |
| `etransportEndNumber` | string | No | End street number |
| `etransportEndOtherInfo` | string | No | End additional address info |
| `etransportEndPostalCode` | string | No | End postal code |
| `lines` | array | Yes | Array of line items (minimum 1 required). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

**Line item e-Transport fields:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `tariffCode` | string | No | 8-digit HS/CN tariff code (e.g., "84131100"). Required for e-Transport (BR-206) |
| `purposeCode` | number | No | Purpose code. For TTN: 101 (commercial), 704, 705, 9901 (other) per BR-070 |
| `unitOfMeasureCode` | string | No | UN/ECE Rec 20 code (e.g., "H87"=piece, "KGM"=kg, "SET"=set) |
| `netWeight` | string | No | Net weight in kg (e.g., "120.00"). Required for e-Transport (BR-207) |
| `grossWeight` | string | No | Gross weight in kg (e.g., "140.00") |
| `valueWithoutVat` | string | No | Line value without VAT (e.g., "15000.00"). Required for e-Transport (BR-208) |

### `delivery_notes_update`

Update an existing delivery note. Delivery notes in draft or issued status can be updated. Replaces all line items with the provided array.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | Yes | UUID of the client |
| `seriesId` | string | No | UUID of the delivery note series |
| `documentSeriesId` | string | No | UUID of the document series to use (alternative to seriesId) |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `dueDate` | string | Yes | Due date for invoicing (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency |
| `deliveryLocation` | string | No | Full address where goods were delivered |
| `projectReference` | string | No | Related project or order reference |
| `issuerName` | string | No | Name of person issuing the delivery note |
| `issuerId` | string | No | UUID of the issuer user |
| `salesAgent` | string | No | Sales agent name |
| `deputyName` | string | No | Name of person who received the delivery |
| `deputyIdentityCard` | string | No | ID card number of the deputy |
| `deputyAuto` | string | No | Vehicle registration number |
| `notes` | string | No | Public notes about the delivery |
| `mentions` | string | No | Additional mentions or instructions |
| `internalNote` | string | No | Internal note (not visible to client) |
| `etransportOperationType` | number | No | Operation type code (10, 12, 20, 30, 40, 50, 60) |
| `etransportPostIncident` | boolean | No | Post-incident declaration |
| `etransportVehicleNumber` | string | No | Vehicle registration (3-20 uppercase alphanumeric) |
| `etransportTrailer1` | string | No | First trailer registration |
| `etransportTrailer2` | string | No | Second trailer registration |
| `etransportTransporterCountry` | string | No | Transporter country (e.g., "RO") |
| `etransportTransporterCode` | string | No | Transporter CUI/CIF (numeric) |
| `etransportTransporterName` | string | No | Transporter legal name |
| `etransportTransportDate` | string | No | Transport date (YYYY-MM-DD) |
| `etransportStartCounty` | number | No | Start county code (1-52) |
| `etransportStartLocality` | string | No | Start locality |
| `etransportStartStreet` | string | No | Start street |
| `etransportStartNumber` | string | No | Start street number |
| `etransportStartOtherInfo` | string | No | Start additional info |
| `etransportStartPostalCode` | string | No | Start postal code |
| `etransportEndCounty` | number | No | End county code (1-52) |
| `etransportEndLocality` | string | No | End locality |
| `etransportEndStreet` | string | No | End street |
| `etransportEndNumber` | string | No | End street number |
| `etransportEndOtherInfo` | string | No | End additional info |
| `etransportEndPostalCode` | string | No | End postal code |
| `lines` | array | Yes | Array of line items (replaces all existing lines). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

**Line item e-Transport fields:** Same as `delivery_notes_create` (tariffCode, purposeCode, unitOfMeasureCode, netWeight, grossWeight, valueWithoutVat).

### `delivery_notes_delete`

Permanently delete a delivery note. Only draft delivery notes can be deleted. Use cancel for issued delivery notes to preserve audit trail.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_issue`

Mark a delivery note as issued when the physical delivery of goods or completion of services occurs. Transitions status from draft to issued. Once issued, the delivery note becomes read-only.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to mark as issued |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_cancel`

Cancel a delivery note when delivery will not occur. Can be cancelled from draft or issued status. Preserves historical record unlike deletion. Optionally provide a cancellation reason.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to cancel |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `cancellationReason` | string | No | Reason for cancellation |
| `cancellationNotes` | string | No | Internal notes about the cancellation |

### `delivery_notes_convert`

Convert a delivery note into a final invoice. Creates a new invoice with all delivery note data, marks the delivery note as converted, and establishes a link between the two documents. Returns both the new invoice and updated delivery note.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to convert to an invoice |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `invoiceSeriesId` | string | No | UUID of the invoice series to use (if different from delivery note series) |
| `issueDate` | string | No | Override issue date for the new invoice (default: today, YYYY-MM-DD) |
| `dueDate` | string | No | Override due date for the new invoice (default: delivery note due date, YYYY-MM-DD) |

### `delivery_notes_restore`

Restore a cancelled delivery note back to draft status. Only cancelled delivery notes can be restored. This reverses the cancellation and allows the delivery note to be re-issued.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the cancelled delivery note to restore |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_email`

Send a delivery note to a client via email with the PDF attached. Supports custom subject, body, CC, and BCC recipients. Recipients (to, cc, bcc) must be client emails registered on the company; other addresses are rejected with EMAIL_RECIPIENT_NOT_CLIENT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to send |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `to` | string | Yes | Recipient email address |
| `subject` | string | No | Email subject (auto-generated if omitted) |
| `body` | string | No | Email body text (auto-generated if omitted) |
| `cc` | array | No | CC email addresses |
| `bcc` | array | No | BCC email addresses |

### `delivery_notes_email_defaults`

Get pre-filled email content for a delivery note including default recipient, subject, and body text with template variables already substituted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_email_history`

Get the email sending history for a delivery note, including all sent emails with their status, timestamps, and recipient information.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_storno`

Create a storno (return) delivery note with negated quantities from an existing issued delivery note. The storno delivery note is created as a draft and can be issued separately.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the issued delivery note to create storno for |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_from_proforma`

Create a new delivery note from an existing proforma invoice. Copies client, lines, dates, currency, and notes from the proforma. The delivery note is created in draft status.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `proformaId` | string | Yes | UUID of the proforma invoice to create delivery note from |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_bulk_convert`

Convert multiple issued delivery notes into a single invoice. All delivery notes must be issued, have the same client, and use the same currency. Creates one invoice combining all lines and marks all delivery notes as invoiced.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of delivery note UUIDs to convert into a single invoice |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_submit_etransport`

Submit an issued delivery note to ANAF e-Transport (TTN, national transport). The call checks the delivery note at once (business rules, XML schema, Schematron, a usable ANAF token) and always answers with the delivery note: read etransportStatus. validation_failed or upload_failed means it was NOT sent, and etransportErrorMessage lists the reasons, one per line. pending means it was queued; the status then moves to uploaded and to ok (with the UIT in etransportUit) or nok. Use delivery_notes_validate_etransport first to get the same reasons without changing the note. The unloading address is the route end on the delivery note, not the client address, so a work point needs no client of its own.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the issued delivery note to submit to e-Transport |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `delivery_notes_pdf`

Generate and download the PDF for a delivery note. Returns the PDF as base64-encoded binary data. Supports optional VAT and price hiding for simplified delivery documents.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `hideVat` | boolean | No | Hide VAT information on the PDF |
| `hidePrices` | boolean | No | Hide prices on the PDF |

### `delivery_notes_validate_etransport`

Validate a delivery note against the e-Transport XML schema and Schematron rules without submitting to ANAF. Returns validation result with any errors or warnings found. Useful for pre-checking before actual submission.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the delivery note to validate |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Receipts

### `receipts_list`

List receipts (bonuri fiscale) for the selected company with optional filtering by status, date range, client, and search term. Receipts document point-of-sale transactions and can be converted to invoices.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `search` | string | No | Words in any order, matched against the number, customer name, customer CIF, fiscal number and the linked client name, CUI, CNP or VAT code |
| `status` | enum(draft, issued, invoiced, cancelled) | No | Filter by status |
| `from` | string | No | Start date filter (YYYY-MM-DD) |
| `to` | string | No | End date filter (YYYY-MM-DD) |
| `clientId` | string | No | Filter by client UUID |

### `receipts_get`

Get complete details for a specific receipt (bon fiscal) including all line items, payment breakdown, fiscal data, and calculated totals.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to retrieve |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_create`

Create a new receipt (bon fiscal) in draft status. Receipts document point-of-sale transactions with payment method details and optional fiscal register information. Can later be issued and converted to invoices. A default receipt series is auto-assigned if neither seriesId nor documentSeriesId is provided.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | No | UUID of the client (optional for receipts) |
| `seriesId` | string | No | UUID of the receipt series (uses default series if not provided) |
| `documentSeriesId` | string | No | UUID of the document series to use (alternative to seriesId; uses default receipt series if neither is provided) |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency (default: 1.0 for RON) |
| `paymentMethod` | enum(cash, card, meal_ticket, mixed) | No | Payment method used for the transaction |
| `cashPayment` | number | No | Amount paid in cash (for mixed payments) |
| `cardPayment` | number | No | Amount paid by card (for mixed payments) |
| `otherPayment` | number | No | Amount paid by other method, e.g. meal ticket (for mixed payments) |
| `cashRegisterName` | string | No | Name or identifier of the cash register / fiscal printer |
| `fiscalNumber` | string | No | Fiscal receipt number assigned by the cash register |
| `customerName` | string | No | Customer name (when no clientId is provided) |
| `customerCif` | string | No | Customer tax ID / CIF (when no clientId is provided) |
| `projectReference` | string | No | Related project or order reference |
| `issuerName` | string | No | Name of person issuing the receipt |
| `issuerId` | string | No | UUID of the issuer user |
| `salesAgent` | string | No | Sales agent name |
| `notes` | string | No | Public notes on the receipt |
| `mentions` | string | No | Additional mentions or instructions |
| `internalNote` | string | No | Internal note (not visible to customer) |
| `lines` | array | Yes | Array of line items (minimum 1 required). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `receipts_update`

Update an existing receipt. Receipts in draft or issued status can be updated. Replaces all line items with the provided array.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `clientId` | string | No | UUID of the client (optional for receipts) |
| `seriesId` | string | No | UUID of the receipt series |
| `documentSeriesId` | string | No | UUID of the document series to use (alternative to seriesId) |
| `issueDate` | string | Yes | Date of issue (YYYY-MM-DD) |
| `currency` | string | Yes | Currency code (e.g., RON, EUR, USD) |
| `exchangeRate` | number | No | Exchange rate to base currency |
| `paymentMethod` | enum(cash, card, meal_ticket, mixed) | No | Payment method used for the transaction |
| `cashPayment` | number | No | Amount paid in cash (for mixed payments) |
| `cardPayment` | number | No | Amount paid by card (for mixed payments) |
| `otherPayment` | number | No | Amount paid by other method, e.g. meal ticket (for mixed payments) |
| `cashRegisterName` | string | No | Name or identifier of the cash register / fiscal printer |
| `fiscalNumber` | string | No | Fiscal receipt number assigned by the cash register |
| `customerName` | string | No | Customer name (when no clientId is provided) |
| `customerCif` | string | No | Customer tax ID / CIF (when no clientId is provided) |
| `projectReference` | string | No | Related project or order reference |
| `issuerName` | string | No | Name of person issuing the receipt |
| `issuerId` | string | No | UUID of the issuer user |
| `salesAgent` | string | No | Sales agent name |
| `notes` | string | No | Public notes on the receipt |
| `mentions` | string | No | Additional mentions or instructions |
| `internalNote` | string | No | Internal note (not visible to customer) |
| `lines` | array | Yes | Array of line items (replaces all existing lines). VAT per line: `vatRate` (percentage) or `vatRateId` (a rate from `vat_rates_list`), optional `vatCategoryCode`. With neither the line gets 21% VAT, also when the company is not a VAT payer: send `vatRate: 0` for such a company. |

### `receipts_delete`

Permanently delete a receipt. Only draft receipts can be deleted. Use cancel for issued receipts to preserve the audit trail.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_issue`

Mark a receipt as issued at the point of sale. Transitions status from draft to issued. Once issued, the receipt becomes read-only and its fiscal data is locked.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to mark as issued |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_cancel`

Cancel a receipt. Can be cancelled from draft or issued status. Preserves the historical record unlike deletion. Optionally provide a cancellation reason.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to cancel |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `cancellationReason` | string | No | Reason for cancellation |
| `cancellationNotes` | string | No | Internal notes about the cancellation |

### `receipts_convert_to_invoice`

Convert an issued receipt into a final invoice. Creates a new invoice with all receipt data, marks the receipt as invoiced, and establishes a link between the two documents. Returns both the new invoice and updated receipt.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the issued receipt to convert to an invoice |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `invoiceSeriesId` | string | No | UUID of the invoice series to use (if different from receipt series) |
| `issueDate` | string | No | Override issue date for the new invoice (default: today, YYYY-MM-DD) |
| `dueDate` | string | No | Due date for the new invoice (YYYY-MM-DD) |

### `receipts_refund`

Issue a refund (counter-)receipt that mirrors the parent receipt with negative quantities and inverted payment amounts. The refund is auto-issued, linked back via `refundOf`, and inherits the parent receipt series. Parent must be issued and not itself a refund. Omit `lineSelections` for a full refund of the whole receipt; pass it to refund only specific lines (with possibly partial quantities). Multiple partial refunds against the same parent are allowed until the original quantities are exhausted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the parent issued receipt to refund |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `lineSelections` | array of `{ sourceLineId: string, quantity: string\|number }` | No | When provided, only the listed lines are refunded with the given (partial) quantities. When omitted, the entire receipt is refunded. |

### `receipts_pdf`

Download the PDF for a receipt (bon fiscal). Returns base64-encoded PDF binary data. The receipt must be in issued or invoiced status.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_restore`

Restore a cancelled receipt back to draft status. Only cancelled receipts can be restored. This reverses the cancellation and allows the receipt to be re-issued.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the cancelled receipt to restore |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_email`

Send a receipt (bon fiscal) to a customer via email with the PDF attached. Supports custom subject, body, CC, and BCC recipients. Recipients (to, cc, bcc) must be client emails registered on the company; other addresses are rejected with EMAIL_RECIPIENT_NOT_CLIENT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt to send |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `to` | string | Yes | Recipient email address |
| `subject` | string | No | Email subject (auto-generated if omitted) |
| `body` | string | No | Email body text (auto-generated if omitted) |
| `cc` | array | No | CC email addresses |
| `bcc` | array | No | BCC email addresses |

### `receipts_email_defaults`

Get pre-filled email content for a receipt including default recipient, subject, and body text with template variables already substituted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `receipts_email_history`

Get the email sending history for a receipt, including all sent emails with their status, timestamps, and recipient information.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the receipt |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Suppliers

### `suppliers_list`

List suppliers for the selected company grouped alphabetically. Suppliers are automatically created from incoming invoices via ANAF e-Factura synchronization. Supports search by name, CIF, VAT code, email or registration number.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 50, max: 200) |
| `search` | string | No | Words in any order, matched against name, CIF (with or without RO), VAT code, email and registration number |

### `suppliers_create`

Create a new supplier manually. Requires name, county, city, address, and registration number. If a supplier with the same CIF already exists, returns the existing supplier instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `name` | string | Yes | Supplier name |
| `cif` | string | No | Tax identification number (CIF) |
| `vatCode` | string | No | VAT code (e.g., RO12345678) |
| `isVatPayer` | boolean | No | Whether supplier is a VAT payer (default: false) |
| `registrationNumber` | string | Yes | Trade registry number (e.g., J40/123/2020) |
| `address` | string | Yes | Street address |
| `city` | string | Yes | City |
| `county` | string | Yes | County |
| `country` | string | No | Country code ISO 3166-1 alpha-2 (default: RO) |
| `postalCode` | string | No | Postal code |
| `email` | string | No | Email address |
| `phone` | string | No | Phone number |
| `bankName` | string | No | Bank name |
| `bankAccount` | string | No | Bank account (IBAN) |
| `notes` | string | No | Internal notes |

### `suppliers_get`

Get detailed information about a specific supplier including invoice history summary and the last 10 recent incoming invoices. Core data (name, CUI) comes from ANAF and is read-only.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the supplier to retrieve |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `suppliers_update`

Update editable fields of a supplier record. Core data (name, CUI) from ANAF cannot be modified. Only contact information, address details, banking details, and internal notes can be updated.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the supplier to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `email` | nullable string | No | Email address |
| `phone` | nullable string | No | Phone number |
| `address` | nullable string | No | Street address |
| `city` | nullable string | No | City |
| `county` | nullable string | No | County |
| `country` | string | No | Country code (ISO 3166-1 alpha-2, e.g., "RO") |
| `postalCode` | nullable string | No | Postal code |
| `bankName` | nullable string | No | Bank name |
| `bankAccount` | nullable string | No | Bank account (IBAN) |
| `notes` | nullable string | No | Internal notes about this supplier |

### `suppliers_delete`

Soft-delete a supplier record. The supplier is marked as deleted but not permanently removed. Existing incoming invoices from this supplier remain intact. If new invoices arrive from this supplier via ANAF sync, the supplier record will be restored automatically.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the supplier to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `suppliers_export_csv`

Export all suppliers for the active company as a CSV file. Returns base64-encoded UTF-8 CSV with BOM. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

### `suppliers_export_saga_xml`

Export all suppliers in SAGA accounting XML format. Returns base64-encoded XML file compatible with SAGA import. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

### `suppliers_bulk_delete`

Soft-delete multiple suppliers in a single request. Returns the count of deleted items and any errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `ids` | array | Yes | Array of supplier UUIDs to delete (1-100) |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Exchange Rates

### `exchange_rates_list`

Get current BNR (Banca Nationala a Romaniei) exchange rates. Rates are updated daily around 13:00 EET. Returns rates for all supported currencies expressed as: 1 foreign currency = X RON. On weekends and holidays, the last available rates are returned.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `date` | string | No | Tax date of an invoice (YYYY-MM-DD). Returns the rates that invoice uses: the last ones BNR published before that day. Without it, the latest rates. |

### `exchange_rates_convert`

Convert an amount between two currencies using current BNR exchange rates. For non-RON to non-RON conversions, cross-rates through RON are calculated. Result is rounded to 2 decimal places.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `from` | string | Yes | Source currency code (ISO 4217, e.g., EUR, USD, RON) |
| `to` | string | Yes | Target currency code (ISO 4217, e.g., RON, EUR, USD) |
| `amount` | number | Yes | Amount to convert |
| `date` | string | No | Specific date for exchange rate (YYYY-MM-DD, defaults to latest rates) |

---

## Email Templates

### `email_templates_list`

List all email templates configured for the selected company. Use the category parameter to filter by document type. If no templates exist for a category, a default template is automatically created.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `category` | string | No | Template category: "invoice" (default), "delivery_note", or "receipt" |

### `email_templates_create`

Create a new email template. Templates support dynamic variables that are replaced with actual data when emails are sent. Available variables depend on the category.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `name` | string | Yes | Template name for internal reference |
| `subject` | string | Yes | Email subject line (supports variables like [[invoice_number]]) |
| `body` | string | Yes | Email body content (supports variables and Markdown formatting) |
| `isDefault` | boolean | No | Set as default template (default: false). Only one template can be default per category |
| `category` | string | No | Template category: "invoice" (default), "delivery_note", or "receipt" |

### `email_templates_update`

Update an existing email template. All fields are optional but at least one must be provided. Setting isDefault to true will unset the current default template in the same category.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the email template to update |
| `companyId` | string | No | Company UUID (overrides configured default) |
| `name` | string | No | Template name for internal reference |
| `subject` | string | No | Email subject line (supports variables) |
| `body` | string | No | Email body content (supports variables and Markdown formatting) |
| `isDefault` | boolean | No | Set as default template. Only one template can be default per category |

### `email_templates_delete`

Permanently delete an email template. Cannot delete the last remaining template or the default template (set another as default first). Emails already sent using this template are not affected.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the email template to delete |
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## E-Invoicing (Multi-Country)

Unified e-invoicing tools supporting 5 EU countries: Romania (ANAF e-Factura), Germany (XRechnung), Italy (SDI), Poland (KSeF), and France (Factur-X). For ANAF-specific token management and sync, see [ANAF Integration](#anaf-integration).

### `einvoice_providers`

List all available e-invoicing providers. Returns provider identifiers, labels, and country codes.

*No parameters required.*

**Returns:** Array of providers with `value`, `label`, and `country` fields.

### `einvoice_submit`

Submit an invoice to an e-invoicing provider. Supports all EU providers: anaf (Romania e-Factura), xrechnung (Germany), sdi (Italy), ksef (Poland), facturx (France). For ANAF, uses the existing e-Factura submission flow. For other providers, generates country-specific XML and optionally submits via API if credentials are configured.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the invoice to submit |
| `provider` | enum(anaf, xrechnung, sdi, ksef, facturx) | Yes | E-invoicing provider |
| `companyId` | string | No | Company UUID (overrides configured default) |

**Provider details:**

| Provider | Country | Format | API |
|----------|---------|--------|-----|
| `anaf` | Romania | UBL 2.1 (CIUS-RO) | ANAF SPV (via existing e-Factura flow) |
| `xrechnung` | Germany | UBL 2.1 (XRechnung 3.0) | ZRE (optional, needs credentials) |
| `sdi` | Italy | FatturaPA XML | SDI (optional, needs cert or intermediary) |
| `ksef` | Poland | FA(2) XML | KSeF REST API (optional, needs auth token) |
| `facturx` | France | CII XML (Factur-X) | Chorus Pro (optional, B2G only) |

### `einvoice_submissions`

List all e-invoice submissions for a specific invoice. Shows submission history across all providers with status, external IDs, error messages, and metadata. Note: ANAF submissions are tracked separately via the existing e-Factura flow.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the invoice |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `einvoice_config_list`

List all e-invoice provider configurations for a company. Shows which providers are enabled and their settings.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

**Provider-specific config fields:**

| Provider | Config Fields |
|----------|--------------|
| `anaf` | Managed via ANAF tokens (see `anaf_tokens`) |
| `xrechnung` | `clientId`, `clientSecret` (for ZRE API) |
| `sdi` | `certPath`, `certPassword` (direct) or `apiEndpoint`, `apiKey` (intermediary) |
| `ksef` | `authToken`, `nip` |
| `facturx` | `clientId`, `clientSecret`, `siret` (for Chorus Pro) |

### `einvoice_config_save`

Create or update an e-invoice provider configuration for a company. Use this to enable a provider and set API credentials.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `provider` | enum(anaf, xrechnung, sdi, ksef, facturx) | Yes | E-invoicing provider to configure |
| `enabled` | boolean | No | Whether this provider is active (default: true) |
| `config` | object | No | Provider-specific configuration as JSON object |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `einvoice_config_delete`

Delete an e-invoice provider configuration for a company. Removes the provider settings and disables submissions. Existing submissions are not affected.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `provider` | enum(anaf, xrechnung, sdi, ksef, facturx) | Yes | E-invoicing provider to remove |
| `companyId` | string | No | Company UUID (overrides configured default) |

### `einvoice_config_test`

Test e-invoice provider connection with given credentials before saving. Validates that the credentials can authenticate with the provider's API. ANAF uses a separate OAuth flow and cannot be tested here.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `provider` | enum(xrechnung, sdi, ksef, facturx) | Yes | E-invoicing provider to test |
| `config` | object | Yes | Provider-specific credentials to test |
| `companyId` | string | No | Company UUID (overrides configured default) |

**Config fields per provider:**

| Provider | Required Config |
|----------|----------------|
| `xrechnung` | `{clientId, clientSecret}` |
| `sdi` | `{apiEndpoint, apiKey}` (intermediary) or `{certPassword}` (direct) |
| `ksef` | `{authToken, nip}` |
| `facturx` | `{clientId, clientSecret}` |

**Returns:** `{success: boolean, error: string|null}`

---

## ANAF Integration

### `anaf_status`

Check the current ANAF integration status for the authenticated user. Returns token count, overall validity, and per-token details including CIF, expiry, and validity for each saved ANAF token.

*No parameters required.*

### `anaf_tokens`

List all ANAF OAuth tokens of the authenticated user: id (UUID), label, expiresAt, isExpired, lastUsedAt, validatedCifs and exclusive. An exclusive token is bound to one company and used for it alone; the others are shared by the companies of the organization.

*No parameters required.*

### `anaf_create_token_link`

Create a link the certificate holder opens on their own device to authorize ANAF access (no Storno account needed there). Returns linkToken, linkUrl, companyId, exclusive and expiresAt. A link lasts 24 hours and a user may hold 5 active links, or the higher limit set on the organization. With exclusive=true the resulting token is bound to that company and used for it alone: the certificate must have SPV rights on its CIF, no other token of the organization is ever used for the company, and deleting the token revokes that one company. Without it, tokens are shared: any token of the organization can serve any of its companies (one certificate for all companies).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID the link is for. The token is validated against the CIF of this company. Required when exclusive is true. |
| `exclusive` | boolean | No | Bind the resulting token to the company and use it for that company only. Default false (shared tokens). |

### `anaf_token_link_result`

Result of a token link you created: expired, used, completed, the tokenId the link produced (null until the holder has authorized), the companyId it was created for and whether it is exclusive. Poll this after sending a link to learn exactly which token came out of it, also when several links are authorized at the same time.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `linkToken` | string | Yes | The linkToken returned by anaf_create_token_link |

### `anaf_delete_token`

Delete an ANAF OAuth token. A shared token stops serving every company that relied on it. An exclusive token (exclusive: true in anaf_tokens) revokes ANAF access for the one company it is bound to and nothing else. The token ID is the UUID from anaf_tokens or anaf_token_link_result.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | The ANAF token ID to delete (UUID from anaf_tokens) |

### `anaf_validate_cif`

Validate that an ANAF token has proper access to e-Factura for a specific CIF. Checks organization ownership, ANAF registry, and e-Factura access permissions. Returns validation result with any error messages.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | The ANAF token ID to validate (UUID from anaf_tokens) |
| `cif` | string | Yes | CIF of a company in your organization to check the token against |

### `anaf_sync_trigger`

Manually trigger e-Factura synchronization for all companies with valid ANAF tokens. Validates token availability and subscription plan rate limits, then dispatches an async sync job to fetch new invoices from ANAF SPV.

*No parameters required.*

### `anaf_sync_status`

Get the current e-Factura synchronization status and configuration. Returns whether sync is enabled, the last successful sync timestamp, token validity, and the sync frequency interval.

*No parameters required.*

### `anaf_sync_log`

Retrieve the recent e-Factura sync activity log showing the last 50 synced invoices. Each entry shows the invoice ID, company CIF, sync timestamp, and status (success, failed, or skipped).

*No parameters required.*

---

## e-Factura Messages

### `efactura_messages_list`

List e-Factura messages from the ANAF SPV platform with pagination and filtering. Messages include responses to uploaded invoices, notifications (accepted/rejected), errors, warnings, and informational messages. Useful for troubleshooting invoice upload issues.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20, max: 100) |
| `messageType` | enum(response, notification, error, warning, info) | No | Filter by message type |
| `status` | enum(ok, error, warning, pending) | No | Filter by message status |

### `efactura_messages_get`

Get full details of a specific e-Factura message including both parsed details and raw ANAF response data. Includes related invoice information when available. Useful for diagnosing specific invoice upload errors.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | UUID of the e-Factura message to retrieve |

---

## Dashboard

### `dashboard_stats`

Get comprehensive dashboard statistics for the selected company. Returns invoice counts (total, draft, issued, paid, overdue), revenue amounts (total revenue, VAT, paid, unpaid), monthly breakdown, top clients, top products, recent activity, and payment summary. Supports predefined periods (month, quarter, year) or custom date ranges.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `period` | enum(month, quarter, year) | No | Predefined time period for statistics |
| `from` | string | No | Custom start date (YYYY-MM-DD), used instead of period |
| `to` | string | No | Custom end date (YYYY-MM-DD), used instead of period |

---

## Members

### `members_list`

List all members of the organization with their roles, active status, and allowed company access. Only organization admins and owners can list members.

*No parameters required.*

### `members_update`

Update a member's role, active status, allowed company access, and custom permissions. Cannot change role to OWNER or modify the organization owner. Roles: ADMIN, ACCOUNTANT, EMPLOYEE. Pass permissions as an array of permission strings to set custom permissions, or null to reset to role defaults.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Member UUID to update |
| `role` | enum(ADMIN, ACCOUNTANT, EMPLOYEE) | No | New role for the member: ADMIN, ACCOUNTANT, or EMPLOYEE |
| `isActive` | boolean | No | Whether the member is active. Deactivated members cannot log in. |
| `allowedCompanies` | array | No | Array of company UUIDs the member is allowed to access |
| `permissions` | array\|null | No | Custom permissions array (e.g. `["company.view","invoice.create"]`). Pass `null` to reset to role defaults. |

### `members_delete`

Deactivate (soft-delete) a member from the organization. Preserves historical data but prevents login. Cannot deactivate yourself, the organization owner, or super admins.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Member UUID to deactivate |

### `members_permissions_reference`

Get the permissions reference: all available permissions grouped by category, and role default permissions for each role (owner, admin, accountant, employee). Useful for understanding which permissions exist before setting custom permissions on a member.

*No parameters required.*

---

## Invitations

### `invitations_list`

List all pending invitations for the organization. Only returns invitations that have not yet been accepted. Only organization admins and owners can view invitations.

*No parameters required.*

### `invitations_create`

Invite a new user to join the organization by email. An invitation email is sent automatically. Invitations expire after 7 days. Roles: ADMIN, ACCOUNTANT, EMPLOYEE (cannot invite as OWNER).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `email` | string | Yes | Email address of the user to invite |
| `role` | enum(ADMIN, ACCOUNTANT, EMPLOYEE) | Yes | Role to assign to the invited user: ADMIN, ACCOUNTANT, or EMPLOYEE |

### `invitations_delete`

Cancel a pending invitation. The invitation token is immediately invalidated and cannot be used. Cannot cancel invitations that have already been accepted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invitation UUID to cancel |

### `invitations_resend`

Resend the invitation email for a pending invitation. Does not extend the expiration date. If the invitation has expired, cancel it and create a new one instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Invitation UUID to resend |

---

## Notifications

### `notifications_list`

Retrieve a paginated list of notifications for the authenticated user. Notification types include: invoice_received, invoice_paid, sync_completed, sync_failed, token_expiring, token_expired, payment_overdue, invitation_received.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number for pagination (default: 1) |
| `limit` | number | No | Number of items per page (default: 20, max: 100) |

### `notifications_unread_count`

Get the count of unread notifications for the authenticated user. This lightweight endpoint is suitable for polling to update notification badges.

*No parameters required.*

### `notifications_read_all`

Mark all notifications as read for the authenticated user in a single operation. Resets the unread count to zero. This operation is idempotent.

*No parameters required.*

### `notifications_mark_read`

Mark a specific notification as read. This operation is idempotent — marking an already-read notification has no error. Decrements the unread count by one.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Notification UUID to mark as read |

### `notification_preferences_get`

Get the authenticated user's notification preferences for all event types. Returns per-event settings for email, in-app, push, and WhatsApp channels.

*No parameters required.*

### `notification_preferences_update`

Update notification preferences for specific event types. Event types include: invoice.validated, invoice.rejected, invoice.due_soon, invoice.due_today, invoice.overdue, sync.completed, sync.error, efactura.new_documents, token.expiring_soon, token.refresh_failed, token.missing, export_ready.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `preferences` | array | Yes | Array of preference objects with eventType, emailEnabled, inAppEnabled, pushEnabled, whatsappEnabled |

---

## Webhooks

### `webhooks_list`

List all webhook endpoints configured for the current company. Secrets are masked in the listing. Requires X-Company header (companyId param or STORNO_COMPANY_ID env var).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_get`

Retrieve the full configuration of a single webhook endpoint. The secret is always masked in this response — use webhooks_regenerate_secret to obtain a new full secret.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_create`

Register a new webhook endpoint for the current company. The response includes the full signing secret — store it securely immediately as it will be masked in all subsequent responses. URL must use HTTPS. Use ["*"] for events to subscribe to all event types.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `url` | string | Yes | HTTPS destination URL that will receive POST requests from Storno |
| `events` | array | Yes | Array of event type names to subscribe to (e.g. ["invoice.created", "invoice.validated"]). Use ["*"] to subscribe to all events. |
| `description` | string | No | Human-readable label for this webhook endpoint |
| `isActive` | boolean | No | Whether the webhook is active on creation (default: true) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_update`

Partially update an existing webhook endpoint. Only provided fields are changed. Providing events replaces the entire subscription list — send the complete desired set each time. URL must use HTTPS.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID to update |
| `url` | string | No | New HTTPS destination URL |
| `events` | array | No | Replacement list of event type names (replaces entire list, not additive). Use ["*"] for all events. |
| `description` | string | No | Updated human-readable label for this webhook endpoint |
| `isActive` | boolean | No | Enable (true) or pause (false) deliveries for this webhook |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_delete`

Permanently delete a webhook endpoint and all its delivery history. This is a hard delete with no recovery. To pause deliveries temporarily, use webhooks_update with isActive: false instead.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID to permanently delete |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_events`

List all available webhook event types that can be subscribed to, including their descriptions and categories (invoices, payments, clients, sync, proforma). Use this to discover valid event names for webhook configuration.

*No parameters required.*

### `webhooks_deliveries`

Retrieve a paginated list of delivery attempts for a webhook endpoint. Can filter by status (success/failed), event type, and date range. Use webhooks_delivery_detail to inspect full request/response payloads.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID |
| `page` | number | No | Page number for pagination (default: 1) |
| `limit` | number | No | Number of items per page (default: 20, max: 100) |
| `status` | enum(success, failed) | No | Filter by delivery status: success or failed |
| `eventType` | string | No | Filter by event type name (e.g. invoice.validated) |
| `dateFrom` | string | No | Start date filter on the issue date, ISO 8601 (YYYY-MM-DD) |
| `dateTo` | string | No | End date filter on the issue date, ISO 8601 (YYYY-MM-DD) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_delivery_detail`

Retrieve the complete details of a single webhook delivery attempt, including the full request payload, request headers (with signature), and the full response received. Use this to debug failed deliveries.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID |
| `deliveryUuid` | string | Yes | Delivery attempt UUID |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_regenerate_secret`

Issue a new HMAC-SHA256 signing secret for a webhook endpoint, immediately invalidating the previous one. The new secret is returned in full only in this response — store it securely. Update your endpoint verification logic before calling this in production.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID to regenerate the secret for |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `webhooks_test`

Send a synchronous test delivery to a webhook endpoint and return the outcome immediately. Uses a synthetic webhook.test event payload. The webhook must be active. The delivery is recorded in delivery history.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | Webhook endpoint UUID to send the test delivery to |
| `eventType` | string | No | Override the test event type name (default: webhook.test) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

---

## API Keys

### `api_keys_list`

List all API tokens for the authenticated user within the current organization. Returns both active and revoked tokens sorted by creation date, newest first. The raw token value is never included — only the tokenPrefix for identification.

*No parameters required.*

### `api_keys_scopes`

List all permission scopes available to the current user, grouped by category. Only scopes the user already holds are returned — useful for inspecting what permissions a token can be granted.

*No parameters required.*

---

## OAuth2 Apps

### `oauth2_clients_list`

List all registered OAuth2 applications for the current organization. Returns app name, client ID, client type, scopes, status, and creation date.

*No parameters required.*

### `oauth2_clients_get`

Get details of a specific OAuth2 application by its UUID.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | OAuth2 app UUID |

### `oauth2_clients_create`

Register a new OAuth2 application (third-party integration). Returns the client secret once for confidential clients — store it securely. Cannot be called via API key or OAuth2 token; requires a browser session JWT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `name` | string | Yes | Human-readable name for the app |
| `clientType` | string | No | `confidential` (default, server-side) or `public` (SPA/mobile) |
| `redirectUris` | string[] | Yes | Allowed OAuth2 callback URLs |
| `scopes` | string[] | Yes | Permission scopes the app can request (must be subset of your permissions) |
| `description` | string | No | Optional description of the app |
| `websiteUrl` | string | No | App website URL |
| `logoUrl` | string | No | App logo URL |

### `oauth2_clients_update`

Update an existing OAuth2 application. Only provided fields are changed. Cannot be called via API key or OAuth2 token.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | OAuth2 app UUID |
| `name` | string | No | New name |
| `description` | string | No | New description |
| `redirectUris` | string[] | No | New redirect URIs |
| `scopes` | string[] | No | New scopes |
| `isActive` | boolean | No | Enable/disable the app |
| `websiteUrl` | string | No | New website URL |
| `logoUrl` | string | No | New logo URL |

### `oauth2_clients_revoke`

Revoke an OAuth2 application and all its associated access and refresh tokens. This action is irreversible. Cannot be called via API key or OAuth2 token.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | OAuth2 app UUID |

### `oauth2_clients_rotate_secret`

Rotate the client secret of a confidential OAuth2 application. Returns the new secret once — store it securely. The old secret is immediately invalidated. Cannot be called via API key or OAuth2 token.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `uuid` | string | Yes | OAuth2 app UUID |

### `oauth2_clients_scopes`

List all available permission scopes that can be granted to OAuth2 applications, grouped by category. Only returns scopes the authenticated user holds.

*No parameters required.*

---

## Reports

### `reports_vat`

VAT (TVA) summary of a period: issued (collected) and received (deductible) invoices totalled and broken down by VAT rate, net VAT and invoice counts, in the invoice currencies (`currencies` lists them). Period: `year`+`month` (default: current month), `year`+`quarter`, `year`+`period=year` (whole year) or `from`+`to`. The response carries `period`, `from`, `to` and the `filters` applied. The rate rows are the company's configured rates legal in the period plus every rate the documents use, so a rate with no documents shows as zero. `availableVatRates` lists those rates, highest first and unaffected by the `vatRate` filter, for picking a `vatRate`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `year` | number | No | Report year (default: current year) |
| `month` | number | No | Report month (1–12); the default period when no quarter / period / range is given |
| `quarter` | number | No | Quarter (1–4) instead of a month |
| `period` | string | No | `year` for the whole year |
| `from` | string | No | Range start, YYYY-MM-DD (with `to`) |
| `to` | string | No | Range end, YYYY-MM-DD (with `from`) |
| `direction` | string | No | `outgoing` or `incoming` only |
| `clientId` | string | No | Only invoices of this client (UUID) |
| `supplierId` | string | No | Only invoices of this supplier (UUID) |
| `currency` | string | No | Only invoices in this currency (ISO code) |
| `vatRate` | number | No | Only the lines at this VAT rate; totals are then summed from those lines |
| `documentType` | string | No | `invoice` or `credit_note` only |
| `finalOnly` | boolean | No | Default `true`: drafts, rejected and converted documents stay out. `false` includes them. Cancelled ones never count |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `reports_vat_oss`

Quarterly OSS (One Stop Shop, EU special scheme) view of the VAT: VAT charged to consumers in other EU member states, grouped by state of consumption, rate and invoice currency, converted to EUR at the ECB rate of the last day of the quarter (the D398 rule). Returns the payment due date (end of the month after the quarter), the unique reference `RO/<vatCode>/Q<n>.<year>` and the ANAF OSS account. EUR amounts are null while the quarter is still running (no ECB rate yet).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `year` | number | Yes | Report year (e.g. 2026) |
| `quarter` | number | Yes | Quarter (1–4) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `reports_sales_analysis`

Generate a sales analysis report for a date range. Returns KPI summary (annual total, invoiced, collected, outstanding), monthly revenue trends, recent invoices, top clients, and top products. `kpiSummary.periodCollected` is the money received in the range: every payment dated in the range on an issued invoice, partial ones included, whatever the invoice issue date. Its `count` is the invoices paid and `paymentCount` the payments. Requires X-Company header (companyId param or STORNO_COMPANY_ID env var).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `dateFrom` | string | Yes | Start date in YYYY-MM-DD format (e.g. 2026-01-01) |
| `dateTo` | string | Yes | End date in YYYY-MM-DD format (e.g. 2026-02-26) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `balance_analysis`

Get balance analysis (Analiza Balante) for a year. Returns the standard indicator bag (revenue, expenses, profit, turnover, salaries, etc.), monthly evolution, top expenses, year-over-year comparison, plus 8 grouped financial-ratio sections: `balanceSheet` (raw figures), `liquidity` (current/quick/cash ratio + working capital + NFR + net cash), `solvency` (debt-to-equity, financial autonomy, debt ratio, general solvency, interest coverage), `profitabilityRatios` (gross/operating/EBITDA/net margins, ROA/ROE/ROCE, EBIT, EBITDA), `efficiency` (asset/fixed-asset/inventory turnover, DSO/DPO/CCC), `fiscal` (VAT payable, salary debts, state-budget debts, micro-enterprise EUR threshold, VAT RON threshold), `cashflow` (cash runway in months, burn rate, break-even, contribution rate, operating leverage), `aging` (receivables aging 0-30/31-60/61-90/90+ + IFRS 9 simplified provision), `concentration` (top 5/10 client revenue share, top clients list), `profitTaxEstimate` (information only, from invoices alone: per quarter and year to date, revenue from issued invoices and expenses from received invoices in RON — invoice rate, else BNR monthly average — gross profit, 16 % profit tax and the 1 % / 3 % micro tax for comparison; salaries, payment fees and non-invoiced costs are missing, so the real tax is lower; with `tips[]` — sponsorship headroom, reinvested-profit lever for the running quarter, missing-expenses warning, dividends after taxes, employee benefits, R&D, advance payments). Each ratio carries `status`: `normal | warning | critical | na`. Trial-balance sections show `hasData=false` until balances are uploaded; `aging`, `concentration` and `profitTaxEstimate` come from invoice data. Requires X-Company header.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `year` | number | Yes | Analysis year (e.g. 2025) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `balance_upload`

Upload a trial balance (balanță de verificare) for a company: one PDF with selectable text, up to 10 MB, as exported by the accounting program. Scans and spreadsheets are refused.

- The year and the month are read from the document. When the document prints a tax id, it must be the one of the company.
- The call returns as soon as the file is stored, normally with status `pending`. The accounts are parsed in the background: call `balance_list` until the status is `completed` or `failed`, then `balance_rows`.
- A month that already has a balance is replaced without a warning. The old balance and its rows are deleted before the new file is parsed, so a file that later fails parsing leaves that month with a `failed` balance.
- The exact same file uploaded twice is refused with `DUPLICATE_FILE`.
- Needs the `report.view` permission (403 otherwise) and a plan with reports (402, `PLAN_LIMIT`).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `filePath` | string | Local only | Absolute path of the PDF on the computer the connector runs on. Leave it out on the hosted connector to get an upload link |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

**Result:** the API answer, one entry per file in `results[]`, followed by a line per file that says what to do next.

| Field | When | Meaning |
|-------|------|---------|
| `filename` | always | Name of the uploaded file |
| `success` | always | `true` when the balance was stored |
| `id`, `year`, `month`, `status`, `totalAccounts` | success | The stored balance. `totalAccounts` is `null` until parsing ends |
| `error`, `code` | refusal | `INVALID_TYPE`, `FILE_TOO_LARGE`, `DUPLICATE_FILE`, `PARSE_ERROR`, `CUI_MISMATCH`, `NO_YEAR`, `NO_MONTH` |

**Example (connector on the user's computer):**

```json
{ "filePath": "/Users/ana/Documents/balanta-2026-10.pdf", "companyId": "11111111-1111-4111-8111-111111111111" }
```

```json
{
  "results": [
    {
      "filename": "balanta-2026-10.pdf",
      "success": true,
      "id": "22222222-2222-4222-8222-222222222222",
      "year": 2026,
      "month": 10,
      "status": "pending",
      "totalAccounts": null
    }
  ]
}
```

**Example (hosted connector, `https://mcp.storno.ro/mcp`):** call the tool without `filePath`. Nothing is uploaded yet; the answer carries a link.

```json
{
  "uploadUrl": "https://mcp.storno.ro/upload/<ticket>",
  "expiresInMinutes": 10,
  "accepts": "PDF, up to 10 MB"
}
```

The user opens `uploadUrl` in a browser and chooses the PDF. A client with a shell on the user's computer can post it instead: `curl -F "file=@/absolute/path/balanta.pdf" "<uploadUrl>"`. The link takes one successful upload and expires after 10 minutes. See [Files on the hosted connector](README.md#files-on-the-hosted-connector).

### `balance_list`

List uploaded trial balances (Balante de verificare) for a year. Shows upload status (pending/processing/completed/failed), month, account count, and source software for each uploaded balance.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `year` | number | Yes | Year to list balances for (e.g. 2025) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `balance_rows`

Get the parsed account rows for a trial balance. Returns all account codes, names, and 10 numeric columns (initial/previous/current/total/final debit & credit). Useful for verifying PDF parsing results.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Trial balance UUID |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `balance_reprocess`

Reprocess a trial balance PDF. Re-parses the PDF file and updates the account rows. Useful after parser improvements.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Trial balance UUID to reprocess |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `balance_delete`

Delete an uploaded trial balance by ID. This soft-deletes the balance and its parsed account rows.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Trial balance UUID to delete |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

---

## Exports

### `exports_download`

Download a generated export file (ZIP archive). Export files are single-use and auto-deleted after download. The filename is typically provided by the endpoint that generated the export (e.g. POST /api/v1/invoices/export). Common formats: invoices-export-YYYY-MM.zip, vat-report-YYYY-MM.zip, clients-export-YYYY-MM-DD.zip. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `filename` | string | Yes | Export filename to download (e.g. "invoices-export-2026-02.zip"). Obtained from the export generation endpoint response. |

---

## Admin

Every admin tool needs a super admin account. The list tools clamp `limit` to 20.

### `admin_organizations`

List organizations across the platform with filters and sorting. Needs a super admin account. Use it to find a customer, to list trials or suspended organizations, or to see who is past due. Each row has the plan and effective plan, member and company counts, owner email, invoices used this month against the limit, subscription status, trial end, dunning date and whether a licence key exists.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 10, max: 20, larger values are clamped) |
| `search` | string | No | Partial match on organization name or slug |
| `plan` | string | No | Stored plan, for example freemium, starter, professional or business |
| `status` | string | No | Stripe subscription status: active, trialing, past_due, unpaid, canceled and so on. Use "none" for organizations that never had a subscription |
| `active` | boolean | No | true for active organizations, false for suspended ones |
| `trial` | enum(active, expired) | No | active: local trial still running. expired: trial end date is in the past |
| `sort` | enum(createdAt, name) | No | Sort field (default: createdAt) |
| `order` | enum(asc, desc) | No | Sort direction (default: desc) |

### `admin_organization_get`

Get the full support file of one organization. Needs a super admin account. Use it before changing a plan or answering a billing question. Returns plan and effective plan, limits, usage percentages, Stripe ids, subscription status and billing interval, dunning state, licence keys without the key itself, members and companies. The email object has the daily limit, its override and ceiling, emails sent in the last 24 hours, the paused state and the bounce and complaint counts.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `organizationId` | string | Yes | Organization UUID |

### `admin_organization_update`

Change the stored plan, the suspended state, the trial end, the daily email limit or the email pause of one organization. Needs a super admin account. The change is local to Storno: it does not call Stripe, and a later Stripe sync can overwrite the plan of an organization that has a subscription. Check the warnings in the answer: stripe_managed means Stripe owns the plan, plan_not_effective means the stored plan is not granted by the subscription state so it has no effect. The change is audit-logged. Fields you leave out are not changed.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `organizationId` | string | Yes | Organization UUID |
| `plan` | enum(freemium, starter, professional, business) | No | New stored plan. freemium is the no-paid-plan value |
| `isActive` | boolean | No | false suspends the organization, true reactivates it |
| `trialEndsAt` | string \| null | No | Trial end as YYYY-MM-DD (runs to the end of that day) or an ISO 8601 date-time with offset, at most one year ahead. null clears the trial |
| `emailDailyLimit` | number \| null | No | Document emails the organization may send per rolling 24 hours. null returns to the plan default. Through the platform sender the cap never exceeds 5000; with its own SMTP server it can be up to 500000. A value above the ceiling is refused with code EMAIL_OWN_SENDER_REQUIRED and the ceiling |
| `emailSendingPaused` | boolean | No | true pauses the document emails of the organization. false resumes them and restarts the bounce count |

### `admin_stats`

Get platform-wide statistics including user counts, organization metrics, company sync status, invoice totals, and system info. Needs a super admin account. Results are typically cached for 5 minutes.

*No parameters required.*

### `admin_users`

List users across the platform with filters and sorting. Needs a super admin account. Use it to find an account by name or email, to list unverified or inactive users, or to list the super admins. Each row has the account fields, last login and the organizations the user belongs to with plan and role.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 10, max: 20, larger values are clamped) |
| `search` | string | No | Partial match on email, first name or last name |
| `active` | boolean | No | true for active accounts, false for deactivated ones |
| `verified` | boolean | No | true for accounts with a verified email, false for unverified ones |
| `role` | enum(super_admin) | No | super_admin lists only platform super admins |
| `sort` | enum(createdAt, lastConnectedAt, email) | No | Sort field (default: createdAt) |
| `order` | enum(asc, desc) | No | Sort direction (default: desc) |

### `admin_user_get`

Get the full file of one user. Needs a super admin account. Use it to debug a login problem or a compromised account. Returns memberships and companies, sign-in methods, 2FA and passkey state, devices, API tokens, OAuth apps, ANAF tokens, the count of active refresh tokens, the last 20 logins and the last 20 audit rows, and passwordLocked (true when the user cannot change or reset their own password). It never returns secrets or token values.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `userId` | string | Yes | User UUID |

### `admin_user_reset_2fa`

Remove the authenticator app (TOTP) and the backup codes of a user who is locked out. Needs a super admin account. Passkeys are kept unless passkeys is true. The password and the sessions already open are not touched. Refused for another super admin. The user can sign in with the password alone afterwards and set up 2FA again. Audit-logged.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `userId` | string | Yes | User UUID |
| `passkeys` | boolean | No | true also deletes every passkey of the user. Default false |

### `admin_user_revoke_sessions`

Sign a user out everywhere: deletes all of their refresh tokens and raises their session version, so access tokens (JWT) already issued are refused at once. Needs a super admin account. Only a token issued before session versions existed can live until it expires, up to one hour, and the answer says when that is. API tokens and the password are not touched. Refused for another super admin. Audit-logged.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `userId` | string | Yes | User UUID |

### `admin_user_revoke_api_token`

Revoke one API token of a user, for example a leaked one. Needs a super admin account. Take the token id from admin_user_get, field apiTokens. Revoking is permanent and has the same effect as the owner deleting the token. A token that is already revoked answers with alreadyRevoked true. Refused for another super admin. Audit-logged.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `userId` | string | Yes | UUID of the user who owns the token |
| `tokenId` | string | Yes | API token UUID, from admin_user_get |

### `admin_user_send_password_reset`

Email a password reset link to a user. Needs a super admin account. The link is valid for 2 hours and replaces any earlier unused link. It does not change the password and does not end open sessions, use admin_user_revoke_sessions for that. Answers 409 for an inactive or deleted user, and 409 with code PASSWORD_LOCKED for a user whose password is locked (passwordLocked is true in admin_user_get), and 403 for another super admin. Audit-logged.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `userId` | string | Yes | User UUID |

### `admin_audit_logs`

List platform audit log entries (create/update/delete/impersonate actions on invoices, clients, companies, users...). Needs a super admin account. Supports excluding known users (e.g. the admin's own account) and system actors so real customer activity stands out.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 25, max: 100) |
| `search` | string | No | Partial match on entity type, entity id or user email |
| `action` | enum(create, update, delete, impersonate) | No | Filter by action |
| `entityType` | string | No | Filter by entity short name, e.g. Invoice, Client, Company, User |
| `exclude` | string | No | Comma-separated user emails to hide, plus the keyword "system" to hide rows without a user (workers, webhooks, CLI). Example: "contact@example.com,system" |

### `admin_activity`

Per-user platform activity over the last N days, aggregated from the audit log: actions, active days, invoices created, invoices issued, last activity, organizations. Needs a super admin account. Use to find who uses the platform regularly and who issues invoices continuously; sorted by invoices issued, then invoices created and active days.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `days` | number | No | Window in days (default: 30, max: 365) |
| `limit` | number | No | Max users returned (default: 25, max: 100) |
| `exclude` | string | No | Comma-separated user emails to leave out, e.g. the admin's own account |

### `admin_version_overrides`

List the per-platform version-gate overrides for the mobile app. Needs a super admin account. Returns one entry per supported platform (ios/android/huawei) with the deploy-time YAML defaults, the live DB override (if any), and the merged effective values that drive /api/v1/version. Use admin_version_override_update to flip the kill switch.

*No parameters required.*

### `admin_version_override_update`

Set or clear per-field version-gate overrides for one mobile platform. Needs a super admin account. Each override field is independent — set a string to override, set null to clear, omit to leave as-is. Audit-logged. Bumping `minOverride` to a value above the live install ratchets the in-app blocker on instantly without a redeploy.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `platform` | enum(ios, android, huawei) | Yes | Mobile platform to override. |
| `minOverride` | string \| null | No | Lowest supported semver, e.g. "1.4.5". null clears, omit to leave as-is. |
| `latestOverride` | string \| null | No | Latest published semver. Bumping this promotes clients to the recommended-update prompt. |
| `storeUrlOverride` | string \| null | No | Override the deep link the Update button opens (rare — only when a store URL changes mid-incident). |
| `releaseNotesUrlOverride` | string \| null | No | Optional "what's new" URL shown next to the Update button. |
| `messageOverride` | object \| null | No | Locale-keyed message shown under the prompt, e.g. {"ro": "Critical security update.", "en": "Critical security update."}. {} or null clears. |
| `notify` | boolean | No | When true, fan out an in-app notification + push to every active user on the platform whose last reported version is below the new effective min/latest. Default off — pass true for ratchets, leave false for silent corrections. |

### `admin_email_log`

List lifecycle email log entries with filtering and pagination. Needs a super admin account. Returns sent/skipped/failed lifecycle emails across all categories (re_engagement, trial_ended, feature_drip, account_without_login, first_company_created, first_invoice_created, dunning, trial_expiration). Use to audit delivery, debug suppressions, or check drip cadence.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 25, max: 100) |
| `category` | string | No | Filter by email category, e.g. re_engagement, trial_ended, feature_drip |
| `recipientEmail` | string | No | Filter by recipient email (partial match) |
| `userId` | string | No | Filter by sender/associated user UUID |
| `organizationId` | string | No | Filter by organization UUID. Matches document emails of its companies and lifecycle emails sent to its members |
| `status` | enum(queued, sent, failed, delivered, bounced) | No | Filter by delivery status |
| `dateFrom` | string | No | Filter entries sent on or after this ISO 8601 date, e.g. 2026-05-01 |
| `dateTo` | string | No | Filter entries sent on or before this ISO 8601 date, e.g. 2026-05-31 |

### `admin_email_suppressions`

List the email addresses the platform no longer sends document emails to, because an earlier email bounced for good or an administrator added them. Needs a super admin account. Each row has id, email, reason (hard_bounce or manual), detail, emailLogId and createdAt, plus total, page and limit.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (max: 100) |
| `search` | string | No | Search by email address |

### `admin_email_suppression_add`

Stop sending document emails to one address. Needs a super admin account. Returns the new row with reason manual, or the existing row when the address is already listed.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `email` | string | Yes | Email address to suppress |
| `detail` | string | No | Note on why the address is suppressed |

### `admin_email_suppression_remove`

Remove one address from the suppression list so document emails can be sent to it again. Needs a super admin account. Take the id from admin_email_suppressions.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Suppression row UUID |

### `admin_health_summary`

Platform health in one call: counts of broken ANAF tokens, stale syncs, SPV errors, rejected invoices, failed e-Transport and declarations, the failed and pending message queue, and failed webhooks, imports, backups and push sends. Needs a super admin account. Use it first when asked whether anything is broken, then go to admin_health_anaf, admin_health_queue or admin_health_failures for the rows. Also returns the time windows the counts use.

*No parameters required.*

### `admin_health_anaf`

List companies that have an ANAF problem, worst first: token expired, expiring or missing, sync stale, SPV access error, rejected invoices, failed e-Transport or failed declarations. Needs a super admin account. Use it to find which customers to contact. Each row has the company, organization and owner email, the problem list, token and sync state and the latest error per kind. Filter to one problem with the problem parameter.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 10, max: 20, larger values are clamped) |
| `days` | number | No | Window for counting failed documents (default: 30, max: 365) |
| `problem` | enum(token, sync, spv, invoices, etransport, declarations) | No | Only companies with this problem |
| `search` | string | No | Partial match on company name or CUI |

### `admin_health_anaf_company`

Get the ANAF health of one company in detail. Needs a super admin account. Use it after admin_health_anaf to see why a company is listed. Returns every token that could serve the company with its state and whether it is validated for the CUI, plus up to 20 failing invoices, e-Invoice submissions, e-Transport delivery notes and declarations with the full error text.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | Yes | Company UUID |
| `days` | number | No | Window for failing documents (default: 30, max: 365) |

### `admin_health_queue`

Inspect the failed message queue. Needs a super admin account. Use it when background work seems stuck. Returns the failed and pending counts, the async transport kind, the 50 latest failed messages with class, error and retry count, and a count of failed messages per class. It only reads: it does not retry or delete anything.

*No parameters required.*

### `admin_health_failures`

List failed background jobs of one kind across all customers, newest first: webhook deliveries, imports, backups or push notifications. Needs a super admin account. Use it after admin_health_summary shows a count above zero. Each row has the error, the organization, company and user, and details of the kind.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `kind` | enum(webhook, import, backup, push) | Yes | Which kind of failure to list |
| `days` | number | No | Window in days (default: 7, max: 365) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 10, max: 20, larger values are clamped) |

### `admin_revenue`

Get the revenue view: MRR and ARR in bani (RON cents), subscriptions by billing interval, revenue by plan, trialing subscriptions and their pipeline, past due and canceling counts, organizations at risk, plan distribution and the latest subscriptions. Needs a super admin account. MRR counts only active subscriptions; check mrrEstimatedCount for how many amounts are an estimate.

*No parameters required.*

### `admin_metrics`

Get SaaS metrics: MRR, ARR, churn rate, trial conversion rate, subscriptions by plan, trials expiring this week and platform totals. Needs a super admin account. The revenue figures are the same as in admin_revenue. Amounts are in bani (RON cents).

*No parameters required.*

### `admin_telemetry_instances`

List the self-hosted instances that report anonymous daily telemetry to the platform. Needs a super admin account. Returns a summary (total, established, verified, new, active in the last 7 and 30 days, instances per version and per edition), one row per instance (random instance id, edition, version, PHP version, first and last seen, verified flag, days reported, established flag, organization, user, company and invoice-this-month counts) and the usage events of the last 30 days. Established means reported on at least 3 different days in the last 90; new is total minus established. The active counts, the version and edition breakdowns and the events count established instances only. Verified means a licensed install whose report signature checked out; numbers from unverified instances are indicative. An empty list is normal right after the first release that reports.

*No parameters required.*

### `admin_api_usage`

See which API routes are used and how the traffic splits. Needs a super admin account. Returns totals (hits, 4xx and 5xx answers, denied 401 and 403, throttled 429, average milliseconds, distinct API keys, OAuth clients, users and anonymous IPs), a split per channel (web, mobile, api_key, oauth, anonymous), the status code counts, a zero-filled series (hourly up to 72 hours, daily above) and the busiest routes with share, errors, throttled count and average time. The route _unmatched groups requests that matched no route. Counters are kept per UTC hour for 90 days. Use admin_api_usage_actors to see who is calling.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `hours` | number | No | Window in hours (default: 24, max: 2160 which is 90 days) |
| `channel` | enum(web, mobile, api_key, oauth, anonymous) | No | Only count traffic of this channel |
| `routes` | number | No | How many routes to return (default: 50, max: 500) |

### `admin_api_usage_actors`

See who calls the API and who looks abusive. Needs a super admin account. A caller is an API key, an OAuth client, a signed-in user or the IP address of an unauthenticated request. Each row has request count, 4xx and 5xx counts, denied (401 and 403), throttled (429), average milliseconds, peak requests in one hour, last seen time and IP, label, owner user and organization, and whether the credential is revoked. The flags are rate_limited (at least one 429), auth_failures (20 or more 401 or 403 answers in the window), error_rate (at least 50 requests and half or more answered 4xx or 5xx) and high_volume (3000 or more requests in one hour). Flagged callers come first, then by request count. The label is null when the key, client or account was deleted since. The answer also returns the thresholds. Use the type and id of any row with admin_api_usage_actor to see its routes.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `hours` | number | No | Window in hours (default: 24, max: 2160 which is 90 days) |
| `type` | enum(api_key, oauth, user, ip) | No | Only list callers of this type |
| `flagged` | boolean | No | true returns only callers with at least one flag |
| `limit` | number | No | Callers to return (default: 50, max: 200) |

### `admin_api_usage_credential`

See what one API key or OAuth client calls. Needs a super admin account. Use it after admin_api_usage_actors flags a credential. Returns the actor row (counts, flags, label, owner, revoked state), the request series for the window and the routes that credential called with hits, errors, throttled count and average time.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | UUID of the API key or OAuth client, the id of an api_key or oauth row from admin_api_usage_actors |
| `hours` | number | No | Window in hours (default: 24, max: 2160 which is 90 days) |

### `admin_api_usage_actor`

See which routes one caller used. Needs a super admin account. The caller is any row from admin_api_usage_actors: an API key, an OAuth client, a signed-in user or the IP address of an unauthenticated request. Returns the actor row (counts, flags, label, owner, revoked state), the request series for the window and the routes that caller used with hits, errors, throttled count and average time. Routes of users and IP addresses are counted from version 2.7.99 on, so for older hours their route list is shorter than their request count.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `type` | enum(api_key, oauth, user, ip) | Yes | Caller type, the type of the row from admin_api_usage_actors |
| `id` | string | Yes | The id of the row from admin_api_usage_actors: a UUID for api_key, oauth and user, the IP address for ip |
| `hours` | number | No | Window in hours (default: 24, max: 2160 which is 90 days) |

---

## Licensing

### `licensing_create_key`

Generate a new license key for a self-hosted Storno instance. Only the organization owner can create license keys. The full 64-character license key is returned ONLY ONCE — store it immediately. Each self-hosted instance should use its own key.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `instanceName` | string | No | Human-readable name for the self-hosted instance (e.g. "Production", "Staging") |

### `licensing_list_keys`

List all license keys issued for the current organization. Keys are returned with masked values (first and last 8 characters shown). Includes active and revoked keys with lastValidatedAt timestamps to verify self-hosted instances are running. Only the organization owner can list keys.

*No parameters required.*

### `licensing_revoke_key`

Revoke (deactivate) a license key. The associated self-hosted instance will fall back to the Free plan on its next validation cycle (within 24 hours). Revocation is a soft delete — the key record is kept with active: false. Revoked keys cannot be reactivated; generate a new key instead. Only the organization owner can revoke keys.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | UUID of the license key to revoke |

### `licensing_key_jwt`

Sign a JWT for an active license key, for a self-hosted instance that checks its license offline. The JWT carries the organization plan and features at signing time and expires one year later. Each call signs a new one; sign again after a plan change or before `expiresAt`. Returns `jwt`, `expiresAt` and `plan`. Fails for a revoked key or when the server has no signing key configured. Only the organization owner can call it.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | UUID of the license key |

### `licensing_validate`

Validate a self-hosted license key and retrieve the current plan, features, and subscription details. This endpoint does NOT require authentication — the license key itself is the credential. Returns plan features, organization name, billing period end, and trial info if applicable. Used by self-hosted instances every 24 hours.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `licenseKey` | string | Yes | 64-character hex license key issued for the self-hosted instance |
| `instanceName` | string | No | Human-readable name for this self-hosted instance (stored for identification) |
| `instanceUrl` | string | No | Public URL of the self-hosted instance (stored for identification in the dashboard) |

---

## PDF Template Config

### `pdf_template_config_get`

Get the active company's PDF template configuration (template design, brand color, font, display toggles, default notes/payment terms, and per-label overrides).

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

### `pdf_template_config_update`

Update the active company's PDF template configuration. Only the provided fields are changed.

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |
| `templateSlug` | string | No | Template design slug (`classic`, `modern`, `minimal`, `bold`) |
| `primaryColor` | string | No | Primary brand color in hex format (e.g., `#2563eb`) |
| `fontFamily` | string | No | CSS font family for the PDF (e.g., `DejaVu Sans`) |
| `showLogo` | boolean | No | Show company logo on PDFs (default: true) |
| `showBankInfo` | boolean | No | Show bank account information on PDFs (default: true) |
| `showVatInRon` | boolean | No | Show the VAT amount converted to RON on foreign-currency invoices (default: true). Legally required (Cod Fiscal art. 319 (20) j) for RON VAT payers issuing in foreign currency. |
| `footerText` | string | No | Custom footer text displayed at the bottom of PDFs |
| `customCss` | string | No | Custom CSS styles injected into the PDF template |

### `pdf_template_config_templates`

List all available PDF template designs with their slugs, names, descriptions, and default colors.

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

### `pdf_template_config_preview`

Generate an HTML preview of a PDF template with sample invoice data, applying the supplied (unsaved) configuration overrides.

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides configured default) |

---

## Company Registry

### `company_registry_search`

Search the Romanian company registry (ONRC) by company name. Returns matching companies with CUI, name, and registration details. Useful for finding a company before creating a client.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `q` | string | Yes | Search query (company name, minimum 2 characters) |
| `limit` | number | No | Maximum results to return (default: 10) |

### `company_registry_cities`

Get a list of cities for a given Romanian county. Optionally filter by city name. Useful for address auto-complete.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `county` | string | Yes | County code or name (e.g., "B" for Bucharest, "CJ" for Cluj) |
| `q` | string | No | Optional search query to filter cities |

---

## System

### `system_health`

Check the Storno API system health status. Returns database, queue, storage, and service diagnostics when authenticated.

*No parameters required.*

### `system_version`

Get the Storno API version information including release date, minimum requirements, and changelog URL.

*No parameters required.*

---

## Public Tools

Endpoints that work without an account or token. Nothing is stored server-side; requests are rate limited per IP (30/hour in production).

### `anaf_nomenclator_judete` / `anaf_nomenclator_localitati` / `anaf_nomenclator_strazi`

ANAF address nomenclators (county, locality, street codes and fiscal offices) required by declaration XSDs, served from Storno's local mirror. Public, no account, 600 requests/minute per IP.

| Tool | Parameters | Returns |
|---|---|---|
| `anaf_nomenclator_judete` | none | counties with `code`, `name`, fiscal offices |
| `anaf_nomenclator_localitati` | `judet`, optional `q` | localities with `code`, `name`, `siruta`, `codPrimarie` |
| `anaf_nomenclator_strazi` | `judet`, `localitate`, optional `q`, `limit` | streets with `code`, `name` (word-prefix, diacritics-insensitive search) |

### `dosare_list` / `dosare_actions` / `dosare_stats` / `dosare_get` / `dosare_create` / `dosare_update` / `dosare_delete` / `dosare_attach` / `dosare_annual_return` / `dosare_d212_prefill` / `dosare_d212_create` / `dosare_document`

Dosare (case files) group what a person deals with ANAF about: a rental contract (tenant, rent, period, the 30-day C168 deadline), one year's Declarația unică (25 May deadline), the periodic returns, the company's fiscal standing. Each holds the declarations filed for it, the SPV requests, the ANAF messages the inbox sync links to them (recipisa by upload index, answer by id_solicitare), the next step and the deadline. Reading needs `declaration.view`, writing `declaration.submit`.

| Tool | What it does |
|---|---|
| `dosare_actions` | "What do I have to do?": rejected filings with the reason, requests in error, deadlines within 14 days, contracts expiring within 60 days, unread somații; what ANAF is still processing; answers of the last 14 days |
| `dosare_stats` | rental portfolio: properties, active and expiring contracts, monthly rent by currency, expected rent per income year from the contracts versus what the D212s declared |
| `dosare_list` / `dosare_get` | dosare with counts (filter by `clientId` / `supplierId`); one dosar with children, timeline and the linked `client` / `supplier` |
| `dosare_create` / `dosare_update` / `dosare_delete` | manage dosare; a rental contract gets its title and C168 deadline from the subject, and its tenant is linked to the client / supplier with the same CUI or CNP (override with `clientId` / `supplierId`, null unlinks) |
| `dosare_attach` | link or unlink a declaration, request or message |
| `dosare_annual_return` | the `Declarația unică <an>` dosar with the 25 May deadline (reminders 30/7/1 days before) |
| `dosare_d212_prefill` / `dosare_d212_create` | D212 rent input built from the contracts (RON rents multiplied by months; other currencies flagged for BNR conversion), then the draft in the dosar → `declarations_validate` → `declarations_prepare` + agent |
| `dosare_document` | termination agreement, sworn statement, addendum or termination notice prefilled from the dosar, reviewed, then PDF (sign with `agent_sign_pdf` or by hand) |
| `dosare_files_upload` / `dosare_files_download` | the scanned contract, addendum, termination document or signed statement kept in the dosar; they become the C168 attachment |
| `dosare_billing` | the tenant's invoices: recurring invoice, issued invoices with paid / unpaid / overdue state, invoices received from the tenant, investment compensation balance |
| `dosare_registry_proposals` / `dosare_registry_import` | the contracts in ANAF's registry extract with their state, matched to existing dosare; create the missing ones in one call |
| `dosare_c168_prefill` / `dosare_c168_create` | the C168 (registration, amendment, termination) built from the dosar with coded addresses and the tenant CNP, the rule issues to fix, then the declaration in the dosar with the files attached → `declarations_validate` → `declarations_file_via_agent` |

Manual filing without the agent: `declarations_download_pdf` writes the PDF ANAF accepts (XML embedded, zip attached) so the person uploads it in SPV themselves.

Typical conversation: "what do I owe ANAF?" → `dosare_actions`; "register my new rental" → `dosare_create` (subject with tenant CNP) → `declaration_build` C168 → `declaration_pdf` with the contract scan → `agent_submit_declaration_pdf`; in May: `dosare_annual_return` → `dosare_d212_prefill` → review → `dosare_d212_create` → validate → file. Rule learned from real filings: one C168 per landlord and period in processing at a time.

### `related_get`

Everything connected to one record, in one call: `type` (client, supplier, invoice, recurring_invoice, declaration, spv_document, spv_request, dosar) and `id`. Groups returned as they apply: `dosare`, `clients`, `suppliers`, `invoices` (recent, with balance), `recurringInvoices`, `declarations`, `spvRequests`, `spvDocuments`; each item has `title`, `subtitle`, `status`, `date` and `href` (the web page). A client leads to its rental dosare and through them to the C168 / D212 filed and the ANAF messages; an invoice leads to the tenant's dosar and the recurring invoice that issued it; an SPV message leads to the dosar it answered. Groups the user may not view are omitted.

### `search`

Search the active company across invoices, proforma invoices, clients, suppliers and products in one call. The text is split into words and every word must match, in any order, so a name and a tax id can be combined; a tax id typed with the country prefix (`RO12345678` or `RO 12345678`) is searched as its digits and matches both the stored CUI and the VAT code. Groups are returned as they apply: `invoices` and `proformas` (newest first), `clients`, `suppliers`, `products` (by name). Each item has `type`, `id`, `title`, `subtitle`, `status`, `date` and `href` (the web page); invoices also carry `direction`. An invoice without a number has the title `draft`. Groups the user may not view are omitted (`invoice.view`, `client.view`, `product.view`).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `q` | string | Yes | Search text. Fewer than 2 characters returns empty groups |
| `types` | string[] | No | Subset of `invoices`, `proformas`, `clients`, `suppliers`, `products`. Default: all |
| `limit` | integer | No | Results per group, 1 to 20 (default 5) |
| `companyId` | string | No | Company UUID (overrides `STORNO_COMPANY_ID`) |

### `clients_insights` / `suppliers_insights` / `invoices_insights` / `reports_expenses` / `reports_vs_normal`

Summaries an owner reads on a client, a supplier, one invoice and the month's purchases. They are read from monthly summary tables that follow every invoice write a few seconds after it is saved (`updatedAt` says when). The window is the last 12 months by issue date, current month included. Drafts, cancelled and rejected invoices and proformas are left out. Amounts are net of VAT in the company currency, except balances and due amounts, which include VAT. A percent is null when there is no positive base to compare with. Items group line descriptions that differ only by a date, a period or HTML leftovers (per supplier for received lines, per company for issued lines); `samples` shows up to three descriptions as received.

| Tool | Parameters | Returns |
|---|---|---|
| `clients_insights` | `uuid`, `companyId?` | `payment` (`avgDaysLate`, null below 5 fully paid invoices, with the previous 12 months and the last 12 payments), `sales` (net, share of company sales, last invoice), `monthly`, `topItems`. Needs `client.view` and `invoice.view` |
| `suppliers_insights` | `uuid`, `companyId?` | `purchases` (net, share, this month against last), `payable` (open invoices, VAT included), `monthly`, `topItems`, `priceWatch` (the item whose unit price rose the most), `prices` (each item's first and last unit price in the 12 months, how many went up or down, the average change weighted by spend), `periods` (months a recurring item was missing or billed twice). Needs `client.view` and `invoice.view` |
| `invoices_insights` | `uuid`, `companyId?` | `usual` (net against the median of earlier invoices of the partner in the same currency, `differencePercent` null below 5). Issued: `expectedPayment`, `exposure`. Received: `lines`, `priceChanges`, `dueWeek`. Needs invoice view on that invoice |
| `reports_expenses` | `month?` (YYYY-MM, default current), `companyId?` | `total` against the previous month and the same month last year, `monthly`, `topSuppliers`, `topItems`, `signals` (increases worth a look). Needs `report.view`; 402 `PLAN_LIMIT` without reports in the plan, 422 `INVALID_MONTH` for a bad month |
| `reports_vs_normal` | `type?` (`supplier` default, or `client`), `month?` (YYYY-MM, default current), `companyId?` | Each partner's month against its normal month, which is the average net of the months with invoices over the 12 months before. `total`, `parties` (up to 30 with net above 0: `normal`, `monthsSeen`, `difference`, `changePercent`, `share`, `isNew`), `othersNet`, `missing` (up to 5 partners seen in at least 3 months with nothing this month). Needs `report.view`; 402 `PLAN_LIMIT` without reports in the plan, 422 `INVALID_TYPE` or `INVALID_MONTH` for a bad parameter |

### `agent_status` / `agent_certificates` / `agent_sign_pdf` / `agent_submit_declaration_pdf`

Local Storno Agent tools (the agent runs on the user's computer with the qualified certificate; these work with the stdio MCP server on the same machine). PIN via `pin`, the `STORNO_AGENT_PIN` environment variable, or the PIN remembered on the computer by the agent (web app → Company → ANAF → Agent → Save preference, agent ≥ 1.7.8, kept in the OS secure store); nothing is signed or sent without one of them. **Cloud certificates** (Trans Sped EasySign, certSIGN / DigiSign cloud, on Windows; agent ≥ 1.8.0 lists them with `kind: "cloud"`) have no PIN: the tools skip the PIN check and the vendor app asks the user to approve each signature or ANAF login (up to 3 minutes per operation).

| Tool | Parameters | What it does |
|---|---|---|
| `agent_status` | none | agent version, update availability |
| `agent_certificates` | none | certificates the agent can use (id, subject, issuer, expiry, `kind`: token / cloud / software, Windows key `provider`) |
| `agent_sign_pdf` | `files[]` (paths or directories), `certificateId`, `pin?`, `outDir?`, `visible?`, `signerName?` | signs every PDF with the certificate (PAdES), writes `<name>.signed.pdf`; stops at the first PIN error |
| `agent_submit_declaration_pdf` | `file`, `certificateId`, `pin?`, `fileName?` | signs a DUKIntegrator PDF and uploads it to the e-guvernare declarations portal; returns ANAF's upload index |

**Mass signing.** `agent_sign_pdf` takes any mix of files and directories; a directory means every `*.pdf` inside it (already signed `*.signed.pdf` copies are skipped, so re-running is safe). Files are signed one after another on the token, each gets its own `<name>.signed.pdf` next to the original or in `outDir`, and the result lists `signed`, `failed` and one row per file. A wrong PIN stops the batch immediately (`aborted: true`) so the token is never locked by a loop; other per-file errors (corrupt PDF, encrypted PDF) are reported and the batch continues. A batch of 50 contracts takes about two minutes on a USB token.

```json
{ "files": ["~/Contracte/2026-09", "oferta.pdf"], "certificateId": "3746…", "outDir": "~/Contracte/semnate", "visible": true }
```

```json
{ "signed": 12, "failed": 1, "aborted": false,
  "files": [ { "file": "…/contract-01.pdf", "signed": "…/semnate/contract-01.signed.pdf", "bytes": 168210 }, …,
             { "file": "…/scan.pdf", "error": "PDF is encrypted" } ] }
```

The signature is a PAdES `adbe.pkcs7.detached` signature (SHA-256, the qualified certificate embedded), verifiable in Adobe Reader, `pdfsig`, ANAF's portal and any eIDAS validator; it is invisible unless `visible: true`, which draws a footer box on the last page. One signature per run: sign the same file again to add a second one. See the [agent guide](https://docs.storno.ro/agent#signing-pdfs) for the HTTP contract behind the tool.

### `document_types` / `document_generate`

Standard Romanian legal documents generated from fields, as PDF + HTML (public, nothing stored): `conventie_incetare_inchiriere` (rental termination agreement) and `declaratie_incetare_contract` (locator's sworn statement, the C168 attachment). `document_generate` takes `type`, `fields` and an optional `outFile` to write the PDF locally, ready for hand signing or `agent_sign_pdf`.

### `declaration_form_versions`

ANAF's current version of every form (validator J / PDF P) from DUKIntegrator's manifest, `changedRecently` (forms Storno builds that changed in the last 30 days) and `localOutdated` (validators installed on this server behind ANAF). Public.

### `declaration_forms` / `declaration_form_spec` / `declaration_build` / `declaration_pdf`

Build an ANAF declaration from plain JSON, the way an assistant works: it reads the user's documents locally, asks Storno for the form specification, fills the input, builds and validates until clean, produces the PDF, then files it through the local agent or hands it to the user for SPV. Public: no account, nothing stored, 60 requests/hour per IP. Forms today: **C168** (registration, amendment, termination of rental contracts; scanned contract as attachment) and **D212** Declarația unică, rent-income scenario (chapter I.1 per contract with 20 % forfait and 10 % tax, obligations summary, CASS on the 6/12/24 minimum-wage thresholds; no attachment). The D212 build returns `info` issues with the amounts due.

| Tool | Parameters | Returns |
|---|---|---|
| `declaration_forms` | none | the forms Storno can build (type, title, description) |
| `declaration_form_spec` | `type`, `xsd?` | input schema with hints and codes, XML mapping (every XSD attribute with type/constraints), ANAF rules (DUK + web-form BR-C168-…), filing steps, complete example; `xsd: true` returns the ANAF XSD |
| `declaration_build` | `type`, `input`, `validate?`, `online?` | `valid`, `xml`, `issues[{level, code, field, message}]`, `validation.duk` (ANAF DUKIntegrator), `validation.anafOnline` (ANAF's online validator behind the web form) |
| `declaration_pdf` | `type`, `xml`, `attachmentPaths?`, `attachments?`, `outFile?` | the DUK PDF with the XML and the attachment zip embedded; written to `outFile` or returned base64 |

```json
{ "type": "C168", "input": {
  "an": 2026,
  "declarant": { "nume": "POPESCU", "prenume": "ION", "calitate": "Locator" },
  "locator": { "tip": 1, "denumire": "POPESCU ION", "cif": "<CNP>", "adresa": { "judet": "40", "localitate": "6", "localitateNume": "6 Sector - Mun. Bucuresti", "strada": "412", "stradaNume": "Bld. Iuliu Maniu", "numar": "7", "detalii": "bl. 1, ap. 16", "codPostal": "061072" } },
  "contracte": [{ "actiune": "inregistrare", "numar": "1", "data": "2026-09-01", "deLa": "2026-09-01", "panaLa": "2027-08-31",
    "bun": { "tip": "imobil", "adresa": { "…same shape…": "" } }, "chirie": { "suma": 450, "moneda": "EUR" },
    "locatari": [{ "denumire": "IONESCU MARIA", "cif": "<CNP>", "adresa": { "…": "" } }] }] } }
```

Rules the builder applies before ANAF sees the file (all are also in the spec): required fields and date formats; Romanian addresses need county, locality and street **codes** from `anaf_nomenclator_*`; the rented property needs a postal code (BR-C168-0041); `cotaVenit` must equal the sum of the co-owners' shares (BR-C168-00991); every tenant needs a CNP/CIF (BR-C168-005911 — ANAF rejects the request in processing without it); one C168 per landlord and period at a time (R_MULTI_C168), so all contracts go in one request; CNP control digits are checked; the fiscal office is written only for a NIF; fraction and share of the good exclude each other. Never invent CNPs or CUIs: ANAF rejects them and a false identifier is a false declaration.

Flow: `declaration_form_spec` → `declaration_build` (loop until `valid`) → `declaration_pdf` with the contract scan (or `document_generate` for the sworn statement on termination) → `agent_submit_declaration_pdf` (certificate) or manual SPV upload → `anaf_declaration_status`.

### `anaf_declaration_status`

Status of a portal filing from ANAF's public StareD112: `index` + `cui`/CNP → `state` (ok, nok, processing, unknown), ANAF wording, recipisa URL.

### `declaration_validate_xml`

Validate any ANAF declaration XML (D212, C168, D177, D700, D100, D112, D300, D390, D394 …) with ANAF's own DUKIntegrator validators. Public: no account, nothing stored, 60 requests/hour per IP.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `xml` | string | yes | The declaration document (max 4 MB) |
| `type` | string | no | Form code such as `D212`; inferred from the root element when omitted |

Returns `valid`, ANAF's `errors` and `warnings` verbatim, the `namespace` used and, when Storno had to apply the namespace ANAF asked for, `namespaceCorrected: true` with the corrected `xml` to upload.

### `storno_xml_generate`

Generate an e-Factura (UBL 2.1, CIUS-RO) XML for a storno / credit invoice. Returns the XML, the XSD + Schematron validation report (`valid`, `errors`, `warnings`, `schematronChecked`), computed `totals` and a suggested `filename`. The output is an Invoice (type 380) with negated quantities and a `BillingReference` to the original document, the same shape Storno issues for stornos. RON only, max 50 lines.

**Parameters:**
- `seller` (object, required): `name`, `cif`, `address`, `city`, `county`, optional `country` (default RO), `registrationNumber`, `vatPayer` (default true), `email`, `phone`, `bankAccount`, `bankName`
- `buyer` (object, required): `name`, `address`, `city`, `county`, optional `country`, `type` (`company` | `individual`, default company), `cui` (company) or `cnp` (individual), `registrationNumber`, `vatPayer`
- `original` (object, required): `number`, `issueDate` (YYYY-MM-DD) of the invoice being cancelled
- `storno` (object, optional): `number` (default `STORNO-<date>`), `issueDate` (default today), `notes`
- `currency` (string, optional): only `RON`
- `lines` (array, required, 1-50): `description`, `quantity` (positive, negated by the generator), `unitPrice`, optional `vatRate` (0/5/9/11/19/21), `unitOfMeasure` (buc, kg, l, m, ora, zi, luna, set, pachet), `vatIncluded`, `vatCategoryCode` (S, Z, E, AE, O, K, G)

Validation failures return `code: VALIDATION_FAILED` with a `fieldErrors` map keyed by dotted path (e.g. `seller.cif`, `lines.0.quantity`).

---

## Accounting Export

### `accounting_export_settings_get`

Get the accounting export configuration for the active company. Returns settings for Saga, Winmentor, and Ciel accounting software integrations.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `accounting_export_settings_update`

Update accounting export configuration. Settings are merged with existing config.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `settings` | object | Yes | Accounting export settings to merge |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `accounting_export_zip`

Export accounting data as a ZIP archive for import into accounting software (Saga, Winmentor, or Ciel). Contains XML files for clients, suppliers, products, invoices, receipts, and payments. Needs the Starter plan or higher; other plans get 402 PLAN_LIMIT.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `target` | enum(saga, winmentor, ciel) | Yes | Target accounting software format |
| `dateFrom` | string | No | Start date filter (YYYY-MM-DD) |
| `dateTo` | string | No | End date filter (YYYY-MM-DD) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Backup

### `backup_create`

Create a new backup job for the active company. The backup is queued: the call returns the job with status `pending` right away and a worker builds the archive. Poll `backup_status` with the job ID until the status is `completed`, then call `backup_download`.

The backup holds issued and received invoices (with lines, payments, attachments, share links and events), proformas, recurring invoices, delivery notes, clients, suppliers, products, document series, VAT rates, bank accounts, email templates and email history, e-Factura messages, borderou transactions and import jobs. It does not hold receipts, SPV documents, declarations, case files (dosare), the cash register, trial balances, company settings or members.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `includeFiles` | boolean | No | Include uploaded files (PDFs, XMLs) in backup (default: true) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `backup_status`

Get the status of a backup job: `pending` (queued), `processing`, `completed` (ready for `backup_download`) or `failed` (see `errorMessage`). Returns the progress percentage and the current step. A job with no change for 3 hours is marked `failed`: its worker stopped, start a new one.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Backup job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `backup_download`

Download a completed backup as a ZIP file. Returns base64-encoded binary data.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Backup job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `backup_restore`

Upload a backup ZIP file to restore company data. The restore is queued: the call returns the job with status `pending` as soon as the upload is stored, and a worker runs the restore. Poll `backup_restore_status` with the job ID until the status is `completed` or `failed`. The restore runs in one transaction, so its progress shows only at the end.

Without `purgeExisting`, the restore only adds records the company is missing and leaves existing ones as they are. With `purgeExisting: true`, it first deletes the company data of the types the backup holds (see `backup_create`) and writes the file's data in their place. Receipts, SPV documents, declarations, case files, the cash register, trial balances, settings and members are kept, but their links to records missing from the backup are cleared, and e-Factura submissions, product aliases and supplier mappings that point at such records are deleted. If the restore fails, nothing is deleted.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `filePath` | string | Yes | Absolute path to the backup ZIP file |
| `purgeExisting` | boolean | No | Delete the company data of the types the backup holds before restoring; everything outside the backup stays (default: false) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `backup_restore_status`

Get the status of a restore job started with `backup_restore`: `pending` (queued), `processing`, `completed` (`metadata` holds the rows written per table) or `failed` (see `errorMessage`, nothing was changed). A job with no change for 3 hours is marked `failed`.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Restore job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `backup_history`

List recent backup jobs for the active company.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `limit` | number | No | Number of results (max 50, default: 20) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Borderou (Bank Reconciliation)

### `borderou_providers`

List available borderou (bank statement) providers and supported file formats.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_upload`

Upload a bank statement or borderou file (CSV, XLSX, XLS, or the original bank PDF) for transaction import and reconciliation. PDF statements are recognised automatically for Banca Transilvania, BRD, ING, CEC, Raiffeisen, UniCredit, BCR, Revolut, Garanti, Libra, Patria, Intesa Sanpaolo, Citi, Vista, Wise, myPOS, Viva, Nexent and Trezoreria Statului.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `filePath` | string | Local only | Absolute path to the file (CSV, XLSX, XLS, or PDF). Leave it out on the hosted connector: the tool then returns `uploadUrl`, a link valid 10 minutes for one upload, which the user opens to choose the file |
| `sourceType` | string | Yes | "borderou" or "bank_statement" |
| `provider` | string | Yes | Bank or provider name (from borderou_providers) |
| `currency` | string | No | Currency code (default: RON) |
| `bordereauNumber` | string | No | Borderou reference number |
| `bankAccountId` | string | No | Bank account UUID (for bank_statement type) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transactions`

List borderou transactions with pagination.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 20) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transaction_get`

Get detailed information about a specific borderou transaction.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Transaction ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transaction_update`

Update a borderou transaction match. Link to an invoice or proforma for reconciliation.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Transaction ID |
| `clientId` | string | No | Client UUID to match |
| `invoiceId` | string | No | Invoice UUID to match |
| `proformaInvoiceId` | string | No | Proforma invoice UUID to match |
| `amount` | number | No | Override matched amount |
| `documentType` | enum(invoice, proforma) | No | Document type for matching |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transaction_available_invoices`

Get invoices or proformas available to match against a transaction.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Transaction ID |
| `search` | string | No | Search by invoice number, client name, or amount |
| `type` | enum(invoice, proforma) | No | Filter by document type |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transactions_save`

Save selected borderou transaction matches. Creates payment records for matched transactions.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `transactionIds` | array | Yes | Array of transaction IDs to save |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `borderou_transactions_rematch`

Re-run automatic matching algorithm on selected transactions.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `transactionIds` | array | Yes | Array of transaction IDs to re-match |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Storage Config

### `storage_config_get`

Get the organization's external storage configuration (S3-compatible bucket for PDFs/XMLs).

*No parameters required.*

### `storage_config_update`

Create or update external storage configuration. Supports S3-compatible providers (AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `provider` | string | Yes | Storage provider (e.g., "s3", "r2", "minio", "spaces") |
| `bucket` | string | Yes | Bucket name |
| `region` | string | No | AWS region (e.g., "eu-central-1") |
| `prefix` | string | No | Key prefix/folder path within the bucket |
| `endpoint` | string | No | Custom endpoint URL (for non-AWS providers) |
| `accessKeyId` | string | No | Access key ID |
| `secretAccessKey` | string | No | Secret access key |
| `accountId` | string | No | Account ID (for Cloudflare R2) |
| `forcePathStyle` | boolean | No | Use path-style URLs (for MinIO) |
| `isActive` | boolean | No | Enable or disable external storage |

### `storage_config_delete`

Delete the external storage configuration.

*No parameters required.*

### `storage_config_test`

Test the external storage connection by writing and reading a test file.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `provider` | string | No | Storage provider to test |
| `bucket` | string | No | Bucket name |
| `region` | string | No | AWS region |
| `endpoint` | string | No | Custom endpoint URL |
| `accessKeyId` | string | No | Access key ID |
| `secretAccessKey` | string | No | Secret access key |
| `accountId` | string | No | Account ID |
| `forcePathStyle` | boolean | No | Use path-style URLs |

### `storage_config_providers`

List available external storage providers with configuration requirements.

*No parameters required.*

---

## White-label

### `white_label_config_get`

Get the organization's white-label branding configuration (Business plan). Returns entitlement plus the custom app name, logo URL, accent color, and whether Storno branding is removed from PDFs and client emails.

*No parameters required.*

### `white_label_config_update`

Create or update the organization's white-label branding (Business plan only). Set a custom app name and accent color, toggle white-label on/off, and remove the "Storno.ro" footer from generated PDFs and the emails your clients receive.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `enabled` | boolean | No | Enable or disable white-label branding |
| `appName` | string | No | Custom app name (max 100 chars, null to clear) |
| `primaryColor` | string | No | Accent color in hex (e.g., "#2563eb"), null to clear |
| `removeBranding` | boolean | No | Remove the "Storno.ro" footer from PDFs and client emails |
| `customDomain` | string | No | Custom domain for the app and client links (null to clear); changing it resets verification |

### `white_label_config_verify_domain`

Verify the custom domain by checking that the `_storno-verify.<domain>` DNS TXT record has been published. On success the domain becomes active for client links.

*No parameters required.*

---

## Email sender

### `mailer_config_get`

Get the organization's custom email sender (SMTP) configuration (Business plan). The password is never returned.

*No parameters required.*

### `mailer_config_update`

Create or update the organization's custom email sender (Business plan only). Client documents are then sent through this SMTP server from your own address. Omit the password on update to keep the saved one; a changed host needs the password again.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `enabled` | boolean | No | Enable or disable the custom sender |
| `host` | string | No | SMTP host |
| `port` | number | No | SMTP port (587 STARTTLS, 465 SSL) |
| `encryption` | string | No | `tls` (STARTTLS), `ssl` (implicit), or `none` |
| `username` | string | No | SMTP username |
| `password` | string | No | SMTP password (omit to keep the saved one) |
| `fromAddress` | string | No | From address (must be authorized on the SMTP server) |
| `fromName` | string | No | Display name for the sender |

### `mailer_config_test`

Send a test message through the custom email sender to verify the SMTP settings.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `testEmail` | string | No | Recipient for the test message (defaults to the from address) |
| `host` | string | No | Override host |
| `port` | number | No | Override port |
| `encryption` | string | No | Override encryption |
| `username` | string | No | Override username |
| `password` | string | No | Override password |
| `fromAddress` | string | No | Override from address |
| `fromName` | string | No | Override from name |

### `mailer_config_delete`

Delete the custom email sender. Client documents revert to the default Storno address.

*No parameters required.*

---

## Import

### `import_sources`

Get available import sources and import types. Returns supported sources (SmartBill, Saga, Oblio, FGO, Facturis, eMag, and the sales sources Uber, Bolt, Glovo, Tazz, WooCommerce, PrestaShop, cash register) and import types (clients, products, invoices, platform_sales, receipts).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_preview`

Get a preview of an uploaded import job including detected columns and sample data.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Import job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_mapping`

Save column mapping for an import job. Maps CSV columns to Storno fields.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Import job ID |
| `columnMapping` | object | Yes | Object mapping CSV column names to Storno field names |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_execute`

Execute an import job after mapping is confirmed. Runs asynchronously.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Import job ID |
| `importOptions` | object | No | `markAsPaid` (invoice imports); `groupBy` = week \| day \| order and `platformName` / `platformCif` / `platformCountry` (platform_sales); `includeAll` for orders that are not paid / completed (WooCommerce, PrestaShop); `cashRegisterName`, `vatGroups` (`{"1": "21", "2": "11", "3": "5", "4": "0"}`) and `paymentTypes` (`{"1": "cash", "3": "card"}`) for receipts; `dateFrom` / `dateTo` (`YYYY-MM-DD`, issue date, inclusive) and `clientCifs` (array of tax codes, or one string separated by commas, spaces or newlines; `RO` prefix and spacing ignored; at most 2000) for invoice imports: rows outside the filter count as skipped, a row without a readable date or tax code is skipped too, and an invalid value returns 422 |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_get`

Get full status and details of an import job including progress and error details.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Import job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_upload`

Upload a file (CSV, XLSX, XML, or ZIP) to start a new import job. Returns the created job with preview data.

Partner lists: `clients` and `suppliers` read the client / supplier list exported by another invoicing or accounting program (every source that imports clients imports suppliers too) or any spreadsheet (`generic`). A supplier already known by fiscal code — typically created by the e-Factura sync from a received invoice — is not duplicated: the fields it misses are filled in and the row counts as updated.

Invoice history: `invoices_issued` and `invoices_received` read the invoice report of another invoicing or accounting program (every source that imports clients) or any spreadsheet (`generic`), with one row per invoice or one row per invoice line. The mapping is suggested from the usual column names; the collection status (`Rest de plată`, `Încasat`, `Stare`) gives paid or partially paid invoices, the others follow `markAsPaid`; clients missing from the nomenclature are created from the invoice. The invoice XML these programs export for the accountant (`<Facturi><Factura>…`, an `.xml` file with source `smartbill`, `saga`, `oblio`, `fgo` or `generic`) is read too, one line per `<Linie>`; invoices of another fiscal code than the company's are refused. Imported invoices are history and are never sent to ANAF.

The `facturis` sales journal also reads columns added to it by their usual names: due date, amount left to pay, paid amount, state and the reversed invoice. The invoice target field `stornoOf` holds the number of the invoice a storno reverses: the storno is linked to that invoice and gets status `refund`, and the reversed invoice becomes `refunded` when it is an imported record itself.

e-Factura XML: source `efactura` with `importType` `invoices_issued` or `invoices_received` reads UBL Invoice and CreditNote files, one `.xml` file or a `.zip` of up to 5000 of them (other XML files in the archive, such as signatures, are ignored). The invoices are kept as history with status `synced` and are never sent to ANAF. The mapping is fixed. A credit note becomes a negative invoice, linked to the invoice named in its `BillingReference` when that invoice exists. An invoice whose seller (issued) or buyer (received) is not the company is refused with a row error. Numbers already present are skipped.

Collections: `importType` `payments` reads the collections of issued invoices, one row per payment, for every source that imports invoices (including `facturis` and `generic`). Target fields: `invoiceNumber` and `amount` (required), `series`, `paymentDate`, `paymentMethod`, `reference`, `notes`; the usual Romanian headers (`Factura`, `Data incasarii`, `Suma`, `Mod plata`, `Nr chitanta`) are recognised. The invoice is found by number among the company's issued invoices. Several rows for one invoice are its partial payments. A payment larger than what is left to pay is a row error. The first imported payment replaces the placeholder payment a history import put on the invoice date. A payment already on the invoice with the same date, amount and reference is skipped, so importing the same file again adds nothing. The job `summary` carries `paymentsCreated`, `invoicesUpdated` and `replacedPayments`.

Sales sources: a platform statement (`uber`, `bolt`, `glovo`, `tazz`) is uploaded with `importType` `platform_sales` and becomes one sales invoice to the platform per group plus the commission purchase invoice; a shop order export (`woocommerce`, `prestashop`) uses `invoices_issued` and becomes one invoice per order; the A4200 XML a fiscal cash register exports (or a ZIP with a month of them) uses source `cash_register` with `importType` `receipts` and becomes one receipt per bon plus a daily summary on the job.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `filePath` | string | Local only | Absolute path to the file (CSV, XLSX, XML, or a ZIP of A4200 or e-Factura XML files). Leave it out on the hosted connector: the tool then returns `uploadUrl`, a link valid 10 minutes for one upload, which the user opens to choose the file; find the job afterwards with `import_history` |
| `importType` | string | Yes | Type: clients, suppliers, products, invoices_issued, invoices_received, recurring_invoices, platform_sales, receipts, payments |
| `source` | string | Yes | Source app: smartbill, saga, oblio, fgo, facturis_online, easybill, ciel, factureaza, facturare_pro, icefact, bolt, facturis, emag, uber, glovo, tazz, woocommerce, prestashop, cash_register, efactura, generic |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_template`

Download a CSV template for a specific import type. Returns base64-encoded CSV.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `importType` | string | Yes | Type: clients, suppliers, products, invoices_issued, invoices_received, recurring_invoices, platform_sales, receipts, payments |
| `source` | string | No | Platform / shop whose column layout the template should use: uber, bolt, glovo, tazz, woocommerce, prestashop |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_revert`

Revert a completed or cancelled import job: deletes every record it created (invoices and their lines, receipts, clients, suppliers, payments) and marks the job as reverted. Reverting a payments import removes its payments and restores the placeholder payments it replaced.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Import job ID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `import_history`

List past import jobs for the active company.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `limit` | number | No | Number of results (max 200, default: 50) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## CPV Codes

### `cpv_codes_search`

Search CPV (Common Procurement Vocabulary) classification codes. Used in e-Transport declarations and public procurement.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `search` | string | Yes | Search query (CPV code number or description) |
| `limit` | number | No | Maximum results (max 100, default: 30) |

---

## NC Codes

### `nc_codes_search`

Search NC (Combined Nomenclature / NACE) classification codes. Used in e-Transport declarations for goods classification.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `search` | string | Yes | Search query (NC code number or description) |
| `limit` | number | No | Maximum results (max 100, default: 30) |

---

---

## Telemetry

### `telemetry_send`

Send a batch of telemetry events for the current user and company. Events are processed asynchronously. Maximum 100 events per batch.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `events` | array | Yes | Array of telemetry events to send |
| `events[].event` | string | Yes | Event name (e.g. "invoice.created", "client.deleted") |
| `events[].properties` | object | No | Optional event properties |
| `events[].timestamp` | string | No | ISO 8601 timestamp (defaults to now) |
| `platform` | string | No | Platform identifier (default: "cli") |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

---

## Tax Declarations

### `declarations_list`

List tax declarations for the active company. Supports filtering by type, status, year, and month.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `type` | string | No | Declaration type filter (d394, d300, d390, d100, d112) |
| `status` | string | No | Status filter (draft, validated, submitted, processing, accepted, rejected, error) |
| `year` | number | No | Year filter (e.g. 2026) |
| `month` | number | No | Month filter (1–12) |
| `page` | number | No | Page number (default: 1) |
| `limit` | number | No | Items per page (default: 10, max: 20) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_get`

Get a single tax declaration by UUID. Returns full details including populated data and metadata.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_create`

Create a new tax declaration and auto-populate from existing invoice data. Aggregates invoices by partner CIF and VAT rate. `d301` (decont special de TVA, companies not registered for VAT; purchases from abroad with self-assessed VAT, monthly) and `d398` (OSS, regimul UE; sales to consumers in other member states — invoices typed special-regime art. 314–315 plus untyped invoices that charge VAT to a non-VAT-registered EU buyer, in EUR at the quarter-end ECB rate; quarterly — pass any month of the quarter) are populated from invoices too; `data.warnings` lists the missing prerequisites. `d406` (SAF-T) builds the whole audit file — header, chart of accounts, customers / suppliers, tax codes, the ledger derived from the documents and the source documents — for the company's VAT period (`periodType` monthly or quarterly); `data.warnings` names what an accountant still has to add (opening balances, entries without a document, stock, fixed assets).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `type` | string | Yes | Declaration type (d394, d300, d390, d301, d398, d406, d100, d112, d212, c168) |
| `year` | number | Yes | Declaration year (e.g. 2026) |
| `month` | number | Yes | Declaration month (1–12) |
| `periodType` | string | No | Period type (default: "monthly") |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_upload`

A declaration made elsewhere, as an XML file or as the ANAF PDF produced by DUKIntegrator, by the filled ANAF form or by another program (the embedded XML is read). Type and period come from the document; the document itself is validated and filed, never regenerated.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `filePath` | string | Yes | Local .xml or .pdf |
| `companyId` | string | No | Company UUID |

### `declarations_recalculate`

Recalculate a draft declaration by re-populating from current invoices.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID to recalculate |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_validate`

Validate a declaration by generating and checking the XML output.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID to validate |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_submit`

File a declaration with ANAF, also from the remote MCP. ANAF accepts declarations only with the taxpayer's qualified certificate, so the declaration is queued (status `queued`) for the Storno Agent. An agent with SPV monitoring enabled for the company files it within about 15 minutes; the status then moves to `processing` and `accepted` or `rejected`. On ANAF server errors (bd01, HTTP 5xx, timeouts) the declaration is queued again after 15 min, 30 min, 1 h, 2 h, then every 4 h: 8 retries over about a day, after which the status is `error` and the company's users are notified. Business refusals are not retried. The answer carries `filing.agentListening` (an agent polled the queue in the last hour) and `filing.agentLastSeenAt`. Works on `draft`, `validated` and `error` declarations.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID to submit |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_delete`

Soft-delete a tax declaration. Cannot delete accepted declarations.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID to delete |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_sync`

Sync declarations from ANAF for a given year. Discovers filed declarations via SPV messages, creates missing local records, downloads recipise, and updates in-flight statuses. Returns 202 (async processing).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `year` | number | Yes | Year to sync declarations for (e.g. 2026) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_refresh_statuses`

Refresh statuses for all in-flight (submitted/processing) declarations from ANAF. Checks SPV messages for status updates and downloads recipise. Returns 202 (async processing).

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_download_xml`

Download the generated XML for a tax declaration.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_prepare`

Prepare a declaration for agent-based submission. Returns XML content, ANAF URL, Bearer token, and CIF needed by the local agent to proxy the mTLS request.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID |
| `operation` | string | No | Operation type: submit (default), listMessages, download |
| `downloadId` | string | No | ANAF download ID (required for operation=download) |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

### `declarations_agent_result`

Submit the ANAF response received via the local agent back to the server. The server parses the response, extracts the upload ID, and dispatches status checking.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `id` | string | Yes | Declaration UUID |
| `statusCode` | number | Yes | HTTP status code from ANAF response |
| `headers` | object | No | Response headers from ANAF |
| `body` | string | Yes | Response body from ANAF |
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID env var) |

---

**Total tools: 249**

Generated from storno-cli source on 2026-03-05

---

## SPV Inbox (ANAF documents)

Archive of every message in a company's ANAF Spatiul Privat Virtual inbox: somatii (enforcement notices), decizii, notificari, adrese, rapoarte de analiza de risc, recipise, certificate, plati, extrase de cont... Each message is classified by `category` and `severity` (`critical` / `high` / `normal` / `low`); critical and high documents trigger push + email notifications, the rest are summarised. PDFs are archived in the company storage and removed after the company's retention period (default 5 years; the row stays, marked `purgedAt`).

Listing and downloading from ANAF require the qualified certificate (mTLS), which only the local **storno-agent** holds. The three-step flow is `spv_sync_prepare` → agent GET → `spv_sync_agent_result` → agent GET each PDF → `spv_document_upload`. The web app runs this flow automatically from the "Documente SPV" page.

### `spv_documents_list`
List archived SPV documents with filters.

**Parameters:** `category`, `severity`, `unread`, `search`, `from`, `to` (YYYY-MM-DD), `page`, `limit`, `companyId`

### `spv_documents_stats`
Totals, unread count, PDFs pending download, breakdown by category and severity.

### `spv_documents_get`
Full details of one document. **Parameters:** `uuid`, `companyId`

### `spv_documents_download`
Save the archived PDF to `outputPath`. **Parameters:** `uuid`, `outputPath`, `companyId`

### `spv_documents_mark_read`
Mark one document (or all) as read. **Parameters:** `uuid` (optional), `companyId`

### `spv_request_types`

Catalog of ANAF SPV requests (solicitari) with required/optional parameters, first year with data and ANAF notes, plus the exact reasons accepted for income certificates. Filtered the way the SPV form does it: a CNP (13 digits, individual person) gets the person list (D212, `Duplicat declaratie unica`, `Adeverinte Venit`, `Istoric declaratii PF`, `Venituri Formular Banca`, `Detalii neconcordante D112 REVISAL`, C168, fisa rol, vector fiscal…), a CUI the company list (company returns, bilant, `Istoric declaratii`, decisions). Each entry carries `audience` (`cnp`, `cui`, `both`). `spv_request_prepare` refuses a type outside the company's list.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `companyId` | string | No | Company UUID (overrides STORNO_COMPANY_ID) |
| `all` | boolean | No | Whole catalog instead of the company's list |

### `spv_requests_list`

Requests sent to ANAF for the company: type, parameters, status (`pending`, `requested`, `answered`, `error`), ANAF `id_solicitare`, answer document id.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `page`, `limit` | number | no | Pagination |
| `status` | string | no | Filter by status |
| `companyId` | string | no | Company scope |

### `spv_request_prepare`

Step 1 of a request: validates type + parameters and returns `requestId` and the ANAF `cerere` URL the agent must GET with the certificate.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `type` | string | yes | Exact ANAF type, e.g. `Fisa Rol`, `D300`, `Duplicat Recipisa`, `Adeverinte Venit` |
| `params` | object | no | `an`, `luna`, `motiv`, `numar_inregistrare`, `cui_pui`, `lunai`, `lunas` as required by the type |

### `spv_request_agent_result`

Step 2: relay ANAF's answer (`{id_solicitare, titlu}` or `{eroare}`) for `requestId`. The answer document arrives later in the inbox and is linked automatically.

### `spv_request_delete`

Delete a pending or failed request record.

### `spv_sync_prepare`
Returns the ANAF `listaMesaje` URL for the agent and pending downloads. With `includeRequests: true` it also returns `requests[]` — the periodic reports due now (the fișa rol once every 28 days), each with a `requestId` and an `anafUrl` to GET with the certificate and relay through `spv_request_agent_result`; when the answer is archived the balance is read and an unpaid amount notifies the users (`spv.unpaid_balance`). **Parameters:** `days` (1-60), `includeRequests`, `companyId`

### `spv_sync_agent_result`
Relay ANAF's listing; archives, classifies, notifies, marks the declaration of each recipisa as filed (`stats.declarationsCreated` / `declarationsUpdated`); returns `documents[]` to fetch. **Parameters:** `statusCode`, `body`, `companyId`

### `spv_document_upload`
Store a fetched PDF (base64). **Parameters:** `uuid`, `statusCode`, `bodyBase64`, `companyId`

---

## Remote signing (state only)

Signing a PDF from the phone or another computer, on the user's own computer where the Storno agent runs and the token is plugged in. Paid plans only. A request carries the token PIN, sealed on the person's device for the agent's key, so the server cannot read it; it is void after 3 minutes and is handed to the agent once. A wrong PIN counts against the physical token, and after two in a row the agent blocks remote signing until it is unlocked at that computer.

These tools read the state. Sending, cancelling and registering are refused for API keys and OAuth tokens: they are done from the mobile or web app, where the person types the PIN. All three need the `settings.view` scope.

### `remote_signing_agents`
Whether the plan allows remote signing (`available`), the limits, and the registered computers with `online`, `tokenPresent`, `locked` and their certificates.

### `remote_signing_requests`
The user's last 20 sign requests with state, failure reason and documents.

### `remote_signing_request_get`
One sign request. **Parameters:** `id`

## Fiscal Calendar

The filing deadlines a company has to meet, derived from its profile — `vatPayer`, `vatPeriod` (monthly / quarterly), `incomeTaxPeriod`, `hasEmployees`, person or company (see `companies_update`) — and from its invoices: a period with an EU counterparty adds D390, a non-VAT payer with invoices from foreign suppliers gets D301. A deadline that falls on a Saturday, a Sunday or a Romanian legal holiday moves to the next working day. Members are notified 7, 3 and 1 days before an unfiled deadline (`fiscal.deadline`).

| Code | Applies when | Due |
|---|---|---|
| D300 | VAT payer | 25th of the month after the period (monthly / quarterly) |
| D390 | VAT payer with intra-community operations in the month | 25th of the next month |
| D394 | VAT payer | 30th of the month after the period |
| D301 | non-VAT payer with foreign supplier invoices in the month | 25th of the next month |
| D100 | company, per `incomeTaxPeriod` (quarterly by default) | 25th of the month after the period |
| D112 | `hasEmployees` | 25th of the next month |
| D406 (SAF-T, generated in Storno) | company; VAT period, quarterly without VAT registration | last day of the month after the period |
| D212 | individual | 25 May for the previous year |
| BILANT | company | last working day of May for the previous year |

### `fiscal_calendar`

Deadlines for the next `days` days (default 60, max 366) from `from` (default today), plus the unfiled ones of the last month.

**Parameters:**
- `from` (string, optional): start date `YYYY-MM-DD`
- `days` (number, optional): window length, 1–366
- `allCompanies` (boolean, optional): every company the user can see, each item carrying `company {id, name, cif}` — the accountant view
- `companyId` (string, optional)

**Returns:** `{ data: [{ code, label, dueDate, nominalDueDate, daysLeft, period: { year, month | quarter, from, to }, appliesBecause, declarationType, status }], counts: { due, overdue, filed }, from, days }`. `status` is `filed` when a submitted / accepted declaration of that type exists for the period, `overdue` when past due without one, `due` otherwise. `declarationType` is what `declarations_create` expects (`d406` for SAF-T, which Storno generates too; `null` only for the annual statements and the contract-end reminder, which are not filed from Storno).

---

## Partners (verification and rules)

Partner rules live on the client (`clients_create` / `clients_update`): `status` (`active` | `warning` | `blocked`), `creditLimit` and `affiliated`; suppliers carry `affiliated`. `invoices_issue` refuses a blocked client (422) and returns a `warning` object (`code: credit_limit_exceeded`, `creditLimit`, `outstanding`, `invoiceTotal`, `projected`, `currency`) when the client's outstanding balance plus the invoice would exceed the credit limit — the invoice is still issued.

### `partner_verify`

Check one client or supplier at ANAF (Romanian company with CUI) or VIES (EU partner with a VAT number) and store the snapshot on it: `vatRegistered`, `vatOnCollection` (+ `vatOnCollectionFrom` / `vatOnCollectionTo`), `inactive`, `efacturaRegistered`, `viesValid`, `verificationNotes`, `vatStatusCheckedAt`. Returns the updated partner and `result`: `checked`, `source` (`anaf` | `vies`), `changes` (`became_inactive`, `reactivated`, `lost_vat_registration`, `vat_registered`, `vat_on_collection`, `vat_on_collection_ended`, `vies_invalid`, `vies_valid`) and `error` (`not_applicable` for individuals / non-EU partners, `registry_unavailable` when the registry did not answer — the previous snapshot is kept —, `not_found` when ANAF does not know the CUI). A degrading change sends the `partner.status_changed` notification to the company members. The partner's invoicing settings (`isVatPayer`, `vatCode`) are never changed by a verification. Requires the client-edit permission; throttled per user like the registry lookups.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `type` | string | Yes | `client` or `supplier` |
| `uuid` | string | Yes | Client or supplier UUID |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

### `partners_verify_all`

Re-check every client and supplier of the company whose last registry check is missing or older than `days` days (default 30; 0 = everyone). Romanian partners go to ANAF in batches of 100, EU partners to VIES one by one; individuals and non-EU partners are skipped. Returns `checked`, `changed`, `failed` (registry did not answer — retried by the daily job), `skipped` and `since`. The same run happens automatically every day at 06:40 for partners older than 30 days.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `days` | number | No | Re-check partners checked more than this many days ago (default 30, 0 = all) |
| `companyId` | string | No | Company UUID override (uses active company if not set) |

---

## Fleet (parc auto) and expiry alerts

The company's vehicles and everything with an expiry date the company must renew: vehicle documents — RCA, ITP, rovinietă, CASCO, tahograf (calibration), extinctor, trusă medicală, licență de transport, copie conformă, leasing end — and company-level items (certificat digital, contract, autorizație, other). An item carries `expiresAt`, `daysLeft`, `status` (`ok`, `due` when inside `remindDaysBefore`, `expired`, `renewed` once closed) and, when it belongs to a vehicle, `vehicle {id, plate, displayName}`. Members receive the `expiry.due` notification (e-mail, in-app, push by default) `remindDaysBefore` days before (30 by default), then 7 and 1 days before and on the day — each once; changing the date restarts them, expired items are not nagged daily. Renewing creates the next item and closes the old one, kept as history (`renewedFromId`). Reading needs the settings-view permission, writing settings-manage.

### `vehicles_list`

Vehicles of the company with, per vehicle, `nextExpiry` (the soonest open item) and `counts {expired, due, ok}`.

**Parameters:**
- `active` (boolean, optional): only active (`true`) or only inactive (`false`) vehicles
- `search` (string, optional): plate, make, model, driver or VIN
- `companyId` (string, optional)

**Returns:** `{ data: [{ id, plate, vin, make, model, year, fuel, ownership, driverName, active, displayName, … }], expiries: { <vehicleId>: { nextExpiry, counts } }, total, ownerships, fuels }`.

### `vehicles_get`

One vehicle with its open expiry items, `counts` and `nextExpiry`.

**Parameters:**
- `uuid` (string, required): vehicle UUID
- `companyId` (string, optional)

### `vehicles_create`

Add a vehicle; the plate is normalised to upper case.

**Parameters:**
- `plate` (string, required): e.g. `B 123 ABC`
- `vin`, `make`, `model` (string, optional); `year` (number, optional)
- `fuel` (string, optional): `benzina`, `motorina`, `gpl`, `hibrid`, `electric`, `altul`
- `ownership` (string, optional): `own` (default), `leasing`, `rented`
- `driverName`, `notes` (string, optional)
- `companyId` (string, optional)

**Returns:** `{ vehicle, expiries: [], counts, nextExpiry }`.

### `vehicles_update`

Update a vehicle: any field of `vehicles_create` (send `null` to clear an optional one) plus `active` (`false` archives a vehicle that left the fleet).

**Parameters:**
- `uuid` (string, required)
- the fields above, all optional
- `companyId` (string, optional)

### `vehicles_delete`

Delete a vehicle and all its expiry items (history included). Prefer `vehicles_update` with `active=false` for a vehicle that was sold or returned.

**Parameters:**
- `uuid` (string, required)
- `companyId` (string, optional)

### `expiries_list`

Expiry items of the company, soonest first (expired ones first).

**Parameters:**
- `kind` (string, optional): `rca`, `itp`, `rovinieta`, `casco`, `tahograf`, `extinctor`, `trusa_medicala`, `licenta_transport`, `copie_conforma`, `leasing`, `certificat_digital`, `contract`, `autorizatie`, `other`
- `vehicleId` (string, optional): one vehicle's items
- `companyLevel` (boolean, optional): only items without a vehicle
- `includeClosed` (boolean, optional): include renewed / closed items (the history)
- `companyId` (string, optional)

**Returns:** `{ data: [{ id, kind, label, number, provider, validFrom, expiresAt, remindDaysBefore, daysLeft, status, vehicleId, vehicle, renewedFromId, closedAt, notes, … }], counts: { total, expired, due, ok }, total, kinds }`.

### `expiries_upcoming`

What expires in the next `days` days (default 60, max 730), already expired items included, as flat rows — the same list the dashboard card shows.

**Parameters:**
- `days` (number, optional)
- `companyId` (string, optional)

**Returns:** `{ data: [{ id, kind, label, number, provider, validFrom, expiresAt, daysLeft, status, remindDaysBefore, vehicleId, vehicle, notes }], counts: { total, expired, due, ok }, days }`.

### `expiries_create`

Record something with an expiry date, on a vehicle (`vehicleId`) or at company level.

**Parameters:**
- `kind` (string, required): see `expiries_list`
- `expiresAt` (string, required): `YYYY-MM-DD`
- `vehicleId` (string, optional)
- `label` (string, optional): default the kind's name (e.g. "RCA")
- `number`, `provider`, `validFrom`, `notes` (optional)
- `remindDaysBefore` (number, optional): first reminder this many days before (default 30)
- `companyId` (string, optional)

**Returns:** the item.

### `expiries_get`

One item with `history`: the items it renewed, newest first.

**Parameters:**
- `uuid` (string, required)
- `companyId` (string, optional)

### `expiries_update`

Update an item. Changing `expiresAt` restarts the reminders; `vehicleId: null` detaches it; `closed: true` closes it by hand without creating the next one.

**Parameters:**
- `uuid` (string, required)
- any field of `expiries_create`, plus `closed` (boolean), all optional
- `companyId` (string, optional)

**Returns:** `{ item, history }`.

### `expiries_renew`

Create the next item (same kind, label, vehicle, provider and reminder setting) and close the old one. Without `expiresAt` the kind's usual validity is added to the old expiry — RCA, rovinietă, CASCO, extinctor, certificat digital, autorizație 12 months; ITP, tahograf 24; trusă medicală 36; licență / copie conformă 120 — counted from today when it had already expired. `validFrom` defaults to the old expiry (or today).

**Parameters:**
- `uuid` (string, required): the item to renew
- `expiresAt`, `validFrom` (string, optional): `YYYY-MM-DD`
- `number`, `provider`, `notes` (string, optional)
- `companyId` (string, optional)

**Returns:** `{ item, previous }` — the new item and the closed one.

### `expiries_delete`

Delete an item. To keep the history, renew or close it instead.

**Parameters:**
- `uuid` (string, required)
- `companyId` (string, optional)

---

## Calendar subscription

A personal iCalendar link per user and organization with the expiries (vehicle documents, contracts, certificates) and the fiscal deadlines of the companies the user can see. It is added once to Apple Calendar (`webcalUrl` opens the Subscribe sheet on iPhone and macOS), Google Calendar or Outlook, and the calendar app refreshes it by itself: a renewed item moves to its new date, a filed declaration drops out, a company the user loses access to disappears. Events are all-day, with alarms at 09:00: an expiry at its `remindDaysBefore` threshold and the day before, a fiscal deadline 3 days and 1 day before. Expiries need the `settings.view` permission and fiscal deadlines `declaration.view`.

The link is the credential: anyone holding it can read the deadlines, so show it only to the user. No secret is stored server side (the link is signed), so `calendar_feed_get` can show the same link again; `calendar_feed_enable` with `regenerate: true` issues a new one and every older link stops working.

### `calendar_feed_get`

The user's subscription in the current organization.

**Returns:** `{ enabled: true, url, webcalUrl, googleCalendarUrl, outlookUrl, includeExpiries, includeFiscal, canSeeExpiries, canSeeFiscal, createdAt, lastFetchedAt }`, or `{ enabled: false, canSeeExpiries, canSeeFiscal }` when it is off.

---

### `calendar_feed_enable`

Turns the subscription on. Idempotent: an existing subscription keeps its link.

**Parameters:**
- `regenerate` (boolean, optional): issue a new link; the old one stops working
- `includeExpiries` (boolean, optional): include expiries (default true)
- `includeFiscal` (boolean, optional): include fiscal deadlines (default true)

**Returns:** the subscription, as `calendar_feed_get`.

---

### `calendar_feed_update`

Changes what the subscription contains. Fails with `NOT_ENABLED` when it is off.

**Parameters:**
- `includeExpiries` (boolean, optional)
- `includeFiscal` (boolean, optional)

**Returns:** the subscription, as `calendar_feed_get`.

---

### `calendar_feed_disable`

Turns the subscription off: every link stops working and subscribed calendars stop updating.

**Returns:** `{ enabled: false }`

---

## Integrations (partner platforms)

Endpoints for other platforms that integrate with Storno, not for a company's own
data. They authenticate with a shared integration key instead of a user token, and
answer the minimum the caller needs to decide something on its own side.

Note the word: "Partners" elsewhere in this document means a company's clients and
suppliers. These are integration partners — other platforms — which is a different
thing entirely.

### `integration_invoicing_activity`

Check whether a fiscal code (CUI/CIF) invoices through Storno, and how many invoices
it issued recently. Built for platforms that give their users a benefit for invoicing
here, so it is NOT authenticated with your user token — the credential is a shared
integration key, configured server-side as `INTEGRATION_API_KEY`.

Returns only `{ active, invoicesLast30d, windowDays, invoicesInWindow }`: no company
name, no amounts, no clients. Counts issued outgoing invoices only — drafts, cancelled
and rejected ones do not count, so a company cannot earn a benefit by issuing and
voiding. Returns `active: false` for an unknown fiscal code and for a suspended
organization alike, so a caller cannot tell the two apart.

If the server has no key configured the endpoint answers 404 ("not enabled"); a wrong
key answers 401, identically whatever the fiscal code is.

**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `cui` | string | Yes | Fiscal code to look up. Written however you have it — "RO12345678", "12345678", spaced or dotted are all accepted |
| `integrationKey` | string | No | The shared integration key. Falls back to the `STORNO_INTEGRATION_KEY` environment variable when omitted |
| `window` | number | No | How many days back to count, 1-365 (default 30). The 30-day figure is reported as `invoicesLast30d` regardless |

---

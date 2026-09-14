# QLegal Service Invoice API

Create a **Service Invoice** for **QREDITS**, with **PCS** units and **VAT-exclusive** prices. QLegal supplies the quantity and unit price.

Deployment note: the new Service Invoice/PDF routes require the latest Accounting backend deployment.

## 1. QLegal `.env`

Put these settings in the **QLegal server's `.env`**. Copy the secret from the privately supplied [prepared `.env`](../../apps/backend/qlegal/.env).

```dotenv
ACCOUNTING_API_BASE_URL=https://accounting-be.quanbyit.com/api/v1
ACCOUNTING_COMPANY_ID=61d903f6-691a-44d1-bc63-130c144751ec
ACCOUNTING_API_SECRET=qlegal_QfRJVMHnq39yL8Ya_l0loJHNgCpHqM6Htc6hfjQ79kHlP3QtUjnQ4TWE1e99PTwl
```

Use the company UUID as `companyId`. Keep the secret on the QLegal server.

## 2. Authenticate each request

**No login, email, password, or session cookies are needed.** Send these headers on every request:

```http
Content-Type: application/json
X-Qlegal-Api-Key: YOUR_ACCOUNTING_API_SECRET
```

Read the secret from `ACCOUNTING_API_SECRET` in QLegal's `.env`. Do not put it in the URL or JSON body. All paths below are relative to `ACCOUNTING_API_BASE_URL`.

```sh
curl --fail-with-body \
  -H "Content-Type: application/json" \
  -H "X-Qlegal-Api-Key: $ACCOUNTING_API_SECRET" \
  --data-binary @invoice.json \
  "$ACCOUNTING_API_BASE_URL/sales-invoice-official-receipt/qlegal/service-invoices"
```

The key grants access to the four endpoints documented below for the configured company. It does not grant general Accounting API access. A missing, invalid, or disabled key returns `401`.

## 3. Create the invoice and save its PDF

**POST `/sales-invoice-official-receipt/qlegal/service-invoices`**

Only these two sales types are supported:

| Sales type | Exact JSON value |
| --- | --- |
| Cash Sales | `"cash"` |
| Charge Sales | `"credit"` |

`"credit"` is the existing API value for **Charge Sales**. Do not send `"charge"`, `"cash_sales"`, or display labels. If omitted, `salesType` defaults to Charge Sales.

Example: **Cash Sales**. Replace the sample purchase ID and customer details.

```json
{
  "companyId": "61d903f6-691a-44d1-bc63-130c144751ec",
  "externalInvoiceId": "qlegal-order-20260914-0001",
  "transactionDate": "2026-09-14",
  "salesType": "cash",
  "documentType": "service_invoice",
  "priceBasis": "vat_exclusive",
  "customerNo": "QLEGAL-CUSTOMER-123",
  "customerName": "Example Client Inc.",
  "customerTin": "123-456-789-00000",
  "customerAddress": "Example address, Pasig City",
  "quantity": "10",
  "unit": "PCS",
  "unitPrice": "100.00"
}
```

For **Charge Sales**, set `"salesType": "credit"`. You may add `"dueDate": "2026-10-14"`; omit `dueDate` for Cash Sales.

| Parameter | What to send |
| --- | --- |
| `companyId` | Required company UUID from `.env`. |
| `externalInvoiceId` | Required unique purchase ID, up to 160 letters, numbers, underscores or hyphens. Keep unchanged on retries. |
| `transactionDate` | Required date: `YYYY-MM-DD`. |
| `quantity` | Required positive whole-number **string**, up to 8 digits. |
| `unitPrice` | Required positive PHP **string**, before VAT; up to 8 integer digits and 2 decimal places. |
| Customer fields | Supply all four fields shown above, or replace them with an existing numeric `customerId`. |
| `salesType` | `"cash"` = Cash Sales; `"credit"` = Charge Sales. |
| `documentType`, `priceBasis`, `unit` | Fixed values shown above; may be omitted. |
| Optional fields | `dueDate`, `customerEmail`, `customerPhone`, `notes`, numeric `branchId` and `terminalId`. Branch/terminal default to configured records. |

Do not send `lineItems` or calculated totals. Accounting uses the company's QREDITS service and tax configuration. With the configured 12% VAT, this example totals **PHP 1,120.00**.

Store the returned `id` for payments. The response includes:

| Field | Meaning |
| --- | --- |
| `id`, `invoiceId` | Accounting invoice ID. |
| `primaryDocumentNo` | Automatically assigned invoice number. |
| `totalAmountDue`, `amountPaid`, `balanceDue` | Invoice amounts. |
| `pdfUrl` | Download link for the saved PDF; expires after one hour. |
| `pdfUrlExpiresAt`, `pdfGeneratedAt`, `pdfSha256` | Link expiry and saved-file metadata. |

**Cash Sales still requires a separate payment request.** Selecting the sales type does not record money received.

## 4. Record a payment

**POST `/payments/qlegal/payments`**

Replace `123` with the invoice ID returned above. Example: full payment by bank transfer.

```json
{
  "externalPaymentId": "qlegal-payment-0001",
  "salesInvoiceId": 123,
  "tenderType": "bank_transfer",
  "amountTendered": "1120.00",
  "amountApplied": "1120.00",
  "referenceNo": "BANK-TRANSFER-0001"
}
```

- Required: `externalPaymentId`, `tenderType`, `amountTendered`, and either `salesInvoiceId` or the original `externalInvoiceId`.
- Send amounts as strings. `amountApplied` must not exceed the remaining balance. Partial payments use separate payment IDs.
- `tenderType` describes how money was received: `cash`, `card`, `bank_transfer`, `ewallet`, `check`, `mixed_tender`, or `on_account`. It is separate from invoice `salesType`.
- Optional: `amountApplied`, `referenceNo`, `bankName`, `notes`. Keep payment ID and reference unchanged on retries; send payments sequentially per invoice.

The response includes payment `id`, `salesInvoiceId`, `amountApplied`, and `balanceDueAfter`. Payments are linked to the invoice; this endpoint does not create a separate receipt PDF.

## 5. Read the invoice or refresh its PDF link

| Action | Request |
| --- | --- |
| Current invoice, balance and payment history | `GET /sales-invoice-official-receipt/invoices/123` |
| Fresh download link for the saved PDF | `GET /sales-invoice-official-receipt/qlegal/service-invoices/123/pdf` |

The PDF endpoint returns `pdfUrl` and its expiry. The saved PDF remains the original issuance copy; payments update the invoice record.

For invoice timeouts, `503`, or a processing-in-progress `409`, retry with the **same purchase ID and identical request** using backoff. A failed PDF upload can leave an invoice already recorded. Changed parameters with a reused ID return `409`; invalid inputs return `400`; missing or inaccessible invoices return `404`.

## Accounting backend `.env` — already updated locally

```dotenv
QLEGAL_API_KEY_SHA256=SHA256_OF_THE_PRIVATE_QLEGAL_SECRET
QLEGAL_COMPANY_ID=61d903f6-691a-44d1-bc63-130c144751ec
QLEGAL_USER_ID=8816cfc6-6a70-47d0-81be-b5de8b2ca657
```

The real values are saved in Accounting's `apps/backend/.env`; the backend stores the key's SHA-256 hash. The private QLegal `.env` contains the matching secret. Deploy the updated backend, copy these three backend settings to production, and restart it before QLegal uses the key. Existing login credentials are no longer needed by QLegal. To rotate access, replace the client secret and its backend hash together.

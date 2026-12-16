# Credit memos

Open **Credit Memo** in the sidebar to see the register for the current company and branch workspace. Search by memo reference, original invoice number, or customer. Use **Open invoice** on a row to review that invoice’s credits and refunds. To start an adjustment, choose **New credit memo**. It opens in a window over the register, like the invoice editor: select the original issued invoice, then **Request credit memo**. Posting saves a separately numbered adjustment linked to the original invoice and makes its PDF available for download.

For example, on an unpaid PHP 1,120 invoice containing PHP 1,000 sales and PHP 120 VAT, a PHP 112 sales credit reverses PHP 100 sales and PHP 12 VAT. With no other credits, settlements or withholding, the remaining collectible amount is PHP 1,008. The original invoice number and issued copy stay unchanged.

From the posted memo, select **Download credit memo JSON**. The Quanby file includes the original invoice number and expresses credits as exact decimal strings. The example exports `totalCredit` as `"-112.00"` and `vatReversal` as `"-12.00"`. Zero-valued components use `"0.00"`. Downloads require a saved audit entry that identifies the memo and records the file checksum. BIR EIS reporting is subject to the [standalone integration gate](bir-standalone-integration-gate.md).

The PDF uses the invoice's layout. It shows the company's logo: the one on the original invoice's issued copy, else the saved invoice template's, else Company Profile's. A company without a logo gets none. **View template** shows the same layout with your company's name and logo and example transaction data. Every page keeps the original invoice reference and "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."

## Supported actions

- **Quantity return:** reference the original invoice line and the quantity returned. The restock option reverses verified original inventory and cost-of-sales ledger amounts for eligible goods; the review did not establish automated warehouse stock movements.
- **Price reduction:** reduce the original line's selling price, with zero returned quantity and no inventory restocking.
- **Refund record:** after a credit memo is posted, separately record money returned to the customer. This settles the credit against recorded refundable tender; it does not reverse sales or VAT a second time. Recording it does not send money through a payment provider.

Requested and approved credits reserve the remaining eligible line and invoice value. Posting rechecks source eligibility, authority and remaining amounts. The credit's VAT allocation follows the original recorded line; a user cannot freely choose a new VAT rate. Histories must finish refreshing before request, approval, rejection or posting actions become available.

Approval is recorded as a separate stage, but the current permissions allow the same authorized writer to request, approve and post. This does not enforce approval by a different person. Missing or ambiguous original line, VAT or cost evidence blocks the affected adjustment for review.

## Withholding-tax corrections are a different purpose

The current page does **not** implement a CWT-only correction memo. Do not record withheld income tax as a sales return or price reduction. RMC No. 112-2026, section II.9–10, requires a registered credit memo cross-referencing the original invoice for subsequent CWT corrections, while preserving gross sales, VATable sales and output VAT. That workflow requires separate treatment of CWT and the net amount due; the current sales-credit journal is unsuitable for it.

Sources: [RA No. 11976, section 16](https://lawphil.net/statutes/repacts/ra2024/ra_11976_2024.html) addresses sales returns and allowances; [BIR RMC No. 112-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026_redacted.pdf) distinguishes CWT corrections from sales reductions.

## Verification scope

The December 4, 2026 review traced contracts, invoice and branch authorization, credit allocation, request/approval/posting, adjustment numbering, captured PDF evidence, linked refunds and invoice-report aggregation. Focused tests use isolated fixtures and mocks; they do not post real credits or refunds. Passing those checks does not establish BIR registration or acceptance of a document. The legacy PostgreSQL sales-return integration fixture is opt-in and currently skipped because it has not been modernized for the current credit protocol. Its concurrency behavior has therefore not been verified against a real PostgreSQL instance in this review.

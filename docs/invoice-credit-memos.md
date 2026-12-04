# Credit memos

Open **Credit Memo** in the sidebar and select an issued invoice from the current company and branch workspace. This page supports sales returns and agreed price reductions after issuance. It retains the original invoice and records a separately numbered adjustment with its own reason, approval, posting and captured document.

For example, on an unpaid PHP 1,120 invoice containing PHP 1,000 sales and PHP 120 VAT, a PHP 112 sales credit reverses PHP 100 sales and PHP 12 VAT. With no other credits, settlements or withholding, the remaining collectible amount is PHP 1,008. The original invoice number and issued copy stay unchanged.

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

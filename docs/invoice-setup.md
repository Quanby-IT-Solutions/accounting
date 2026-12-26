# Invoice Setup

Open **Setup → Invoice Setup** in the sidebar, or **Invoice Setup** in the account menu, at `/accounting/invoice-setup`. The Setup menu also links to Company Profile, Tax Settings, Branch & Numbering, Terminals, Customers, Products and Services, and User Management, according to your page access.

1. Check the current company and **Branch workspace** at the top of the page.
2. Open **Edit company profile** to configure the seller identity, business tax registration, RDO and optional **PTI No.** and dates. Choose the RDO by code and office name. The PTI certificate includes the company PTU. A POS terminal’s own PTU is recorded under **Terminals**.
3. Open **Manage tax settings** to review the available treatments. A VAT-registered seller’s unclassified line starts with standard VAT when an active VAT configuration is available. Select the treatment that applies to each line, including zero-rated or exempt sales.
4. Open **Manage branch numbering** to configure registered branches, prefixes and invoice ranges. The setup page shows the selected branch's saved next number, last issued number and range for the selected document type.
5. Use the template editor below to choose the document title, number length, branding, logo and printed seller details. Review the live sample and click **Save Template**. **Discard Changes** restores the loaded template.

Company template settings apply to the selected seller. Branch registration and numbering remain in the existing branch settings workflow. The page reads saved counters without creating or resetting a series. Preview values are examples; an actual invoice number is allocated when the invoice is issued. Existing issued invoices retain their saved copies.

The canonical page opens the VAT or Non-VAT format appropriate to the saved company registration before displaying template branding. It does not reuse unrelated onboarding drafts. Other formats remain available for explicit preview and configuration. Existing `/accounting/receipt-template` links and onboarding behavior remain supported.

Editing starts disabled until the server verifies setup write access for the active company. Staff and read-only workspaces can review authorized settings. A failed or pending permission refresh disables editing. The new view route grants access only to the necessary scoped reads; it is not an alternate permission for template, branch or numbering mutations.

Validation covers route compatibility and navigation, authoritative company/template hydration, verified editing and read-only behavior, selected-branch numbering display and unchanged counters. Browser checks use the original Keystar and Quanby administrators on desktop and mobile, exercising local edits and Discard without saving settings or posting invoices.

## VAT on Local Sales for registered business enterprises

An administrator configures the seller’s **RBE incentive registration** in Company Profile from the business’s approved registration. Staff choose **VAT on Local Sales** when issuing a domestic sale from a qualifying registered activity. The available options distinguish buyer remittance for goods from an economic zone or freeport, buyer VAT withholding, and seller remittance for consumer sales. The seller’s regular tax settings and the buyer’s TIN alone do not establish eligibility. [RR No. 9-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%209-2025.pdf) and [RR No. 1-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%201-2026.pdf).

Record a registered business buyer as a company or government customer with its business name and TIN. Select an individual or a walk-in buyer for an eligible consumer sale. On an issued buyer-remitted invoice, open **Buyer VAT remittance** in the invoice details to record the applicable Form 0605 reference or separate Form 1600-VT and Form 2307 references. The references are tracked in the audit trail alongside the original issued invoice.

The receipt shows the local VAT and the amount due to the seller separately. For a buyer-remitted sale of ₱112.00 including VAT and subject to ₱2.00 creditable withholding tax (CWT), the buyer pays ₱98.00 to the seller and remits ₱12.00 in VAT. The invoice shows the gross transaction value of ₱112.00 and the ₱2.00 CWT as a separate deduction. CWT uses the amount the buyer communicated for the transaction. [RMC No. 112-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026%20Digest.pdf).

The issued PDF and archived invoice JSON preserve the calculation. The CAS export uses the archived facts and retains a candidate JSON when the mapping is supported. Direct Form 0605 amounts and non-VAT RBE invoice classifications require BIR mapping review before CAS export. Use the linked credit memo workflow for reductions and issue a new electronic invoice referencing the original for increases. [RMC No. 98-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf).

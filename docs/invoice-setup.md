# Invoice Setup

Open **Setup → Invoice Setup** in the sidebar, or **Invoice Setup** in the account menu, at `/accounting/invoice-setup`. The Setup menu also links to Company Profile, Tax Settings, Branch & Numbering, Terminals, Customers, Products and Services, and User Management, according to your page access.

1. Check the current company and **Branch workspace** at the top of the page.
2. Open **Edit company profile** to configure the seller identity, business tax registration and e-invoice permit details.
3. Open **Manage tax settings** to review the treatments available when invoicing.
4. Open **Manage branch numbering** to configure registered branches, prefixes and invoice ranges. The setup page shows the selected branch's saved next number, last issued number and range for the selected document type.
5. Use the template editor below to choose the document title, number length, branding, logo and printed seller details. Review the live sample and click **Save Template**. **Discard Changes** restores the loaded template.

Company template settings apply to the selected seller. Branch registration and numbering remain in the existing branch settings workflow. The page reads saved counters without creating or resetting a series. Preview values are examples; an actual invoice number is allocated when the invoice is issued. Existing issued invoices retain their saved copies.

The canonical page opens the VAT or Non-VAT format appropriate to the saved company registration before displaying template branding. It does not reuse unrelated onboarding drafts. Other formats remain available for explicit preview and configuration. Existing `/accounting/receipt-template` links and onboarding behavior remain supported.

Editing starts disabled until the server verifies setup write access for the active company. Staff and read-only workspaces can review authorized settings. A failed or pending permission refresh disables editing. The new view route grants access only to the necessary scoped reads; it is not an alternate permission for template, branch or numbering mutations.

Validation covers route compatibility and navigation, authoritative company/template hydration, verified editing and read-only behavior, selected-branch numbering display and unchanged counters. Browser checks use the original Keystar and Quanby administrators on desktop and mobile, exercising local edits and Discard without saving settings or posting invoices.

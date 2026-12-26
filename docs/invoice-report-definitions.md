# Invoice report definitions

The dashboard's **Sales channel** reports distinguish Online store and Physical store. New standard invoices default to Physical store, and staff can choose Online store on the draft. Posting keeps the selected channel and uses Physical store for older standard drafts without a channel. Both channels use the invoice's existing number series. Older issued invoices without a recorded channel still appear as Unclassified. The breakdown uses the selected issue dates, workspace branches and report filters.

**Invoice delivery** uses the same report filters as the sales totals. Each measure counts an issued invoice at most once.

- **Email sent** counts invoices handed off to the email transport at least once.
- **Email received** counts invoices whose emailed link was clicked. An older record of an invoice opened through its emailed link also counts as a click.
- **Email failed** counts invoices whose latest send failed during handoff or whose latest accepted email had a verified bounce or provider failure. A later successful resend supersedes a failure on an older email. **Latest send pending** counts invoices whose latest attempt is pending.
- **Invoice viewed** counts invoices opened through email, QR, or a direct buyer link. Multiple openings of the same invoice count once, even when they use different links.

Open **Dashboard** in the sidebar (`/dashboard`) for the financial overview, invoice activity counts, report filters, matching-record preview and CSV export. The report is separate from the Sales Invoice register. Existing invoice permission is required; access to the dashboard route alone does not grant report access. Pending or changed sessions/workspaces hide the report until its current identity is verified. Reports, exports and the dashboard's branch directory require live reads; failed refreshes never substitute saved report rows or branch labels. The separate prepared branch data used for offline invoice drafting remains available.

The report covers electronic `system_issued` invoice records in the current authorized company/branch scope. Historical imports and legacy manual-paper records are excluded. The date filter uses the stored business civil day, not today's catalog, buyer, or tax configuration. A draft's date is a draft record date, not proof of issuance. The selected period is limited to 366 calendar days.

All applied period, branch, status, email-status and search filters govern totals, preview and CSV together. Totals cover the full filtered result, independently of the 100-row preview. CSV exports the same applied filters and stops with a request to narrow the range above 10,000 rows; it never silently exports a partial report.

| Measure                 | Meaning                                                                                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Records                 | All matching electronic invoice records, including matching excluded states.                                                                                                                                                                                           |
| Issued                  | Confirmed posted/paid/partially-paid/refunded invoices with their matching original posted journal evidence.                                                                                                                                                           |
| Original invoiced       | Saved original totals for admitted issued invoices. Draft, void, cancelled and unconfirmed records do not inflate sales.                                                                                                                                               |
| Credits                 | Posted, non-rejected credit memos plus legacy standalone financial refunds, with verified journal evidence. Cash refunds settling a credit memo are not a second financial credit.                                                                                     |
| Net invoiced            | Original invoiced less financial credits.                                                                                                                                                                                                                              |
| Outstanding             | Remaining charge after credits and applied recorded settlements. Applied withholding can settle a charge; it is not cash received or refundable tender.                                                                                                                |
| Recorded tender refunds | Actual verified posted cash/bank refund records across the filtered records, including a currently excluded invoice state. A credit-on-account method is not cash returned. These amounts are shown separately and are not subtracted from net invoiced a second time. |

Excluded rows retain their original number and face amount for review. The `includedInTotals` flag means inclusion in **sales** totals; actual recorded tender refunds remain independent. Unreconciled over-credit, ambiguous return/refund links and inconsistent posting evidence require review rather than a guessed adjustment.

The absent-status `not_sent` filter means no recorded send status, rather than proof that a legacy invoice was never emailed. The email status filter uses the latest recorded outcome, including verified provider failures tied to the latest accepted send. Buyer-link expiry, BIR acceptance, archive retention and paper-source registration are separate concerns. No general accounting workspace is restored by this report.

Monetary derivation and totals use exact decimal cents. CSV quotes embedded delimiters/newlines and treats formula-like customer/label cells as text. Report access and export are read-only operations; tests use synthetic facts and mocked executors, not the shared database.

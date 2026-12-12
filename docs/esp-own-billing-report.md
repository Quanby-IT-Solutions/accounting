# ESP own-billing report filter

The Dashboard can filter invoice reporting to the ESP's own billing records. The
backend enables this option only when `ESP_OWN_BILLING_COMPANY_ID` exactly matches
the active company's stable ID and the requester is a freshly verified home-company
administrator. Client workspaces and viewers do not receive this capability. A
missing, malformed or different configured ID keeps the option disabled. This
implementation does not set the deployment variable or grant access to any account.

The overview returns `ownBillingAvailable` as an optional boolean. The UI displays
**ESP own billing only** after a response confirms availability. The request filter
is `ownBillingOnly: true`; a forged request from another account or company is
rejected by the backend before invoice data is queried.

The filter keeps the current company and branch scope, date range and other applied
filters. It selects `own_billing = true` electronic system-issued records, excludes
manual paper sources and drafts, and retains the report's existing rules for posted
financial evidence, credits and tender refunds. Other record statuses retain their
existing financial inclusion rules. Overview totals and dated CSV exports use the
same query. Filtered CSV filenames include `own-billing`.

### ESP certification account

Only an administrator in the configured ESP home workspace can classify a draft
as the provider's own subscription or service billing. At issuance the EIS queue
records that classification with the frozen invoice data.

Configure `ESP_OWN_BILLING_COMPANY_ID` as the provider's home company. When
`BIR_EIS_COMPANY_ID` matches it, only tagged invoices from that company enter its
EIS queue. The adapter checks the frozen classification again before authentication
or submission. An EIS account bound to a separate taxpayer company can queue only
that company's invoices. Older queue records without an affirmative own-billing
classification require review under the ESP's account.

Local tests cover provider invoices with and without the classification and a
separate client workspace. Live testing uses the approved EIS certification
account when the standalone gate prerequisites are met.

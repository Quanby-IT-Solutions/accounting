# Purchase invoices, orders and outgoing payments

Current Purchase Invoice creation requires the actual cash disbursement details.
The supplier invoice document is optional for current invoices; uploaded files
are still verified before they are linked to a record.
Its supplier invoice, purchase journal, paid voucher, payment journal and source
books commit in one transaction. A failed posting leaves none of those records
saved. An identical retry returns the original invoice; changed source lines or
payment details are rejected. Existing unpaid invoices are not automatically paid.

Historical invoice capture remains an unposted draft. Review and confirm its
source facts and unpaid payable before posting; record a verified historical
payment separately in Payments with its actual date and reference.

Purchase Orders create no voucher or accounting entry. Their open balance is
available for manual payment from Payments. Draft and approved orders can be
paid; closed and cancelled orders cannot. An order payment debits a selected
active posting debit asset account and credits cash/bank. If no account is
selected, exactly one named supplier-advance/prepaid account must be available.
These payments do not manufacture supplier invoices or claim input VAT.
Reversing a paid voucher reverses its original journal and restores the balance.

Orders with advances cannot be linked to another automatically paid invoice;
orders already linked to invoices cannot receive another advance. Reconcile
supplier advances separately before recording a later supplier invoice.

## Deployment

Apply `packages/db/src/migrations/20261111120000_ap_purchase_order_payments.sql`
before starting the updated backend. It preserves existing invoice vouchers,
adds order balances/evidence and nullable order-voucher links, and requires every
voucher to reference exactly one invoice or order. It is safe to run repeatedly.

Using the deployment operator's configured database connection, apply only this
migration rather than a schema push:

```sh
psql -v ON_ERROR_STOP=1 --single-transaction \
  -f packages/db/src/migrations/20261111120000_ap_purchase_order_payments.sql
```

Rebuild the contracts and database packages, then deploy backend and web together.
The registered custom-migration runner also includes this migration for normal
managed deployment workflows. No live database was changed during development.

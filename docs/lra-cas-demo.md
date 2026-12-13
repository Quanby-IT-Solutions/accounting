# LRA CAS demonstration data and accounts

Create an empty local PostgreSQL database named `lra_cas_demo`. Use a PostgreSQL role that owns it, and use the same database URL for the seed, API, and web processes. The seed uses an explicit loopback URL and preserves the working records when you run it again.

Run the same seed command on an initialized demo to add the expanded November and December 2026 fixtures. They include open, partially paid, and paid sales invoices, supplier invoices and vouchers, bank reconciliations, payroll runs, inventory movements, and PPE records. The enrichment runs once per demo database.

```powershell
$env:LRA_CAS_DEMO_DATABASE_URL = 'postgresql://your_local_user:your_local_password@127.0.0.1:5432/lra_cas_demo?sslmode=disable'
pnpm db:seed:lra

$env:DATABASE_URL = $env:LRA_CAS_DEMO_DATABASE_URL
$env:NODE_ENV = 'development'
$env:DB_SSL_MODE = 'disable'
$env:DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT = 'false'
pnpm dev
```

Use the usual local web and API environment settings in the [development guide](../README.md). The default web address is [http://localhost:3001](http://localhost:3001/).

## Sign-in accounts

All accounts below use the local demonstration password `LraCas!Demo2026`.

| Sign-in                      | Workspace access                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| `administrator@lra-cas.test` | Company administration, user access, and all company accounting modules                 |
| `accounting@lra-cas.test`    | Chart of accounts, journal, ledger, trial balance, statements, schedules, and analytics |
| `payables@lra-cas.test`      | Suppliers, purchase invoices, payable vouchers, and disbursements                       |
| `collections@lra-cas.test`   | Customer masterfile, billing, receivables, cash receipts, and sales invoices            |
| `treasury@lra-cas.test`      | Company cash and AP pages                                                               |
| `payroll@lra-cas.test`       | Company-wide payroll and time sheets                                                    |
| `property@lra-cas.test`      | Inventory, product catalog, inventory valuation, and PPE                                |
| `compliance@lra-cas.test`    | Audit trail, tax management, BIR reports, and electronic sales evidence                 |

Bank Statements and Bank Reconciliation use the platform-level Treasury workspace. To open them in this isolated demo, start the app with `PLATFORM_ADMIN_USER_IDS=quanby-user-super-admin` and sign in as `admin@quanby.com` with the same demo password.

## Sample transactions

Most LRA-specific records use December 2026. The baseline dataset includes additional 2026 periods.

| Module                                      | Record to open                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chart of Accounts and Journal Entry Voucher | `JEV-LRA-0001` is prepaid insurance, `0002` a services accrual, `0003` a non-cash expense release, `0004` a correction, and `0005` a draft depreciation adjustment.                       |
| Books and general ledger                    | Search `JEV-INV-LRA-0001`, `JEV-CR-LRA-0001`, and the `JEV-PI-LRA` and `JEV-DV-LRA` references in December 2026.                                                                          |
| AP and cash disbursement                    | `DV-LRA-0001` is a paid check, `DV-LRA-0002` is a paid ADA, and `DV-LRA-0003` awaits approval against posted supplier invoice `PI-LRA-0003`.                                              |
| Customer, AR, and cash receipts             | `LRA-CUST-001` has invoice `980001` for ₱1,120, one ₱400 collection with reference `CR-LRA-0001`, and a ₱720 open balance.                                                                |
| Billing and Order of Payment                | Open invoice `INV-LRA-0001` in Accounts Receivable to download `OP-INV-LRA-0001` for the ₱720 remaining balance. The separate platform billing screen includes sent bill `BILL-LRA-0001`. |
| Bank management                             | LRA Demo Operating Account has a December session and three linked movements for the check, ADA, and collection. Main Operating Account has older open, review, and closed sessions.      |
| Payroll and remittances                     | `PAY-LRA-0001` has a linked accrual, net pay, a posted GSIS remittance, and ₱500 PhilHealth due. `PAY-LRA-0002` is a draft for a second user to approve.                                  |
| Inventory                                   | `LRA-STK-001` has a six-box stock receipt, a two-box issue, and four boxes on hand at ₱120 each. The reorder level is five.                                                               |
| Property and equipment                      | `LRA-IT-001` has a linked acquisition, transfer `PTR-LRA-0001`, and a 60-month schedule of ₱900 per month.                                                                                |
| Statements, schedules, and analytics        | Review the earlier saved trial balances and statement runs, or generate December 2026 from the new ledger postings. `SCH-LRA-0001` tracks the receivables aging report.                   |
| Tax and reporting                           | The baseline includes VAT, percentage tax, withholding, and documentary stamp tax examples. December 2026 source lines include the LRA invoice and purchases.                             |
| System controls                             | The audit trail records demo initialization and sample accounting activity. User Management holds the company administrator and seven page-scoped staff accounts.                         |
| Electronic invoicing and sales reporting    | Invoice `980001` has an immutable certification-format snapshot and stops at Configuration Required. Use Sales Invoice → Electronic Sales Report with December 2026 selected.             |

In the December session for LRA Demo Operating Account, import the [sample bank statement](lra-cas-demo-bank-statement.csv) and pull book items from Treasury to match each statement reference.

For stock received against a procurement document, enter its reference when registering an item or recording the receipt. The legacy inspection-report import depends on the procurement endpoint. The standalone demo supports entry by document reference.

The demo uses synthetic parties, banking references, taxpayer registration information, and amounts. EIS certification and production filing require separate authorized BIR settings and approved taxpayer information.

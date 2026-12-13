# LRA computerized accounting system flowchart

The diagrams describe the source documents, posting steps, and reports in the `lra_cas` workspace. Portal registration, filing, and agency review are external steps.

## Billing, collections, and disbursements

```mermaid
flowchart LR
  Customer[Customer masterfile] --> Invoice[Issue billing or sales invoice]
  Setup[Company registration, chart of accounts, document series, tax setup] --> Invoice
  Invoice --> TaxLines[VAT or non-VAT, discount and tax lines]
  TaxLines --> Cash{Cash or charge sale}
  Cash -->|Charge| AR[Accounts Receivable and aging]
  AR --> OP[Download Order of Payment]
  OP --> Receipt[Record collection and issue payment receipt]
  AR --> Adjustment[Post returns, refunds or credit adjustments]
  Adjustment --> AR
  Cash -->|Cash| Receipt
  Receipt --> CashReport[Cash Receipts Journal and daily cash report]
  CashReport --> Deposit[Record validated bank deposit or cash movement]
  Supplier[Supplier masterfile] --> AP[Purchase invoice, supplier expense and AP aging]
  Setup --> AP
  AP --> PostedAP[Post supplier invoice to the General Ledger]
  PostedAP --> APVoucher[Download the Accounts Payable Voucher]
  AP --> DV[Prepare Disbursement Voucher]
  DV --> Approve{Voucher approval}
  Approve -->|Approved| Pay[Post payment with bank and reference]
  Pay --> Check[Check Register and Check Disbursement Journal]
  Pay --> ADA[Authority to Debit Account register]
  Pay --> CD[Cash Disbursements Journal]
  Deposit --> Bank[Treasury bank register]
  Pay -->|Link posted journal reference| Bank
  Receipt -->|Register posted journal reference| Bank
  Statement[Import bank statement CSV] --> Reconcile[Match in bank reconciliation]
  Bank --> Reconcile
  Reconcile --> Close[Validate and close period]
  Close --> BankReport[Bank and reconciliation reports]
```

## Payroll, inventory, property, and the ledger

```mermaid
flowchart LR
  CoaImport[Import company account codes from CSV] --> COA[Chart of accounts and open period]
  COA --> JEV[Journal Entry Voucher]
  Manual[Accruals, prepayments, adjustments and noncash entries] --> JEV
  JEV --> Review[Independent review and posting]
  Employee[Employee masterfile] --> Run[Prepare payroll and record statutory deductions]
  Run --> Approve[Independent payroll approval]
  Approve --> Accrual[Post payroll expense and payables]
  Accrual --> Pay[Record net pay and statutory remittances]
  Inventory[Inventory item masterfile] --> Movement[Record and reference receipts and issues]
  Movement --> Stock[Stock valuation, reorder alerts and inventory ledger]
  Inventory --> Asset[Register PPE asset and link inventory reference]
  Asset --> Custody[Transfers and custody history]
  Asset --> Schedule[Depreciation schedule]
  Schedule --> Dep[Post monthly depreciation]
  Asset --> Dispose[Record disposal]
  Custody --> Card[PPE Ledger Card]
  Dep --> Card
  Dispose --> Card
  SalesAP[Posted billing, AP, collections, and disbursements] --> GL[Canonical General Ledger]
  Review --> GL
  Accrual --> GL
  Pay --> GL
  Dep --> GL
  Dispose --> GL
  GL --> Books[General Ledger, General Journal and source journal books]
  GL --> Reports[Trial balance, financial statements and reporting schedules]
  GL --> Subsidiary[Account, branch, customer and supplier ledger filters]
  Reports --> BI[Financial highlights and management reporting]
```

## Tax, electronic invoicing, and audit

```mermaid
flowchart LR
  AR[Issued invoice, collections and sales adjustments] --> Sources[Canonical sales and purchase tax sources]
  AP[Posted supplier invoice and voucher evidence] --> Sources
  Sources --> Recon[Tax reconciliation and supporting schedules]
  Recon --> Forms[VAT, percentage, withholding and documentary stamp workflows]
  Forms --> Export[Download configured filing reports or working papers]
  Export --> Filing[Authorized officer reviews and files externally]
  AR --> JSON[Capture the posted invoice and buyer snapshot]
  Registration[Company tax profile and BIR onboarding] --> Connector{Certification enabled and configured?}
  JSON --> EIS[Store the snapshot and queue the invoice]
  EIS --> Connector
  Connector -->|Setup needed| SetupStatus[Show pending setup in the sales report]
  Connector -->|Ready| Format[Validate CAS JSON and check invoice totals]
  Format -->|Invalid| Review[Hold for review]
  Format -->|Valid| Send[Authenticate and send signed, encrypted documents]
  Send --> Receipt[Match the receiving acknowledgment to the submission ID]
  Receipt --> Result[Request the final result for that submission ID]
  Result --> Ack[Store document outcomes and attempt history]
  Result -->|Recoverable error| Retry[Schedule the next permitted attempt]
  Retry --> EIS
  Ack --> SalesReport[Electronic sales report and export]
  SetupStatus --> SalesReport
  Review --> SalesReport
  EIS --> SalesReport
  Users[Company users and page grants] --> Ops[Authorized transaction and reporting actions]
  Ops --> Audit[Audit events with actor and timestamp]
  Recon --> Audit
  SalesReport --> Audit
  Audit --> Extraction[Scoped reports and audit exports]
  Archive[Company records, backups and retention procedures] --> Extraction
```

## Run through the demo

1. Sign in as the administrator to orient yourself. Use the accounting, payables, collections, treasury, payroll, property, and compliance logins to exercise each assigned role. See [demo setup and fixtures](lra-cas-demo.md).
2. Start with the December demo charge invoice in Accounts Receivable. Download its Order of Payment, follow the invoice reference to Receipts, and record a collection. Check the updated receivable balance and cash journal.
3. Open Purchase Orders or Accounts Payable for the supplier transaction. Prepare a voucher in Payments, approve it with a second authorized user, and then post it. Inspect the corresponding bank register and disbursement book.
4. Open General Ledger from the source journal, download the JEV, and trace the amounts to Trial Balance or Financial Statements. Use the General Journal for manual JEV review, posting, reversal and exports.
5. In Payroll and Remittances, use two company-wide payroll users to prepare and approve a run. Post it, record settlements, and trace the resulting JEVs. In Inventory Item, record a movement and check the ledger. In Property, Plant and Equipment, open the example asset, schedule and ledger card.
6. In Tax Management, open Source Lines and the reconciliation schedule. Open Electronic Sales Report from Sales Invoice to trace local submission statuses and acknowledgment attempts.

## Functional modules and evidence

| Bid section | Workspace entry point and evidence                                                                                                                                                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1.1       | **Chart of Accounts → General Journal → JEV.** Manual entries support accruals, prepayments, corrections and other noncash postings. Posted entries and reversals keep their source references. JEV PDFs are also available from consolidated ledger lines.                                                            |
| 5.1.2       | **General Ledger**, **General Journal**, **Cash Receipts Journal**, **Cash Disbursements Journal**, and the **Check** instrument view. Download the appropriate book export and print it for review.                                                                                                                   |
| 5.1.3       | **Accounts Payable → Purchase Invoices.** Open a posted supplier invoice to download its Accounts Payable Voucher. Use the purchase orders, expense tracking, aging and payment views for related transactions. |
| 5.1.4       | **Customers → Accounts Receivable → Receipts.** Receivables use posted invoice, collection and adjustment data for balances and aging.                                                                                                                                                                                 |
| 5.1.5       | **Sales Invoice → Accounts Receivable → Order of Payment.** The downloaded order uses the current outstanding amount, taking posted adjustments and collections into account.                                                                                                                                          |
| 5.1.6       | **Cash Receipts Journal** supplies dated cash reporting. **Payments** shows approved vouchers, check and ADA records. **Treasury** and **Reconciliation** cover bank accounts, statement CSV import, matching and closing. The current bank workspace requires designated platform access.                             |
| 5.1.7       | **Payroll and Remittances.** Employee masterfile, basic pay and other compensation, entered GSIS/SSS/PhilHealth/Pag-IBIG/withholding deductions, approved payroll posting, payment and remittance journals. Payroll staff supply assessed deduction amounts.                                                           |
| 5.1.8       | **Inventory Item** provides serialized stock, receipt and issue movements, at-cost valuation, reorder monitoring and the inventory ledger. **Property, Plant and Equipment** holds asset references, transfers, disposals, depreciation and ledger cards.                                                              |
| 5.1.9       | **Financial Statements**, **BI Analytics**, **Schedules**, and **General Ledger → Subsidiary ledger**. Choose the account, period and transaction dimensions, then customize the working-paper title and columns.                                                                                                      |
| 5.1.10      | **Tax Management → Source Lines** provides reconciliation detail and export. **BIR Forms** contains VAT, percentage tax, withholding, and documentary stamp tax workflows. Documentary stamp tax requires selection of the applicable instrument treatment and rate.                                                   |
| 5.1.11      | **User Management**, **Audit Trail**, and **Backup and Disaster Recovery**. Company access and operations are checked server-side.                                                                                                                                                                                     |
| 5.1.12      | **Chart of Accounts** imports validated company accounts from CSV and exports its account list. **Reconciliation** imports statements. **Books**, **Financial Statements**, and **Accounting Audit** provide configured exports and scoped extracts. Customize title and columns in the ledger and tax working papers. |
| 5.1.13      | **Sales Invoice → Electronic Sales Report** gives current local queue and attempt status, filtering, failed submission details and CSV export. **Customers** provides the masterfile.                                                                                                                                  |
| 5.1.14      | **Company Profile**, **Sales Invoice** and **Electronic Sales Report** provide registration facts, invoice generation, the configured EIS connector, and stored acknowledgments and errors. BIR onboarding and production acceptance occur externally.                                                                 |

## Deployment and agency acceptance

The bidding document sections 5.1.1 through 5.1.14 define the implementation scope. COA form approval and retention procedures require agency review. BIR filing and EIS acceptance require the agency's registrations, current approved formats, and connection credentials. The demo uses synthetic records and a disabled outbound EIS connector. [COA Circular 2015-007](https://www.coa.gov.ph/wpfd_file/coa-circular-no-2015-007-october-22-2015/) · [BIR EIS certification portal](https://eis-cert.bir.gov.ph/) · [LRA Citizen’s Charter](https://lra.gov.ph/wp-content/uploads/2025/05/LRA-CC-2025-1st-Edition_cc.pdf#page=81)

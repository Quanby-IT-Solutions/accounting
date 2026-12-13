# Payroll UI API integration

The payroll UI currently connects only to the existing company-scoped payroll summary collection:

- `GET /api/v1/accounting-records/payroll` lists saved run summaries.
- `POST /api/v1/accounting-records/payroll` creates a draft period summary. The backend validates the period metadata and rejects overlapping runs of the same payroll type.

This collection is not a payroll calculation service. It does not contain employee compensation, calculate deductions, produce payslips, approve or lock runs, or release payments. The UI therefore creates draft periods only and displays no draft totals. Review, approval, lock, release, and export actions must remain unavailable until the corresponding backend workflow authorizes them.

## Contracts required before enabling the remaining UI actions

| Workflow              | Required authenticated, company-scoped API data/actions                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access and employees  | Employee lookup, current employee identity, role and permission claims                                                                                  |
| Setup and pay records | Payroll settings, pay components, approved statutory rates and effective dates, employee pay basis and masked bank details, approver and audit metadata |
| Run calculation       | Run detail, compute, employee itemization, statutory and loan deductions, exceptions, blocking disputes, and server-provided workflow actions           |
| Approval and lock     | Review, approve, and lock commands that validate server state, record actor/time, return the updated run, and reject invalid or duplicate transitions   |
| Payslips              | Employee-scoped released slip list/detail, employer contributions, and permission-checked print/download                                                |
| Imports               | Versioned workbook templates, read-only row validation, commit semantics, batch history/detail, and supported rollback                                  |
| Absence disputes      | Eligible absences, dispute submission/history, evidence upload rules, reviewer inbox/detail/decision, and run recalculation                             |
| Employee pay records  | Loan balances/schedules, approved step-increment policy and preview, final-pay clearance and calculation/release                                        |
| Service records       | HR service history, record generation, eligible signers, signing evidence, status, and print/document output                                            |
| Reports and audit     | Annual tax forms, payroll register/remittance/bank exports, verified layout status, and permission-filtered audit search                                |

All payroll mutation endpoints must enforce authentication, company scope, permissions, optimistic concurrency where records can change, and audit attribution on the server. UI visibility alone is not an authorization check. Monetary rules, statutory rates, bank layouts, date conventions, and official output formats must come from approved organization configuration and must not be inferred from example values.

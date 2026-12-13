# Payroll UI API integration

Payroll Planning uses the company-scoped payroll summary collection:

- `GET /api/v1/accounting-records/payroll` lists saved run summaries.
- `POST /api/v1/accounting-records/payroll` creates a draft period summary. The backend validates the period metadata and rejects overlapping runs of the same payroll type.

Payroll plans store period metadata. From a saved draft, **Prepare this period** opens Payroll Runs with the period start, end, and suggested posting date prefilled. The preparer selects employees, enters pay and withholding amounts, and maps the posting accounts before saving the run.

Payroll Runs, Employee Masterfile, and Payroll Remittances use `GET /api/v1/payroll` for the company workspace and `POST /api/v1/payroll` for employee maintenance, run preparation, approval, posting, payment, and remittance. The service requires a separate approver and posts the accrual and settlements to the accounting ledger.

## Contracts required before enabling the remaining UI actions

| Workflow              | Required authenticated, company-scoped API data/actions                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access and employees  | Employee lookup, current employee identity, role and permission claims                                                                                  |
| Setup and pay records | Payroll settings, pay components, approved statutory rates and effective dates, employee pay basis and masked bank details, approver and audit metadata |
| Run calculation       | Configured statutory rate calculation, loan deductions, exceptions, and blocking dispute checks                                                         |
| Approval and lock     | Locking and release rules for HR and employee self-service                                                                                              |
| Payslips              | Employee-scoped released slip list/detail, employer contributions, and permission-checked print/download                                                |
| Imports               | Versioned workbook templates, read-only row validation, commit semantics, batch history/detail, and supported rollback                                  |
| Absence disputes      | Eligible absences, dispute submission/history, evidence upload rules, reviewer inbox/detail/decision, and run recalculation                             |
| Employee pay records  | Loan balances/schedules, approved step-increment policy and preview, final-pay clearance and calculation/release                                        |
| Service records       | HR service history, record generation, eligible signers, signing evidence, status, and print/document output                                            |
| Reports and audit     | Annual tax forms, payroll register/remittance/bank exports, verified layout status, and permission-filtered audit search                                |

All payroll mutation endpoints must enforce authentication, company scope, permissions, optimistic concurrency where records can change, and audit attribution on the server. UI visibility alone is not an authorization check. Monetary rules, statutory rates, bank layouts, date conventions, and official output formats must come from approved organization configuration and must not be inferred from example values.

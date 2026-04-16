# Financial Management Module Catalog

## Status Legend

- `existing`: already data-backed and actively implemented
- `partial`: implemented but still generic, transitional, or missing key workflow depth
- `placeholder`: page exists but is currently mock, thin, or collection-backed without domain-specific structure
- `missing`: not yet represented in the repo

## Module Matrix

| Area | Module | Business Purpose | Primary Roles | Upstream Dependencies | Downstream Dependencies | Current Repo Status | Delivery Phase |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Finance Core | General Ledger | Manage chart of accounts, journal entries, and period-end close control | accounting, superadmin | accounts maintenance, AP, AR, tax, reconciliation | financial reporting, audit | `partial` | Phase 2-4 |
| Finance Core | Accounts Payable | Streamline invoice matching, payable approvals, and payment readiness | accounting, superadmin | purchase orders, delivery receipts, suppliers | disbursement, GL, treasury | `partial` | Phase 2-4 |
| Finance Core | Accounts Receivable | Monitor receivables, billing status, and aging for collection follow-through | accounting, superadmin | billing, collections, customer/member master data | GL, reporting, reconciliation | `partial` | Phase 2-4 |
| Finance Core | Accounts Maintenance | Govern chart-of-accounts stewardship and ledger code lifecycle | accounting, superadmin | departments, finance policies | GL, reporting, budgeting | `partial` | Phase 4 |
| Finance Core | Budget Proposals | Prepare annual and supplemental budget proposals | accounting, superadmin | departments, fiscal years, chart of accounts | budget allocations, fund releases | `partial` | Phase 2 |
| Finance Core | Budget Allocations | Distribute approved budget ceilings by office and program | accounting, superadmin | budget proposals, departments | fund releases, expenditures | `partial` | Phase 2 |
| Finance Core | Fund Releases | Track approved release of funds and link to procurement | accounting, superadmin | budget allocations, purchase requests | obligation requests, purchase orders, expenditures | `partial` | Phase 2-3 |
| Finance Core | Revenue Collections | Monitor collections by source, period, and accountable office | accounting, superadmin | fund sources, departments | expenditure review, audit | `partial` | Phase 2 |
| Finance Core | Expenditure Reports | Monitor disbursements and spending performance | accounting, superadmin | fund releases, purchase orders, delivery receipts | audit reports, dashboard | `partial` | Phase 2-3 |
| Finance Core | Audit Reports | Capture observations, exceptions, and review outcomes | accounting, superadmin | expenditures, collections, inventory/property modules | management actions, dashboards | `partial` | Phase 2 |
| Finance Core | Finance / Treasury | Monitor cash positions, bank balances, and release utilization | accounting, superadmin | fund releases, reconciliations, bank data | disbursement planning, reporting | `partial` | Phase 2-4 |
| Finance Core | Tax Management | Calculate tax obligations and track compliance work items | accounting, superadmin | AP, payroll integrations, policy tables | GL, reporting, audit | `partial` | Phase 4 |
| Finance Core | Reconciliation | Import and match bank and finance datasets for exception resolution | accounting, superadmin | GL, treasury, collections | reporting, audit, treasury | `partial` | Phase 4 |
| Planning and Procurement | PPMP | Prepare project procurement management plans | enduser, superadmin | departments, item planning | APP, purchase requests | `existing` | Preserve |
| Planning and Procurement | APP | Consolidate annual procurement plans | enduser, superadmin | PPMP | purchase requests, procurement tracking | `existing` | Preserve |
| Planning and Procurement | Purchase Requests | Prepare formal PR documents | enduser, supply, accounting | PPMP, APP, item catalog | obligation requests, purchase orders | `existing` | Preserve/Enhance |
| Planning and Procurement | Obligation Requests | Reserve funds against approved requests | enduser, accounting | purchase requests, fund releases | purchase orders, expenditures | `placeholder` | Phase 3 |
| Planning and Procurement | Supply Purchase Orders | Manage supply-side PO execution | supply, accounting | PR, obligation requests, suppliers | delivery receipts, inspections, expenditures | `placeholder` | Phase 3 |
| Planning and Procurement | Inspection Purchase Orders | Track inspection review of ordered items | inspection | supply purchase orders, delivery receipts | receipt approval, audit | `placeholder` | Phase 3 |
| Planning and Procurement | Delivery Receipts | Record delivered goods/services against POs | supply, inspection | supply purchase orders, suppliers | receipt approval, inventory, expenditures | `placeholder` | Phase 3 |
| Planning and Procurement | Delivery Tracking | Monitor delivery progress and status | enduser, supply, inspection | purchase orders | receipt, inspection, notifications | `existing` | Preserve |
| Planning and Procurement | Project Procurement Management | Oversee vendor selection, requisitions, procurement packages, and contract progress | accounting, supply, superadmin | PPMP, APP, PR, supplier master | AP, delivery, reporting | `partial` | Phase 3-4 |
| Supply and Inventory | Inventory Items | Maintain stock and catalog visibility | supply, enduser | PR, delivery receipts, item master | issuance, reports | `existing` | Preserve |
| Supply and Inventory | Manage Warehouse | Maintain warehouse setup and operating controls | supply | inventory items | stocking, issuance | `partial` | Phase 4 |
| Supply and Inventory | Supply Stocking | Manage replenishment and stock movements | supply | inventory batches, warehouse | reports, issuance | `placeholder` | Phase 4 |
| Supply and Inventory | Issued Items | Track issuance against requests and RIS | supply, enduser | request items, inventory | accountability, reports | `existing` | Preserve |
| Supply and Inventory | Batch & Expiry Monitoring | Monitor batch aging and expiry risks | supply | inventory batches | notifications, picking | `existing` | Preserve |
| Supply and Inventory | Barcode Operations | Support barcode lookup and traceability | supply | item master, inventory batches | receiving, issuance | `existing` | Preserve |
| Supply and Inventory | Picking Criteria | Apply FIFO/LIFO/FEFO selection rules | supply | inventory batches | issuance, stocking | `existing` | Preserve |
| Asset and Accountability | Asset Acquisition | Record accountable asset acquisition | supply, accounting | purchase requests, delivery receipts | issuance, lifecycle | `partial` | Phase 4 |
| Asset and Accountability | Asset Issuance | Assign assets to users or offices | supply, enduser | asset acquisition | PAR, lifecycle | `partial` | Phase 4 |
| Asset and Accountability | Asset Transfer | Transfer custody between offices/users | supply, accounting | issued assets | audit trail, reports | `partial` | Phase 4 |
| Asset and Accountability | Asset Return | Record returned accountable items | supply, accounting | issued assets | reissue, disposal | `partial` | Phase 4 |
| Asset and Accountability | Asset Pullout | Record temporary removal for repair/maintenance | supply | issued assets | return, disposal | `partial` | Phase 4 |
| Asset and Accountability | Asset Disposal | Track disposal workflows | supply, inspection, accounting | audit trail, unserviceable reports | reports, approvals | `partial` | Phase 4 |
| Asset and Accountability | Asset Lifecycle | Consolidate end-to-end asset movement | supply, accounting, superadmin | acquisition, issuance, transfer, return | reporting, audit | `partial` | Phase 4 |
| Asset and Accountability | Depreciation Tracking | Compute and monitor book value and useful life | accounting, supply | inventory batches, asset records | audit, reports | `existing` | Preserve/Enhance |
| Asset and Accountability | Asset Audit Trail | Record accountable changes and traceability | superadmin, accounting | asset lifecycle | audit reports | `partial` | Phase 4 |
| Reporting and Analytics | Business Intelligence and Analytics | Provide dashboards, KPIs, and predictive insight workspaces | accounting, superadmin | finance core, procurement, inventory | management review | `partial` | Phase 4 |
| Reporting and Analytics | Financial Reporting and Other Reports Generation | Generate statements, schedules, and consolidated reporting packages | accounting, superadmin | GL, AP, AR, treasury, finance core | executive review, audit | `existing` | Preserve/Enhance |
| Reporting and Analytics | Billing and Collections | Cover invoicing, collection status, and payment tracking workspaces | accounting, superadmin | AR, revenue collections | GL, treasury, reporting | `partial` | Phase 4 |
| Governance | Users | Manage accounts and roles | superadmin | departments | all modules | `existing` | Preserve |
| Governance | Departments | Manage organizational ownership | superadmin | none | all modules | `existing` | Preserve |
| Governance | Approval Sequence | Configure role-based approvals | superadmin | users, roles | finance, procurement, reports | `existing` | Preserve/Enhance |
| Governance | Workflow / Task Management | Route finance tasks and track approvals and execution | accounting, superadmin | approval sequence, users | all transactional modules | `existing` | Preserve/Enhance |
| Governance | User Access and Management | Control profiles, roles, and permissions | superadmin | departments | all modules | `existing` | Preserve |
| Governance | System Configurability | Tailor system behavior and references without code changes | superadmin | settings, departments, reference tables | all modules | `existing` | Preserve/Enhance |
| Governance | Integration Capabilities | Track FMIS communication with external systems and interfaces | superadmin, accounting | finance datasets, external platforms | reconciliation, tax, BI | `partial` | Phase 4 |
| Governance | Security and Audit Trail | Safeguard financial data and maintain detailed logs | superadmin, accounting | users, auth, activity logs | audit, compliance review | `existing` | Preserve/Enhance |
| Governance | Notifications | Notify users about pending actions and status changes | all roles | workflow events | dashboards, action queues | `existing` | Preserve/Enhance |
| Governance | Audit Trails | Provide operational visibility and traceability | superadmin | all modules | governance review | `existing` | Preserve |
| Governance | Shared Suppliers Directory | Centralize supplier references | supply, accounting | none | POs, delivery, finance | `existing` | Preserve |
| Governance | Settings | Provide system preferences and configuration | all roles | users | all modules | `existing` | Preserve |
| Governance | Dashboard and Compile Reports | Cross-module visibility and consolidated outputs | superadmin, accounting, supply | finance, reports, approvals | management review | `existing` | Preserve/Enhance |

## Repo Notes

- The deprecated `lguFms` implementation is a shared starter and not the long-term finance-core model.
- The `/lgu/fms` route should act as the finance hub and entry point into the six dedicated finance modules.
- Placeholder operational pages can be made immediately usable through persistent collection-backed state while deeper normalization is phased in later.

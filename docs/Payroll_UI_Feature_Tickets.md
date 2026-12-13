# Payroll Module UI Ticket Backlog

This backlog describes the payroll user interface in the current HRIS so it can be implemented in a separate application/repository. Tickets are written to be copied into Jira, GitHub Issues, or another tracker. They cover UI work and the API integration points the target application will need; they do not assume the other system uses the same framework or routes.

## Epic: Bring Payroll Operations into the Target HRIS

**Goal:** Let payroll staff configure, prepare, review, approve, and report payroll, while employees can view payslips, dispute absences, and follow their payroll records.

**Source reference:** [Quanby HRIS Payroll Module Brochure](../frontend/public/assets/Quanby%20HRIS%20Payroll%20Module%20Brochure.docx) contains the feature inventory and screen captures. The captures come from local development and use empty or synthetic data.

**UI integration rule:** Build each page against a typed service/API adapter. The target app should provide real employee, payroll, permission, and workflow data before enabling save, approve, lock, or release actions. Do not treat demo values as payroll policy.

## Suggested implementation order

1. Shared navigation and page states
2. Payroll setup and employee pay data
3. Payroll run creation, calculation review, and approval
4. Employee payslips
5. Payroll imports
6. Absence dispute submission and review
7. Loans, step increments, and final pay
8. Service records and signing
9. Annual tax, exports, and audit

---

## PUI-01 — Payroll navigation and shared UI patterns

**Priority:** P0 · **Type:** UI foundation

**User story:** As a payroll user, I want a consistent payroll workspace and navigation so I can reach payroll tasks without losing context.

**Scope:** Add the Payroll navigation group and shared page header, breadcrumbs, tables, status badges, form controls, pagination, loading skeletons, empty states, error states, and confirmation dialogs. Menu visibility must follow the target app's permissions.

**Acceptance criteria:**

- Navigation exposes My Payslips, Payroll Runs, Payroll Imports, Absence Disputes, Dispute Review Inbox, Employee Pay Records, Service Records, and Reports & Settings according to access rights.
- Active page and expanded group are clear; navigation works on desktop and narrow screens.
- Tables and forms use the host app's design system and show loading, no-results, error, and permission-denied states.
- Destructive or irreversible actions require a confirmation that names the action.
- No payroll data or action is made available solely by hiding a UI element; the backend remains responsible for authorization.

**Dependencies:** Host app shell, authentication, permission model, design system.

## PUI-02 — Payroll setup and employee pay configuration

**Priority:** P0 · **Type:** Admin UI

**User story:** As an authorized payroll administrator, I want to maintain payroll rules and employee pay details so runs use approved, current configuration.

**Scope:** Payroll Settings / Setup and Employee Pay sections. Include general rules, salary schedules, pay components, statutory tables, bank/export configuration, signatories, employee pay basis, bank details, and review of settings that still need approval.

**Acceptance criteria:**

- Settings are grouped into clear sections with a visible save state and unsaved-change handling.
- Administrators can view and edit permitted settings, validate required values, save, and see the saved result.
- Provisional or unapproved rates/layouts are visibly identified and cannot be represented as approved.
- Employee pay records are searchable and show the employee's pay basis, assignment, and bank data with permission-appropriate masking.
- Changes display who changed them and when, using audit data from the API.

**Dependencies:** Payroll settings, employee pay, bank, signatory, and audit APIs; approved policy/rate data.

## PUI-03 — Payroll runs list and run creation

**Priority:** P0 · **Type:** Payroll operations

**User story:** As payroll staff, I want to create and find payroll runs by period and payroll type.

**Scope:** Payroll Runs list and create-run form.

**Acceptance criteria:**

- Run form captures pay frequency, year, month, pay period, and payroll type; invalid period combinations are blocked with field-level explanations.
- Creating a run creates a draft and does not imply that payroll has been computed.
- Run list shows run identifier, period, status, net amount when available, and available actions.
- User can open a run and see appropriate empty, loading, error, and permission states.
- Duplicate or overlapping periods are handled using API responses and communicated clearly.

**Dependencies:** Payroll run list/create APIs and payroll permissions.

## PUI-04 — Payroll run calculation review and workflow actions

**Priority:** P0 · **Type:** Payroll operations

**User story:** As a reviewer or approver, I want to inspect calculated employee pay and exceptions before approving or locking a run.

**Scope:** Run details with Payslips, Register, and Exports tabs; employee breakdown side panel; exception filters; review, approve, and lock action bar.

**Acceptance criteria:**

- Run header shows period, payroll type, status, totals, and next available workflow action.
- Employee table supports search/filter and displays gross, deductions, net, and exceptions without exposing data outside permissions.
- Employee detail shows itemized earnings, deductions, statutory shares, loan deductions, and net pay from the API.
- Review, approve, and lock actions are only available when the server says they are allowed; each action has a clear confirmation and result message.
- A pending dispute or blocking exception is shown with a link to resolve it; UI does not bypass server validation.
- Status changes refresh the run and affected totals.

**Dependencies:** Run detail, computation, payslip breakdown, exception, and workflow APIs.

## PUI-05 — Employee payslip list and payslip detail

**Priority:** P0 · **Type:** Employee self-service

**User story:** As an employee, I want to review my own payslips and understand each earning and deduction.

**Scope:** My Payslips list and individual payslip detail/document view.

**Acceptance criteria:**

- Employee sees only their own authorized payslips.
- List shows pay period, run, gross, deductions, net, and whether the slip is pending or released.
- Unapproved amounts are not presented as final pay; pending slips clearly explain their status.
- Detail shows itemized earnings, deductions, employer contributions where applicable, and net pay.
- Print/download uses the target application's approved document layout and respects access rules.

**Dependencies:** Employee payslip list/detail APIs; document/print policy.

## PUI-06 — Payroll imports and batch review

**Priority:** P1 · **Type:** Admin workflow

**User story:** As an authorized payroll administrator, I want to import opening balances from a workbook and fix row errors before saving.

**Scope:** Import type selection for leave balances, year-to-date tax, and loan balances; template download; workbook upload; validate/preview; commit; recent import details; rollback when available.

**Acceptance criteria:**

- Each import type explains saved columns, reference-only columns, date/number formats, and download template.
- Upload accepts supported workbook types and shows filename, size, and replace/remove controls.
- Validate is read-only and presents row number, employee code, parsed values, and field-specific issues.
- Save is enabled only when the API reports that the batch is valid and committable; duplicate employee or conflicting data is surfaced.
- Recent imports show type, filename, rows, status, timestamp, and a view-details action; rollback appears only when supported and allowed.
- All success/error states distinguish “validated” from “saved.”

**Dependencies:** Template, validate, commit, import history/detail, and rollback APIs; workbook parsing contract.

## PUI-07 — Employee absence disputes

**Priority:** P1 · **Type:** Employee self-service

**User story:** As an employee, I want to dispute an absence deduction and attach proof before payroll is locked.

**Scope:** Absence dates from payroll runs, dispute form, proof attachment, and dispute history.

**Acceptance criteria:**

- Employee sees eligible absent dates, period/run, DTR source, deduction, payroll status, and dispute status.
- Dispute action is disabled after the run is locked or when the API says the date is ineligible.
- Submission requires an explanation and supports the allowed evidence file types and size limits.
- Existing submissions display pending/approved/rejected state, submission time, reviewer decision/note when available, and attached proof.
- The page supports pagination and filtering without losing the active employee context.

**Dependencies:** Eligible absence list, dispute submit/history, file storage, and permission APIs.

## PUI-08 — Dispute review inbox

**Priority:** P1 · **Type:** Reviewer workflow

**User story:** As an authorized reviewer, I want to inspect absence disputes and record an explicit decision before payroll approval or lock.

**Scope:** Inbox summary counts, status filters, search, details side panel, decision note, approve/reject actions, reviewer identity.

**Acceptance criteria:**

- Inbox lists employee, department, absent date, run/period, deduction, status, and submitted time.
- Details show employee explanation, evidence preview/download, payroll context, and prior decision if one exists.
- Reviewer identity and decision timestamp are recorded by the API and shown in the details after a decision.
- Approve or reject cannot be submitted until a review decision is explicitly selected; rejection requires the configured note.
- Approved disputes trigger/refetch the recalculated run state; pending disputes remain visibly blocking when appropriate.

**Dependencies:** Dispute inbox/detail/decision APIs; file preview; authenticated reviewer identity.

## PUI-09 — Employee pay records: loans, step increments, and final pay

**Priority:** P1 · **Type:** Payroll operations

**User story:** As payroll staff, I want employee loan schedules, increment previews, and final-pay cases in one searchable area.

**Scope:** Employee Pay Records tabs: Loans, Step Increments, and Final Pay.

**Acceptance criteria:**

- Loans tab searches by employee name, employee number, or position; shows lender/type, reference, balance, installment, and schedule.
- Loan results are paginated with 5 rows by default and page-size choices of 5, 10, 15, and 20.
- Step Increment tab shows due employees and proposed effective date/back pay; it clearly communicates when the feature is disabled or missing approved policy data.
- Final Pay tab shows clearance status, prefilled calculation, reviewable components, and a blocked/released state from the API.
- Save, release, or adjustment controls follow server permissions and workflow state.

**Dependencies:** Loan balances/schedules, step-increment preview/configuration, final-pay and clearance APIs.

## PUI-10 — Service records and signature workflow

**Priority:** P2 · **Type:** Employee records

**User story:** As HR/payroll staff, I want to build service records and route them for certification signatures.

**Scope:** Service Record workspace, To Sign inbox, signing form, Sent list, print view.

**Acceptance criteria:**

- Employee search loads service history and displays the record fields available from the HR API.
- Missing HR fields are identified rather than silently filled with guessed values.
- Authorized users can build/print a record and route it to an eligible signer.
- Signer can inspect the record, apply the supported signature action, and return/cancel with a reason where required.
- Sent and To Sign views show current status, signer, timestamps, and actions allowed by the server.

**Dependencies:** Service record build, signer routing, signature, status, and print/document APIs.

## PUI-11 — Reports, annual tax, exports, and payroll audit

**Priority:** P2 · **Type:** Reporting/admin

**User story:** As payroll staff, I want to prepare payroll reports and outputs and inspect the audit trail.

**Scope:** Annual Tax, payroll run exports/remittances, bank export review, Payroll Audit.

**Acceptance criteria:**

- Annual tax page lists available employee forms and annual reports with year and status filters.
- Payroll exports identify output type, period, record count, readiness, and download action.
- Unverified bank/remittance layouts are marked pending configuration and cannot be represented as reconciled or accepted.
- Audit view supports filters by date, actor, action, and record and shows only fields allowed by audit permissions.
- Empty, partial, and failed report states explain what input or configuration is missing.

**Dependencies:** Annual tax, register/export, bank layout, remittance, and audit APIs; official agency/bank specifications.

## PUI-12 — Payroll accessibility, responsive behavior, and interaction QA

**Priority:** P2 · **Type:** UI quality

**User story:** As a payroll user, I want the module to remain usable with keyboard, screen reader, and mobile/tablet layouts.

**Acceptance criteria:**

- All forms, menus, dialogs, tabs, tables, filters, and pagination are keyboard operable with visible focus.
- Inputs have labels and validation is announced accessibly.
- Dense tables have a small-screen strategy (responsive columns, horizontal scroll, or card view) that preserves essential identifiers and actions.
- Status is communicated with text as well as color.
- Confirm dialogs, uploads, and side panels work at target breakpoints without clipping primary actions.

**Dependencies:** PUI-01 and the completed payroll pages.

---

## Cross-ticket API contract checklist

Before wiring UI actions, document these API contracts in the target repo:

- Employee lookup and role/permission claims.
- Payroll settings, pay components, statutory rates, and effective dates.
- Run lifecycle: draft/create, compute, exceptions, review, approve, lock, and duplicate-period behavior.
- Payslip list/detail and release visibility.
- Import templates, validation results, commit semantics, batch history, and rollback limits.
- Absence eligibility, dispute submission, attachment storage, reviewer decisions, and recalculation.
- Loan schedules, step-increment policy/feature availability, final-pay clearance.
- Service-record data, signer eligibility, signature evidence, and document generation.
- Annual tax, bank/remittance outputs, audit data, pagination, filtering, and download permissions.

## Overall Definition of Done

- Pages use the target application's components, routing, auth, and API adapter conventions.
- Payroll-sensitive actions are authorized and validated server-side.
- UI displays actionable loading, empty, validation, success, and error states.
- Amounts, dates, currencies, and statuses follow the target organization's approved payroll conventions.
- The brochure's screenshots are used as visual references; no sample employee/payroll data is copied into production.
- The target team confirms official tax, bank, remittance, and payroll policy requirements before enabling production outputs.

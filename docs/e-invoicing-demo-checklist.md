# Quanby E-Invoicing — Version 1: demonstration checklist

Use this with the [current evidence guide](e-invoicing-demo-evidence.md) and [ticket ledger](e-invoicing-tickets.md). It is a preparation/review checklist derived from the [1 December 2026 TWG meeting minutes](https://docs.google.com/document/d/1K_d3QT7LUMCqSKKb8DUKM_QJLDrZxgfGldgA0vtUHIM/edit?tab=t.0), not an official checklist issued or passed by a regulator. A source or synthetic-test result cannot complete a live demonstration, legal-document, or operational-evidence item.

## Review record

| Field                       | Current record                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Product/release             | Quanby E-Invoicing — Version 1; semantic version 1.0.0                                                           |
| Implementation reference    | QEI-001–015; QEI-015 commit `3e1ffc90`. Record the final QEI-016 revision separately; none is asserted deployed. |
| Pack prepared               | 2 December 2026                                                                                                  |
| Source/fixture verification | Selected Node/Jest commands and observed results in the evidence guide.                                          |
| Actual presentation         | Pending: date, approved environment, presenter, audience and recording/minutes reference.                        |
| Official checklist          | Not supplied/verified: authority, exact document/version, complete pages and applicable scope pending.           |
| Evidence custodian/reviewer | Pending assignment; use a protected durable evidence location.                                                   |
| Acceptance decision         | Pending; no engineering check here constitutes external approval.                                                |

For each completed item retain an evidence reference, observed date, responsible owner and reviewer. Check an item only when its specified evidence exists; “implemented”, “fixture passed”, “presented” and “externally accepted” are distinct statuses.

## Before a live demonstration

- [ ] Record an approved isolated environment and synthetic identities, its exact application build/revision and the outbound-integration controls. No production database, credentials, buyer email or BIR endpoint may be substituted by assumption.
- [ ] Assign the presenter, evidence custodian, technical reviewer and decision owner; record date and intended audience. Obtain any separate authorization needed for a test mail transport or source-data operation.
- [ ] Retain the selected database-free command outputs, tool versions, timestamps, exit statuses and SHA-256 values from the [walkthrough](e-invoicing-demo-evidence.md#database-free-synthetic-walkthrough). Do not run setup, seed, reset, push, migration, live PostgreSQL, deployment or service commands from this checklist.
- [ ] Prepare an evidence register that labels each artifact source/fixture/presented/external; retain failures and limitations beside successes. Redact tokens/cookies/passwords and avoid recording real customer information.
- [ ] Obtain the complete official checklist, if applicable, with issuing authority, version/date and all referenced pages. Map each applicable item to a real artifact and reviewer; leave absent pages or unperformed checks pending.

## Architecture and invoice presentation

- [ ] Present the current standalone process diagram and invoice-only module scope from the [guide](e-invoicing-demo-evidence.md#standalone-architecture-and-process). Explain the retained shared database and internal posting providers without claiming an exposed general accounting workspace.
- [ ] Capture company/tax/template setup, current identity and optional reference labels. Show that hidden accounting mappings are not required or cleared and that required tax/benefit facts still gate use.
- [ ] Show registered branch address/TIN, incomplete-identity rejection, server-selected Philippine issue day and a preserved original issue number/date after an issued retry. Label source-paper/device timestamps separately.
- [ ] Identify a saved original snapshot and original PDF by archive ID/hash. If a PDF was regenerated or repaired, label the separate output and its hash instead of calling it byte-identical to the original.
- [ ] Demonstrate an independent buyer link and share-dialog QR with read-only/expiry behavior. Do not claim existing original PDFs gained a QR stamp. Keep live bearer URLs out of shared evidence.
- [ ] Explain SMTP attempt history separately from payment. Use “SMTP accepted” and “No recorded send” correctly; do not report inbox delivery, opening or bounce without provider evidence.
- [ ] Show invoice-linked quantity and price-reduction memos, original reference/reason, duplicate/excess prevention and separate recorded cash refund. Verify exact financial totals; a refund record is not an executed bank transfer and withholding is not cash returned.
- [ ] Show OFF draft capture and online acknowledgement, with no renumbering of issued records. Explain that final disconnected issuance is unavailable and an uncertain live create requires record review rather than a new automatic request.
- [ ] Show the report-only paper source and non-posting copy. Retain the original serial/date and source precision; disclose legacy unknowns. Do not present the copy as a scan, a new legal invoice or an authorized financial replacement.
- [ ] Reconcile applied period/branch/status/SMTP filters, full-filter totals and same-filter CSV. Show draft/void sales exclusions and actual tender refunds separately. Do not call filtered totals AI analytics.

## External identity and IP documents — pending

The [product constants](../packages/contracts/src/product-identity.ts) and current screen/document tests support release-name consistency. They do not establish legal ownership, registration, IP filing, accreditation or permission to use a regulator's marks.

- [ ] Assign the IP/document owner and reviewer; obtain the actual relevant filing/ownership evidence rather than a UI screenshot or source-code header.
- [ ] Record each document's issuer, title, reference/filing number, date, status, rights holder/applicant and applicable software/release. Do not label an application receipt as an approved registration.
- [ ] Confirm with that owner how the registered product name and version correspond to `Quanby E-Invoicing`, `Version 1` and `1.0.0`. Resolve a mismatch explicitly; do not rewrite historical evidence to make it match.
- [ ] Confirm that taxpayer legal name/TIN, provider legal identity and software product identity are separately and correctly represented in application/permit/IP documents.
- [ ] Obtain approval to disclose/redact those documents; attach reviewed copies or protected references, ownership/authority evidence and sign-off. All actual document references and decisions remain pending until supplied.

## BIR schema and integration — gated

- [ ] Present the current hard gate accurately: new BIR capture, enqueue, retry, authentication, submission and inquiry are unavailable. Ordinary invoice archives remain active.
- [ ] Obtain the approved versioned standalone JSON schema/specification, provenance, scope and hash; validate passing/rejection fixtures bound to immutable facts and exact output bytes.
- [ ] Obtain authorized sandbox credentials/endpoint evidence without storing secrets in the pack. Retain measured authoritative acceptance/rejection/timeout/retry outcomes under separate authorization.
- [ ] Complete the [reopening checklist](bir-standalone-integration-gate.md) and a reviewed code change before activation. Legacy `cas-v2.1`, a PDF, an internal JSON snapshot, a mock response or an old accepted certification row cannot complete these items.

## Archive, security and recovery — operational evidence pending

- [ ] Demonstrate authorized company/branch original retrieval and a foreign/restricted denial. Confirm original/version selection and buyer-link expiry independence; do not infer five years of physical storage from metadata.
- [ ] Review deployed database/archive protections, object version/lifecycle/deletion controls, redundancy, capacity, encryption, key custody and monitoring against the [retention policy](archive-retention-policy.md). The capture-based five-year engineering minimum is not a legal expiry or deployment guarantee.
- [ ] Record the current build's security review/retest scope and evidence. The [historical remediation notes](security/vapt-remediation-2026-10.md) and mocked authorization tests do not replace a deployed Version 1 assessment.
- [ ] Assign source-capture, backup, monitoring and recovery owners; verify an actual mutually consistent full shared-database dump plus original/repaired PDFs and attachments, matching object inventories and an independently reviewed capture boundary.
- [ ] Review offsite repository/storage authorization, protected credentials and independently protected recovery keys. Confirm the daily capture/backup/alert schedule is actually deployed; disabled examples and a local encrypted fixture are not this evidence.
- [ ] Retain the exact full snapshot ID, capture ID, manifest hash and file verification receipt. The file wrapper always reports `databaseRestoreVerified: false`; record any separately validated actual database restore in its own evidence record.
- [ ] Conduct the separately approved isolated database/object/application recovery drill in the [runbook](encrypted-backup-recovery.md), including key recovery, authenticated document retrieval, source/hash reconciliation and company/branch denial checks. Measure from recovery decision through usable application access for the eight-hour RTO and verify the recovery point is within 24 hours. Record failures/partial results without marking the targets achieved.
- [ ] Confirm subscriber access, export/retrieval and retention responsibilities after termination with the business/policy owner. No offboarding access promise or BIR notification timetable is approved by this pack.

## Presentation closeout

- [ ] Record what was actually shown versus discussed, including failed/blocked steps, the closed BIR boundary and unresolved operational/external evidence.
- [ ] Store sanitized screenshots/recording, selected PDF/CSV hashes, logs and artifact provenance with stable evidence references. Avoid relying on temporary local fixture paths as the only record.
- [ ] Link the actual presentation minutes and any received official checklist response; identify issuer, scope and date without expanding an acceptance beyond its wording.
- [ ] Confirm pricing/free-volume/buyer-access and termination decisions separately under QEI-017. Do not activate billing, deletion, notifications or access changes from this checklist.
- [ ] Have the responsible reviewer sign the evidence register and retain explicit pending owners/actions. Keep source/fixture pass results separate from presentation completion and formal approval.

# Source and persistence contracts

Version 1 · 3 November 2026 · Proposed schema, not implemented tables

[Implementation specification](implementation-spec.md) · [Form inventory](README.md)

## Common types and invariants

`UUID` is a generated UUID; existing company IDs remain text, existing branch/form/report IDs remain integers. `LocalDate` is a validated ISO `YYYY-MM-DD`, not an arbitrary string. Timestamps are UTC `timestamptz`. `Money` is a decimal string with exactly two fractional digits, absolute value at most `999999999999.99`; use `numeric(16,2)` in SQL. A `WholePeso` is a signed integer decimal string. `RatePercent` is a decimal string from 0 to 100 with at most four fractional digits: `3` means 3%, not 300%. Convert existing fractional tax configuration rates exactly once at the adapter boundary.

Use integer cents/rational arithmetic or the existing exact decimal helpers after validation. Do not use permissive parsers that turn invalid values into zero. Aggregate cents by printed line, then half-up round that line at its declared precision. For whole-peso forms preserve raw cents in provenance, round each printed input line once, and calculate displayed totals from displayed inputs. Explicit signed adjustment fields allow negatives; income/base/payment fields are nonnegative unless their schema explicitly models a reversal. Return a negative payable as an overpayment, never a negative payment instruction. Do not silently clamp losses/credits except where the approved formula specifies a taxable floor.

Each source reference is `{system, tableOrDocumentType, id, version, contentHash, evidenceIds[]}`. `companyId`, `filingEntityId`, `scopeKey`, effective period, creator and approver are mandatory on all new business records. An evidence ID must resolve to an authorized private document; a free-text filename or URL alone is not proof. Keep source facts and derived claims separate.

## Minimal database schema

Use Drizzle migrations following the repository's conventions. Columns are non-null unless marked `?`; add `createdAt`, `updatedAt`, `createdBy`, integer `version` (starts at 1) to mutable rows. Approval fields become required when status is approved. Apply composite foreign keys or equivalent transactional checks so referenced IDs belong to the same company/entity. Only tenant deletion follows the existing retention policy; ordinary source/profile edits must not cascade-delete historical snapshots.

| Proposed table | Required business columns | Keys and constraints |
|---|---|---|
| `birFilingEntities` | id UUID, companyId, kind (`company|individual|estate|trust`), subjectKey, identity JSON, authorizationEvidenceIds[], status | unique company + subjectKey; personal authorization required; do not derive individual identity from a company name |
| `birTaxProfiles` | id, entityId, effectiveFrom/to?, fiscalYearEndMonth, registeredForms[], annualElections JSON, activities[], rulePackIds[], evidenceIds[], status, approvedBy/At? | no overlapping approved profiles for the same entity/year scope; immutable approved versions |
| `birRulePacks` | id, formType, scenarioKey, validFrom/to, versionTag, definitions JSON, officialReferences[], fixtureIds[], approvedBy/At?, status | unique form + scenario + versionTag; activation requires approved scope covering period, not merely a URL |
| `birTemplateVersions` | id, formType, printedRevision, assetKey, sha256, pageCount, schemaVersion, renderVersion, approval status/evidence | unique form + sha256 + renderVersion; application-owned asset paths only |
| `birSourcePackets` | id, entityId, scopeKey, family, periodStart/end, schemaVersion, payload JSON, coverage JSON, contentHash, sourceRefs[], replacesPacketId?, status, approvedBy/At? | unique company + importKey + importVersion; imported references must reconcile; approved records immutable |
| `birSourceCloses` | id, entityId, scopeKey, family, periodStart/end, sourceHash, packetIds[], completeness (`complete|nil|not_applicable`), evidenceIds[], approvedBy/At, supersedesId? | one active close per scope/family/period; reopening invalidates dependents |
| `birRemittances` | id, entityId, taxStream, categoryKey, periodStart/end, paidDate, channel, reference, principal, penalties, proofIds[], verification status | unique company + channel + reference + paidDate; collisions require explicit reconciliation, not silent upsert |
| `birCreditLots` | id, entityId, type, originRef, originPeriod, eligibleForms[], categoryKey, originalAmount, expiryDate?, restriction JSON, evidenceIds[], status | unique entity + type + originRef; no unverified lot available for claims |
| `birAllocations` | id, resourceKind (`remittance|credit`), resourceId, claimGroupId, obligationId, revisionId, amount, purpose, state (`reserved|committed|released`) | lock resource row during allocation; active net claims cannot exceed approved available balance |
| `birObligations` | id, entityId, scopeKey, formType, categoryKey, periodStart/end, activeRevisionId?, automationSettingId? | unique company/entity/scope/form/category/period tuple; valid start <= end |
| `birFormRevisions` | id, obligationId, amendmentNo, draftVersion, formRecordId, supersedesRevisionId?, snapshotId, dataHash, readiness, issues JSON, calculation JSON, approvedBy/At?, approvedArtifactHash? | unique obligation + amendmentNo + draftVersion; append-only snapshot history; one active pointer |
| `birSourceSnapshots` | id, obligationId, schemaVersion, profile/rule/template IDs and hashes, sources JSON, formData JSON, provenance JSON, hash | immutable; unique obligation + hash + calculationVersion + templateVersion; canonical hash order defined below |
| `birDependencies` | id, parentKind, parentId, parentVersion/hash, childRevisionId, purpose | unique edge; parent revision change makes child stale; no cascading recomputation |
| `birGenerationAttempts` | id, obligationId, idempotencyKey, requestHash, snapshotHash?, outcome, issues, attemptCount, nextAttemptAt?, leaseToken?, leaseExpiresAt? | unique company + idempotencyKey; same key/different request is 409 |
| `birArtifacts` | id, revisionId, kind (`draft_pdf|review_package|support_pdf|calculation_json`), renderVersion, inputHash, storageKey?, sha256?, byteSize?, pageCount?, state, attempts, lease fields, lastErrorCode? | unique revision + kind + renderVersion + inputHash; ready requires bytes/hash metadata |
| `birAutomationSettings` | id, entityId, formType, scopeKey, enabled, automationStartDate, scanCursor? | unique company/entity/form/scope; enabled defaults false |

Use existing audit infrastructure for approval, source invalidation, allocation and workflow events. Add an additive `automationRevisionId?` and `version` to existing `birFormRecords`; the old formData remains the UI-compatible projection. Its authoritative automated values come from the linked revision, not an independent copy editable without version checks. Snapshot schema version supports reading old snapshots after schema changes.

Canonical hash: UTF-8 JSON with lexically sorted object keys, ordered arrays sorted only when order has no business meaning, ISO dates, normalized decimal strings, and source revisions. Include schema/calculation/rule/template versions. Exclude runtime timestamps, temporary URLs and job IDs. Store the exact canonical input with its SHA-256.

Rule-pack `definitions` are validated configuration for an allowlisted calculation/scenario key, never uploaded JavaScript, SQL or an expression evaluated with `eval`. Profile `annualElections` must contain taxYear, incomeSourceKinds, incomeTaxMethod, deductionMethod, effectivePeriod and evidenceIds; activity rows contain activityId, regime, ruleId and effective dates. `identity` distinguishes individual name parts/date of birth/citizenship from company legal name/incorporation date, and uses TIN plus branch code as separate normalized fields. Optional spouse identity requires its own authorization/evidence. A schema-valid profile is still unapproved until the review action is recorded.

## Register APIs and screens

Add a **Preparation sources** area within the existing BIR workspace, with tabs for profile/elections, workpapers, remittances, credits and source closes. Reuse the existing form editors for human-review values; do not require users to edit raw JSON. Import/download JSON is an additional transfer route using the same schemas. Each record shows draft/approved/superseded status, evidence links, validation issues and version. Screen/API permission checks must agree.

All register routes below are relative to `/bir-automation`. The packet/close/artifact routes are defined in implementation-spec.md. For every collection, `GET` accepts entityId, periodStart/end where applicable, status, cursor and limit; results are `{items,nextCursor}`. `GET /{collection}/{id}` returns one authorized record. `POST /{collection}` creates a draft with a server ID/version using the exact table/payload contract above, excluding server fields. `PATCH /{collection}/{id}` accepts `{expectedVersion, changes}` and edits only a draft. `POST /{collection}/{id}/approve` accepts `{expectedVersion, evidenceIds, decision}` and freezes content/hash. `POST /{collection}/{id}/revisions` accepts `{expectedVersion, reason, changes}` to supersede an approved record after new approval. No ordinary delete of approved tax evidence.

| Collection | Owner | Additional restrictions |
|---|---|---|
| `entities` | B | Verify authorization before preparing personal records; approved identity corrections version the profile |
| `profiles` | B | Reject overlapping active election scopes; preserve prior-year versions |
| `rule-packs` | B infrastructure; form owner supplies rules | Approval records reviewer evidence and fixture IDs; no arbitrary executable rules |
| `templates` | B | Asset upload/path cannot be supplied by an untrusted caller; deploy allowlisted assets and compute server hashes |
| `remittances` | A | Approval verifies actual payment proof and principal/penalty split; corrections cannot silently release filed claims |
| `credit-lots` | B | Approval verifies issuer/recipient/period, origin, restrictions and available balance |

Allocation writes use `POST /allocations/proposals` with `{resourceKind,resourceId,obligationId,revisionId,claimGroupId,purpose,amount,expectedResourceVersion,idempotencyKey}`; return a reservation and current available balance. `POST /allocations/{id}/release` accepts `{expectedVersion,reason}` and releases an uncommitted reservation only. Commit/replacement is internal to the authorized form review/finalization transaction; callers cannot independently mark a claim committed. `GET /resources/{kind}/{id}/allocations` exposes scoped balances and lineage for the review screen. Information-only references are dependency edges, not consumptive allocation rows.

Known import conflicts return 409 with the existing importKey/version. Duplicate source facts across separate import keys are detected by sourceRef+version+event identity, not only by file name. Approval checks full source/coverage reconciliation. Changing a source used by an approved return creates a new version and stale-dependency notices; it does not edit an old snapshot.

## Packet envelope and exact field coverage

```ts
type SourcePacket = {
  schemaVersion: 1;
  family: 'withholding'|'payroll'|'income'|'vat'|'dst'|'external_return'|'form_workpaper';
  filingEntityId: string;
  scopeKey: string;
  periodStart: string;
  periodEnd: string;
  importKey: string;
  importVersion: number;
  sourceRefs: SourceRef[];
  evidenceIds: string[];
  payload: FamilyPayload;
  coverage: CoverageEntry[];
};
type CoverageEntry = {
  path: string; // JSON pointer into typed payload; arrays identify a stable rowId too
  state: 'value'|'verified_zero'|'not_applicable'|'missing';
  sourceRefs: SourceRef[];
  reason: string | null;
};
```

Provide a source-workpaper screen and JSON upload/download template for each family; use the same strict server validator for both. A JSON file is sufficient for phase one; a CSV/Excel importer is optional separate scope. Importing creates a draft packet. A preparer reviews identity, source completeness, classifications and totals, then an authorized reviewer approves it. Approved packet values cannot be patched; replacement creates a new version. Never treat an uploaded file as approved automatically. A rejected row identifies its JSON pointer and remediation; no partial silent imports.

`form_workpaper.payload = {formType, modelVersion, fieldValues, rowEvidence, reviewDecisions}`. `fieldValues` is a **partial, strict schema of the form model in that form's appendix**, excluding system/computed/payment-stamp fields. The adapter's per-form mapping defines which fields can come from this packet. This provides a concrete fallback for every financial field not covered by a native source without inventing an integration. Nested objects and all array rows retain the original field names/types; extra keys are rejected. Text descriptions, legal bases and selections need evidence just as amounts do. `missing` is permitted for saved drafts only.

Field-policy precedence for all 21 forms:

1. **System:** period/year/quarter, amended flags, attachment counts, revision/template identifiers. Derive from obligation; reject packet attempts to overwrite them.
2. **Identity/profile:** taxpayer, spouse, agent and officer identity, classification, elections and applicability. Load approved filing-entity profile. Signatory names can be prefills, not signatures. Use explicit adapters for personal vs company profiles.
3. **Calculated:** printed totals and derived tax fields from shared calculators. Inputs may assert expected totals for reconciliation but cannot override calculated results.
4. **Payment/credit:** paid-date/reference/amount fields and credits from verified remittances/allocations/evidence. Never from customer `salesPayments`. Proposed 0605 payment details stay blank until actual proof exists.
5. **Financial source:** native paths explicitly mapped in each form contract, otherwise the typed approved packet. Each numeric leaf must have value/verified_zero/not_applicable coverage. An inactive schedule may use a single approved parent not-applicable decision; store the expanded resulting field coverage in the snapshot.
6. **Human declarations:** consent/signature/overpayment choice/second-installment election require explicit review action. `machineValidationDetails` and `receivingOfficeDetails` remain blank until external evidence is recorded. Never auto-check `agreed`.

No catch-all “copy JSON into formData.” The developer implements an exhaustive schema-derived field manifest with these policies; CI fails on an unclassified new leaf or required printed field. Existing fixed tuples/record aliases such as `OrdinaryDeductions` and `RegimeAmounts` must be expanded from their imported definitions, not omitted because the note's appendix shows an alias.

## Family payloads and mappings

**Withholding:** `{events: [{rowId, sourceRef, recognitionDate, payee: {id,tin,name,address,status}, stream: 'EWT'|'FWT_OTHER'|'FWT_INTEREST'|'FRINGE'|'EXEMPT', annualSchedule, quarterlyForm, categoryKey, atc, incomeNature, base, ratePercent, taxWithheld, treaty: {country,code,evidenceIds}|null, exemptionEvidenceIds, reversesRowId:null|string, ruleId}]}`. Require a reviewed recognition date; do not infer whether payment/accrual is legally controlling. Source base/tax reconcile to the originating AP/payroll/external record. Reversal rows refer to an original, preserve category and cannot reverse more than the remaining original. Do not derive outgoing withholding from a sales-invoice withholding scalar.

**Payroll:** `{employees:[{rowId,employeeKey,tin,name,employmentFrom,to?,employerTin,months:[{month,grossCompensation,statutoryMinimumWage,holidayAndHazardPay,thirteenthMonthPay,deMinimisBenefits,mandatoryContributions,otherNonTaxableAmount,otherNonTaxableSpecification,taxableNotSubjectToWithholding,taxWithheld,refundReleased,annualizationAdjustment,sourceRefs[]}],certificate2316EvidenceIds[]}], priorPeriodAdjustments:[{previousMonth,taxPaid,shouldBeTaxDue,remittanceId,reason,evidenceIds[]}]}`. All amounts Money; non-taxable categories mutually exclusive. Prefer approved payroll results; do not build a payroll tax engine as an implicit prerequisite. The payload must state all employees included and all 12 months complete/nil for annual preparation.

**Income:** `{parties:[{partyId,role:'taxpayer'|'spouse'|'entity',electionProfileId,activities:[{activityId,regime:'regular'|'special'|'exempt',ruleId,lines:[{lineKey,sourceRefs[],rawAmount,adjustmentAmount,taxAmount,evidenceIds[]}]}],employerEvidenceIds[],priorRevisionIds[],creditLotIds[],reconciliation:{netIncomePerBooks,additions[],deductions[],taxableIncome}}]}`. `lineKey` is a valid input JSON pointer from the selected form schema, e.g. `/taxpayerGraduated/sales` or `/schedule2Regular/costOfSales`. Permit only financial input fields in the field manifest. Separate current-quarter and cumulative lines. Each posted GL line has one allocation set; splits sum exactly to the original. Record allocation basis and exclude non-deductible accounts through approved adjustments, not undisclosed netting.

**VAT:** `{purchaseClassifications:[{sourceRef,location:'domestic'|'import'|'nonresident_service',taxability,eligibleInputTax,evidenceIds[]}],adjustments:[{rowId,lineKey,amount,originPeriod,originSourceRef,settlesRowId?,ruleId,evidenceIds[]}],capitalGoods:[existing CapitalGoodRow fields plus rowId/sourceRefs/evidenceIds],creditLotIds[],remittanceIds[]}`. Map purchase classifications before aggregation. Input tax eligibility, exempt allocation and settlement recovery need evidence. Every advanced schedule is complete, verified nil or not applicable; no default assumptions.

**DST:** `{instruments:[{rowId,instrumentType,taxableEventDate,partyIds[],atc,base,termMonths?,units?,ruleId,ruleVersion,taxDue,calculationExplanation,evidenceIds[],reversesRowId?}],affixtureMode,receiptRefs[],stampRefs[],creditLotIds[]}`. For v1 accept reviewed instrument tax due with an explanation and rule reference; do not apply one percentage to all instruments. A later native rule engine must separately support ceilings, fixed charges, unit/term rules and exemptions. Aggregate only rows with compatible ATC/rule/rate units; mixed rates remain separate.

**External return:** `{formType:'1606'|'1602Q'|'1603Q'|otherApprovedDependency,periodStart,periodEnd,categoryKey,acknowledgmentEvidenceIds[],principal,penalties,remittanceIds[],supportingRows[],completeness}`. This is evidence import, not implementation of another BIR form. A not-applicable dependency must be explicitly reviewed. Certificates 2307/2316 are similarly captured through credit/payroll evidence, not claimed newly generated.

## Allocation and cumulative-return semantics

A remittance is an actual payment, not a generated 0605 or approved liability. Keep principal separate from penalties. `purpose` distinguishes same-period amendment payment, month-to-quarter credit, quarterly-to-annual credit and information-only reporting. Information-only annual summaries do not consume the resource again.

One credit may appear cumulatively on Q1, Q2, Q3 and the annual return for the same tax-year lineage without being claimed multiple times. `claimGroupId` identifies that lineage/resource. A downstream cumulative display references the original allocation; it must not insert another consumptive allocation. A different taxpayer/year/form obligation requires a distinct allowed use under the restriction record. Lock lots/remittances and calculate total active **net** reserved/committed use transactionally. Draft proposals reserve; void/rejected proposals release; an amendment atomically replaces the prior claim reservation after approval. Until then, reserve only the additional proposed consumption and preserve the old committed claim. Never free an already filed claim merely because a draft amendment exists.

Carryforward eligibility/expiry and MCIT/NOLCO restrictions come from approved rule packs, not a generic balance subtraction. Changing a prior-quarter return or a certificate creates stale dependency notices for later quarters/annual returns and related 0605. Never rewrite their approved snapshots. Credit UI shows original, already committed, reserved elsewhere, available and proposed amounts separately.

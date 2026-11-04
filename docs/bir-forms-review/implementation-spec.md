# Implementation specification: automatic BIR drafts and PDFs

Version 1 · 3 November 2026 · Documentation only · Applies to all 21 cataloged forms

[Inventory](README.md) · [Data contracts](data-contracts.md) · [Acceptance tests](acceptance-tests.md) · [Developer assignments](developer-assignment.md)

## Approved product scope and specification precedence

The user confirmed **saved drafts and downloadable PDFs for human review**. A scheduled run must never file a return, pay tax, sign a declaration or mark a document submitted. Implement all 21 adapters, including an evidence-backed workpaper input path where the current system lacks a source. Automatic preparation from approved workpapers is supported; automatic inference of missing tax facts is not.

This specification and each note's **Implementation contract v1** resolve engineering choices left open in the original assessment. The assessment describes the existing baseline; the new contract describes the intended implementation. The input-contract appendices describe existing types, not an instruction to keep known defects. No application implementation is included in this documentation update.

Engineering work can start against these contracts. Production activation additionally requires the rule, template, source and output evidence in [release gates](release-gates.md). Those external approvals have not been obtained by writing these notes. A form can be implemented and tested while its recurring production switch remains off.

## Supported modes

| Mode | Behavior |
|---|---|
| `native` | Load explicitly mapped posted system records, reconcile and calculate. Initially available only for supported 2550Q/2551Q scenarios and linked 0605. |
| `approved_packet` | Load the typed, approved source packet defined in data-contracts.md. Calculate/assemble the form from those facts; retain their evidence and approval. Required for sources not currently present. |
| `manual_draft` | Preserve the existing editor. Incomplete inputs may be saved, but missing facts block generated/reviewed/finalized status. Never label a manual record automatically prepared. |

Modes are recorded per field in provenance; a return may combine native values and approved supplemental packets. Missing advanced fields cannot become zero merely because a blank form factory initializes them to zero. Unsupported rate categories or tax treatments produce a named blocker until a rule pack and adapter support them.

## Proposed module boundaries

These are target paths, not existing files. Preserve current routes and reusable controls.

| Target | Responsibility | Owner |
|---|---|---|
| `packages/contracts/src/modules/v1/bir-compliance/bir-automation.schema.ts` | Strict requests/results, packet envelopes, discriminated form schemas | A integrates; B reviews |
| `packages/contracts/src/modules/v1/bir-compliance/bir-automation.contract.ts` | Additive ORPC contracts | A |
| `packages/bir-forms/src/<slug>/{schema,calculate,render}.ts` | Shared pure validation, calculation and PDF rendering; exact typed inputs | Form owner; B creates package |
| `packages/bir-forms/src/registry.ts` | All 21 schemas, template versions, renderer capabilities, field policies | B integrates |
| `apps/backend/src/modules/v1/bir-compliance/automation/` | Period resolver, snapshot repository, orchestration, scheduling and leases | A |
| `apps/backend/src/modules/v1/bir-compliance/automation/adapters/<slug>.ts` | Source selection, eligibility, mapping, reconciliation and dependency links | Form owner |
| `apps/backend/src/modules/v1/bir-compliance/automation/sources/` | Packet, withholding, payroll, remittance, credit, income and DST readers | As assigned |
| Existing form workspace/modal/PDF files | UI compatibility wrappers, readiness panel and review/download controls | Form owner |

Do not import a Next.js route, React component, browser `fetch`, DOM object or `window` into the worker. Move pure helpers into the shared package; existing web imports become wrappers. Inject template bytes and fonts into renderers. Keep existing `birReports` VAT/PT APIs; do not pretend payroll/income packets are VAT report types.

Adapter contract:

```ts
interface FormAdapter<TData> {
  resolveScope(context: GenerationContext): EligibilityResult;
  collect(context: SnapshotTransaction): Promise<SourceSnapshot>;
  map(snapshot: SourceSnapshot): MappingResult<TData>;
  validate(data: TData, snapshot: SourceSnapshot): ReadinessIssue[];
  calculate(data: TData, rules: ApprovedRulePack): CalculationResult;
  reconcile(result: CalculationResult, snapshot: SourceSnapshot): Reconciliation[];
}
// render(data, calculation, templateBytes, fonts) is a separate pure function.
// Results use decimal strings, never JSON BigInt or floating point tax totals.
```

## Period identity and scheduling

An obligation is uniquely identified by `(companyId, filingEntityId, scopeKey, formType, categoryKey, periodStart, periodEnd)`. Use non-null `scopeKey` (`company` or `branch:<id>`) and `categoryKey` (`default`, `WB`, `WF`, or a linked obligation ID for 0605) so SQL NULL semantics cannot defeat uniqueness. Form types use the lowercase catalog slug. Revision 0 is the original; an amendment has a new revision and a `supersedesRevisionId`.

Store period dates as ISO local dates and interpret source timestamps as `[start 00:00 Asia/Manila, dayAfterEnd 00:00 Asia/Manila)`. Never include both an invoice and its book/payment representation as separate revenue. A corporate fiscal year needs an approved year-end profile and explicit dates; the existing VAT/PT native path remains full calendar quarters, consolidated company scope only.

| Forms | Candidate periods |
|---|---|
| 0619-E, 0619-F | Jan, Feb, Apr, May, Jul, Aug, Oct, Nov; F splits WB/WF |
| 1601-C, 2000-DST | Each calendar month |
| 1601-EQ, 1601-FQ, 2550Q, 2551Q | Four quarters; VAT/PT native constraints above |
| 1701Q | Calendar Q1–Q3; never Q4 |
| 1702Q | First three quarters of the approved corporate taxable year |
| 1604-C/E/F, 1700, 1701, 1701-MS, 1701A | Calendar annual periods; short periods require explicit supported packet/rule |
| 1702-EX/RT/MX | Approved calendar/fiscal taxable year; short periods require explicit supported packet/rule |
| 0605 | Explicit approved payable obligation, not a blanket monthly/annual job |

Run a candidate scan daily at **02:00 Asia/Manila**. Enable settings separately per company, entity and form, default off. Scan closed periods from `automationStartDate` to yesterday; paginate 100 obligations, advancing a durable cursor. First activation starts prospectively at the configured first period; historical backfill requires an explicit bounded start/end request and the same validations. Never create a return before the registered start date. Closed periods are eligible for drafts even if a deadline resolver returns `needs_review`; preserve a warning and block finalization until the due-date decision is reviewed.

A period close record must attest completeness for every required source family, including explicit nil/not-applicable evidence. It is not inferred from calendar passage. Reopening a source close or approving a replacement packet marks dependents stale. A posted source change also invalidates its close; verify the recorded source hash/watermark at collection time even if change notifications were missed.

## Generation transaction and concurrency

1. Authorize company membership, filing-entity access, branch scope and preparation capability. Resolve an enabled setting or explicit authorized manual request. Verify registration, approved profile/rules and supported scenario.
2. Lock the obligation row. Capture source rows and their revisions in one repeatable-read transaction, plus approved packets, close attestations, rules, profile and template hashes. Every reader accepts the same transaction; no later live reads during calculation/PDF rendering.
3. Validate completeness, calculate, reconcile and persist an immutable snapshot, calculated output and provenance. On blockers, store a generation-attempt result without inventing a complete form. An identity-only manual draft may exist separately.
4. Save the generated revision and enqueue its PDF artifact job in that same commit. A unique generation key includes obligation ID, amendment revision, snapshot hash, calculation version and template hash. Repeated requests return the existing result.
5. Render after commit. PDF failure does not lose the form. Retry rendering against the same immutable input, not live source data. Emit a new artifact only if the input/version changes.

Use database row locks/`FOR UPDATE SKIP LOCKED` and a lease token. Default lease 5 minutes, heartbeat every 60 seconds; checkpoint/finalize only with a matching unexpired token. Three jobs per worker drain is the initial limit. Transient retries: 1, 5, 15, 60 and 240 minutes; then `failed` for explicit retry. Validation blockers are not endlessly retried. Source approval/change schedules a new attempt. A crashed worker is recoverable after lease expiry. No job is identified solely by an in-memory flag.

Draft edits use `expectedVersion`. A source refresh creates a new immutable snapshot but can update the latest draft/generated pointer only if there are no conflicting manual overrides. An override records path, original value, replacement, reason and evidence; conflicting native changes produce `MANUAL_OVERRIDE_CONFLICT`. Reviewed/finalized/submitted versions never change. Regeneration produces a proposed revision that must be explicitly reviewed. Only an amendment action sets the amended-return flag.

## States, review and publication

Reuse the existing form workflow `draft → generated → reviewed → finalized → submitted`, with existing authorized void transitions. Add separate readiness (`blocked|ready|stale`) and artifact (`queued|rendering|ready|failed`) fields; these are not new tax-filing statuses. `generated` means a complete calculated snapshot exists. The PDF may still be queued. The UI must show both states.

Review requires a current snapshot, no blocking issues, all mandatory evidence and a ready PDF matching the snapshot/hash. Approvals bind to form version, source hash and artifact hash. Finalization also requires current rule/template approval and completed filing-readiness checks. A worker can only prepare/generate. Existing status and save endpoints must enforce the same checks; callers cannot bypass them by posting `status: finalized` or arbitrary computed JSON.

Keep external submission an explicit existing human workflow with acknowledgment evidence. It is not part of this release's automation. Signatures and machine validation/receiving-office stamps remain blank on automatic output. Preparer names may be populated; an `agreed` declaration remains false. The shared service records actor, action, reason, timestamps and before/after hashes. Never log complete taxpayer packets or payroll PII.

### Authorization contract

Use the existing company/branch workspace checks and BIR page capability for read, draft preparation and workpaper capture. Existing accountant/admin access is the baseline; no new external integration may impersonate a user. Profile/rule/template approval and automation configuration additionally require a company administrator. Human source approval and form review must pass the existing review/finalization authorization checks, including any stricter current service restriction; this feature must not broaden those restrictions incidentally. The team lead may designate a tax reviewer operationally, but that designation alone does not grant application access.

The scheduled actor is a server-created context `{kind:'bir_automation',companyId,filingEntityId,scopeKey,settingId,enabledByUserId,capabilities:['prepare']}`. Never accept this context in a request body. On each claim verify the setting is enabled, its enabling user is still authorized, and entity/scope/registration remains valid. Reject user-selected branch scopes outside their permitted workspace, including when they know a valid branch ID. Artifact downloads require the same entity permissions as viewing the return. Disabling automation or revoking authorization prevents new preparation; it does not delete existing evidence.

## Additive API contract

Use the existing ORPC/controller/session conventions. The active company comes from authorized context, not an unchecked request field. IDs below are server-issued UUIDs except existing form record IDs (positive integers). Reject unknown input properties. List operations use cursor pagination, limit 1–100 (default 25).

| Method / relative route | Input | Result |
|---|---|---|
| `GET /bir-automation/obligations` | formType?, entityId?, periodStart?, periodEnd?, readiness?, cursor?, limit? | obligations, nextCursor |
| `POST /bir-automation/preview` | entityId, scopeKey, formType, categoryKey, periodStart/end, packetIds[] | eligibility, issues, candidate totals, source hash; no persisted return |
| `POST /bir-automation/generate` | same identity, packetIds[], expectedSourceHash, idempotencyKey | attemptId, outcome (`blocked|queued|reused`), issues, formRecordId?, revisionId?, artifactId? |
| `GET /bir-automation/attempts/{id}` | attempt ID | outcome, issues, revision, PDF status, retry eligibility |
| `POST /bir-automation/obligations/{id}/refresh` | expectedVersion, expectedSourceHash | new attempt; locked approved versions return conflict |
| `POST /bir-automation/obligations/{id}/amendments` | expectedVersion, reason, supersedesRevisionId | new draft revision; no in-place overwrite |
| `POST /bir-automation/packets` | typed packet envelope and idempotencyKey | packetId, version, validation issues |
| `POST /bir-automation/packets/{id}/approve` | expectedVersion, evidenceIds[], completeness statement | immutable approved packet, contentHash |
| `POST /bir-automation/closes` | identity, sourceFamily, sourceHash, packetIds[], nil/notApplicable flags, evidenceIds[] | approved close version |
| `PUT /bir-automation/settings/{entityId}/{formType}` | expectedVersion, enabled, scopeKey, automationStartDate | setting; enable rejected if scenario/rules not released |
| `POST /bir-automation/backfills` | entityId, formTypes[], start/end, idempotencyKey | bounded job ID and candidate count |
| `GET /bir-automation/artifacts/{id}` | artifact ID | metadata and authorized download availability |
| `GET /bir-automation/artifacts/{id}/content` | artifact ID | authenticated PDF byte response; no public object URL |
| `POST /bir-automation/artifacts/{id}/retry` | expectedVersion | queued job ID; same immutable source |

For scheduled generation, compute `expectedSourceHash` inside the transaction. For UI preview/generate, changed sources yield 409 `SOURCE_CHANGED`. Scope violations return 403 or consistent concealed-resource 404. Structural validation is 422. Locked/stale/concurrent writes return 409. Business readiness is a typed blocked result, not HTTP 500. Rate/storage/transient infrastructure failures have retryable codes.

Every issue is `{code, severity: 'blocker'|'warning', fieldPath: string|null, sourceIds: string[], message, remediation}`. Minimum codes: `PROFILE_MISSING`, `FORM_NOT_REGISTERED`, `UNSUPPORTED_PERIOD`, `SOURCE_NOT_CLOSED`, `SOURCE_MISSING`, `RULE_UNAPPROVED`, `TEMPLATE_UNAPPROVED`, `INELIGIBLE_FORM`, `CROSS_TENANT_SOURCE`, `DUPLICATE_SOURCE`, `RECONCILIATION_MISMATCH`, `CREDIT_OVERALLOCATED`, `PDF_CAPACITY_EXCEEDED`, `PDF_FIELD_OVERFLOW`, `DEPENDENCY_STALE`, `MANUAL_OVERRIDE_CONFLICT`, `UNSUPPORTED_TAX_TREATMENT`.

## PDF behavior and delivery

Use the existing adapters as the mapping baseline. Each renderer returns `{pdfBytes, pageCount, warnings, fieldManifest, supportingArtifacts}`. Each manifest row identifies input/computed path, printed field/page, displayed value and source hash. A missing mapped required path is a build/test failure. Templates are bundled server assets pinned by actual SHA-256; never fetch a client-supplied templatePath or outputPath.

Reuse the durable job/storage pattern of `document-archive`, with separate BIR artifact records rather than invoice foreign keys. Store artifacts privately and stream them after authorization. Downloads include a readable filename containing form, period, category and revision. Keep these taxpayer records private; the earlier request to share planning notes is not authorization to expose completed tax returns.

Add a clear draft watermark/cover and downloadable calculation/evidence summary. Supporting pages are review aids, not claimed BIR-accepted alphalist/QAP files. For all fixed-row schedules, preflight before rendering: never `.slice()` and lose data. Aggregate only identical legally compatible keys with retained detail; otherwise create a separate complete supporting PDF, mark the return incomplete for filing, and keep review/finalization blocked by `PDF_CAPACITY_EXCEEDED` until an approved continuation layout exists. A cover-only incomplete artifact is labeled `review_package`, not a complete return. Required field text that cannot fit is a blocker; do not silently truncate.

Run capacity/field-fit preflight before committing a ready generation wherever possible. If the renderer discovers an additional layout blocker, atomically set revision readiness to blocked, retain the generated calculation and produce only a labeled review_package/support artifact. Never leave a revision marked review-ready because the arithmetic succeeded. A subsequent supported layout creates a new artifact version and requires renewed review.

## Migration and rollout

Add storage/contracts behind `birDraftAutomationV1`. Existing manual records remain viewable/exportable. Mark them `legacy_unverified`; never claim that missing provenance, formVersion=`current`, payment proof or sources were verified. Link legacy records to obligations only after an explicit user-reviewed identity match. Do not deduplicate or delete them automatically.

Deploy nullable/additive columns and new tables first, then server contracts, shared package and UI. Seed only template metadata and approved fixture definitions; no taxpayer elections or legal approvals. New records require exact template versions. Preserve existing 0605 report uniqueness for legacy rows; new obligation-linked 0605 uses `reportRunId=null`, a linked revision dependency and obligation uniqueness so amendments do not violate the old index. Do not drop that index blindly.

Activate one scenario/company at a time after acceptance and source reconciliation. Rollback disables settings/worker and preserves records/artifacts/audit history; no destructive down-migration of tax evidence. Per-form completion requires the test evidence in [acceptance-tests.md](acceptance-tests.md), peer review and the release gates. Implementation delivery includes all 21 adapters and clearly reported unsupported scenarios, not an assertion that all companies can generate every form from today's data.

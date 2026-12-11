# Quanby E-Invoicing — Version 1: standalone JSON integration gate

Direct BIR integration remains closed pending the evidence below. This is an
engineering release gate, not a statement of regulatory approval, certification,
registration, or intellectual property filing. A PDF invoice, an internal JSON
snapshot, or a passing legacy test does not establish an approved standalone JSON
export or a working direct integration.

## Current boundary

Normal invoice posting retains its immutable invoice archive and internal source
facts. This stored JSON and its integrity evidence are not an approved standalone
submission or a schema-validation result. New BIR outbox capture is paused while
the gate is closed: posting must not enqueue a new unapproved CAS payload or
authenticate, submit, or inquire with an external service.

The certification adapter now maps original issued invoice facts into candidate
`cas-v2.2` documents. One outbox entry retains the facts for all tax classes and
the original archive ID. The worker signs and encrypts each raw CAS document and
checks the inquiry result for every expected EIS Unique ID. A queued job with a
profile different from the configured profile is sent for review.

The gate must cover direct capture/enqueue helpers, scheduled workers, manual
retry, submit-ID preparation, and both transport actions before authentication.
Supplying legacy environment flags,
credentials, or an injected ready configuration must not reopen it. The older
[certification integration guide](bir-eis-certification.md) does not authorize
activation of standalone transmission.

## Required reopening evidence

Every item is pending until its evidence, reviewer, and review date are recorded.

1. **Approved, versioned standalone JSON schema.** Retain the supplied schema and
   specification, provenance, approval scope, version, and SHA-256 hash. Confirm
   applicability to Quanby E-Invoicing — Version 1 and the intended invoice and
   credit memo types. Resolve branch identity, tax classifications, discounts,
   withholding, civil issue dates, original-document references, and amount-only
   credits with zero returned quantity. Do not substitute `cas-v2.1` by assumption.
2. **Deterministic adapter and validation evidence.** Bind each generated export
   to the approved schema version/hash, immutable source facts, and exact output
   bytes/hash. Record validator version and results. Check in synthetic passing
   fixtures and rejection fixtures for missing identity, unsupported mappings,
   invalid dates, precision, unreconciled totals, and altered source/output hashes.
   Unsupported or invalid input must stop export/transmission with a reviewable
   error. Mapping changes require a new reviewed adapter version; retain original
   evidence rather than overwriting issued snapshots.
3. **Authorized sandbox and endpoint evidence.** Record authorization to use the
   named taxpayer/test account and test data; confirmed environment, host, API
   version, authentication, submission, and inquiry paths; credential issuer and
   key identifiers; and credential expiry/rotation ownership. Store secrets only
   in the approved secret store, not this checklist, fixtures, logs, or screenshots.
   Endpoint guesses and the legacy guide's alternative paths are insufficient.
4. **Measured sandbox acceptance.** Under separate authorization, execute the
   approved positive and negative cases. Retain sanitized request/output hashes,
   schema version, timestamps, environment, submission/document identifiers, and
   authoritative per-document terminal responses. Measure latency and outcomes
   for rejection, partial acceptance, timeout/lost acknowledgement, duplicate
   retry, inquiry, and recovery. An HTTP success, receipt acknowledgement, mocked
   response, or old certification `accepted` row alone is not this evidence.
5. **Explicit reviewed code change to open the gate.** Link the evidence pack to
   a reviewed change selecting the approved standalone adapter and bounded
   sandbox/account scope. Demonstrate closed-gate tests with zero outbound calls
   for every entry point, including injected configuration and old inquiry jobs;
   test the authorized open path, permissions, idempotency, uncertainty handling,
   privacy, and rollback/disable behavior. Define treatment of legacy pending jobs
   explicitly. Environment changes alone cannot grant approval. Production use
   requires its own documented authorization and review.

## Verification record

QEI-011 uses code inspection and database-free tests with synthetic/mocked inputs.
No endpoint probing, authentication, submission, inquiry, schema change, or
database operation is authorized or performed by this checklist. Actual sandbox
validation and acceptance evidence remain unexecuted release prerequisites.

### Issued invoice sales-data export

In **Invoice → Actions**, select **Download sales data JSON** on an issued electronic
invoice. The `quanby-invoice-sales-data` version 1 file comes from the authorized
original archive. The export uses decimal strings for amounts and quantities,
Philippine calendar dates, and saved buyer, seller, line, tax, discount and
withholding fields. A null field means the value was unavailable in the snapshot.
The server checks the available line totals, VAT and amount due and records the
exact delivered file hash against the archive document. The file identifies the
saved snapshot by its SHA-256 and contains no internal posting or private QR data.

The response links to the authenticated local JSON Schema at
`/api/v1/invoice-json/schemas/sales-data-v1`. Use the preflight below to verify a
fixture against that schema. This profile is for local extraction and validation.
The applicable BIR mapping and its verification are tracked with the reopening
evidence above.

### BIR CAS JSON preview

In **Invoice → Actions**, select **Download BIR JSON preview** on an issued
electronic invoice. The published September 26, 2026 field workbook, sheet
`1.e-invoice format-CAS_v2.2`, is available from the [BIR EIS Certification
Portal](https://eis-cert.bir.gov.ph/#/downloads/1331). The preview records the
workbook and its SHA-256, the original archive reference and digest, and the
resulting CAS documents. Each entry of `documents` is checked against the local
implementation of the workbook's ordinary invoice profile. Its structural JSON
Schema is at `/api/v1/invoice-json/schemas/bir-cas-v2.2-preview`.

Newly issued invoices preserve exact reporting facts during posting. For older
invoices the converter can use the original archive where all required facts and
amounts still reconcile. The preview preserves the original invoice number in
each tax class, uses the recorded seller branch and PTU or CAS acknowledgment,
and stops with review details for missing fields or unsupported amounts or tax
mappings. The company audit records the exact downloadable file hash.

The `00QPREVW` identifier and `birSubmission: false` mark a local review file.
The supported profile is for ordinary sales invoices. BIR confirmation of the
applicable standalone profile and official validation are tracked above.

To validate the CAS documents individually, select **Download BIR JSON files
(preview)** from the same menu. One tax class downloads as a standalone JSON
object. A mixed-tax invoice downloads as a ZIP with one JSON file for each class.
Use the per-document schema above to preflight each extracted file. The files
retain the preview identifier. The audit event records the checksum of the
delivered JSON file or ZIP.

The preview enforces the workbook's 1,000-line limit per JSON document. It can
export a mixed invoice with more than 1,000 lines in total when each tax class
fits in a file. A class that exceeds the limit is sent for review before a file
or export audit is created.

The certification transport checks the final document count and each document's
line count before authentication and signing. It permits up to 100 documents in
a request, each with up to 1,000 lines. Local wire tests decrypt the test requests
and confirm the exact counts. The over-limit tests confirm that neither
authentication nor a transmission is attempted. Standalone dispatch follows the
approval gate above.

### Local JSON validation

Use the preflight to validate candidate JSON against a reviewed local schema.
Supply the independently recorded SHA-256 for that schema release.

```sh
pnpm --silent eis:validate-json \
  --schema /path/to/reviewed-schema.json \
  --schema-sha256 "$REVIEWED_SCHEMA_SHA256" \
  --payload /path/to/candidate-invoice.json
```

The command supports JSON Schema draft-07, 2019-09, and 2020-12. It compiles
local references without a network resolver and reports the validator version,
schema dialect, and hashes of the exact schema and candidate bytes. Exit code
`0` means the candidate passed. Exit code `1` means it failed a schema rule.
Exit code `2` means an input or validator error prevented the check. Failure
reports include rule identifiers and omit invoice values.

The preflight rejects duplicate JSON keys and numeric literals that lose decimal
precision when parsed. Financial reconciliation still uses the invoice's exact
amounts and the applicable document rules.

Record the preflight result under the reviewed schema release. Mapping from
issued facts, reconciliation of amounts, and sandbox acceptance each require
their own evidence. The preflight runs independently of the transmission gate.

```sh
node --test scripts/__tests__/bir-eis-json-validate.test.mjs
```

These tests use a synthetic schema. The legacy transport tests simulate
submission and inquiry to verify batch limits, duplicate detection, and recovery
under the original submission identifier.

### EIS Unique ID and retransmission

The CAS v2.2 workbook defines the EIS Unique ID as the issuance date in
`YYYYMMDD`, the eight-digit BIR-assigned EIS Certification ID, and an
eight-character control value using uppercase letters or digits. See cells
L7 through L11 of `1.e-invoice format-CAS_v2.2` and section 8.2.1.1 of the July
2026 API guide in the [BIR EIS Certification Portal](https://eis-cert.bir.gov.ph/#/downloads/1331).

The CAS v2.2 builder uses the captured Philippine issuance date and derives the
control value from the immutable invoice ID and tax class. Before the first
submission, the worker permanently reserves every document ID and writes the
complete ID set alongside the original Submit ID. The database permits one
owner per EIS Unique ID and protects the assigned set from changes. Before
authentication, the adapter checks that its generated IDs match the saved set.
The worker first inquires about an uncertain submission and reuses the saved
IDs on eligible retries. A recorded acceptance blocks further sends of that
document, including a partially accepted batch.

In the authorized standalone sandbox, retain the original and retry EIS Unique
IDs and the failure, inquiry, and validation results. Demonstrate that the
approved adapter preserves the original document IDs across retries and prevents
reusing a validated ID for a different submission.

### CAS v2.2 certification test

Run the local transport and closed-gate tests with synthetic keys, invoices,
and an in-process EIS simulator.

```sh
pnpm --filter @repo/backend test --runInBand eis-cas-v22-transport eis-capture eis-standalone-gate eis-config eis-worker
```

The simulator verifies authentication, signed and encrypted document exchange,
receipt acknowledgment, pending status, and the final per-document result. The
transport spaces sandbox calls at least ten seconds apart within its worker and
handles the guide's `E19` throttling response. Use a single sender for the
authorized sandbox exercise so multiple processes share the same request pace.

Quanby uses result inquiry. The local suite covers initial authentication, token
renewal, invoice submission, matching inquiry results, and the explicit
missing-submission result. BIR provides five mandatory certification tests for
this mode. The two callback tests apply to systems that use a callback. Run the
official tests in the authorized environment. [BIR RMC 98-2026, §II.6](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20redacted.pdf#page=2)

Obtain confirmation of the approved CAS profile and JSON rules, the authorized
test seller and branch, sandbox enrollment and Test EIS Cert Number, the exact
API endpoints, and the approved test cases. The approved EIS account needs an
application ID and secret, authorized user credentials, the BIR encryption
public key, and an application signing key pair with its registered key ID.
Install the application private key and credentials through the backend secret
store. See the July 2026 API Guide sections 7.1 to 7.3 in the
[BIR EIS Certification Portal](https://eis-cert.bir.gov.ph/#/downloads/1331).

For the timed exercise, record issuance, first outbound submission, receipt
acknowledgment, and terminal result times using the same time reference. Match
the returned submission ID and every EIS Unique ID. A completed inquiry has
`processStatusCode` `01`. Verify `SUC001` for each expected document in the
positive cases. Keep test data, secrets, and any production permit separate from
the sanitized timing record.

### Transmission evidence and ESP billing

Apply `20261209120000_eis_document_identity.sql` through the backend's custom
migrations before deploying the updated adapter and monitoring views. It adds
the ID registry and the attempt evidence fields. The submission details and
BIR Monitoring views expose acknowledgment and result codes, the server and
provider response times, per-document validation messages, and retries. Rejection
messages use standardized text based on the recorded codes.

Apply `20261209130000_invoice_audit_dispatch.sql` for the invoice audit exports.
An append-only event records each dispatch preparation under the active worker
lease, including preparation of a retransmission. The acknowledgment and result
events show what the provider returned. The per-invoice audit download and
company handoff include this evidence with the original invoice and EIS
submission references.

Set `ESP_OWN_BILLING_COMPANY_ID` to the provider's home company and
`BIR_EIS_COMPANY_ID` to the company assigned to the certification account. A
provider home administrator classifies its subscription or service invoices as
own billing. The provider's account sends only its own classified invoices. A
client taxpayer account is bound to that client's company. Archived classification
and company scope are checked before authentication.

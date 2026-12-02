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

The retained `cas-v2.1` builder, cryptography, transport code, and certification
fixtures are legacy reference material. They are not the approved schema or
adapter for this standalone product. Existing `accepted` records remain records
of their original certification environment and profile; they must not be
relabeled, replayed, or presented as standalone acceptance. Existing queued facts
must not be silently rebuilt from current company, customer, or catalog data.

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

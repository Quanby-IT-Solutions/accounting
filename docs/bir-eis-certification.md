# Legacy BIR CAS certification adapter reference

**Superseded for Quanby E-Invoicing.** The standalone BIR integration is code-gated pending the approved standalone schema and authorized sandbox access. Environment settings cannot open that gate. BIR capture, queue processing, retry and transmission are paused; normal invoice archives and existing certification history remain available. No standalone JSON output is claimed as validated.

Use [the standalone integration gate](bir-standalone-integration-gate.md) for current requirements. The historical setup and adapter descriptions below document legacy CAS mechanics; they are not activation instructions for this branch. Do not apply their migration/setup steps as part of these tickets. No database push, seed, reset or migration was performed.

## Historical implementation reference

This integration captures **newly posted, system-issued sales and service invoices**
in a durable PostgreSQL outbox. The posting transaction saves the accounting
records, invoice archive, and EIS source snapshot together. External HTTP occurs
only after commit. Failure to save the queue rolls back posting; a later BIR
network failure does not repeat the accounting transaction or customer payment.

The environment is **certification only**. Production origins and arbitrary
endpoint paths are refused. No live transmission has been verified: the taxpayer
does not yet have certification credentials or the current approved specification.
The public guide is the basis for the implemented CAS v2.1 adapter, not proof of
certification or production approval.

## Setup

1. Apply the existing invoice migrations and then
   `20261128150000_bir_eis_submissions.sql` through the normal custom migration
   process. It is registered in `packages/db/src/apply-custom-migrations.ts`.
   Deploy the updated backend and web application together. No migration has been
   applied to a live database by this implementation task.
2. Obtain taxpayer certification portal access, application credentials, the BIR
   public key, and the taxpayer signing key/key-pair ID. Confirm the current JSON
   specification and endpoint paths for the approved CAS application.
3. Use `apps/backend/.env.eis-certification.example` as the list of server-side
   settings. Supply real values through the deployment's private backend
   configuration. Mount key files read-only inside the backend container. File
   paths are container paths, not laptop paths. Do not commit private keys or
   credentials. Do not use production taxpayer data as certification fixtures.
4. Bind `BIR_EIS_COMPANY_ID` to the certification test company. The worker cannot
   submit another company's queue using those credentials. This first version
   supports **one configured test company per backend deployment**.
5. Confirm the endpoint set and test data, then enable the integration and
   background jobs. Restart the backend. Held `configuration_required` entries
   for that company resume automatically on activation. Invalid credentials or
   changed accreditation identity remain visible for operator review/retry.

The configuration health endpoint returns missing setting **names**, never their
values or key paths. Missing credentials/files do not prevent application startup.
Posting continues to capture queued work, which becomes `configuration_required`
without contacting BIR until setup is complete.

## Transmission and tracking

The worker checks every five seconds, processing up to ten jobs per drain. The
first attempt normally starts on the next available drain; this is a dispatch
target, not a BIR processing/acceptance guarantee or a measured load SLA.

The client implements the public guide's authentication, HMAC headers, RSA
authentication encryption, RS256 JWS documents, AES-256-CBC transport encryption,
and authenticated result inquiry. It polls for processing results; the optional
taxpayer-hosted callback is not implemented.

The invoice detail panel shows the certification environment, submission ID,
status, attempt count/history, next retry, timestamps, sanitized error codes, and
per-document processing results. Public application endpoints are:

- `GET /api/v1/bir-eis/health`
- `GET /api/v1/bir-eis/submissions?invoiceId=...&status=...`
- `GET /api/v1/bir-eis/submissions/{id}`
- `POST /api/v1/bir-eis/submissions/{id}/retry`

They require the authenticated selected company and invoice-page access. Retry
also requires accounting write access. Read-only viewers cannot trigger delivery.
Accepted/rejected submissions and partially accepted batches cannot be resent by
the retry action. Server status is authoritative; the UI never infers acceptance
from HTTP 200, posting, a submission ID, or a receipt acknowledgement.

Status transitions include `queued`, `sending`, `awaiting_result`, `retry`,
`accepted`, `rejected`, `configuration_required`, and `needs_review`. Successful
receipt acknowledgement is only `awaiting_result`. Acceptance requires an inquiry
whose taxpayer/application context, submission ID, invoice UIDs, counts and each
document's `SUC001` result reconcile. Partial acceptance is `needs_review`, with
each result retained. It must not resend already accepted components.

## Recovery and audit evidence

Queue snapshots and hashes are immutable. A unique company/invoice/event/environment
key prevents repeated posting from creating duplicate jobs. A stable Submit ID is
persisted before the first invoice request. Lease tokens, row locking and fencing
prevent concurrent workers from publishing stale results.

Retries use exponential backoff with jitter and respect Retry-After. Transient
failures are bounded and eventually move to visible `needs_review`; work is not
silently deleted. An uncertain timeout or crash after dispatch requires inquiry
before any resend. Only the guide's explicit `FRS001` missing-submission result
permits reuse of the same Submit ID for another send. A generic HTTP 404 is not
that evidence. Long-unresolved inquiries require review instead of guessing
whether the result expired. This is not a claim of end-to-end exactly-once delivery.

An authorized retry can reopen a bounded inquiry window without changing the
original submission time. It cannot authorize resending an old ambiguous submission
whose inquiry history may have expired. When credentials are configured, queue
claims are scoped to that company so another company's unconfigured backlog does
not delay its new sales.

The queue retains its original invoice ID and snapshot as provenance without a
source-row foreign key, matching the document archive. An explicitly authorized
operational override deletion does not delete, alter, or cancel EIS evidence.

Start and completion attempt events are append-only. They retain allowlisted
result/error codes and per-document outcomes, not raw upstream response bodies,
credentials, bearer tokens, or customer-bearing error messages. Source payloads
remain server-side. Existing BIR report “submitted” flags are unrelated to EIS
acceptance.

## Payload coverage and explicit review cases

CAS mixed sales are separated into VATable, zero-rated, and VAT-exempt records.
They keep the original printed invoice number and get distinct stable 24-character
EIS IDs, following the guide's date + accreditation + eight-character identifier
format. Dates use Philippine time. Amounts use captured calculation facts and
must reconcile; current catalogue/tax configuration is not consulted at delivery.
Ordinary item discounts and separately categorized statutory discounts are
deducted once. Recorded NAAC VAT bases and retained original VAT remain distinct
from discounted revenue. CWT is deducted once from the appropriate single-category
document's payable amount.

The worker holds the following for review instead of inventing financial facts:

- Missing or invalid registered seller/buyer identity, registered branch code,
  or taxpayer permit number. Human branch labels such as `MAIN` are not BIR branch codes.
- Missing original line discount bases or tax classifications, unreconciled sums,
  or amounts that cannot be represented exactly in the JSON numeric range.
- NON-VAT/percentage-tax and out-of-scope line mappings not yet verified against
  the taxpayer's approved EIS specification.
- Mixed-category CWT without an explicit supported allocation. It is not divided
  proportionally by an assumed rule.
- Rejected/partially accepted submissions, uncertain identities/results, expired
  inquiry evidence, or exhausted retries.

An immutable posted snapshot is not silently rebuilt after changing today's
company profile. Review/correction of issued data must follow the appropriate
document workflow, not mutation of the queued original.

Offline entry remains draft-only and queues nothing for EIS until successful
online posting. Historical imports and previously posted invoices are not
automatically backfilled. This change covers invoice transmission; adjustment
transmission and the pre-existing adjustment-number/immutability conflict remain
separate work.

## Verification and official references

Automated tests use generated keys, mocked BIR HTTP responses, synthetic invoices
and an isolated local PostgreSQL instance. They cover signing/encryption, complete
and partial processing results, company isolation, retries, uncertain outcomes,
lease recovery, queue immutability, rollback, payload totals, and UI status. They
do not replace BIR certification testing with issued credentials and approved data.

- [Official API guide](https://eis-cert.bir.gov.ph/apiGuide/developerGuide)
- [Official API specification](https://eis-cert.bir.gov.ph/apiGuide/apiSpecification)
- [Certification downloads](https://eis-cert.bir.gov.ph/#/downloads)
- [RMC 110-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20110-2026_redacted.pdf)
- [RMC 98-2026 digest](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf)

The public guide contains inconsistent `/api` and `/v2` path examples. Configuration
requires explicit confirmation of the approved endpoint set. No endpoint probing,
credential request, authentication request or live submission was performed.

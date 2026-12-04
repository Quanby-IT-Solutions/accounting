# Restore firm client portfolio access

**Goal:** Keystar and Quanby administrators can open all imported invoices belonging to their client companies, with each seller and its branches preserved.

**Confirmed ownership:** Restore original explicit/audited client lineage, plus creator-home affiliation confirmed by the user. The user explicitly assigns every unlinked client group to Quanby: Apostol Dental and its four clients, ABC Trading Solutions, and QA Trading Solutions. Expected invoice portfolios: Keystar 253; Quanby 626; combined 879.

**Design:** Reuse client selection and one effective seller per session. An active `accounting_firm` home company plus the fresh home user's admin flag permits selecting its active business children. Ordinary company administrators and staff remain home-bound; staff retain one active branch. Existing platform access remains explicit. Firm selection does not grant platform lifecycle/member/deletion permissions. The client selector displays portfolio and per-client invoice counts; branch selection stays inside the selected seller. It does not combine unrelated sellers into a branch or reassign invoice ownership.

**Data restoration:** An explicit additive command parses whitelisted COPY data, verifies the completed original invoice import, resolves original firm lineage and the user's unlinked-to-Quanby instruction, and changes only company management/type metadata. Intermediate non-imported/empty workspaces are resolved to their portfolio root. Preserve invoice IDs, sellers, amounts, numbers, PDFs, credentials and schema. Record a separate repeat-safe manifest and invalidate affected sessions after applying.

## Tasks

- [x] Implement shared fresh session authorization for firm-managed clients across auth, API, branch checks, directory switching and realtime, with isolated boundary tests.
- [x] Restore client selection in normal/onboarding/recovery layouts, with per-client and portfolio counts, preserving branch/offline/cache boundaries and the three sidebar pages.
- [x] Implement and rehearse the explicit portfolio restoration command and identity/count checks; apply the approved mapping to `invoicing` only.
- [x] Verify both original logins across every authorized client invoice list and representative saved documents; deny the opposite portfolio, test staff restrictions, and confirm invoice/payment/document fingerprints unchanged.
- [x] Update current architecture/account documentation; review, commit and push the completed change.

## Constraints and review focus

No schema push, migration, reset, invoice posting, renumbering, email or BIR transmission. Preserve the three unrelated working files. Company relation and firm type must be loaded from the database, not browser claims or legacy role labels. Explicit target selection, cookie session projection, API guards and sockets must use the same policy. Membership/creator/audit rows alone confer no live authority. A parent firm may itself have the existing platform parent. Reparenting, archiving, demotion, stale tabs and offline queued operations must fail closed on the next request.

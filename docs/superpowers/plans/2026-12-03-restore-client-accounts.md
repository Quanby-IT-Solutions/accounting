# Restore original invoicing accounts

**Goal:** Restore the original Keystar and Quanby home-company accounts from the user-supplied CAS backup.

**Architecture:** Parse whitelisted COPY data without executing dump SQL. A separate additive seed command requires the completed invoice-import manifest, validates original identities and branch mappings, then restores credential hashes and supported page grants in one transaction. A distinct completion marker makes repeat runs preserve subsequent password and permission changes.

**Constraints:** Only the `invoicing` database; only explicitly selected companies' home users. Preserve roles, admin flags, locks, suspensions and required password changes. No platform grants, old sessions, memberships, OAuth tokens, financial changes or password resets.

- [x] Test a pure account selection and branch plan, including company isolation, ambiguous branches, credential formats and MFA refusal; implement the planner.
- [x] Test database guard, dry run, replay and identity conflicts; implement the transactional seed and explicit CLI.
- [x] Rehearse against an isolated database, including preservation of a later password/branch change on replay.
- [x] Restore the two named clients, verify original password hashes and live sign-in/company isolation, and document the command.
- [x] Prepare the reviewed seed update, tests and documentation for GitHub delivery.

**Review focus:** Accountant roles with admin flags remain administrators under current authorization; non-admin super-administrator labels do not receive new rights. Original account security restrictions remain visible. Unknown target changes abort. Reports never contain hashes or tokens.

**Verification:** 13 focused tests pass; database suite has 173 passes, 25 optional skips and zero failures. Isolated PostgreSQL rehearsal verified dry-run immutability and preservation of later passwords/branches on replay. Actual restoration verified 23 original hashes, 41 source password-history records, all company/branch assignments and original security restrictions. Both primary owners signed in successfully; each saw only its own invoices (81 and 1), and cross-client switching/document access was denied. Invoice, payment, journal and archive counts remain unchanged. Actual completed rerun was a no-op.

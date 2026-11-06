# Retiring the legacy user type

`users.role` and the existing `users.isAdmin` flag remain authoritative. The
obsolete `users.user_type` field contained the same `SuperAdmin` value for
different roles. Its removal never converts roles or grants administrator access.

For an existing environment, deploy the role-only application build first. The
new build works while the extra database field remains. Drain every older
backend, worker, and on-prem process before dropping the field: older builds
still select it. Do not run generic `db:push` during this transition; its
preflight intentionally refuses a database that still has the legacy field/type.
Historical migrations and snapshots are retained.

Inspect the configured target without changing it:

```sh
pnpm --filter @repo/db retire:user-type --expected-database DATABASE_NAME
```

Only after all old processes are stopped, run the single guarded migration:

```sh
REMOVE_LEGACY_USER_TYPE=1 pnpm --filter @repo/db retire:user-type --expected-database DATABASE_NAME --apply
```

Use the environment's normal database configuration; do not put credentials on
the command line. Inspection outputs only presence/status booleans. A pending
inspection exits with code 1. Apply checks the expected database, locks users
briefly, rejects invalid/missing roles or administrator flags, and refuses any
dependent view, index, constraint, enum column, array column, or function before
dropping the legacy field and enum with `RESTRICT`. It does not repair role data
or remove dependent objects. On failure, both drops roll back together. Retry is
safe when the field and enum are already absent.

The custom migration runner registers this retirement only when
`REMOVE_LEGACY_USER_TYPE=1`; its default path defers it. Prefer the targeted command
above for existing databases because the general runner also contains unrelated
legacy migrations. Fresh empty on-prem bootstrap creates the current schema
without the legacy field or type and needs no retirement flag.

Do not roll application code back to a build that selects `user_type` after
retirement. Resolve any rollback deployment plan before applying the drop.

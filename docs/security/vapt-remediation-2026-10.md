# October 2026 web application VAPT remediation

The October 26, 2026 report covers `qaccounting.quanbyit.com`. These changes address its three findings without a database migration or changes to existing business records.

| Finding                                         | Change                                                                                                                                                                                                                                                                                                                         | Verification                                                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WAPT-01: inconsistent password policy           | One shared policy for registration, User Management, password changes and password recovery: 12–128 characters, uppercase, lowercase, number and a special character; common passwords are rejected locally and breached passwords are rejected by the backend. Direct Better Auth credential mutation routes remain disabled. | Policy, DTO, service and recovery tests cover invalid passwords and rejection before credential writes. Existing login credentials are accepted as before. |
| WAPT-02: password reset request flooding        | PostgreSQL-backed account, IP and global hourly budgets, serialized across backend instances, return a generic HTTP 429 and `Retry-After` when exhausted. Existing and unknown accounts receive the same response rules.                                                                                                       | Concurrent request, budget expiry and HTTP response tests use mocked storage and mail delivery.                                                            |
| WAPT-03: demo data exposed in public JavaScript | Remove client fixture records and search fallbacks. Navigation contains display metadata; generic form definitions are delivered through authenticated server pages. Business records continue to come from the existing APIs.                                                                                                 | Source regression tests and a scan of a fresh production browser bundle check for the reported fixtures and internal schema markers.                       |

## Runtime requirements

The backend must reach `https://api.pwnedpasswords.com` over HTTPS. Screening follows the [Pwned Passwords range API](https://haveibeenpwned.com/API/v3#PwnedPasswords): only the first five characters of a SHA-1 hash leave the backend, with response padding enabled. Passwords, account emails and complete password hashes are never sent. This lookup does not replace the existing credential-storage hash.

If screening times out or returns an invalid response, registration and password changes return HTTP 503 before saving credentials. Existing logins continue to work. No API key is required. The rollout script tests connectivity using a fixed public hash prefix before replacing containers.

The password reset limits are 3 requests per account per hour, 20 per IP per hour, and 200 globally per hour. They use the existing verification table and transactional advisory locks. They require no schema update, Redis instance, or in-memory per-worker counter. Rate-limit rows are separate from password reset challenges.

IP limits use the socket peer by default. A deployment behind a reverse proxy must explicitly configure trusted proxy addresses through `TRUSTED_PROXY_CIDRS` and ensure its proxy supplies the real client address. Use the actual trusted proxy addresses or CIDRs; do not trust arbitrary internet sources. The same-origin Next.js API proxy intentionally does not forward arbitrary client IP headers, so requests through that proxy share its IP budget. To preserve separate IP budgets, route the password recovery endpoint directly from the trusted edge proxy to the backend. The account and global budgets apply on either route.

## Rollout to an existing Docker Compose deployment

Run from the deployed checkout after updating its source and reviewing the changes:

```sh
sh scripts/rollout-vapt-fixes.sh
```

The script builds backend and web images, checks password-screening connectivity, then replaces only those two services with `--no-deps --no-build`. It checks the web page and backend database health using read-only requests. It does not run schema push, migrations, seeds, data cleanup, resets, change environment files, or remove volumes. Retain the previous application image references for rollback through the deployment's normal image-management process.

The web Docker build automatically scans the new public JavaScript and refuses to build an image containing the targeted fixture/schema markers. For a local production build, run `node scripts/check-client-bundle.mjs apps/web/.next` after building. On a host with limited disk space, set `NEXT_DISABLE_WEBPACK_CACHE=1` to skip the regenerable Webpack disk cache; this does not change application behavior.

After deployment, expire any CDN cache of old `/_next/static/` chunks. Old images and CDN artifacts can still contain the previously shipped fixture data even after the source is fixed. Confirm a fresh unauthenticated browser receives the rebuilt chunks and run the assessor's retest against the deployed version.

Do not use database seed, fresh, reset, schema push or migration commands for this rollout. No database operation is necessary to apply these fixes. Existing accounts, password hashes, invoices, payments, journals and other accounting records are preserved.

## Retest

Use an isolated test account and test mail transport for repeated reset requests. Verify weak registration and User Management passwords return HTTP 400; acceptable new passwords pass screening; direct Better Auth mutation routes remain unavailable; over-budget reset requests return HTTP 429 with a positive `Retry-After`; other accounts and ordinary business requests still work. Avoid flooding a real user's mailbox during validation.

Inspect the new public JavaScript chunks for the fixture emails, private terminal IPs and sample records identified in WAPT-03. User-interface labels and route names remain visible where the browser needs them. Authorization continues to be enforced by backend actor and company checks.

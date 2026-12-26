# Buyer and scan app links (DLV-4)

A buyer link opens the invoice in the app, or in the browser when the app is
not installed. The buyer can view and download it without an account (M28,
P14). A printed invoice's scan link opens that invoice for signed-in staff
only, after sign-in and a fresh access check.

## Which links (AC1, AC3)

`lib/core/navigation/app_links.dart` (the ACC-3 allowlist) opens a link only
when it is `https`, on the default port, with no user part, and its host is
in `APP_LINK_HOSTS`. Every other link is ignored: a running app stays where
it is, and nothing navigates to an external URL.

| Link path | Opened at | Notes |
| --- | --- | --- |
| `/reset-password` | the same path, with `email` and `token` only | ACC-3 |
| `/buyer-invoice/<token>` | the same path | The token must be 20 to 128 URL-safe characters (`BuyerTokenSchema`). The query and fragment are dropped: the token is the only authority. |
| `/accounting/sales-invoice/scan/<invoice id>` | the same path | The ID must be a positive integer. The route redirects to `/invoices/<id>`. |

## Public buyer view (AC1, AC2)

`PublicBuyerInvoiceScreen` (`/buyer-invoice/:token`):

- **Open in any session state.** Signed out, signed in, before the session
  check, without a workspace: `appRedirect` lets it through. It sits outside
  the staff shell, so it shows no tabs and no staff actions.
- **Reads:**
  - `einvoiceFunctional.publicInvoice` (`GET /einvoice/buyer/{token}` with
    `metadataOnly=true`) gives the invoice number and expiry. An emailed
    link click records **Email received** at this step.
  - `publicInvoicePdf` (`GET /einvoice/buyer/{token}/pdf`) gives the PDF,
    checked to start with `%PDF-`, and shown page by page with share and
    print. The successful PDF request records **Invoice viewed**.
- **Its own client.** `publicBuyerDioProvider` has no cookie jar, workspace,
  idempotency or session interceptors, so a staff session or workspace is
  never sent with a buyer token.
- **Expired or foreign** (400, 404 or 410): only "This invoice link has
  expired or is not valid. Ask the seller for a new link." is shown, with no
  invoice number and no PDF request. A malformed token is not sent at all. A
  5xx is "failed" with Retry, not expired.
- **Never kept.** The providers are disposed with the screen and never cached
  (no `WorkspaceCacheStore`). A buyer path is never remembered as a sign-in
  destination (`safeReturnTo`), and the device test's network log masks the
  token.

## Scan destination (AC4)

- **Signed out:** the global redirect sends the scan path to sign-in and
  remembers it (`registeredReturnTo` accepts a well-formed scan path), then
  workspace selection, then back.
- **Signed in:** the route redirects to `/invoices/<id>`. That detail asks
  the server (`salesInvoices.get`) for this account and workspace, and shows
  denied on a refusal (INV-2).
- **Later:** DLV-3 (QR camera scanning) builds on this route.

## Verified links (web, owner decision: env-gated route)

The web serves the two association files only when their env keys are set.
Unset (the default), both answer 404, as before.

| File | Route | Keys |
| --- | --- | --- |
| `/.well-known/assetlinks.json` | `apps/web/app/.well-known/assetlinks.json/route.ts` | `APP_LINK_ANDROID_PACKAGE`, `APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS` (comma list of release signing SHA-256) |
| `/.well-known/apple-app-site-association` | `apps/web/app/.well-known/apple-app-site-association/route.ts` | `APP_LINK_IOS_APP_IDS` (comma list of `TEAMID.bundle.id`) |

- Both list only `/reset-password`, `/buyer-invoice/*` and
  `/accounting/sales-invoice/scan/*`
  (`apps/web/features/app-links/lib/well-known.ts`).
- Malformed values publish nothing.
- **App side:**
  - Android: the `autoVerify` intent filter has the reset path plus
    `pathPrefix` `/buyer-invoice/` and `/accounting/sales-invoice/scan/` for
    each `APP_LINK_HOSTS` host.
  - iOS: the associated domains are in `Runner.entitlements` (ACC-3).
- **To turn verification on in an environment:**
  1. Set the three web keys with the release signing fingerprint and the
     Apple team ID.
  2. Build the app with `--dart-define=APP_LINK_HOSTS=<web host>`.

## Tests

- `test/buyer_app_links_test.dart` (allowlist, routing, buyer view)
- `apps/web/features/app-links/lib/well-known.test.ts` (association files)
- `integration_test/buyer_app_links_test.dart` with
  `integration_test/support/buyer_app_links_seed.mjs` (sandbox only)

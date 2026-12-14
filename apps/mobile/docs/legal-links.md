# Privacy Policy and Terms of Use links (ACC-10)

The web shows **Privacy Policy** and **Terms of Use** in its public footer
(`apps/web/features/landing/components/marketing-frame.tsx`). The app links to
the same web pages; it has no copy of its own.

| Where | What |
| --- | --- |
| Sign in | "Privacy Policy · Terms of Use" under "New here? Create account" |
| Registration | The same footer under "Already have an account? Sign in" |
| More → About | Two rows under "Open-source licences", above Sign out |

## Address

`https://<first APP_LINK_HOSTS host>/privacy-policy` and `/terms-of-use`
(`lib/core/navigation/legal_links.dart`, `legalPageUrl`). That host is the web
host that serves the `.well-known` files (DLV-4), and the staff QR uses it the
same way (QR-1). With `APP_LINK_HOSTS` unset the app can't know the web
address, so the links are hidden rather than pointing somewhere wrong.

## Opening

The page opens in the browser (`url_launcher`, external application) through
`linkOpenerProvider`, so tests use a fake. If nothing can open it, one fixed
message says so; the address is never shown or logged (P14).

## Tests

`test/legal_links_test.dart`: the address, hidden without a host, both links
open the right page, the failure message, 48 dp targets, and the More rows.

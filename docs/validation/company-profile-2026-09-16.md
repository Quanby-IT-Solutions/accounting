# Company profile verification — 2026-09-16

- Replaced the company logo URL input with PNG/JPG/WebP upload (5 MB limit), preview, replace, and remove controls in onboarding and profile editing.
- Removed manual logo alt text; it is derived from the company name.
- Fixed saved company profiles not populating the onboarding form after reload.
- Setup now persists before changing local records, so failed saves retain the draft and can be retried. Continuing with approved account/tax defaults still persists those defaults.
- Removing a logo stores no logo instead of falling back to the Quanby image. Saved supplier dates are normalized for date inputs.

## Verified

Tests used the isolated local database `accounting_astra_qa_20260916` on ports 3100/3101; the configured application database's sample accounts were not populated.

- One actual image upload to configured S3 returned HTTP 201.
- Logo URL and automatically generated alt text persisted and reloaded correctly.
- Completed all five screens through the browser: Company, Accounts, Tax, Template, Opening balances, then Dashboard.
- Repeated the complete flow with simulated upload and save HTTP 503 failures; both displayed errors and allowed successful retry. Retry uploads reused the already uploaded test image.
- Verified invalid file rejection, the absence of manual URL/alt inputs, and logo removal from the post-setup edit dialog with persisted null logo URL.
- Web/backend typechecks, targeted frontend lint, 80 backend tests, and whitespace checks passed.

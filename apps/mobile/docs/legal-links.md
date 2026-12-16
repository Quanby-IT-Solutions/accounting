# Privacy policy and terms links

Every privacy policy and terms link in the app, except the onboarding
consent (RON-397), opens the same two addresses:
STR-3's `LegalPage.privacyPolicy` and `LegalPage.terms`
(`lib/core/legal/legal_links.dart`), set by the `PRIVACY_POLICY_URL` and
`TERMS_URL` build settings (defaults in `lib/core/constants/legal_constants.dart`).

| Where | Link |
| --- | --- |
| Sign in, registration, About | STR-3's links |
| Public pages and Ask Assistant (PUB-1, PUB-2) | The web's copy links to `/privacy-policy` and `/terms-of-use`; the app opens STR-3's addresses for them |
| Applicant consent (ACC-9, RON-397) | No link: the invoices.ph policy is shown inside the app, from the web's own text |

ACC-10 first built its own footer and More rows, addressed from the first
`APP_LINK_HOSTS` host. They were dropped when `mobile-app` was merged
(2026-12-14) so the app has one address per page. Which address that is
(quanbyit.com or the web's own `/privacy-policy` and `/terms-of-use` on the
production web host) is open decision D-7 in `apps/mobile/DEPLOYMENT.md`;
changing it needs only the build settings.

Pages open in the browser; if nothing can open one, a fixed message says so
and the address is never shown (P14). Tests: `test/legal_links_test.dart`,
`test/public_info_test.dart`.

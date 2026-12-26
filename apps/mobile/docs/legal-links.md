# Privacy policy and terms links

The Privacy Policy and Terms of Use are the web's. The app shows both
(`/info/privacy-policy`, `/info/terms-of-use`, `LegalScreen`) from the web's
own text (`tool/marketing_content.mjs`), so change the web content and run
the tool again. Each page has **View on invoices.ph**, which opens STR-3's
address in the browser.

| Where | Link |
| --- | --- |
| Registration, About | The in-app page |
| Public pages and Ask Assistant (PUB-1, PUB-2) | The web's links to `/privacy-policy` and `/terms-of-use` open the in-app page |
| Applicant consent (ACC-9, RON-397) | The same policy text, in the consent reader |

The web addresses default to `https://invoices.ph/privacy-policy` and
`https://invoices.ph/terms-of-use` (`lib/core/constants/legal_constants.dart`;
`PRIVACY_POLICY_URL` and `TERMS_URL` override them). The store listing uses
the same privacy address. If nothing can open a page, a fixed message says so
and the address is never shown (P14). Tests: `test/legal_links_test.dart`,
`test/public_info_test.dart`.

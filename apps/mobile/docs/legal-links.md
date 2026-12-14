# Web legal page addresses (ACC-10)

The privacy and terms links on sign-in, registration and About are STR-3's
(`lib/core/legal/legal_links.dart`, addresses from `PRIVACY_POLICY_URL` and
`TERMS_URL`). ACC-10's own footer and More rows were removed when
`mobile-app` was merged.

What remains is the address of the web's own pages, used by the public pages,
Ask Assistant and the applicant consent:
`https://<first APP_LINK_HOSTS host>/privacy-policy` and `/terms-of-use`
(`lib/core/navigation/legal_links.dart`, `legalPageUrl`). With
`APP_LINK_HOSTS` unset there is no address. The page opens in the browser
through `linkOpenerProvider`; if nothing can open it, one fixed message says
so (P14).

Covered by `test/web_legal_links_test.dart` and `test/public_info_test.dart`.

# Help and information: the web's public pages and Ask Assistant (PUB-1, PUB-2)

The web's public site shows How it works, Pricing, Requirements, FAQ, Contact
and the Help Center in its menu, and Track a ticket, Articles and About in its
footer, with an "Ask Assistant" chat on every page
(`apps/web/features/landing/components/`, routes in
`apps/web/app/(site)/(public)/(marketing)/(public-pages)/`). The app shows the
same pages with the same words. Nothing here calls the server.

| Where | What |
| --- | --- |
| Sign in | "Help and information" above "Privacy Policy · Terms of Use" |
| Setup → About | "Help and information", first row, above Open-source licences |

## Routes

All outside the shell, children of the hub, and open in every session state:
`appRedirect` lets `isPublicInfoPath` through before any other rule, like the
public buyer view (DLV-4).

| Route | Web page |
| --- | --- |
| `/info` | (the hub: the web's menu and footer) |
| `/info/how-it-works` | `/how-it-works` |
| `/info/pricing` | `/pricing` (informational: nothing is priced on the phone) |
| `/info/requirements` | `/#requirements`, the home page's "Documents checklist" |
| `/info/faq` | `/faq` |
| `/info/help` | `/help` |
| `/info/search?q=&audience=` | `/search` |
| `/info/articles/<slug>` | `/articles/<slug>` |
| `/info/contact` | `/contact` |
| `/info/track` | `/track` |
| `/info/about` | `/about` |
| `/info/assistant` | the "Ask Assistant" chat (`?chat=open` on the web) |

A link to one of these web paths opens the app's page; `/onboarding` and
`/register` open the app's application and registration (the router sends a
signed-in user on as usual); `/privacy-policy` opens like ACC-10.

## Content: one source

- `lib/features/public_info/data/marketing_content.g.dart` is generated from
  `marketing-information-content.ts` and `lib/marketing-knowledge.ts` by
  `node apps/mobile/tool/marketing_content.mjs` (Node 22.18 or later: it
  imports the TypeScript through type stripping). It holds the content as JSON
  and the SHA-256 of both sources. Never edit it by hand. It also holds the
  web's privacy policy, shown by the onboarding consent (RON-397).
- `test/public_info_test.dart` recomputes the hash, so a web content change
  that is not regenerated fails the app's tests; where Node can run it, the
  test also runs the tool with `--check`.
- The words the web writes in its components rather than in those modules
  (headings, buttons, the requirements intro, the assistant's notices) are in
  `public_info_copy.dart`; the test checks each against the web file it comes
  from.
- The search is the web's `searchMarketingArticles` (every term, the audience
  filter, Partners and Businesses with no articles); inline links follow the
  web's `InlineCopy` and `InlineContent`.

## Contact and Track a ticket

The web's forms send nothing to this app's server: off invoices.ph they open
the live support pages there (`marketing-support-handoff.tsx`, mail only on
that host). The app is never on that host, so it shows the web's words and
opens `https://invoices.ph/contact` or `/track` through `linkOpenerProvider`.
It takes no name, email or message of its own. `support@invoices.ph` opens as
`mailto:`. A failed open shows one fixed sentence without the address (P14).

## Ask Assistant

`answerQuestion` (`lib/features/public_info/data/assistant.dart`) is the web's
rule for rule: a ticket question goes to Track a ticket, then a price question
to Pricing, then the first keyword topic to its article, else to the Help
Center. Auto answers in Filipino when the question has one of the web's
Filipino words; English or Filipino can be chosen. The test checks the
patterns, their order and every reply against `marketing-assistant.tsx`.

It runs on the phone only: no network, nothing stored or logged, and the
conversation lives in the screen's state, so leaving the screen ends it. New
chat clears it. "Talk to an agent" shows the web's hand-off; "Connect me"
opens the live support form.

## Differences from the web, by design

- A link inside a sentence is also a 48 dp button under it (REL-2).
- The web's upper-case kicker "BIR E-INVOICING" is written in sentence case
  (UIUX-P5).
- The web's contact, track and hand-off form fields are not shown: the web
  sends nothing from them either, and the live pages ask for the details.
- The empty "Office" card of the web's Contact page is not shown.

## Tests

`test/public_info_test.dart` (content sync, copied words, assistant rules,
search, links through a fake opener, signed-out reachability from sign-in,
Setup → About, every page at 360x640 and 200 % text in light and dark) and
`test/app_redirect_test.dart` ("public pages"). The pages are in the signed-out
pass of `integration_test/accessibility_sweep_test.dart`.

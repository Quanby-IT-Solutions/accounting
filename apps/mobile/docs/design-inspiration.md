# Design inspiration (UIUX-P4)

The references behind the UIUX-P4 polish, by area: where each pattern comes
from, what was taken, and how it was adapted to the invoices.ph brand and
this app's rules. Patterns are adapted, never copied pixel for pixel. The
changes themselves are in `docs/verification/uiux-p4.md`.

The last column says what happened: **New** (changed in UIUX-P4),
**Kept** (the app already did this; the reference confirmed it) or **Gap**
(not adopted, with the reason).

## How the references were gathered, and their limits

- Public pages only: no sign-in, no sign-up, no purchase.
- Most app evidence is the vendor's own product, help or developer pages
  describing the screen, not a screenshot library.
- **Not readable:** m3.material.io, Apple's Human Interface Guidelines and
  wise.design returned no content to the reader (they render with
  JavaScript). Mobbin, Page Flows and Refero are gated and were not opened.
  The Material 3 numbers below therefore come from Google's Material
  Components documentation on GitHub, developer.android.com and the Flutter
  team's `animations` package.
- **Not reached:** GCash, Maya, Revolut, Mercury, N26, Cash App, PayPal,
  Wave, and the Zoho and QuickBooks mobile pages.
- **Fewer than three shipped apps** for: A Dashboard (two, plus a thin
  third), E Credits (one), G Sign-in (one), H Settings (one), J Foundations
  (one; mostly platform guidance). Those areas lean on platform guidance and
  usability research instead.
- No screenshot of another product is kept in this repository.

## J. Foundations

| Source                                                                                                                                                               | Pattern taken                                                                                                                                         | In this app                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Material motion tokens](https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md)                                      | Durations in steps (short 50 to 200 ms, medium 250 to 400 ms); standard easing `cubic-bezier(0.2, 0, 0, 1)`; decelerate to enter, accelerate to leave | **New:** `AppMotion` gains a 300 ms page step and the standard, decelerate and accelerate curves. Nothing runs longer than 300 ms (P6)                        |
| [Flutter `animations`](https://pub.dev/packages/animations) and the same Motion page                                                                                 | Shared axis for parent to child; fade through between unrelated destinations                                                                          | **New:** a screen opens along the shared axis (Android; iOS keeps its push and swipe back); tabs change with a fade through. Neither paints a fill of its own |
| [Flutter `disableAnimations`](https://api.flutter.dev/flutter/widgets/MediaQueryData/disableAnimations.html)                                                         | Skip non-essential motion when the platform asks                                                                                                      | **New:** with reduced motion a screen or a state is simply there (`AppMotion.reduced`)                                                                        |
| [WCAG 1.4.1 Use of colour](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)                                                                            | Colour is never the only signal                                                                                                                       | **New:** every status pill carries an icon as well as its word (P1)                                                                                           |
| [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/apps)                                                                            | 48x48 dp targets; 4.5:1 text contrast                                                                                                                 | **Kept** (REL-2). The new pairings (result message, hero action) are tested for contrast                                                                      |
| [Compose Material 3](https://developer.android.com/develop/ui/compose/designsystems/material3)                                                                       | A small fixed shape and type scale; tonal, not shadow, elevation                                                                                      | **Kept** from UIUX-P0; now written down in `docs/brand.md`                                                                                                    |
| [Wonderous styles](https://github.com/gskinnerTeam/flutter-wonderous-app/blob/main/lib/styles/styles.dart)                                                           | One styles file as the only source of insets, radii and times                                                                                         | **Kept:** `lib/core/theme/app_styles.dart`                                                                                                                    |
| [Material Snackbar](https://github.com/material-components/material-components-android/blob/master/docs/components/Snackbar.md)                                      | A short result message that floats above the bottom navigation                                                                                        | **New:** the SnackBar is restyled in the theme (inverse surface, field radius, floating)                                                                      |
| [NN/g skeleton screens](https://www.nngroup.com/articles/skeleton-screens/)                                                                                          | Skeleton for a full-page load; spinner for one module                                                                                                 | **Kept:** `AppLoadingSkeleton` for pages, a spinner inside a busy button                                                                                      |
| [Stripe: loading](https://docs.stripe.com/stripe-apps/patterns/loading)                                                                                              | A pending button disables a second submit                                                                                                             | **Kept** (P08)                                                                                                                                                |
| [Stripe: empty state](https://docs.stripe.com/stripe-apps/patterns/empty-state), [NN/g empty states](https://www.nngroup.com/articles/empty-state-interface-design/) | Say why it is empty and what to do next; a different message when filters hide the data                                                               | **Kept:** `AppEmptyState` has both kinds. **New:** the state icon sits on a soft tile and settles in once                                                     |
| [NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/)                                                                                   | Name the thing; buttons say the outcome                                                                                                               | **Kept** in the dialogs checked (sign-out with drafts). **New:** dialog titles use the heading face                                                           |

## A. Dashboard

| Source                                                                                         | Pattern taken                                  | In this app                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [Ramp mobile](https://ramp.com/mobile-app)                                                     | One number first, then the action              | **New:** the hero's Export CSV is a quiet wash of the card's own colour, so net invoiced is the loudest thing on the screen |
| [Stripe Dashboard mobile](https://docs.stripe.com/dashboard/mobile)                            | Each metric with its scope; estimates labelled | **Kept:** the hero names its branch scope and when the figures were generated                                               |
| [Xero Accounting app](https://www.xero.com/nz/accounting-software/xero-accounting-mobile-app/) | Leads with what is owed                        | **Kept:** Outstanding is one of the four tiles under the hero                                                               |
| [Stripe invoices list](https://docs.stripe.com/invoicing/dashboard/manage-invoices)            | Export gives exactly the filtered rows         | **Kept**                                                                                                                    |
| Stripe and Xero (above)                                                                        | A trend chart                                  | **Gap:** the report endpoint returns totals only, no series; a chart needs a server change, so `fl_chart` was not added     |

## B. Invoices register

| Source                                                                                                                                                                         | Pattern taken                                                     | In this app                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [Monzo feed](https://monzo.com/blog/how-we-unified-our-customers-activity-on-the-new-home-screen)                                                                              | The row's name is read first; the amount is the right-hand anchor | **New:** a long invoice number takes the row's whole width instead of being cut; the amount and status sit under it at the right edge |
| [Stripe invoices list](https://docs.stripe.com/invoicing/dashboard/manage-invoices), [Stripe Badge](https://docs.stripe.com/stripe-apps/components/badge.md?app-sdk-version=9) | Status as a badge from a small fixed vocabulary                   | **New:** six status tones, each with its own icon                                                                                     |
| [Stripe: filter controls](https://docs.stripe.com/stripe-apps/patterns/filter-controls)                                                                                        | A chip per active filter; "Clear" only when something is active   | **Kept:** `ListFilterBar`                                                                                                             |
| Principle P2 (`docs/uiux-p4-spec.md`), no outside reference                                                                                                                    | One main action; the list starts high                             | **New:** New invoice and Post invoice share one row                                                                                   |

## C. Invoice detail and PDF

| Source                                                                                                                                                                             | Pattern taken                                                   | In this app                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Principle P1 (`docs/uiux-p4-spec.md`), no outside reference                                                                                                                        | The amount leads the summary                                    | **New:** Total due is the largest figure on the summary card; every fact's value ends at the right edge in tabular figures                                           |
| [Stripe Dashboard mobile](https://docs.stripe.com/dashboard/mobile), [Square Invoices](https://squareup.com/help/us/en/article/6636-manage-your-invoices-with-square-invoices-app) | A bottom action bar: one primary action, the rest behind "more" | **Kept:** the actions are pinned in the footer. **Gap:** Collect payment stays an outlined button beside Create buyer link (an existing device test names it as one) |
| [Stripe invoicing overview](https://docs.stripe.com/invoicing/overview)                                                                                                            | An issued invoice is never edited, it is credited               | **Kept** (P10)                                                                                                                                                       |

## D. Invoice editor

| Source                                                                                                          | Pattern taken                                                      | In this app                                                                            |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| [Square Invoices: create](https://squareup.com/help/article/6635)                                               | Sections in a fixed order, then a preview of the real document     | **Kept:** the server preview is the gate before posting                                |
| [Stripe: progress stepping](https://docs.stripe.com/stripe-apps/patterns/progress-stepping)                     | The final action is the primary button, in a footer that stays put | **Kept:** the pinned Create & Post, with the reason under it while it is not available |
| [NN/g form errors](https://www.nngroup.com/articles/errors-forms-design-guidelines/)                            | An icon as well as colour; errors found in place                   | **Kept:** `FormErrorBanner` (icon, and it scrolls to the field)                        |
| [Android layout basics](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-basics) | The focused field stays above the keyboard                         | **Kept** (REL-2)                                                                       |

## E. Credit memos and refunds

| Source                                                                                        | Pattern taken                                         | In this app                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Stripe credit notes](https://docs.stripe.com/invoicing/dashboard/credit-notes)               | Start from the invoice; a reason first; the cap shown | **Kept**                                                                                                                                                                                                                  |
| [Stripe Badge](https://docs.stripe.com/stripe-apps/components/badge.md?app-sdk-version=9)     | Status as a badge, not a sentence                     | **New:** a memo's or refund's Status is a pill with its icon, and its amounts end at the right edge. **Gap:** in the history rows the status is still part of the title ("RET-… · Posted"); existing tests read that text |
| [Zoho Invoice: payments](https://www.zoho.com/uk/invoice/help/invoice/payments-received.html) | A refund is recorded against its credit note          | **Kept**                                                                                                                                                                                                                  |

No verified reference was found for a status timeline, so none was added.

## F. Collections and receipts

| Source                                                                                                        | Pattern taken                                                | In this app                                                                   |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| [Zoho Invoice: record payment](https://www.zoho.com/uk/invoice/help/invoice/payments-received.html)           | Withholding is its own field, apart from the amount received | **Kept:** received, applied, change and withholding stay separate             |
| [Square Invoices](https://squareup.com/help/us/en/article/6636-manage-your-invoices-with-square-invoices-app) | The payment starts from the invoice                          | **Kept**                                                                      |
| [Stripe: progress stepping](https://docs.stripe.com/stripe-apps/patterns/progress-stepping)                   | A task takes the whole screen; its action is in the footer   | **New:** the collection form hides the navigation pill, like every other form |
| [Stripe Dashboard mobile](https://docs.stripe.com/dashboard/mobile)                                           | The receipt is reached from its payment                      | **New:** each row in Payments and receipts shows a chevron                    |

## G. Sign-in, startup, workspace

| Source                                                                                              | Pattern taken                                         | In this app                    |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------ |
| [Stripe: multiple accounts](https://docs.stripe.com/get-started/account/multiple-accounts)          | The current account's name is the switcher            | **Kept:** the workspace banner |
| [Flutter `animations`](https://pub.dev/packages/animations)                                         | Fade through for a change of context                  | **New:** tab to tab            |
| [Android sign-in guidance](https://developer.android.com/design/ui/mobile/guides/patterns/passkeys) | Consistent "Sign in" wording; few choices up front    | **Kept**                       |
| [Android splash screens](https://developer.android.com/develop/ui/views/launch/splash-screen)       | Leave the splash only when the first screen is stable | **Kept** (BRAND-2)             |

## H. More, Setup, Account

| Source                                                                                               | Pattern taken                                                 | In this app                                                                                  |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [Android settings patterns](https://developer.android.com/design/ui/mobile/guides/patterns/settings) | Headings between groups; the sub-screen title matches the row | **Kept**                                                                                     |
| [Stripe Badge](https://docs.stripe.com/stripe-apps/components/badge.md?app-sdk-version=9)            | A positive state has its own look                             | **New:** "Active" (a tax code, for example) is a done status with a check, not a waiting one |
| [NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/)                   | Destructive actions name the outcome                          | **Kept**                                                                                     |

## I. Offline and downtime

| Source                                                                                                                                                                                                       | Pattern taken                                                                      | In this app                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [Square: offline payments](https://squareup.com/help/us/en/article/8551-view-offline-payments)                                                                                                               | Pending items carry an icon and a label                                            | **New:** an offline mapping's status is a pill with its icon             |
| [Stripe: empty state](https://docs.stripe.com/stripe-apps/patterns/empty-state)                                                                                                                              | An empty state says what it is                                                     | **New:** the empty Offline Queue has a title ("Nothing waiting to sync") |
| [Stripe Terminal offline](https://docs.stripe.com/terminal/features/operate-offline/collect-card-payments.md?terminal-card-present-integration=terminal&reader-type=bluetooth&terminal-sdk-platform=android) | An unknown outcome stays pending and is reconciled, never recreated                | **Kept** (P08, P09)                                                      |
| [web.dev: offline UX](https://web.dev/articles/offline-ux-design-guidelines), [Stripe: communicating state](https://docs.stripe.com/stripe-apps/patterns/communicating-state)                                | Say what state the app is in; a banner for conditions, a short message for results | **Kept**                                                                 |

# Workspace welcome and page tour (RON-370)

The phone's version of the web's `apps/web/features/page-tour`. Code: `lib/features/page_tour/`.

## Welcome

Finishing onboarding, in the setup wizard or from the readiness panel, queues the welcome for that user and company (`queueWelcome`). It opens over the shell as soon as the workspace and its access are known:

1. **Congratulations**, with Continue.
2. **Terms and conditions**. "I've read and agree" works only once the text was scrolled to its end. The only other way out is Sign out (with the usual check for unsynced drafts); system Back does nothing.

After agreeing, the app opens the first visible tab and then the tour, unless it was seen before. If the app closes or the user signs out first, the welcome comes back at the step it had reached.

The terms are the web's **sample text**, copied word for word (`data/sample_terms.dart`). When approved terms replace them on the web, replace them here and change `termsVersion`.

## Tour

One card at a time, beside the part it explains, which stays lit. Steps name only pages the user can open (`tourSteps(access)`). Texts hold no amount, name or invoice number.

- It opens by itself once, as on the web: for an account less than 30 days old that lands on the dashboard or the invoice register. For someone who runs setup it waits until the server says onboarding is finished. It never opens by itself under a test binding (`pageTourAutoStartProvider`).
- Skip, Finish and system Back all count as seen. Being signed out during the tour does not.
- **Setup > Take a tour** (under Sign out) opens it again at any time.

A part is marked with `TourTarget(id, child:)`. The tabs are marked in both the bottom bar and the side rail, so the tour follows the layout when the window changes. A new step needs a target that is on screen on every page of the shell.

## What is remembered

`WelcomeProgressStore` keeps, per server and user, the queued step, the company ID, which terms were agreed to and when, and whether the tour was seen. It is a preference of this phone in `shared_preferences`, like the remembered branch. It is not in `WorkspaceCacheStore`, because sign-out empties that cache and every sign-in would then repeat the tour. It holds no workspace records and grants nothing. The agreement is recorded on the phone only, as the web records it in the browser only.

## Motion

The tour fades in, the light moves between parts, and the tick on the congratulations settles in, all with `AppMotion`. With reduced motion nothing moves. There is no confetti: motion here explains and never decorates (`brand.md`).

Tests: `test/ron_370_page_tour_test.dart`.

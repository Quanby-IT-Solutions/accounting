# UIUX-P4 spec: polish the app against real-world inspiration

The full brief for the UIUX-P4 goal. The goal text is a short version of this
page; where they differ in detail, this page wins.

Mobile only (`apps/mobile`); no backend, contract or web change. Builds on
UIUX-P0 to P3 (already shipped): refine, don't rebuild.

## Base and brand

- Base: `origin/mobile-app` at the start. Theme: the one on `mobile-app` then
  (`docs/brand.md`; if PR #48 was merged first, its theme).
- Brand rules in `docs/brand.md` and `test/brand_theme_test.dart` stay
  binding: colours only from theme roles, Parkinsans Bold for headings only,
  Inter for everything else, money in Inter with tabular figures, BrandLogo
  rules, never white text on verified green.

## Design principles

Every change must serve one; cite it in the verification doc.

- **P1 Money first:** amounts right-aligned and tabular; the biggest figure
  on screen is the one the user came for; status shown by text and icon,
  never by colour alone.
- **P2 One primary action per screen,** in the same place (bottom, within
  thumb reach); secondary actions in a menu.
- **P3 Progressive disclosure:** summary first, details on demand; no screen
  opens on a wall of fields.
- **P4 Every state designed:** loading (skeleton), empty (what and what to do
  next), error (what happened, Retry), denied, offline, unconfirmed; the same
  component for the same state everywhere.
- **P5 One spacing scale** (4/8/12/16/24/32), one type scale
  (`docs/brand.md`), one corner radius per component size.
- **P6 Motion explains, never decorates:** 150 to 300 ms, standard easing,
  transitions show where things came from; off when the system's
  reduce-motion is on.

## Approved (record "asked: approved")

- **Inspiration browsing** in a new Chrome tab: Mobbin (free browsing only),
  Page Flows, Refero, Dribbble, Behance, m3.material.io, Apple HIG, the
  Wonderous source on GitHub. No sign-in, no sign-up, no purchase. Reference
  screenshots stay outside the repo (scratchpad); the repo keeps only links
  and notes.
- **New packages:**
  - `flutter_animate` (micro-interactions);
  - `animations` (Material transitions: container transform from list row to
    detail, shared axis between steps);
  - `fl_chart` for the dashboard, only if the existing dashboard endpoint
    already returns a series (no new endpoint).

  Nothing else. Each package is recorded in the verification doc with why.

- **Not approved**, with the reason recorded:
  - `flutter_slidable`: the register already has a row menu, and swipe-only
    actions hurt screen-reader users.
  - `wolt_modal_sheet`: Material bottom sheets are restyled instead.
  - `toastification`: SnackBar is restyled through the theme instead; screen
    readers announce it and existing tests find it.
  - `lottie`, `rive`: no brand animation assets.
  - `shimmer`: `skeletonizer` is already used.
  - `smooth_page_indicator`: there is no carousel.
- **Microcopy** changes for clarity (labels, empty states, hints), except
  legal and financial terms, invoice and credit wording the tests or REL-1
  pin, and the server's `softwareName`.

## Areas, in order

Foundations first, so every screen inherits them; then by traffic. For each
area look at 3 or more real apps; starting points: Stripe, Mercury, Ramp,
Wise, Revolut, GCash, Maya, QuickBooks, Xero.

- **J. Foundations:** tokens (spacing, radius, elevation, motion durations)
  in `lib/core/theme`; the shared state, list, card, sheet, dialog, snackbar
  and button widgets in `lib/shared/widgets`; page and container transitions
  in the router.
- **A. Dashboard:** KPI hierarchy, period filter, amounts, trend.
- **B. Invoices register:** row density, status chips, amount alignment,
  search and filters, empty, loading, end of list.
- **C. Invoice detail and PDF:** summary first, status and document state,
  actions, line facts.
- **D. Invoice editor** (create, draft edit, lines, pickers, scan review):
  form flow, sticky primary action, validation, money entry.
- **E. Credit memos and refunds:** history, status timeline, request and
  decision dialogs.
- **F. Collections, payments and receipts.**
- **G. Sign-in, startup, workspace switcher.**
- **H. More hub, Setup screens, Account.**
- **I. Offline and downtime screens.**

## Done when

1. **Audit:** before screenshots of every screen (light and dark, 360x640 and
   a large phone) on `emulator-5554` and the iOS simulator against a fresh
   sandbox (same seeds as REL-2), plus a ranked list of UI/UX issues per area
   (severity, screen, what is wrong, user impact, which principle it breaks).
2. **Inspiration board:** `docs/design-inspiration.md` lists, per area, each
   reference (app, link, the pattern taken) and how it was adapted to our
   brand and rules. Patterns are adapted, never copied pixel for pixel.
3. **Implementation:** every high and medium issue from item 1 fixed, area by
   area in the order above, mainly in shared widgets and theme so screens
   stay consistent. Low issues fixed or listed as gaps.
4. **No behaviour change:** same routes, gating, capability keys, network
   calls, write flows, idempotency, offline rules, P01 to P15. Money stays
   decimal strings (a chart may use `double` for drawing only, never for a
   shown or summed figure); numbers are server-allocated; gated features stay
   hidden. If a fix needs a behaviour change, list it as a gap.
5. **Accessibility holds** (REL-2, `docs/acceptance.md`): 48x48 targets,
   labels, visual focus order, 360x640 at 200 % text with and without the
   keyboard, no overflow, reduce motion honoured, contrast checked by test
   for any new colour pairing.
6. **Tests:**
   - Existing tests unmodified, except the standing approved cases (appending
     to lists, replacing "coming in" placeholders), each marked UIUX-P4.
   - New widget tests for every changed shared widget and screen layout,
     including the reduce-motion path.
   - `dart format`, `flutter analyze` and the full `flutter test` pass (only
     the known `offline_draft_test` failure).
   - `integration_test/accessibility_sweep_test.dart` passes once on Android
     and once on the iOS simulator; logcat shows 0 Flutter errors.
   - If a package was added: `flutter build apk --release` (throwaway key, as
     in BRAND-2) and `scripts/check-apk-assets.sh` pass.
7. **After screenshots** of the same screens as item 1, before and after per
   area, in `docs/verification/uiux-p4.md`, with the principle each change
   serves, decisions (standing vs asked), packages added and not added (with
   reasons), results and gaps.
8. **Docs:** update `docs/brand.md` for the new tokens and motion rules;
   update the Brand bullet in `.ruler/mobile-rules.md` (then
   `pnpm dlx @intellectronica/ruler apply`) only if a rule changed; update
   the feature docs whose screens changed.
9. **Commit and clean up:** one area per commit as `[UIUX-P4] <area>`, plus
   this spec; push `mobile-app`. Revert unrelated churn (`pubspec.lock`
   unless a package was added, `Podfile.lock`, `pbxproj`, `.g.dart`). Stop
   the sandbox, remove `qe-*` containers, shut down the simulator.

## Out of scope (still a gap, don't attempt)

VoiceOver on a physical iPhone; Liquid Glass effects; any new feature or
screen.

## Output (short)

Status; areas done; top changes per area with before and after; packages
added and declined; tests (unit, Android sweep, iOS sweep, release build);
decisions (standing vs asked); pushed commits; gaps and next action.

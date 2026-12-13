# UIUX-P5 spec: rebuild every screen from real-world inspiration

UIUX-P4 was briefed as "refine, don't rebuild" and the owner found the app
visually unchanged. P5 is the rebuild: every screen's layout and widgets are
redesigned from what shipped finance and invoicing apps do. Mobile only
(`apps/mobile`); no backend, contract or web change.

The references are in `docs/design-inspiration.md` ("UIUX-P5"). The App
Store screenshots of 23 apps were read as images; other sources are text.

## What stays (binding)

- **Behaviour:** same routes, gating, capability keys, network calls, write
  flows, idempotency, offline rules, P01 to P15, REL-1 gated features. A
  redesign that needs a behaviour change is a gap, not a change.
- **Money:** decimal strings, shown through `AmountText` / `formatMoney`.
  Nothing is summed on the phone; a bar or chart may use `double` for
  drawing only.
- **Brand** (`docs/brand.md`): colours only from theme roles and
  `BrandColors`; no colour literal outside `lib/core/theme/brand_colors.dart`;
  never `colorScheme.secondary` or `.tertiary`; Parkinsans Bold for
  headings only; Inter for everything else; money in Inter, tabular; the
  logo is always `BrandLogo`.
- **Accessibility** (REL-2, `docs/acceptance.md`): 48x48 targets, a
  `tooltip` on every `IconButton`, labels, focus order, 360x640 at 200 %
  text with and without the keyboard, no overflow, status never by colour
  alone, reduced motion honoured (`AppMotion.reduced`).
- **Semantics labels and visible wording that tests or REL-1 pin.** Keep a
  screen's existing strings unless a change is plainly clearer; never
  "Record payment" or "Record collection".
- **No timers on build:** no `flutter_animate`, no animation that starts a
  timer when built. Use implicit animations and `TweenAnimationBuilder`.

## Tests

- Existing tests keep passing. The owner approved (2026-12-13, asked)
  updating assertions that **only pin the old look**: colours, radii, sizes,
  widget types used for layout, the position of an element. Mark each
  changed line `UIUX-P5`. Never change a behaviour, access, money, offline,
  idempotency or accessibility assertion: change the code instead.
- Add widget tests for each rebuilt layout in a new `test/uiux_p5_<area>_test.dart`:
  the main elements are there, 360x640 at 200 % text has no overflow in
  light and dark, and the primary action is reachable.

## The design language

| Element | P4 (before) | P5 |
| --- | --- | --- |
| Page | White, grey slab cards (radius 22) | White; cards are the page's colour inside a hairline (`AppSurfaces.card`, radius 16); dark lifts cards one tonal step |
| Lists | A grey slab per row or group | Flat rows split by hairlines inside one hairline card (`GroupedListCard`), a round tinted avatar or icon leading each row |
| Biggest figure | 38, inside a slab | 44 on the dashboard hero, 36 on a record (`SummaryHeader`), left-aligned; centred on receipts and results; cents at 62 % |
| Status | Grey or outlined pills | A soft wash and dark ink of one hue per meaning (`BrandColors.status`): grey draft, blue posted, green paid, amber partial or pending, red cancelled or rejected, violet refunded; always the word and its icon |
| Buttons | 52 dp, radius 16 | Pills (stadium), 56 dp for the screen's primary action (`AppSizes.control`), 48 dp otherwise |
| Fields | Outlined, radius 16 | Outlined, radius 14, 56 dp |
| Headings | Centred logo and subtitle on entry screens | Left-aligned `AuthHeading` (30, Parkinsans) with one sentence under it |
| Record screens | A facts card first | `SummaryHeader` (status, figure, caption, progress), then a `QuickActionRow`, then facts, lines and documents as hairline groups |
| Group labels | Upper-case kickers | Sentence case, 14 / 600, muted (`AppGroupLabel`) |
| Errors on a form | Red text | An icon and words on the danger wash (`AuthError`, `FormErrorBanner`) |

Shared pieces (owned by the lead; screens use them, they don't restyle
them): `lib/core/theme/*`, `AppCard`, `GroupedListCard`, `EntityRowTile`,
`StatusPill`, `FactRow`, `AmountText`, `StateView` and friends,
`SectionedFormLayout`, `FormSection`, `StickyFormFooter`, `StickyActionBar`,
`AppButton`, and the new `shared/widgets/display/`: `AppAvatar`,
`AppGroupLabel`, `QuickAction`, `QuickActionRow`, `SummaryHeader`.

## Screen rules

1. **One job per screen, stated at the top.** A record opens on its status
   and figure; a list opens on its rows; a form opens on its first field.
   Explanatory paragraphs move under the thing they explain, as helper text.
2. **One primary action, at the bottom,** in a `StickyActionBar` or
   `StickyFormFooter`, 56 dp. Secondary actions are a `QuickActionRow`
   under the header, or the overflow menu. Never two filled buttons
   stacked at the top of a list.
3. **Rows, not slabs.** Row anatomy: avatar or icon (40), title 16 / 600,
   one muted line, amount at the right with the status under it.
4. **Group and label.** Related facts sit in one hairline card under an
   `AppGroupLabel`; 24 between groups, 16 inside.
5. **Disabled with the reason** in words next to the control.
6. **States:** skeleton that mirrors the layout, `AppEmptyState` with the
   next action, `AppErrorState` with Retry; an unknown outcome is its own
   neutral state, never red.
7. **Sheets** for choices and reasons typed by the user; dialogs only to
   confirm an irreversible step, naming the thing and the outcome.

## Audit of the P4 screens (what P5 fixes)

| Area | Problem seen in the captures |
| --- | --- |
| Everywhere | Grey slab on white for every group; three corner radii in one view; upper-case kickers; no colour except the forest button |
| Sign-in, recovery | A centred logo and a grey card of fields; links stacked under the button with no hierarchy |
| Workspace chooser | Radio rows in a grey slab; no company identity |
| Header | The workspace sits in a grey capsule that reads as a search field |
| Dashboard | Search and filters above the figure the user came for; hero and tiles are both slabs; export competes with the amount |
| Invoices | Two stacked buttons above the list; each row a slab with pills on the left and amount on the right at different baselines; the buyer is the second line |
| Invoice detail | Tags, four facts and three paragraphs before anything actionable; the one action is an outlined button at the bottom |
| Editor | A branch field, a scan button and three slabs before the first line item |
| Credits | "Record refund" as the loudest element; status inside the row title |
| Collection | A facts slab, then a column of bare fields; the amount to collect is not the biggest thing |
| More, setup | Grey slab menu; setup lists put a full-width filled button above every list |
| Offline | Three buttons and three "Prepare this phone first." lines in one slab |
| Account | A dozen bare fields under one "Profile" label |

## Areas and owners

| Area | Screens |
| --- | --- |
| Foundations | theme, tokens, shared widgets (lead) |
| A Shell and dashboard | bottom navigation, header, More hub, dashboard |
| B Invoices | register, detail, historical record, PDF, buyer link and email, QR scan |
| C Editor | new and edit draft, lines, pickers, scan and OCR review |
| D Credits and collections | credit memos, invoice credits, request, refund, collect, receipts |
| E Entry and account | sign-in, registration, recovery, two-factor, password change, startup, workspace chooser, account, security, deletion |
| F Setup | company profile, invoice setup, tax, branches, terminals, customers, products, users, access |
| G Offline and downtime | queue, preparation, drafts, reconciliation, downtime records and report, paper record, buyer view |

## Done when

Every screen rebuilt to the rules above; `dart format`, `flutter analyze`
and the full `flutter test` pass (only the known `offline_draft_test`
failure); the accessibility sweep passes on the Android emulator; before
and after pictures and the list of changed test assertions are in
`docs/verification/uiux-p5.md`; `docs/brand.md` and
`docs/design-inspiration.md` updated; pushed to `mobile-app`.

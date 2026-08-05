# QAcctg Login Redesign — Design QA

## Comparison target

- Source visual truth: `/Users/tonzxzzz/.codex/generated_images/019f91e6-278b-7350-a749-331be0cdbc85/call_94QFrSQysKZuLqA2UozT2tGq.png`
- Rendered desktop evidence: `/Users/tonzxzzz/.codex/visualizations/2026/07/24/019f91e6-278b-7350-a749-331be0cdbc85/qacctg-login-desktop-finalstate.png`
- Rendered mobile evidence: `/Users/tonzxzzz/.codex/visualizations/2026/07/24/019f91e6-278b-7350-a749-331be0cdbc85/qacctg-login-mobile.png`
- Demo modal evidence: `/Users/tonzxzzz/.codex/visualizations/2026/07/24/019f91e6-278b-7350-a749-331be0cdbc85/qacctg-login-demo-modal-playwright.png`
- Side-by-side comparison: `/Users/tonzxzzz/.codex/visualizations/2026/07/24/019f91e6-278b-7350-a749-331be0cdbc85/qacctg-login-comparison.png`
- Desktop viewport: 1440 × 1024 CSS px at device scale factor 1
- Mobile viewport: 390 × 844 CSS px at device scale factor 1
- Source pixels: 1487 × 1058, normalized to 1440 × 1024 for comparison
- Implementation pixels: 1440 × 1024
- State: signed-out login; demo modal checked separately

## Full-view comparison evidence

The source and desktop implementation were combined into one 2880 × 1024 comparison image and inspected together. The implementation preserves the selected concept's 62/38 command-center split, midnight-navy canvas, right-edge light sign-in panel, two-line command headline, red active accent, muted product preview, proof strip, and vertically composed authentication flow.

## Focused-region evidence

- Sign-in surface: heading, tabs, labels, inputs, password visibility action, email CTA, Google action, demo access, and security reassurance were inspected at native desktop resolution.
- Demo chooser: the open modal was inspected at 1440 × 1024. It contains three distinct workspace actions, supporting descriptions, role labels, close affordance, and sample-data notice.
- Mobile: 390 × 844 capture showed a single-column form, visible QAcctg identity, no horizontal overflow (`scrollWidth: 390`), and intentional vertical scrolling for the final reassurance content.

## Required fidelity surfaces

- Fonts and typography: Inter-based product typography, strong 0.96 hero line height, compact label scale, and readable 15 px form content match the source hierarchy.
- Spacing and layout rhythm: desktop tracks, panel radius, proof strip, form width, field spacing, and primary action hierarchy align with the accepted composition.
- Colors and tokens: midnight navy, warm white, QAcctg red, and restrained gold verification accents match the selected direction. Explicit dark-mode overrides keep the light form surface stable.
- Image quality and asset fidelity: the supplied QAS logo is used directly. The command-center grid is a dedicated generated raster asset, while live product text and tables remain code-native.
- Copy and content: above-the-fold copy matches the selected concept. Demo access intentionally changes from a direct account link to a chooser because the user explicitly requested a modal.

## Comparison history

### Iteration 1

- [P1] A stored dark-theme preference was overriding light form controls.
  - Fix: added explicit light-surface dark-mode overrides for inputs and secondary/demo actions.
- [P2] Hero typography and preview density caused avoidable overlap.
  - Fix: reduced the desktop hero scale, constrained body copy, and lowered preview opacity.

### Iteration 2

- Post-fix comparison showed no remaining actionable P0/P1/P2 mismatch in the captured desktop state.
- Additional polish added after the comparison: mail/lock leading icons, consistent light button borders in dark preference, and the source's two-line security reassurance.
- Automated post-polish verification passed: TypeScript, production build, and all eight Chromium login tests.

## Browser and interaction checks

- In-app browser page identity: `http://localhost:3001/login`, title `Quanby`
- Meaningful DOM rendered with the command headline, complete form, sign-up link, and demo trigger.
- Console errors/warnings: none in captured desktop and mobile checks.
- Automated interaction path: `/login` → `Open demo accounts` → `Choose a demo workspace` → three account options visible → Escape closes the modal.
- Quick-login path: chooser → `Complete demo` → redirect to dashboard or company profile.

## Remaining blocker

After the last visual-polish edit, the in-app browser rejected the final reload under its URL security policy. Per browser safety rules, no alternate browser workaround was attempted for that final recapture. The last edit is covered by type checking, production compilation, and the full login interaction suite, but the required post-edit browser-rendered screenshot could not be captured.

## Final result

final result: blocked

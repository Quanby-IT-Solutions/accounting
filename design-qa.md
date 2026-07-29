# Login redesign design QA

## Source visual truth

- Reference: `/var/folders/gp/8mn3sdb94dl00q2ybjqz29fw0000gn/T/codex-clipboard-678e34ae-c416-4463-bf94-0c797fe32037.png`
- Reference pixels: 1952 × 1270, including browser chrome.
- Intended visual direction: split-screen purple product story rail with a compact dark sign-in experience.

## Implementation evidence

- Desktop screenshot: `/tmp/qacctg-login-desktop.png`
- Desktop viewport: 1440 × 900 CSS pixels, device scale factor 1.
- Mobile screenshot: `/tmp/qacctg-login-mobile.png`
- Mobile viewport: 390 × 844 CSS pixels, device scale factor 1.
- State: signed out, empty login form, collapsed demo access, no validation error.

## Comparison

The desktop implementation preserves the reference's major composition: a purple branded rail, dark workspace surface, small welcome badge, compact sign-in heading, bordered dark form card, purple primary action, divider, and Google action. The mobile implementation removes the rail and keeps the form centered with no horizontal overflow, which is the expected responsive adaptation.

The login palette and shadows are defined in `apps/web/core/styles/globals.css` as shared `--auth-*` theme tokens; the layout and form consume those tokens rather than owning a separate color system.

Focused checks covered the logo treatment, heading hierarchy, form-card spacing, input contrast, action hierarchy, and responsive collapse. The supplied QAS logo asset is reused rather than approximated.

## Findings

- No actionable P0, P1, or P2 visual findings.
- P3: The left-rail copy is adapted for QAcctg rather than copied from QLegal, as required by the accounting product context.
- P3: Demo access remains available as a collapsed secondary control so it does not compete with the primary sign-in flow.

## Verification

- `pnpm --filter @repo/web typecheck` passed.
- Login browser checks passed for valid login, quick login, invalid credentials, pending state, keyboard submit, password visibility, and mobile overflow.
- `git diff --check` passed.

final result: passed

# QAS Brand Kit Design

## Goal

Use `apps/web/public/QAS.jpeg` as the system logo and translate its visual language into the shared application theme without changing product functionality or accounting content.

## Brand Direction

The supplied logo establishes three source colors:

- QAS navy: `#204888` — primary actions, focus rings, navigation emphasis, and core charts.
- QAS red: `#ff4040` — brand highlights and supporting chart color. Interactive red surfaces use a darker accessible shade when paired with white text.
- QAS gold: `#ffc038` — warm supporting accent, notices, and chart contrast.

The light theme uses cool white and pale blue surfaces. The dark theme uses ink-blue surfaces instead of neutral black so it remains recognizably QAS. Existing Inter typography, spacing, component structure, and motion stay unchanged.

## Logo Placement

Replace the legacy `/qaccounting.png` asset with `/QAS.jpeg` on:

- Login header
- Authenticated workspace sidebar
- Public navigation
- Public footer

The JPEG is square and contains white negative space, so it must use `object-contain`, a white backing surface, and a modest corner radius. Existing QAcctg/Quanby wording remains intact.

## Theme Tokens

`apps/web/core/styles/globals.css` will define exact `--brand-navy`, `--brand-red`, and `--brand-gold` source tokens, then map semantic light/dark variables onto accessible variants of the same palette. Primary foreground contrast must remain at least WCAG AA for normal text.

## Verification

An end-to-end brand test will confirm the QAS asset appears on login and authenticated navigation and that the runtime CSS variables expose the expected source colors. Web type checking and screenshot inspection will verify that existing screens remain legible.

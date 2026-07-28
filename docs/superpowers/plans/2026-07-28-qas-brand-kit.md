# QAS Brand Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the supplied QAS logo and its navy, red, and gold identity across the web application.

**Architecture:** Keep branding centralized in the global semantic CSS variables and reference the supplied static logo from the four system brand placements. Add one browser-level regression test covering both the asset and runtime tokens.

**Tech Stack:** Next.js, React, Tailwind CSS v4, CSS custom properties, Playwright.

## Global Constraints

- Preserve existing routes, copy, accounting workflows, typography, spacing, and motion.
- Use `/QAS.jpeg` directly; do not redraw or generate a replacement logo.
- Maintain accessible text contrast in both light and dark themes.

---

### Task 1: Brand regression test

**Files:**
- Create: `apps/web/e2e/qas-brand-kit.spec.ts`

**Interfaces:**
- Consumes: `/QAS.jpeg`, root CSS variables, login and authenticated sidebar.
- Produces: Browser regression coverage for brand asset and token wiring.

- [ ] **Step 1: Write the failing test**

Assert that login and authenticated sidebar images resolve to `/QAS.jpeg`, and that `--brand-navy`, `--brand-red`, and `--brand-gold` resolve to their exact hex values.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec playwright test e2e/qas-brand-kit.spec.ts --reporter=line`

Expected: FAIL because legacy brand images and source tokens are still present.

- [ ] **Step 3: Implement the logo and token changes**

Modify the four logo consumers and `globals.css` according to the approved design.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec playwright test e2e/qas-brand-kit.spec.ts --reporter=line`

Expected: PASS.

### Task 2: Visual and type verification

**Files:**
- Modify only if QA exposes a defect in the files already listed by Task 1.

**Interfaces:**
- Consumes: Running login and accounting screens.
- Produces: Verified responsive brand application.

- [ ] **Step 1: Run web type checking**

Run: `pnpm --filter @repo/web typecheck`

Expected: exit code 0.

- [ ] **Step 2: Capture login and accounting screenshots**

Capture both screens at desktop viewport and inspect logo crop, primary action contrast, sidebar selection, inputs, cards, and focus accents.

- [ ] **Step 3: Fix any visible P0–P2 defects**

Keep fixes within the shared tokens or four logo placements.

- [ ] **Step 4: Re-run the brand test and type checking**

Expected: all checks pass with no regression.

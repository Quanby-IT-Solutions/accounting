# BIR Overlay Field Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every user-listed BIR field overlay its supplied PDF template at the exact printed box or character-cell position.

**Architecture:** Keep each form's existing model and modal intact. Audit the generated PDF boundary, classify printed areas as comb grids or ordinary boxes, and route only comb grids through the shared character-cell helpers. Preserve form-specific geometry where the source template differs, including the fillable 1701-MS AcroForm.

**Tech Stack:** Next.js, TypeScript, pdf-lib, Playwright, Poppler (`pdftotext`, `pdftoppm`), pdfplumber/pypdf.

## Global Constraints

- One printed character slot receives at most one overlaid character.
- Ordinary unsegmented boxes retain fitted text instead of artificial character spacing.
- Overlay text sits close to the printed bottom border and remains centered horizontally within each slot.
- Tests exercise downloaded PDFs and assert glyph coordinates, not implementation source text.
- Every generated PDF is visually rendered after meaningful changes.

---

### Task 1: Reproduce and classify the requested fields

**Files:**
- Inspect: `bir-forms/*.pdf`
- Inspect: `apps/web/app/(site)/(workspace)/accounting/bir-forms/*-pdf.ts`
- Inspect: `apps/web/e2e/bir-*.spec.ts`

- [x] Generate populated PDFs for every requested route.
- [x] Extract glyph bounding boxes and source-template vector boundaries.
- [x] Record which requested fields are comb grids versus ordinary boxes.
- [x] Identify the shared renderer responsible for every mismatch.

### Task 2: Correct 0619-F and 1601-C header fields

**Files:**
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0619-f-pdf.ts`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1601-c-pdf.ts`
- Test: `apps/web/e2e/bir-0619-f.spec.ts`
- Test: `apps/web/e2e/bir-1601-c.spec.ts`

- [x] Add failing artifact assertions for month/date/code glyph centers.
- [x] Run the focused tests and confirm the coordinate failures.
- [x] Correct only the measured header cell geometry.
- [x] Run the focused tests and render both first pages.

### Task 3: Correct all requested Form 1700 fields and schedules

**Files:**
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1700-pdf.ts`
- Test: `apps/web/e2e/bir-1700.spec.ts`

- [x] Add failing artifact assertions for year and background-information comb rows.
- [x] Add failing artifact assertions for Part IV, Part V, Part VI, and continuation-schedule cells.
- [x] Convert every confirmed comb field to exact per-cell placement.
- [x] Verify both generated pages with bbox checks and rendered crops.

### Task 4: Correct the remaining annual and quarterly return families

**Files:**
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701-ms-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701a-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702q-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702-ex-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702-rt-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702-mx-pdf.ts`
- Test: matching `apps/web/e2e/bir-*.spec.ts`

- [x] Add one failing representative artifact assertion per shared renderer.
- [x] Apply exact comb geometry to shared and form-specific fields.
- [x] Validate 1701-MS canonical AcroForm values, widgets, appearances, and render.
- [x] Render every changed page family and verify representative dense sections.

### Task 5: Correct and verify 2000-DST, 2550Q, and 2551Q

**Files:**
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/2000-dst-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/2550q-pdf.ts`
- Modify as required: `apps/web/app/(site)/(workspace)/accounting/bir-forms/2551q-pdf.ts`
- Test: matching `apps/web/e2e/bir-*.spec.ts`

- [x] Add failing artifact assertions for remaining incorrect comb fields.
- [x] Apply measured field geometry without changing correct amount grids.
- [x] Render all changed pages and inspect dense schedules.

### Task 6: Full verification and delivery

**Files:**
- Verify all modified production and test files.

- [x] Run all affected Playwright PDF artifact tests.
- [x] Run TypeScript typecheck, Prettier check, and `git diff --check`.
- [x] Review the final diff and confirm only requested overlay behavior changed.
- [x] Commit the implementation and confirm a clean worktree.

# BIR Form No. 1701Q Quarterly Income Tax Return Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete, prefilled BIR Form No. 1701Q modal with quarterly tax calculations, a coordinate-accurate two-page preview, draft records, seed records, and static filled-PDF download.

**Architecture:** A focused model owns types, defaults, validation, normalization, and calculations. A PDF module owns the flattened template and measured overlay map. A modal owns accessible controls and presentation, while the BIR Forms page owns record and preview orchestration.

**Tech Stack:** Next.js, React, TypeScript, Tailwind CSS, existing Quanby UI components, `pdf-lib`, Playwright, and Poppler.

## Global Constraints

- Use the exact supplied two-page, 612 x 936 point January 2018 ENCS PDF.
- Include and prefill every printable user-entered field.
- Keep the desktop editor/preview split at 40/60 and input grids at two columns maximum.
- Use one renderer for preview and download.
- Produce a static PDF with no AcroForm or JavaScript.
- Add two complete records through the existing generic BIR form schema.
- Preserve unrelated working-tree changes and add no runtime dependency.

---

### Task 1: Add Failing Acceptance Coverage

**Files:**

- Create: `apps/web/e2e/bir-1701q.spec.ts`
- Create: `apps/web/e2e/bir-1701q-persistence.spec.ts`

**Interfaces:**

- Consumes: `/accounting/bir-forms`.
- Produces: executable coverage for the 1701Q action, modal, calculations, layout, PDF, and seeds.

- [ ] **Step 1: Write modal, printed-order, prefill, layout, and exclusivity tests**

Open `Create BIR Form 1701Q`, assert the seven printed sections in order, require
all non-read-only test inputs to be non-empty, require a 0.36-0.44 editor/modal
width ratio, and ensure each field grid resolves to no more than two columns.

- [ ] **Step 2: Write calculation, preview, download, and persistence tests**

Assert literal expected graduated, eight-percent, credit, penalty, and
aggregate amounts. Edit the taxpayer name and require the PDF data URL to
change. Download and inspect a two-page static PDF containing both parties and
representative test values. Require two `1701Q` seed inserts.

- [ ] **Step 3: Run the tests and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-1701q.spec.ts bir-1701q-persistence.spec.ts
```

Expected: FAIL because the 1701Q action and seed helper do not exist.

### Task 2: Implement the Model and PDF Renderer

**Files:**

- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-model.ts`
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-pdf.ts`
- Create: `apps/web/public/bir-forms/1701Q-Jan-2018-final-rev2-copy.pdf`

**Interfaces:**

- Produces: `Bir1701QFormData`, `createBlankBir1701QForm`,
  `validateBir1701QForm`, quarterly calculation helpers,
  `buildFilledBir1701Q`, and PDF blob/data-URL helpers.

- [ ] **Step 1: Define all page-one and page-two fields with test defaults**

Represent return details, taxpayer/spouse identity and elections, graduated and
eight-percent schedules, credits, penalties, signatory, four payment rows, and
receipt details.

- [ ] **Step 2: Implement literal quarterly-tax calculations and validation**

Implement the printed tax tables, deduction choice, cumulative income, credits,
penalties, per-party totals, and aggregate total. Validate year, quarter, TIN,
names, and payment rows.

- [ ] **Step 3: Implement measured static overlays**

Draw segmented values per printed cell, boxes at their centers, fitted text,
and right-aligned amounts. Copy the populated template pages into a clean
document.

### Task 3: Implement Modal, Page Integration, and Seeds

**Files:**

- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1701q-form-modal.tsx`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`
- Modify: `packages/db/src/seed.ts`

**Interfaces:**

- Consumes: Task 2 model and renderer.
- Produces: `Bir1701QFormModal`, independent page state, a record card, save and
  download actions, and two generic BIR records.

- [ ] **Step 1: Build the ordered, accessible editor**

Use stable accessible labels, exclusive choices, computed read-only controls,
`xl:grid-cols-[2fr_3fr]`, a scrollable editor, sticky preview, fullscreen
preview, and fixed actions.

- [ ] **Step 2: Add preview, create/edit/save/download state**

Load the public template, debounce the shared renderer, revoke stale object
URLs, validate actions, and keep 1701Q state independent from other forms.

- [ ] **Step 3: Add two seed records**

Insert draft and generated `1701Q` records with complete form data and the
public template path through `bir_form_records`.

- [ ] **Step 4: Run the focused tests until GREEN**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-1701q.spec.ts bir-1701q-persistence.spec.ts
```

Expected: all focused tests pass.

### Task 4: Verify and Commit

**Files:**

- Modify only 1701Q coordinate or test files if verification exposes a mismatch.

**Interfaces:**

- Produces: a verified, selectively committed 1701Q implementation.

- [ ] **Step 1: Run formatting and type-checks**

Run focused Prettier checks plus `pnpm --filter @repo/web typecheck` and
`pnpm --filter @repo/db typecheck`.

- [ ] **Step 2: Inspect the static PDF**

Require two 612 x 936 pages, no form, no JavaScript, expected extracted values,
and visually inspect both pages rendered at high resolution.

- [ ] **Step 3: Run browser QA**

Open the modal in the in-app browser, verify page identity, content, layout,
prefill count, live-preview change, framework-overlay absence, console health,
and screenshot evidence.

- [ ] **Step 4: Selectively stage and commit**

Stage only the 1701Q files and the exact 1701Q seed hunks, then commit:

```bash
git commit -m "feat: add BIR 1701Q quarterly income tax form"
```

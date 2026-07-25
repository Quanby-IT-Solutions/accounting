# BIR Form No. 1702Q Quarterly Corporate Income Tax Return Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete, prefilled BIR Form No. 1702Q modal with corporate quarterly tax calculations, a coordinate-accurate three-page preview, draft records, seed records, and static filled-PDF download.

**Architecture:** A focused model owns types, defaults, validation, normalization, and the four printed schedules. A PDF module owns the flattened template and measured overlay map. A modal owns accessible controls and presentation, while the BIR Forms page owns record and preview orchestration.

**Tech Stack:** Next.js, React, TypeScript, Tailwind CSS, existing Quanby UI components, `pdf-lib`, Playwright, and Poppler.

## Global Constraints

- Use the exact supplied three-page, 612 x 936 point January 2018 ENCS PDF.
- Include and prefill every printable user-entered field on pages 1 and 2.
- Keep the desktop editor/preview split at 40/60 and input grids at two columns maximum.
- Use one renderer for preview and download.
- Copy the official ATC/instruction page 3 without adding inputs.
- Produce a static PDF with no AcroForm or JavaScript.
- Add two complete records through the existing generic BIR form schema.
- Preserve unrelated working-tree changes and add no runtime dependency.

---

### Task 1: Add Failing Acceptance Coverage

**Files:**

- Create: `apps/web/e2e/bir-1702q.spec.ts`
- Create: `apps/web/e2e/bir-1702q-persistence.spec.ts`

**Interfaces:**

- Consumes: `/accounting/bir-forms`.
- Produces: executable coverage for the 1702Q action, modal, schedules, layout, PDF, and seeds.

- [ ] **Step 1: Write modal, printed-order, prefill, layout, and exclusivity tests**

Open `Create BIR Form 1702Q`, assert all nine editor sections in printed order,
require at least 65 editable fields with non-empty defaults, require a
0.36-0.44 editor/modal width ratio, require every field grid to resolve to at
most two columns, and verify printed choices remain mutually exclusive.

- [ ] **Step 2: Write calculation, preview, download, and persistence tests**

Assert hand-derived literal values for Schedules 1-4 and Part II. Edit the
registered name and require the PDF data URL to change. Download and inspect a
three-page static PDF containing representative identity, schedule, signatory,
and payment values. Require two `1702Q` seed records using the public template.

- [ ] **Step 3: Run the tests and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-1702q.spec.ts bir-1702q-persistence.spec.ts
```

Expected: FAIL because the 1702Q action and seed records do not exist.

### Task 2: Implement the Model and PDF Renderer

**Files:**

- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702q-model.ts`
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702q-pdf.ts`
- Create: `apps/web/public/bir-forms/1702Q-2018ENCS-final2.pdf`

**Interfaces:**

- Produces: `Bir1702QFormData`, `createBlankBir1702QForm`,
  `validateBir1702QForm`, `calculateBir1702Q`,
  `calculateTotalAmountPayable`, `buildFilledBir1702Q`, and PDF blob/data-URL
  helpers.

- [ ] **Step 1: Define all page-one and page-two fields with test defaults**

Represent return details, corporate identity and elections, treaty data,
Schedules 1-4, penalties, both signatories, four payment rows, machine
validation, and receiving-office details.

- [ ] **Step 2: Implement literal quarterly-tax calculations and validation**

Implement exempt and special-rate income, regular income, 2% MCIT, credits,
Part II tax payable, and penalties. Validate year, quarter, TIN, registered
name/address, signatories, and payment rows.

- [ ] **Step 3: Implement measured static overlays**

Draw segmented values per printed cell, centered `X` marks, fitted text, and
right-aligned whole-peso amounts on pages 1 and 2. Copy page 3 unchanged into
the clean output document.

### Task 3: Implement Modal, Page Integration, and Seeds

**Files:**

- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/1702q-form-modal.tsx`
- Create: `packages/db/src/seed-data/bir-1702q.ts`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`
- Modify: `packages/db/src/seed.ts`

**Interfaces:**

- Consumes: Task 2 model and renderer.
- Produces: `Bir1702QFormModal`, independent page state, a record card, save and
  download actions, `createBir1702QSeedRecords`, and two generic BIR records.

- [ ] **Step 1: Build the ordered, accessible editor**

Use stable accessible labels, exclusive choices, computed read-only controls,
`xl:grid-cols-[2fr_3fr]`, a scrollable editor, sticky preview, a 96vw
fullscreen preview, and fixed actions.

- [ ] **Step 2: Add preview, create/edit/save/download state**

Load the public template, debounce the shared renderer, reset preview state on
close, validate actions, and keep 1702Q state independent from other forms.

- [ ] **Step 3: Add two seed records**

Implement a pure `createBir1702QSeedRecords` factory, cover its returned
records directly, and insert its draft and generated `1702Q` records through
`bir_form_records`.

- [ ] **Step 4: Run the focused tests until GREEN**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-1702q.spec.ts bir-1702q-persistence.spec.ts
```

Expected: all focused tests pass.

### Task 4: Verify and Commit

**Files:**

- Modify only 1702Q coordinate or test files if verification exposes a mismatch.

**Interfaces:**

- Produces: a verified, selectively committed 1702Q implementation.

- [ ] **Step 1: Run formatting, lint, and type checks**

Run focused Prettier and ESLint checks plus `pnpm --filter @repo/web typecheck`
and `pnpm --filter @repo/db typecheck`.

- [ ] **Step 2: Inspect the static PDF**

Require three 612 x 936 pages, no form, no JavaScript, expected extracted
values, and visually inspect all pages rendered at high resolution.

- [ ] **Step 3: Run browser QA**

Open the modal in the in-app browser, verify page identity, content, layout,
prefill count, live-preview change, fullscreen width, framework-overlay
absence, console health, and screenshot evidence.

- [ ] **Step 4: Selectively stage and commit**

Stage only the 1702Q files and exact 1702Q seed hunks, then commit:

```bash
git commit -m "feat: add BIR 1702Q quarterly corporate income tax form"
```

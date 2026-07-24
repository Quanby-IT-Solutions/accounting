# BIR Form No. 0619-E Monthly Remittance Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete, prefilled BIR Form No. 0619-E modal with a coordinate-accurate live PDF preview, draft records, and filled PDF download.

**Architecture:** Follow the existing 0605 split: a focused data model owns defaults, validation, normalization, and calculations; a PDF module owns the template and overlay coordinates; a modal owns accessible controls and preview presentation; the records page owns orchestration. Keep 0605 state and behavior independent.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS, existing Quanby UI components, `pdf-lib`, Playwright, and Poppler.

## Global Constraints

- Use the exact supplied one-page, 612 x 792 point January 2018 PDF.
- Include every printable user-entered field except receiving-office stamps and handwritten signature images.
- Prefill every printable input for immediate visual testing.
- Use a 40% form / 60% preview desktop split and no more than two input columns per row.
- Use the same renderer for live preview and download.
- Place segmented characters in measured printed cells and bottom-align other text consistently.
- Preserve existing 0605 behavior and unrelated workspace changes.
- Add no runtime dependency.

---

### Task 1: Add Failing 0619-E Browser Coverage

**Files:**
- Create: `apps/web/e2e/bir-0619-e.spec.ts`

**Interfaces:**
- Consumes: `/accounting/bir-forms`.
- Produces: executable acceptance coverage for the 0619-E action, modal, layout, fields, calculations, and PDF download.

- [ ] **Step 1: Write tests for the dedicated create action and modal identity**

Add helpers that log in, navigate to `/accounting/bir-forms`, click
`Create BIR Form 0619-E`, and locate the dialog named
`Create BIR Form No. 0619-E - Monthly Remittance Form`.

- [ ] **Step 2: Write tests for prefilled controls, PDF-order sections, 40/60 layout, two-column grids, exclusivity, calculations, and download text**

Assert every printable field by accessible label, require non-empty values for
all non-checkbox controls, exercise each exclusive choice group, verify derived
totals, download the PDF, and inspect its page/text with Poppler.

- [ ] **Step 3: Run the focused suite and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0619-e.spec.ts
```

Expected: FAIL because the 0619-E create action and modal do not exist.

---

### Task 2: Implement the Model and PDF Renderer

**Files:**
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0619-e-model.ts`
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0619-e-pdf.ts`
- Create: `apps/web/public/bir-forms/0619-E-Jan-2018-rev-final.pdf`

**Interfaces:**
- Produces: `Bir0619EFormData`, `createBlankBir0619EForm`,
  `validateBir0619EForm`, normalization/calculation/format helpers,
  `BIR_0619_E_TEMPLATE_URL`, `buildFilledBir0619E`,
  `pdfBlobFromBytes`, and `pdfDataUrlFromBytes`.

- [ ] **Step 1: Define all PDF fields and meaningful defaults**

Model return month/due date, amended/taxes-withheld choices, ATC/tax type, TIN,
RDO, identity/contact/category, all remittance amounts, both signatory blocks,
accreditation/date fields, every payment row, and machine-validation details.

- [ ] **Step 2: Implement validation, normalization, and derived totals**

Constrain printed capacities, validate date/month values, normalize amounts, and
calculate net remittance, total penalties, and total remittance.

- [ ] **Step 3: Measure template cells and implement the renderer**

Use PDF/image inspection to encode exact rectangles. Draw segmented characters
per cell, check marks at box centers, fitted bottom-aligned text, and
right-aligned amounts after masking only the template amount-marker bullets.

- [ ] **Step 4: Run model/PDF-related focused tests until GREEN**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0619-e.spec.ts --grep "download|derived"
```

Expected: tests that can reach the modal remain blocked until Task 3; TypeScript
for the new modules compiles without errors once integrated.

---

### Task 3: Implement the Modal and Records-Page Integration

**Files:**
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0619-e-form-modal.tsx`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`

**Interfaces:**
- Consumes: Task 2 model and renderer.
- Produces: `Bir0619EFormModal` and a dedicated 0619-E create/edit/save/download workflow.

- [ ] **Step 1: Build the ordered, prefilled modal**

Create all sections in printed order using accessible inputs and exclusive
checkbox pairs. Use `xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]`, sticky PDF
preview, fixed header/footer, fullscreen preview, and stable 0619-E test IDs.

- [ ] **Step 2: Add independent page state and preview generation**

Load/cache the 0619-E template, debounce preview rendering, preserve form values
on failures, and revoke generated URLs. Add a dedicated create button and a
0619-E records card without changing existing 0605 controls or records.

- [ ] **Step 3: Add save and filled-download actions**

Validate before saving/downloading, use the same renderer as the preview, and
download `bir-form-0619-e-<tin>.pdf`.

- [ ] **Step 4: Run the focused suite until GREEN**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0619-e.spec.ts
```

Expected: all 0619-E acceptance tests pass.

---

### Task 4: Verify Rendering and Regression Safety

**Files:**
- Modify only coordinate/test files if visual inspection finds a concrete mismatch.

**Interfaces:**
- Consumes: production 0619-E modal and renderer.
- Produces: verified browser and PDF output.

- [ ] **Step 1: Run static verification**

Run:

```bash
pnpm --filter @repo/web typecheck
pnpm --filter @repo/web exec eslint \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-model.ts' \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-pdf.ts' \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-form-modal.tsx' \
  'app/(site)/(workspace)/accounting/bir-forms/page.tsx' \
  'e2e/bir-0619-e.spec.ts'
pnpm --filter @repo/web exec prettier --check \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-model.ts' \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-pdf.ts' \
  'app/(site)/(workspace)/accounting/bir-forms/0619-e-form-modal.tsx' \
  'app/(site)/(workspace)/accounting/bir-forms/page.tsx' \
  'e2e/bir-0619-e.spec.ts'
```

- [ ] **Step 2: Render the downloaded PDF at high resolution**

Use `pdftoppm -png -r 200`, inspect every overlay, and adjust only measured
coordinates until no value clips, overflows, or sits in the wrong row/cell.

- [ ] **Step 3: Validate the browser flow**

Use the in-app browser at `http://localhost:3001/accounting/bir-forms`, open the
0619-E modal, edit one field, confirm preview regeneration, inspect the desktop
layout, capture screenshot evidence, and confirm no relevant console errors.

- [ ] **Step 4: Run the full focused regression suite**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts bir-0619-e.spec.ts
```

Expected: both form suites pass with zero failures.

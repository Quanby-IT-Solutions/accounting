# BIR Form No. 0605 Payment Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete BIR Form No. 0605 modal whose left panel follows every printable field on the supplied form and whose live preview and download place all entered values inside the correct PDF boxes.

**Architecture:** Keep the records page thin and split the feature into a direct form-state model, a dedicated PDF renderer, and a modal component. One `Bir0605FormData` object drives controls, saved records, calculations, preview, and download; one renderer and coordinate map drive both PDF outputs.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS, existing Quanby UI components, `pdf-lib`, Playwright, and Poppler (`pdfinfo`, `pdftoppm`).

## Global Constraints

- Preserve the supplied two-page, 612 x 936 point PDF; draw only on page 1 and leave page 2 unchanged.
- Include every printable text, number, date, amount, and selection blank except receiving-office stamps and handwritten-signature images.
- Use separate Month and Year controls, stored as two-digit month and four-digit year.
- Keep the left panel in the PDF's top-to-bottom section and row order.
- Use one coordinate map and one rendering function for both live preview and download.
- Keep existing uncommitted workspace changes intact and stage only files owned by this feature.
- Add no new runtime dependency.

## File Structure

- Create `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-model.ts`: direct form type, defaults, normalization, validation, and totals.
- Create `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-pdf.ts`: PDF loading, coordinate map, draw helpers, and renderer.
- Create `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx`: all ordered fields, validation display, live preview, fullscreen preview, and actions.
- Modify `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`: records table and modal orchestration only.
- Create `apps/web/e2e/bir-0605.spec.ts`: modal coverage, behavior, preview, and downloaded-PDF assertions.

---

### Task 1: Separate Year Ended Month and Year Controls

**Files:**
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`
- Test: `apps/web/e2e/bir-0605.spec.ts`

**Interfaces:**
- Consumes: the current page-local `FormData` and PDF renderer.
- Produces: separate `yearEndedMonth` and `yearEndedYear` fields that Task 2 preserves in the final model.

- [ ] **Step 1: Write the failing Month/Year browser test**

Create `apps/web/e2e/bir-0605.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /Super Administrator/ }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

async function openCreateModal(page: Page) {
	await page.goto("/accounting/bir-forms")
	await page.getByRole("button", { name: "Create BIR Form", exact: true }).click()
	return page.getByRole("dialog", { name: "Create BIR Form No. 0605 - Payment Form" })
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
})

test("uses separate Year Ended month and year controls", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await expect(dialog.getByLabel("Year Ended Month")).toBeVisible()
	await expect(dialog.getByLabel("Year Ended Year")).toBeVisible()
	await expect(dialog.getByLabel("Year Ended Month")).toHaveValue("01")
	await expect(dialog.getByLabel("Year Ended Year")).toHaveValue("2026")
	await expect(dialog.getByLabel("Year Ended (MM/YYYY)")).toHaveCount(0)
})
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "separate Year Ended"
```

Expected: FAIL because only `Year Ended (MM/YYYY)` exists.

- [ ] **Step 3: Split the existing page-local state**

In the current `FormData`, replace `yearEnded` with:

```ts
yearEndedMonth: string
yearEndedYear: string
```

Set the initial values to `"01"` and `"2026"`. Replace `yearOnly` with:

```ts
function yearEndedLabel(data: FormData) {
	return data.yearEndedMonth && data.yearEndedYear
		? `${data.yearEndedMonth}/${data.yearEndedYear}`
		: data.yearEndedYear
}
```

Update the records table to use `yearEndedLabel(record.data)`. In the existing renderer, replace the combined parsing with:

```ts
drawSegmentedDigits(page, font, data.yearEndedMonth, 84, 776, 11, 2)
drawSegmentedDigits(page, font, data.yearEndedYear, 111, 776, 12, 4)
```

- [ ] **Step 4: Replace the single Year Ended control**

Use a native month selector with a stable accessible label and a four-digit text input:

```tsx
<div className="grid grid-cols-[minmax(0,1fr)_minmax(7rem,0.8fr)] gap-2">
	<div className="space-y-1.5">
		<Label htmlFor="bir-0605-year-month">Year Ended Month</Label>
		<select
			id="bir-0605-year-month"
			value={form.yearEndedMonth}
			onChange={event => setField("yearEndedMonth", event.target.value)}
			className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
		>
			{[
				["01", "January"],
				["02", "February"],
				["03", "March"],
				["04", "April"],
				["05", "May"],
				["06", "June"],
				["07", "July"],
				["08", "August"],
				["09", "September"],
				["10", "October"],
				["11", "November"],
				["12", "December"],
			].map(([value, label]) => (
				<option key={value} value={value}>
					{label}
				</option>
			))}
		</select>
	</div>
	<TextField
		id="bir-0605-year"
		label="Year Ended Year"
		value={form.yearEndedYear}
		onChange={value => setField("yearEndedYear", digits(value, 4))}
		placeholder="YYYY"
	/>
</div>
```

- [ ] **Step 5: Run the focused test and typecheck**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "separate Year Ended"
pnpm --filter @repo/web typecheck
```

Expected: the focused test passes and TypeScript reports no feature errors.

- [ ] **Step 6: Commit Task 1**

```bash
git add -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx' \
  'apps/web/e2e/bir-0605.spec.ts'
git commit -m "feat: split BIR 0605 month and year"
```

---

### Task 2: Complete Digital-Twin Modal

**Files:**
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-model.ts`
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`
- Test: `apps/web/e2e/bir-0605.spec.ts`

**Interfaces:**
- Consumes: the separate month/year contract from Task 1.
- Produces: `Bir0605FormData`, model helpers, and `Bir0605FormModal(props: Bir0605FormModalProps)` where props include `open`, `editing`, `form`, `onFormChange`, `onOpenChange`, `onSave`, `onDownload`, `isGenerating`, `previewSource`, and `previewError`.

- [ ] **Step 1: Add a failing all-fields and section-order test**

Append:

```ts
test("exposes every printable field in PDF section order", async ({ page }) => {
	const dialog = await openCreateModal(page)

	const sectionNames = [
		"Official Use",
		"Return Details",
		"Part I - Background Information",
		"Part I - Manner and Type of Payment",
		"Part II - Computation of Tax",
		"Signatory Information",
		"Part III - Details of Payment",
	]
	const renderedSections = await dialog.locator("[data-bir-0605-section]").allTextContents()
	let lastIndex = -1
	for (const name of sectionNames) {
		const nextIndex = renderedSections.findIndex((text, index) => index > lastIndex && text.includes(name))
		expect(nextIndex, `${name} should follow the previous PDF section`).toBeGreaterThan(lastIndex)
		lastIndex = nextIndex
	}

	for (const label of [
		"DLN",
		"PSIC",
		"PSOC",
		"Calendar",
		"Fiscal",
		"Year Ended Month",
		"Year Ended Year",
		"1st",
		"2nd",
		"3rd",
		"4th",
		"Due Date",
		"No. of Sheets Attached",
		"ATC",
		"Return Period",
		"Tax Type Code",
		"BCS No. / Item No.",
		"Taxpayer Identification No.",
		"RDO Code",
		"Individual",
		"Non-Individual",
		"Line of Business / Occupation",
		"Taxpayer's Name",
		"Telephone Number",
		"Registered Address",
		"ZIP Code",
		"Self-Assessment",
		"Penalties",
		"Tax Deposit / Advance Payment",
		"Income Tax Second Installment (Individual)",
		"Others (Specify)",
		"Preliminary / Final Assessment / Deficiency Tax",
		"Accounts Receivable / Delinquent Account",
		"Installment",
		"No. of Installment",
		"Partial Payment",
		"Full Payment",
		"Basic Tax / Deposit / Advance Payment",
		"Surcharge",
		"Interest",
		"Compromise",
		"Taxpayer / Authorized Representative",
		"Title / Position of Signatory",
		"Head of Office",
		"Cash Amount",
		"Check Drawee Bank / Agency",
		"Check Number",
		"Check Date",
		"Check Amount",
		"Tax Debit Memo Number",
		"Tax Debit Memo Date",
		"Tax Debit Memo Amount",
		"Others Bank / Agency or Supporting Detail",
		"Others Number",
		"Others Date",
		"Others Amount",
		"Machine Validation / Revenue Official Receipt Details",
	]) {
		await expect(dialog.getByLabel(label, { exact: true })).toBeVisible()
	}
})
```

- [ ] **Step 2: Run the new test and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "every printable field"
```

Expected: FAIL because official-use, audit, signatory, and row-specific payment fields do not exist.

- [ ] **Step 3: Create the complete direct form model**

Create `0605-model.ts`:

```ts
export type Quarter = "" | "1st" | "2nd" | "3rd" | "4th"
export type TaxpayerClassification = "individual" | "non-individual"

export type Bir0605FormData = {
	dln: string
	psic: string
	psoc: string
	calendar: boolean
	fiscal: boolean
	yearEndedMonth: string
	yearEndedYear: string
	quarter: Quarter
	dueDate: string
	sheetsAttached: string
	atc: string
	returnPeriod: string
	taxTypeCode: string
	bcsNo: string
	tin: string
	rdoCode: string
	classification: TaxpayerClassification
	lineOfBusiness: string
	taxpayerName: string
	telephone: string
	registeredAddress: string
	zipCode: string
	voluntarySelfAssessment: boolean
	voluntaryPenalties: boolean
	voluntaryTaxDeposit: boolean
	voluntaryIncomeTaxSecondInstallment: boolean
	voluntaryOthers: boolean
	voluntaryOthersSpecify: string
	auditPreliminaryFinalAssessment: boolean
	auditAccountsReceivable: boolean
	installment: boolean
	installmentNo: string
	partialPayment: boolean
	fullPayment: boolean
	basicTax: string
	surcharge: string
	interest: string
	compromise: string
	signatoryName: string
	signatoryTitle: string
	headOfficeName: string
	cashAmount: string
	checkBank: string
	checkNumber: string
	checkDate: string
	checkAmount: string
	taxDebitMemoNumber: string
	taxDebitMemoDate: string
	taxDebitMemoAmount: string
	othersBankAgency: string
	othersNumber: string
	othersDate: string
	othersAmount: string
	machineValidationDetails: string
}

export type Bir0605ValidationErrors = Partial<Record<keyof Bir0605FormData, string>>

export function createBlankBir0605Form(): Bir0605FormData {
	return {
		dln: "",
		psic: "",
		psoc: "",
		calendar: true,
		fiscal: false,
		yearEndedMonth: "01",
		yearEndedYear: "2026",
		quarter: "",
		dueDate: "",
		sheetsAttached: "",
		atc: "",
		returnPeriod: "",
		taxTypeCode: "",
		bcsNo: "",
		tin: "",
		rdoCode: "",
		classification: "individual",
		lineOfBusiness: "",
		taxpayerName: "",
		telephone: "",
		registeredAddress: "",
		zipCode: "",
		voluntarySelfAssessment: true,
		voluntaryPenalties: false,
		voluntaryTaxDeposit: false,
		voluntaryIncomeTaxSecondInstallment: false,
		voluntaryOthers: false,
		voluntaryOthersSpecify: "",
		auditPreliminaryFinalAssessment: false,
		auditAccountsReceivable: false,
		installment: false,
		installmentNo: "",
		partialPayment: false,
		fullPayment: true,
		basicTax: "",
		surcharge: "",
		interest: "",
		compromise: "",
		signatoryName: "",
		signatoryTitle: "",
		headOfficeName: "",
		cashAmount: "",
		checkBank: "",
		checkNumber: "",
		checkDate: "",
		checkAmount: "",
		taxDebitMemoNumber: "",
		taxDebitMemoDate: "",
		taxDebitMemoAmount: "",
		othersBankAgency: "",
		othersNumber: "",
		othersDate: "",
		othersAmount: "",
		machineValidationDetails: "",
	}
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function normalizeAmount(value: string) {
	const normalized = value.replace(/[^\d.]/g, "")
	const [integer = "", ...decimalParts] = normalized.split(".")
	const decimal = decimalParts.join("").slice(0, 2)
	return decimalParts.length ? `${integer}.${decimal}` : integer
}

export function moneyValue(value: string) {
	const amount = Number(value.replaceAll(",", ""))
	return Number.isFinite(amount) && amount >= 0 ? amount : 0
}

export function calculateTotalPenalties(data: Bir0605FormData) {
	return moneyValue(data.surcharge) + moneyValue(data.interest) + moneyValue(data.compromise)
}

export function calculateTotalAmount(data: Bir0605FormData) {
	return moneyValue(data.basicTax) + calculateTotalPenalties(data)
}

export function yearEndedLabel(data: Bir0605FormData) {
	return data.yearEndedMonth && data.yearEndedYear
		? `${data.yearEndedMonth}/${data.yearEndedYear}`
		: data.yearEndedYear
}

export function validateBir0605Form(data: Bir0605FormData): Bir0605ValidationErrors {
	const errors: Bir0605ValidationErrors = {}
	const hasMonth = data.yearEndedMonth.length > 0
	const hasYear = data.yearEndedYear.length > 0
	if (hasMonth !== hasYear) {
		errors.yearEndedMonth = "Enter both the month and year."
		errors.yearEndedYear = "Enter both the month and year."
	}
	if (hasMonth && !/^(0[1-9]|1[0-2])$/.test(data.yearEndedMonth)) {
		errors.yearEndedMonth = "Choose a valid month."
	}
	if (hasYear && !/^\d{4}$/.test(data.yearEndedYear)) {
		errors.yearEndedYear = "Enter a four-digit year."
	}
	return errors
}
```

- [ ] **Step 4: Build reusable accessible controls**

In `0605-form-modal.tsx`, define focused local controls:

```tsx
type TextControlProps = {
	id: string
	label: string
	value: string
	onChange: (value: string) => void
	error?: string
	inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]
	maxLength?: number
	placeholder?: string
	type?: "text" | "date"
}

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	inputMode,
	maxLength,
	placeholder,
	type = "text",
}: TextControlProps) {
	const errorId = `${id}-error`
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode={inputMode}
				maxLength={maxLength}
				value={value}
				onChange={event => onChange(event.target.value)}
				placeholder={placeholder}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? errorId : undefined}
			/>
			{error ? (
				<p id={errorId} role="alert" className="text-destructive text-xs">
					{error}
				</p>
			) : null}
		</div>
	)
}

function Section({
	title,
	children,
}: {
	title: string
	children: React.ReactNode
}) {
	return (
		<section data-bir-0605-section={title} className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
			<h2 className="text-sm font-semibold">{title}</h2>
			{children}
		</section>
	)
}
```

Add a `Choice` component using the existing `Checkbox` with a unique `id`, visible label, and boolean callback.

- [ ] **Step 5: Implement all seven ordered sections**

Build the modal's left panel with these exact data groupings:

```tsx
<Section title="Official Use">
	<div className="grid gap-3 md:grid-cols-3">
		<TextControl id="bir-0605-dln" label="DLN" value={form.dln} onChange={value => setText("dln", value, 30)} />
		<TextControl id="bir-0605-psic" label="PSIC" value={form.psic} onChange={value => setText("psic", value, 12)} />
		<TextControl id="bir-0605-psoc" label="PSOC" value={form.psoc} onChange={value => setText("psoc", value, 12)} />
	</div>
</Section>
```

Use the following rows for the remaining sections:

```ts
const returnRows = [
	["Calendar/Fiscal", "Year Ended Month", "Year Ended Year", "Quarter"],
	["Due Date", "No. of Sheets Attached", "ATC"],
	["Return Period", "Tax Type Code", "BCS No. / Item No."],
]

const backgroundRows = [
	["Taxpayer Identification No.", "RDO Code", "Taxpayer Classification", "Line of Business / Occupation"],
	["Taxpayer's Name", "Telephone Number"],
	["Registered Address", "ZIP Code"],
]

const paymentChoiceGroups = [
	["Self-Assessment", "Penalties", "Tax Deposit / Advance Payment", "Income Tax Second Installment (Individual)", "Others (Specify)"],
	["Preliminary / Final Assessment / Deficiency Tax", "Accounts Receivable / Delinquent Account"],
	["Installment", "No. of Installment", "Partial Payment", "Full Payment"],
]

const computationFields = [
	"Basic Tax / Deposit / Advance Payment",
	"Surcharge",
	"Interest",
	"Compromise",
	"Total Penalties",
	"Total Amount Payable",
]

const signatoryFields = [
	"Taxpayer / Authorized Representative",
	"Title / Position of Signatory",
	"Head of Office",
]

const detailRows = [
	["Cash Amount"],
	["Check Drawee Bank / Agency", "Check Number", "Check Date", "Check Amount"],
	["Tax Debit Memo Number", "Tax Debit Memo Date", "Tax Debit Memo Amount"],
	["Others Bank / Agency or Supporting Detail", "Others Number", "Others Date", "Others Amount"],
	["Machine Validation / Revenue Official Receipt Details"],
]
```

Render actual controls, not the arrays themselves. Use the arrays as a completeness checklist while coding. Amount changes must call `normalizeAmount`; TIN/RDO/ZIP/sheets/year changes must call `digitsOnly` with their printed limits. Render Machine Validation/Revenue Official Receipt Details as a labelled `Textarea` with `maxLength={500}` and at least four visible rows.

- [ ] **Step 6: Enforce mutually exclusive selections and calculated amounts**

Use direct immutable updates:

```ts
function setExclusive(
	checkedKey: "calendar" | "fiscal" | "partialPayment" | "fullPayment",
	otherKey: "calendar" | "fiscal" | "partialPayment" | "fullPayment",
	checked: boolean
) {
	onFormChange({
		...form,
		[checkedKey]: checked,
		...(checked ? { [otherKey]: false } : {}),
	})
}
```

Render Total Penalties and Total Amount Payable as read-only display cards using:

```tsx
const totalPenalties = calculateTotalPenalties(form)
const totalAmount = calculateTotalAmount(form)
```

Format both with `toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })`.

- [ ] **Step 7: Replace the inline page modal and local model**

In `page.tsx`, retain form state and action callbacks, remove local field components and modal markup, and render:

```tsx
<Bir0605FormModal
	open={isFormOpen}
	editing={Boolean(editingRecordId)}
	form={form}
	onFormChange={setForm}
	onOpenChange={setIsFormOpen}
	onSave={saveRecord}
	onDownload={downloadFilledPdf}
	isGenerating={isGenerating}
	previewSource={previewDataUrl ?? previewUrl}
	previewError={null}
/>
```

Remove the page-local `FormData`, defaults, amount helpers, and year-label helper. Import `Bir0605FormData`, `createBlankBir0605Form`, `calculateTotalAmount`, and `yearEndedLabel` from `0605-model.ts`.

Keep the current renderer compiling until Task 3 extracts it by replacing its former simplified-field references:

```ts
drawCheck(page, font, data.voluntarySelfAssessment, 28, 562)
drawCheck(page, font, data.voluntaryPenalties, 170, 562)
drawCheck(page, font, data.voluntaryTaxDeposit, 28, 550)
drawCheck(page, font, data.voluntaryIncomeTaxSecondInstallment, 28, 538)
drawCheck(page, font, data.voluntaryOthers, 28, 514)
write(data.voluntaryOthersSpecify, 108, 514, 145, 7)
drawCheck(page, font, data.auditPreliminaryFinalAssessment, 289, 562)
drawCheck(page, font, data.auditAccountsReceivable, 289, 550)
drawCheck(page, font, data.installment, 471, 562)
write(data.installmentNo, 510, 550, 45)
drawCheck(page, font, data.partialPayment, 471, 546)
drawCheck(page, font, data.fullPayment, 471, 522)
write(data.surcharge, 52, 437, 95)
write(data.interest, 174, 437, 95)
write(data.compromise, 297, 437, 85)
```

Draw the four Part III rows directly from their row-specific state instead of branching on the removed `paymentMethod`:

```ts
write(data.cashAmount, 405, 221, 160)
write(data.checkBank, 78, 195, 75, 7)
write(data.checkNumber, 174, 195, 70, 7)
drawSegmentedDigits(page, font, dateDigits(data.checkDate), 275, 195, 13, 8, 2, 4)
write(data.checkAmount, 405, 195, 160)
write(data.taxDebitMemoNumber, 174, 169, 70, 7)
drawSegmentedDigits(page, font, dateDigits(data.taxDebitMemoDate), 275, 169, 13, 8, 2, 4)
write(data.taxDebitMemoAmount, 405, 169, 160)
write(data.othersBankAgency, 78, 143, 75, 7)
write(data.othersNumber, 174, 143, 70, 7)
drawSegmentedDigits(page, font, dateDigits(data.othersDate), 275, 143, 13, 8, 2, 4)
write(data.othersAmount, 405, 143, 160)
```

Task 3 extracts this compiling renderer, adds official-use/signatory/calculated fields, centralizes the map, and adds visible preview errors.

- [ ] **Step 8: Run all modal tests and typecheck**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts
pnpm --filter @repo/web typecheck
```

Expected: both current tests pass and TypeScript reports no feature errors.

- [ ] **Step 9: Commit Task 2**

```bash
git add -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-model.ts' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx' \
  'apps/web/e2e/bir-0605.spec.ts'
git commit -m "feat: mirror all BIR 0605 modal fields"
```

---

### Task 3: Single Precise PDF Renderer

**Files:**
- Create: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-pdf.ts`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx`
- Test: `apps/web/e2e/bir-0605.spec.ts`

**Interfaces:**
- Consumes: `Bir0605FormData`, `calculateTotalPenalties()`, and `calculateTotalAmount()`.
- Produces: `BIR_0605_TEMPLATE_URL`, `buildFilledBir0605(data, templateBytes?)`, `pdfBlobFromBytes()`, and `pdfDataUrlFromBytes()`.

- [ ] **Step 1: Add a failing preview/download test**

Append:

```ts
import { readFile } from "node:fs/promises"
import { PDFDocument } from "pdf-lib"

test("uses the same two-page filled PDF for live preview and download", async ({ page }) => {
	const dialog = await openCreateModal(page)
	const preview = dialog.locator('iframe[title="BIR Form 0605 PDF preview"]')
	await expect(preview).toHaveAttribute("src", /0605version1999_09\.02\.2022_copy\.pdf/)

	await dialog.getByLabel("DLN", { exact: true }).fill("DLN-2026-0005")
	await dialog.getByLabel("Year Ended Year", { exact: true }).fill("2027")
	await dialog.getByLabel("Taxpayer's Name", { exact: true }).fill("JUAN DELA CRUZ")
	await dialog.getByLabel("Basic Tax / Deposit / Advance Payment", { exact: true }).fill("1250")
	await dialog.getByLabel("Surcharge", { exact: true }).fill("250")

	await expect(preview).toHaveAttribute("src", /^(blob:|data:application\/pdf;base64,)/, {
		timeout: 10_000,
	})
	await expect(dialog.getByText("PHP 250.00", { exact: true })).toBeVisible()
	await expect(dialog.getByText("PHP 1,500.00", { exact: true })).toBeVisible()

	const downloadPromise = page.waitForEvent("download")
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	const download = await downloadPromise
	const filePath = await download.path()
	expect(filePath).toBeTruthy()
	const bytes = await readFile(filePath!)
	const pdf = await PDFDocument.load(bytes)
	expect(pdf.getPageCount()).toBe(2)
	expect(bytes.byteLength).toBeGreaterThan(228_607)
})
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "same two-page filled PDF"
```

Expected: FAIL because the current renderer lacks the new fields and the modal integration still uses its former state shape.

- [ ] **Step 3: Implement drawing primitives and the page coordinate map**

Create `0605-pdf.ts` and define:

```ts
import {
	calculateTotalAmount,
	calculateTotalPenalties,
	type Bir0605FormData,
} from "./0605-model"

export const BIR_0605_TEMPLATE_URL = "/bir-forms/0605version1999_09.02.2022_copy.pdf"

type PdfPage = {
	drawText: (text: string, options: Record<string, unknown>) => void
}

type TextPlacement = {
	x: number
	y: number
	width: number
	size?: number
	align?: "left" | "right"
	lineHeight?: number
}

const TEXT: Record<string, TextPlacement> = {
	dln: { x: 52, y: 897, width: 330, size: 8 },
	psic: { x: 448, y: 897, width: 55, size: 8 },
	psoc: { x: 535, y: 897, width: 55, size: 8 },
	atc: { x: 520, y: 776, width: 50 },
	bcsNo: { x: 326, y: 738, width: 245 },
	lineOfBusiness: { x: 422, y: 675, width: 150 },
	taxpayerName: { x: 95, y: 652, width: 350 },
	telephone: { x: 478, y: 643, width: 95 },
	registeredAddress: { x: 88, y: 614, width: 350 },
	voluntaryOthersSpecify: { x: 108, y: 514, width: 145, size: 7 },
	installmentNo: { x: 510, y: 550, width: 45 },
	basicTax: { x: 405, y: 469, width: 160, align: "right" },
	surcharge: { x: 52, y: 437, width: 95, align: "right" },
	interest: { x: 174, y: 437, width: 95, align: "right" },
	compromise: { x: 297, y: 437, width: 85, align: "right" },
	totalPenalties: { x: 405, y: 437, width: 160, align: "right" },
	totalAmount: { x: 405, y: 416, width: 160, size: 9, align: "right" },
	signatoryName: { x: 32, y: 288, width: 235, size: 7 },
	signatoryTitle: { x: 278, y: 288, width: 105, size: 7 },
	headOfficeName: { x: 402, y: 288, width: 145, size: 7 },
	cashAmount: { x: 405, y: 221, width: 160, align: "right" },
	checkBank: { x: 78, y: 195, width: 75, size: 7 },
	checkNumber: { x: 174, y: 195, width: 70, size: 7 },
	checkAmount: { x: 405, y: 195, width: 160, align: "right" },
	taxDebitMemoNumber: { x: 174, y: 169, width: 70, size: 7 },
	taxDebitMemoAmount: { x: 405, y: 169, width: 160, align: "right" },
	othersBankAgency: { x: 78, y: 143, width: 75, size: 7 },
	othersNumber: { x: 174, y: 143, width: 70, size: 7 },
	othersAmount: { x: 405, y: 143, width: 160, align: "right" },
	machineValidationDetails: { x: 15, y: 112, width: 550, size: 7, lineHeight: 9 },
}

const CHECKS = {
	calendar: [68, 773],
	fiscal: [126, 773],
	quarter1: [188, 773],
	quarter2: [220, 773],
	quarter3: [247, 773],
	quarter4: [276, 773],
	classificationIndividual: [327, 675],
	classificationNonIndividual: [366, 675],
	voluntarySelfAssessment: [28, 562],
	voluntaryPenalties: [170, 562],
	voluntaryTaxDeposit: [28, 550],
	voluntaryIncomeTaxSecondInstallment: [28, 538],
	voluntaryOthers: [28, 514],
	auditPreliminaryFinalAssessment: [289, 562],
	auditAccountsReceivable: [289, 550],
	installment: [471, 562],
	partialPayment: [471, 546],
	fullPayment: [471, 522],
} as const
```

Use the coordinates as the initial measured map. Task 4 visually calibrates any baseline or centering differences against the rendered template.

- [ ] **Step 4: Implement text, amount, checkbox, and segmented renderers**

Implement these exact helpers:

```ts
function dateDigits(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}${match[3]}${match[1]}` : value.replace(/\D/g, "").slice(0, 8)
}

function amountText(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

function drawSegmentedDigits(
	page: PdfPage,
	font: unknown,
	value: string,
	x: number,
	y: number,
	cellWidth: number,
	maxDigits: number,
	groupSize?: number,
	groupGap = 0
) {
	const normalized = value.replace(/\D/g, "").slice(0, maxDigits)
	for (const [index, character] of [...normalized].entries()) {
		const groupOffset = groupSize ? Math.floor(index / groupSize) * groupGap : 0
		page.drawText(character, {
			x: x + index * cellWidth + groupOffset + 2,
			y,
			font,
			size: 7,
		})
	}
}
```

For right-aligned amounts, measure text with the embedded Helvetica font and draw at `placement.x + placement.width - textWidth - 5`. Skip empty user-entered amounts, but always draw calculated totals when at least one contributing amount is non-empty.

- [ ] **Step 5: Implement `buildFilledBir0605` with every mapping**

The renderer must:

```ts
export async function buildFilledBir0605(
	data: Bir0605FormData,
	cachedTemplateBytes?: ArrayBuffer
) {
	const { PDFDocument, StandardFonts } = await import("pdf-lib")
	const templateBytes =
		cachedTemplateBytes ??
		(await fetch(BIR_0605_TEMPLATE_URL).then(response => {
			if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
			return response.arrayBuffer()
		}))
	const pdf = await PDFDocument.load(templateBytes)
	const page = pdf.getPages()[0]
	if (!page) throw new Error("The BIR Form 0605 template has no first page.")
	const font = await pdf.embedFont(StandardFonts.Helvetica)

	// Draw TEXT entries, CHECKS entries, and these segmented fields:
	// year month 84/776; year 111/776
	// due date 313/776; sheets 466/776
	// return period 37/738; tax type 218/738
	// TIN 32/675; RDO 246/675; ZIP 524/614
	// Check date 275/195; TDM date 275/169; Others date 275/143.

	return pdf.save()
}
```

The concrete segmented calls are:

```ts
drawSegmentedDigits(page, font, data.yearEndedMonth, 84, 776, 11, 2)
drawSegmentedDigits(page, font, data.yearEndedYear, 111, 776, 12, 4)
drawSegmentedDigits(page, font, dateDigits(data.dueDate), 313, 776, 10.5, 8, 2, 4)
drawSegmentedDigits(page, font, data.sheetsAttached, 466, 776, 12, 2)
drawSegmentedDigits(page, font, dateDigits(data.returnPeriod), 37, 738, 12.5, 8, 2, 4)
drawSegmentedDigits(page, font, data.taxTypeCode, 218, 738, 8, 3)
drawSegmentedDigits(page, font, data.tin, 32, 675, 12.5, 12, 3, 13)
drawSegmentedDigits(page, font, data.rdoCode, 246, 675, 13, 3)
drawSegmentedDigits(page, font, data.zipCode, 524, 614, 12, 4)
drawSegmentedDigits(page, font, dateDigits(data.checkDate), 275, 195, 13, 8, 2, 4)
drawSegmentedDigits(page, font, dateDigits(data.taxDebitMemoDate), 275, 169, 13, 8, 2, 4)
drawSegmentedDigits(page, font, dateDigits(data.othersDate), 275, 143, 13, 8, 2, 4)
```

- [ ] **Step 6: Integrate debounced preview and download error state**

In `page.tsx`:

```ts
const [previewError, setPreviewError] = useState<string | null>(null)

useEffect(() => {
	if (!isFormOpen || !templateBytes) return
	let active = true
	let nextUrl: string | null = null
	const timer = window.setTimeout(() => {
		setPreviewError(null)
		void buildFilledBir0605(form, templateBytes)
			.then(bytes => {
				if (!active) return
				const dataUrl = pdfDataUrlFromBytes(bytes)
				nextUrl = URL.createObjectURL(pdfBlobFromBytes(bytes))
				setPreviewDataUrl(dataUrl)
				setPreviewUrl(nextUrl)
			})
			.catch(error => {
				if (active) {
					setPreviewError(
						error instanceof Error ? error.message : "The PDF preview could not be generated."
					)
				}
			})
	}, 180)
	return () => {
		active = false
		window.clearTimeout(timer)
		if (nextUrl) URL.revokeObjectURL(nextUrl)
	}
}, [form, isFormOpen, templateBytes])
```

Before download, call `validateBir0605Form(form)`. If errors exist, show an error toast and do not download. Otherwise call the same `buildFilledBir0605`.

In the modal, show `previewError` in a `role="alert"` block above the preview and label the iframe exactly `BIR Form 0605 PDF preview`.

- [ ] **Step 7: Run the renderer test, all feature tests, and typecheck**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "same two-page filled PDF"
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts
pnpm --filter @repo/web typecheck
```

Expected: all BIR 0605 tests pass, the download contains two pages, and TypeScript reports no feature errors.

- [ ] **Step 8: Commit Task 3**

```bash
git add -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-pdf.ts' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/page.tsx' \
  'apps/web/e2e/bir-0605.spec.ts'
git commit -m "feat: overlay all BIR 0605 PDF fields"
```

---

### Task 4: Complete Interaction Rules and Responsive Layout

**Files:**
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx`
- Modify: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-model.ts`
- Test: `apps/web/e2e/bir-0605.spec.ts`

**Interfaces:**
- Consumes: modal props and model helpers from Tasks 1-3.
- Produces: validated and accessible selection, normalization, error, and responsive behavior.

- [ ] **Step 1: Add failing interaction tests**

Append:

```ts
test("enforces printed limits and mutually exclusive choices", async ({ page }) => {
	const dialog = await openCreateModal(page)

	await dialog.getByLabel("Year Ended Year").fill("20A278")
	await expect(dialog.getByLabel("Year Ended Year")).toHaveValue("2027")

	await dialog.getByLabel("Fiscal").check()
	await expect(dialog.getByLabel("Fiscal")).toBeChecked()
	await expect(dialog.getByLabel("Calendar")).not.toBeChecked()

	await dialog.getByLabel("Partial Payment").check()
	await expect(dialog.getByLabel("Partial Payment")).toBeChecked()
	await expect(dialog.getByLabel("Full Payment")).not.toBeChecked()

	await dialog.getByLabel("Taxpayer Identification No.").fill("123-456-789-000-999")
	await expect(dialog.getByLabel("Taxpayer Identification No.")).toHaveValue("123456789000")
})

test("keeps every Part III payment row available simultaneously", async ({ page }) => {
	const dialog = await openCreateModal(page)
	await dialog.getByLabel("Cash Amount").fill("100")
	await dialog.getByLabel("Check Amount").fill("200")
	await dialog.getByLabel("Tax Debit Memo Amount").fill("300")
	await dialog.getByLabel("Others Amount").fill("400")

	await expect(dialog.getByLabel("Cash Amount")).toHaveValue("100")
	await expect(dialog.getByLabel("Check Amount")).toHaveValue("200")
	await expect(dialog.getByLabel("Tax Debit Memo Amount")).toHaveValue("300")
	await expect(dialog.getByLabel("Others Amount")).toHaveValue("400")
})
```

- [ ] **Step 2: Run the interaction tests and verify RED**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts --grep "printed limits|Part III"
```

Expected: at least the alphanumeric Year and formatted TIN assertions fail before normalization is applied at each control.

- [ ] **Step 3: Apply normalization and inline validation consistently**

Use typed setters:

```ts
function setField<Key extends keyof Bir0605FormData>(
	key: Key,
	value: Bir0605FormData[Key]
) {
	onFormChange({ ...form, [key]: value })
}

function setDigitsField(
	key: "yearEndedYear" | "sheetsAttached" | "taxTypeCode" | "tin" | "rdoCode" | "zipCode",
	value: string,
	limit: number
) {
	setField(key, digitsOnly(value, limit))
}

function setAmountField(
	key:
		| "basicTax"
		| "surcharge"
		| "interest"
		| "compromise"
		| "cashAmount"
		| "checkAmount"
		| "taxDebitMemoAmount"
		| "othersAmount",
	value: string
) {
	setField(key, normalizeAmount(value))
}
```

Calculate `errors = validateBir0605Form(form)` in the modal and pass errors to both Year Ended controls. Use `maxLength` for all other text boxes according to the PDF-width limits established in Task 2.

- [ ] **Step 4: Finalize responsive modal geometry**

Use:

```tsx
<DialogContent className="flex max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]">
	{/* fixed header */}
	<div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
		<div className="grid gap-4 2xl:grid-cols-[minmax(0,1.08fr)_minmax(420px,0.92fr)]">
			<div className="min-w-0">{/* ordered form */}</div>
			<Card className="min-w-0 2xl:sticky 2xl:top-4 2xl:self-start">{/* preview */}</Card>
		</div>
	</div>
	{/* fixed footer */}
</DialogContent>
```

Use one-column field rows by default, `sm:grid-cols-2` for ordinary pairs, and `lg:grid-cols-*` only where the PDF row has three or four fields. Do not introduce horizontal scrolling for the whole modal.

- [ ] **Step 5: Run tests at desktop and mobile projects**

Run the configured Chromium project first:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts
```

Then use the in-app Browser viewport capability during Task 5 to inspect one mobile-sized viewport because the repository Playwright configuration may not define a mobile project.

Expected: all feature tests pass.

- [ ] **Step 6: Commit Task 4**

```bash
git add -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-model.ts' \
  'apps/web/e2e/bir-0605.spec.ts'
git commit -m "fix: enforce BIR 0605 form constraints"
```

---

### Task 5: High-Resolution PDF Calibration and Final QA

**Files:**
- Modify if calibration requires it: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-pdf.ts`
- Modify if rendered UI issues require it: `apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx`
- Test: `apps/web/e2e/bir-0605.spec.ts`
- Temporary artifacts only: `tmp/pdfs/0605-verification/`

**Interfaces:**
- Consumes: completed modal and renderer.
- Produces: verified overlay coordinates, screenshots, and clean QA evidence.

- [ ] **Step 1: Run the complete automated gate**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts
pnpm --filter @repo/web typecheck
pnpm --filter @repo/web lint -- \
  'app/(site)/(workspace)/accounting/bir-forms/**/*.{ts,tsx}' \
  'e2e/bir-0605.spec.ts'
```

Expected: all feature tests pass; typecheck and lint finish without feature errors.

- [ ] **Step 2: Populate every field through the browser**

At `http://localhost:3001/accounting/bir-forms`, open the create modal and enter distinctive short values that make wrong rows obvious:

```text
DLN=DLN-0605-TEST
PSIC=123456
PSOC=654321
Month=12
Year=2027
Due Date=2027-12-31
Sheets=02
ATC=MC200
Return Period=2027-12-01
Tax Type Code=IT
BCS=BCS-0605
TIN=123456789000
RDO=045
Classification=Non-Individual
Line of Business=SOFTWARE
Taxpayer Name=QUANBY TEST CORPORATION
Telephone=09171234567
Address=123 TEST STREET, MANILA
ZIP=1000
Others Specify=OTHER VOLUNTARY
Installment No=2
Basic Tax=1000
Surcharge=250
Interest=125
Compromise=75
Signatory Name=JUAN DELA CRUZ
Signatory Title=TREASURER
Head of Office=MARIA SANTOS
Cash Amount=100
Check Bank=TEST BANK
Check Number=CHK-001
Check Date=2027-12-15
Check Amount=200
TDM Number=TDM-001
TDM Date=2027-12-16
TDM Amount=300
Others Detail=OTHER BANK
Others Number=OTH-001
Others Date=2027-12-17
Others Amount=400
Machine Validation Details=TEST BANK / BRANCH 001 / 2027-12-18 / PHP 1,450.00 / TXN-0605
```

Select every independent printed checkbox at least once across one or more generated samples.

- [ ] **Step 3: Download and render the populated PDF**

Save the browser download as `tmp/pdfs/0605-verification/filled-0605.pdf`, then run:

```bash
mkdir -p tmp/pdfs/0605-verification
pdfinfo tmp/pdfs/0605-verification/filled-0605.pdf
pdftoppm -f 1 -singlefile -r 300 -png \
  tmp/pdfs/0605-verification/filled-0605.pdf \
  tmp/pdfs/0605-verification/filled-page-1
```

Expected: `Pages: 2`, `Page size: 612 x 936 pts`, and a high-resolution `filled-page-1.png`.

- [ ] **Step 4: Inspect every overlay and correct the coordinate map**

Open the 300-DPI PNG and check this ledger:

```text
Official use: DLN / PSIC / PSOC
Items 1-8: Calendar / Fiscal / Month / Year / Quarter / Due Date / Sheets / ATC / Return Period / Tax Type / BCS
Items 9-16: TIN / RDO / Classification / Line of Business / Name / Telephone / Address / ZIP
Items 17-18: all voluntary / audit / installment / partial / full marks and free text
Items 19-21: basic tax / surcharge / interest / compromise / total penalties / total amount
Items 22A-22B: printed names and title
Items 23-26: every amount / bank-detail / number / date row
Machine validation: multiline receipt details remain below the printed label and inside the bottom box
```

For each mismatch, adjust only the corresponding entry in `TEXT`, `CHECKS`, or the segmented calls. Re-download and re-render after each meaningful coordinate batch until all values sit inside their printed boxes with no clipping or overlap.

- [ ] **Step 5: Verify the rendered modal in the in-app Browser**

Use the required Browser workflow to verify:

```text
Flow: /accounting/bir-forms -> Create BIR Form -> fill Month, Year, taxpayer, and amounts -> live PDF preview updates -> fullscreen preview opens -> modal remains usable.
```

Collect:

- Page URL and title.
- Non-blank DOM snapshot.
- No framework error overlay.
- No relevant console warnings or errors.
- One desktop screenshot showing the modal and preview.
- One mobile-sized screenshot showing stacked content and a reachable footer.
- Interaction proof that Year Ended Month and Year update independently and the preview source changes.

- [ ] **Step 6: Re-run automated checks after calibration**

Run:

```bash
pnpm --filter @repo/web test:e2e -- bir-0605.spec.ts
pnpm --filter @repo/web typecheck
git diff --check -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms' \
  'apps/web/e2e/bir-0605.spec.ts'
```

Expected: all tests pass, typecheck is clean for the feature, and no whitespace errors are reported.

- [ ] **Step 7: Commit calibrated implementation**

If calibration changed tracked feature files:

```bash
git add -- \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-pdf.ts' \
  'apps/web/app/(site)/(workspace)/accounting/bir-forms/0605-form-modal.tsx' \
  'apps/web/e2e/bir-0605.spec.ts'
git commit -m "fix: calibrate BIR 0605 PDF overlays"
```

Do not add `tmp/pdfs/0605-verification/`.

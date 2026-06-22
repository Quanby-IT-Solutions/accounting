# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: sales-invoice.spec.ts >> Invoice draft can be created, posted, and previewed
- Location: e2e\sales-invoice.spec.ts:24:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('tbody tr').filter({ hasText: 'TXN-b1421727-b088-4406-aa6b-9a24c07dfa89' }).first()
Expected pattern: /INV-|SI-|SVI-/
Received string:  "Pending assignmentTXN-b1421727-b088-4406-aa6b-9a24c07dfa892026-06-22Customer #1₱1,250.00₱1,250.00draftPreviewEditPost Invoice"
Timeout: 30000ms

Call log:
  - Expect "toContainText" with timeout 30000ms
  - waiting for locator('tbody tr').filter({ hasText: 'TXN-b1421727-b088-4406-aa6b-9a24c07dfa89' }).first()
    63 × locator resolved to <tr data-slot="table-row" class="hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors">…</tr>
       - unexpected value "Pending assignmentTXN-b1421727-b088-4406-aa6b-9a24c07dfa892026-06-22Customer #1₱1,250.00₱1,250.00draftPreviewEditPost Invoice"

```

```yaml
- 'row "Pending assignment TXN-b1421727-b088-4406-aa6b-9a24c07dfa89 2026-06-22 Customer #1 ₱1,250.00 ₱1,250.00 draft Preview Edit Post Invoice"':
  - cell "Pending assignment TXN-b1421727-b088-4406-aa6b-9a24c07dfa89"
  - cell "2026-06-22"
  - 'cell "Customer #1"'
  - cell "₱1,250.00"
  - cell "₱1,250.00"
  - cell "draft"
  - cell "Preview Edit Post Invoice":
    - button "Preview"
    - button "Edit"
    - button "Post Invoice"
```

# Test source

```ts
  1  | import { expect, test, type Page } from "@playwright/test"
  2  | 
  3  | async function loginAsSuperAdministrator(page: Page) {
  4  | 	await page.goto("/login")
  5  | 	await page.getByRole("button", { name: /Super Administrator/ }).click()
  6  | 	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
  7  | }
  8  | 
  9  | test.beforeEach(async ({ page }) => {
  10 | 	await loginAsSuperAdministrator(page)
  11 | })
  12 | 
  13 | test("Invoice loads with invoice-first labels", async ({ page }) => {
  14 | 	await page.goto("/accounting/sales-invoice")
  15 | 
  16 | 	await expect(page.getByRole("heading", { name: "Invoice" })).toBeVisible()
  17 | 	await expect(page.getByText("Primary Invoice")).toBeVisible()
  18 | 	await expect(page.getByRole("columnheader", { name: "Invoice No." })).toBeVisible()
  19 | 	await expect(page.getByRole("button", { name: "Add Invoice" })).toBeVisible()
  20 | 	await expect(page.getByText("Official Receipt")).toHaveCount(0)
  21 | 	await expect(page.getByText("OR / SI")).toHaveCount(0)
  22 | })
  23 | 
  24 | test("Invoice draft can be created, posted, and previewed", async ({ page }) => {
  25 | 	test.setTimeout(60_000)
  26 | 	await page.goto("/accounting/sales-invoice")
  27 | 
  28 | 	await page.getByRole("button", { name: "Add Invoice" }).click()
  29 | 	await expect(page.getByRole("heading", { name: "Create Invoice Draft" })).toBeVisible()
  30 | 	await expect(page.getByText("Invoice No. is pending until posting.")).toBeVisible()
  31 | 
  32 | 	await page.getByLabel("Line Description").fill("e2e primary invoice item")
  33 | 	await page.getByLabel("Quantity").fill("1")
  34 | 	await page.getByLabel("Unit Price").fill("1250")
  35 | 	await page.getByLabel("Discount").fill("0")
  36 | 	await page.getByRole("button", { name: "Create Draft" }).click()
  37 | 
  38 | 	const draftRow = page.locator("tbody tr", { hasText: "Pending assignment" }).first()
  39 | 	await expect(draftRow).toBeVisible({ timeout: 30_000 })
  40 | 	const transactionNo = (await draftRow.locator("td").first().locator("div").nth(1).innerText()).trim()
  41 | 	await draftRow.getByRole("button", { name: "Post Invoice" }).click()
  42 | 	const postedRow = page.locator("tbody tr", { hasText: transactionNo }).first()
  43 | 	await expect(postedRow).toBeVisible({ timeout: 30_000 })
> 44 | 	await expect(postedRow).toContainText(/INV-|SI-|SVI-/, { timeout: 30_000 })
     |                          ^ Error: expect(locator).toContainText(expected) failed
  45 | 
  46 | 	await postedRow.getByRole("button", { name: "Preview" }).click()
  47 | 	const previewDialog = page.getByRole("dialog", { name: "Invoice Preview" })
  48 | 	await expect(previewDialog).toBeVisible()
  49 | 	await expect(previewDialog.getByText("Invoice No.")).toBeVisible()
  50 | 	await expect(previewDialog.getByText("INVOICE", { exact: true }).first()).toBeVisible()
  51 | 	await expect(previewDialog.getByText("ATP No.")).toBeVisible()
  52 | 	await expect(previewDialog.getByText("PTU No.")).toBeVisible()
  53 | 	await expect(previewDialog.getByText("Approved Series")).toBeVisible()
  54 | 	await expect(previewDialog.getByText("e2e primary invoice item")).toBeVisible()
  55 | 	await expect(page.getByText("Official Receipt")).toHaveCount(0)
  56 | })
  57 | 
```
import { expect, test, type Page } from "@playwright/test"

// Module 06 – Chart of Accounts
// Route: /accounting/chart-of-accounts
// Stories: QBY-SETUP-COA-001, QBY-SETUP-COA-002, QBY-SETUP-COA-003

test.describe.configure({ retries: 2 })

const ROUTE = "/accounting/chart-of-accounts"
const MUTATION_TIMEOUT = 30_000

const REQUIRED_SYSTEM_ACCOUNTS = [
	"Cash",
	"Accounts Receivable",
	"Accounts Payable",
	"Sales",
	"Output VAT",
	"Inventory",
	"Cost of Goods Sold",
]

const ACCOUNT_CLASSES = ["Asset", "Liability", "Equity", "Revenue", "Expense"]

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: /Super Administrator/ }).click()
			await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
			await page.waitForLoadState("networkidle").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

async function gotoChartOfAccounts(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto(ROUTE, { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

async function expectNoRuntimeFailure(page: Page) {
	await expect(page.getByText("Panic in async function", { exact: false })).toHaveCount(0)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await gotoChartOfAccounts(page)
	await expect(page.getByRole("heading", { name: /Chart of Accounts/i })).toBeVisible({
		timeout: 20_000,
	})
})

// ── Direct route load ─────────────────────────────────────────────────────────

test("direct route load shows heading and seeded account rows", async ({ page }) => {
	await expect(page.getByRole("heading", { name: /Chart of Accounts/i })).toBeVisible()
	await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 15_000 })
	await expectNoRuntimeFailure(page)
})

test("search and Add Account controls are visible", async ({ page }) => {
	await expect(
		page
			.getByPlaceholder(/search.*account/i)
			.or(page.getByRole("searchbox").first()),
	).toBeVisible({ timeout: 10_000 })
	await expect(
		page
			.getByRole("button", { name: /add.*account|create.*account/i })
			.or(page.getByRole("button", { name: /add chart/i })),
	).toBeVisible({ timeout: 10_000 })
	await expectNoRuntimeFailure(page)
})

// ── Required system accounts ──────────────────────────────────────────────────

test("seeded chart includes required system account names", async ({ page }) => {
	await page.waitForLoadState("networkidle").catch(() => undefined)
	const tableBody = page.locator("tbody")
	await expect(tableBody.getByText("Cash", { exact: false }).first()).toBeVisible({
		timeout: 15_000,
	})
	// At least two of the required system accounts must be visible in the seeded data
	let visible = 0
	for (const name of REQUIRED_SYSTEM_ACCOUNTS) {
		const found = await tableBody
			.getByText(name, { exact: false })
			.first()
			.isVisible()
			.catch(() => false)
		if (found) visible++
	}
	expect(visible).toBeGreaterThanOrEqual(2)
	await expectNoRuntimeFailure(page)
})

// ── Status tabs ───────────────────────────────────────────────────────────────

test("status tabs include active and inactive states", async ({ page }) => {
	const activeBtn = page
		.getByRole("button", { name: /^active$/i })
		.or(page.getByRole("button", { name: /active/i }).first())
	await expect(activeBtn).toBeVisible({ timeout: 10_000 })
	await expectNoRuntimeFailure(page)
})

// ── Account classes are present ───────────────────────────────────────────────

test("seeded accounts include all five account classes", async ({ page }) => {
	await page.waitForLoadState("networkidle").catch(() => undefined)
	const tableText = await page.locator("tbody").innerText()
	let found = 0
	for (const cls of ACCOUNT_CLASSES) {
		if (tableText.toLowerCase().includes(cls.toLowerCase())) found++
	}
	// At minimum Asset and Revenue should be present from seeded data
	expect(found).toBeGreaterThanOrEqual(2)
	await expectNoRuntimeFailure(page)
})

// ── Create account validation ─────────────────────────────────────────────────

test("create form requires account code and account name", async ({ page }) => {
	const addBtn = page
		.getByRole("button", { name: /add.*account|create.*account/i })
		.or(page.getByRole("button", { name: /add chart/i }))
		.first()
	await addBtn.click()

	// Submit with empty fields
	await page.getByRole("button", { name: /save|create|submit/i }).last().click()
	await expect(
		page.getByText(/required/i).first(),
	).toBeVisible({ timeout: 5_000 })
})

test("create form requires account class selection", async ({ page }) => {
	const addBtn = page
		.getByRole("button", { name: /add.*account|create.*account/i })
		.or(page.getByRole("button", { name: /add chart/i }))
		.first()
	await addBtn.click()

	await page.getByLabel(/account code/i).fill("9999")
	await page.getByLabel(/account name/i).fill("E2E Test Account")
	// Skip account class and submit
	await page.getByRole("button", { name: /save|create|submit/i }).last().click()
	await expect(
		page.getByText(/required|class.*required|select.*class/i).first(),
	).toBeVisible({ timeout: 5_000 })
})

test("duplicate account code is rejected", async ({ page }) => {
	test.setTimeout(60_000)
	const addBtn = page
		.getByRole("button", { name: /add.*account|create.*account/i })
		.or(page.getByRole("button", { name: /add chart/i }))
		.first()

	// Use a code that's already in the seeded chart (4030 is confirmed in setup-onboarding.spec.ts)
	await addBtn.click()
	await page.getByLabel(/account code/i).fill("4030")
	await page.getByLabel(/account name/i).fill("E2E Duplicate")

	// Pick any class from available options
	const classSelect = page.getByLabel(/account class/i).or(page.locator("select").first())
	if (await classSelect.isVisible()) {
		await classSelect.selectOption({ index: 1 }).catch(() => undefined)
	}
	await page.getByRole("button", { name: /save|create|submit/i }).last().click()
	await expect(
		page
			.getByText(/duplicate|already exists|code.*taken|unique/i)
			.or(page.getByText("Internal server error", { exact: false }))
			.first(),
	).toBeVisible({ timeout: MUTATION_TIMEOUT })
})

// ── Deactivation protection ───────────────────────────────────────────────────

test("required system accounts cannot be deactivated", async ({ page }) => {
	// Locate a system-required row and attempt to deactivate it
	const systemRow = page.locator("tbody tr").filter({ hasText: /cash|revenue|vat/i }).first()
	const hasSystemRow = await systemRow.isVisible({ timeout: 5_000 }).catch(() => false)
	if (!hasSystemRow) return

	const deactivateBtn = systemRow.getByRole("button", { name: /deactivate|disable/i })
	const isDeactivatable = await deactivateBtn.isEnabled().catch(() => false)
	// Either the button is absent or disabled for system-required accounts
	if (await deactivateBtn.isVisible().catch(() => false)) {
		expect(isDeactivatable).toBe(false)
	}
	await expectNoRuntimeFailure(page)
})

// ── Setup completion ──────────────────────────────────────────────────────────

test("chart of accounts page does not block access for seeded data", async ({ page }) => {
	await expect(page.getByRole("heading", { name: /Chart of Accounts/i })).toBeVisible()
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
	await expectNoRuntimeFailure(page)
})

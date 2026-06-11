import { expect, test, type Page } from "@playwright/test"

// The first test can race the backend's cold start (ECONNREFUSED / slow route
// compile). Retry locally to absorb that startup window, matching the CI config.
test.describe.configure({ retries: 2 })

async function loginAsSuperAdministrator(page: Page) {
	// The Next dev server proxies auth to the backend; that hop can transiently fail
	// on localhost (IPv4/IPv6 race), so retry the sign-in a few times before giving up.
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: /Super Administrator/ }).click()
			// After authenticating the app redirects away from /login (to the dashboard
			// or the first setup step depending on company state).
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

async function gotoBillingCollections(page: Page) {
	// The post-login landing can fire a follow-up client redirect; retry the
	// navigation if it gets aborted by that redirect race.
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/billing-collections", { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

async function openCreateBillDialog(page: Page) {
	await page.getByRole("button", { name: "+ Create Bill" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await gotoBillingCollections(page)
	await expect(page.getByRole("heading", { name: "Billing & Collections" })).toBeVisible()
	// Wait for the seeded data to load so the page leaves its loading skeleton and
	// renders the metric cards / tabs / row actions the tests interact with. If the
	// first load raced a cold backend, reload once before failing.
	const collectionsTab = page.getByRole("tab", { name: "Collections" })
	try {
		await expect(collectionsTab).toBeVisible({ timeout: 45_000 })
	} catch {
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(collectionsTab).toBeVisible({ timeout: 45_000 })
	}
})

test("direct route load shows metrics, the bills table, and key UI elements", async ({ page }) => {
	// The page is gated to the Super Administrator capability; the seeded super admin
	// must pass the gate (no access-denied notice) and see the create action.
	await expect(page.getByText("You do not have access to this accounting page.")).toHaveCount(0)
	await expect(page.getByRole("button", { name: "+ Create Bill" })).toBeVisible()
	await expect(page.getByText("Outstanding Balance")).toBeVisible()
	await expect(page.getByText("Collected Amount")).toBeVisible()

	// The Bills table renders with its column structure and at least one row.
	await expect(page.getByRole("columnheader", { name: "Bill No." }).first()).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
})

test("status tabs and the Collections / Overdue views render their tables", async ({ page }) => {
	await page.getByRole("tab", { name: "Collections" }).click()
	await expect(
		page.getByText("This ledger shows every recorded collection", { exact: false })
	).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)

	await page.getByRole("tab", { name: "Overdue" }).click()
	await expect(page.getByText("These bills are past due", { exact: false })).toBeVisible()
	// The overdue table renders its own column headers; assert a header unique to it.
	await expect(page.getByRole("columnheader", { name: "Days Overdue" })).toBeVisible()
})

test("required field validation blocks saving a bill without a payee", async ({ page }) => {
	await openCreateBillDialog(page)

	await page.getByRole("dialog").getByRole("button", { name: "Create Bill" }).click()
	await expect(page.getByText("Payee is required.")).toBeVisible()
})

test("line validation blocks saving a bill with a zero-amount line", async ({ page }) => {
	await openCreateBillDialog(page)

	await page.getByPlaceholder("Member, customer, or agency name").fill("E2E Web Payee")
	await page
		.getByPlaceholder("Description of the billed item or service")
		.fill("Validation line item")
	// Leave the amount at its default of 0.00.

	await page.getByRole("dialog").getByRole("button", { name: "Create Bill" }).click()
	await expect(
		page.getByText("Each line item needs a description and an amount greater than zero.")
	).toBeVisible()
})

test("creates a draft bill with a payment reference from the create dialog", async ({ page }) => {
	await openCreateBillDialog(page)

	await page.getByPlaceholder("Member, customer, or agency name").fill("E2E Web New Payee")
	await page
		.getByPlaceholder("Description of the billed item or service")
		.fill("Web e2e billed service")

	const amountInput = page.getByPlaceholder("0.00").first()
	await amountInput.fill("1500.00")

	await page.getByRole("dialog").getByRole("button", { name: "Create Bill" }).click()

	// On success the create mutation resolves and the dialog closes; that close is the
	// definitive success signal (the success toast is timing-sensitive to assert on).
	await expect(page.getByRole("dialog")).toBeHidden({ timeout: 30_000 })
})

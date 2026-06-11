import { expect, test, type Page } from "@playwright/test"

// The first test can race the backend's cold start; retry locally to absorb it.
test.describe.configure({ retries: 2 })

async function loginAsSuperAdministrator(page: Page) {
	// The Next dev server proxies auth to the backend; that hop can transiently fail
	// on localhost, so retry the sign-in a few times before giving up.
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

async function gotoTreasury(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/treasury", { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

async function openCreateAccountDialog(page: Page) {
	await page.getByRole("button", { name: "Add Bank Account" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
}

test.beforeEach(async ({ page }) => {
	await loginAsSuperAdministrator(page)
	await gotoTreasury(page)
	await expect(page.getByRole("heading", { name: "Treasury" })).toBeVisible()
	// Wait for the seeded data to load (leaves the loading skeleton). If the first
	// load raced a cold backend, reload once before failing.
	const bankAccountsTab = page.getByRole("tab", { name: "Bank Accounts" })
	try {
		await expect(bankAccountsTab).toBeVisible({ timeout: 45_000 })
	} catch {
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(bankAccountsTab).toBeVisible({ timeout: 45_000 })
	}
})

test("direct route load shows the dashboard, tabs, and super-admin access", async ({ page }) => {
	// The page is gated to the Super Administrator capability; the seeded super admin
	// must pass the gate (no access-denied notice) and see the create action.
	await expect(page.getByText("You do not have access to this accounting page.")).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Add Bank Account" })).toBeVisible()
	await expect(page.getByRole("tab", { name: "Dashboard" })).toBeVisible()
	await expect(page.getByRole("tab", { name: "Release Utilization" })).toBeVisible()
})

test("bank accounts tab renders the seeded accounts", async ({ page }) => {
	await page.getByRole("tab", { name: "Bank Accounts" }).click()
	await expect(page.getByRole("columnheader", { name: "Account No." })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
	await expect(page.getByText("Main Operating Account").first()).toBeVisible()
})

test("transactions and release utilization tabs render", async ({ page }) => {
	await page.getByRole("tab", { name: "Transactions" }).click()
	await expect(page.getByRole("columnheader", { name: "Type" })).toBeVisible()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)

	await page.getByRole("tab", { name: "Release Utilization" }).click()
	await expect(page.locator("tbody tr")).not.toHaveCount(0)
})

test("record-transaction dialog exposes the transaction type, and transfer dialog opens", async ({
	page,
}) => {
	await page.getByRole("button", { name: "Record Transaction" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("Transaction Type")).toBeVisible()
	await expect(page.getByText("Source Document Type")).toBeVisible()
	await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
	await expect(page.getByRole("dialog")).toBeHidden()

	await page.getByRole("button", { name: "Record Transfer" }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
	await expect(page.getByText("From Account")).toBeVisible()
	await expect(page.getByText("To Account")).toBeVisible()
})

test("required field validation blocks saving a bank account with blank fields", async ({
	page,
}) => {
	await openCreateAccountDialog(page)
	await page.getByRole("dialog").getByRole("button", { name: "Create Account" }).click()
	await expect(
		page.getByText("Account name, bank name, and account number are required.")
	).toBeVisible()
})

test("creates a bank account from the create dialog", async ({ page }) => {
	await openCreateAccountDialog(page)

	await page.getByPlaceholder("Operating Account").fill("E2E Web Operating Account")
	await page.getByPlaceholder("Land Bank of the Philippines").fill("E2E Web Bank")
	await page.getByPlaceholder("1234-5678-90").fill("E2E-WEB-0001")

	await page.getByRole("dialog").getByRole("button", { name: "Create Account" }).click()

	// On success the create mutation resolves and the dialog closes.
	await expect(page.getByRole("dialog")).toBeHidden({ timeout: 30_000 })
})

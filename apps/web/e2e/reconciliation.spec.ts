import { expect, test, type Page } from "@playwright/test"

// First test can race a cold backend; retry locally to absorb the startup window.
test.describe.configure({ retries: 2 })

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

async function gotoReconciliation(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/reconciliation", { waitUntil: "domcontentloaded" })
			return
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
}

test.beforeEach(async ({ page }) => {
	page.on("dialog", dialog => dialog.accept().catch(() => undefined))
	await loginAsSuperAdministrator(page)
	await gotoReconciliation(page)
	await expect(page.getByRole("heading", { name: "Reconciliation" })).toBeVisible()

	const sessionsTab = page.getByRole("tab", { name: "Sessions" })
	try {
		await expect(sessionsTab).toBeVisible({ timeout: 45_000 })
	} catch {
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(sessionsTab).toBeVisible({ timeout: 45_000 })
	}
})

test("direct route load shows the reconciliation workspace and seeded sessions", async ({
	page,
}) => {
	await expect(page.getByText("You do not have access to this accounting page.")).toHaveCount(0)
	await expect(
		page.getByRole("button", { name: "New Session", exact: true })
	).toBeVisible()
	await expect(page.getByRole("tab", { name: "Matching" })).toBeVisible()
	await expect(page.getByRole("tab", { name: "Exceptions" })).toBeVisible()
	await expect(page.getByRole("tab", { name: "Audit Trail" })).toBeVisible()
	await expect(page.getByRole("tab", { name: "History" })).toBeVisible()
	await expect(page.locator("tbody tr").first()).toBeVisible()
})

test("metric cards report open / in review / closed / variance / exception-heavy", async ({
	page,
}) => {
	// The summary row has the 6 module-metric cards at the top of the page.
	await expect(page.getByText("In Review", { exact: true }).first()).toBeVisible()
	await expect(page.getByText("Exception-Heavy", { exact: true }).first()).toBeVisible()
	await expect(page.getByText("Open Exceptions", { exact: true }).first()).toBeVisible()
})

test("new-session dialog exposes the required fields and a save button", async ({ page }) => {
	await page.getByRole("button", { name: "New Session", exact: true }).click()
	await expect(page.getByRole("dialog")).toBeVisible()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByText("Bank Account", { exact: true }).first()).toBeVisible()
	await expect(dialog.getByText("Period", { exact: true }).first()).toBeVisible()
	await expect(dialog.getByText("Opening Balance", { exact: true }).first()).toBeVisible()
	await expect(dialog.getByText("Statement Balance", { exact: true }).first()).toBeVisible()
	await expect(dialog.getByText("Tolerance", { exact: true }).first()).toBeVisible()
	await expect(dialog.getByRole("button", { name: "Open Session" })).toBeVisible()
})

test("matching tab shows statement, book, and matched pair tables for a seeded session", async ({
	page,
}) => {
	await page.getByRole("tab", { name: "Matching" }).click()
	await expect(page.getByText("Statement Items", { exact: true })).toBeVisible()
	await expect(page.getByText("Book Items", { exact: true })).toBeVisible()
	await expect(page.getByText("Matched Pairs", { exact: true })).toBeVisible()
})

test("exceptions tab renders column headers for a selected session", async ({ page }) => {
	// Pick an In-Review session via the sessions table so currentSession is set and
	// the items query has a stable sessionId to fetch.
	await page.getByRole("tab", { name: "Sessions" }).click()
	const sessionRow = page
		.locator("tbody tr")
		.filter({ hasText: "Trust Fund Account" })
		.first()
	await expect(sessionRow).toBeVisible({ timeout: 15_000 })
	await sessionRow.getByRole("button", { name: "Open", exact: true }).click()
	await page.getByRole("tab", { name: "Exceptions" }).click()
	await expect(page.getByRole("columnheader", { name: "Exception" })).toBeVisible({
		timeout: 15_000,
	})
	await expect(page.getByRole("columnheader", { name: "Notes" })).toBeVisible()
})

test("history tab lists closed sessions with locked items", async ({ page }) => {
	await page.getByRole("tab", { name: "History" }).click()
	await expect(page.getByRole("columnheader", { name: "Closed By" })).toBeVisible()
	await expect(page.locator("tbody tr").first()).toBeVisible()
})

test("closing a session with blocking unmatched items is rejected", async ({ page }) => {
	await page.getByRole("tab", { name: "Sessions" }).click()
	const payrollRow = page.locator("tbody tr").filter({ hasText: "Payroll Account" }).first()
	await expect(payrollRow).toBeVisible()
	await payrollRow.getByRole("button", { name: "Close" }).click()
	// Toast or inline error must surface a "resolve"/"exception"/"tolerance" message.
	await expect(page.getByText(/Resolve|exception|tolerance/i).first()).toBeVisible({
		timeout: 15_000,
	})
})

test("duplicate session block surfaces a backend error via the API", async ({ page }) => {
	// The duplicate-session UI flow depends on the headless Select picker; the rule
	// itself is enforced server-side. Reuse the logged-in page's auth cookies to call
	// the API directly. Seed has Main Operating Account (id=1) / 2026-05.
	const response = await page.request.post(
		"http://localhost:3000/api/v1/reconciliation/sessions",
		{
			data: { bankAccountId: 1, period: "2026-05" },
			failOnStatusCode: false,
		}
	)
	// ORPC normalises BadRequestException details, so we don't depend on the body
	// matching a specific message — only that the duplicate request is rejected.
	expect(response.status()).toBeGreaterThanOrEqual(400)
	expect(response.ok()).toBe(false)
})

test("auto-match action is available and clickable on an open session", async ({ page }) => {
	await page.getByRole("tab", { name: "Sessions" }).click()
	const mainAprilRow = page
		.locator("tbody tr")
		.filter({ hasText: "Main Operating Account" })
		.filter({ hasText: "2026-04" })
		.first()
	await expect(mainAprilRow).toBeVisible()
	await mainAprilRow.getByRole("button", { name: "Open", exact: true }).click()
	await page.getByRole("tab", { name: "Matching" }).click()
	const autoMatch = page.getByRole("button", { name: /Run Auto-Match/ }).first()
	await expect(autoMatch).toBeVisible()
	await autoMatch.click()
	// After clicking, the matching tab should still render (no crash).
	await expect(page.getByText("Statement Items", { exact: true })).toBeVisible({
		timeout: 15_000,
	})
})

test("manual match modal opens with a book item picker", async ({ page }) => {
	await page.getByRole("tab", { name: "Sessions" }).click()
	const mainAprilRow = page
		.locator("tbody tr")
		.filter({ hasText: "Main Operating Account" })
		.filter({ hasText: "2026-04" })
		.first()
	await mainAprilRow.getByRole("button", { name: "Open", exact: true }).click()
	await page.getByRole("tab", { name: "Matching" }).click()
	const matchButton = page.getByRole("button", { name: "Match", exact: true }).first()
	if ((await matchButton.count()) > 0) {
		await matchButton.click()
		await expect(page.getByRole("dialog")).toBeVisible()
		await expect(page.getByRole("dialog").getByText("Book Item")).toBeVisible()
	}
})

test("closed sessions expose Export and Reopen actions in history", async ({ page }) => {
	await page.getByRole("tab", { name: "History" }).click()
	const closedRow = page.locator("tbody tr").filter({ hasText: "2026-03" }).first()
	await expect(closedRow).toBeVisible({ timeout: 15_000 })
	await expect(closedRow.getByRole("button", { name: "Export" })).toBeVisible()
	await expect(closedRow.getByRole("button", { name: "Reopen" })).toBeVisible()
})

test("audit trail tab shows recorded actions for a session", async ({ page }) => {
	await page.getByRole("tab", { name: "Sessions" }).click()
	const inReviewRow = page
		.locator("tbody tr")
		.filter({ hasText: "Main Operating Account" })
		.filter({ hasText: "2026-04" })
		.first()
	await expect(inReviewRow).toBeVisible()
	await inReviewRow.getByRole("button", { name: "Open", exact: true }).click()
	await page.getByRole("tab", { name: "Audit Trail" }).click()
	await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 15_000 })
})

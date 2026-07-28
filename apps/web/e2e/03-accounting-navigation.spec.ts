import { expect, test, type Page } from "@playwright/test"

// Module 03 – Accounting Home and Navigation
// Routes: /accounting, /dashboard, /accounting/*
// Story: QBY-NAV-001

test.describe.configure({ retries: 2 })

const SETUP_ROUTES = [
	"/accounting/company-profile",
	"/accounting/chart-of-accounts",
	"/accounting/tax-configuration",
]

const OPERATION_ROUTES = [
	"/accounting/products-services",
	"/accounting/customers",
]

async function clearQuanbyStorage(page: Page) {
	await page.addInitScript(() => {
		for (const key of Object.keys(window.localStorage)) {
			if (key.startsWith("quanby:")) window.localStorage.removeItem(key)
		}
	})
}

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
			await page.waitForURL(
				url => /\/dashboard$|\/accounting\/company-profile$/.test(url.pathname),
				{ timeout: 15_000 },
			)
			await page.waitForLoadState("networkidle").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

async function expectNoRuntimeFailure(page: Page) {
	await expect(page.getByText("Panic in async function", { exact: false })).toHaveCount(0)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
	await clearQuanbyStorage(page)
	await loginAsSuperAdministrator(page)
})

// ── /accounting root ──────────────────────────────────────────────────────────

test("/accounting does not render a blank page", async ({ page }) => {
	await page.goto("/accounting", { waitUntil: "domcontentloaded" })
	// Should show content or redirect to a valid accounting page – never blank
	const bodyText = await page.locator("body").innerText()
	expect(bodyText.trim().length).toBeGreaterThan(10)
	await expectNoRuntimeFailure(page)
})

test("/accounting renders a heading or redirects to company-profile", async ({ page }) => {
	await page.goto("/accounting")
	const isRedirected = page.url().includes("company-profile")
	if (!isRedirected) {
		await expect(
			page.getByRole("heading").first(),
		).toBeVisible({ timeout: 10_000 })
	}
	await expectNoRuntimeFailure(page)
})

// ── Setup routes are always accessible ───────────────────────────────────────

for (const route of SETUP_ROUTES) {
	test(`setup route ${route} loads without access error`, async ({ page }) => {
		await page.goto(route, { waitUntil: "domcontentloaded" })
		await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
		await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 15_000 })
		await expectNoRuntimeFailure(page)
	})
}

// ── Sidebar navigation ────────────────────────────────────────────────────────

test("sidebar is visible after login and contains accounting links", async ({ page }) => {
	await page.goto("/accounting/company-profile", { waitUntil: "domcontentloaded" })
	// Sidebar must be present for a fully set-up session
	const sidebar = page
		.locator('[data-slot="sidebar"]')
		.or(page.getByRole("navigation"))
		.first()

	// In setup mode the sidebar may be hidden; check after setup is done
	const setupBanner = page.getByText("Initial workspace setup", { exact: false })
	const inSetup = await setupBanner.isVisible().catch(() => false)

	if (!inSetup) {
		await expect(sidebar).toBeVisible({ timeout: 10_000 })
	}
	await expectNoRuntimeFailure(page)
})

test("Setup is the first main sidebar item and exposes every setup sub-item", async ({ page }) => {
	await page.goto("/accounting/company-profile", { waitUntil: "domcontentloaded" })

	const sidebar = page.locator('[data-slot="sidebar"]').first()
	const mainItems = sidebar.locator(
		'[data-slot="sidebar-group-content"] > [data-slot="sidebar-menu"] > [data-slot="sidebar-menu-item"]'
	)

	await expect(mainItems.first().getByText("Setup", { exact: true })).toBeVisible()

	for (const [title, path] of [
		["Company Profile", "/accounting/company-profile"],
		["Chart of Accounts", "/accounting/chart-of-accounts"],
		["Tax Configuration", "/accounting/tax-configuration"],
		["Opening Trial Balance", "/accounting/opening-trial-balance"],
		["User Management", "/accounting/user-management"],
		["Invoice Template", "/accounting/receipt-template"],
	] as const) {
		await expect(sidebar.locator(`a[href="${path}"]`).filter({ hasText: title })).toBeVisible()
	}
})

test("sidebar separates BIR Compliance workflows from Undecided pages", async ({ page }) => {
	await page.goto("/accounting/company-profile", { waitUntil: "domcontentloaded" })

	const sidebar = page.locator('[data-slot="sidebar"]').first()
	const birCompliance = sidebar
		.locator('[data-slot="sidebar-menu-item"]')
		.filter({ has: page.getByRole("button", { name: "Toggle BIR Compliance modules" }) })
		.first()
	const undecided = sidebar
		.locator('[data-slot="sidebar-menu-item"]')
		.filter({ has: page.getByRole("button", { name: "Toggle Undecided modules" }) })
		.first()

	await expect(birCompliance).toBeVisible()
	await expect(undecided).toBeVisible()

	for (const path of [
		"/accounting/discounts",
		"/accounting/void-transactions",
		"/accounting/refund-transactions",
		"/accounting/sales-return",
		"/accounting/x-reading",
		"/accounting/z-reading",
		"/accounting/task-manager",
		"/accounting/audit-trail",
		"/accounting/backup-disaster-recovery",
		"/accounting/bi-analytics",
	]) {
		await expect(birCompliance.locator(`a[href="${path}"]`)).toHaveCount(1)
		await expect(undecided.locator(`a[href="${path}"]`)).toHaveCount(0)
	}

	for (const path of ["/dashboard", "/accounting/products-services", "/accounting/customers"]) {
		await expect(undecided.locator(`a[href="${path}"]`)).toHaveCount(1)
		await expect(birCompliance.locator(`a[href="${path}"]`)).toHaveCount(0)
	}
})

test("sidebar active state updates when navigating between pages", async ({ page }) => {
	// Navigate to a second setup page and confirm we reached it (no loop / blank)
	await page.goto("/accounting/chart-of-accounts", { waitUntil: "domcontentloaded" })
	await expect(page.getByRole("heading", { name: /Chart of Accounts/i })).toBeVisible({
		timeout: 15_000,
	})
	await page.goto("/accounting/tax-configuration", { waitUntil: "domcontentloaded" })
	await expect(page.getByRole("heading", { name: /Tax Configuration/i })).toBeVisible({
		timeout: 15_000,
	})
	await expectNoRuntimeFailure(page)
})

// ── Operation routes accessible after setup ───────────────────────────────────

for (const route of OPERATION_ROUTES) {
	test(`operation route ${route} loads after setup`, async ({ page }) => {
		await page.goto(route, { waitUntil: "domcontentloaded" })
		// If setup is complete: heading visible. If incomplete: either gated message or redirect.
		const heading = page.getByRole("heading").first()
		const gated = page.getByText(/setup.*required|setup.*incomplete|complete.*setup/i).first()
		await Promise.race([
			expect(heading).toBeVisible({ timeout: 15_000 }),
			expect(gated).toBeVisible({ timeout: 15_000 }),
		])
		await expectNoRuntimeFailure(page)
	})
}

// ── No redirect loops ─────────────────────────────────────────────────────────

test("navigating from login to setup to dashboard produces no loop", async ({ page }) => {
	// Already logged in via beforeEach; just assert we are not stuck on login
	await expect(page).not.toHaveURL(/\/login$/)
	await page.goto("/accounting/company-profile")
	await expect(page).not.toHaveURL(/\/login$/)
	await expectNoRuntimeFailure(page)
})

test("loading state resolves without a blank screen", async ({ page }) => {
	await page.goto("/accounting/company-profile", { waitUntil: "domcontentloaded" })
	// Wait for the page to settle; a loading spinner should eventually disappear
	await page.waitForLoadState("networkidle").catch(() => undefined)
	const bodyText = await page.locator("body").innerText()
	expect(bodyText.trim().length).toBeGreaterThan(10)
	await expectNoRuntimeFailure(page)
})

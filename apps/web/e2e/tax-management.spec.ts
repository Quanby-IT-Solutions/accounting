import { expect, test, type Page } from "@playwright/test"

// First test can race a cold backend; retry locally to absorb the startup window.
test.describe.configure({ retries: 2 })

const API = "http://localhost:3000/api/v1"

// Seeded tax types are inserted first into a truncated table (RESTART IDENTITY),
// so their ids are deterministic: VAT=1, EWT=2, OPT=3.
const VAT_TYPE_ID = 1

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

async function gotoTaxManagement(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/tax-management", { waitUntil: "domcontentloaded" })
			break
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
	// The workspace only renders its header actions once the three queries resolve;
	// on a cold route this can take a while, so wait generously and reload once.
	const compute = page.getByRole("button", { name: "Compute Tax" })
	try {
		await expect(compute).toBeVisible({ timeout: 45_000 })
	} catch {
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(compute).toBeVisible({ timeout: 45_000 })
	}
}

// ORPC success bodies may be the raw output or an enveloped { data }. Normalise.
function unwrap<T>(body: unknown): T {
	if (body && typeof body === "object" && "data" in body) {
		return (body as { data: T }).data
	}
	return body as T
}

async function listComputations(page: Page): Promise<Array<Record<string, unknown>>> {
	const res = await page.request.get(`${API}/tax-management/computations`)
	expect(res.ok()).toBeTruthy()
	return unwrap<Array<Record<string, unknown>>>(await res.json())
}

test.beforeEach(async ({ page }) => {
	page.on("dialog", dialog => dialog.accept().catch(() => undefined))
	await loginAsSuperAdministrator(page)
})

// ── UI: direct route load ──────────────────────────────────────────────────

test("direct route load shows the tax workspace and seeded records", async ({ page }) => {
	await gotoTaxManagement(page)
	await expect(page.getByRole("heading", { name: "Tax Management" })).toBeVisible()
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Compute Tax" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible()
	// Seeded computation reference numbers look like TAX-YYYYMM-CODE-0000.
	await expect(page.getByText(/TAX-\d{6}-/).first()).toBeVisible({ timeout: 20_000 })
})

test("status filters and seeded lifecycle statuses are present", async ({ page }) => {
	await gotoTaxManagement(page)
	await expect(page.getByRole("button", { name: /^Filed \(/ })).toBeVisible()
	await expect(page.getByRole("button", { name: /^Paid \(/ })).toBeVisible()
	await expect(page.getByRole("button", { name: /^Amended \(/ })).toBeVisible()
	// A seeded amendment links back to its original.
	await expect(page.getByText(/amends #/).first()).toBeVisible({ timeout: 20_000 })
})

test("schedule templates tab lists recurring templates with frequency", async ({ page }) => {
	await gotoTaxManagement(page)
	await page.getByRole("button", { name: "Schedule Templates" }).click()
	await expect(page.getByRole("columnheader", { name: "Frequency" })).toBeVisible()
	await expect(page.getByText("Monthly").first()).toBeVisible({ timeout: 20_000 })
})

test("filing calendar tab lists upcoming filings", async ({ page }) => {
	await gotoTaxManagement(page)
	await page.getByRole("button", { name: "Filing Calendar" }).click()
	await expect(page.getByText("Upcoming Filing Schedule")).toBeVisible()
	await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 20_000 })
})

test("compute modal exposes period, tax type, and a compute action", async ({ page }) => {
	await gotoTaxManagement(page)
	await page.getByRole("button", { name: "Compute Tax" }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	await expect(dialog.getByText("Period (YYYY-MM)")).toBeVisible()
	await expect(dialog.locator("label").filter({ hasText: "Tax Type" })).toBeVisible()
	await expect(dialog.getByRole("button", { name: "Compute" })).toBeVisible()
})

// ── API: backend rules (negative cases are rerun-safe — they don't mutate) ──

test("computing a period pulls and totals the matching source lines", async ({ page }) => {
	// 2026-03 VAT has two AP lines on account 5020 (50,000 + 30,000). Re-running
	// upserts the same Draft, so this stays idempotent.
	const res = await page.request.post(`${API}/tax-management/computations`, {
		data: { period: "2026-03", taxTypeId: VAT_TYPE_ID },
		failOnStatusCode: false,
	})
	expect(res.ok()).toBeTruthy()
	const result = unwrap<{ record: { taxableAmount: string; finalTax: string }; matchedLineCount: number }>(
		await res.json()
	)
	expect(result.matchedLineCount).toBeGreaterThanOrEqual(2)
	expect(Number(result.record.taxableAmount)).toBeCloseTo(80000, 2)
	expect(Number(result.record.finalTax)).toBeCloseTo(9600, 2)
})

test("duplicate active record for the same period and type is rejected", async ({ page }) => {
	// Seed has a Filed VAT record for 2026-02, so a new computation is blocked.
	const res = await page.request.post(`${API}/tax-management/computations`, {
		data: { period: "2026-02", taxTypeId: VAT_TYPE_ID },
		failOnStatusCode: false,
	})
	expect(res.status()).toBeGreaterThanOrEqual(400)
	expect(res.ok()).toBe(false)
})

test("filing requires a filing reference", async ({ page }) => {
	const records = await listComputations(page)
	const forReview = records.find(r => r.status === "For Review")
	expect(forReview, "seed should include a For Review record").toBeTruthy()
	const res = await page.request.post(
		`${API}/tax-management/computations/${forReview!.id}/status`,
		{ data: { id: forReview!.id, status: "Filed" }, failOnStatusCode: false }
	)
	expect(res.status()).toBeGreaterThanOrEqual(400)
	expect(res.ok()).toBe(false)
})

test("payment requires a payment reference", async ({ page }) => {
	const records = await listComputations(page)
	const filed = records.find(r => r.status === "Filed")
	expect(filed, "seed should include a Filed record").toBeTruthy()
	const res = await page.request.post(
		`${API}/tax-management/computations/${filed!.id}/status`,
		{ data: { id: filed!.id, status: "Paid" }, failOnStatusCode: false }
	)
	expect(res.status()).toBeGreaterThanOrEqual(400)
	expect(res.ok()).toBe(false)
})

test("a draft record cannot be amended; a filed/paid record can", async ({ page }) => {
	const records = await listComputations(page)

	// Negative (idempotent): amending a Draft is rejected.
	const draft = records.find(r => r.status === "Draft" && !r.amendedFromId)
	if (draft) {
		const bad = await page.request.post(`${API}/tax-management/computations/${draft.id}/amend`, {
			data: { id: draft.id },
			failOnStatusCode: false,
		})
		expect(bad.ok()).toBe(false)
	}

	// Positive: amend a Paid record into a new linked Draft. Prefer Paid so this
	// never consumes the Filed record the duplicate/payment tests rely on. Tolerate
	// a previously-consumed record (suite re-run without a fresh seed).
	const amendable = records.find(r => r.status === "Paid")
	if (amendable) {
		const res = await page.request.post(
			`${API}/tax-management/computations/${amendable.id}/amend`,
			{ data: { id: amendable.id }, failOnStatusCode: false }
		)
		expect(res.ok()).toBeTruthy()
		const amended = unwrap<{ status: string; amendedFromId: number | null }>(await res.json())
		expect(amended.status).toBe("Draft")
		expect(amended.amendedFromId).toBe(amendable.id)
	}
})

test("export returns a filing-support CSV", async ({ page }) => {
	const res = await page.request.post(`${API}/tax-management/computations/export`, {
		data: {},
		failOnStatusCode: false,
	})
	expect(res.ok()).toBeTruthy()
	const result = unwrap<{ csv: string; filename: string; rowCount: number }>(await res.json())
	expect(result.filename).toContain(".csv")
	expect(result.csv).toContain("Reference No")
	expect(result.rowCount).toBeGreaterThan(0)
})

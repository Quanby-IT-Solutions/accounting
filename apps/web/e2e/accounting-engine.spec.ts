import { expect, test, type Page } from "@playwright/test"

test.describe.configure({ retries: 2 })

const API = "http://localhost:3000/api/v1"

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

async function gotoAccountingEngine(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/accounting-engine", { waitUntil: "domcontentloaded" })
			break
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
	const heading = page.getByRole("heading", { name: "Accounting Engine" })
	await expect(heading).toBeVisible({ timeout: 45_000 })
}

function unwrap<T>(body: unknown): T {
	if (body && typeof body === "object" && "data" in body) {
		return (body as { data: T }).data
	}
	return body as T
}

const BALANCED = [
	{ accountCode: "1010", debit: "100.00", credit: "0.00" },
	{ accountCode: "4030", debit: "0.00", credit: "100.00" },
]

test.beforeEach(async ({ page }) => {
	page.on("dialog", dialog => dialog.accept().catch(() => undefined))
	await loginAsSuperAdministrator(page)
})

// ── UI ──────────────────────────────────────────────────────────────────────

test("direct route load shows the engine queue and seeded batches", async ({ page }) => {
	await gotoAccountingEngine(page)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
	await expect(page.getByRole("button", { name: /^queued \(/ })).toBeVisible({ timeout: 30_000 })
	await expect(page.getByRole("button", { name: /^exception \(/ })).toBeVisible()
	await expect(page.getByText(/JB-\d{6}/).first()).toBeVisible({ timeout: 20_000 })
})

test("opening a batch shows its journal lines and audit trail", async ({ page }) => {
	await gotoAccountingEngine(page)
	const firstRow = page.locator("tbody tr").first()
	await expect(firstRow).toBeVisible({ timeout: 20_000 })
	await firstRow.getByRole("button", { name: "View" }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	// The detail (lines + audit) loads from a follow-up `get` query.
	await expect(dialog.getByText("Journal Lines")).toBeVisible({ timeout: 20_000 })
	await expect(dialog.getByText("Audit Trail")).toBeVisible()
})

// ── API: generation + validation rules ───────────────────────────────────────

test("balanced generation queues a batch", async ({ page }) => {
	const res = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "sales",
			sourceRecordId: "SI-E2E-BALANCED",
			description: "E2E balanced batch",
			lines: BALANCED,
		},
		failOnStatusCode: false,
	})
	expect(res.ok()).toBeTruthy()
	const batch = unwrap<{ status: string; exceptionType: string | null }>(await res.json())
	expect(batch.status).toBe("queued")
	expect(batch.exceptionType).toBeNull()
})

test("unknown account mapping raises a missing_mapping exception", async ({ page }) => {
	const res = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "billing",
			sourceRecordId: "BL-E2E-NOACCT",
			description: "E2E missing mapping",
			lines: [
				{ accountCode: "9999", debit: "100.00", credit: "0.00" },
				{ accountCode: "1010", debit: "0.00", credit: "100.00" },
			],
		},
		failOnStatusCode: false,
	})
	expect(res.ok()).toBeTruthy()
	const batch = unwrap<{ status: string; exceptionType: string | null }>(await res.json())
	expect(batch.status).toBe("exception")
	expect(batch.exceptionType).toBe("missing_mapping")
})

test("duplicate generation for an already-posted source is blocked", async ({ page }) => {
	// Seed posts JB-000002 for accounts-payable:AP-2026-0002.
	const res = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "accounts-payable",
			sourceRecordId: "AP-2026-0002",
			description: "Duplicate of a posted source",
			lines: BALANCED,
		},
		failOnStatusCode: false,
	})
	expect(res.status()).toBeGreaterThanOrEqual(400)
	expect(res.ok()).toBe(false)
})

test("retry requires a reason and can clear an exception with corrected lines", async ({ page }) => {
	// Create an unbalanced batch → exception.
	const genRes = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "refunds",
			sourceRecordId: "RF-E2E-RETRY",
			description: "E2E retry source",
			lines: [
				{ accountCode: "1010", debit: "100.00", credit: "0.00" },
				{ accountCode: "4030", debit: "0.00", credit: "90.00" },
			],
		},
		failOnStatusCode: false,
	})
	expect(genRes.ok()).toBeTruthy()
	const batch = unwrap<{ id: number; status: string }>(await genRes.json())
	expect(batch.status).toBe("exception")

	// Retry without a reason → rejected by the contract (reason is required).
	const noReason = await page.request.post(
		`${API}/accounting-engine/batches/${batch.id}/retry`,
		{ data: { id: batch.id, reason: "" }, failOnStatusCode: false }
	)
	expect(noReason.ok()).toBe(false)

	// Retry with a reason + corrected balanced lines → back to queued.
	const fixed = await page.request.post(
		`${API}/accounting-engine/batches/${batch.id}/retry`,
		{ data: { id: batch.id, reason: "Corrected the credit amount.", lines: BALANCED }, failOnStatusCode: false }
	)
	expect(fixed.ok()).toBeTruthy()
	const retried = unwrap<{ status: string; retryReason: string | null }>(await fixed.json())
	expect(retried.status).toBe("queued")
	expect(retried.retryReason).toContain("Corrected")
})

test("opening a source trace records a source_trace_open audit event", async ({ page }) => {
	const genRes = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "sales",
			sourceRecordId: "SI-E2E-TRACE",
			description: "E2E source trace",
			lines: BALANCED,
		},
		failOnStatusCode: false,
	})
	expect(genRes.ok()).toBeTruthy()
	const batch = unwrap<{ id: number }>(await genRes.json())

	const traceRes = await page.request.post(
		`${API}/accounting-engine/batches/${batch.id}/trace`,
		{ data: { id: batch.id }, failOnStatusCode: false }
	)
	expect(traceRes.ok()).toBeTruthy()
	const detail = unwrap<{ auditTrail: Array<{ action: string }> }>(await traceRes.json())
	expect(detail.auditTrail.some(event => event.action === "source_trace_open")).toBe(true)
})

test("posting a balanced batch creates a traceable journal entry; unbalanced is blocked", async ({
	page,
}) => {
	// Ensure a batch exists for the source (tolerate a prior run that already posted
	// it — the duplicate-posted guard would then reject regeneration).
	await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "sales",
			sourceRecordId: "SI-E2E-POST",
			description: "E2E post source",
			lines: BALANCED,
		},
		failOnStatusCode: false,
	})
	const listRes = await page.request.get(`${API}/accounting-engine/batches`)
	const all = unwrap<Array<{ id: number; sourceModule: string; sourceRecordId: string; status: string }>>(
		await listRes.json()
	)
	const batch = all.find(
		b => b.sourceModule === "sales" && b.sourceRecordId === "SI-E2E-POST"
	)
	expect(batch, "a batch should exist for the post source").toBeTruthy()

	if (batch!.status === "queued" || batch!.status === "reviewed") {
		const post = await page.request.post(`${API}/accounting-engine/batches/${batch!.id}/post`, {
			data: { id: batch!.id },
			failOnStatusCode: false,
		})
		expect(post.ok()).toBeTruthy()
	}

	const after = unwrap<{ status: string; journalEntryId: number | null }>(
		await (await page.request.get(`${API}/accounting-engine/batches/${batch!.id}`)).json()
	)
	expect(after.status).toBe("posted")
	expect(after.journalEntryId).toBeGreaterThan(0)

	// Unbalanced → exception → posting is blocked.
	const badGen = await page.request.post(`${API}/accounting-engine/batches`, {
		data: {
			sourceModule: "refunds",
			sourceRecordId: "RF-E2E-UNBALANCED",
			description: "E2E unbalanced",
			lines: [
				{ accountCode: "1010", debit: "100.00", credit: "0.00" },
				{ accountCode: "4030", debit: "0.00", credit: "80.00" },
			],
		},
		failOnStatusCode: false,
	})
	const badBatch = unwrap<{ id: number }>(await badGen.json())
	const badPost = await page.request.post(
		`${API}/accounting-engine/batches/${badBatch.id}/post`,
		{ data: { id: badBatch.id }, failOnStatusCode: false }
	)
	expect(badPost.ok()).toBe(false)
})

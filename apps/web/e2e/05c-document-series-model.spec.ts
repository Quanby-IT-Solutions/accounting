import { expect, test, type Page } from "@playwright/test"

// Module 05c – Document Series Model
// Route: /api/setup/document-series
// Stories: QBY-SETUP-SERIES-001, QBY-SETUP-SERIES-002, QBY-SETUP-SERIES-003
// Regulatory: BIR RMC 77-2024, BIR Form 1906 Oct-2025
//
// Tests the document_series DB table and API endpoint. This is a data-model
// ticket — there is no setup UI page yet. All tests exercise the API directly
// after authenticating as Super Administrator.

const SERIES_API = "/api/setup/document-series"
const RESOLVE_API = "/api/setup/document-series/resolve"
const TERMINALS_API = "/api/v1/pos-terminals"

type DocumentSeries = {
	id: number
	companyId: string
	branchId: number | null
	terminalId: number | null
	documentType: string
	documentTitle: string | null
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
	atpNo: string | null
	ptuNo: string | null
	dateIssued: string | null
	isVat: boolean
	isPrimary: boolean
	status: string
	isActive: boolean
	notes: string | null
	createdAt: string
	updatedAt: string
}

type SeriesListResponse = { series: DocumentSeries[] }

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

async function getJson<T>(page: Page, path: string): Promise<T> {
	const response = await page.request.get(path)
	return response.json() as Promise<T>
}

// ── All tests use login-only beforeEach (no heavy page navigation) ────────────

test.describe("document series API", () => {
	test.describe.configure({ retries: 2 })

	test.beforeEach(async ({ page }) => {
		await loginAsSuperAdministrator(page)
	})

	// ── GET: response shape ───────────────────────────────────────────────────

	test("GET returns an object with a series array", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		expect(Array.isArray(body.series)).toBe(true)
	})

	test("GET series array is non-empty after seed", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		expect(body.series.length).toBeGreaterThan(0)
	})

	test("GET each series has required shape fields", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const s = body.series[0]

		expect(typeof s.id).toBe("number")
		expect(typeof s.companyId).toBe("string")
		expect(typeof s.documentType).toBe("string")
		expect(typeof s.prefix).toBe("string")
		expect(typeof s.startNo).toBe("number")
		expect(typeof s.nextNo).toBe("number")
		expect(typeof s.endNo).toBe("number")
		expect(typeof s.isVat).toBe("boolean")
		expect(typeof s.isPrimary).toBe("boolean")
		expect(typeof s.status).toBe("string")
		expect(typeof s.isActive).toBe("boolean")
	})

	// ── GET: seeded data correctness ──────────────────────────────────────────

	test("seeded series include at least one sales_invoice type", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const found = body.series.some(s => s.documentType === "sales_invoice")
		expect(found).toBe(true)
	})

	test("seeded series include at least one payment_receipt type", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const found = body.series.some(s => s.documentType === "payment_receipt")
		expect(found).toBe(true)
	})

	test("sales_invoice series are marked isPrimary = true", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const invoices = body.series.filter(s => s.documentType === "sales_invoice")
		expect(invoices.length).toBeGreaterThan(0)
		invoices.forEach(s => expect(s.isPrimary).toBe(true))
	})

	test("payment_receipt series are marked isPrimary = false", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const receipts = body.series.filter(s => s.documentType === "payment_receipt")
		expect(receipts.length).toBeGreaterThan(0)
		receipts.forEach(s => expect(s.isPrimary).toBe(false))
	})

	test("all active seeded series have valid number ranges (start <= next <= end)", async ({
		page,
	}) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const active = body.series.filter(s => s.isActive)
		expect(active.length).toBeGreaterThan(0)
		active.forEach(s => {
			expect(s.startNo).toBeLessThanOrEqual(s.nextNo)
			expect(s.nextNo).toBeLessThanOrEqual(s.endNo)
		})
	})

	test("seeded series from migration have terminal references", async ({ page }) => {
		// Company-level series (no terminalId) are also valid; this checks that
		// the migration backfill produced terminal-bound series.
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const withTerminal = body.series.filter(s => s.terminalId !== null)
		expect(withTerminal.length).toBeGreaterThan(0)
		withTerminal.forEach(s => expect(typeof s.terminalId).toBe("number"))
	})

	test("seeded series status is active", async ({ page }) => {
		const body = await getJson<SeriesListResponse>(page, SERIES_API)
		const active = body.series.filter(s => s.isActive)
		active.forEach(s => expect(s.status).toBe("active"))
	})

	// ── POST: field validation ────────────────────────────────────────────────

	test("POST without prefix returns 400", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: { documentType: "service_invoice", endNo: 999 },
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/prefix/i)
	})

	test("POST without end_no returns 400", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: { documentType: "service_invoice", prefix: "SV-HO" },
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/end_no/i)
	})

	test("POST without document_type returns 400", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: { prefix: "SV-HO", endNo: 999 },
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/document_type/i)
	})

	test("POST with start_no > end_no returns 400", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: {
				documentType: "service_invoice",
				prefix: "SV-HO",
				startNo: 1000,
				endNo: 1,
			},
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/range/i)
	})

	test("POST with next_no > end_no returns 400", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: {
				documentType: "service_invoice",
				prefix: "SV-HO",
				startNo: 1,
				nextNo: 500,
				endNo: 100,
			},
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/range/i)
	})

	// ── POST: ATP/PTU requirement for primary terminal-bound series ───────────

	test("POST primary terminal series without atp_no and ptu_no returns 400", async ({
		page,
	}) => {
		// Fetch a real terminal ID from the seeded data.
		const terminalsBody = (await getJson(page, TERMINALS_API)) as {
			records: { id?: unknown; [k: string]: unknown }[]
		}
		const terminal = terminalsBody.records.find(r => r["status"] === "Active")
		expect(terminal).toBeDefined()
		const terminalId = Number(terminal!["id"])

		const response = await page.request.post(SERIES_API, {
			data: {
				terminalId,
				documentType: "billing_invoice",
				prefix: "BI-TEST",
				startNo: 1,
				nextNo: 1,
				endNo: 100,
				isPrimary: true,
				// atpNo and ptuNo intentionally omitted
			},
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/atp_no|ptu_no/i)
	})

	// ── POST: duplicate active series returns 409 ─────────────────────────────

	test("POST a second active sales_invoice series for the same terminal returns 409", async ({
		page,
	}) => {
		// The seeded terminals already have an active sales_invoice series.
		// Attempting to create a second one must hit the partial unique index.
		const terminalsBody = (await getJson(page, TERMINALS_API)) as {
			records: { id?: unknown; [k: string]: unknown }[]
		}
		const terminal = terminalsBody.records.find(r => r["status"] === "Active")
		expect(terminal).toBeDefined()
		const terminalId = Number(terminal!["id"])

		const response = await page.request.post(SERIES_API, {
			data: {
				terminalId,
				documentType: "sales_invoice",
				prefix: "DUP-TEST",
				startNo: 1,
				nextNo: 1,
				endNo: 500,
				atpNo: "ATP-TEST-001",
				ptuNo: "PTU-TEST-001",
				isPrimary: true,
			},
		})
		expect(response.status()).toBe(409)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/already exists/i)
	})

	// ── POST: successful creation ─────────────────────────────────────────────

	test("POST creates a company-level service_invoice series (no terminal)", async ({ page }) => {
		const response = await page.request.post(SERIES_API, {
			data: {
				documentType: "service_invoice",
				documentTitle: "Service Invoice",
				prefix: "SVC-TEST",
				startNo: 1,
				nextNo: 1,
				endNo: 500,
				isVat: true,
				isPrimary: true,
			},
		})
		// 201 Created or 409 if already exists from a previous run
		expect([201, 409]).toContain(response.status())

		if (response.status() === 201) {
			const body = (await response.json()) as { series: DocumentSeries }
			expect(body.series.documentType).toBe("service_invoice")
			expect(body.series.prefix).toBe("SVC-TEST")
			expect(body.series.startNo).toBe(1)
			expect(body.series.endNo).toBe(500)
			expect(body.series.isActive).toBe(true)
			expect(body.series.status).toBe("active")
		}
	})

	// ── PATCH: next_no update and consumed-floor protection ───────────────────

	test("PATCH advances next_no within range", async ({ page }) => {
		// Create a throw-away company-level series to mutate.
		const createRes = await page.request.post(SERIES_API, {
			data: {
				documentType: "invoice",
				prefix: "PATCH-ADV",
				startNo: 1,
				nextNo: 1,
				endNo: 1000,
			},
		})
		// Accept 201 (new) or 409 (already exists from prior run — fetch it instead).
		let seriesId: number
		if (createRes.status() === 201) {
			const body = (await createRes.json()) as { series: DocumentSeries }
			seriesId = body.series.id
		} else {
			const listBody = await getJson<SeriesListResponse>(page, SERIES_API)
			const found = listBody.series.find(s => s.prefix === "PATCH-ADV")
			expect(found).toBeDefined()
			seriesId = found!.id
		}

		const patchRes = await page.request.patch(SERIES_API, {
			data: { id: seriesId, nextNo: 10 },
		})
		expect(patchRes.status()).toBe(200)
		const patchBody = (await patchRes.json()) as { series: DocumentSeries }
		expect(patchBody.series.nextNo).toBeGreaterThanOrEqual(10)
		expect(patchBody.series.status).toBe("active")
		expect(patchBody.series.isActive).toBe(true)
	})

	test("PATCH lowering next_no below current value returns 400", async ({ page }) => {
		// Use the same PATCH-ADV series (next_no should be 10 from previous test, or whatever it is).
		const listBody = await getJson<SeriesListResponse>(page, SERIES_API)
		const series = listBody.series.find(s => s.prefix === "PATCH-ADV")
		expect(series).toBeDefined()

		// next_no - 1 is below the consumed floor.
		const response = await page.request.patch(SERIES_API, {
			data: { id: series!.id, nextNo: series!.nextNo - 1 },
		})
		expect(response.status()).toBe(400)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/consumed/i)
	})

	test("PATCH next_no past end_no auto-marks status as exhausted", async ({ page }) => {
		// Create a short series to exhaust.
		const createRes = await page.request.post(SERIES_API, {
			data: {
				documentType: "invoice",
				prefix: "PATCH-EXHST",
				startNo: 1,
				nextNo: 1,
				endNo: 5,
			},
		})
		let seriesId: number
		if (createRes.status() === 201) {
			const body = (await createRes.json()) as { series: DocumentSeries }
			seriesId = body.series.id
		} else {
			const listBody = await getJson<SeriesListResponse>(page, SERIES_API)
			const found = listBody.series.find(s => s.prefix === "PATCH-EXHST")
			expect(found).toBeDefined()
			seriesId = found!.id
		}

		// Advance next_no past end_no.
		const patchRes = await page.request.patch(SERIES_API, {
			data: { id: seriesId, nextNo: 6 },
		})
		expect(patchRes.status()).toBe(200)
		const patchBody = (await patchRes.json()) as { series: DocumentSeries }
		expect(patchBody.series.status).toBe("exhausted")
		expect(patchBody.series.isActive).toBe(false)
	})

	test("PATCH without id returns 400", async ({ page }) => {
		const response = await page.request.patch(SERIES_API, {
			data: { nextNo: 5 },
		})
		expect(response.status()).toBe(400)
	})

	test("PATCH with unknown id returns 404", async ({ page }) => {
		const response = await page.request.patch(SERIES_API, {
			data: { id: 999999999, nextNo: 5 },
		})
		expect(response.status()).toBe(404)
	})

	// ── DELETE: consumed-number protection ────────────────────────────────────

	test("DELETE a series with no consumed numbers succeeds", async ({ page }) => {
		// Create a fresh, never-used series.
		const prefix = `DEL-FRESH-${String(Date.now()).slice(-6)}`
		const createRes = await page.request.post(SERIES_API, {
			data: {
				documentType: "invoice",
				prefix,
				startNo: 1,
				nextNo: 1,
				endNo: 10,
			},
		})
		// This should always be 201 due to unique prefix.
		expect(createRes.status()).toBe(201)
		const body = (await createRes.json()) as { series: DocumentSeries }

		const deleteRes = await page.request.delete(`${SERIES_API}?id=${body.series.id}`)
		expect(deleteRes.status()).toBe(200)
		const deleteBody = (await deleteRes.json()) as { message: string }
		expect(deleteBody.message).toMatch(/deleted/i)
	})

	test("DELETE a series with consumed numbers returns 409", async ({ page }) => {
		// Use the PATCH-ADV series which had next_no advanced to 10 in earlier tests.
		const listBody = await getJson<SeriesListResponse>(page, SERIES_API)
		const series = listBody.series.find(
			s => s.prefix === "PATCH-ADV" && s.nextNo > s.startNo
		)
		expect(series).toBeDefined()

		const response = await page.request.delete(`${SERIES_API}?id=${series!.id}`)
		expect(response.status()).toBe(409)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/consumed/i)
	})

	test("DELETE without id query param returns 400", async ({ page }) => {
		const response = await page.request.delete(SERIES_API)
		expect(response.status()).toBe(400)
	})

	test("DELETE with unknown id returns 404", async ({ page }) => {
		const response = await page.request.delete(`${SERIES_API}?id=999999999`)
		expect(response.status()).toBe(404)
	})

	// ── Resolve: active sales posting resolves primary series ─────────────────

	test("GET /resolve returns primary active series for a seeded terminal", async ({ page }) => {
		// Fetch a terminal ID that has an active sales_invoice series.
		const terminalsBody = (await getJson(page, TERMINALS_API)) as {
			records: { id?: unknown; [k: string]: unknown }[]
		}
		const terminal = terminalsBody.records.find(r => r["status"] === "Active")
		expect(terminal).toBeDefined()
		const terminalId = terminal!["id"]

		const response = await page.request.get(
			`${RESOLVE_API}?terminalId=${terminalId}&documentType=sales_invoice`
		)
		expect(response.status()).toBe(200)
		const body = (await response.json()) as { series: DocumentSeries }
		expect(body.series.documentType).toBe("sales_invoice")
		expect(body.series.isPrimary).toBe(true)
		expect(body.series.isActive).toBe(true)
		expect(body.series.nextNo).toBeLessThanOrEqual(body.series.endNo)
	})

	test("GET /resolve returns 404 for a terminal with no active series for that type", async ({
		page,
	}) => {
		// billing_invoice is not seeded — should return 404.
		const terminalsBody = (await getJson(page, TERMINALS_API)) as {
			records: { id?: unknown; [k: string]: unknown }[]
		}
		const terminal = terminalsBody.records.find(r => r["status"] === "Active")
		expect(terminal).toBeDefined()
		const terminalId = terminal!["id"]

		const response = await page.request.get(
			`${RESOLVE_API}?terminalId=${terminalId}&documentType=billing_invoice`
		)
		expect(response.status()).toBe(404)
	})

	test("GET /resolve returns 409 for an exhausted series", async ({ page }) => {
		// PATCH-EXHST was exhausted in earlier tests (next_no=6 > end_no=5).
		// But PATCH-EXHST has no terminalId — the resolve endpoint requires terminalId.
		// Instead, create a terminal-bound short series and exhaust it.
		// (Use payment_receipt type since billing_invoice was used above and is not seeded.)
		const terminalsBody = (await getJson(page, TERMINALS_API)) as {
			records: { id?: unknown; [k: string]: unknown }[]
		}
		// Find a For Review terminal (not Active) to avoid unique index conflict with seeded data.
		const terminal = terminalsBody.records.find(r => r["status"] === "For Review")
		expect(terminal).toBeDefined()
		const terminalId = Number(terminal!["id"])

		// Create or find an invoice-type series for this terminal (no ATP/PTU needed since isPrimary=false scenario
		// but we need isPrimary=true for resolve to find it — use billing_invoice which isn't seeded).
		const createRes = await page.request.post(SERIES_API, {
			data: {
				terminalId,
				documentType: "billing_invoice",
				prefix: "BI-EXHST",
				startNo: 1,
				nextNo: 1,
				endNo: 2,
				isPrimary: true,
				atpNo: "ATP-EXHST-001",
				ptuNo: "PTU-EXHST-001",
			},
		})
		// 201 if new, 409 if already created in a prior run.
		let seriesId: number
		if (createRes.status() === 201) {
			const body = (await createRes.json()) as { series: DocumentSeries }
			seriesId = body.series.id
		} else {
			const listBody = await getJson<SeriesListResponse>(page, SERIES_API)
			const found = listBody.series.find(
				s => s.prefix === "BI-EXHST" && s.terminalId === terminalId
			)
			expect(found).toBeDefined()
			seriesId = found!.id
		}

		// Exhaust it.
		await page.request.patch(SERIES_API, {
			data: { id: seriesId, nextNo: 3 },
		})

		const response = await page.request.get(
			`${RESOLVE_API}?terminalId=${terminalId}&documentType=billing_invoice`
		)
		expect(response.status()).toBe(409)
		const body = (await response.json()) as { message: string }
		expect(body.message).toMatch(/exhausted/i)
	})

	test("GET /resolve without terminalId returns 400", async ({ page }) => {
		const response = await page.request.get(`${RESOLVE_API}?documentType=sales_invoice`)
		expect(response.status()).toBe(400)
	})

	test("GET /resolve without documentType returns 400", async ({ page }) => {
		const response = await page.request.get(`${RESOLVE_API}?terminalId=1`)
		expect(response.status()).toBe(400)
	})
})

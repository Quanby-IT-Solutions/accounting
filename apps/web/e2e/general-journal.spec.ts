import { expect, test, type Page } from "@playwright/test"

test.describe.configure({ retries: 2 })

const API = "/api/v1"

async function loginAsSuperAdministrator(page: Page) {
	let lastError: unknown
	for (let attempt = 0; attempt < 4; attempt++) {
		try {
			await page.goto("/login")
			await page.getByRole("button", { name: "Open demo accounts" }).click()
			await page
				.getByRole("dialog")
				.getByRole("button", { name: /Complete demo/i })
				.click()
			await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
			await page.waitForLoadState("domcontentloaded").catch(() => undefined)
			return
		} catch (error) {
			lastError = error
			await page.waitForTimeout(1_000)
		}
	}
	throw lastError
}

async function gotoGeneralJournal(page: Page) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			await page.goto("/accounting/general-journal", { waitUntil: "domcontentloaded" })
			break
		} catch (error) {
			if (attempt === 2) throw error
			await page.waitForTimeout(500)
		}
	}
	await expect(page.getByRole("heading", { name: "General Journal" })).toBeVisible({
		timeout: 45_000,
	})
}

function unwrap<T>(body: unknown): T {
	if (body && typeof body === "object" && "data" in body) {
		return (body as { data: T }).data
	}
	return body as T
}

async function getJson<T>(page: Page, path: string): Promise<T> {
	const res = await page.request.get(`${API}${path}`)
	expect(res.ok()).toBeTruthy()
	return unwrap<T>(await res.json())
}

type Period = { id: number; status: string }
type Account = { id: number; accountCode: string }

async function ids(page: Page) {
	const periods = await getJson<Period[]>(page, "/general-ledger/periods")
	const accounts = await getJson<Account[]>(page, "/general-ledger/chart-accounts")
	const openPeriod = periods.find(p => p.status !== "Closed")
	const closedPeriod = periods.find(p => p.status === "Closed")
	expect(openPeriod, "an open period should be seeded").toBeTruthy()
	expect(accounts.length).toBeGreaterThanOrEqual(2)
	return {
		openPeriodId: openPeriod!.id,
		closedPeriodId: closedPeriod?.id ?? null,
		a1: accounts[0]!.id,
		a2: accounts[1]!.id,
	}
}

function balancedLines(a1: number, a2: number) {
	return [
		{ accountId: a1, debitAmount: "100.00", creditAmount: "0.00" },
		{ accountId: a2, debitAmount: "0.00", creditAmount: "100.00" },
	]
}

async function createEntry(page: Page, periodId: number, lines: unknown[]) {
	return page.request.post(`${API}/general-ledger/journal-entries`, {
		data: { entryDate: "2026-05-15", description: "E2E journal", periodId, lines },
		failOnStatusCode: false,
	})
}

test.beforeEach(async ({ page }) => {
	page.on("dialog", dialog => dialog.accept().catch(() => undefined))
	await loginAsSuperAdministrator(page)
})

// ── UI ──────────────────────────────────────────────────────────────────────

test("direct route load shows the journal workspace and seeded entries", async ({ page }) => {
	await gotoGeneralJournal(page)
	await expect(page.getByText("You do not have access", { exact: false })).toHaveCount(0)
	await expect(page.getByRole("button", { name: /^Posted \(/ })).toBeVisible({ timeout: 30_000 })
	await expect(page.getByRole("button", { name: /^Reversed \(/ })).toBeVisible()
	// Manual-only-for-Super-Administrator: the create action is available when logged in as one.
	await expect(page.getByRole("button", { name: "New Journal" })).toBeVisible()
	await page
		.getByPlaceholder("Search by reference, period, description, or source…")
		.fill("JE-BOOK-0001")
	await expect(page.getByText("JE-BOOK-0001", { exact: false }).first()).toBeVisible({
		timeout: 20_000,
	})
})

test("journal register exposes the workbook-aligned fields", async ({ page }) => {
	await gotoGeneralJournal(page)
	for (const heading of [
		"GL DATE",
		"BRIEF DESCRIPTION / EXPLANATION",
		"REFERENCE",
		"ACCOUNT TITLE",
		"DEBIT",
		"CREDIT",
	]) {
		await expect(page.locator("thead th").filter({ hasText: heading })).toHaveCount(1)
	}
})

test("generated filter and manual/generated tagging are present", async ({ page }) => {
	await gotoGeneralJournal(page)
	await expect(page.getByRole("button", { name: "Generated (engine)" })).toBeVisible()
	// Seed includes a generated (engine) entry tagged in the table.
	await expect(page.getByText("generated").first()).toBeVisible({ timeout: 20_000 })
})

test("new-journal dialog exposes date, period, and balanced lines", async ({ page }) => {
	await gotoGeneralJournal(page)
	await page.getByRole("button", { name: "New Journal" }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	await expect(dialog.getByText("GL Date")).toBeVisible()
	await expect(dialog.getByText("Brief Description / Explanation")).toBeVisible()
	await expect(dialog.getByText("Period", { exact: true })).toBeVisible()
	await expect(dialog.getByText("Account Title", { exact: true })).toBeVisible()
	await expect(dialog.getByRole("button", { name: "Add Line" })).toBeVisible()
	await expect(dialog.getByRole("button", { name: "Create Journal" })).toBeVisible()
})

// ── API: posting / balance / reversal / closed-period / review ───────────────

test("unbalanced and both-sided lines are rejected", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)

	const unbalanced = await createEntry(page, openPeriodId, [
		{ accountId: a1, debitAmount: "100.00", creditAmount: "0.00" },
		{ accountId: a2, debitAmount: "0.00", creditAmount: "90.00" },
	])
	expect(unbalanced.ok()).toBe(false)

	const bothSided = await createEntry(page, openPeriodId, [
		{ accountId: a1, debitAmount: "100.00", creditAmount: "100.00" },
		{ accountId: a2, debitAmount: "0.00", creditAmount: "100.00" },
	])
	expect(bothSided.ok()).toBe(false)
})

test("a balanced draft can be posted", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await createEntry(page, openPeriodId, balancedLines(a1, a2))
	expect(created.ok()).toBeTruthy()
	const entry = unwrap<{ id: number; status: string }>(await created.json())
	expect(entry.status).toBe("Draft")

	const posted = await page.request.post(`${API}/general-ledger/journal-entries/${entry.id}/post`, {
		data: { id: entry.id },
		failOnStatusCode: false,
	})
	expect(posted.ok()).toBeTruthy()
	expect(unwrap<{ status: string }>(await posted.json()).status).toBe("Posted")
})

test("a draft can be submitted for review", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await createEntry(page, openPeriodId, balancedLines(a1, a2))
	const entry = unwrap<{ id: number }>(await created.json())
	const reviewed = await page.request.post(
		`${API}/general-ledger/journal-entries/${entry.id}/review`,
		{ data: { id: entry.id }, failOnStatusCode: false }
	)
	expect(reviewed.ok()).toBeTruthy()
	expect(unwrap<{ status: string }>(await reviewed.json()).status).toBe("For Review")
})

test("a posted entry cannot be edited", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await createEntry(page, openPeriodId, balancedLines(a1, a2))
	const entry = unwrap<{ id: number }>(await created.json())
	await page.request.post(`${API}/general-ledger/journal-entries/${entry.id}/post`, {
		data: { id: entry.id },
		failOnStatusCode: false,
	})
	const edit = await page.request.patch(`${API}/general-ledger/journal-entries/${entry.id}`, {
		data: {
			id: entry.id,
			entryDate: "2026-05-16",
			description: "Edited after posting",
			periodId: openPeriodId,
			lines: balancedLines(a1, a2),
		},
		failOnStatusCode: false,
	})
	expect(edit.ok()).toBe(false)
})

test("reversing a posted entry creates a linked reversal and marks the original reversed", async ({
	page,
}) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await createEntry(page, openPeriodId, balancedLines(a1, a2))
	const entry = unwrap<{ id: number }>(await created.json())
	await page.request.post(`${API}/general-ledger/journal-entries/${entry.id}/post`, {
		data: { id: entry.id },
		failOnStatusCode: false,
	})

	const reversed = await page.request.post(
		`${API}/general-ledger/journal-entries/${entry.id}/reverse`,
		{ data: { id: entry.id, reason: "E2E reversal" }, failOnStatusCode: false }
	)
	expect(reversed.ok()).toBeTruthy()
	const reversal = unwrap<{ reversedEntryId: number | null; status: string }>(await reversed.json())
	expect(reversal.reversedEntryId).toBe(entry.id)
	expect(reversal.status).toBe("Posted")

	// The original is now Reversed.
	const all = await getJson<Array<{ id: number; status: string }>>(
		page,
		"/general-ledger/journal-entries"
	)
	expect(all.find(e => e.id === entry.id)?.status).toBe("Reversed")
})

test("posting in a closed period is blocked", async ({ page }) => {
	const { closedPeriodId, a1, a2 } = await ids(page)
	test.skip(!closedPeriodId, "no closed period seeded")
	const created = await createEntry(page, closedPeriodId!, balancedLines(a1, a2))
	expect(created.ok()).toBeTruthy()
	const entry = unwrap<{ id: number }>(await created.json())
	const posted = await page.request.post(`${API}/general-ledger/journal-entries/${entry.id}/post`, {
		data: { id: entry.id },
		failOnStatusCode: false,
	})
	expect(posted.ok()).toBe(false)
})

test("a draft can be edited and carries entry-level notes", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await page.request.post(`${API}/general-ledger/journal-entries`, {
		data: {
			entryDate: "2026-05-15",
			description: "E2E notes entry",
			periodId: openPeriodId,
			notes: "original note",
			lines: balancedLines(a1, a2),
		},
		failOnStatusCode: false,
	})
	expect(created.ok()).toBeTruthy()
	const entry = unwrap<{ id: number; notes: string | null }>(await created.json())
	expect(entry.notes).toBe("original note")

	const edited = await page.request.patch(`${API}/general-ledger/journal-entries/${entry.id}`, {
		data: {
			id: entry.id,
			entryDate: "2026-05-16",
			description: "E2E edited description",
			periodId: openPeriodId,
			notes: "updated note",
			lines: balancedLines(a1, a2),
		},
		failOnStatusCode: false,
	})
	expect(edited.ok()).toBeTruthy()
	const after = unwrap<{ description: string; notes: string | null }>(await edited.json())
	expect(after.description).toBe("E2E edited description")
	expect(after.notes).toBe("updated note")
})

test("editing a draft opens a prefilled edit form", async ({ page }) => {
	const { openPeriodId, a1, a2 } = await ids(page)
	const created = await createEntry(page, openPeriodId, balancedLines(a1, a2))
	expect(created.ok()).toBeTruthy()
	await gotoGeneralJournal(page)
	await page.getByRole("button", { name: /^Draft \(/ }).click()
	const row = page.locator("tbody tr").first()
	await expect(row).toBeVisible({ timeout: 20_000 })
	await row.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "View", exact: true }).click()
	const detail = page.getByRole("dialog")
	await expect(detail).toBeVisible()
	const editBtn = detail.getByRole("button", { name: "Edit", exact: true })
	await expect(editBtn).toBeVisible({ timeout: 10_000 })
	await editBtn.click()
	await expect(page.getByRole("dialog").getByText("Edit Journal Entry")).toBeVisible()
	await expect(page.getByRole("dialog").getByRole("button", { name: "Save Changes" })).toBeVisible()
})

// Note: L15 (manual journals restricted to Super Administrator) is enforced
// server-side in the create handler via the session role. The negative path
// (a non-super user being rejected) is not exercised here because the seed only
// provisions a Super Administrator account.

import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"

import { CreateSalesInvoiceSchema } from "../../../packages/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import type { OfflineContext } from "../features/offline/lib/types"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(120_000)

// All writes to the replay endpoint are intercepted. These tests create browser-local
// drafts only; they never create financial records or seed the database.
test.beforeEach(async ({ page }) => {
	await page.route("**/api/v1/offline/sync", route =>
		route.fulfill({ status: 503, json: { message: "Test replay has not been configured." } })
	)
})

async function prepareDevice(page: Page) {
	await loginToBirWorkspace(page)
	await page.goto("/accounting/products-services", { waitUntil: "domcontentloaded" })
	await expect(
		page.getByRole("heading", { name: "Products and Services", exact: true })
	).toBeVisible()
	await page.getByRole("button", { name: "Connection and offline mode", exact: true }).click()
	await expect(
		page.getByText("Offline workspace ready on this device.", { exact: true })
	).toBeVisible({ timeout: 60_000 })
	await page.keyboard.press("Escape")
	await expect
		.poll(
			async () =>
				page.evaluate(async () => {
					const snapshots = await window.qacctgOffline?.listSnapshots()
					return snapshots?.some(snapshot => snapshot.label === "Products and Services") ?? false
				}),
			{ timeout: 60_000 }
		)
		.toBe(true)
	await expect
		.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
			timeout: 15_000,
		})
		.toBe(true)
}

async function openOfflineWorkspace(page: Page) {
	await page.goto("/offline", { waitUntil: "domcontentloaded" })
	await expect(page.getByRole("heading", { name: "Offline workspace", exact: true })).toBeVisible()
	await expect(page.locator("#workspace-owner")).toContainText("Saved workspace for")
	await expect(page.locator("#draft-kind")).toBeEnabled()
}

async function verifyPreparedSources(page: Page) {
	const prepared = await page.evaluate(async () => {
		const runtime = window.qacctgOffline!
		const state = await runtime.getState()
		const snapshots = await runtime.listSnapshots()
		return {
			ready: state.ready,
			error: state.error,
			snapshotCount: snapshots.length,
			birFormCount: snapshots.filter(
				snapshot => /^BIR /.test(snapshot.label) && snapshot.url.startsWith("/api/v1/bir-forms?")
			).length,
			labels: snapshots.map(snapshot => snapshot.label),
		}
	})
	expect(prepared.error, JSON.stringify(prepared)).toBeNull()
	expect(prepared.ready).toBe(true)
	expect(prepared.snapshotCount, JSON.stringify(prepared.labels)).toBeGreaterThanOrEqual(33)
	expect(prepared.birFormCount).toBe(21)
	return prepared
}

async function createSchedule(page: Page, title = "Offline continuity check") {
	await page.getByRole("combobox", { name: "Draft type", exact: true }).selectOption("schedule")
	await page.getByLabel("Schedule type", { exact: true }).fill(title)
	await page.getByLabel("Period", { exact: true }).fill("October 2026")
	await page.getByLabel("Owner", { exact: true }).fill("Offline Test Reviewer")
	await page.getByLabel("Due date", { exact: true }).last().fill("2026-10-31")
	await page.getByRole("button", { name: "Save on this device", exact: true }).click()
	await expect(page.locator("#queue-content article").filter({ hasText: title })).toBeVisible()
	await expect(page.locator("#queue-summary")).toContainText("1 pending")
}

test("real service worker loads the cached public shell through the header, offline reload, and protected-page navigation", async ({
	page,
	context,
}, testInfo) => {
	await page.emulateMedia({ colorScheme: "light" })
	await page.addInitScript(() => localStorage.setItem("theme", "light"))
	await prepareDevice(page)
	const prepared = await verifyPreparedSources(page)
	await testInfo.attach("prepared-offline-sources.json", {
		body: JSON.stringify(prepared, null, 2),
		contentType: "application/json",
	})
	try {
		await context.setOffline(true)
		await page.getByRole("button", { name: "Connection and offline mode", exact: true }).click()
		await page.getByRole("link", { name: "Open offline workspace", exact: true }).click()
		await expect(page).toHaveURL(/\/offline$/)
		await expect(
			page.getByRole("heading", { name: "Offline workspace", exact: true })
		).toBeVisible()
		await expect(page.locator("#connection-status")).toHaveText("Offline")
		const response = await page.reload({ waitUntil: "domcontentloaded" })
		expect(response?.headers()["x-qacctg-offline-shell"]).toBe("1")
		await expect(
			page.getByRole("heading", { name: "Offline workspace", exact: true })
		).toBeVisible()
		await page
			.getByRole("combobox", { name: "Saved records view", exact: true })
			.selectOption({ label: "Products and Services" })
		await expect(
			page.locator('[aria-label="Saved records table"] table tbody tr').first()
		).toBeVisible()
		await expect(page.locator("#snapshot-time")).toContainText("Read-only copy")
		await page.screenshot({
			path: testInfo.outputPath("offline-workspace-light-desktop.png"),
			fullPage: true,
		})
		await page.goto("/accounting/customers", { waitUntil: "domcontentloaded" })
		await expect(
			page.getByRole("heading", { name: "Offline workspace", exact: true })
		).toBeVisible()
		await expect(page.locator('[data-slot="sidebar-inset"]')).toHaveCount(0)
		const cachesOnDevice = await page.evaluate(async () => {
			const names = (await caches.keys()).filter(name => name.startsWith("qacctg-public-offline-"))
			return Promise.all(
				names.map(async name => {
					const cache = await caches.open(name)
					return { name, paths: (await cache.keys()).map(request => new URL(request.url).pathname) }
				})
			)
		})
		expect(cachesOnDevice.length).toBeGreaterThan(0)
		for (const cache of cachesOnDevice) expect(cache.paths).toEqual(["/offline"])
	} finally {
		await context.setOffline(false)
	}
})

test("local schedule survives reload and a lost acknowledgement retries the same mutation without duplicates", async ({
	page,
	context,
}) => {
	await prepareDevice(page)
	await openOfflineWorkspace(page)
	let attempts = 0
	const receipts = new Map<
		string,
		{ mutationId: string; recordId: string; referenceNo: string; syncedAt: string }
	>()
	await page.route("**/api/v1/offline/sync", async route => {
		attempts++
		const body = route.request().postDataJSON() as {
			mutationId: string
			kind: string
			payload: Record<string, unknown>
		}
		expect(body.kind).toBe("schedule")
		expect(body.payload.status).toBe("Draft")
		receipts.set(
			body.mutationId,
			receipts.get(body.mutationId) ?? {
				mutationId: body.mutationId,
				recordId: "test-schedule-record",
				referenceNo: "SCH-OFFLINE-TEST-0001",
				syncedAt: "2026-10-17T04:00:00.000Z",
			}
		)
		if (attempts === 1) await route.abort("failed")
		else await route.fulfill({ json: receipts.get(body.mutationId) })
	})
	try {
		await context.setOffline(true)
		await createSchedule(page)
		const originalId = await page.evaluate(
			async () => (await window.qacctgOffline!.listMutations())[0]!.id
		)
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(page.locator("#queue-summary")).toHaveText("1 pending")
		expect(
			await page.evaluate(async () => (await window.qacctgOffline!.listMutations())[0]!.id)
		).toBe(originalId)
		await context.setOffline(false)
		await expect.poll(() => attempts).toBe(1)
		await expect(page.locator("#workspace-error")).toContainText("Connection interrupted")
		await page.getByRole("button", { name: "Sync now", exact: true }).click()
		await expect(page.locator("#queue-content article")).toContainText("Synced")
		await expect(page.locator("#queue-content article")).toContainText("SCH-OFFLINE-TEST-0001")
		await expect(page.locator("#queue-summary")).toHaveText("0 pending")
		expect(attempts).toBe(2)
		expect([...receipts.keys()]).toEqual([originalId])
		await page.evaluate(async () => {
			await window.qacctgOffline!.sync()
			await window.qacctgOffline!.sync()
		})
		expect(attempts).toBe(2)
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(page.locator("#queue-content article")).toContainText("Synced")
		expect(
			await page.evaluate(async () => (await window.qacctgOffline!.listMutations()).length)
		).toBe(1)
	} finally {
		await context.setOffline(false)
	}
})

test("server validation errors keep the draft exportable until its removal is confirmed", async ({
	page,
	context,
}) => {
	await prepareDevice(page)
	await openOfflineWorkspace(page)
	await page.route("**/api/v1/offline/sync", route =>
		route.fulfill({ status: 400, json: { message: "Choose a valid accounting period." } })
	)
	try {
		await context.setOffline(true)
		await createSchedule(page, "Draft requiring review")
		await context.setOffline(false)
		await expect(page.locator("#queue-content article")).toContainText("Needs attention")
		await expect(page.locator("#queue-content article")).toContainText(
			"Choose a valid accounting period."
		)
		await expect(page.locator("#queue-summary")).toHaveText("0 pending · 1 need attention")
		const download = page.waitForEvent("download")
		await page.getByRole("button", { name: "Download unsynced drafts", exact: true }).click()
		const file = await download
		expect(file.suggestedFilename()).toBe("quanby-unsynced-drafts.json")
		const exported = JSON.parse(await readFile((await file.path())!, "utf8")) as {
			drafts: { status: string; payload: { scheduleType: string } }[]
		}
		expect(exported.drafts).toHaveLength(1)
		expect(exported.drafts[0]!.status).toBe("failed")
		expect(exported.drafts[0]!.payload.scheduleType).toBe("Draft requiring review")
		page.once("dialog", dialog => dialog.dismiss())
		await page
			.getByRole("button", { name: "Remove Schedule · Draft requiring review", exact: true })
			.click()
		await expect(page.locator("#queue-content article")).toHaveCount(1)
		page.once("dialog", dialog => dialog.accept())
		await page
			.getByRole("button", { name: "Remove Schedule · Draft requiring review", exact: true })
			.click()
		await expect(page.locator("#queue-content article")).toHaveCount(0)
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(page.locator("#queue-content article")).toHaveCount(0)
	} finally {
		await context.setOffline(false)
	}
})

test("a different authenticated identity hides saved records and stops replay while retaining the original scoped draft", async ({
	page,
	context,
}) => {
	await prepareDevice(page)
	await openOfflineWorkspace(page)
	const original = await page.evaluate(
		async () => (await window.qacctgOffline!.getState()).context as OfflineContext
	)
	let replayCalls = 0
	await page.route("**/api/v1/offline/sync", async route => {
		replayCalls++
		await route.fulfill({ status: 503, json: { message: "Unexpected replay" } })
	})
	try {
		await context.setOffline(true)
		await createSchedule(page, "Original account draft")
		await page.route("**/api/v1/offline/context", route =>
			route.fulfill({ json: { ...original, userId: "another-account", name: "Other account" } })
		)
		await context.setOffline(false)
		await expect(page.locator("#workspace-error")).toContainText("account or company changed")
		await expect(page.locator("#workspace-owner")).toHaveText("No saved workspace")
		await expect(page.locator("#new-draft-section")).toBeHidden()
		await expect(page.locator("#queue-content article")).toHaveCount(0)
		await expect(page.locator("#record-content")).toContainText("No saved records")
		expect(replayCalls).toBe(0)
		await context.setOffline(true)
		await page.evaluate(async verified => {
			await window.qacctgOffline!.activate(verified)
		}, original)
		await expect(page.locator("#queue-content article")).toContainText("Original account draft")
		await expect(page.locator("#queue-summary")).toHaveText("1 pending")
		expect(replayCalls).toBe(0)
	} finally {
		await context.setOffline(false)
	}
})

test("cash sales can be captured offline as schema-valid local drafts without posting or issuing a number", async ({
	page,
	context,
}) => {
	await prepareDevice(page)
	await page.goto("/accounting/customers", { waitUntil: "domcontentloaded" })
	await expect
		.poll(
			async () =>
				page.evaluate(
					async () =>
						(await window.qacctgOffline?.listSnapshots())?.some(
							snapshot => snapshot.label === "Customers"
						) ?? false
				),
			{ timeout: 60_000 }
		)
		.toBe(true)
	await openOfflineWorkspace(page)
	let replayCalls = 0
	await page.route("**/api/v1/offline/sync", async route => {
		replayCalls++
		await route.fulfill({
			status: 503,
			json: { message: "This draft must stay local for this test." },
		})
	})
	try {
		await context.setOffline(true)
		await expect(page.locator("#connection-status")).toHaveText("Offline")
		await page
			.getByRole("combobox", { name: "Draft type", exact: true })
			.selectOption("sales-draft")
		await page.getByRole("combobox", { name: "Customer", exact: true }).selectOption({ index: 1 })
		await page.getByRole("combobox", { name: "Sales type", exact: true }).selectOption("cash")
		await page.getByRole("combobox", { name: "Item", exact: true }).selectOption({ index: 1 })
		await page.getByRole("spinbutton", { name: "Quantity", exact: true }).fill("2")
		await page.getByRole("button", { name: "Save on this device", exact: true }).click()
		await expect(page.locator("#queue-summary")).toHaveText("1 pending")
		const [draft] = await page.evaluate(async () => window.qacctgOffline!.listMutations())
		expect(draft!.kind).toBe("sales-draft")
		expect(draft!.status).toBe("pending")
		expect(draft!.result).toBeUndefined()
		expect(draft!.payload.salesType).toBe("cash")
		expect(draft!.payload).not.toHaveProperty("invoiceNo")
		expect(draft!.payload).not.toHaveProperty("receiptNo")
		expect(CreateSalesInvoiceSchema.safeParse(draft!.payload).success).toBe(true)
		expect(replayCalls).toBe(0)
		await page.reload({ waitUntil: "domcontentloaded" })
		await expect(page.locator("#queue-summary")).toHaveText("1 pending")
		expect(replayCalls).toBe(0)
	} finally {
		await context.setOffline(false)
	}
})

test("dark mobile offline workspace keeps saved tables and draft controls within the viewport", async ({
	page,
	context,
}, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await page.emulateMedia({ colorScheme: "dark" })
	await page.addInitScript(() => localStorage.setItem("theme", "dark"))
	await prepareDevice(page)
	const prepared = await verifyPreparedSources(page)
	await testInfo.attach("prepared-offline-sources.json", {
		body: JSON.stringify(prepared, null, 2),
		contentType: "application/json",
	})
	await openOfflineWorkspace(page)
	try {
		await context.setOffline(true)
		await page.reload({ waitUntil: "domcontentloaded" })
		await page
			.getByRole("combobox", { name: "Saved records view", exact: true })
			.selectOption({ label: "Products and Services" })
		await page.getByRole("combobox", { name: "Draft type", exact: true }).selectOption("schedule")
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
		expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
			"rgb(18, 21, 29)"
		)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
		for (const selector of ["#connection-status", "#draft-kind", "#save-draft", "#sync-now"]) {
			const bounds = await page.locator(selector).boundingBox()
			expect(bounds).not.toBeNull()
			expect(bounds!.x).toBeGreaterThanOrEqual(0)
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
		}
		await page.screenshot({
			path: testInfo.outputPath("offline-workspace-dark-mobile.png"),
			fullPage: true,
		})
	} finally {
		await context.setOffline(false)
	}
})

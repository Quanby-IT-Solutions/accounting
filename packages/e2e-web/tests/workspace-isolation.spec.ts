import { randomUUID } from "node:crypto"

import { expect, test, type Page } from "@playwright/test"

import { demoAccount, NORTH_ADMIN, signInAs } from "../fixtures"

/**
 * E2E-4: workspace isolation in one browser (handoff P02, P03). Uses the demo
 * seed's North and South companies and the North branch staff user.
 */
const SOUTH_ADMIN = "South Client Administrator"
const NORTH_BRANCH_STAFF = "North Branch Staff"

async function logOut(page: Page, name: string) {
	await page.getByText(name).click()
	await page.getByRole("menuitem", { name: "Log out" }).click()
	await page.waitForURL(/\/login/)
}

/** Everything this origin keeps in IndexedDB and Cache Storage, as text. */
async function browserStorageText(page: Page): Promise<string> {
	return page.evaluate(async () => {
		const parts: string[] = []
		for (const info of (await indexedDB.databases?.()) ?? []) {
			if (!info.name) continue
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const open = indexedDB.open(info.name!)
				open.onsuccess = () => resolve(open.result)
				open.onerror = () => reject(open.error)
			})
			for (const store of Array.from(db.objectStoreNames)) {
				const rows = await new Promise<unknown[]>(resolve => {
					const read = db.transaction(store).objectStore(store).getAll()
					read.onsuccess = () => resolve(read.result)
					read.onerror = () => resolve([])
				})
				parts.push(JSON.stringify(rows))
			}
			db.close()
		}
		for (const name of await caches.keys()) {
			const cache = await caches.open(name)
			for (const request of await cache.keys()) parts.push((await (await cache.match(request))?.text()) ?? "")
		}
		return parts.join("\n")
	})
}

test("after North signs out and South signs in, no North customer appears anywhere", async ({ page }) => {
	const northCustomer = `E2E4 North Customer ${randomUUID().slice(0, 8)}`
	const north = await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const created = await page.request.post("/api/v1/customers", {
		headers: { origin: new URL(page.url()).origin },
		data: { name: northCustomer, type: "Company", status: "Active", arStatus: "Cash Only" },
	})
	expect(created.status(), await created.text()).toBeLessThan(300)
	await page.goto("/accounting/customers")
	await expect(page.getByText(northCustomer)).toBeVisible()
	await logOut(page, north.name)

	const south = await signInAs(page, SOUTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	await page.goto("/accounting/customers")
	await expect(page.getByRole("heading").first()).toBeVisible()
	await page.waitForLoadState("networkidle")
	await expect(page.getByText(northCustomer)).toHaveCount(0)
	const listed = await page.request.get("/api/v1/customers")
	expect(await listed.text()).not.toContain(northCustomer)
	expect(await browserStorageText(page), "React Query persistence, offline store and worker cache").not.toContain(northCustomer)
	await logOut(page, south.name)
})

test("a branch staff user can't switch to another branch by editing the header", async ({ page }) => {
	// The other North branch's ID, as the client administrator sees it.
	await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const branches = (await (await page.request.get("/api/v1/offline/context")).json()) as { branchId?: number }
	const adminBranch = branches.branchId
	await logOut(page, NORTH_ADMIN)

	const staff = await signInAs(page, NORTH_BRANCH_STAFF)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const context = (await (await page.request.get("/api/v1/offline/context")).json()) as { userId: string; companyId: string; branchId: number }
	expect(context.branchId, "staff is assigned one branch").toBeTruthy()
	const otherBranch = adminBranch !== undefined && adminBranch !== context.branchId ? adminBranch : context.branchId === 1 ? 2 : 1
	const tampered = await page.request.get("/api/v1/sales-invoice-official-receipt/invoices", {
		headers: {
			"x-workspace-user-id": context.userId,
			"x-workspace-company-id": context.companyId,
			"x-workspace-branch-id": String(otherBranch),
		},
	})
	expect(tampered.status()).toBe(403)
	const own = await page.request.get("/api/v1/sales-invoice-official-receipt/invoices", {
		headers: {
			"x-workspace-user-id": context.userId,
			"x-workspace-company-id": context.companyId,
			"x-workspace-branch-id": String(context.branchId),
		},
	})
	expect(own.status()).toBe(200)

	// The UI with the same tampering shows a denied state instead of data.
	await page.route("**/api/v1/**", route =>
		route.continue({ headers: { ...route.request().headers(), "x-workspace-branch-id": String(otherBranch) } })
	)
	const denied = page.waitForResponse(res => res.url().includes("/api/v1/") && res.status() === 403)
	await page.goto("/accounting/sales-invoice")
	await denied
	await expect(page.getByText(/permission|not allowed|access|denied|not available/i).first()).toBeVisible()
	expect(staff.name).toBe(demoAccount(NORTH_BRANCH_STAFF).name)
})

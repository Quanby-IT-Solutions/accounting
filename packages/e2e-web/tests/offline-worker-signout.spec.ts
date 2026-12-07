import { expect, test } from "@playwright/test"

import { NORTH_ADMIN, signInAs } from "../fixtures"

/**
 * E2E-3, handoff P03: after sign-out, the previous user's saved workspace
 * pages and offline drafts must be cleared or unreadable. Signs in on its own,
 * because signing out revokes the session the authenticated project shares.
 */
// OFF-1: no workspace page is ever saved today (see offline-worker.authenticated.spec.ts),
// so the Cache Storage half of P03 can't be observed until OFF-1 is fixed. The
// IndexedDB half runs in the test after this one.
test.fixme("sign-out leaves no readable workspace pages or offline context for that user (blocked by OFF-1)", async ({ page }) => {
	const account = await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	await page.goto("/dashboard")
	await page.evaluate(() => navigator.serviceWorker.ready)
	const savedPages = () =>
		page.evaluate(async () => {
			const pages: string[] = []
			for (const name of await caches.keys()) {
				for (const request of await (await caches.open(name)).keys()) {
					const response = await (await caches.open(name)).match(request)
					if ((response?.headers.get("content-type") ?? "").includes("text/html")) pages.push(new URL(request.url).pathname)
				}
			}
			return pages
		})
	await expect.poll(savedPages, { timeout: 30_000 }).toContain("/dashboard")
	const offlineContext = () =>
		page.evaluate(
			() =>
				new Promise<unknown>(resolve => {
					const open = indexedDB.open("qacctg-offline-v1")
					open.onerror = () => resolve(null)
					open.onsuccess = () => {
						const db = open.result
						if (!db.objectStoreNames.contains("meta")) return resolve(null)
						const read = db.transaction("meta").objectStore("meta").get("context")
						read.onsuccess = () => resolve(read.result ?? null)
						read.onerror = () => resolve(null)
					}
				})
		)
	await expect.poll(offlineContext, { timeout: 15_000 }).not.toBeNull()

	await page.getByText(account.name).click()
	await page.getByRole("menuitem", { name: "Log out" }).click()
	await page.waitForURL(/\/login/)

	expect(await offlineContext(), "offline workspace context after sign-out").toBeNull()
	// P03: the previous user's server-rendered workspace pages must not stay readable.
	expect(await savedPages(), "workspace pages in Cache Storage after sign-out").toEqual([])
})

test("sign-out clears the user's offline workspace context", async ({ page }) => {
	const account = await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	await page.goto("/dashboard")
	await page.evaluate(() => navigator.serviceWorker.ready)
	const offlineContext = () =>
		page.evaluate(
			() =>
				new Promise<unknown>(resolve => {
					const open = indexedDB.open("qacctg-offline-v1")
					open.onerror = () => resolve(null)
					open.onsuccess = () => {
						const db = open.result
						if (!db.objectStoreNames.contains("meta")) return resolve(null)
						const read = db.transaction("meta").objectStore("meta").get("context")
						read.onsuccess = () => resolve(read.result ?? null)
						read.onerror = () => resolve(null)
					}
				})
		)
	await expect.poll(offlineContext, { timeout: 15_000 }).not.toBeNull()

	await page.getByText(account.name).click()
	await page.getByRole("menuitem", { name: "Log out" }).click()
	await page.waitForURL(/\/login/)
	await expect.poll(offlineContext, { timeout: 10_000 }).toBeNull()
})

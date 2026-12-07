import { expect, test, type Page } from "@playwright/test"

/**
 * E2E-3: the offline worker (apps/web/app/offline-worker.js/route.ts) as it
 * is. These specs only observe it; this ticket doesn't change the worker.
 *
 * OFF-1 (docs/TICKETS.md): the worker's asset regex cuts chunk paths at ")",
 * so a route-group chunk such as /_next/static/chunks/app/(site)/... is
 * requested as "/_next/static/chunks/app/(site", gets 404, and no workspace
 * page is ever saved. Checks that need a saved page are test.fixme until
 * OFF-1 is fixed.
 */

/** Every URL in every Cache Storage cache this origin owns. */
async function cachedUrls(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const urls: string[] = []
		for (const name of await caches.keys()) {
			for (const request of await (await caches.open(name)).keys()) urls.push(request.url)
		}
		return urls
	})
}

/** Opens the dashboard and waits until the offline worker controls the page. */
async function openControlledDashboard(page: Page) {
	await page.goto("/dashboard")
	await expect(page).toHaveURL(/\/dashboard/)
	await page.evaluate(() => navigator.serviceWorker.ready)
	await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true)
}

test("auth and buyer-link responses never reach Cache Storage", async ({ page }) => {
	await openControlledDashboard(page)
	await page.evaluate(async () => {
		await fetch("/api/v1/auth/get-session", { credentials: "include" })
		await fetch("/api/v1/einvoice/buyer/e2e3-unknown-token-000000", { credentials: "include" })
		await fetch("/api/v1/einvoice/buyer/e2e3-unknown-token-000000/pdf", { credentials: "include" })
	})
	await page.reload()
	await page.evaluate(() => navigator.serviceWorker.ready)
	const urls = await cachedUrls(page)
	expect(urls.length, "the worker cached something, so the check is meaningful").toBeGreaterThan(0)
	expect(urls.filter(url => new URL(url).pathname.startsWith("/api/"))).toEqual([])
})

test("a 5xx navigation is not cached; after recovery the fresh page is served", async ({ page, context }) => {
	await openControlledDashboard(page)
	// The worker fetches the navigation itself; context.route also sees service-worker requests.
	const isDashboard = (url: URL) => url.pathname === "/dashboard"
	await context.route(isDashboard, route =>
		route.fulfill({ status: 502, contentType: "text/html", body: "<html><body>upstream down</body></html>" })
	)
	const failed = await page.reload()
	expect(failed?.status()).toBe(502)
	await context.unroute(isDashboard)

	const recovered = await page.reload()
	expect(recovered?.status()).toBe(200)
	await expect(page.getByRole("heading", { name: "Invoice dashboard" })).toBeVisible()
	const cachedError = await page.evaluate(async () => {
		for (const name of await caches.keys()) {
			const cache = await caches.open(name)
			for (const request of await cache.keys()) {
				if ((await (await cache.match(request))?.text())?.includes("upstream down")) return request.url
			}
		}
		return null
	})
	expect(cachedError, "the 502 body must never be cached").toBeNull()
})

test.fixme("the dashboard is saved for offline use (blocked by OFF-1)", async ({ page }) => {
	await openControlledDashboard(page)
	await expect.poll(async () => (await cachedUrls(page)).some(url => new URL(url).pathname === "/dashboard"), { timeout: 30_000 }).toBe(true)
})

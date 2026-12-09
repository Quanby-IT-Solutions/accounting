import { expect, test, type Page } from "@playwright/test"

import { demoAccount, NORTH_ADMIN, submitSignIn } from "../fixtures"

/**
 * WSP-1 in the browser. The ticket changed the backend the web app shares:
 * a refused `POST /client-workspaces/switch` is now audited, and the
 * workspace-context middleware is registered with a named wildcard. This
 * checks the web app on that backend with the browser console and network
 * watched: no console error or warning, no page error, no failed request and
 * no unexpected 4xx/5xx while a user works, and a refused switch leaves the
 * web session in its workspace.
 */
const SOUTH_ADMIN = "South Client Administrator"
const NORTH_BRANCH_STAFF = "North Branch Staff"

// Sign-in is limited to 10 a minute per address and the whole suite shares
// it: a 429 waits for the server's X-Retry-After, then signs in once more.
test.setTimeout(180_000)
async function signInAs(page: Page, name: string) {
	const account = demoAccount(name)
	let response = await submitSignIn(page, account.email, account.password)
	if (response.status() === 429) {
		const wait = Number(response.headers()["x-retry-after"] ?? 60)
		await page.waitForTimeout((wait + 1) * 1000)
		response = await submitSignIn(page, account.email, account.password)
	}
	expect(response.status(), "sign-in should succeed").toBe(200)
	return account
}

type Problem = { kind: string; detail: string }

/** Records everything a browser user would see in the console and network tab. */
function watchBrowser(page: Page, allowed: (url: string, status: number) => boolean = () => false) {
	const problems: Problem[] = []
	page.on("console", message => {
		if (message.type() === "error" || message.type() === "warning")
			problems.push({ kind: `console.${message.type()}`, detail: message.text() })
	})
	page.on("pageerror", error => problems.push({ kind: "pageerror", detail: error.message }))
	page.on("requestfailed", request => {
		const failure = request.failure()?.errorText ?? ""
		// A navigation that replaces an unfinished prefetch is not a failure.
		if (failure.includes("ERR_ABORTED")) return
		problems.push({
			kind: "requestfailed",
			detail: `${request.method()} ${request.url()} ${failure}`,
		})
	})
	page.on("response", response => {
		const status = response.status()
		if (status >= 400 && !allowed(response.url(), status))
			problems.push({
				kind: `http ${status}`,
				detail: `${response.request().method()} ${response.url()}`,
			})
	})
	return problems
}

async function workspace(page: Page) {
	return (await (await page.request.get("/api/v1/offline/context")).json()) as {
		userId: string
		companyId: string
		branchId: number | null
	}
}

test("the web app works on the WSP-1 backend with a clean console and network", async ({
	page,
}) => {
	const problems = watchBrowser(page)
	await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	// Pages whose data goes through every API route the middleware binds.
	for (const path of ["/dashboard", "/accounting/sales-invoice", "/accounting/credit-memo"]) {
		const loaded = page.waitForResponse(res => res.url().includes("/api/v1/") && res.ok())
		await page.goto(path)
		await loaded
		await page.waitForLoadState("networkidle")
		await expect(page.locator("body")).not.toContainText(/something went wrong|application error/i)
	}
	expect((await workspace(page)).companyId).toBeTruthy()
	expect(problems, JSON.stringify(problems, null, 2)).toEqual([])
})

test("a seller switch refused by the server keeps the web session in its workspace, with a clean console", async ({
	page,
	browser,
}) => {
	// The South company's ID, as South's administrator sees it, from a separate
	// browser, so branch staff start in a fresh one as a real user would.
	const other = await browser.newContext()
	const southPage = await other.newPage()
	await signInAs(southPage, SOUTH_ADMIN)
	await southPage.waitForURL(url => !url.pathname.startsWith("/login"))
	const south = (await workspace(southPage)).companyId
	await other.close()

	const problems = watchBrowser(page)
	await signInAs(page, NORTH_BRANCH_STAFF)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const before = await workspace(page)
	expect(before.companyId).not.toBe(south)

	// Sent anyway, with the browser's own session.
	const refused = await page.request.post("/api/v1/client-workspaces/switch", {
		data: { companyId: south },
	})
	expect(refused.status()).toBe(403)
	expect(await refused.text()).not.toContain(south)

	// The session did not move: the web app keeps working in North.
	await page.goto("/dashboard")
	await page.waitForLoadState("networkidle")
	const after = await workspace(page)
	expect(after.companyId).toBe(before.companyId)
	expect(after.branchId).toBe(before.branchId)
	await page.goto("/accounting/sales-invoice")
	await page.waitForLoadState("networkidle")
	await expect(page.locator("body")).not.toContainText(/something went wrong|application error/i)

	expect(problems, JSON.stringify(problems, null, 2)).toEqual([])
})

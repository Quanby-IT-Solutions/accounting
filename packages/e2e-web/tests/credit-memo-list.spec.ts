import { expect, test, type Page } from "@playwright/test"

import { demoAccount, NORTH_ADMIN, submitSignIn } from "../fixtures"

/**
 * INV-1 follow-up. The credit-memo workspace switched its invoice list off
 * while its branch directory refreshed, then on again, so TanStack aborted
 * the list request in flight (net::ERR_ABORTED in Chrome). This loads the
 * page several times with the browser watched and fails on any aborted or
 * failed invoice-list request, any 4xx/5xx and any console error or warning.
 * Unlike the WSP-1 spec, ERR_ABORTED is not ignored here.
 */
test.setTimeout(180_000)

async function signIn(page: Page) {
	const account = demoAccount(NORTH_ADMIN)
	let response = await submitSignIn(page, account.email, account.password)
	if (response.status() === 429) {
		const wait = Number(response.headers()["x-retry-after"] ?? 60)
		await page.waitForTimeout((wait + 1) * 1000)
		response = await submitSignIn(page, account.email, account.password)
	}
	expect(response.status(), "sign-in should succeed").toBe(200)
}

test("the credit-memo invoice list is never aborted, and console and network stay clean", async ({
	page,
}) => {
	const problems: string[] = []
	const lists: string[] = []
	await signIn(page)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))

	page.on("console", message => {
		if (message.type() === "error" || message.type() === "warning")
			problems.push(`console.${message.type()}: ${message.text()}`)
	})
	page.on("pageerror", error => problems.push(`pageerror: ${error.message}`))
	page.on("requestfailed", request => {
		const failure = request.failure()?.errorText ?? ""
		// Navigating away aborts what the previous page still had in flight;
		// only requests made by the credit-memo page while it stays are checked.
		if (request.url().includes("/sales-invoice-official-receipt/invoices"))
			problems.push(`requestfailed: ${request.method()} ${request.url()} ${failure}`)
	})
	page.on("response", response => {
		if (response.url().includes("/sales-invoice-official-receipt/invoices"))
			lists.push(`${response.status()} ${response.url()}`)
		if (response.status() >= 400 && response.url().includes("/api/"))
			problems.push(`http ${response.status()}: ${response.url()}`)
	})

	for (let load = 0; load < 3; load++) {
		const listed = page.waitForResponse(res =>
			res.url().includes("/sales-invoice-official-receipt/invoices")
		)
		await page.goto("/accounting/credit-memo")
		await listed
		await page.waitForLoadState("networkidle")
		// Let any background refresh of the branch directory finish.
		await page.waitForTimeout(1500)
		await expect(page.getByRole("heading", { name: "Credit Memo" })).toBeVisible()
	}

	expect(lists.length, "the list was read on every load").toBeGreaterThanOrEqual(3)
	expect(
		lists.every(line => line.startsWith("200 ")),
		lists.join("\n")
	).toBe(true)
	expect(problems, problems.join("\n")).toEqual([])
})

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
	// The suite shares the sign-in limit; a 429 on sign-in is waited out on
	// purpose (signInAs above), and Chromium logs it as a failed resource.
	const signInLimited = (url: string, status: number) =>
		status === 429 && url.includes("/auth/sign-in/email")
	let limitedSignIns = 0
	page.on("console", message => {
		if (message.type() !== "error" && message.type() !== "warning") return
		if (limitedSignIns > 0 && message.text().includes("status of 429")) {
			limitedSignIns--
			return
		}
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
		if (signInLimited(response.url(), status)) {
			limitedSignIns++
			return
		}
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

async function logOut(page: Page, name: string) {
	await page.getByText(name).click()
	await page.getByRole("menuitem", { name: "Log out" }).click()
	await page.waitForURL(/\/login/)
}

test("a seller switch refused by the server keeps the web session in its workspace, with a clean console", async ({
	page,
}) => {
	// The South company's ID, as South's administrator sees it, in this same
	// tab: the next user must not inherit anything from it.
	await signInAs(page, SOUTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const southUser = await workspace(page)
	const south = southUser.companyId
	await logOut(page, SOUTH_ADMIN)
	// No request after sign-out may carry the signed-out user's workspace.
	const carriedOver: string[] = []
	page.on("request", async request => {
		if ((await request.allHeaders())["x-workspace-user-id"] === southUser.userId)
			carriedOver.push(`${request.method()} ${request.url()}`)
	})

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
	expect(carriedOver, "requests sent with the signed-out user's workspace").toEqual([])
})

test("a warning raised during sign-out is shown once on the sign-in page after the reload", async ({
	page,
}) => {
	const problems = watchBrowser(page)
	await page.goto("/login")
	await page.evaluate(() =>
		sessionStorage.setItem(
			"qei:sign-out-notice",
			"Signed out, but saved offline data could not be cleared."
		)
	)
	await page.reload()
	await expect(
		page.getByText("Signed out, but saved offline data could not be cleared.")
	).toBeVisible()
	expect(await page.evaluate(() => sessionStorage.getItem("qei:sign-out-notice"))).toBeNull()
	await page.reload()
	await expect(page.getByRole("button", { name: "Sign in with email" })).toBeVisible()
	await expect(
		page.getByText("Signed out, but saved offline data could not be cleared.")
	).toHaveCount(0)
	expect(problems, JSON.stringify(problems, null, 2)).toEqual([])
})

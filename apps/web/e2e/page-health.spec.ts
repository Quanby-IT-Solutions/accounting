/* eslint-disable no-restricted-properties */
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"

import { isAppRoutePath } from "@repo/contracts"

import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"

const root = join(process.cwd(), "app/(site)/(workspace)")
function routes(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		if (entry.isDirectory() && !entry.name.startsWith("[")) return routes(join(dir, entry.name))
		return entry.name === "page.tsx" ? [dir.slice(root.length) || "/"] : []
	})
}
const paths = [...routes(root), ...BIR_FORM_CATALOG.map(form => birFormPath(form.slug))]
test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
test.beforeEach(async ({ page }) => {
	const base = new URL(test.info().project.use.baseURL!).origin
	const result = await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: base },
		data: { email: "admin@quanby.com", password: "password123" },
	})
	expect(result.status()).toBe(200)
})
for (const path of paths) {
	test(`page health ${path}`, async ({ page }) => {
		test.setTimeout(60000)
		const errors: string[] = []
		page.on("pageerror", error => errors.push(error.message))
		page.on("response", response => {
			if (
				response.status() >= 500 &&
				new URL(response.url()).hostname === new URL(test.info().project.use.baseURL!).hostname
			)
				errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
		})
		const response = await page.goto(path, { waitUntil: "domcontentloaded" })
		expect(response?.status()).toBeLessThan(400)
		await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
		await expect
			.poll(async () => (await page.locator("body").innerText()).trim().length, { timeout: 20000 })
			.toBeGreaterThan(30)
		const body = await page.locator("body").innerText()
		expect(body).not.toMatch(
			/Application error:|Internal Server Error|This page could not be found/
		)
		const destination = new URL(page.url()).pathname
		expect(destination).not.toBe("/login")
		const aliases: Record<string, string> = {
			"/accounting/accounting-engine": "/accounting/general-journal",
			"/accounting/users-roles": "/accounting/user-management",
			"/accounting/branch-setup": "/accounting/company-profile",
			"/accounting/pos-terminals": "/accounting/company-profile",
		}
		if (aliases[path]) expect(destination).toBe(aliases[path])
		else if (isAppRoutePath(path) || path.startsWith("/accounting/bir-forms/")) {
			expect(destination).toBe(path)
		}
		test.info().annotations.push({ type: "destination", description: destination })
		expect(errors).toEqual([])
	})
}

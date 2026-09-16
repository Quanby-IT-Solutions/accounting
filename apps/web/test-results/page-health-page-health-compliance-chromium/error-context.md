# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: page-health.spec.ts >> page health /compliance
- Location: e2e/page-health.spec.ts:24:2

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 30
Received:   0
```

# Test source

```ts
  1  | /* eslint-disable no-restricted-properties */
  2  | import { readdirSync } from "node:fs"
  3  | import { join } from "node:path"
  4  | import { expect, test } from "@playwright/test"
  5  | 
  6  | import { isAppRoutePath } from "@repo/contracts"
  7  | 
  8  | import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"
  9  | 
  10 | const root = join(process.cwd(), "app/(site)/(workspace)")
  11 | function routes(dir: string): string[] {
  12 | 	return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  13 | 		if (entry.isDirectory() && !entry.name.startsWith("[")) return routes(join(dir, entry.name))
  14 | 		return entry.name === "page.tsx" ? [dir.slice(root.length) || "/"] : []
  15 | 	})
  16 | }
  17 | const paths = [...routes(root), ...BIR_FORM_CATALOG.map(form => birFormPath(form.slug))]
  18 | test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
  19 | test.beforeEach(async ({ page }) => {
  20 | 	const base = new URL(test.info().project.use.baseURL!).origin
  21 | 	const result = await page.request.post("/api/v1/auth/sign-in/email", {
  22 | 		headers: { Origin: base },
  23 | 		data: { email: "admin@quanby.com", password: "password123" },
  24 | 	})
  25 | 	expect(result.status()).toBe(200)
  26 | })
  27 | for (const path of paths) {
  28 | 	test(`page health ${path}`, async ({ page }) => {
  29 | 		test.setTimeout(60000)
  30 | 		const errors: string[] = []
  31 | 		page.on("pageerror", error => errors.push(error.message))
  32 | 		page.on("response", response => {
  33 | 			if (
  34 | 				response.status() >= 500 &&
  35 | 				new URL(response.url()).origin === new URL(test.info().project.use.baseURL!).origin
> 36 | 			)
     |                              ^ Error: expect(received).toBeGreaterThan(expected)
  37 | 				errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
  38 | 		})
  39 | 		const response = await page.goto(path, { waitUntil: "domcontentloaded" })
  40 | 		expect(response?.status()).toBeLessThan(400)
  41 | 		await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
  42 | 		await expect
  43 | 			.poll(async () => (await page.locator("body").innerText()).trim().length, { timeout: 20000 })
  44 | 			.toBeGreaterThan(30)
  45 | 		const body = await page.locator("body").innerText()
  46 | 		expect(body).not.toMatch(
  47 | 			/Application error:|Internal Server Error|This page could not be found/
  48 | 		)
  49 | 		const destination = new URL(page.url()).pathname
  50 | 		expect(destination).not.toBe("/login")
  51 | 		const aliases: Record<string, string> = {
  52 | 			"/accounting/accounting-engine": "/accounting/general-journal",
  53 | 			"/accounting/users-roles": "/accounting/user-management",
  54 | 			"/accounting/branch-setup": "/accounting/company-profile",
  55 | 			"/accounting/pos-terminals": "/accounting/company-profile",
  56 | 		}
  57 | 		if (aliases[path]) expect(destination).toBe(aliases[path])
  58 | 		else if (isAppRoutePath(path) || path.startsWith("/accounting/bir-forms/")) {
  59 | 			expect(destination).toBe(path)
  60 | 		}
  61 | 		test.info().annotations.push({ type: "destination", description: destination })
  62 | 		expect(errors).toEqual([])
  63 | 	})
  64 | }
  65 | 
```
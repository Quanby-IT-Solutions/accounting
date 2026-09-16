# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: page-health.spec.ts >> page health /accounting/users-roles
- Location: e2e/page-health.spec.ts:24:2

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: page.goto: Test timeout of 60000ms exceeded.
Call log:
  - navigating to "http://localhost:3101/accounting/users-roles", waiting until "domcontentloaded"

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]: xl
  - region "Notifications alt+T"
```

# Test source

```ts
  1  | /* eslint-disable no-restricted-properties */
  2  | import { readdirSync } from "node:fs"
  3  | import { join } from "node:path"
  4  | import { expect, test } from "@playwright/test"
  5  | 
  6  | import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"
  7  | 
  8  | const root = join(process.cwd(), "app/(site)/(workspace)")
  9  | function routes(dir: string): string[] {
  10 | 	return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  11 | 		if (entry.isDirectory() && !entry.name.startsWith("[")) return routes(join(dir, entry.name))
  12 | 		return entry.name === "page.tsx" ? [dir.slice(root.length) || "/"] : []
  13 | 	})
  14 | }
  15 | const paths = [...routes(root), ...BIR_FORM_CATALOG.map(form => birFormPath(form.slug))]
  16 | test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
  17 | test.beforeEach(async ({ page }) => {
  18 | 	const base = new URL(test.info().project.use.baseURL!).origin
  19 | 	const result = await page.request.post("/api/v1/auth/sign-in/email", {
  20 | 		headers: { Origin: base },
  21 | 		data: { email: "admin@quanby.com", password: "password123" },
  22 | 	})
  23 | 	expect(result.status()).toBe(200)
  24 | })
  25 | for (const path of paths) {
  26 | 	test(`page health ${path}`, async ({ page }) => {
  27 | 		test.setTimeout(60000)
  28 | 		const errors: string[] = []
  29 | 		page.on("pageerror", error => errors.push(error.message))
  30 | 		page.on("response", response => {
  31 | 			if (
> 32 | 				response.status() >= 500 &&
     |                               ^ Error: page.goto: Test timeout of 60000ms exceeded.
  33 | 				new URL(response.url()).origin === new URL(test.info().project.use.baseURL!).origin
  34 | 			)
  35 | 				errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
  36 | 		})
  37 | 		const response = await page.goto(path, { waitUntil: "domcontentloaded" })
  38 | 		expect(response?.status()).toBeLessThan(400)
  39 | 		await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
  40 | 		await expect.poll(async () => (await page.locator("body").innerText()).trim().length, { timeout: 20000 }).toBeGreaterThan(30)
  41 | 		const body = await page.locator("body").innerText()
  42 | 		expect(body).not.toMatch(
  43 | 			/Application error:|Internal Server Error|This page could not be found/
  44 | 		)
  45 | 		expect(new URL(page.url()).pathname).not.toBe("/login")
  46 | 		expect(errors).toEqual([])
  47 | 	})
  48 | }
  49 | 
```
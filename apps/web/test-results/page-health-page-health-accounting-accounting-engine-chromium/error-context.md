# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: page-health.spec.ts >> page health /accounting/accounting-engine
- Location: e2e/page-health.spec.ts:24:2

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 30
Received:   2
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
  5  | import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"
  6  | 
  7  | const root = join(process.cwd(), "app/(site)/(workspace)")
  8  | function routes(dir: string): string[] {
  9  |  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  10 |   if (entry.isDirectory() && !entry.name.startsWith("[")) return routes(join(dir, entry.name))
  11 |   return entry.name === "page.tsx" ? [dir.slice(root.length) || "/"] : []
  12 |  })
  13 | }
  14 | const paths = [...routes(root), ...BIR_FORM_CATALOG.map(form => birFormPath(form.slug))]
  15 | test.skip(!process.env.PLAYWRIGHT_BASE_URL, "Use the isolated QA server")
  16 | test.beforeEach(async ({ page }) => {
  17 |  const base = new URL(test.info().project.use.baseURL!).origin
  18 |  const result = await page.request.post("/api/v1/auth/sign-in/email", {
  19 |   headers: { Origin: base }, data: { email: "admin@quanby.com", password: "password123" },
  20 |  })
  21 |  expect(result.status()).toBe(200)
  22 | })
  23 | for (const path of paths) {
  24 |  test(`page health ${path}`, async ({ page }) => {
  25 |   test.setTimeout(60000)
  26 |   const errors: string[] = []
  27 |   page.on("pageerror", error => errors.push(error.message))
  28 |   page.on("response", response => {
  29 |    if (response.status() >= 500 && new URL(response.url()).origin === new URL(test.info().project.use.baseURL!).origin)
  30 |     errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
  31 |   })
  32 |   const response = await page.goto(path, { waitUntil: "domcontentloaded" })
  33 |   expect(response?.status()).toBeLessThan(400)
  34 |   await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined)
  35 |   const body = await page.locator("body").innerText()
> 36 |   expect(body.trim().length).toBeGreaterThan(30)
     |                              ^ Error: expect(received).toBeGreaterThan(expected)
  37 |   expect(body).not.toMatch(/Application error:|Internal Server Error|This page could not be found/)
  38 |   expect(new URL(page.url()).pathname).not.toBe("/login")
  39 |   expect(errors).toEqual([])
  40 |  })
  41 | }
  42 | 
```
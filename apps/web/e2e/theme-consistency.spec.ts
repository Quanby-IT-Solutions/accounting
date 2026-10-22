import { expect, test, type Locator, type Page } from "@playwright/test"

test.setTimeout(90_000)

type Theme = "light" | "dark"

async function setTheme(page: Page, theme: Theme | "system", system: Theme = "light") {
	await page.emulateMedia({ colorScheme: system })
	await page.addInitScript(value => {
		if (!sessionStorage.getItem("theme-regression-initialized")) {
			localStorage.setItem("theme", value)
			sessionStorage.setItem("theme-regression-initialized", "true")
		}
	}, theme)
}

async function expectSurface(locator: Locator, theme: Theme, options: { gradient?: boolean } = {}) {
	await expect(locator).toBeVisible()
	await expect(async () => {
		const colors = await locator.evaluate((element, gradient) => {
			const canvas = document.createElement("canvas")
			canvas.width = 1
			canvas.height = 1
			const context = canvas.getContext("2d")!
			const color = (value: string) => {
				context.clearRect(0, 0, 1, 1)
				context.fillStyle = value
				context.fillRect(0, 0, 1, 1)
				return Array.from(context.getImageData(0, 0, 1, 1).data)
			}
			const styles = getComputedStyle(element)
			let background = styles.backgroundColor
			let parent = element.parentElement
			while (color(background)[3] === 0 && parent) {
				background = getComputedStyle(parent).backgroundColor
				parent = parent.parentElement
			}
			return {
				background: color(
					gradient &&
						styles.backgroundImage !== "none" &&
						styles.getPropertyValue("--tw-gradient-from").trim()
						? styles.getPropertyValue("--tw-gradient-from")
						: background
				),
				foreground: color(styles.color),
				colorScheme: styles.colorScheme,
			}
		}, options.gradient ?? false)
		const brightness = (values: number[]) =>
			values.slice(0, 3).reduce((sum, value) => sum + value, 0) / 3
		if (theme === "dark") {
			expect(brightness(colors.background)).toBeLessThan(100)
			expect(brightness(colors.foreground)).toBeGreaterThan(170)
		} else {
			expect(brightness(colors.background)).toBeGreaterThan(215)
			expect(brightness(colors.foreground)).toBeLessThan(135)
		}
	}).toPass({ timeout: 5000 })
}

async function login(page: Page) {
	const origin = new URL(test.info().project.use.baseURL!).origin
	const response = await page.request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: origin },
		data: { email: "admin@quanby.com", password: "password123" },
		timeout: 15_000,
	})
	expect(response.status()).toBe(200)
	await expect
		.poll(
			async () => {
				const session = await page.request.get("/api/v1/auth/get-session", { timeout: 10_000 })
				if (!session.ok()) return null
				const body = await session.json()
				return body?.user?.email
			},
			{ timeout: 30_000 }
		)
		.toBe("admin@quanby.com")
}

for (const theme of ["light", "dark"] as const) {
	test(`${theme} mode applies to login, password reset dialog, account shell and purchase invoice form`, async ({
		page,
	}, testInfo) => {
		await setTheme(page, theme)
		await page.goto("/login", { waitUntil: "domcontentloaded" })
		await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`))
		await expectSurface(page.locator("input[type=email]:visible"), theme)
		await page.getByRole("button", { name: "Forgot password?", exact: true }).click()
		await expectSurface(page.getByRole("dialog"), theme)
		await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()
		await login(page)
		await page.goto("/accounting/accounts-payable", { waitUntil: "domcontentloaded" })
		await expectSurface(page.locator('[data-slot="sidebar-inset"]'), theme, { gradient: true })
		await page.getByRole("button", { name: "Add Purchase Invoice", exact: true }).click()
		const dialog = page.getByRole("dialog")
		await expectSurface(dialog, theme)
		await expectSurface(dialog.locator('[data-slot="dialog-header"]'), theme)
		await expectSurface(dialog.locator("section").first(), theme)
		await expectSurface(
			dialog.getByRole("heading", { name: "Invoice details", exact: true }),
			theme
		)
		await expectSurface(dialog.locator("input").first(), theme)
		await expect(dialog.locator("input").first()).toHaveCSS("color-scheme", theme)
		await page.screenshot({ path: testInfo.outputPath(`purchase-invoice-${theme}.png`) })
	})

	test(`${theme} mode applies to accounting workspace, catalog and inventory count dialog`, async ({
		page,
	}) => {
		await setTheme(page, theme)
		await login(page)
		await page.goto("/accounting", { waitUntil: "domcontentloaded" })
		await expectSurface(page.locator('[data-slot="sidebar-inset"]'), theme)
		await page.goto("/accounting/products-services", { waitUntil: "domcontentloaded" })
		await expectSurface(page.getByRole("table").first(), theme)
		await page.goto("/accounting/inventory-listing", { waitUntil: "domcontentloaded" })
		await expect(
			page.getByRole("heading", { name: "Inventory Listing", exact: true })
		).toBeVisible()
		await expectSurface(page.locator('[data-slot="sidebar-inset"]'), theme, { gradient: true })
		await expectSurface(page.getByRole("region", { name: "Inventory Listing", exact: true }), theme)
		await page
			.getByRole("button", { name: /Record count|Update count/ })
			.first()
			.click()
		await expectSurface(page.getByRole("dialog"), theme)
		await expectSurface(page.getByLabel("Unit cost (PHP)", { exact: true }), theme)
		await expect(page.getByLabel("Count date", { exact: true })).toHaveCSS("color-scheme", theme)
	})
}

test("system preference follows OS changes and explicit choice survives reload", async ({
	page,
}) => {
	await setTheme(page, "system", "dark")
	await page.goto("/login", { waitUntil: "domcontentloaded" })
	await expect(page.locator("html")).toHaveClass(/\bdark\b/)
	await expectSurface(page.locator("input[type=email]:visible"), "dark")
	await page.emulateMedia({ colorScheme: "light" })
	await expect(page.locator("html")).toHaveClass(/\blight\b/)
	await expectSurface(page.locator("input[type=email]:visible"), "light")
	await login(page)
	await page.goto("/accounting", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: /admin@quanby.com/ }).click()
	await page.getByRole("menuitem", { name: "Switch to Dark Mode" }).click()
	await expect(page.locator("html")).toHaveClass(/\bdark\b/)
	await expect(page.getByRole("menu")).not.toBeVisible()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(page.locator("html")).toHaveClass(/\bdark\b/)
	await expectSurface(page.locator('[data-slot="sidebar-inset"]'), "dark", { gradient: true })
})

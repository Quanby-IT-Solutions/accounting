import { mkdir, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test, type Locator, type Page } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.setTimeout(180_000)

const screenshots = resolve(process.cwd(), "../../output/polish/page-tours")
const productsPath = "/accounting/products-services"
const dialogSelector = "[data-page-tour-dialog]"

async function readOnlyWorkspace(page: Page) {
	await loginToBirWorkspace(page)
	const writes: string[] = []
	await page.route("**/api/**", async route => {
		const request = route.request()
		if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
			writes.push(`${request.method()} ${new URL(request.url()).pathname}`)
			await route.abort("blockedbyclient")
		} else await route.continue()
	})
	return writes
}

async function openTour(page: Page, path?: string) {
	if (path) await page.goto(path, { waitUntil: "domcontentloaded" })
	await page.locator("[data-tour-launcher]").click()
	const dialog = page.locator(dialogSelector)
	await expect(dialog).toBeVisible()
	await expect(dialog.getByRole("progressbar", { name: "Tour progress" })).toHaveAttribute(
		"aria-valuenow",
		"1"
	)
	return dialog
}

async function expectStep(dialog: Locator, step: number) {
	await expect(dialog.getByRole("progressbar", { name: "Tour progress" })).toHaveAttribute(
		"aria-valuenow",
		String(step)
	)
}

async function isBackgroundInert(page: Page) {
	return page.locator('[data-slot="sidebar-inset"]').evaluate(element => {
		let parent: Element = element
		while (parent.parentElement && parent.parentElement !== document.body)
			parent = parent.parentElement
		return parent instanceof HTMLElement && parent.inert
	})
}

async function progress(page: Page, path: string) {
	return page.evaluate(pathname => {
		const key = Object.keys(localStorage).find(
			item => item.startsWith("qacctg:page-tour:") && item.endsWith(encodeURIComponent(pathname))
		)
		return key
			? (JSON.parse(localStorage.getItem(key)!) as { step: number; complete: boolean })
			: null
	}, path)
}

async function finishTour(dialog: Locator) {
	let visited = 1
	while (await dialog.getByRole("button", { name: "Next", exact: true }).count()) {
		await dialog.getByRole("button", { name: "Next", exact: true }).click()
		visited++
		await expectStep(dialog, visited)
		expect(visited).toBeLessThan(30)
	}
	await dialog.getByRole("button", { name: "Finish tour", exact: true }).click()
	await expect(dialog).toHaveCount(0)
	return visited
}

async function expectCardInsideViewport(page: Page, dialog: Locator) {
	await expect(async () => {
		const geometry = await dialog.evaluate(element => {
			const rect = element.getBoundingClientRect()
			return {
				top: rect.top,
				left: rect.left,
				right: rect.right,
				bottom: rect.bottom,
				width: window.innerWidth,
				height: window.innerHeight,
				pageWidth: document.documentElement.scrollWidth,
			}
		})
		expect(geometry.left).toBeGreaterThanOrEqual(8)
		expect(geometry.top).toBeGreaterThanOrEqual(8)
		expect(geometry.right).toBeLessThanOrEqual(geometry.width - 8)
		expect(geometry.bottom).toBeLessThanOrEqual(geometry.height - 8)
		expect(geometry.pageWidth).toBeLessThanOrEqual(geometry.width)
	}).toPass()
}

async function expectContrast(dialog: Locator, theme: "light" | "dark") {
	const colors = await dialog.evaluate(element => {
		const canvas = document.createElement("canvas")
		canvas.width = 1
		canvas.height = 1
		const context = canvas.getContext("2d")!
		const rgb = (value: string) => {
			context.clearRect(0, 0, 1, 1)
			context.fillStyle = value
			context.fillRect(0, 0, 1, 1)
			return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
		}
		const style = getComputedStyle(element)
		const title = element.querySelector("h2")!
		const step = element.querySelector('[aria-live="polite"]')!
		const description = document.getElementById(element.getAttribute("aria-describedby")!)!
		const body = description.querySelector("p")!
		return {
			background: rgb(style.backgroundColor),
			foreground: rgb(style.color),
			title: rgb(getComputedStyle(title).color),
			step: rgb(getComputedStyle(step).color),
			body: rgb(getComputedStyle(body).color),
		}
	})
	const luminance = (values: number[]) => {
		const linear = values.map(value => {
			const channel = value / 255
			return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
		})
		return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722
	}
	const background = luminance(colors.background)
	const contrasts = Object.fromEntries(
		(["foreground", "title", "step", "body"] as const).map(name => {
			const foreground = luminance(colors[name])
			return [
				name,
				(Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05),
			]
		})
	)
	await mkdir(screenshots, { recursive: true })
	await writeFile(
		resolve(screenshots, `mobile-${theme}-text-contrast.json`),
		JSON.stringify({ theme, colors, contrasts }, null, 2)
	)
	for (const [name, ratio] of Object.entries(contrasts))
		expect(ratio, `${theme} tour ${name} text contrast`).toBeGreaterThanOrEqual(4.5)
	if (theme === "dark") expect(background).toBeLessThan(0.1)
	else expect(background).toBeGreaterThan(0.8)
}

test("the clean header launches a real spotlight tour with keyboard and focus protection", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	const writes = await readOnlyWorkspace(page)
	await page.goto(productsPath, { waitUntil: "domcontentloaded" })
	const header = page.locator("header").first()
	await expect(header.getByRole("button", { name: /workflow/i })).toHaveCount(0)
	await expect(header.getByText("Workflow", { exact: true })).toHaveCount(0)
	await expect(header.getByRole("button", { name: "Take a tour", exact: true })).toBeVisible()
	const previousOverflow = await page.evaluate(() => document.body.style.overflow)
	const previousScroll = await page.evaluate(() => ({ top: window.scrollY, left: window.scrollX }))
	const dialog = await openTour(page)
	await expect(
		dialog.getByRole("heading", { name: "Keep catalog and stock work distinct" })
	).toBeVisible()
	await expect.poll(() => isBackgroundInert(page)).toBe(true)
	await expectCardInsideViewport(page, dialog)
	const highlight = page.locator("[data-page-tour-root] svg mask rect[fill=black]")
	await expect(highlight).toBeAttached()
	const spotlight = await highlight.evaluate(element => ({
		x: Number(element.getAttribute("x")),
		y: Number(element.getAttribute("y")),
		width: Number(element.getAttribute("width")),
		height: Number(element.getAttribute("height")),
	}))
	const heading = await page.locator(".psms-module-page h1").boundingBox()
	expect(heading).not.toBeNull()
	expect(spotlight.x).toBeLessThanOrEqual(heading!.x)
	expect(spotlight.y).toBeLessThanOrEqual(heading!.y)
	expect(spotlight.width).toBeGreaterThanOrEqual(heading!.width)
	await mkdir(screenshots, { recursive: true })
	await page.screenshot({ path: resolve(screenshots, "desktop-products-services.png") })
	for (let tab = 0; tab < 10; tab++) {
		await page.keyboard.press(tab % 3 === 0 ? "Shift+Tab" : "Tab")
		expect(
			await page.evaluate(() => Boolean(document.activeElement?.closest("[data-page-tour-dialog]")))
		).toBe(true)
	}
	await page.keyboard.press("ArrowRight")
	await expectStep(dialog, 2)
	await dialog.getByRole("button", { name: "Next", exact: true }).click()
	await expectStep(dialog, 3)
	await expect(
		dialog.getByRole("heading", { name: "Choose the permitted item type" })
	).toBeVisible()
	const actualButton = page.locator(".psms-module-page button").filter({ hasText: /^Add Item$/ })
	await expect(actualButton).toBeVisible()
	const buttonRect = await actualButton.boundingBox()
	await expect(async () => {
		const rect = await highlight.evaluate(element => ({
			x: Number(element.getAttribute("x")),
			y: Number(element.getAttribute("y")),
			width: Number(element.getAttribute("width")),
			height: Number(element.getAttribute("height")),
		}))
		expect(Math.abs(rect.x - (buttonRect!.x - 6))).toBeLessThanOrEqual(2)
		expect(Math.abs(rect.y - (buttonRect!.y - 6))).toBeLessThanOrEqual(2)
		expect(rect.width).toBeGreaterThanOrEqual(buttonRect!.width)
	}).toPass()
	await dialog.getByRole("button", { name: "Back", exact: true }).click()
	await expectStep(dialog, 2)
	await page.keyboard.press("Escape")
	await expect(dialog).toHaveCount(0)
	await expect.poll(() => isBackgroundInert(page)).toBe(false)
	await expect(page.locator("[data-tour-launcher]")).toBeFocused()
	expect(await page.evaluate(() => document.body.style.overflow)).toBe(previousOverflow)
	await expect
		.poll(() => page.evaluate(() => ({ top: window.scrollY, left: window.scrollX })))
		.toEqual(previousScroll)
	expect(writes).toEqual([])
})

test("progress resumes per page, can restart, and starts fresh after completion", async ({
	page,
}) => {
	const writes = await readOnlyWorkspace(page)
	let dialog = await openTour(page, productsPath)
	await dialog.getByRole("button", { name: "Next", exact: true }).click()
	await dialog.getByRole("button", { name: "Next", exact: true }).click()
	await expectStep(dialog, 3)
	await dialog.getByRole("button", { name: "Close tour", exact: true }).click()
	await expect.poll(() => progress(page, productsPath)).toEqual({ step: 2, complete: false })
	await page.locator("[data-tour-launcher]").click()
	dialog = page.locator(dialogSelector)
	await expectStep(dialog, 3)
	await dialog.getByRole("button", { name: "Close tour", exact: true }).click()
	dialog = await openTour(page, "/accounting/inventory-listing")
	await expectStep(dialog, 1)
	await dialog.getByRole("button", { name: "Close tour", exact: true }).click()
	await page.goto(productsPath, { waitUntil: "domcontentloaded" })
	await page.locator("[data-tour-launcher]").click()
	dialog = page.locator(dialogSelector)
	await expectStep(dialog, 3)
	await dialog.getByRole("button", { name: "Restart tour", exact: true }).click()
	await expectStep(dialog, 1)
	expect(await finishTour(dialog)).toBeGreaterThanOrEqual(6)
	await expect.poll(() => progress(page, productsPath)).toEqual({ step: 0, complete: true })
	dialog = await openTour(page)
	await expectStep(dialog, 1)
	await page.keyboard.press("Escape")
	expect(writes).toEqual([])
})

test("a client route change closes the tour and releases inert and scroll locks", async ({
	page,
}) => {
	const writes = await readOnlyWorkspace(page)
	await page.goto(productsPath, { waitUntil: "domcontentloaded" })
	const originalOverflow = await page.evaluate(() => document.body.style.overflow)
	const dialog = await openTour(page)
	await expect.poll(() => isBackgroundInert(page)).toBe(true)
	// Next's supported native-history integration updates usePathname without a document reload.
	await page.evaluate(() => history.pushState({}, "", "/accounting/inventory-listing"))
	await expect(dialog).toHaveCount(0)
	await expect(page.locator("[data-page-tour-root]")).toHaveCount(0)
	await expect.poll(() => isBackgroundInert(page)).toBe(false)
	expect(await page.evaluate(() => document.body.style.overflow)).toBe(originalOverflow)
	await expect(page.locator("[data-tour-launcher]")).toBeEnabled()
	expect(writes).toEqual([])
})

test("BIR, inventory, sales, and setup guides explain their actual pages without submitting actions", async ({
	page,
}) => {
	const writes = await readOnlyWorkspace(page)
	const cases = [
		{ path: "/accounting/bir-forms/1601-c", topic: /compensation|withhold/i },
		{ path: "/accounting/bir-forms/2550q", topic: /vat|quarter|posted/i },
		{ path: "/accounting/inventory-listing", topic: /inventory|count|valuation/i },
		{ path: "/accounting/sales-invoice", topic: /invoice|customer|sales/i },
		{ path: "/accounting/company-profile", topic: /profile|taxpayer|registered/i },
	]
	for (const item of cases) {
		const dialog = await openTour(page, item.path)
		await expect(dialog).toContainText(item.topic)
		await expectCardInsideViewport(page, dialog)
		const visited = await finishTour(dialog)
		expect(visited, item.path).toBeGreaterThanOrEqual(6)
		await expect.poll(() => isBackgroundInert(page)).toBe(false)
	}
	expect(writes).toEqual([])
})

for (const theme of ["light", "dark"] as const) {
	test(`mobile ${theme} mode keeps the tour readable, within the viewport, and above the highlighted page`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" })
		await page.addInitScript(value => localStorage.setItem("theme", value), theme)
		const writes = await readOnlyWorkspace(page)
		const dialog = await openTour(page, productsPath)
		await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`))
		await expectCardInsideViewport(page, dialog)
		await expectContrast(dialog, theme)
		const highlighted = page.locator("[data-page-tour-root] svg mask rect[fill=black]")
		await expect(highlighted).toBeAttached()
		const targetBottom = await highlighted.evaluate(
			element => Number(element.getAttribute("y")) + Number(element.getAttribute("height"))
		)
		const card = await dialog.boundingBox()
		expect(targetBottom).toBeLessThan(card!.y)
		await expect(dialog.locator("h2").locator("..")).toHaveCSS("animation-name", "none")
		await mkdir(screenshots, { recursive: true })
		await page.screenshot({ path: resolve(screenshots, `mobile-${theme}-products-services.png`) })
		await dialog.getByRole("button", { name: "Next", exact: true }).click()
		await expectStep(dialog, 2)
		await expectCardInsideViewport(page, dialog)
		await page.keyboard.press("Escape")
		await expect.poll(() => isBackgroundInert(page)).toBe(false)
		expect(writes).toEqual([])
	})
}

test("an unavailable page control gives centered guidance instead of spotlighting a different action", async ({
	page,
}) => {
	const writes = await readOnlyWorkspace(page)
	await page.goto(productsPath, { waitUntil: "domcontentloaded" })
	// Model a control unavailable in a permission/state variant without changing a stored record.
	await page
		.locator(".psms-module-page button")
		.filter({ hasText: /^Add Item$/ })
		.evaluate(element => {
			element.style.visibility = "hidden"
		})
	const dialog = await openTour(page)
	await dialog.getByRole("button", { name: "Next", exact: true }).click()
	await dialog.getByRole("button", { name: "Next", exact: true }).click()
	await expectStep(dialog, 3)
	await expect(
		dialog.getByRole("heading", { name: "Choose the permitted item type" })
	).toBeVisible()
	await expect(page.locator("[data-page-tour-root] svg mask rect[fill=black]")).toHaveCount(0)
	await expectCardInsideViewport(page, dialog)
	const card = await dialog.boundingBox()
	expect(Math.abs(card!.x + card!.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(2)
	await page.keyboard.press("Escape")
	await expect.poll(() => isBackgroundInert(page)).toBe(false)
	expect(writes).toEqual([])
})

test("named section steps spotlight the real CardTitle and its most specific nested heading", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	const writes = await readOnlyWorkspace(page)
	await page.goto("/account", { waitUntil: "domcontentloaded" })
	const title = page.locator('[data-slot="card-title"]').filter({ hasText: /^Profile Overview$/ })
	await expect(title).toBeVisible()
	expect(await title.evaluate(element => element.tagName)).toBe("DIV")
	const checkSpotlight = async (target: Locator) => {
		const highlight = page.locator("[data-page-tour-root] svg mask rect[fill=black]")
		await expect(highlight).toBeAttached()
		await expect(async () => {
			const expected = await target.boundingBox()
			const actual = await highlight.evaluate(element => ({
				x: Number(element.getAttribute("x")),
				y: Number(element.getAttribute("y")),
				width: Number(element.getAttribute("width")),
				height: Number(element.getAttribute("height")),
			}))
			expect(expected).not.toBeNull()
			expect(Math.abs(actual.x - (expected!.x - 6))).toBeLessThanOrEqual(2)
			expect(Math.abs(actual.y - (expected!.y - 6))).toBeLessThanOrEqual(2)
			expect(Math.abs(actual.width - (expected!.width + 12))).toBeLessThanOrEqual(2)
			expect(Math.abs(actual.height - (expected!.height + 12))).toBeLessThanOrEqual(2)
		}).toPass()
	}
	let dialog = await openTour(page)
	await expect(dialog.getByRole("heading", { name: "Check your account identity" })).toBeVisible()
	await checkSpotlight(title)
	await page.keyboard.press("Escape")
	// A CardTitle can wrap a semantic heading. Exercise the same real card with that DOM variant.
	await title.evaluate(element => {
		const heading = document.createElement("h4")
		heading.textContent = element.textContent
		heading.style.display = "inline-block"
		element.replaceChildren(heading)
	})
	dialog = await openTour(page)
	await expect(dialog.getByRole("heading", { name: "Check your account identity" })).toBeVisible()
	await checkSpotlight(title.locator("h4"))
	await page.keyboard.press("Escape")
	await expect.poll(() => isBackgroundInert(page)).toBe(false)
	expect(writes).toEqual([])
})

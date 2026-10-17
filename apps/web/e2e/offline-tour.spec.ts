import { expect, test } from "@playwright/test"

for (const theme of ["light", "dark"] as const) {
	test(`${theme} offline tour works without a network or changes to local drafts`, async ({
		page,
		context,
	}, testInfo) => {
		await page.addInitScript(value => localStorage.setItem("theme", value), theme)
		await page.emulateMedia({ colorScheme: theme })
		await page.setViewportSize({ width: theme === "dark" ? 390 : 1280, height: 844 })
		await page.goto("/offline", { waitUntil: "domcontentloaded" })
		await expect(
			page.getByRole("heading", { name: "Offline workspace", exact: true })
		).toBeVisible()
		await expect.poll(() => page.evaluate(() => Boolean(window.qacctgOffline))).toBe(true)
		const mutations = await page.evaluate(() => window.qacctgOffline!.listMutations())
		await context.setOffline(true)
		const launcher = page.getByRole("button", { name: "Take a tour", exact: true })
		await launcher.click()
		const tour = page.getByRole("dialog")
		await expect(tour).toBeVisible()
		await expect(tour.getByText("Step 1 of 7", { exact: true })).toBeVisible()
		await expect(tour).toContainText("signed-in company and user")
		await page.keyboard.press("ArrowRight")
		await expect(tour.getByText("Step 2 of 7", { exact: true })).toBeVisible()
		await tour.getByRole("button", { name: "Restart", exact: true }).click()
		await expect(tour.getByText("Step 1 of 7", { exact: true })).toBeVisible()
		for (let index = 1; index < 7; index++)
			await tour.getByRole("button", { name: "Next", exact: true }).click()
		await expect(tour).toContainText("Download unsynced drafts")
		const bounds = await tour.boundingBox()
		expect(bounds!.x).toBeGreaterThanOrEqual(0)
		expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
		expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
		await page.screenshot({ path: testInfo.outputPath(`offline-tour-${theme}.png`) })
		await tour.getByRole("button", { name: "Finish tour", exact: true }).click()
		await expect(tour).not.toBeVisible()
		await expect(launcher).toBeFocused()
		await launcher.click()
		await page.keyboard.press("Escape")
		await expect(tour).not.toBeVisible()
		await expect(launcher).toBeFocused()
		expect(await page.evaluate(() => window.qacctgOffline!.listMutations())).toEqual(mutations)
	})
}

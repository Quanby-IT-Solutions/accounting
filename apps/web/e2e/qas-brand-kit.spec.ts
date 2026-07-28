import { expect, test } from "@playwright/test"

test("public and login surfaces use the QAS logo and source palette", async ({ page }) => {
	await page.goto("/login")

	const loginLogo = page.getByAltText("QAS accounting logo").first()
	await expect(loginLogo).toBeVisible()
	await expect(loginLogo).toHaveAttribute("src", /QAS\.jpeg/)

	const brandTokens = await page.evaluate(() => {
		const styles = getComputedStyle(document.documentElement)
		return {
			navy: styles.getPropertyValue("--brand-navy").trim(),
			red: styles.getPropertyValue("--brand-red").trim(),
			gold: styles.getPropertyValue("--brand-gold").trim(),
		}
	})

	expect(brandTokens).toEqual({
		navy: "#204888",
		red: "#ff4040",
		gold: "#ffc038",
	})

	await page.goto("/")
	const publicLogos = page.getByAltText("QAS accounting logo")
	await expect(publicLogos).toHaveCount(2)
	await expect(publicLogos.first()).toHaveAttribute("src", /QAS\.jpeg/)
})

test("authenticated workspace sidebar uses the QAS logo", async ({ page }) => {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), {
		timeout: 15_000,
	})

	const sidebarLogo = page
		.locator('[data-slot="sidebar"]')
		.getByAltText("QAS accounting logo")
		.first()
	await expect(sidebarLogo).toBeVisible()
	await expect(sidebarLogo).toHaveAttribute("src", /QAS\.jpeg/)
})

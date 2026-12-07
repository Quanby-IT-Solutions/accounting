import { expect, test as setup } from "@playwright/test"

import { AUTH_FILE, SESSION_COOKIE } from "./constants"
import { NORTH_ADMIN, signInAs } from "./fixtures"

/** Signs in once as the seeded North client administrator and stores the session. */
setup("authenticate as the North client administrator", async ({ page }) => {
	await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	const cookies = await page.context().cookies()
	expect(cookies.some(c => SESSION_COOKIE.test(c.name)), "sign-in returned no session cookie").toBe(true)
	await page.context().storageState({ path: AUTH_FILE })
})

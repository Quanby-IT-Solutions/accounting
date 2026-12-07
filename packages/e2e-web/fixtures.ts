import fs from "node:fs"

import { expect, type Locator, type Page } from "@playwright/test"

import { DEMO_ACCOUNTS_FILE } from "./constants"

export type DemoAccount = { id: string; email: string; name: string; company: string; access: string; password: string }

/**
 * A seeded demo account, by display name (see `packages/db/src/invoicing-demo-config.ts`).
 * The password is used only to fill the form; it is never printed.
 */
export function demoAccount(name: string): DemoAccount {
	if (!fs.existsSync(DEMO_ACCOUNTS_FILE)) {
		throw new Error(
			`No demo credentials at ${DEMO_ACCOUNTS_FILE}. Run the full harness (pnpm --filter @repo/e2e-web e2e), ` +
				"or seed a disposable invoicing database with seed:invoicing --credentials-file pointing at that path."
		)
	}
	const file = JSON.parse(fs.readFileSync(DEMO_ACCOUNTS_FILE, "utf8")) as { purpose: string; accounts: DemoAccount[] }
	if (file.purpose !== "quanby-invoicing-demo") throw new Error("Unexpected credentials file")
	const account = file.accounts.find(row => row.name === name)
	if (!account) throw new Error(`Demo account "${name}" is not in the credentials file`)
	return account
}

/**
 * Types a secret without it appearing in Playwright step titles, which `fill()`
 * includes in the HTML report CI uploads. Sets the value through the native
 * setter and fires `input`, which React's onChange listens to.
 */
async function fillSecret(input: Locator, value: string) {
	await input.evaluate((element, secret) => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
		setter.call(element, secret)
		element.dispatchEvent(new Event("input", { bubbles: true }))
	}, value)
}

export const NORTH_ADMIN = "North Client Administrator"

/** Fills the real login form. Waits for the request to finish, not for any navigation. */
export async function submitSignIn(page: Page, email: string, password: string) {
	await page.goto("/login")
	// Scope to the sign-in form; the forgot-password dialog has its own #email.
	const submit = page.getByRole("button", { name: "Sign in with email" })
	const form = page.locator("form").filter({ has: submit })
	await form.locator("#email").fill(email)
	await fillSecret(form.locator("#password"), password)
	const response = page.waitForResponse(
		res => res.url().includes("/auth/sign-in/email") && res.request().method() === "POST"
	)
	await submit.click()
	return response
}

export async function signInAs(page: Page, name: string) {
	const account = demoAccount(name)
	const response = await submitSignIn(page, account.email, account.password)
	expect(response.status(), "sign-in should succeed").toBe(200)
	return account
}

import { randomBytes, randomUUID } from "node:crypto"
import { expect, test, type Page, type Response } from "@playwright/test"

import { NORTH_ADMIN, signInAs } from "../fixtures"

/**
 * E2E-5: the invoice journey a cashier runs every day, on the demo seed's North
 * company. A new invoice is saved as a draft with no number; posting gives the
 * number (owner, 2026-12-17). Money is compared as decimal strings (P05) and the
 * number comes from the server (P07).
 *
 * Buyer-link tokens and PDF URLs are kept out of step titles (P14): the buyer
 * page is opened with `location.assign` inside `evaluate`, whose argument is
 * not printed in the report.
 */
const NORTH_BRANCH = /North Branch/
const NORTH_SERIES = /^SI-B001-\d+$/

type IssuedInvoice = {
	id: number
	invoiceNo: string | null
	status: string
	postingStatus: string
	totalAmountDue: string
	netAmount: string
	vatableAmount: string
	outputVatAmount: string
}

type StoredDocument = { id: string; kind: string; status: string; documentNumber: string }

/** "1234.50" → "1,234.50", without going through a JavaScript number (P05). */
function groupedMoney(value: string): string {
	const [whole = "0", cents = "00"] = value.split(".")
	return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents.padEnd(2, "0")}`
}

async function chooseBranch(page: Page) {
	const select = page.getByLabel("Branch workspace").first()
	await expect(select).toBeEnabled()
	await select.click()
	await page.getByRole("option", { name: NORTH_BRANCH }).click()
	const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Change branch" })
	if (await confirm.isVisible().catch(() => false)) await confirm.click()
	await expect(select).toContainText(NORTH_BRANCH)
}

/** Opens a Select or combobox and picks the first option that matches, or else the first option. */
async function pickOption(page: Page, label: string, preferred?: RegExp) {
	await page.getByLabel(label, { exact: true }).click()
	const options = page.getByRole("option")
	await expect(options.first()).toBeVisible()
	const match = preferred ? options.filter({ hasText: preferred }) : options
	await ((await match.count()) ? match.first() : options.first()).click()
}

async function openRowAction(page: Page, invoiceNo: string, action: string) {
	await page.getByRole("button", { name: `Actions for ${invoiceNo}` }).click()
	await page
		.getByRole("dialog", { name: `Actions for ${invoiceNo}` })
		.getByRole("button", { name: action })
		.click()
}

test("a client administrator issues an invoice, gets its PDF and shares a buyer link", async ({
	page,
	browser,
	context,
}) => {
	test.setTimeout(240_000)
	await context.grantPermissions(["clipboard-read", "clipboard-write"])
	const customer = `E2E5 Buyer ${randomUUID().slice(0, 8)}`

	await signInAs(page, NORTH_ADMIN)
	await page.waitForURL(url => !url.pathname.startsWith("/login"))
	await page.goto("/accounting/sales-invoice")
	await chooseBranch(page)

	let issued!: IssuedInvoice
	let dialogText = ""
	let draftId = 0
	await test.step("save one invoice as a draft", async () => {
		await page
			.getByRole("button", { name: /^Create / })
			.first()
			.click()
		const dialog = page
			.getByRole("dialog")
			.filter({ has: page.getByRole("button", { name: "Save as Draft" }) })
		await expect(dialog).toBeVisible()

		await dialog.locator("#invoice-customer-name").fill(customer)
		await dialog.locator("#invoice-customer-address").fill("1 E2E Street, Quezon City")
		await dialog.getByLabel("Articles line 1", { exact: true }).fill("E2E5 consulting hour")
		await dialog.getByLabel("Quantity line 1", { exact: true }).fill("2")
		await dialog.getByLabel("Unit price line 1", { exact: true }).fill("150.00")
		if (await dialog.getByLabel("Unit line 1", { exact: true }).isVisible())
			await pickOption(page, "Unit line 1")
		await pickOption(page, "Tax treatment line 1", /vatable/i)
		await expect(dialog.getByTestId("invoice-line-0-effective-tax-treatment")).not.toContainText(
			/not set|unconfirmed|select/i
		)

		await expect(dialog.locator("#invoice-number")).toHaveCount(0)
		dialogText = (await dialog.innerText()).replace(/\s+/g, " ")
		const created = page.waitForResponse(
			(res: Response) =>
				res.request().method() === "POST" &&
				new URL(res.url()).pathname === "/api/v1/sales-invoice-official-receipt/invoices"
		)
		await dialog.getByRole("button", { name: "Save as Draft" }).click()
		const response = await created
		expect(response.status(), await response.text()).toBeLessThan(300)
		const saved = (await response.json()) as IssuedInvoice
		expect(saved.status).toBe("draft")
		expect(saved.invoiceNo).toBeNull()
		draftId = saved.id
		await expect(dialog).toBeHidden()
	})

	await test.step("the draft has no number until it is posted", async () => {
		await page.getByPlaceholder("Invoice no., transaction no., or customer").fill(customer)
		const row = page.getByRole("row").filter({ hasText: customer })
		await expect(row).toHaveCount(1)
		await expect(row).toContainText("No number yet")
		await expect(row).toContainText(/draft/i)
		await expect(row).not.toContainText(/SI-B001-/)
		const posted = page.waitForResponse(
			(res: Response) =>
				res.request().method() === "POST" &&
				/\/sales-invoice-official-receipt\/invoices\/\d+\/post$/.test(new URL(res.url()).pathname)
		)
		await openRowAction(page, `draft ${draftId}`, "Post")
		const response = await posted
		expect(response.status(), await response.text()).toBeLessThan(300)
		issued = (await response.json()) as IssuedInvoice
	})

	await test.step("the server numbered and posted it, with the totals the form showed", async () => {
		expect(issued.postingStatus).toBe("posted")
		expect(issued.invoiceNo).toMatch(NORTH_SERIES)
		for (const amount of [issued.totalAmountDue, issued.outputVatAmount, issued.vatableAmount]) {
			expect(amount).toMatch(/^\d+\.\d{2}$/)
			expect(dialogText, `the form previewed ${amount}`).toContain(groupedMoney(amount))
		}
	})

	const invoiceNo = issued.invoiceNo!
	await test.step("it is listed as posted", async () => {
		await page.getByPlaceholder("Invoice no., transaction no., or customer").fill(invoiceNo)
		const row = page.getByRole("row").filter({ hasText: invoiceNo })
		await expect(row).toHaveCount(1)
		await expect(row).toContainText(customer)
		await expect(row).toContainText(groupedMoney(issued.totalAmountDue))
		await expect(row).toContainText(/posted|issued|paid|unpaid/i)
	})

	await test.step("the saved PDF is prepared and opens", async () => {
		let ready: StoredDocument | undefined
		await expect
			.poll(
				async () => {
					const list = await page.request.get(`/api/v1/accounting/documents?invoiceId=${issued.id}`)
					if (!list.ok()) return `HTTP ${list.status()}`
					const { documents } = (await list.json()) as { documents: StoredDocument[] }
					ready = documents.find(item => item.kind === "invoice" && item.status === "ready")
					return ready ? "ready" : (documents[0]?.status ?? "none")
				},
				{ timeout: 90_000, intervals: [2_000, 5_000] }
			)
			.toBe("ready")
		expect(ready!.documentNumber).toBe(invoiceNo)
		const content = await page.request.get(`/api/v1/accounting/documents/${ready!.id}/content`)
		expect(content.status()).toBe(200)
		expect(content.headers()["content-type"]).toContain("application/pdf")
		expect((await content.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-")

		await openRowAction(page, invoiceNo, "View")
		await expect(page.locator('iframe[title="Saved invoice PDF"]')).toBeVisible({ timeout: 60_000 })
		await page.keyboard.press("Escape")
	})

	await test.step("a buyer opens the link without signing in", async () => {
		const linkResponse = page.waitForResponse(
			res =>
				res.request().method() === "POST" &&
				new URL(res.url()).pathname === "/api/v1/einvoice/buyer-link"
		)
		await openRowAction(page, invoiceNo, "Copy buyer link")
		const link = await linkResponse
		expect(link.status()).toBe(200)
		const { buyerUrl, invoiceNo: sharedNo } = (await link.json()) as {
			buyerUrl: string
			invoiceNo: string
		}
		expect(sharedNo).toBe(invoiceNo)
		const target = new URL(buyerUrl)
		const buyerPath = `${target.pathname}${target.search}${target.hash}`
		expect(target.pathname).toMatch(/^\/buyer-invoice\//)

		const buyer = await browser.newContext()
		try {
			const buyerPage = await buyer.newPage()
			await buyerPage.goto("/login")
			await buyerPage.evaluate(path => window.location.assign(path), buyerPath)
			await expect(buyerPage.getByText(`Invoice ${invoiceNo}`).first()).toBeVisible({
				timeout: 60_000,
			})
			await expect(buyerPage.getByText(/This link expires/)).toHaveCount(0)
			await expect(buyerPage.locator(`iframe[title="Invoice ${invoiceNo}"]`)).toBeVisible({
				timeout: 60_000,
			})
			expect(await buyer.cookies(), "the buyer page sets no session cookie").not.toContainEqual(
				expect.objectContaining({ name: expect.stringMatching(/session_token/) })
			)
		} finally {
			await buyer.close()
		}
	})
})

test("a wrong buyer token shows the invalid-link page and the API returns 404", async ({
	page,
}) => {
	const token = randomBytes(24).toString("base64url")
	const api = await page.request.get(`/api/v1/einvoice/buyer/${token}`)
	expect(api.status()).toBe(404)
	await page.goto("/login")
	await page.evaluate(path => window.location.assign(path), `/buyer-invoice/${token}`)
	// The page uses TanStack Query's default retries (three, with backoff of
	// about 1, 2 and 4 seconds), so the message appears after roughly 7 seconds.
	await expect(page.getByText("This invoice link is invalid or has expired.")).toBeVisible({
		timeout: 20_000,
	})
})

// New buyer links do not expire; only links made before 2026-12-17 do, and one
// can't be produced inside a run without changing app code. Not covered
// anywhere yet; see docs/CRITICAL-JOURNEYS.md.
test.fixme("an expired buyer link shows the invalid-link page", async () => {})

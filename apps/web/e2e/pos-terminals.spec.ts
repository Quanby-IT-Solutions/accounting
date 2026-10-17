import { expect, test } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test("POS Terminals shows the persisted registry after reload", async ({ page }) => {
	test.setTimeout(90_000)
	await loginToBirWorkspace(page)
	await page.route("**/api/v1/pos-terminals", route =>
		route.fulfill({
			json: {
				records: [
					{
						id: "999",
						referenceNo: "POS-TEST-001",
						status: "Active",
						terminalCode: "TEST-TRAINING-TERMINAL",
						branch: "Test Branch",
						machineIdentificationNo: "TEST-MIN",
						serialNo: "TEST-SERIAL",
						invoiceSeries: "-",
						trainingMode: "Enabled",
						onlineStatus: "Offline",
						softwareVersion: "1.0.0",
						notes: "Test only",
					},
				],
			},
		})
	)
	await page.route("**/api/v1/branches", route =>
		route.fulfill({ json: { records: [{ id: "999", name: "Test Branch", status: "Active" }] } })
	)
	await page.goto("/accounting/pos-terminals")
	await expect(page.getByRole("heading", { name: "POS Terminals", exact: true })).toBeVisible({
		timeout: 20000,
	})
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(page).toHaveURL(/\/accounting\/pos-terminals$/)
	const main = page.locator('[data-slot="sidebar-inset"]')
	await expect(main.getByRole("heading", { name: "POS Terminals", exact: true })).toBeVisible()
	await expect(main.getByRole("row").filter({ hasText: "TEST-TRAINING-TERMINAL" })).toContainText(
		"Enabled"
	)
	await expect(main.getByRole("button", { name: /Add POS Terminal/ })).toBeVisible()
})

test("POS terminal create, edit, archive and restore await normal persistence", async ({
	page,
}) => {
	test.setTimeout(90_000)
	await loginToBirWorkspace(page)
	let records: Array<Record<string, string>> = []
	let rejectSave = true
	await page.route("**/api/v1/branches", route =>
		route.fulfill({ json: { records: [{ id: "999", name: "Test Branch", status: "Active" }] } })
	)
	await page.route("**/api/v1/pos-terminals", route => {
		if (route.request().method() === "GET") return route.fulfill({ json: { records } })
		if (rejectSave)
			return route.fulfill({
				status: 503,
				json: { message: "Terminal save unavailable. Retry this record." },
			})
		const { mode: _mode, ...input } = route.request().postDataJSON() as Record<string, string>
		const record = { ...input, id: input.id || "999", referenceNo: "POS-TEST-999" }
		records = [record]
		return route.fulfill({ json: { ok: true } })
	})
	await page.goto("/accounting/pos-terminals")
	const main = page.locator('[data-slot="sidebar-inset"]')
	await main.getByRole("button", { name: "Add POS Terminal", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await dialog.getByLabel(/^Terminal Code/).fill("TEST-PERSISTED-POS")
	await dialog.getByLabel(/^Branch/).selectOption("Test Branch")
	await dialog.getByLabel(/^Machine Identification Number/).fill("TEST-PERSISTED-MIN")
	await dialog.getByLabel(/^Serial Number/).fill("TEST-PERSISTED-SERIAL")
	await dialog.getByRole("button", { name: "Add POS Terminal", exact: true }).click()
	await expect(dialog.getByText("Terminal save unavailable. Retry this record.")).toBeVisible()
	expect(records).toHaveLength(0)
	rejectSave = false
	await dialog.getByRole("button", { name: "Add POS Terminal", exact: true }).click()
	await expect(dialog).toBeHidden()
	await page.reload({ waitUntil: "domcontentloaded" })
	const row = main.getByRole("row").filter({ hasText: "TEST-PERSISTED-POS" })
	await expect(row).toContainText("Enabled")
	await row.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "Edit", exact: true }).click()
	await dialog.getByLabel("Notes", { exact: true }).fill("Updated persisted terminal notes")
	await dialog.getByRole("button", { name: "Save Changes", exact: true }).click()
	await expect(dialog).toBeHidden()
	await page.reload({ waitUntil: "domcontentloaded" })
	expect(records[0]?.notes).toBe("Updated persisted terminal notes")
	await row.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "Archive", exact: true }).click()
	await dialog.getByRole("button", { name: "Archive", exact: true }).click()
	await expect(dialog).toBeHidden()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(row).toContainText("Archived")
	await row.getByRole("button", { name: "Open menu" }).click()
	await page.getByRole("menuitem", { name: "Restore", exact: true }).click()
	await dialog.getByRole("button", { name: "Restore", exact: true }).click()
	await expect(dialog).toBeHidden()
	await page.reload({ waitUntil: "domcontentloaded" })
	await expect(row).toContainText("Draft")
	expect(records[0]?.status).toBe("Draft")
})

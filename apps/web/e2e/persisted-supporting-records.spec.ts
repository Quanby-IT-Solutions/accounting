import { expect, test } from "@playwright/test"

import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

for (const module of [
	{
		slug: "schedules",
		shortTitle: "Schedules",
		field: "Schedule Type",
		value: "DEMO saved inventory reconciliation",
		fields: {
			"Reporting Period": "October 2026",
			"Owner": "Accounting team",
			"Due Date": "2026-10-31",
		},
		oldSample: "Fixed Asset Rollforward",
	},
	{
		slug: "backup-disaster-recovery",
		shortTitle: "Backup and DR",
		field: "Job No.",
		value: "DEMO planned recovery exercise",
		fields: {
			"Backup Type": "Planned restore drill",
			"Storage Target": "Test environment to be selected",
			"RPO / RTO": "Targets awaiting review",
		},
		oldSample: "BKP-NIGHTLY-0608",
	},
] as const) {
	test(`${module.slug} awaits save success and persists create/edit/delete across reload`, async ({
		page,
	}) => {
		test.setTimeout(90_000)
		await loginToBirWorkspace(page)
		let records: Array<Record<string, string>> = []
		let failSave = true
		let mutation = 0
		await page.route(`**/api/v1/accounting-records/${module.slug}`, async route => {
			const method = route.request().method()
			if (method === "GET") return route.fulfill({ json: { records } })
			const input = route.request().postDataJSON() as Record<string, string>
			if (method === "DELETE") {
				records = records.filter(record => record.id !== input.id)
				return route.fulfill({ json: { deleted: true } })
			}
			if (failSave)
				return route.fulfill({
					status: 503,
					json: { message: "Save unavailable; retry your record." },
				})
			mutation += 1
			const record = {
				...input,
				id: input.id ?? "a05675a4-3fad-451b-bec5-1ada2ca3e438",
				referenceNo: "DEMO-SAVED-001",
				createdAt: "2026-10-17T00:00:00.000Z",
				updatedAt: `2026-10-17T00:00:0${mutation}.000Z`,
			}
			records = [record, ...records.filter(existing => existing.id !== record.id)]
			return route.fulfill({ status: 201, json: { record } })
		})
		await page.goto(`/accounting/${module.slug}`)
		await expect(page.getByText(module.oldSample, { exact: true })).toHaveCount(0)
		await page.getByRole("button", { name: `Create ${module.shortTitle}`, exact: true }).click()
		const dialog = page.getByRole("dialog")
		await dialog
			.getByLabel(new RegExp(`^${module.field.replaceAll(".", "\\.")}`))
			.fill(module.value)
		for (const [label, value] of Object.entries(module.fields))
			await dialog.getByLabel(new RegExp(`^${label}`)).fill(value)
		await dialog
			.getByLabel("Notes", { exact: true })
			.fill("Demonstration record only. No backup or restore has been performed.")
		await dialog.getByRole("button", { name: `Save ${module.shortTitle}`, exact: true }).click()
		await expect(dialog.getByText("Save unavailable; retry your record.")).toBeVisible()
		await expect(dialog).toBeVisible()
		expect(records).toHaveLength(0)
		failSave = false
		await dialog.getByRole("button", { name: `Save ${module.shortTitle}`, exact: true }).click()
		await expect(dialog).toBeHidden()
		await page.reload()
		const row = page.getByRole("row").filter({ hasText: module.value })
		await expect(row).toBeVisible()
		await row.getByRole("button", { name: "Open menu" }).click()
		await page.getByRole("menuitem", { name: "Edit", exact: true }).click()
		await dialog
			.getByLabel(new RegExp(`^${module.field.replaceAll(".", "\\.")}`))
			.fill(`${module.value} updated`)
		await dialog.getByRole("button", { name: `Save ${module.shortTitle}`, exact: true }).click()
		await expect(dialog).toBeHidden()
		await page.reload()
		const updated = page.getByRole("row").filter({ hasText: `${module.value} updated` })
		await expect(updated).toBeVisible()
		expect(records).toHaveLength(1)
		expect(records[0]?.updatedAt).toBe("2026-10-17T00:00:02.000Z")
		await updated.getByRole("button", { name: "Open menu" }).click()
		await page.getByRole("menuitem", { name: "Delete", exact: true }).click()
		await dialog.getByRole("button", { name: "Delete", exact: true }).click()
		await expect(dialog).toBeHidden()
		await page.reload()
		await expect(page.getByRole("row").filter({ hasText: module.value })).toHaveCount(0)
		expect(records).toHaveLength(0)
	})
}

test("supporting record load failures remain visible with retry and creation disabled", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	await page.route("**/api/v1/accounting-records/schedules", route =>
		route.fulfill({ status: 500, json: { message: "Schedules could not be loaded." } })
	)
	await page.goto("/accounting/schedules")
	await expect(
		page.getByRole("alert").filter({ hasText: "Schedules could not be loaded." })
	).toBeVisible()
	await expect(page.getByRole("button", { name: "Create Schedules", exact: true })).toBeDisabled()
	await expect(page.getByRole("button", { name: "Retry loading records" })).toBeVisible()
})

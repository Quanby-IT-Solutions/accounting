import { expect, test } from "@playwright/test"

import {
	BIR_FORM_CATALOG,
	birFormPath,
	getBirFormGroups,
} from "../features/accounting-fmis/bir-form-catalog"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"

test.beforeEach(async ({ page }) => {
	await loginToBirWorkspace(page)
})

test("lists every implemented form as a dedicated page", async ({ page }) => {
	await page.goto("/accounting/bir-forms")
	await expect(page.getByRole("heading", { name: "BIR Forms", exact: true })).toBeVisible()
	const directory = page.getByRole("table", { name: "Available BIR forms", exact: true })
	await expect(directory).toBeVisible()
	await expect(directory.locator("tbody > tr")).toHaveCount(BIR_FORM_CATALOG.length)
	await expect(directory.getByRole("columnheader", { name: "Category", exact: true })).toBeVisible()

	for (const form of BIR_FORM_CATALOG) {
		const row = directory.getByRole("row").filter({
			has: page.getByRole("cell", { name: form.formNo, exact: true }),
		})
		const group = getBirFormGroups().find(category =>
			category.forms.some(candidate => candidate.slug === form.slug)
		)!
		await expect(row).toContainText(form.shortTitle)
		await expect(row).toContainText(form.description)
		await expect(row).toContainText(form.frequency)
		await expect(row).toContainText(group.shortTitle)
		await expect(row.getByRole("link", { name: "Open Form" })).toHaveAttribute(
			"href",
			birFormPath(form.slug)
		)
	}
})

test("shows every BIR form in the sidebar with its filing frequency", async ({ page }) => {
	await page.goto("/accounting/bir-forms")
	const sidebar = page.locator('[data-sidebar="sidebar"]')
	await expect(sidebar.getByRole("link", { name: "All BIR Forms", exact: true })).toHaveAttribute(
		"href",
		"/accounting/bir-forms"
	)

	for (const group of getBirFormGroups()) {
		await expect(sidebar.getByText(group.shortTitle, { exact: true })).toBeVisible()
		for (const form of group.forms) {
			const link = sidebar.locator(`a[href="${birFormPath(form.slug)}"]`)
			await expect(link).toBeVisible()
			await expect(link).toContainText(form.formNo)
			await expect(link).toHaveAttribute("title", new RegExp(form.frequency))
		}
	}

	await sidebar.locator('a[href="/accounting/bir-forms/1601-c"]').click()
	await expect(page).toHaveURL(/\/accounting\/bir-forms\/1601-c$/, { timeout: 30_000 })
	await expect(
		page.getByRole("heading", {
			name: "BIR Form No. 1601-C - Monthly Remittance Return",
			exact: true,
		})
	).toBeVisible()
})

test("keeps the BIR directory usable on a narrow screen", async ({ page }) => {
	test.setTimeout(60_000)
	await page.setViewportSize({ width: 390, height: 844 })
	await page.goto("/accounting/bir-forms")
	await expect(page.getByRole("heading", { name: "BIR Forms", exact: true })).toBeVisible()
	const directory = page.getByRole("table", { name: "Available BIR forms", exact: true })
	await expect(directory).toBeVisible()
	const hasPageOverflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth
	)
	expect(hasPageOverflow).toBe(false)
	const vatRow = directory.getByRole("row").filter({
		has: page.getByRole("cell", { name: "2550Q", exact: true }),
	})
	await vatRow.getByRole("link", { name: "Open Form", exact: true }).click()
	await expect(page).toHaveURL(/\/accounting\/bir-forms\/2550q$/, { timeout: 30_000 })
})

test("opens each form on its own records workspace", async ({ page }) => {
	test.setTimeout(120_000)
	for (const form of BIR_FORM_CATALOG) {
		await page.goto(birFormPath(form.slug))
		await expect(page.getByRole("heading", { name: form.title, exact: true })).toBeVisible()
		if (form.slug === "0605") {
			await expect(
				page.getByRole("button", { name: "Manual 0605 payment", exact: true })
			).toBeVisible()
			await expect(
				page.getByRole("table", { name: "Form 0605 payment records", exact: true })
			).toBeVisible()
		} else if (form.slug === "2550q") {
			await expect(
				page.getByRole("button", { name: /^(?:Generate from posted books|View saved return)$/ })
			).toBeVisible()
			await expect(page.getByRole("combobox", { name: "2550Q return period" })).toBeVisible()
			await expect(page.getByText("View book totals", { exact: true })).toBeVisible()
		} else {
			await expect(
				page.getByRole("button", {
					name: `Create BIR Form ${form.formNo}`,
					exact: true,
				})
			).toBeVisible()
		}
		await expect(page.getByText("Total Records", { exact: true })).not.toBeVisible()
		await expect(page.getByText("Template Revision", { exact: true })).not.toBeVisible()
		await expect(page.getByLabel("Search", { exact: true })).toBeVisible()
		await expect(
			page.locator(".psms-module-surface").locator('[data-slot="card"]:visible')
		).toHaveCount(1)
	}
})

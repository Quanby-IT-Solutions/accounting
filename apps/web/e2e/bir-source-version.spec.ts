import { expect, test, type Page } from "@playwright/test"

import { birCalendarQuarterPeriods } from "../features/bir-compliance/lib/form-draft"
import { birSourceIssue } from "../features/bir-compliance/lib/source-validation"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

test.setTimeout(60_000)

const OLD_REPORT_ID = 88001
const NEW_REPORT_ID = 88002
const FORM_ID = 987654
const period = birCalendarQuarterPeriods()[1]!

function sourceReport(overrides: Partial<ReturnType<typeof sourceBase>> = {}) {
	return { ...sourceBase(), ...overrides }
}

function sourceBase() {
	return {
		id: OLD_REPORT_ID,
		companyId: "source-validation-test-company",
		branchId: null as number | null,
		reportType: "2551Q",
		periodStart: period.periodStart,
		periodEnd: period.periodEnd,
		status: "generated",
		filters: {},
		summary: { calculationVersion: "exact-cent-v2", sourceCount: 2 } as Record<string, unknown>,
		sourceHash: "source-version-test",
		outputPath: null,
		generatedById: null,
		generatedAt: `${period.periodEnd}T00:00:00.000Z`,
		lines: [],
	}
}

test("accepts current company-wide VAT and percentage-tax calculation snapshots", () => {
	for (const formType of ["2550Q", "2551Q"]) {
		expect(
			birSourceIssue(sourceReport({ reportType: formType }), OLD_REPORT_ID, formType)
		).toBeNull()
	}
})

test("rejects obsolete, mismatched, voided, branch-scoped and wrong-type source snapshots", () => {
	for (const summary of [{}, { calculationVersion: "exact-cent-v1" }]) {
		expect(birSourceIssue(sourceReport({ summary }), OLD_REPORT_ID, "2551Q")).toMatch(
			/older calculation snapshot/i
		)
	}
	expect(birSourceIssue(sourceReport(), NEW_REPORT_ID, "2551Q")).toMatch(/could not be verified/i)
	expect(birSourceIssue(sourceReport({ status: "voided" }), OLD_REPORT_ID, "2551Q")).toMatch(
		/voided/i
	)
	expect(birSourceIssue(sourceReport({ branchId: 7 }), OLD_REPORT_ID, "2551Q")).toMatch(
		/company-wide/i
	)
	expect(birSourceIssue(sourceReport({ reportType: "2550Q" }), OLD_REPORT_ID, "2551Q")).toMatch(
		/does not match/i
	)
})

test("0605 requires a current finalized or filed VAT or percentage-tax source", () => {
	for (const reportType of ["2550Q", "2551Q"]) {
		for (const status of ["finalized", "submitted"]) {
			expect(birSourceIssue(sourceReport({ reportType, status }), OLD_REPORT_ID, "0605")).toBeNull()
		}
		for (const status of ["draft", "generated", "reviewed"]) {
			expect(birSourceIssue(sourceReport({ reportType, status }), OLD_REPORT_ID, "0605")).toMatch(
				/finalized/i
			)
		}
	}
	expect(
		birSourceIssue(
			sourceReport({ reportType: "1601-C", status: "finalized" }),
			OLD_REPORT_ID,
			"0605"
		)
	).toMatch(/VAT or percentage-tax/i)
	expect(
		birSourceIssue(sourceReport({ status: "finalized", summary: {} }), OLD_REPORT_ID, "0605")
	).toMatch(/older calculation snapshot/i)
})

function validForm() {
	const data = structuredClone(samples["2551q"])
	data.periodType = "calendar"
	data.yearEndedMonth = "12"
	data.yearEndedYear = period.periodEnd.slice(0, 4)
	data.quarter = ["first", "second", "third", "fourth"][Number(period.key.at(-1)) - 1]!
	const paymentDate = new Date(`${period.periodEnd}T00:00:00Z`)
	paymentDate.setUTCDate(paymentDate.getUTCDate() + 25)
	data.paymentRows = data.paymentRows.map(row => ({
		...row,
		date: paymentDate.toISOString().slice(0, 10),
	}))
	return data
}

async function installSourceMocks(page: Page, initialReport = sourceReport({ summary: {} })) {
	let data = validForm()
	let reportId = OLD_REPORT_ID
	let report = initialReport
	const writes: Record<string, unknown>[] = []
	const prefills: Record<string, unknown>[] = []
	const reportReads: number[] = []
	const fresh = structuredClone(data)
	// A refreshed source changes the schedule while keeping its total tax equal,
	// so recorded payment evidence remains valid and can be checked unchanged.
	fresh.scheduleRows[0]!.taxableAmount = "600000.00"
	fresh.scheduleRows[0]!.taxDue = "18000.00"
	fresh.scheduleRows[1]!.taxableAmount = "200000.00"
	fresh.scheduleRows[1]!.taxDue = "6000.00"
	fresh.creditablePercentageTaxWithheld = "0.00"
	fresh.taxPaidPreviously = "0.00"
	fresh.otherTaxCreditAmount = "0.00"
	fresh.surcharge = "0.00"
	fresh.interest = "0.00"
	fresh.compromise = "0.00"
	fresh.individualSignatory = { name: "", title: "", tin: "" }
	fresh.nonIndividualSignatory = { name: "", title: "", tin: "" }
	const record = () => ({
		id: FORM_ID,
		companyId: "source-validation-test-company",
		branchId: null,
		reportRunId: reportId,
		formType: "2551Q",
		formVersion: "current",
		formNumber: "TEST-2551Q-SOURCE-001",
		filingYear: Number(data.yearEndedYear),
		periodStart: period.periodStart,
		periodEnd: period.periodEnd,
		taxpayerTin: data.taxpayerTin,
		taxpayerName: data.taxpayerName,
		status: "generated",
		formData: data,
		templatePath: "/bir-forms/2551Q.pdf",
		outputPath: null,
		createdById: null,
		updatedById: null,
		filedAt: null,
		createdAt: `${period.periodEnd}T00:00:00.000Z`,
		updatedAt: `${period.periodEnd}T00:00:00.000Z`,
	})

	await page.route("**/api/setup/module-records?module=company-profile", route =>
		route.fulfill({ json: { records: [{ businessTaxRegime: "non_vat" }] } })
	)
	await page.route("**/api/v1/bir-reports/*", route => {
		const id = Number(new URL(route.request().url()).pathname.split("/").at(-1))
		reportReads.push(id)
		return route.fulfill({
			json: id === NEW_REPORT_ID ? sourceReport({ id: NEW_REPORT_ID }) : report,
		})
	})
	await page.route("**/api/v1/bir-forms**", async route => {
		const request = route.request()
		const path = new URL(request.url()).pathname
		if (path === "/api/v1/bir-forms/prefill" && request.method() === "POST") {
			prefills.push(request.postDataJSON() as Record<string, unknown>)
			return route.fulfill({
				json: {
					supported: true,
					reason: null,
					reportRun: sourceReport({ id: NEW_REPORT_ID }),
					formData: fresh,
				},
			})
		}
		if (path === "/api/v1/bir-forms" && request.method() === "GET") {
			return route.fulfill({ json: [record()] })
		}
		if (path === "/api/v1/bir-forms" && request.method() === "POST") {
			const body = request.postDataJSON() as Record<string, unknown>
			writes.push(body)
			data = body.formData as typeof data
			reportId = Number(body.reportRunId)
			return route.fulfill({ json: record() })
		}
		return route.fallback()
	})
	return {
		writes,
		prefills,
		reportReads,
		fresh,
		original: structuredClone(data),
		setReport: (value: typeof report) => {
			report = value
		},
	}
}

async function openRecord(page: Page) {
	await page.goto("/accounting/bir-forms/2551q", { waitUntil: "domcontentloaded" })
	const row = page.getByRole("row").filter({ hasText: "TEST-2551Q-SOURCE-001" })
	await expect(row).toBeVisible()
	await row.getByRole("button", { name: /^(?:Edit|Open Form|Open)$/ }).click()
	return page.getByRole("dialog")
}

test("a saved 2551Q with an older calculation cannot preview or download a filled PDF", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const mock = await installSourceMocks(page)
	const dialog = await openRecord(page)
	await expect(dialog.getByText(/older calculation snapshot/i)).toBeVisible()
	await expect(dialog.getByRole("button", { name: "Fill & Download PDF" })).toBeDisabled()
	await expect(dialog.getByTitle("BIR Form 2551Q PDF preview")).toHaveCount(0)
	expect(mock.reportReads).toContain(OLD_REPORT_ID)
	expect(mock.writes).toHaveLength(0)
})

test("2551Q refresh replaces its source reference and preserves manual credits, penalties, payment evidence and signatures", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const mock = await installSourceMocks(page)
	await page.goto("/accounting/bir-forms/2551q", { waitUntil: "domcontentloaded" })
	await page.getByRole("button", { name: "Create BIR Form 2551Q", exact: true }).click()
	let dialog = page.getByRole("dialog")
	await expect(
		dialog.getByLabel("15 Creditable Percentage Tax Withheld", { exact: true })
	).toHaveValue(mock.original.creditablePercentageTaxWithheld)
	await expect(dialog.getByLabel("Taxable Amount Row 1", { exact: true })).toHaveValue("500000.00")
	expect(mock.prefills).toHaveLength(0)
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click()

	await page.getByRole("button", { name: "Refresh from posted books", exact: true }).click()
	dialog = page.getByRole("dialog")
	await expect(dialog.getByLabel("Taxable Amount Row 1", { exact: true })).toHaveValue("600000.00")
	await expect(dialog.getByLabel("Taxable Amount Row 2", { exact: true })).toHaveValue("200000.00")
	for (const [label, key] of [
		["15 Creditable Percentage Tax Withheld", "creditablePercentageTaxWithheld"],
		["16 Tax Paid in Return Previously Filed", "taxPaidPreviously"],
		["17 Other Tax Credit / Payment Amount", "otherTaxCreditAmount"],
		["20 Surcharge", "surcharge"],
		["21 Interest", "interest"],
		["22 Compromise", "compromise"],
	] as const) {
		await expect(dialog.getByLabel(label, { exact: true })).toHaveValue(mock.original[key])
	}
	await expect(dialog.getByLabel("Individual Name", { exact: true })).toHaveValue(
		mock.original.individualSignatory.name
	)
	await expect(dialog.getByLabel("Non-Individual Name", { exact: true })).toHaveValue(
		mock.original.nonIndividualSignatory.name
	)
	await expect(dialog.getByRole("button", { name: "Fill & Download PDF" })).toBeEnabled()
	await expect(dialog.getByTitle("BIR Form 2551Q PDF preview")).toHaveAttribute(
		"src",
		/^data:application\/pdf/
	)
	await dialog.getByRole("button", { name: "Save Draft", exact: true }).click()
	await expect(dialog).not.toBeVisible()
	expect(mock.prefills).toEqual([
		{ formType: "2551Q", periodStart: period.periodStart, periodEnd: period.periodEnd },
	])
	expect(mock.writes).toHaveLength(1)
	expect(mock.writes[0]).toMatchObject({
		id: FORM_ID,
		reportRunId: NEW_REPORT_ID,
		periodStart: period.periodStart,
		periodEnd: period.periodEnd,
	})
	const saved = mock.writes[0]!.formData as Record<string, unknown>
	expect(saved.scheduleRows).toEqual(mock.fresh.scheduleRows)
	for (const key of [
		"creditablePercentageTaxWithheld",
		"taxPaidPreviously",
		"otherTaxCreditDescription",
		"otherTaxCreditAmount",
		"surcharge",
		"interest",
		"compromise",
		"individualSignatory",
		"nonIndividualSignatory",
		"paymentRows",
	] as const) {
		expect(saved[key], `${key} survives source refresh`).toEqual(mock.original[key])
	}
})

test("2551Q rechecks a source before export and stops when a previously valid snapshot was voided", async ({
	page,
}) => {
	await loginToBirWorkspace(page)
	const mock = await installSourceMocks(page, sourceReport())
	const dialog = await openRecord(page)
	await expect(dialog.getByRole("button", { name: "Fill & Download PDF" })).toBeEnabled()
	await expect(dialog.getByTitle("BIR Form 2551Q PDF preview")).toHaveAttribute(
		"src",
		/^data:application\/pdf/
	)
	const readsBeforeDownload = mock.reportReads.length
	const downloads: string[] = []
	page.on("download", download => downloads.push(download.suggestedFilename()))
	mock.setReport(sourceReport({ status: "voided" }))
	await dialog.getByRole("button", { name: "Fill & Download PDF" }).click()
	await expect(dialog.getByRole("button", { name: "Fill & Download PDF" })).toBeDisabled()
	await expect(page.getByText(/This source report was voided/i).first()).toBeVisible()
	expect(mock.reportReads.length).toBeGreaterThan(readsBeforeDownload)
	expect(downloads).toHaveLength(0)
	expect(mock.writes).toHaveLength(0)
})

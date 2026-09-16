import { expect, test } from "@playwright/test"

import {
	calculateBir2550Q,
	createSystemGeneratedBir2550QForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"

test("2550Q carries allocations, credits and penalties into the payable amount", () => {
	const f = {
		...createSystemGeneratedBir2550QForm(),
		vatableSales: "1000",
		vatableOutputTax: "120",
		domesticPurchasesInputTax: "60",
		exemptDirectInputTax: "5",
		exemptSalesForAllocation: "200",
		totalSalesForAllocation: "1000",
		commonInputTax: "20",
		otherCreditsAmount: "10",
		surcharge: "3",
	}
	const c = calculateBir2550Q(f)
	expect(c.ratableExemptInputTax).toBe(4)
	expect(c.exemptInputTax).toBe(9)
	expect(c.netVatPayable).toBe(69)
	expect(c.totalAmountPayable).toBe(62)
})

test("finalized return opens read-only without generation or a success toast and previews filled PDF", async ({
	page,
}) => {
	await page.goto("/login")
	const api = new URL(page.url())
	api.port = String(Number(api.port) - 1)
	const login = await page.request.post(`${api.origin}/api/v1/auth/sign-in/email`, {
		data: { email: "admin@quanby.com", password: "password123" },
	})
	expect(login.ok()).toBeTruthy()
	let generationRequests = 0
	page.on("request", r => {
		if (r.url().includes("/bir-forms/prefill") && r.method() === "POST") generationRequests++
	})
	await page.goto("/accounting/bir-forms/2550q")
	await expect(page.getByRole("combobox", { name: "Filter by status" })).toContainText(
		"All statuses"
	)
	await page.getByRole("button", { name: "View saved return", exact: true }).click()
	const dialog = page.getByRole("dialog")
	await expect(dialog.getByLabel("Taxpayer's Name")).toBeDisabled()
	await expect(dialog.getByRole("button", { name: "Save Draft", exact: true })).toHaveCount(0)
	const iframe = dialog.getByTitle("BIR Form 2550Q PDF preview")
	await expect(iframe).toHaveAttribute("src", /^blob:/, { timeout: 30000 })
	const bytes = await iframe.evaluate(async element => {
		const response = await fetch((element as HTMLIFrameElement).src)
		return Array.from(new Uint8Array(await response.arrayBuffer()))
	})
	expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-")
	expect(bytes.length).toBeGreaterThan(50000)
	expect(generationRequests).toBe(0)
	await expect(page.getByText("Request completed.", { exact: true })).toHaveCount(0)
})

test("source-linked prefill uses the report period and calendar year-end", async ({
	request,
	baseURL,
}) => {
	const api = new URL(baseURL!)
	api.port = String(Number(api.port) - 1)
	expect(
		(
			await request.post(`${api.origin}/api/v1/auth/sign-in/email`, {
				data: { email: "admin@quanby.com", password: "password123" },
			})
		).ok()
	).toBeTruthy()
	const forms = await (await request.get(`${api.origin}/api/v1/bir-forms?formType=2550Q`)).json()
	const form = forms.find(
		(f: { status: string; reportRunId: number }) => f.status === "finalized" && f.reportRunId
	)
	expect(form).toBeTruthy()
	const response = await request.post(`${api.origin}/api/v1/bir-forms/prefill`, {
		data: {
			formType: "2550Q",
			reportRunId: form.reportRunId,
			periodStart: "2025-01-01",
			periodEnd: "2025-03-31",
		},
	})
	expect(response.ok()).toBeTruthy()
	const result = await response.json()
	expect(result.formData.yearEndedMonth).toBe("12")
	expect(result.formData.periodFrom).toBe(form.periodStart)
	expect(result.formData.periodTo).toBe(form.periodEnd)
	expect(result.formData.vatableOutputTax).toBe(result.reportRun.summary.outputVat)
	expect(result.formData.domesticPurchasesInputTax).toBe(result.reportRun.summary.inputVat)
	const save = await request.post(`${api.origin}/api/v1/bir-forms`, {
		data: {
			id: form.id,
			formType: "2550Q",
			filingYear: form.filingYear,
			status: "finalized",
			formData: form.formData,
			templatePath: form.templatePath,
		},
	})
	expect(save.ok()).toBeFalsy()
	expect(await save.text()).toContain("immutable")
})

test("regeneration preserves adjustments and emits only the specific success message", async ({
	page,
}) => {
	await page.goto("/login")
	const api = new URL(page.url())
	api.port = String(Number(api.port) - 1)
	await page.request.post(`${api.origin}/api/v1/auth/sign-in/email`, {
		data: { email: "admin@quanby.com", password: "password123" },
	})
	const forms = await (
		await page.request.get(`${api.origin}/api/v1/bir-forms?formType=2550Q`)
	).json()
	const original = forms.find(
		(f: { formData: { periodTo: string } }) => f.formData.periodTo === "2026-06-30"
	)
	const fixture = {
		...original,
		status: "generated",
		formData: { ...original.formData, otherCreditsAmount: "125.50" },
	}
	let saved: Record<string, any> | undefined
	await page.route("**/api/v1/bir-forms**", async route => {
		const url = new URL(route.request().url())
		if (url.pathname.endsWith("/prefill")) {
			await route.fulfill({
				json: {
					supported: true,
					reason: null,
					reportRun: { id: fixture.reportRunId, summary: { sourceCount: 56 } },
					formData: { ...original.formData, yearEndedMonth: "12", vatableOutputTax: "75576.64" },
				},
			})
			return
		}
		if (url.pathname.endsWith("/bir-forms")) {
			if (route.request().method() === "POST") {
				saved = route.request().postDataJSON()
				await route.fulfill({ json: { ...fixture, ...saved } })
				return
			}
			await route.fulfill({ json: [fixture] })
			return
		}
		await route.continue()
	})
	await page.goto("/accounting/bir-forms/2550q")
	await page.getByRole("button", { name: "Generate from posted books", exact: true }).click()
	await expect(
		page.getByText("Generated 2550Q draft from 56 posted source records.", { exact: true })
	).toBeVisible()
	expect(saved?.formData.otherCreditsAmount).toBe("125.50")
	expect(saved?.formData.vatableOutputTax).toBe("75576.64")
	await expect(page.getByText("Request completed.", { exact: true })).toHaveCount(0)
})

test("API keeps generated VAT values tied to the linked report", async ({ request, baseURL }) => {
	const api = new URL(baseURL!)
	api.port = String(Number(api.port) - 1)
	test.skip(api.port !== "3100", "This write check is restricted to the isolated QA backend.")
	await request.post(`${api.origin}/api/v1/auth/sign-in/email`, {
		data: { email: "admin@quanby.com", password: "password123" },
	})
	const forms = await (await request.get(`${api.origin}/api/v1/bir-forms?formType=2550Q`)).json()
	const source = forms.find(
		(f: { status: string; reportRunId: number }) => f.status === "finalized" && f.reportRunId
	)
	const report = await (
		await request.get(`${api.origin}/api/v1/bir-reports/${source.reportRunId}`)
	).json()
	const response = await request.post(`${api.origin}/api/v1/bir-forms`, {
		data: {
			formType: "2550Q",
			reportRunId: source.reportRunId,
			formNumber: `QA-2550Q-INTEGRITY-${Date.now()}`,
			filingYear: 2025,
			periodStart: "2025-01-01",
			periodEnd: "2025-03-31",
			status: "generated",
			templatePath: source.templatePath,
			formData: {
				...source.formData,
				vatableOutputTax: "9999999",
				domesticPurchasesInputTax: "1",
				otherCreditsAmount: "125.50",
			},
		},
	})
	expect(response.ok()).toBeTruthy()
	const saved = await response.json()
	try {
		expect(saved.formData.vatableOutputTax).toBe(report.summary.outputVat)
		expect(saved.formData.domesticPurchasesInputTax).toBe(report.summary.inputVat)
		expect(saved.formData.otherCreditsAmount).toBe("125.50")
		expect(saved.formData.yearEndedMonth).toBe("12")
		expect(saved.periodStart).toBe(report.periodStart)
		expect(saved.filingYear).toBe(2026)
	} finally {
		expect(
			(
				await request.post(`${api.origin}/api/v1/bir-forms/${saved.id}/status`, {
					data: { id: saved.id, status: "voided" },
				})
			).ok()
		).toBeTruthy()
	}
})

/* eslint-disable no-restricted-properties */
import { expect, test, type APIRequestContext } from "@playwright/test"

// Run with PLAYWRIGHT_BASE_URL against a freshly seeded, isolated database.
// This suite writes to fresh1 only; fresh2 remains an untouched onboarding account.
test.skip(
	!process.env.PLAYWRIGHT_BASE_URL,
	"Set PLAYWRIGHT_BASE_URL to an isolated QA server before running write tests."
)
async function signIn(request: APIRequestContext, email: string, password: string) {
	const response = await request.post("/api/v1/auth/sign-in/email", {
		headers: { Origin: new URL(test.info().project.use.baseURL!).origin },
		data: { email, password },
	})
	expect(response.status(), await response.text()).toBe(200)
}

test("login has no Google action and remains usable on mobile", async ({ page }) => {
	await page.goto("/login")
	await expect(page.getByRole("button", { name: /google/i })).toHaveCount(0)
	await expect(page.getByRole("button", { name: "Sign in with email" })).toBeVisible()
	await page.setViewportSize({ width: 390, height: 844 })
	expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
	await page.getByLabel("Email Address").fill("fresh2@quanby.com")
	await page.getByLabel("Password", { exact: true }).fill("password123")
	await page.getByRole("button", { name: "Sign in with email" }).click()
	await page.waitForURL(/accounting\/company-profile/)
	await expect(page.getByLabel("Registered Name", { exact: false })).toHaveValue("")
})

test("untouched sample starts with no company, customers, or products", async ({ request }) => {
	await signIn(request, "fresh2@quanby.com", "password123")
	const state = await request.get("/api/v1/setup/state")
	expect(state.ok()).toBeTruthy()
	expect(await state.json()).toMatchObject({ companyId: null, isComplete: false })
	for (const path of ["customers", "products-services", "branches", "pos-terminals"]) {
		const response = await request.get(`/api/v1/${path}`)
		expect(response.status(), path).toBe(200)
		expect((await response.json()).records, path).toEqual([])
	}
})

test("company setup and customer/product/branch saves persist across requests", async ({
	request,
}) => {
	await signIn(request, "fresh1@quanby.com", "password123")
	const draft = {
		legalName: "Astra QA Company",
		tradeName: "Astra QA",
		tin: "123-456-789-001",
		branchCode: "00000",
		rdoCode: "043",
		birCertificateOfRegistrationNo: "QA-COR-001",
		ptuAccreditationNo: "QA-PTU-001",
		businessAddress: "123 QA Street, Manila",
		zipCode: "1000",
		registeredEmail: "fresh1@quanby.com",
		registeredPhone: "09171234567",
		businessTaxRegime: "VAT registered",
		vatTaxpayerClassification: "small",
		taxRelief: "no",
		softwareName: "QAcctg",
		softwareVersion: "1.0.0",
		issuingScope: "Goods and Services",
		invoiceStrategy: "single_mixed",
	}
	for (const step of ["company", "accounts", "tax"]) {
		const response = await request.post("/api/setup/save-step", {
			data: { step, draft: step === "company" ? draft : {} },
		})
		expect(response.ok(), await response.text()).toBeTruthy()
	}
	const profile = await request.get("/api/setup/module-records?module=company-profile")
	expect((await profile.json()).records[0]).toMatchObject({
		legalName: draft.legalName,
		tin: draft.tin,
	})
	const stamp = Date.now()
	const records = [
		{
			path: "customers",
			identity: "customerNo",
			data: {
				customerNo: `QA-${stamp}`,
				name: "Persistence Customer",
				type: "Company",
				tin: "987-654-321-000",
				email: "qa@example.com",
				phone: "09171234567",
				address: "Manila",
				creditLimit: "1000",
				arStatus: "Good Standing",
			},
		},
		{
			path: "products-services",
			identity: "name",
			data: {
				name: `QA Service ${stamp}`,
				sku: `QA-SVC-${stamp}`,
				type: "Service",
				status: "Active",
				unit: "service",
				unitPrice: "100",
				cost: "0",
				taxCode: "VAT12 - VAT 12%",
				salesAccount: "4010 - Service Revenue",
			},
		},
		{
			path: "branches",
			identity: "code",
			data: {
				code: `Q${String(stamp).slice(-5)}`,
				name: `QA Branch ${stamp}`,
				status: "Draft",
				address: "Manila",
				branchCode: "00001",
				isHeadOffice: "No",
			},
		},
	]
	for (const record of records) {
		const create = await request.post(`/api/v1/${record.path}`, { data: record.data })
		expect(create.ok(), `${record.path}: ${await create.text()}`).toBeTruthy()
		const list = await request.get(`/api/v1/${record.path}`)
		const saved = (await list.json()).records.find(
			(row: any) => row[record.identity] === (record.data as any)[record.identity]
		)
		expect(saved, record.path).toBeTruthy()
		const update = await request.post(`/api/v1/${record.path}`, {
			data: { ...record.data, mode: "edit", id: saved.id, notes: "Persisted update" },
		})
		expect(update.ok(), await update.text()).toBeTruthy()
		const reloaded = await request.get(`/api/v1/${record.path}`)
		expect((await reloaded.json()).records.find((row: any) => row.id === saved.id).notes).toBe(
			"Persisted update"
		)
	}
	const opening = await request.post("/api/accounting/opening-trial-balance", {
		data: {
			rows: [
				{ accountCode: "1010", accountName: "Cash", debit: "100", credit: "0" },
				{ accountCode: "3010", accountName: "Equity", debit: "0", credit: "100" },
			],
		},
	})
	expect(opening.ok(), await opening.text()).toBeTruthy()
	const complete = await request.post("/api/setup/complete", { data: {} })
	expect(complete.ok(), await complete.text()).toBeTruthy()
	const state = await request.get("/api/v1/setup/state")
	expect((await state.json()).isComplete).toBe(true)
})

test("registered list APIs respond without server errors or missing routes", async ({
	request,
}) => {
	await signIn(request, "admin@quanby.com", "password123")
	const spec = await (await request.get("/api/v1/spec.json")).json()
	const failures: string[] = []
	for (const [path, operations] of Object.entries(spec.paths) as Array<[string, any]>) {
		if (!operations.get || path.includes("{") || path.includes("/auth/")) continue
		if ((operations.get.parameters ?? []).some((p: any) => p.required)) continue
		const response = await request.get(`/api${path}`)
		if (!response.ok())
			failures.push(`${response.status()} ${path}: ${(await response.text()).slice(0, 200)}`)
	}
	expect(failures).toEqual([])
})

test("missing edits cannot silently succeed or create a replacement record", async ({
	request,
}) => {
	await signIn(request, "fresh1@quanby.com", "password123")
	for (const path of ["customers", "branches", "products-services", "pos-terminals"]) {
		const response = await request.post(`/api/v1/${path}`, { data: { mode: "edit" } })
		expect(response.status(), path).toBe(400)
	}
	const response = await request.post("/api/v1/customers", {
		data: { mode: "edit", id: "2147483647", customerNo: "MISSING", name: "Missing" },
	})
	expect(response.status()).toBe(404)
})

test("terminal and invoice series save together and cannot edit another company's terminal", async ({
	request,
}) => {
	await signIn(request, "fresh1@quanby.com", "password123")
	const branchList = await request.get("/api/v1/branches")
	const branch = (await branchList.json()).records[0]
	const stamp = String(Date.now()).slice(-8)
	const data = {
		branch: branch.name,
		terminalCode: `QA-${stamp}`,
		machineIdentificationNo: `MIN-${stamp}`,
		serialNo: `SN-${stamp}`,
		model: "QA",
		status: "Draft",
		sequencePrefix: `QA${stamp}`,
		sequenceStart: "1",
		sequenceNext: "1",
		sequenceEnd: "9999",
	}
	const create = await request.post("/api/v1/pos-terminals", { data })
	expect(create.ok(), await create.text()).toBeTruthy()
	const list = await request.get("/api/v1/pos-terminals")
	const terminal = (await list.json()).records.find(
		(row: any) => row.terminalCode === data.terminalCode
	)
	expect(terminal).toBeTruthy()
	const update = await request.post("/api/v1/pos-terminals", {
		data: { ...data, mode: "edit", id: terminal.id, notes: "Persisted terminal" },
	})
	expect(update.ok(), await update.text()).toBeTruthy()
	const reload = await request.get("/api/v1/pos-terminals")
	expect((await reload.json()).records.find((row: any) => row.id === terminal.id).notes).toBe(
		"Persisted terminal"
	)
	await signIn(request, "admin@quanby.com", "password123")
	const otherBranches = await request.get("/api/v1/branches")
	const otherBranch = (await otherBranches.json()).records[0]
	const forbidden = await request.post("/api/v1/pos-terminals", {
		data: { ...data, branch: otherBranch.name, mode: "edit", id: terminal.id },
	})
	expect(forbidden.status()).toBe(404)
})

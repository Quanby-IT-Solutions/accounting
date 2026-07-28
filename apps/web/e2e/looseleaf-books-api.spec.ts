import { expect, test, type Page } from "@playwright/test"

const API = "http://localhost:3000/api/v1/looseleaf-books/source-documents"

async function loginAsSuperAdministrator(page: Page) {
	await page.goto("/login")
	await page.getByRole("button", { name: /complete demo|Super Administrator/i }).click()
	await page.waitForURL(url => !url.pathname.endsWith("/login"), { timeout: 15_000 })
}

function unwrap<T>(body: unknown): T {
	if (body && typeof body === "object" && "data" in body) {
		return (body as { data: T }).data
	}
	return body as T
}

test("returns the registered-company heading and workbook source records", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	const response = await page.request.get(API)

	expect(response.ok()).toBeTruthy()
	const payload = unwrap<{
		company: { legalName: string; tin: string; businessAddress: string }
		records: Array<{
			partyName: string
			grossAmount: string
			vatExclusiveAmount: string
			vatAmount: string
		}>
	}>(await response.json())

	expect(payload.company.legalName).toBe("Quanby Solutions Inc.")
	expect(payload.records).toHaveLength(4)
	expect(payload.records.find(record => record.partyName === "Customer 1")).toMatchObject({
		grossAmount: "1000.00",
		vatExclusiveAmount: "892.86",
		vatAmount: "107.14",
	})
})

test("filters source records by document type", async ({ page }) => {
	await loginAsSuperAdministrator(page)
	const response = await page.request.get(`${API}?documentType=purchase`)

	expect(response.ok()).toBeTruthy()
	const payload = unwrap<{ records: Array<{ partyName: string }> }>(await response.json())
	expect(payload.records.map(record => record.partyName)).toEqual(["Supplier 1", "Supplier 2"])
})

test("creates, updates, and deletes a source record through the persistent API", async ({
	page,
}) => {
	await loginAsSuperAdministrator(page)
	const referenceNo = `SJ-E2E-${Date.now()}`
	const createdResponse = await page.request.post(API, {
		data: {
			documentType: "sale",
			documentDate: "2026-07-31",
			partyTin: "555-555-555-000",
			partyName: "E2E Customer",
			partyAddress: "Manila",
			invoiceNo: `SI-${Date.now()}`,
			referenceNo,
			description: "E2E source document",
			taxTreatment: "vatable",
			grossAmount: "1120.00",
			vatRate: "0.12",
		},
	})
	expect(createdResponse.ok()).toBeTruthy()
	const created = unwrap<{ id: number; vatExclusiveAmount: string; vatAmount: string }>(
		await createdResponse.json()
	)
	expect(created).toMatchObject({ vatExclusiveAmount: "1000.00", vatAmount: "120.00" })

	const updatedResponse = await page.request.patch(`${API}/${created.id}`, {
		data: {
			id: created.id,
			partyName: "Updated E2E Customer",
			grossAmount: "2240.00",
		},
	})
	expect(updatedResponse.ok()).toBeTruthy()
	expect(
		unwrap<{ partyName: string; vatAmount: string }>(await updatedResponse.json())
	).toMatchObject({
		partyName: "Updated E2E Customer",
		vatAmount: "240.00",
	})

	const deletedResponse = await page.request.delete(`${API}/${created.id}`, {
		data: { id: created.id },
	})
	expect(deletedResponse.ok()).toBeTruthy()
})

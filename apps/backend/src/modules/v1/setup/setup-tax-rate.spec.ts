import { BadRequestException } from "@nestjs/common"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const draft = {
	code: "CODE",
	name: "A name",
	taxType: "VATable",
	rate: "12",
	isDefault: "No",
	effectiveFrom: "2026-01-01",
	status: "Active",
}

function fixture() {
	const service = new SetupService()
	const transaction = jest.fn()
	Object.defineProperty(service, "db", {
		value: {
			execute: jest.fn(async () => ({ rows: [{ businessTaxRegime: "vat" }] })),
			transaction,
		},
	})
	jest.spyOn(service as any, "getUserCompanyId").mockResolvedValue("own-company")
	jest.spyOn(service as any, "ensureCompanyForUser").mockResolvedValue("own-company")
	jest.spyOn(service as any, "markSavedSetupStep").mockResolvedValue(undefined)
	return { service, transaction }
}

describe("a tax code's rate fits its treatment", () => {
	const wrong: [string, string][] = [
		["VATable", "0"],
		["VAT Exempt", "12"],
		["Zero Rated", "12"],
		["Out of Scope", "1"],
	]

	it.each(wrong)("refuses %s at %s% on edit and create, writing nothing", async (taxType, rate) => {
		const { service, transaction } = fixture()
		const saves = [
			() => service.updateRecord("tax", 4, { ...draft, taxType, rate }, "admin"),
			() => service.saveStep({ step: "tax", draft: { ...draft, taxType, rate } } as never, "admin"),
		]
		for (const save of saves) {
			const error = await save().catch((reason: unknown) => reason)
			expect(error).toBeInstanceOf(BadRequestException)
			expect((error as BadRequestException).getResponse()).toMatchObject({ field: "rate" })
		}
		expect(transaction).not.toHaveBeenCalled()
	})

	it.each([
		["VATable", "12"],
		["VAT Exempt", "0"],
		["Zero Rated", "0"],
		["Out of Scope", "0"],
	])("saves %s at %s%", async (taxType, rate) => {
		const { service, transaction } = fixture()
		await service.updateRecord("tax", 4, { ...draft, taxType, rate }, "admin")
		expect(transaction).toHaveBeenCalledTimes(1)
	})
})

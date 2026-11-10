import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { validatePersistedBirData } from "./bir-compliance.form-validation"
import { autoFillFinalWithholding } from "./final-withholding.autofill"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
const identity = {
	tin: "12345678900000",
	withholdingAgentName: "Test Company",
	registeredAddress: "Test Address",
}
beforeEach(() => {
	jest.mocked(createDBClient).mockReturnValue({} as never)
})
afterEach(() => jest.restoreAllMocks())

describe("direct FWT autofill previews without database access", () => {
	it("calculates monthly fields without inventing a user completeness confirmation", async () => {
		const calculate = jest
			.spyOn(FinalWithholdingService.prototype, "generate")
			.mockResolvedValue({ wmf20Amount: "500.00", completenessConfirmed: false } as never)
		const result = await autoFillFinalWithholding(
			{
				formType: "0619-F",
				periodStart: "2026-10-01",
				periodEnd: "2026-10-31",
				fwtCategory: "WF",
				autoFillPreview: true,
			},
			"actor",
			identity
		)
		expect(calculate).toHaveBeenCalledWith(
			expect.objectContaining({ completenessConfirmed: false, monthOf: "2026-10" }),
			"actor",
			true
		)
		expect(result.formData).toMatchObject({
			...identity,
			wmf20Amount: "500.00",
			autoFillPreview: true,
			completenessConfirmed: false,
			filingDetailsConfirmed: false,
		})
	})
	it("autofills quarter schedules without changing the persisted-generation rules", async () => {
		const calculate = jest
			.spyOn(QuarterlyWithholdingService.prototype, "generate")
			.mockResolvedValue({
				regularTaxRows: [{ taxWithheld: "500.00" }],
				completenessConfirmed: false,
			} as never)
		const result = await autoFillFinalWithholding(
			{
				formType: "1601-FQ",
				periodStart: "2026-10-01",
				periodEnd: "2026-12-31",
				autoFillPreview: true,
			},
			"actor",
			identity
		)
		expect(calculate).toHaveBeenCalledWith(
			expect.objectContaining({ year: "2026", quarter: "4", completenessConfirmed: false }),
			"actor",
			true
		)
		expect(result.formData.regularTaxRows).toEqual([{ taxWithheld: "500.00" }])
	})
	it("returns annual available fields and missing-review messages together", async () => {
		jest
			.spyOn(AnnualWithholdingService.prototype, "preview")
			.mockResolvedValue({
				schedule4: [{ name: "Payee", status: "" }],
				autoFillIssues: ["Review payee status"],
			} as never)
		const result = await autoFillFinalWithholding(
			{ formType: "1604-F", periodStart: "2026-01-01", periodEnd: "2026-12-31" },
			"actor",
			identity
		)
		expect(result.formData).toMatchObject({
			...identity,
			schedule4: [{ name: "Payee", status: "" }],
		})
		expect(result.reason).toBe("Review payee status")
	})
	it("keeps company fields when financial sources are incomplete instead of returning fabricated zero tax", async () => {
		jest
			.spyOn(FinalWithholdingService.prototype, "generate")
			.mockRejectedValue(new BadRequestException("Unclassified FWT liability"))
		const result = await autoFillFinalWithholding(
			{ formType: "0619-F", periodStart: "2026-10-01", periodEnd: "2026-10-31" },
			"actor",
			identity
		)
		expect(result.formData.tin).toBe(identity.tin)
		expect(result.formData.wmf20Amount).toBeUndefined()
		expect(result.formData.autoFillIssues).toEqual(["Unclassified FWT liability"])
	})
	it.each([new ForbiddenException("Wrong company"), new Error("Unavailable")])(
		"does not hide authorization or infrastructure failure",
		async error => {
			jest.spyOn(FinalWithholdingService.prototype, "generate").mockRejectedValue(error)
			await expect(
				autoFillFinalWithholding(
					{ formType: "0619-F", periodStart: "2026-10-01", periodEnd: "2026-10-31" },
					"actor",
					identity
				)
			).rejects.toBe(error)
		}
	)
	it.each(["0619-F", "1601-FQ", "1604-F"])(
		"%s preview cannot be saved as a reviewed return",
		formType => {
			expect(() => validatePersistedBirData(formType, { autoFillPreview: true })).toThrow(
				"Review the automatically filled sources"
			)
		}
	)
})

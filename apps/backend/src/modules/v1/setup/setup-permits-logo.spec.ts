import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { AUDIT_PAGE_DENIAL, recordPageDenial } from "@/common/security/audit-page-denial"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { parseCompanyRegisteredTaxTypes } from "./company-cor-tax-details"
import { validateCompanyProfileDraft } from "./company-profile-validation"
import { SetupController } from "./setup.controller"

jest.mock("@/common/security/audit-page-denial", () => ({
	...jest.requireActual("@/common/security/audit-page-denial"),
	recordPageDenial: jest.fn(),
}))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))

const draft = {
	legalName: "Example Corp.",
	tradeName: "Example",
	tin: "123-456-789-00000",
	branchCode: "00000",
	tinIssuanceDate: "2020-01-01",
	registeringOffice: "Head office",
	businessAddress: "1 Example St",
	zipCode: "4500",
	registeredEmail: "owner@example.com",
	registeredPhone: "09170000000",
	issuingScope: "Goods",
	businessTaxRegime: "vat",
	vatTaxpayerClassification: "small",
	taxRelief: "no",
}

function refusalOf(run: () => unknown) {
	try {
		run()
	} catch (error) {
		expect(error).toBeInstanceOf(BadRequestException)
		return (error as BadRequestException).getResponse() as { message: string; field?: string }
	}
	throw new Error("expected a refusal")
}

describe("SET-2 permit rules", () => {
	const permit = (
		eInvoicePermitNo: string,
		eInvoicePermitIssuedAt: string,
		eInvoicePermitValidUntil: string
	) => ({ ...draft, eInvoicePermitNo, eInvoicePermitIssuedAt, eInvoicePermitValidUntil })

	it.each([
		["a date without the permit number", permit("", "2026-01-01", ""), "eInvoicePermitNo"],
		["Valid Until without the number", permit("", "", "2027-01-01"), "eInvoicePermitNo"],
		["too long a number", permit("x".repeat(81), "", ""), "eInvoicePermitNo"],
		["a bad issue date", permit("EP-1", "2026-02-30", ""), "eInvoicePermitIssuedAt"],
		["a bad end date", permit("EP-1", "2026-01-01", "soon"), "eInvoicePermitValidUntil"],
		["no issue date", permit("EP-1", "", "2027-01-01"), "eInvoicePermitIssuedAt"],
		["issue after end", permit("EP-1", "2027-01-02", "2027-01-01"), "eInvoicePermitValidUntil"],
		["issue on the end", permit("EP-1", "2027-01-01", "2027-01-01"), "eInvoicePermitValidUntil"],
	])("refuses %s, naming the field", (_, value, field) => {
		expect(refusalOf(() => validateCompanyProfileDraft(value)).field).toBe(field)
	})

	it.each([
		permit("", "", ""),
		permit("EP-1", "", ""),
		permit("EP-1", "2026-01-01", ""),
		permit("EP-1", "2026-01-01", "2026-01-02"),
	])("accepts a permit that is optional or ordered", value => {
		expect(() => validateCompanyProfileDraft(value)).not.toThrow()
	})
})

describe("SET-2 registered taxes", () => {
	const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `r${i}` }))

	it("accepts 50 rows and refuses 51", () => {
		expect(() => parseCompanyRegisteredTaxTypes(rows(50))).not.toThrow()
		expect(refusalOf(() => parseCompanyRegisteredTaxTypes(rows(51)))).toEqual({
			message: "Registered Tax Types must be an array of at most 50 rows.",
			field: "registeredTaxTypes",
		})
	})

	it.each([
		["not JSON", "[", "registeredTaxTypes"],
		["not an object", [{ id: "a" }, 1], "registeredTaxTypes.1"],
		["a missing ID", [{ taxType: "VAT" }], "registeredTaxTypes.0.id"],
		["a repeated ID", [{ id: "a" }, { id: "a" }], "registeredTaxTypes.1.id"],
		["a long tax type", [{ id: "a", taxType: "x".repeat(161) }], "registeredTaxTypes.0.taxType"],
		["a long form type", [{ id: "a", formType: "x".repeat(81) }], "registeredTaxTypes.0.formType"],
		[
			"a bad start date",
			[{ id: "a" }, { id: "b", filingStartDate: "2026-02-30" }],
			"registeredTaxTypes.1.filingStartDate",
		],
		[
			"a long frequency",
			[{ id: "a", filingFrequency: "x".repeat(121) }],
			"registeredTaxTypes.0.filingFrequency",
		],
		[
			"a long due date",
			[{ id: "a", filingDueDate: "x".repeat(501) }],
			"registeredTaxTypes.0.filingDueDate",
		],
	])("refuses %s with a field error", (_, value, field) => {
		expect(refusalOf(() => parseCompanyRegisteredTaxTypes(value)).field).toBe(field)
	})
})

describe("SET-2 logo preparation refusals", () => {
	const handler = SetupController.prototype.prepareCompanyLogoUpload

	beforeEach(() => jest.mocked(recordPageDenial).mockReset())

	it("is marked so the guard audits its read-only and page-grant refusals", () => {
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/company-profile"],
		})
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toEqual({
			module: "setup",
			entityName: "Company profile",
		})
	})

	it("audits and refuses a user who is not the company administrator", async () => {
		const prepareCompanyLogoUpload = jest.fn()
		const controller = new SetupController({ prepareCompanyLogoUpload } as never)
		const request = { currentActor: { id: "staff", isAdmin: false } as never, method: "POST" }
		await expect(
			controller.prepareCompanyLogoUpload({ user: { id: "staff" } } as never, request)
		).rejects.toBeInstanceOf(ForbiddenException)
		expect(prepareCompanyLogoUpload).not.toHaveBeenCalled()
		expect(recordPageDenial).toHaveBeenCalledWith(
			request.currentActor,
			{ routes: ["/accounting/company-profile"] },
			request,
			{ module: "setup", entityName: "Company profile" },
			"administrator_required"
		)
	})
})

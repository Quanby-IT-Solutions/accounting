import { PgDialect } from "drizzle-orm/pg-core"

import { BIR_FORM_CODES } from "@repo/contracts/bir-filing"
import { createDBClient } from "@repo/db/client"
import { birReportRuns, taxConfigurations } from "@repo/db/schema"

import { EJournalService } from "../e-journal/e-journal.service"
import { BirComplianceService } from "./bir-compliance.service"
import { CreditableWithholdingService } from "./creditable-withholding.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-roles")
)

function selection(rows: unknown[]) {
	const result = {
		from: jest.fn(),
		where: jest.fn(),
		orderBy: jest.fn(),
		limit: jest.fn(),
		innerJoin: jest.fn(),
		leftJoin: jest.fn(),
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const key of ["from", "where", "orderBy", "limit", "innerJoin", "leftJoin"] as const)
		result[key].mockReturnValue(result)
	return result
}
function fixture(responses: unknown[][] = []) {
	const selections = responses.map(selection)
	const select = jest.fn()
	selections.forEach(value => select.mockReturnValueOnce(value))
	const updateBuilder = {
		set: jest.fn(),
		where: jest.fn(),
		returning: jest.fn().mockResolvedValue([{ id: 9 }]),
	}
	updateBuilder.set.mockReturnValue(updateBuilder)
	updateBuilder.where.mockReturnValue(updateBuilder)
	const db = {
		select,
		update: jest.fn().mockReturnValue(updateBuilder),
	}
	jest.mocked(createDBClient).mockReturnValue(db as unknown as ReturnType<typeof createDBClient>)
	return { service: new BirComplianceService(), selections, select, updateBuilder, db }
}
type Internals = {
	writeAudit: () => Promise<void>
	resolveWorkspace: () => Promise<{
		companyId: string
		branchId: null
		userName: string
		quanbyBirAdmin?: boolean
	}>
	getCompany: () => Promise<Record<string, unknown>>
	resolveBranch: () => Promise<null>
	loadPostedBooks: (
		companyId: string,
		branchId: number | null,
		start: string,
		end: string
	) => Promise<Array<Record<string, unknown>>>
}
const book = {
	id: 1,
	companyId: "company-a",
	branchId: null,
	postingStatus: "posted",
	journalKind: "sales_book",
	taxTreatment: "vatable",
	sourceModule: "sales-invoice",
	sourceRecordId: "11",
	reversalOfId: null,
	grossAmount: "412.00",
	vatRate: "0.120000",
	documentDate: new Date("2026-01-15T00:00:00Z"),
	updatedAt: new Date("2026-01-15T00:00:00Z"),
	referenceNo: "INV-11",
}

beforeEach(() => jest.clearAllMocks())

describe("2307 dedicated certificate boundaries", () => {
	it("does not let generic status/export bypass the client-observed certificate revision", async () => {
		const { service, db } = fixture()
		jest
			.spyOn(service, "getForm")
			.mockResolvedValue({ id: 9, formType: "2307", formData: { direction: "sales" } } as never)
		await expect(
			service.setFormStatus({ id: 9, status: "reviewed" }, "actor")
		).rejects.toMatchObject({ status: 409 })
		await expect(service.exportForm({ id: 9, format: "json" }, "actor")).rejects.toMatchObject({
			status: 409,
		})
		expect(db.update).not.toHaveBeenCalled()
	})
	it("forwards the observed status revision without substituting a newer server timestamp", async () => {
		const { service } = fixture()
		const observed = "2026-11-09T00:00:00.000Z"
		jest.spyOn(service, "getForm").mockResolvedValue({
			id: 9,
			formType: "2307",
			updatedAt: "2026-11-10T00:00:00.000Z",
			formData: { direction: "sales" },
		} as never)
		const status = jest
			.spyOn(CreditableWithholdingService.prototype, "status")
			.mockRejectedValue(new Error("Revision rejected by certificate service"))
		try {
			await expect(
				service.setFormStatus({ id: 9, status: "reviewed", expectedUpdatedAt: observed }, "actor")
			).rejects.toThrow("Revision rejected")
			expect(status).toHaveBeenCalledWith(
				{ id: 9, direction: "sales", status: "reviewed", expectedUpdatedAt: observed },
				"actor"
			)
		} finally {
			status.mockRestore()
		}
	})
	it("exports the exact validated certificate snapshot without a generic record write/revision change", async () => {
		const { service, db } = fixture()
		const observed = "2026-11-09T00:00:00.000Z"
		jest.spyOn(service, "getForm").mockResolvedValue({
			id: 9,
			formType: "2307",
			formNumber: "EARLIER-READ",
			formData: { direction: "sales" },
		} as never)
		const verified = {
			id: 9,
			formType: "2307",
			formNumber: "VALIDATED-SNAPSHOT",
			updatedAt: observed,
			formData: { direction: "sales", certificateReference: "VERIFIED" },
		}
		const output = jest
			.spyOn(CreditableWithholdingService.prototype, "output")
			.mockResolvedValue(verified as never)
		try {
			const result = await service.exportForm(
				{ id: 9, format: "json", expectedUpdatedAt: observed },
				"actor"
			)
			expect(output).toHaveBeenCalledWith(
				{ id: 9, direction: "sales", expectedUpdatedAt: observed },
				"actor",
				"json"
			)
			expect(JSON.parse(result.content)).toEqual(verified)
			expect(db.update).not.toHaveBeenCalled()
		} finally {
			output.mockRestore()
		}
	})
	it("rejects annual filing evidence before delegating a certificate status change", async () => {
		const { service, updateBuilder } = fixture()
		jest.spyOn(service, "getForm").mockResolvedValue({
			id: 9,
			companyId: "company-a",
			formType: "2307",
			status: "finalized",
			formData: { direction: "sales" },
		} as unknown as Awaited<ReturnType<BirComplianceService["getForm"]>>)
		await expect(
			service.setFormStatus(
				{
					id: 9,
					status: "submitted",
					annualFilingEvidence: {
						validationReference: "ANNUAL-VALIDATION",
						filingAcknowledgement: "ANNUAL-FILING",
					},
				},
				"actor"
			)
		).rejects.toThrow("only recorded with an actual 1604-F filing")
		expect(updateBuilder.set).not.toHaveBeenCalled()
	})
	it("rejects generic saves and prefills that bypass certificate source/identity validation", async () => {
		const { service, select } = fixture()
		await expect(service.saveForm({ formType: "2307" } as never, "actor")).rejects.toThrow(
			"Sales/Purchases"
		)
		await expect(service.prefillForm({ formType: "2307" } as never, "actor")).rejects.toThrow(
			"Sales/Purchases"
		)
		expect(select).not.toHaveBeenCalled()
	})
	it("excludes certificates from the generic registered-return directory", async () => {
		const { service, selections } = fixture([[]])
		jest.spyOn(service as never, "resolveWorkspace" as never).mockResolvedValue({
			companyId: "company-a",
			branchId: null,
			userName: "Actor",
			quanbyBirAdmin: true,
		} as never)
		jest
			.spyOn(service as never, "getCompany" as never)
			.mockResolvedValue({ registeredTaxTypes: [] } as never)
		await service.listForms({}, "actor")
		const query = new PgDialect().sqlToQuery(selections[0]!.where.mock.calls[0]![0])
		expect(query.sql).toContain("<>")
		expect(query.params).toContain("2307")
		await expect(service.listForms({ formType: "2307" }, "actor")).rejects.toThrow(
			"direction-specific"
		)
	})
})

describe("2550Q source freshness", () => {
	it("blocks review when posted sources changed and preserves the report branch", async () => {
		const { service, updateBuilder } = fixture()
		jest.spyOn(service, "getForm").mockResolvedValue({
			id: 9,
			companyId: "company-a",
			formType: "2550Q",
			reportRunId: 12,
			status: "generated",
			formData: { vatReviewVersion: 1, purchaseReviewRows: [], adjustmentsReviewed: true },
		} as unknown as Awaited<ReturnType<BirComplianceService["getForm"]>>)
		jest.spyOn(service, "getReport").mockResolvedValue({
			id: 12,
			branchId: 7,
			periodStart: "2026-10-01",
			periodEnd: "2026-12-31",
			sourceHash: "old",
		} as Awaited<ReturnType<BirComplianceService["getReport"]>>)
		const generate = jest.spyOn(service, "generateReport").mockResolvedValue({
			sourceHash: "changed",
		} as Awaited<ReturnType<BirComplianceService["generateReport"]>>)
		await expect(service.setFormStatus({ id: 9, status: "reviewed" }, "actor")).rejects.toThrow(
			/Posted sources changed/
		)
		expect(generate).toHaveBeenCalledWith(
			{ reportType: "2550Q", branchId: 7, periodStart: "2026-10-01", periodEnd: "2026-12-31" },
			"actor"
		)
		expect(updateBuilder.set).not.toHaveBeenCalled()
	})
})

describe("company report scope", () => {
	it.each(["super_administrator", "tax_management_officer"])(
		"keeps the company and defaults the correct branch scope for %s",
		async role => {
			const actor = { companyId: "company-a", branchId: 7, userName: "Actor", role }
			const { service } = fixture([[actor], [actor]])
			const workspace = {
				companyId: "company-a",
				branchId: role === "super_administrator" ? null : 7,
				userName: "Actor",
			}
			await expect((service as unknown as Internals).resolveWorkspace()).resolves.toEqual({
				...workspace,
				quanbyBirAdmin: false,
			})
			const journal = new EJournalService() as unknown as {
				workspace: (id: string) => Promise<unknown>
			}
			await expect(journal.workspace("actor")).resolves.toEqual(workspace)
		}
	)
})

describe("BIR automatic source selection", () => {
	it("selects only company-owned posted book records within Manila quarter boundaries and resolves mixed invoice components", async () => {
		const { service, selections } = fixture([
			[book],
			[
				{
					invoiceId: 11,
					netAmount: "112.00",
					outputVatAmount: "12.00",
					vatInclusive: true,
					taxType: "vatable",
					taxCompanyId: "company-a",
				},
				{
					invoiceId: 11,
					netAmount: "100.00",
					outputVatAmount: "0.00",
					vatInclusive: true,
					taxType: "vat_exempt",
					taxCompanyId: "company-a",
				},
				{
					invoiceId: 11,
					netAmount: "200.00",
					outputVatAmount: "0.00",
					vatInclusive: true,
					taxType: "zero_rated",
					taxCompanyId: "company-a",
				},
			],
		])
		const result = await (service as unknown as Internals).loadPostedBooks(
			"company-a",
			null,
			"2026-01-01",
			"2026-03-31"
		)
		expect(result[0]?.taxComponents).toEqual({
			vatableNet: "100.00",
			exempt: "100.00",
			zeroRated: "200.00",
			vat: "12.00",
			percentageTaxable: "0.00",
		})
		const dialect = new PgDialect()
		const filter = dialect.sqlToQuery(selections[0]!.where.mock.calls[0]![0])
		expect(filter.params).toContain("company-a")
		expect(filter.params).toContain("posted")
		expect(filter.params).toContain("sales_book")
		expect(filter.params).toContain("purchases_book")
		expect(
			filter.params.some(
				value =>
					String(value) === "2025-12-31T16:00:00.000Z" ||
					(value instanceof Date && value.toISOString() === "2025-12-31T16:00:00.000Z")
			)
		).toBe(true)
		expect(
			filter.params.some(
				value =>
					String(value) === "2026-03-31T15:59:59.999Z" ||
					(value instanceof Date && value.toISOString() === "2026-03-31T15:59:59.999Z")
			)
		).toBe(true)
		const invoiceFilter = dialect.sqlToQuery(selections[1]!.where.mock.calls[0]![0])
		expect(invoiceFilter.sql).toContain('"company_id"')
		expect(invoiceFilter.params).toContain("company-a")
	})
	it("rejects a cross-company tax configuration instead of using its classification", async () => {
		const { service } = fixture([
			[{ ...book, grossAmount: "112" }],
			[
				{
					invoiceId: 11,
					netAmount: "112",
					outputVatAmount: "12",
					vatInclusive: true,
					taxType: "vatable",
					taxCompanyId: "company-b",
				},
			],
		])
		await expect(
			(service as unknown as Internals).loadPostedBooks(
				"company-a",
				null,
				"2026-01-01",
				"2026-03-31"
			)
		).rejects.toThrow(/classification|conflicts/)
	})
	it("retains the original and its full reversal in their actual periods", async () => {
		const reversal = {
			...book,
			id: 2,
			sourceModule: "void-transactions",
			sourceRecordId: "7",
			reversalOfId: 1,
			grossAmount: "-112",
		}
		const { service } = fixture([
			[reversal],
			[{ ...book, grossAmount: "112" }],
			[
				{
					invoiceId: 11,
					netAmount: "112",
					outputVatAmount: "12",
					vatInclusive: true,
					taxType: "vatable",
					taxCompanyId: "company-a",
				},
			],
		])
		const result = await (service as unknown as Internals).loadPostedBooks(
			"company-a",
			null,
			"2026-01-01",
			"2026-03-31"
		)
		expect(result).toHaveLength(1)
		expect(result[0]?.taxComponents).toMatchObject({ vatableNet: "-100.00", vat: "-12.00" })
	})
	it("fails closed when a partial system adjustment has no verified mixed-tax allocation", async () => {
		const { service } = fixture([
			[
				{
					...book,
					id: 2,
					sourceModule: "sales-returns",
					sourceRecordId: "7",
					reversalOfId: 1,
					grossAmount: "-56",
				},
			],
			[{ ...book, grossAmount: "112" }],
			[
				{
					invoiceId: 11,
					netAmount: "112",
					outputVatAmount: "12",
					vatInclusive: true,
					taxType: "vatable",
					taxCompanyId: "company-a",
				},
			],
		])
		await expect(
			(service as unknown as Internals).loadPostedBooks(
				"company-a",
				null,
				"2026-01-01",
				"2026-03-31"
			)
		).rejects.toThrow(/no verified complete tax breakdown/)
	})
})

describe("BIR generation and prefill validation", () => {
	const company = {
		registeredTaxTypes: BIR_FORM_CODES.map(formType => ({
			formType,
			filingStartDate: "2024-01-01",
		})),
		id: "company-a",
		businessTaxRegime: "non_vat",
		tin: "123",
		branchCode: "00000",
		legalName: "Company A",
		businessAddress: "Address",
		zipCode: "1000",
		rdoCode: "045",
		registeredPhone: "123",
		registeredEmail: "company@example.com",
	}
	const report = {
		id: 7,
		companyId: "company-a",
		branchId: null,
		reportType: "2551Q",
		periodStart: "2026-01-01",
		periodEnd: "2026-03-31",
		status: "generated" as const,
		filters: {},
		summary: {
			calculationVersion: "exact-cent-v2",
			grossTaxableSales: "1000.00",
			percentageTaxDue: "30.00",
			percentageTaxRate: "3.0000",
			percentageTaxAtc: "PT010",
		},
		sourceHash: null,
		outputPath: null,
		generatedById: "actor",
		generatedAt: "2026-04-01T00:00:00Z",
		lines: [],
	}
	it("saves a DST date from the official printed field with full-month metadata", async () => {
		const { service, updateBuilder } = fixture()
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		jest.spyOn(internals, "resolveBranch").mockResolvedValue(null)
		jest.spyOn(internals, "writeAudit").mockResolvedValue(undefined)
		const saved = { id: 9, formType: "2000-DST", reportRunId: null, status: "draft" } as Awaited<
			ReturnType<BirComplianceService["getForm"]>
		>
		jest.spyOn(service, "getForm").mockResolvedValue(saved)
		await service.saveForm(
			{
				id: 9,
				formType: "2000-DST",
				filingYear: 2024,
				formVersion: "2018",
				formNumber: "DST-LEAP",
				periodStart: "2024-02-01",
				periodEnd: "2024-02-29",
				status: "draft",
				templatePath: "/bir-forms/2000-DST-Jan-2018-final.pdf",
				formData: { monthOf: "2024-02-29" },
			},
			"actor"
		)
		expect(updateBuilder.set.mock.calls[0]?.[0]).toMatchObject({
			filingYear: 2024,
			formData: { monthOf: "2024-02-29" },
		})
	})
	it("never fills missing TIN digits or generates withholding amounts from sales", async () => {
		const { service } = fixture()
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		const result = await service.prefillForm(
			{ formType: "1601-C", periodStart: "2026-01-01", periodEnd: "2026-01-31" },
			"actor"
		)
		expect(result.supported).toBe(false)
		expect(result.formData.taxpayerTin).toBe("")
		expect(result.formData.totalCompensation).toBeUndefined()
		expect(result.formData.totalTaxesWithheld).toBeUndefined()
	})
	it.each(["0619-E", "0619-F", "1601-C", "1601-EQ", "1601-FQ", "1604-C", "1604-E", "1604-F"])(
		"preserves the registered company identity and ZIP in the manual %s prefill",
		async formType => {
			const { service } = fixture()
			const internals = service as unknown as Internals
			jest
				.spyOn(internals, "resolveWorkspace")
				.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
			jest.spyOn(internals, "getCompany").mockResolvedValue({
				...company,
				tin: "123-456-789",
				branchCode: "123",
				zipCode: "0123",
				registeredPhone: "+63 2 8000 0000",
			})
			const result = await service.prefillForm(
				{ formType, periodStart: "2026-01-01", periodEnd: "2026-01-31" },
				"actor"
			)
			expect(result.supported).toBe(false)
			expect(result.formData).toMatchObject({
				taxpayerTin: "12345678900123",
				taxpayerName: company.legalName,
				registeredAddress: company.businessAddress,
				zipCode: "0123",
				contactNumber: "+63 2 8000 0000",
				rdoCode: company.rdoCode,
			})
			expect(result.formData.totalCompensation).toBeUndefined()
			expect(result.formData.totalTaxesWithheld).toBeUndefined()
		}
	)
	it("prefills the calendar year-end and verified ATC instead of an internal tax configuration code", async () => {
		const { service } = fixture()
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		jest.spyOn(service, "getReport").mockResolvedValue(report)
		const result = await service.prefillForm(
			{ formType: "2551Q", reportRunId: 7, periodStart: "2026-01-01", periodEnd: "2026-03-31" },
			"actor"
		)
		expect(result.formData.yearEndedMonth).toBe("12")
		expect(result.formData.quarter).toBe("first")
		expect(result.formData.scheduleRows).toEqual([
			{ atc: "PT010", taxableAmount: "1000.00", taxRate: "3.0000", taxDue: "30.00" },
		])
	})
	it("rejects a voided or period-mismatched prefill report", async () => {
		const { service } = fixture()
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		jest.spyOn(service, "getReport").mockResolvedValue({ ...report, status: "voided" })
		await expect(
			service.prefillForm(
				{ formType: "2551Q", reportRunId: 7, periodStart: "2026-01-01", periodEnd: "2026-03-31" },
				"actor"
			)
		).rejects.toThrow(/non-voided/)
	})
	it("overrides forged report-linked 2551Q source amounts with the persisted report values before saving", async () => {
		const { service, updateBuilder } = fixture()
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		jest.spyOn(internals, "resolveBranch").mockResolvedValue(null)
		jest.spyOn(internals, "writeAudit").mockResolvedValue(undefined)
		jest.spyOn(service, "getReport").mockResolvedValue(report)
		const canonical = {
			periodType: "calendar",
			yearEndedMonth: "12",
			yearEndedYear: "2026",
			quarter: "first",
			scheduleRows: [
				{ atc: "PT010", taxableAmount: "1000.00", taxRate: "3.0000", taxDue: "30.00" },
			],
		}
		jest
			.spyOn(service, "prefillForm")
			.mockResolvedValue({ supported: true, reason: null, reportRun: report, formData: canonical })
		const saved = { id: 9, formType: "2551Q", reportRunId: 7, status: "generated" } as Awaited<
			ReturnType<BirComplianceService["getForm"]>
		>
		jest.spyOn(service, "getForm").mockResolvedValue(saved)
		await service.saveForm(
			{
				id: 9,
				formType: "2551Q",
				reportRunId: 7,
				filingYear: 2026,
				formVersion: "2018",
				formNumber: "TEST",
				periodStart: "2026-01-01",
				periodEnd: "2026-03-31",
				status: "generated",
				templatePath: "/bir-forms/2551Q.pdf",
				formData: {
					scheduleRows: [{ atc: "PT010", taxableAmount: "0", taxRate: "0", taxDue: "0" }],
				},
			},
			"actor"
		)
		expect(updateBuilder.set.mock.calls[0]?.[0].formData).toEqual(canonical)
	})
	function sourceRefreshFixture(
		formType = "2551Q",
		currentOverrides: Record<string, unknown> = {}
	) {
		const result = fixture()
		const { service } = result
		const internals = service as unknown as Internals
		jest
			.spyOn(internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		jest.spyOn(internals, "getCompany").mockResolvedValue(company)
		jest.spyOn(internals, "resolveBranch").mockResolvedValue(null)
		jest.spyOn(internals, "writeAudit").mockResolvedValue(undefined)
		const source = { ...report, reportType: formType }
		jest.spyOn(service, "getReport").mockResolvedValue(source)
		const canonical = {
			periodType: "calendar",
			yearEndedMonth: "12",
			yearEndedYear: "2026",
			quarter: "first",
			...(formType === "2550Q"
				? {
						periodFrom: "2026-01-01",
						periodTo: "2026-03-31",
						vatableSales: "100.00",
						vatableOutputTax: "12.00",
						zeroRatedSales: "0.00",
						exemptSales: "0.00",
						domesticPurchases: "0.00",
						domesticPurchasesInputTax: "0.00",
						domesticPurchasesNoInputTax: "0.00",
						vatExemptImportations: "0.00",
						exemptSalesForAllocation: "0.00",
						totalSalesForAllocation: "100.00",
					}
				: {
						scheduleRows: [
							{ atc: "PT010", taxableAmount: "1000.00", taxRate: "3.0000", taxDue: "30.00" },
						],
					}),
		}
		jest
			.spyOn(service, "prefillForm")
			.mockResolvedValue({ supported: true, reason: null, reportRun: source, formData: canonical })
		const current = {
			id: 9,
			companyId: "company-a",
			formType,
			reportRunId: 6,
			branchId: null,
			periodStart: report.periodStart,
			periodEnd: report.periodEnd,
			status: "generated",
			...currentOverrides,
		} as Awaited<ReturnType<BirComplianceService["getForm"]>>
		jest.spyOn(service, "getForm").mockResolvedValue(current)
		const input = {
			id: 9,
			formType,
			reportRunId: 7,
			filingYear: 2026,
			formVersion: "current",
			formNumber: "SOURCE-REFRESH",
			periodStart: report.periodStart,
			periodEnd: report.periodEnd,
			status: "generated" as const,
			templatePath: "/bir-forms/source-refresh.pdf",
			formData: { ...canonical, taxPaidPreviously: "5.00", amendedReturn: "yes" },
		}
		return { ...result, input, internals, source, current }
	}
	it.each(["2550Q", "2551Q"])(
		"refreshes an editable %s source for the identical company/branch/period and retains manual credits",
		async formType => {
			const { service, input, updateBuilder } = sourceRefreshFixture(formType)
			await service.saveForm(input, "actor")
			expect(updateBuilder.set.mock.calls[0]?.[0]).toMatchObject({
				reportRunId: 7,
				formType,
				formData: { taxPaidPreviously: "5.00", amendedReturn: "yes" },
			})
		}
	)
	it.each([
		{ periodStart: "2025-10-01", periodEnd: "2025-12-31" },
		{ branchId: 12 },
		{ companyId: "company-b" },
	])("rejects refreshing a linked return whose original scope differs: %j", async scope => {
		const { service, input, updateBuilder } = sourceRefreshFixture("2551Q", scope)
		await expect(service.saveForm(input, "actor")).rejects.toThrow(
			/same company, tax type, branch, and filing period/
		)
		expect(updateBuilder.set).not.toHaveBeenCalled()
	})
	it("retains the original return reference on linked Form 0605 even when the period matches", async () => {
		const { service, input, updateBuilder, internals } = sourceRefreshFixture("0605")
		const paymentInternals = internals as typeof internals & {
			prepareLinked0605Form: () => Promise<{
				supported: boolean
				reason: null
				formData: Record<string, unknown>
			}>
		}
		jest.spyOn(paymentInternals, "prepareLinked0605Form").mockResolvedValue({
			supported: true,
			reason: null,
			formData: {
				yearEndedYear: "2026",
				yearEndedMonth: "12",
				returnPeriod: "2026-03-31",
				basicTax: "30.00",
			},
		})
		await expect(service.saveForm(input, "actor")).rejects.toThrow(/0605 must retain its original/)
		expect(updateBuilder.set).not.toHaveBeenCalled()
	})
	it.each(["reviewed", "finalized", "submitted", "voided"])(
		"keeps %s returns immutable during a source refresh",
		async status => {
			const { service, input, updateBuilder } = sourceRefreshFixture("2551Q", { status })
			await expect(service.saveForm(input, "actor")).rejects.toThrow(/immutable/)
			expect(updateBuilder.set).not.toHaveBeenCalled()
		}
	)
	it("rejects impossible and partial quarter dates before any database access", async () => {
		const { service, select } = fixture()
		await expect(
			service.generateReport(
				{ reportType: "2550Q", periodStart: "2026-01-01", periodEnd: "2026-02-30" },
				"actor"
			)
		).rejects.toThrow(/calendar dates/)
		await expect(
			service.preview2550Q({ periodStart: "2026-01-01", periodEnd: "2026-02-28" }, "actor")
		).rejects.toThrow(/complete calendar quarter/)
		expect(select).not.toHaveBeenCalled()
	})
})

describe("2551Q registered-period liability", () => {
	const quarter = { periodStart: "2026-07-01", periodEnd: "2026-09-30" }
	const rule = {
		id: 87,
		code: "NONVAT",
		rate: "0.0000",
		isDefault: false,
		effectiveFrom: new Date("2026-09-27T00:00:00.000Z"),
		effectiveTo: null as Date | null,
	}
	const registered = [{ formType: "2551Q", filingStartDate: "2019-03-11" }]
	const source = {
		...book,
		grossAmount: "1000.00",
		vatRate: "0.0000",
		taxComponents: {
			vatableNet: "0.00",
			exempt: "1000.00",
			zeroRated: "0.00",
			vat: "0.00",
			percentageTaxable: "1000.00",
		},
	}
	function nonVatFixture({
		configs = [rule],
		registrations = registered as unknown,
		books = [source] as Array<Record<string, unknown>>,
		regime = "non_vat",
		admin = false,
	} = {}) {
		const f = fixture()
		const readTables: unknown[] = []
		f.select.mockImplementation(() => {
			const query = selection([])
			query.from.mockImplementation(table => {
				readTables.push(table)
				if (table === taxConfigurations) return selection(configs)
				if (table === birReportRuns) return query
				throw new Error("Unexpected generation table")
			})
			return query
		})
		const internals = f.service as unknown as Internals
		jest.spyOn(internals, "resolveWorkspace").mockResolvedValue({
			companyId: "company-a",
			branchId: null,
			userName: "Actor",
			quanbyBirAdmin: admin,
		})
		jest.spyOn(internals, "getCompany").mockResolvedValue({
			businessTaxRegime: regime,
			registeredTaxTypes: registrations,
		})
		jest.spyOn(internals, "resolveBranch").mockResolvedValue(null)
		const loadBooks = jest.spyOn(internals, "loadPostedBooks").mockResolvedValue(books)
		const values = jest.fn().mockReturnValue({
			returning: jest.fn().mockResolvedValue([{ id: 23 }]),
		})
		const transaction = jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
			callback({ insert: jest.fn().mockReturnValue({ values }) })
		)
		Object.assign(f.db, { transaction })
		jest.spyOn(f.service, "getReport").mockResolvedValue({ id: 23 } as never)
		const generate = (period = quarter) =>
			f.service.generateReport({ reportType: "2551Q", ...period }, "actor")
		return { ...f, generate, values, transaction, readTables, loadBooks }
	}

	it.each([
		["2026-07-01", "2026-09-30", "3.0000", "30.00"],
		["2023-04-01", "2023-06-30", "1.0000", "10.00"],
	])(
		"uses registration and posted sales for %s to %s",
		async (periodStart, periodEnd, percentageTaxRate, percentageTaxDue) => {
			const { generate, values, readTables, db } = nonVatFixture()
			await expect(generate({ periodStart, periodEnd })).resolves.toEqual({ id: 23 })
			expect(values.mock.calls[0]![0].summary).toEqual(
				expect.objectContaining({
					grossTaxableSales: "1000.00",
					percentageTaxRate,
					percentageTaxDue,
					percentageTaxAtc: "PT010",
					registrationStartDate: "2019-03-11",
					percentageTaxBasis: "section-116-v1",
				})
			)
			expect(values.mock.calls[0]![0].summary).not.toHaveProperty("taxConfigurationId")
			expect(readTables).toEqual([birReportRuns])
			expect(db.update).not.toHaveBeenCalled()
		}
	)

	it.each(["2026-09-27", "2026-10-27"])(
		"does not backdate or require invoice rule %s for historical Q3",
		async effectiveFrom => {
			const config = { ...rule, effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`) }
			const before = { ...config }
			const { generate, values, readTables, db } = nonVatFixture({ configs: [config] })
			await expect(generate()).resolves.toEqual({ id: 23 })
			expect(values.mock.calls[0]![0].summary.percentageTaxDue).toBe("30.00")
			expect(config).toEqual(before)
			expect(readTables).not.toContain(taxConfigurations)
			expect(db.update).not.toHaveBeenCalled()
		}
	)

	it.each([
		{ configs: [] },
		{ configs: [rule, { ...rule, id: 88, code: "OTHER", isDefault: true }] },
	])(
		"does not require unique current invoice codes for a registered quarter: %p",
		async ({ configs }) => {
			const { generate, values, readTables } = nonVatFixture({ configs })
			await generate()
			expect(values.mock.calls[0]![0].summary.percentageTaxDue).toBe("30.00")
			expect(readTables).not.toContain(taxConfigurations)
		}
	)

	it("supports a nil Q3 return without changing a code entered September 27", async () => {
		const { generate, values, readTables } = nonVatFixture({ books: [] })
		await generate()
		expect(values.mock.calls[0]![0].summary).toMatchObject({
			sourceCount: 0,
			grossTaxableSales: "0.00",
			percentageTaxDue: "0.00",
			registrationStartDate: "2019-03-11",
		})
		expect(readTables).toEqual([birReportRuns])
	})

	it.each([
		{ registrations: [{ formType: "2551Q" }] },
		{ registrations: [{ formType: "2551Q", filingStartDate: "invalid" }] },
		{ registrations: [{ formType: "2551Q", filingStartDate: "2026-02-30" }] },
		{ registrations: [...registered, { formType: "2551Q", filingStartDate: "2020-01-01" }] },
	])(
		"fails closed for missing or conflicting registration dates: %p",
		async ({ registrations }) => {
			const { generate, transaction, loadBooks } = nonVatFixture({ registrations })
			await expect(generate()).rejects.toThrow(
				/unambiguous registered filing start date in Company Profile/
			)
			expect(loadBooks).not.toHaveBeenCalled()
			expect(transaction).not.toHaveBeenCalled()
		}
	)

	it.each(["2026-07-02", "2026-09-27", "2026-10-01"])(
		"requires manual first-period review for actual registration %s",
		async filingStartDate => {
			const { generate, transaction } = nonVatFixture({
				registrations: [{ formType: "2551Q", filingStartDate }],
			})
			await expect(generate()).rejects.toThrow(/actual registration.*first or short-period/)
			expect(transaction).not.toHaveBeenCalled()
		}
	)

	it("accepts registration on the quarter's first day and identical canonical duplicates", async () => {
		const { generate } = nonVatFixture({
			registrations: [
				{ formType: "2551Q", filingStartDate: "2026-07-01" },
				{ formType: "2551-q", filingStartDate: "2026-07-01" },
			],
		})
		await expect(generate()).resolves.toEqual({ id: 23 })
	})

	it.each([false, true])(
		"never invents a registration for an unregistered company, admin=%s",
		async admin => {
			const { generate, transaction } = nonVatFixture({ registrations: [], admin })
			await expect(generate()).rejects.toThrow(
				admin ? /registered filing start date/ : /not registered/
			)
			expect(transaction).not.toHaveBeenCalled()
		}
	)

	it("retains VAT-registration eligibility checks", async () => {
		const { generate, transaction } = nonVatFixture({ regime: "vat" })
		await expect(generate()).rejects.toThrow(/only to companies configured as Non-VAT/)
		expect(transaction).not.toHaveBeenCalled()
	})

	it("rejects VAT-bearing posted sales regardless of current invoice configuration", async () => {
		const { generate, transaction } = nonVatFixture({
			books: [
				{
					...source,
					taxComponents: { ...source.taxComponents, vat: "20.00" },
				},
			],
		})
		await expect(generate()).rejects.toThrow(/cannot include sales with output VAT/)
		expect(transaction).not.toHaveBeenCalled()
	})
})

describe("registered-form API authorization", () => {
	function scoped(rows: unknown[][] = [], registeredTaxTypes: unknown = []) {
		const f = fixture(rows)
		jest
			.spyOn(f.service as unknown as Internals, "resolveWorkspace")
			.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Actor" })
		const companySpy = jest
			.spyOn(f.service as unknown as Internals, "getCompany")
			.mockResolvedValue({ registeredTaxTypes, businessTaxRegime: "vat" })
		return { ...f, companySpy }
	}
	const period = { periodStart: "2026-01-01", periodEnd: "2026-03-31" }
	it.each(["get", "status", "export"])(
		"blocks %s on a record whose form was deregistered",
		async action => {
			const { service, updateBuilder, companySpy } = scoped(
				[[{ id: 9, companyId: "company-a", formType: "2550Q" }]],
				[{ formType: "2551Q" }]
			)
			const result =
				action === "get"
					? service.getForm(9, "actor")
					: action === "status"
						? service.setFormStatus({ id: 9, status: "voided" }, "actor")
						: service.exportForm({ id: 9, format: "json" }, "actor")
			await expect(result).rejects.toMatchObject({ status: 403 })
			expect(companySpy).toHaveBeenCalledWith("company-a")
			expect(updateBuilder.set).not.toHaveBeenCalled()
		}
	)
	it("denies direct save, prefill, deadline and targeted list calls before reading/writing form data", async () => {
		const { service, select, updateBuilder } = scoped()
		await expect(
			service.saveForm(
				{ formType: "2550Q", filingYear: 2026, ...period, formData: {}, templatePath: "" },
				"actor"
			)
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.prefillForm({ formType: "2550Q", ...period }, "actor")
		).rejects.toMatchObject({ status: 403 })
		await expect(
			service.filingDeadline({ formType: "2550Q", ...period }, "actor")
		).rejects.toMatchObject({ status: 403 })
		await expect(service.listForms({ formType: "2550Q" }, "actor")).rejects.toMatchObject({
			status: 403,
		})
		await expect(service.listForms({}, "actor")).resolves.toEqual([])
		expect(select).not.toHaveBeenCalled()
		expect(updateBuilder.set).not.toHaveBeenCalled()
	})
	it("restricts form lists to the actor company and its exact registered forms", async () => {
		const { service, selections } = scoped([[]], [{ formType: " 2550q " }])
		await expect(service.listForms({}, "actor")).resolves.toEqual([])
		const query = new PgDialect().sqlToQuery(selections[0]!.where.mock.calls[0]![0])
		expect(query.params).toContain("company-a")
		expect(query.params).toContain("2550Q")
		expect(query.params).not.toContain("2551Q")
	})
	it("returns not-found for another company's record before registration lookup", async () => {
		const { service, companySpy, selections } = scoped([[]], [{ formType: "2550Q" }])
		await expect(service.getForm(9, "actor")).rejects.toMatchObject({ status: 404 })
		expect(new PgDialect().sqlToQuery(selections[0]!.where.mock.calls[0]![0]).params).toContain(
			"company-a"
		)
		expect(companySpy).not.toHaveBeenCalled()
	})
	it("blocks tax report reads and lists when the related form is unregistered", async () => {
		const { service } = scoped([[{ id: 9, companyId: "company-a", reportType: "2550Q" }]])
		await expect(service.getReport(9, "actor")).rejects.toMatchObject({ status: 403 })
		await expect(service.listReports({ reportType: "2550Q" }, "actor")).rejects.toMatchObject({
			status: 403,
		})
	})
	it("calculates for the signed-in company's registration only", async () => {
		const { service, select, companySpy } = scoped(
			[],
			[{ formType: "2550Q", filingStartDate: "2024-01-01" }]
		)
		await expect(
			service.filingDeadline({ formType: "2550Q", ...period, filingChannel: "non_efps" }, "actor")
		).resolves.toMatchObject({ baseDueDate: "2026-04-25", finalDueDate: null })
		expect(companySpy).toHaveBeenCalledWith("company-a")
		expect(select).not.toHaveBeenCalled()
	})
})

describe("platform BIR registration exception", () => {
	it("allows granted actors while preserving company scope and missing-date review", async () => {
		const previous = process.env.PLATFORM_ADMIN_USER_IDS
		process.env.PLATFORM_ADMIN_USER_IDS = "platform-test"
		try {
			const { service, selections } = fixture([[]])
			jest
				.spyOn(service as any, "resolveWorkspace")
				.mockResolvedValue({ companyId: "company-a", branchId: null, userName: "Admin" })
			jest
				.spyOn(service as any, "getCompany")
				.mockResolvedValue({ registeredTaxTypes: [], rdoCode: "043" })
			await expect(service.listForms({}, "platform-test")).resolves.toEqual([])
			const query = new PgDialect().sqlToQuery(selections[0]!.where.mock.calls[0]![0])
			expect(query.params).toContain("company-a")
			expect(query.params).toContain("2550Q")
			expect(query.params).toContain("2551Q")
			await expect(
				service.filingDeadline(
					{
						formType: "2550Q",
						periodStart: "2026-01-01",
						periodEnd: "2026-03-31",
						filingChannel: "non_efps",
					},
					"platform-test"
				)
			).resolves.toMatchObject({ status: "needs_review", adjustedDueDate: null })
			const check = (actor: string, form = "2550Q") =>
				(service as any).assertRegisteredForm({ registeredTaxTypes: [] }, form, actor)
			expect(() => check("platform-test")).not.toThrow()
			expect(() => check("company-admin")).toThrow(/not registered/)
			expect(() => check("platform-test", "UNKNOWN")).toThrow(/not registered/)
		} finally {
			if (previous === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
			else process.env.PLATFORM_ADMIN_USER_IDS = previous
		}
	})
})

test.each([
	["admin@quanby.com", true, true],
	["other@company.test", true, false],
	["admin@quanby.com", false, false],
])("BIR-only administrator identity %s / %s", async (email, isAdmin, expected) => {
	const { service } = fixture([
		[{ companyId: "company-a", email, isAdmin, role: "admin", userName: "Admin" }],
	])
	const workspace = await (service as any).resolveWorkspace("actor")
	expect(workspace.quanbyBirAdmin).toBe(expected)
	const check = () =>
		(service as any).assertRegisteredForm(
			{ registeredTaxTypes: [] },
			"0619-E",
			"actor",
			workspace.quanbyBirAdmin
		)
	if (expected) expect(check).not.toThrow()
	else expect(check).toThrow(/not registered/)
})

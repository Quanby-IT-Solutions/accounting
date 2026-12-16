import { BENEFICIARY_ID_TYPES } from "@repo/contracts/receipt-template"
import {
	auditLogs,
	branches,
	documentSeries,
	salesInvoiceLines,
	salesInvoices,
} from "@repo/db/schema"

import * as companyBranchScope from "@/common/security/company-branch-scope"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

// The real lookup reads the users table; these tests supply the signed-in company user instead.
beforeEach(() => {
	jest.spyOn(companyBranchScope, "requireCompanyBranchScope").mockImplementation(
		async (actorId, options) =>
			({
				companyId: "company-a",
				branchId: options?.requireConcrete ? 3 : null,
				actor: { id: actorId, companyId: "company-a", role: "accountant" },
			}) as never
	)
})

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-11-28T00:00:00Z") }))
afterEach(() => jest.useRealTimers())

const input = {
	companyId: "company-a",
	transactionDate: "2026-11-28",
	documentType: "sales_invoice",
	salesType: "credit",
	lineItems: [],
}
const verifiedInput = {
	beneficiaryIdType: "pwd",
	beneficiaryIdNo: "TEST-ID",
	discountBeneficiaryName: "Synthetic beneficiary",
	discountBeneficiaryAddress: "Synthetic address",
	statutoryBenefitVerification: {
		identityVerified: true,
		personalUseVerified: true,
		evidenceReference: "Synthetic verified documents",
		scPwd20DocumentsVerified: true,
	},
}
const recordedVerification = {
	...verifiedInput.statutoryBenefitVerification,
	verifiedById: "original-verifier",
	verifiedAt: "2026-11-28T00:00:00Z",
	policyVersion: "2026-11-28",
}

function fixture(existing: Record<string, unknown> | null = null) {
	const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	const state = {
		nextNo: 1,
		invoice: existing
			? { id: 42, companyId: "company-a", status: "draft", amountPaid: "0.00", ...existing }
			: (null as any),
	}
	const updatedValues: Record<string, unknown>[] = []
	const insertedTables: unknown[] = []
	const tx = {
		execute: async () => ({ rows: [{ id: 1, nextNo: state.nextNo, endNo: 100 }] }),
		select: () => {
			let table: unknown
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: () => query,
				limit: () => query,
				for: async () => [state.invoice],
				orderBy: async () => [],
				then: (resolve: (value: unknown[]) => unknown) =>
					Promise.resolve(
						table === salesInvoices
							? [state.invoice]
							: table === branches
								? [{ code: "000", isHeadOffice: true }]
								: []
					).then(resolve),
			}
			return query
		},
		update: (table: unknown) => ({
			set: (values: any) => ({
				where: () => {
					if (table === documentSeries) {
						state.nextNo = values.nextNo
						return Promise.resolve()
					}
					return {
						returning: async () => {
							updatedValues.push(values)
							Object.assign(state.invoice, values)
							return [state.invoice]
						},
					}
				},
			}),
		}),
		insert: (table: unknown) => ({
			values: (values: any) => {
				insertedTables.push(table)
				if (table !== salesInvoices) return Promise.resolve()
				state.invoice = { id: 42, ...values }
				return { returning: async () => [state.invoice] }
			},
		}),
		delete: () => ({ where: async () => undefined }),
	}
	service.db = {
		execute: jest.fn(async () => ({ rows: [] })),
		// A refused save is audited outside the rolled-back transaction.
		insert: (table: unknown) => ({
			values: () => ({
				returning: async () => {
					expect(table).toBe(auditLogs)
					return [{ id: 1 }]
				},
			}),
		}),
		transaction: jest.fn(async operation => {
			const before = structuredClone(state)
			try {
				return await operation(tx)
			} catch (error) {
				Object.assign(state, before)
				throw error
			}
		}),
	}
	service.assertCompany = jest.fn()
	service.assertCreateUpdatePreconditions = jest.fn()
	service.computeTotals = jest.fn(async () => ({
		lines: [],
		sellerVatRegistrationType: "vat",
		grossAmount: "112.00",
		discountAmount: "0.00",
		vatableAmount: "100.00",
		vatExemptAmount: "0.00",
		zeroRatedAmount: "0.00",
		outputVatAmount: "12.00",
		netAmount: "112.00",
	}))
	service.getInvoiceRow = jest.fn(async () => structuredClone(state.invoice))
	service.get = jest.fn(async () => structuredClone(state.invoice))
	service.postWithinTransaction = jest.fn(async () => {
		state.invoice.status = "posted"
	})
	service.documentArchive = { captureInvoice: jest.fn() }
	return { service, state, tx, updatedValues, insertedTables }
}

describe("invoice beneficiary identity metadata", () => {
	it.each(["1900-01-01", "2099-12-31"])(
		"ignores forged electronic draft date %s before benefit calculations",
		async transactionDate => {
			const { service, state } = fixture({ transactionDate: new Date("2026-11-28T00:00:00Z") })
			const request = { ...input, id: 42, transactionDate }
			await service.update(request, "actor")
			expect(state.invoice.transactionDate).toEqual(new Date("2026-11-28T00:00:00Z"))
			expect(request.transactionDate).toBe(transactionDate)
		}
	)

	it("does not let an existing electronic draft claim a paper serial to bypass its date", async () => {
		const { service, state } = fixture({ transactionDate: new Date("2026-11-28T00:00:00Z") })
		const before = structuredClone(state)
		await expect(
			service.update({ ...input, id: 42, manualSerial: "PAPER-OLD" }, "actor")
		).rejects.toThrow("Manual paper invoice recovery is gated")
		expect(state).toEqual(before)
	})

	it("requires deliberate current-day group review even when the saved beneficiaries are resubmitted", async () => {
		const { service, state } = fixture({ transactionDate: new Date("2026-11-27T00:00:00Z") })
		service.invoiceDateMetadata = jest.fn().mockResolvedValue({
			manualSerial: null,
			allocation: { allocations: [{ idNo: "SAVED-ID" }] },
		})
		const request = { ...input, id: 42, groupBeneficiaries: [{ idNo: "SAVED-ID" }] }
		for (const groupDiscountReviewedForDate of [undefined, "2026-11-27"])
			await expect(
				service.update({ ...request, groupDiscountReviewedForDate }, "actor")
			).rejects.toThrow("Reverify")
		expect(service.computeTotals).not.toHaveBeenCalled()
		const before = structuredClone(state)
		service.computeTotals.mockRejectedValue(new Error("Reviewed group must be recalculated"))
		await expect(
			service.update({ ...request, groupDiscountReviewedForDate: "2026-11-28" }, "actor")
		).rejects.toThrow("Reviewed group must be recalculated")
		expect(service.computeTotals).toHaveBeenCalledTimes(1)
		expect(state).toEqual(before)
	})

	it.each([
		{ beneficiaryIdType: "senior_citizen", beneficiaryIdNo: "TEST-ID" },
		{ beneficiaryIdType: "pwd", beneficiaryIdNo: "OTHER-ID" },
		{ discountBeneficiaryName: "Another beneficiary" },
	])(
		"requires explicit re-verification when omitted saved context would move: %j",
		async changed => {
			const { service, state } = fixture({
				...verifiedInput,
				statutoryBenefitVerification: recordedVerification,
				transactionDate: new Date("2026-11-28T00:00:00Z"),
				oscaPwdIdNo: null,
			})
			const before = structuredClone(state.invoice)
			await expect(service.update({ ...input, id: 42, ...changed }, "actor")).rejects.toThrow(
				"Reverify the statutory benefit"
			)
			expect(service.computeTotals).not.toHaveBeenCalled()
			expect(state.invoice).toEqual(before)
		}
	)
	it("preserves omitted saved verification and allows an address correction without repricing", async () => {
		const { service, state } = fixture({
			...verifiedInput,
			statutoryBenefitVerification: recordedVerification,
			transactionDate: new Date("2026-11-28T00:00:00Z"),
			oscaPwdIdNo: null,
			scPwdDiscount: "20.00",
			additionalVat: "0.00",
		})
		const snapshot = {
			lines: [],
			netAmount: "80.00",
			outputVatAmount: "0.00",
			statutoryDiscountAmount: "20.00",
			statutoryDiscountBreakdown: [],
			statutoryBenefitVerification: recordedVerification,
		}
		service.computeRecordedInvoiceTotals = jest.fn(async () => snapshot)
		await expect(
			service.update({ ...input, id: 42, discountBeneficiaryAddress: "Corrected address" }, "actor")
		).resolves.toMatchObject({
			statutoryBenefitVerification: recordedVerification,
			discountBeneficiaryAddress: "Corrected address",
			discountBeneficiaryName: "Synthetic beneficiary",
			netAmount: "80.00",
		})
		expect(service.computeTotals).not.toHaveBeenCalled()
		expect(service.computeRecordedInvoiceTotals).toHaveBeenCalledTimes(1)
		expect(state.invoice.statutoryBenefitVerification.verifiedById).toBe("original-verifier")
	})
	it("uses the server day when identity is explicitly reverified", async () => {
		const { service } = fixture({
			...verifiedInput,
			statutoryBenefitVerification: recordedVerification,
			transactionDate: new Date("2026-11-28T00:00:00Z"),
			oscaPwdIdNo: null,
		})
		await service.update(
			{
				...input,
				id: 42,
				...verifiedInput,
				beneficiaryIdNo: "NEW-ID",
				transactionDate: "2026-11-29",
			},
			"actor"
		)
		expect(service.computeTotals.mock.calls[0][6]).toMatchObject({
			beneficiaryIdNo: "NEW-ID",
			transactionDate: "2026-11-28",
			verification: { verifiedById: "actor" },
		})
	})
	it("requires explicit ordinary-source review before clearing saved verification", async () => {
		const { service } = fixture({
			...verifiedInput,
			statutoryBenefitVerification: recordedVerification,
		})
		await expect(
			service.update({ ...input, id: 42, statutoryBenefitVerification: null }, "actor")
		).rejects.toThrow("Review and confirm the original ordinary tax treatment")
		expect(service.computeTotals).not.toHaveBeenCalled()
	})
	it("requires reviewed active original tax and original promotion when clearing a benefit", async () => {
		const { service } = fixture()
		const invoice = {
			statutoryDiscountBreakdown: [
				{
					lineNo: 1,
					originalTaxType: "vatable",
					originalTaxRate: "0.12",
					originalDiscountAmount: "5.00",
				},
			],
		}
		const tax = { id: 7, companyId: "company-a", isActive: true, taxType: "vatable", rate: "0.12" }
		const tx = { select: () => ({ from: () => ({ where: async () => [tax] }) }) }
		const clear = {
			...input,
			id: 42,
			statutoryBenefitVerification: null,
			statutoryBenefitClearConfirmed: true,
			lineItems: [{ quantity: "1", unitPrice: "112.00", taxConfigId: 7, discountAmount: "5.00" }],
		}
		await expect(service.assertOrdinaryBenefitClear(clear, invoice, tx)).resolves.toBeUndefined()
		await expect(
			service.assertOrdinaryBenefitClear(
				{ ...clear, lineItems: [{ ...clear.lineItems[0], discountAmount: "32.00" }] },
				invoice,
				tx
			)
		).rejects.toThrow("original ordinary discount")
		tax.taxType = "vat_exempt"
		await expect(service.assertOrdinaryBenefitClear(clear, invoice, tx)).rejects.toThrow(
			"verified original ordinary tax treatment"
		)
		tax.taxType = "vatable"
		tax.rate = "0.15"
		await expect(service.assertOrdinaryBenefitClear(clear, invoice, tx)).rejects.toThrow(
			"verified original ordinary tax treatment"
		)
		tax.rate = "0.12"
		tax.isActive = false
		await expect(service.assertOrdinaryBenefitClear(clear, invoice, tx)).rejects.toThrow(
			"active company ordinary tax"
		)
	})
	it("records the authenticated verifier and calculates inside the invoice transaction", async () => {
		const { service, tx, state } = fixture()
		service.computeTotals.mockImplementation(async (...args: any[]) => {
			expect(args[5]).toBe(tx)
			expect(args[6]).toMatchObject({
				beneficiaryType: "pwd",
				beneficiaryIdNo: "TEST-ID",
				verification: {
					...verifiedInput.statutoryBenefitVerification,
					verifiedById: "actor",
					verifiedAt: expect.any(String),
					policyVersion: "2026-11-28",
				},
			})
			expect(service.db.transaction).toHaveBeenCalledTimes(1)
			return {
				lines: [],
				netAmount: "100.00",
				outputVatAmount: "0.00",
				statutoryDiscountAmount: "20.00",
				statutoryDiscountBreakdown: [],
			}
		})
		await service.create({ ...input, ...verifiedInput }, {}, "actor")
		expect(state.invoice.statutoryBenefitVerification).toMatchObject({
			verifiedById: "actor",
			verifiedAt: expect.any(String),
			policyVersion: "2026-11-28",
		})
	})
	it("does not apply benefits without an authenticated verifier", async () => {
		const { service, state } = fixture()
		await expect(service.create({ ...input, ...verifiedInput })).rejects.toThrow(
			"authenticated verifier"
		)
		expect(state.invoice).toBeNull()
		expect(service.computeTotals).not.toHaveBeenCalled()
	})
	it("rolls back verifier evidence and invoice numbering when benefit calculation fails", async () => {
		const { service, state } = fixture()
		service.computeTotals.mockRejectedValue(new Error("missing required item evidence"))
		await expect(service.create({ ...input, ...verifiedInput }, {}, "actor")).rejects.toThrow(
			"missing required item evidence"
		)
		expect(state).toEqual({ nextNo: 1, invoice: null })
	})
	it.each(BENEFICIARY_ID_TYPES)(
		"returns saved %s metadata through the invoice read model",
		async beneficiaryIdType => {
			const { service, state } = fixture({
				beneficiaryIdType,
				beneficiaryIdNo: "SAVED-ID",
				receiptNo: "000001",
				invoiceNo: "000001",
				salesType: "credit",
				netAmount: "112.00",
				withholdingTax: "0.00",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			service.db.select = jest.fn(() => ({
				from: () => ({ where: () => ({ orderBy: async () => [] }) }),
			}))
			const [invoice] = await service.hydrateInvoices([state.invoice])
			expect(invoice).toMatchObject({ beneficiaryIdType, beneficiaryIdNo: "SAVED-ID" })
		}
	)
	it.each(BENEFICIARY_ID_TYPES)(
		"persists %s identity without activating SC/PWD tax policy",
		async beneficiaryIdType => {
			const { service, insertedTables } = fixture()
			const invoice = await service.create(
				{ ...input, beneficiaryIdType, beneficiaryIdNo: "  TEST-ID  " },
				{},
				"actor"
			)
			expect(invoice).toMatchObject({
				beneficiaryIdType,
				beneficiaryIdNo: "TEST-ID",
				oscaPwdIdNo: null,
				netAmount: "112.00",
				outputVatAmount: "12.00",
				discountAmount: "0.00",
			})
			expect(service.computeTotals).toHaveBeenCalledWith(
				[],
				"company-a",
				false,
				true,
				undefined,
				expect.any(Object),
				undefined
			)
			expect(insertedTables).toEqual([salesInvoices, salesInvoiceLines, auditLogs])
		}
	)
	it.each(["senior_citizen", "pwd"])(
		"requires reviewed per-item verification for a new %s legacy discount request",
		async beneficiaryIdType => {
			const { service } = fixture()
			await expect(
				service.create(
					{
						...input,
						beneficiaryIdType,
						beneficiaryIdNo: " TEST-ID ",
						oscaPwdIdNo: "TEST-ID",
						discountBeneficiaryName: "Synthetic beneficiary",
						discountBeneficiaryAddress: "Synthetic address",
					},
					{},
					"actor"
				)
			).rejects.toThrow("verify the statutory benefit")
			expect(service.computeTotals).not.toHaveBeenCalled()
			expect(service.db.transaction).not.toHaveBeenCalled()
		}
	)
	it.each([
		{ beneficiaryIdType: "pwd" },
		{ beneficiaryIdNo: "ID" },
		{ beneficiaryIdType: null, beneficiaryIdNo: "ID" },
		{ beneficiaryIdType: "pwd", beneficiaryIdNo: null },
		{ beneficiaryIdType: "pwd", beneficiaryIdNo: " " },
		{ beneficiaryIdType: "unknown", beneficiaryIdNo: "ID" },
		{ beneficiaryIdType: "pwd", beneficiaryIdNo: "X".repeat(121) },
		{ beneficiaryIdType: "pwd", beneficiaryIdNo: "ID", oscaPwdIdNo: "OTHER" },
		{ beneficiaryIdType: "national_athlete_coach", beneficiaryIdNo: "ID", oscaPwdIdNo: "ID" },
		{ beneficiaryIdType: "solo_parent", beneficiaryIdNo: "ID", oscaPwdIdNo: "ID" },
		{ beneficiaryIdType: "medal_of_valor_awardee", beneficiaryIdNo: "ID", oscaPwdIdNo: "ID" },
		{ beneficiaryIdType: "medal_of_valor_dependent", beneficiaryIdNo: "ID", oscaPwdIdNo: "ID" },
	])("rejects inconsistent identity before calculating or writing: %j", async fields => {
		const { service } = fixture()
		await expect(service.create({ ...input, ...fields }, {}, "actor")).rejects.toThrow()
		expect(service.computeTotals).not.toHaveBeenCalled()
		expect(service.db.transaction).not.toHaveBeenCalled()
	})
	it("preserves omitted identity under the update lock, including a concurrent metadata change", async () => {
		const { service, state, updatedValues } = fixture({
			beneficiaryIdType: "pwd",
			beneficiaryIdNo: "OLD-ID",
		})
		const transaction = service.db.transaction.getMockImplementation()
		service.db.transaction.mockImplementation(
			async (operation: (client: unknown) => Promise<unknown>) => {
				Object.assign(state.invoice, {
					beneficiaryIdType: "medal_of_valor_awardee",
					beneficiaryIdNo: "CURRENT-ID",
				})
				return transaction(operation)
			}
		)
		await expect(service.update({ ...input, id: 42 }, "actor")).resolves.toMatchObject({
			beneficiaryIdType: "medal_of_valor_awardee",
			beneficiaryIdNo: "CURRENT-ID",
		})
		expect(updatedValues[0]).not.toHaveProperty("beneficiaryIdType")
		expect(updatedValues[0]).not.toHaveProperty("beneficiaryIdNo")
	})
	it.each([
		{ beneficiaryIdType: "solo_parent", beneficiaryIdNo: " NEW-ID " },
		{ beneficiaryIdType: null, beneficiaryIdNo: null },
	])("replaces or clears the explicit pair atomically: %j", async fields => {
		const { service } = fixture({ beneficiaryIdType: "pwd", beneficiaryIdNo: "OLD-ID" })
		await expect(service.update({ ...input, id: 42, ...fields }, "actor")).resolves.toMatchObject({
			...fields,
			beneficiaryIdNo: fields.beneficiaryIdNo?.trim() ?? null,
		})
		expect(service.computeTotals).toHaveBeenCalledWith(
			[],
			"company-a",
			false,
			false,
			undefined,
			expect.any(Object),
			undefined
		)
	})
	it("rejects legacy automatic policy against an omitted saved non-SC/PWD identity", async () => {
		const { service } = fixture({
			beneficiaryIdType: "medal_of_valor_dependent",
			beneficiaryIdNo: "MOV-ID",
		})
		await expect(
			service.update({ ...input, id: 42, oscaPwdIdNo: "MOV-ID" }, "actor")
		).rejects.toThrow("different beneficiary ID category")
		expect(service.db.transaction).not.toHaveBeenCalled()
	})
	it("persists server-calculated rate proof on creation and ignores client-authored evidence", async () => {
		const { service } = fixture()
		const proof = [
			{
				lineNo: 1,
				description: "Synthetic statutory sale",
				discountRate: "0.20",
				discountBase: "100.00",
				discountAmount: "20.00",
				vatExemptionRate: "0.12",
				vatExemptionAmount: "12.00",
			},
		]
		service.computeTotals.mockResolvedValue({
			lines: [],
			sellerVatRegistrationType: "vat",
			grossAmount: "112.00",
			discountAmount: "32.00",
			vatableAmount: "0.00",
			vatExemptAmount: "80.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			netAmount: "80.00",
			statutoryDiscountAmount: "20.00",
			statutoryDiscountBreakdown: proof,
		})
		await expect(
			service.create(
				{
					...input,
					...verifiedInput,
					oscaPwdIdNo: "TEST-ID",
					discountBeneficiaryName: "Synthetic beneficiary",
					discountBeneficiaryAddress: "Synthetic address",
					statutoryDiscountBreakdown: [{ discountRate: "0.05" }],
				},
				{},
				"actor"
			)
		).resolves.toMatchObject({ statutoryDiscountBreakdown: proof, netAmount: "80.00" })
	})
	it("captures fresh server proof on edit and clears it when automatic discount is disabled", async () => {
		const proof = [
			{
				lineNo: 1,
				description: "Synthetic statutory sale",
				discountRate: "0.20",
				discountBase: "100.00",
				discountAmount: "20.00",
				vatExemptionRate: "0.12",
				vatExemptionAmount: "12.00",
			},
		]
		const { service } = fixture({
			statutoryDiscountBreakdown: [{ ...proof[0], vatExemptionRate: "0.10" }],
		})
		service.computeTotals.mockResolvedValueOnce({
			lines: [],
			sellerVatRegistrationType: "vat",
			grossAmount: "112.00",
			discountAmount: "32.00",
			vatableAmount: "0.00",
			vatExemptAmount: "80.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "0.00",
			netAmount: "80.00",
			statutoryDiscountAmount: "20.00",
			statutoryDiscountBreakdown: proof,
		})
		await expect(
			service.update(
				{
					...input,
					...verifiedInput,
					id: 42,
					oscaPwdIdNo: "TEST-ID",
					discountBeneficiaryName: "Synthetic beneficiary",
					discountBeneficiaryAddress: "Synthetic address",
				},
				"actor"
			)
		).resolves.toMatchObject({ statutoryDiscountBreakdown: proof })
		await expect(
			service.update(
				{
					...input,
					id: 42,
					statutoryBenefitVerification: null,
					statutoryBenefitClearConfirmed: true,
				},
				"actor"
			)
		).resolves.toMatchObject({
			statutoryDiscountBreakdown: null,
			netAmount: "112.00",
		})
	})
	it("includes saved server proof in invoice reads without recreating legacy evidence", async () => {
		const proof = [
			{
				lineNo: 1,
				description: "Synthetic statutory sale",
				discountRate: "0.20",
				discountBase: "100.00",
				discountAmount: "20.00",
				vatExemptionRate: "0.12",
				vatExemptionAmount: "12.00",
			},
		]
		const { service, state } = fixture({
			statutoryDiscountBreakdown: proof,
			receiptNo: "000001",
			invoiceNo: "000001",
			salesType: "credit",
			netAmount: "80.00",
			withholdingTax: "0.00",
			createdAt: new Date(),
			updatedAt: new Date(),
		})
		service.db.select = jest.fn(() => ({
			from: () => ({ where: () => ({ orderBy: async () => [] }) }),
		}))
		expect((await service.hydrateInvoices([state.invoice]))[0].statutoryDiscountBreakdown).toEqual(
			proof
		)
		delete state.invoice.statutoryDiscountBreakdown
		expect(
			(await service.hydrateInvoices([state.invoice]))[0].statutoryDiscountBreakdown
		).toBeNull()
	})
})

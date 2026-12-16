import { documentSeries, salesInvoiceLines, salesInvoices } from "@repo/db/schema"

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

describe("accounting invoice saving", () => {
	const input = {
		companyId: "company-a",
		customerId: 1,
		documentType: "service_invoice",
		salesType: "cash",
		lineItems: [],
	}
	function service() {
		return Object.create(SalesInvoiceOfficialReceiptService.prototype) as any
	}
	it("does not require POS records, but still verifies customer ownership", async () => {
		const target = service()
		target.assertInvoiceScope = jest.fn()
		target.getBranch = jest.fn()
		target.getTerminal = jest.fn()
		target.getCustomer = jest
			.fn()
			.mockResolvedValue({ companyId: "company-a", arStatus: "good_standing" })
		await target.assertCreateUpdatePreconditions(input)
		expect(target.getBranch).not.toHaveBeenCalled()
		expect(target.getTerminal).not.toHaveBeenCalled()
		target.getCustomer.mockResolvedValue({ companyId: "company-b" })
		await expect(target.assertCreateUpdatePreconditions(input)).rejects.toThrow(
			"Customer does not belong"
		)
	})
	function creationFixture() {
		const target = service()
		target.assertCompany = jest.fn()
		target.assertCreateUpdatePreconditions = jest.fn()
		target.computeTotals = jest.fn().mockResolvedValue({ lines: [], netAmount: "100.00" })
		target.documentArchive = { captureInvoice: jest.fn() }
		const state = { nextNo: 1, invoice: null as any }
		const insertedRows = new Map<unknown, any>()
		let inTransaction = false
		const tx = {
			execute: async () => ({ rows: [{ id: 1, nextNo: state.nextNo, endNo: 100 }] }),
			update: (table: unknown) => ({
				set: (values: any) => ({
					where: async () => {
						if (table === documentSeries) state.nextNo = values.nextNo
					},
				}),
			}),
			insert: (table: unknown) => ({
				values: (values: any) => {
					insertedRows.set(table, values)
					if (table !== salesInvoices) return Promise.resolve()
					state.invoice = { id: 42, ...values }
					return { returning: async () => [state.invoice] }
				},
			}),
		}
		target.db = {
			transaction: jest.fn(async operation => {
				const before = structuredClone(state)
				inTransaction = true
				try {
					return await operation(tx)
				} catch (error) {
					Object.assign(state, before)
					throw error
				} finally {
					inTransaction = false
				}
			}),
		}
		target.postWithinTransaction = jest.fn(async client => {
			expect(client).toBe(tx)
			expect(inTransaction).toBe(true)
			state.invoice.status = "posted"
		})
		target.get = jest.fn(async () => structuredClone(state.invoice))
		return { target, state, tx, insertedRows }
	}

	it.each(["cash", "credit"])(
		"posts new %s invoices inside their creation transaction",
		async salesType => {
			const { target, state, tx } = creationFixture()
			await expect(target.create({ ...input, salesType }, {}, "user-a")).resolves.toMatchObject({
				id: 42,
				status: "posted",
			})
			expect(target.postWithinTransaction).toHaveBeenCalledWith(tx, 42, "user-a")
			expect(target.db.transaction).toHaveBeenCalledTimes(1)
			expect(state.nextNo).toBe(2)
		}
	)

	it("rolls back the new invoice and number when automatic posting fails, allowing a clean retry", async () => {
		const { target, state } = creationFixture()
		target.postWithinTransaction.mockRejectedValueOnce(new Error("journal unavailable"))
		await expect(target.create(input, {}, "user-a")).rejects.toThrow("journal unavailable")
		expect(state).toEqual({ nextNo: 1, invoice: null })
		expect(target.get).not.toHaveBeenCalled()
		await expect(target.create(input, {}, "user-a")).resolves.toMatchObject({ status: "posted" })
		expect(state.nextNo).toBe(2)
	})
	it.each(["cash", "credit"])(
		"persists the complete mixed-tax snapshot when creating a %s invoice",
		async salesType => {
			const { target, tx, insertedRows } = creationFixture()
			const lines = [
				{ taxConfigId: 7, taxType: "vatable", unitPrice: "1120.00", vatAmount: "120.00" },
				{ taxConfigId: 8, taxType: "vat_exempt", unitPrice: "500.00", vatAmount: "0.00" },
				{ taxConfigId: 9, taxType: "zero_rated", unitPrice: "200.00", vatAmount: "0.00" },
			].map((line, index) => ({
				...line,
				lineNo: index + 1,
				productServiceId: null,
				description: line.taxType,
				unit: "unit",
				quantity: "1.0000",
				grossAmount: line.unitPrice,
				netAmount: line.unitPrice,
				discountAmount: "0.00",
				vatInclusive: true,
			}))
			target.computeTotals.mockResolvedValue({
				sellerVatRegistrationType: "vat",
				grossAmount: "1820.00",
				discountAmount: "0.00",
				vatableAmount: "1000.00",
				outputVatAmount: "120.00",
				vatExemptAmount: "500.00",
				zeroRatedAmount: "200.00",
				netAmount: "1820.00",
				lines,
			})
			await expect(
				target.create(
					{ ...input, documentType: "sales_invoice", salesType, lineItems: lines },
					{},
					"user-a"
				)
			).resolves.toMatchObject({
				status: "posted",
				sellerVatRegistrationType: "vat",
				vatableAmount: "1000.00",
				outputVatAmount: "120.00",
				vatExemptAmount: "500.00",
				zeroRatedAmount: "200.00",
				netAmount: "1820.00",
				balanceDue: "1820.00",
			})
			expect(insertedRows.get(salesInvoiceLines)).toEqual(
				lines.map(line =>
					expect.objectContaining({
						salesInvoiceId: 42,
						lineNo: line.lineNo,
						taxConfigId: line.taxConfigId,
						taxType: line.taxType,
						vatInclusive: true,
						outputVatAmount: line.vatAmount,
						netAmount: line.netAmount,
					})
				)
			)
			expect(target.postWithinTransaction).toHaveBeenCalledWith(tx, 42, "user-a")
		}
	)
})

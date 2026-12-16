import { branches, documentSeries, salesInvoiceLines, salesInvoices } from "@repo/db/schema"

import * as companyBranchScope from "@/common/security/company-branch-scope"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))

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

function fixture() {
	const state = {
		invoice: null as Record<string, any> | null,
		lines: [] as Record<string, any>[],
		nextNumber: 50,
		documents: [] as Record<string, any>[],
	}
	const tx = {
		execute: jest.fn(async () => ({ rows: [{ id: 2, nextNo: state.nextNumber, endNo: 1000 }] })),
		select: () => {
			let table: unknown
			const query: any = {
				from: (value: unknown) => {
					table = value
					return query
				},
				where: () => query,
				limit: () =>
					table === branches ? Promise.resolve([{ code: "000", isHeadOffice: true }]) : query,
				for: async () => (state.invoice ? [state.invoice] : []),
			}
			return query
		},
		insert: (table: unknown) => ({
			values: (values: any) => {
				if (table === salesInvoices) state.invoice = { id: 42, ...values }
				if (table === salesInvoiceLines) state.lines.push(...structuredClone(values))
				return {
					returning: async () => (state.invoice ? [state.invoice] : []),
					then: (resolve: (value: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
				}
			},
		}),
		update: (table: unknown) => ({
			set: (patch: any) => ({
				where: () => {
					if (table === documentSeries) state.nextNumber = patch.nextNo
					if (table === salesInvoices) Object.assign(state.invoice!, patch)
					return {
						returning: async () => [state.invoice],
						then: (resolve: (value: unknown) => unknown) =>
							Promise.resolve(undefined).then(resolve),
					}
				},
			}),
		}),
		delete: (table: unknown) => ({
			where: async () => {
				if (table === salesInvoiceLines) state.lines = []
			},
		}),
	}
	let insideTransaction = false
	const transaction = jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
		const before = structuredClone(state)
		insideTransaction = true
		try {
			return await operation(tx)
		} catch (error) {
			Object.assign(state, before)
			throw error
		} finally {
			insideTransaction = false
		}
	})
	const archive = {
		captureInvoice: jest.fn(async (client: unknown, id: number, event: string) => {
			expect(client).toBe(tx)
			expect(insideTransaction).toBe(true)
			expect(state.lines).toHaveLength(1)
			state.documents.push({
				id,
				event,
				invoice: structuredClone(state.invoice),
				lines: structuredClone(state.lines),
			})
		}),
	}
	const service = new SalesInvoiceOfficialReceiptService({} as never, {} as never, archive as never)
	Object.defineProperty(service, "db", { value: { transaction } })
	jest.spyOn(service as any, "assertCompany").mockResolvedValue(undefined)
	jest.spyOn(service as any, "assertCreateUpdatePreconditions").mockResolvedValue(undefined)
	jest.spyOn(service as any, "getInvoiceRow").mockImplementation(async () => state.invoice)
	jest.spyOn(service, "get").mockImplementation(async () => structuredClone(state.invoice) as never)
	jest.spyOn(service as any, "computeTotals").mockImplementation(async (lines: any) => ({
		grossAmount: lines[0].unitPrice,
		netAmount: lines[0].unitPrice,
		lines: [
			{ ...lines[0], lineNo: 1, grossAmount: lines[0].unitPrice, netAmount: lines[0].unitPrice },
		],
	}))
	const input: any = {
		companyId: "company-a",
		salesType: "credit",
		documentType: "sales_invoice",
		lineItems: [{ description: "First revision", quantity: "1", unitPrice: "100.00" }],
	}
	return { service, archive, state, tx, input }
}

describe("durable draft invoice capture", () => {
	it("captures separate draft revisions after the matching lines are saved", async () => {
		const { service, archive, state, tx, input } = fixture()
		await service.create(input, { draftOnly: true }, "actor")
		const first = structuredClone(state.documents[0])
		await service.update(
			{
				...input,
				id: 42,
				lineItems: [{ description: "Second revision", quantity: "1", unitPrice: "200.00" }],
			},
			"actor"
		)
		expect(archive.captureInvoice).toHaveBeenNthCalledWith(1, tx, 42, "draft_created", "actor")
		expect(archive.captureInvoice).toHaveBeenNthCalledWith(2, tx, 42, "draft_updated", "actor")
		expect(state.documents).toHaveLength(2)
		expect(state.documents[0]).toEqual(first)
		expect(first).toMatchObject({
			invoice: { netAmount: "100.00" },
			lines: [expect.objectContaining({ description: "First revision" })],
		})
		expect(state.documents[1]).toMatchObject({
			invoice: { netAmount: "200.00" },
			lines: [expect.objectContaining({ description: "Second revision" })],
		})
	})

	it("rolls back invoice, lines and number allocation when initial capture cannot be recorded", async () => {
		const { service, archive, state, input } = fixture()
		archive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(service.create(input, { draftOnly: true }, "actor")).rejects.toThrow(
			"capture unavailable"
		)
		expect(state).toEqual({ invoice: null, lines: [], nextNumber: 50, documents: [] })
	})

	it("restores the existing draft and lines if update capture fails", async () => {
		const { service, archive, state, input } = fixture()
		await service.create(input, { draftOnly: true }, "actor")
		const before = structuredClone(state)
		archive.captureInvoice.mockRejectedValueOnce(new Error("capture unavailable"))
		await expect(
			service.update(
				{
					...input,
					id: 42,
					lineItems: [{ description: "Uncommitted revision", quantity: "1", unitPrice: "200.00" }],
				},
				"actor"
			)
		).rejects.toThrow("capture unavailable")
		expect(state).toEqual(before)
	})
})

import { PgDialect } from "drizzle-orm/pg-core"

import {
	adjustmentDocuments,
	branches,
	customers,
	glJournalEntries,
	salesInvoiceLines,
} from "@repo/db/schema"

import {
	createPostedAdjustmentDocument,
	type PostedAdjustmentDocumentInput,
} from "./adjustment-document.factory"

jest.mock("./adjustment-serial", () => ({
	allocateAdjustmentSerial: jest.fn(async () => ({
		documentNo: "CM-000001",
		seriesCode: "CM",
		seriesNo: 1,
		seriesScope: "",
		label: "Credit Memo No.",
	})),
}))
jest.mock("./adjustment-terminal", () => ({ resolveAdjustmentTerminal: jest.fn(async () => null) }))

function fixture(archived: any = null) {
	const writes: any[] = []
	const evidence = {
		company: {
			legal_name: "Current Company",
			trade_name: "Current Trade",
			tin: "123456789",
			branch_code: "00000",
			business_address: "Head office address",
		},
		branch: {
			id: 2,
			code: "002",
			series_code: "002",
			tin_branch_suffix: "00019",
			address: "Registered branch address",
		},
		archived,
	}
	const tx = {
		execute: jest.fn(async (_statement: any) => [evidence]),
		select: () => ({
			from: (table: unknown) => ({
				where: async () =>
					table === customers
						? [{ name: "Changed buyer" }]
						: table === branches
							? [{ code: "002", name: "Changed branch", address: "Changed address" }]
							: table === salesInvoiceLines
								? [
										{
											lineNo: 1,
											description: "Original line",
											quantity: "1",
											unitPrice: "1120",
											netAmount: "1120",
											outputVatAmount: "120",
										},
									]
								: table === glJournalEntries
									? [{ id: 77, referenceNo: "JE-77" }]
									: [],
			}),
		}),
		insert: (table: unknown) => ({
			values: (value: any) => {
				writes.push({ table, value })
				return {
					then: (resolve: (value: unknown) => void) => resolve(undefined),
					returning: async () => [{ id: 8 }],
				}
			},
		}),
		update: () => ({ set: () => ({ where: async () => [] }) }),
	}

	const input = {
		companyId: "company-a",
		branchId: 2,
		terminalId: null,
		sourceModule: "sales-returns",
		sourceRecordId: 3,
		documentType: "sales_return",
		originalInvoice: {
			id: 1,
			companyId: "company-a",
			branchId: 2,
			terminalId: null,
			customerId: 4,
			invoiceNo: "000042",
			receiptNo: "000042",
			documentType: "sales_invoice",
			transactionNo: "TXN-original",
			transactionDate: new Date("2026-11-01T00:00:00Z"),
			grossAmount: "1120",
			netAmount: "1120",
			outputVatAmount: "120",
			discountAmount: "0",
		},
		journalEntryId: 77,
		issuedById: "actor",
		reason: "Agreed reduction",
		adjustmentAmount: "112.00",
		outputVatAmount: "12.00",
		resultingBalance: "1008.00",
		approvedById: "actor",
		memoKind: "price_reduction",
		creditedLines: [
			{
				lineNo: 1,
				description: "Original line",
				unit: "unit",
				quantity: "0.0000",
				unitPrice: "1120.00",
				discountAmount: "0.00",
				outputVatAmount: "12.00",
				netAmount: "112.00",
			},
		],
	} as PostedAdjustmentDocumentInput
	return {
		tx,
		evidence,
		writes,
		input,
		stored: () => writes.find(write => write.table === adjustmentDocuments)?.value,
	}
}
it("captures registered non-head-office address and TIN without interpreting internal series002 as the TIN suffix", async () => {
	const { tx, input, stored } = fixture()
	await createPostedAdjustmentDocument(tx, input)
	expect(stored().originalSnapshot.seller).toMatchObject({
		registeredName: "Current Company",
		tin: "123-456-789-00019",
		address: "Registered branch address",
		branchCode: "00019",
	})
	expect(stored().adjustmentSnapshot).toMatchObject({
		memoKind: "price_reduction",
		softwareIdentity: "Quanby E-Invoicing — Version 1",
		creditedLines: [expect.objectContaining({ quantity: "0.0000" })],
	})
})
it("uses frozen original seller, buyer, date and invoice number after directory or legacy row changes", async () => {
	const archived = {
		receipt: {
			companyId: "company-a",
			documentNo: "ORIGINAL-0042",
			isDraft: false,
			sellerRegisteredName: "Frozen Seller",
			sellerTin: "123-456-789-00019",
			sellerAddress: "Frozen branch address",
			sellerBranchCode: "00019",
			customerName: "Frozen Buyer",
			customerTin: "987",
			transactionDate: "2026-10-30",
			branchName: "Frozen branch",
		},
	}
	const { tx, input, stored } = fixture(archived)
	const before = JSON.stringify(archived)
	await createPostedAdjustmentDocument(tx, input)
	expect(stored().originalDocumentNo).toBe("ORIGINAL-0042")
	expect(stored().originalSnapshot).toMatchObject({
		transactionDate: "2026-10-30",
		seller: { registeredName: "Frozen Seller", address: "Frozen branch address" },
		customer: { name: "Frozen Buyer" },
	})
	expect(JSON.stringify(archived)).toBe(before)
	input.creditedLines![0]!.quantity = "999"
	expect(stored().adjustmentSnapshot.creditedLines[0].quantity).toBe("0.0000")
	const query = new PgDialect().sqlToQuery(tx.execute.mock.calls[0]![0])
	expect(query.params).toContain("company-a")
})
it("rejects an invalid captured issuing identity or a fake positive amount-only quantity", async () => {
	const first = fixture({ receipt: { companyId: "foreign", documentNo: "X" } })
	await expect(createPostedAdjustmentDocument(first.tx, first.input)).rejects.toThrow(
		"archive review"
	)
	const second = fixture()
	second.input.creditedLines![0]!.quantity = "1"
	await expect(createPostedAdjustmentDocument(second.tx, second.input)).rejects.toThrow(
		"zero returned quantity"
	)
})

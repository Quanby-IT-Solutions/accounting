import { BadRequestException, ForbiddenException } from "@nestjs/common"

import { auditLogs, salesInvoices } from "@repo/db/schema"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

function fixture(status = "draft") {
	const invoice = {
		id: 3,
		companyId: "company-a",
		branchId: null,
		terminalId: null,
		primaryDocumentNo: "000003",
		documentType: "service_invoice",
		documentLabel: "Service Invoice",
		status,
		printedAt: null,
		postedAt: null,
		netAmount: "100.00",
		amountPaid: "0.00",
		balanceDue: "100.00",
	}
	const logs: Array<Record<string, unknown>> = []
	const updateValues = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
	const insertValues = jest.fn(async (value: Record<string, unknown>) => {
		logs.push(value)
	})
	const tx = {
		update: jest.fn(table => {
			expect(table).toBe(salesInvoices)
			return { set: updateValues }
		}),
		insert: jest.fn(table => {
			expect(table).toBe(auditLogs)
			return { values: insertValues }
		}),
	}
	const db = {
		select: jest.fn(() => ({
			from: () => ({ where: () => ({ limit: async () => [{ name: "Company Admin" }] }) }),
		})),
		transaction: jest.fn(async (operation: (client: typeof tx) => unknown) => operation(tx)),
	}
	const service = Object.create(
		SalesInvoiceOfficialReceiptService.prototype
	) as SalesInvoiceOfficialReceiptService
	Object.defineProperty(service, "db", { value: db })
	const get = jest.spyOn(service, "get").mockResolvedValue(invoice as never)
	return { service, invoice, db, tx, logs, get, insertValues, updateValues }
}

describe("invoice PDF export audit", () => {
	it("records a watermarked draft review copy without issuing or changing the invoice", async () => {
		const f = fixture()
		const before = structuredClone(f.invoice)
		await expect(f.service.recordPrint({ id: 3, mode: "pdf" }, "actor-a")).resolves.toEqual(before)
		expect(f.get).toHaveBeenCalledWith(3, "actor-a")
		expect(f.tx.update).not.toHaveBeenCalled()
		expect(f.invoice).toEqual(before)
		expect(f.logs).toHaveLength(1)
		expect(f.logs[0]).toMatchObject({
			companyId: "company-a",
			userId: "actor-a",
			action: "export",
			entityId: "3",
			activity: "Exported draft PDF review copy (DRAFT - NOT ISSUED) for service invoice 000003",
			newValues: {
				documentNo: "000003",
				mode: "pdf",
				isDraft: true,
				watermark: "DRAFT - NOT ISSUED",
				exportedAt: expect.any(String),
			},
		})
		expect(f.logs[0]!.newValues).not.toHaveProperty("printedAt")
	})
	it("keeps the physical print guard for a draft invoice", async () => {
		const f = fixture()
		await expect(
			f.service.recordPrint({ id: 3, mode: "download" }, "actor-a")
		).rejects.toBeInstanceOf(BadRequestException)
		expect(f.db.transaction).not.toHaveBeenCalled()
		expect(f.db.select).not.toHaveBeenCalled()
	})
	it.each(["pdf", "download"] as const)(
		"keeps issued invoice %s tracking unchanged",
		async mode => {
			const f = fixture("posted")
			await f.service.recordPrint({ id: 3, mode }, "actor-a")
			expect(f.tx.update).toHaveBeenCalledTimes(1)
			expect(f.updateValues).toHaveBeenCalledWith({
				printedAt: expect.any(Date),
				updatedAt: expect.any(Date),
			})
			expect(f.logs[0]!.newValues).toEqual({
				documentNo: "000003",
				mode,
				printedAt: expect.any(String),
			})
			expect(f.logs[0]!.activity).toBe(
				`${mode === "pdf" ? "Exported PDF" : "Downloaded print copy"} for sales invoice 000003`
			)
		}
	)
	it("does not report an export when its required audit event fails", async () => {
		const f = fixture()
		f.insertValues.mockRejectedValueOnce(new Error("Audit unavailable"))
		await expect(f.service.recordPrint({ id: 3, mode: "pdf" }, "actor-a")).rejects.toThrow(
			"Audit unavailable"
		)
		expect(f.tx.update).not.toHaveBeenCalled()
		expect(f.get).toHaveBeenCalledTimes(1)
	})
	it("checks company ownership before recording a draft PDF export", async () => {
		const f = fixture()
		f.get.mockRejectedValueOnce(new ForbiddenException("Another company"))
		await expect(f.service.recordPrint({ id: 3, mode: "pdf" }, "actor-b")).rejects.toThrow(
			"Another company"
		)
		expect(f.db.select).not.toHaveBeenCalled()
		expect(f.db.transaction).not.toHaveBeenCalled()
	})
})

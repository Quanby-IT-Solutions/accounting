import * as nest from "@nestjs/common"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

function fixture() {
	const memo = { id: 7, salesInvoiceId: 11, postingStatus: "posted", adjustmentDocumentId: 19 }
	const document = {
		id: 19,
		companyId: "company-a",
		branchId: 2,
		terminalId: 3,
		documentNo: "CM-1",
		originalSalesInvoiceId: 11,
		originalDocumentNo: "SI-11",
		issuedAt: new Date("2026-12-03T02:00:00.000Z"),
		originalSnapshot: { transactionDate: "2026-11-12", customer: { name: "Captured buyer" } },
		adjustmentSnapshot: {
			reason: "Captured reason",
			memoKind: "price_reduction",
			adjustmentAmount: "90071992547409.99",
			vatReversal: "300.09",
			discountReversal: "0.00",
			creditedLines: [
				{
					lineNo: 1,
					description: "Captured service",
					unit: "service",
					quantity: "0.0000",
					discountAmount: "0.00",
					outputVatAmount: "300.09",
					netAmount: "90071992547409.99",
				},
			],
		},
	}
	const query = { from: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValue([document]) }
	const db = { select: jest.fn(() => query) }
	const credits = { get: jest.fn().mockResolvedValue(memo) }
	const render = jest.fn().mockResolvedValue(Buffer.from("saved-document"))
	const audit = jest.fn().mockResolvedValue(1)
	const module = { exports: {} as Record<string, any> }
	runInNewContext(
		ts.transpileModule(readFileSync(resolve(__dirname, "invoice-credits.service.ts"), "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				experimentalDecorators: true,
			},
		}).outputText,
		{
			module,
			exports: module.exports,
			Buffer,
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "node:crypto") return { createHash }
				if (name === "drizzle-orm")
					return { and: (...v: unknown[]) => v, eq: (...v: unknown[]) => v }
				if (name === "@repo/db/client") return { createDBClient: () => db }
				if (name === "@repo/db/schema")
					return { adjustmentDocuments: new Proxy({}, { get: (_, key) => String(key) }) }
				if (name === "@/common/audit/record-workspace-audit") return { recordWorkspaceAudit: audit }
				if (name.endsWith("adjustment-document-pdf")) return { renderCreditMemoPdf: render }
				return {}
			},
		}
	)
	return {
		service: new module.exports.InvoiceCreditsService(credits),
		memo,
		document,
		db,
		query,
		credits,
		render,
		audit,
	}
}
it("authorizes source before reading frozen credit memo evidence", async () => {
	const f = fixture()
	await expect(f.service.creditMemoPdf(7, "actor")).resolves.toMatchObject({
		fileName: "credit-memo-CM-1.pdf",
		mimeType: "application/pdf",
		base64: Buffer.from("saved-document").toString("base64"),
	})
	expect(f.credits.get).toHaveBeenCalledWith(7, "actor")
	expect(f.query.where).toHaveBeenCalledWith([
		["id", 19],
		["originalSalesInvoiceId", 11],
		["sourceModule", "sales-returns"],
		["sourceRecordId", "7"],
		["documentType", "sales_return"],
	])
	expect(f.render).toHaveBeenCalledWith(f.document)
	expect(f.audit).toHaveBeenCalledWith(f.db, {
		companyId: "company-a",
		branchId: 2,
		terminalId: 3,
		userId: "actor",
		action: "read",
		module: "credit-memo",
		entityName: "Credit memo",
		entityId: "19",
		activity: "Served a posted credit memo PDF",
		newValues: {
			documentNo: "CM-1",
			originalInvoiceNo: "SI-11",
			format: "pdf",
			byteSize: Buffer.byteLength("saved-document"),
			sha256: createHash("sha256").update("saved-document").digest("hex"),
		},
	})
})
it("does not read or render evidence when invoice visibility is denied", async () => {
	const f = fixture()
	f.credits.get.mockRejectedValue(new nest.ForbiddenException("Branch access denied"))
	await expect(f.service.creditMemoPdf(7, "actor")).rejects.toThrow("Branch access denied")
	expect(f.db.select).not.toHaveBeenCalled()
	expect(f.render).not.toHaveBeenCalled()
	expect(f.audit).not.toHaveBeenCalled()
})
it("rejects unposted or missing frozen documents without rebuilding them", async () => {
	const f = fixture()
	f.memo.postingStatus = "unposted"
	await expect(f.service.creditMemoPdf(7, "actor")).rejects.toThrow("Post the credit memo")
	expect(f.db.select).not.toHaveBeenCalled()
	f.memo.postingStatus = "posted"
	f.query.where.mockResolvedValue([])
	await expect(f.service.creditMemoPdf(7, "actor")).rejects.toThrow("unavailable")
	expect(f.render).not.toHaveBeenCalled()
	expect(f.audit).not.toHaveBeenCalled()
})

it("withholds the posted PDF if its read audit cannot be confirmed", async () => {
	const f = fixture()
	f.audit.mockRejectedValueOnce(new Error("private audit writer error"))
	f.audit.mockResolvedValueOnce(null)
	for (let attempt = 0; attempt < 2; attempt++) {
		await expect(f.service.creditMemoPdf(7, "actor")).rejects.toMatchObject({
			status: 503,
			message: "The requested credit memo could not be audited. Try again.",
		})
	}
})

it("exports exact negative decimals and the original invoice reference and audits the bytes", async () => {
	const f = fixture()
	const { bytes, fileName } = await f.service.creditMemoJson(7, "actor")
	expect(fileName).toBe("credit-memo-CM-1.json")
	expect(JSON.parse(bytes.toString())).toMatchObject({
		format: "quanby-credit-memo-json",
		documentNo: "CM-1",
		originalInvoice: { id: 11, number: "SI-11", transactionDate: "2026-11-12" },
		amounts: {
			totalCredit: "-90071992547409.99",
			vatReversal: "-300.09",
			discountReversal: "0.00",
		},
		lineItems: [{ quantityAdjusted: "0.0000", netAmount: "-90071992547409.99" }],
	})
	expect(f.audit).toHaveBeenCalledWith(
		f.db,
		expect.objectContaining({
			companyId: "company-a",
			branchId: 2,
			terminalId: 3,
			userId: "actor",
			action: "export",
			entityId: "19",
			newValues: expect.objectContaining({
				originalInvoiceNo: "SI-11",
				byteSize: bytes.byteLength,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			}),
		})
	)
	expect(f.render).not.toHaveBeenCalled()
})

it("blocks credit memo JSON when the source is outside the workspace or has not been posted", async () => {
	const f = fixture()
	f.credits.get.mockRejectedValueOnce(new nest.NotFoundException("Memo unavailable in company"))
	await expect(f.service.creditMemoJson(7, "actor")).rejects.toThrow(nest.NotFoundException)
	f.memo.postingStatus = "unposted"
	await expect(f.service.creditMemoJson(7, "actor")).rejects.toThrow("Post the credit memo")
	expect(f.db.select).not.toHaveBeenCalled()
	expect(f.audit).not.toHaveBeenCalled()
})

it("keeps one minus sign on a quantity return with an already signed total", async () => {
	const f = fixture()
	const adjustment = f.document.adjustmentSnapshot
	adjustment.memoKind = "quantity_return"
	adjustment.adjustmentAmount = "-112.00"
	adjustment.vatReversal = "12.00"
	adjustment.creditedLines[0]!.quantity = "1.0000"
	adjustment.creditedLines[0]!.outputVatAmount = "12.00"
	adjustment.creditedLines[0]!.netAmount = "112.00"
	Object.assign(adjustment, {
		taxBreakdown: {
			vatable: "100.00",
			vat: "12.00",
			exempt: "0.00",
			zeroRated: "0.00",
			total: "112.00",
		},
	})
	const { bytes } = await f.service.creditMemoJson(7, "actor")
	expect(JSON.parse(bytes.toString())).toMatchObject({
		adjustmentType: "quantity_return",
		amounts: {
			totalCredit: "-112.00",
			vatReversal: "-12.00",
			taxBreakdown: {
				vatableSales: "-100.00",
				vat: "-12.00",
				vatExemptSales: "0.00",
				zeroRatedSales: "0.00",
				total: "-112.00",
			},
		},
		lineItems: [{ quantityAdjusted: "-1.0000", netAmount: "-112.00" }],
	})
})

it.each(["0.00", "-0.00"])("withholds a zero-total credit memo JSON file (%s)", async total => {
	const f = fixture()
	f.document.adjustmentSnapshot.adjustmentAmount = total
	await expect(f.service.creditMemoJson(7, "actor")).rejects.toThrow(nest.ConflictException)
	expect(f.audit).not.toHaveBeenCalled()
})

it("withholds JSON if the snapshot money or audit write is unavailable", async () => {
	const f = fixture()
	f.document.adjustmentSnapshot.adjustmentAmount = "invalid"
	await expect(f.service.creditMemoJson(7, "actor")).rejects.toThrow(nest.ConflictException)
	expect(f.audit).not.toHaveBeenCalled()
	f.document.adjustmentSnapshot.adjustmentAmount = "1.00"
	f.audit.mockRejectedValueOnce(new Error("private audit writer error"))
	f.audit.mockResolvedValueOnce(null)
	for (let attempt = 0; attempt < 2; attempt++) {
		await expect(f.service.creditMemoJson(7, "actor")).rejects.toMatchObject({
			status: 503,
			message: "The requested credit memo could not be audited. Try again.",
		})
	}
})

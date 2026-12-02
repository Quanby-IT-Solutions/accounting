import * as nest from "@nestjs/common"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

function fixture() {
	const memo = { id: 7, salesInvoiceId: 11, postingStatus: "posted", adjustmentDocumentId: 19 }
	const document = {
		id: 19,
		documentNo: "CM-1",
		originalSalesInvoiceId: 11,
		originalSnapshot: { customer: { name: "Captured buyer" } },
		adjustmentSnapshot: { reason: "Captured reason" },
	}
	const query = { from: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValue([document]) }
	const db = { select: jest.fn(() => query) }
	const credits = { get: jest.fn().mockResolvedValue(memo) }
	const render = jest.fn().mockResolvedValue(Buffer.from("saved-document"))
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
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "drizzle-orm")
					return { and: (...v: unknown[]) => v, eq: (...v: unknown[]) => v }
				if (name === "@repo/db/client") return { createDBClient: () => db }
				if (name === "@repo/db/schema")
					return { adjustmentDocuments: new Proxy({}, { get: (_, key) => String(key) }) }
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
})
it("does not read or render evidence when invoice visibility is denied", async () => {
	const f = fixture()
	f.credits.get.mockRejectedValue(new nest.ForbiddenException("Branch access denied"))
	await expect(f.service.creditMemoPdf(7, "actor")).rejects.toThrow("Branch access denied")
	expect(f.db.select).not.toHaveBeenCalled()
	expect(f.render).not.toHaveBeenCalled()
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
})

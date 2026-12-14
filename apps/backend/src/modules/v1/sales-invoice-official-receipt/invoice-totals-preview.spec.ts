import * as nest from "@nestjs/common"
import { BadRequestException, NotFoundException } from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import type { CurrentActor } from "@/common/security/actor-policy"
import * as denial from "@/common/security/audit-page-denial"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import * as decorators from "@/common/security/require-any-page"

import { calculateInvoiceAmounts } from "../../../../../../packages/contracts/src/invoice-calculation"
import {
	InvoicePreviewRefused,
	invoiceTotalsPreview,
	lineRefusals,
	previewInvoiceError,
	previewLineError,
	previewLineField,
} from "./invoice-totals-preview"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
// The denial audit loads the page table lazily; the contracts package is ESM-only under jest.
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/company-branch-scope", () => ({
	...jest.requireActual("@/common/security/company-branch-scope"),
	requireCompanyBranchScope: jest.fn(),
}))

/**
 * INV-5: the totals preview (`POST /sales-invoice-official-receipt/totals-preview`).
 * AC2 server totals labelled preview, AC3 field errors by line, AC5 the same
 * 403 as a draft save, audited once. Nothing is written.
 */

/** Evaluates the real controller without its services (as invoice-draft-denial.spec.ts). */
function controller(path: string, exportName: string) {
	const module = { exports: {} as Record<string, { prototype: Record<string, object> }> }
	const stub = new Proxy(() => undefined, { get: () => stub })
	const noDecorator = () => () => undefined
	runInNewContext(
		ts.transpileModule(readFileSync(resolve(__dirname, "../../..", path), "utf8"), {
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
				if (name === "@nestjs/platform-express") return { FileInterceptor }
				if (name === "@/common/security/require-any-page") return decorators
				if (name === "@/common/security/audit-page-denial") return denial
				if (name === "@orpc/nest") return { Implement: noDecorator }
				if (name === "@thallesp/nestjs-better-auth")
					return { Session: noDecorator, AllowAnonymous: noDecorator }
				if (name === "@/common/qlegal/qlegal-access")
					return { QlegalAccess: noDecorator, QlegalActor: noDecorator }
				if (name === "@/config/api-versions.config") return { v1: stub }
				return stub
			},
		}
	)
	return module.exports[exportName]!.prototype
}

const invoices = controller(
	"modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.controller.ts",
	"SalesInvoiceOfficialReceiptController"
)

const actor = {
	id: "south-staff",
	companyId: "north",
	name: "South Staff",
	email: "south@x.test",
	role: "accountant",
	isAdmin: false,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	workspaceBranchId: 2,
} as CurrentActor

describe("totals preview access (INV-5 AC5)", () => {
	beforeEach(() => jest.mocked(recordWorkspaceAudit).mockReset())

	it("needs the same page grant as a draft save and audits a refusal", () => {
		const required = Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.previewTotals!)
		expect(required.routes).toEqual(
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.create!).routes
		)
		expect(required.routes).toEqual([
			"/accounting/sales-invoice",
			"/accounting/sales-invoice-official-receipt",
		])
		expect(Reflect.getMetadata(denial.AUDIT_PAGE_DENIAL, invoices.previewTotals!)).toEqual({
			module: "sales-invoice",
			entityName: "Sales invoice preview",
		})
	})

	it("writes one masked row for a refused preview", async () => {
		await denial.recordPageDenial(
			actor,
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.previewTotals!),
			{
				method: "POST",
				url: "/api/v1/sales-invoice-official-receipt/totals-preview",
				body: { companyId: "north", lineItems: [{ description: "Secret rice" }] },
			},
			Reflect.getMetadata(denial.AUDIT_PAGE_DENIAL, invoices.previewTotals!)
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			companyId: "north",
			branchId: 2,
			userId: "south-staff",
			action: "update",
			module: "sales-invoice",
			entityName: "Sales invoice preview",
			activity: "Denied sales invoice preview (page grant)",
			newValues: {
				outcome: "denied",
				status: 403,
				method: "POST",
				path: "/api/v1/sales-invoice-official-receipt/totals-preview",
			},
		})
		expect(JSON.stringify(row)).not.toContain("Secret rice")
	})
})

describe("preview refusals by line and field (INV-5 AC3)", () => {
	it("names the field from the server's wording", () => {
		expect(
			previewLineField(
				"enter a positive quantity below ten billion with at most four decimal places."
			)
		).toBe("quantity")
		expect(previewLineField("enter a valid unit price with at most two decimal places.")).toBe(
			"unitPrice"
		)
		expect(previewLineField("the line discount cannot exceed its gross amount.")).toBe(
			"discountAmount"
		)
		expect(previewLineField("confirm a valid VAT rate.")).toBe("taxConfigId")
		expect(previewLineField("Tax configuration 7 is inactive or unavailable.")).toBe("taxConfigId")
		expect(previewLineField("Product/service 4 is not active.")).toBe("productServiceId")
		expect(previewLineField("something else")).toBeNull()
	})

	it("renumbers a line priced on its own", () => {
		expect(
			previewLineError(
				2,
				"Posting blocked: select an active company tax treatment for line 1 before posting."
			)
		).toEqual({
			line: 3,
			field: "taxConfigId",
			message:
				"Line 3: Posting blocked: select an active company tax treatment for line 3 before posting.",
		})
	})

	it("keeps whole-invoice reasons on the invoice", () => {
		expect(previewInvoiceError("Cannot create invoice for blocked customer.")).toEqual({
			line: null,
			field: "customerId",
			message: "Cannot create invoice for blocked customer.",
		})
		expect(previewInvoiceError("Line 2: confirm a valid VAT rate.")).toMatchObject({
			line: 2,
			field: "taxConfigId",
		})
	})

	it("finds the refused lines with the shared calculation", async () => {
		const price = async (line: { quantity: string; unitPrice: string; taxRate?: string }) => {
			const result = calculateInvoiceAmounts({
				lines: [{ ...line, taxType: "vatable", taxRate: line.taxRate ?? "0.12" }],
			})
			if (!result.isComplete) throw new BadRequestException(result.errors.join(" "))
		}
		const refused = await lineRefusals(
			[
				{ quantity: "1", unitPrice: "112.00" },
				{ quantity: "0", unitPrice: "112.00" },
				{ quantity: "-2", unitPrice: "112.00" },
				{ quantity: "1", unitPrice: "10.00", taxRate: "2" },
			],
			price
		)
		expect(refused.map(({ line, field }) => ({ line, field }))).toEqual([
			{ line: 2, field: "quantity" },
			{ line: 3, field: "quantity" },
			{ line: 4, field: "taxConfigId" },
		])
	})

	it("does not hide a server failure as a line refusal", async () => {
		await expect(
			lineRefusals([1], async () => {
				throw new Error("connection lost")
			})
		).rejects.toThrow("connection lost")
	})
})

const pricedLine = {
	lineNo: 1,
	productServiceId: 11,
	unit: "piece",
	description: "Rice 5kg",
	quantity: "2.0000",
	unitPrice: "112.00",
	discountAmount: "0.00",
	taxConfigId: 3,
	taxType: "vatable" as const,
	vatInclusive: true,
	vatAmount: "24.00",
	netAmount: "224.00",
	grossAmount: "224.00",
	cogsAmount: "80.00",
	revenueAmount: "200.00",
	outputVatAmount: "24.00",
	inventoryReduction: "80.00",
	salesAccountId: 41,
	inventoryAccountId: 12,
	cogsAccountId: 51,
	productType: "product" as const,
}

const computed = {
	sellerVatRegistrationType: "vat" as const,
	grossAmount: "224.00",
	discountAmount: "0.00",
	vatableAmount: "200.00",
	vatExemptAmount: "0.00",
	zeroRatedAmount: "0.00",
	outputVatAmount: "24.00",
	netAmount: "224.00",
	statutoryDiscountAmount: "0.00",
	lines: [pricedLine],
}

describe("the preview answer (INV-5 AC2)", () => {
	it("is labelled preview and leaves posting internals out", () => {
		const answer = invoiceTotalsPreview(computed, "4.00", "220.00", "2026-12-10")
		expect(answer).toMatchObject({
			preview: true,
			transactionDate: "2026-12-10",
			netAmount: "224.00",
			withholdingTax: "4.00",
			amountDue: "220.00",
		})
		expect(answer.lines[0]).not.toHaveProperty("salesAccountId")
		expect(answer.lines[0]).not.toHaveProperty("cogsAmount")
		expect(answer.lines[0]).toMatchObject({ lineNo: 1, quantity: "2.0000", vatAmount: "24.00" })
	})
})

type Target = {
	previewTotals(input: unknown, actorId: string): Promise<Record<string, unknown>>
} & Record<string, any>

/** The real `previewTotals` with its database reads replaced. */
function service(customer: Record<string, unknown> | null = null) {
	const writes = jest.fn(() => {
		throw new Error("a preview must not write")
	})
	const tx = { insert: writes, update: writes, delete: writes, execute: jest.fn() }
	const target = Object.create(SalesInvoiceOfficialReceiptService.prototype) as Target
	target.db = {
		transaction: jest.fn(async (work: (t: unknown) => unknown) => work(tx)),
		insert: writes,
		update: writes,
		delete: writes,
	}
	target.assertCompany = jest.fn().mockResolvedValue(undefined)
	target.assertInvoiceScope = jest.fn().mockResolvedValue(undefined)
	target.getBranch = jest.fn().mockResolvedValue({ companyId: "north" })
	target.getTerminal = jest.fn().mockResolvedValue(null)
	target.getCustomer = jest.fn().mockResolvedValue(customer)
	target.prepareStatutoryBenefitContext = jest.fn().mockResolvedValue(undefined)
	// computeTotals itself is covered by the invoice specs; here it applies
	// the shared calculation's line rules the same way.
	target.computeTotals = jest.fn(async (lines: Array<{ quantity: string; unitPrice: string }>) => {
		const result = calculateInvoiceAmounts({
			lines: lines.map(line => ({ ...line, taxType: "vatable" as const, taxRate: "0.12" })),
		})
		if (!result.isComplete) throw new BadRequestException(result.errors.join(" "))
		return { ...computed, lines: lines.map((_, i) => ({ ...pricedLine, lineNo: i + 1 })) }
	})
	return { target, tx, writes }
}

const body = {
	companyId: "north",
	branchId: 2,
	transactionDate: "1999-01-01",
	documentType: "sales_invoice",
	salesType: "cash",
	scPwdDiscount: "0.00",
	withholdingTax: "0.00",
	additionalVat: "0.00",
	lineItems: [{ productServiceId: 11, quantity: "2", unitPrice: "112.00", vatInclusive: true }],
}

describe("previewTotals (INV-5)", () => {
	beforeEach(() =>
		jest.mocked(requireCompanyBranchScope).mockResolvedValue({
			companyId: "north",
			branchId: 2,
		} as never)
	)

	it("prices with computeTotals for the server's date and writes nothing (AC2)", async () => {
		const { target, writes } = service({ companyId: "north", arStatus: "good_standing" })
		const answer = await target.previewTotals({ ...body, customerId: 9 }, "south-staff")
		expect(answer).toMatchObject({ preview: true, netAmount: "224.00", amountDue: "224.00" })
		expect(answer.transactionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		expect(answer.transactionDate).not.toBe("1999-01-01")
		expect(target.computeTotals).toHaveBeenCalledTimes(1)
		// Same posting-mapping rule as a save that posts.
		expect(jest.mocked(target.computeTotals).mock.calls[0]![3]).toBe(true)
		expect(writes).not.toHaveBeenCalled()
		expect(requireCompanyBranchScope).toHaveBeenCalledWith(
			"south-staff",
			{ write: true, requestedBranchId: 2, requireConcrete: true },
			target.db
		)
	})

	it("previews a typed buyer without a customer record", async () => {
		const { target } = service()
		await expect(target.previewTotals(body, "south-staff")).resolves.toMatchObject({
			preview: true,
		})
		expect(target.getCustomer).not.toHaveBeenCalled()
	})

	it("names each refused line and field, and nothing is written (AC3)", async () => {
		const { target, writes } = service()
		const refused = await target
			.previewTotals(
				{
					...body,
					lineItems: [
						body.lineItems[0],
						{ productServiceId: 12, quantity: "0", unitPrice: "50.00", vatInclusive: true },
					],
				},
				"south-staff"
			)
			.catch((error: unknown) => error)
		expect(refused).toBeInstanceOf(InvoicePreviewRefused)
		expect((refused as InvoicePreviewRefused).fieldErrors).toEqual([
			expect.objectContaining({ line: 2, field: "quantity" }),
		])
		expect(writes).not.toHaveBeenCalled()
	})

	it("refuses a Blocked customer on the customer field", async () => {
		const { target } = service({ companyId: "north", arStatus: "blocked" })
		const refused = await target
			.previewTotals({ ...body, customerId: 9 }, "south-staff")
			.catch((error: unknown) => error)
		expect((refused as InvoicePreviewRefused).fieldErrors).toEqual([
			{ line: null, field: "customerId", message: "Cannot create invoice for blocked customer." },
		])
	})

	it("answers 404 for another company's workspace", async () => {
		const { target } = service()
		await expect(
			target.previewTotals({ ...body, companyId: "south" }, "south-staff")
		).rejects.toBeInstanceOf(NotFoundException)
		expect(target.computeTotals).not.toHaveBeenCalled()
	})

	it("has no live preview for a historical record", async () => {
		const { target } = service()
		const refused = await target
			.previewTotals({ ...body, recordOrigin: "historical" }, "south-staff")
			.catch((error: unknown) => error)
		expect(refused).toBeInstanceOf(InvoicePreviewRefused)
		expect(target.computeTotals).not.toHaveBeenCalled()
	})
})

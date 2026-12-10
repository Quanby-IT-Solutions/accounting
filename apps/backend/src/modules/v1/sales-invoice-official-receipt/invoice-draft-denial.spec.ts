import * as nest from "@nestjs/common"
import { FileInterceptor } from "@nestjs/platform-express"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import type { CurrentActor } from "@/common/security/actor-policy"
import * as denial from "@/common/security/audit-page-denial"
import * as decorators from "@/common/security/require-any-page"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@repo/db/schema", () => ({ userPageAccess: {} }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

/**
 * INV-4 (AC5): a refused invoice draft create or update answers the same 403
 * and is audited once; the customer and item picker reads stay open.
 *
 * Evaluates the actual controllers without their database, auth or
 * integration services (as `page-access-metadata.spec.ts` does), keeping the
 * real page and audit markers.
 */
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

function marker(prototype: Record<string, object>, method: string) {
	expect(prototype[method]).toBeDefined()
	return Reflect.getMetadata(denial.AUDIT_PAGE_DENIAL, prototype[method]!) as
		denial.PageDenialAudit | undefined
}

const invoices = controller(
	"modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.controller.ts",
	"SalesInvoiceOfficialReceiptController"
)
const workspace = controller(
	"modules/v1/workspace-data/workspace-data.controller.ts",
	"WorkspaceDataController"
)
const draftAudit = { module: "sales-invoice", entityName: "Sales invoice draft" }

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

describe("invoice draft denials (INV-4 AC5)", () => {
	beforeEach(() => jest.mocked(recordWorkspaceAudit).mockReset())

	it("audits a refused draft create and update", () => {
		expect(marker(invoices, "create")).toEqual(draftAudit)
		expect(marker(invoices, "update")).toEqual(draftAudit)
		// The page grant still decides: the marker adds the audit, not a rule.
		for (const method of ["create", "update"])
			expect(
				Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices[method]!).routes
			).toEqual(["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"])
	})

	it("leaves the other invoice endpoints as they were", () => {
		for (const method of ["list", "get", "post", "preview"])
			expect(marker(invoices, method)).toBeUndefined()
	})

	it("keeps the picker reads open and unaudited", () => {
		for (const method of ["customers_GET", "products_services_GET"]) {
			expect(marker(workspace, method)).toBeUndefined()
			expect(
				Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, workspace[method]!)
			).toBeUndefined()
		}
	})

	it("writes one masked row for a refused draft create", async () => {
		await denial.recordPageDenial(
			actor,
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.create!),
			{
				method: "POST",
				url: "/api/v1/sales-invoice-official-receipt/invoices?draft=1",
				body: { buyerName: "Acme Corp", customerId: "7" },
			},
			marker(invoices, "create")!
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			companyId: "north",
			branchId: 2,
			userId: "south-staff",
			actorRole: "accountant",
			action: "update",
			module: "sales-invoice",
			entityName: "Sales invoice draft",
			activity: "Denied sales invoice draft (page grant)",
			newValues: {
				outcome: "denied",
				status: 403,
				method: "POST",
				path: "/api/v1/sales-invoice-official-receipt/invoices",
				requiredPages: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
			},
		})
		// Nothing from the refused draft is copied into the row.
		expect(JSON.stringify(row)).not.toContain("Acme")
	})

	it("names the read-only reason on a refused draft update", async () => {
		await denial.recordPageDenial(
			actor,
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.update!),
			{ method: "PATCH", path: "/api/v1/sales-invoice-official-receipt/invoices/12" },
			marker(invoices, "update")!,
			"read_only_workspace"
		)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			action: "update",
			module: "sales-invoice",
			activity: "Denied sales invoice draft (read-only workspace)",
			newValues: { method: "PATCH", reason: "read_only_workspace" },
		})
	})
})

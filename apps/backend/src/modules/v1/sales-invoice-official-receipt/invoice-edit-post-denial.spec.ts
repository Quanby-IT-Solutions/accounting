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
 * INV-8 (AC5): a user without `invoice.post.write` (the invoice page grant)
 * who forces `salesInvoices.update` or `salesInvoices.post` gets the same 403,
 * and the refusal is audited once with nothing from the body copied.
 *
 * A new file: AGENTS.md keeps existing test files unmodified. Evaluates the
 * actual controller without its database, auth or integration services (as
 * `invoice-draft-denial.spec.ts` does), keeping the real page and audit
 * markers.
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

const routes = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]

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

describe("invoice draft edit and post denials (INV-8 AC5)", () => {
	beforeEach(() => jest.mocked(recordWorkspaceAudit).mockReset())

	it("marks a refused post for audit, with its own entity name", () => {
		expect(marker(invoices, "post")).toEqual({
			module: "sales-invoice",
			entityName: "Sales invoice post",
		})
	})

	it("keeps the refused draft update audited as before", () => {
		expect(marker(invoices, "update")).toEqual({
			module: "sales-invoice",
			entityName: "Sales invoice draft",
		})
	})

	it("still decides update and post by the invoice page grant", () => {
		for (const method of ["update", "post"])
			expect(
				Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices[method]!).routes
			).toEqual(routes)
	})

	it("writes one masked row for a refused post", async () => {
		await denial.recordPageDenial(
			actor,
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.post!),
			{
				method: "POST",
				url: "/api/v1/sales-invoice-official-receipt/invoices/12/post?x=1",
				body: { id: 12, note: "Acme Corp" },
			},
			marker(invoices, "post")!
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			companyId: "north",
			branchId: 2,
			userId: "south-staff",
			action: "update",
			module: "sales-invoice",
			entityName: "Sales invoice post",
			activity: "Denied sales invoice post (page grant)",
			newValues: {
				outcome: "denied",
				status: 403,
				method: "POST",
				path: "/api/v1/sales-invoice-official-receipt/invoices/12/post",
				requiredPages: routes,
			},
		})
		expect(JSON.stringify(row)).not.toContain("Acme")
	})

	it("writes one masked row for a refused draft update", async () => {
		await denial.recordPageDenial(
			actor,
			Reflect.getMetadata(decorators.REQUIRED_PAGE_ACCESS, invoices.update!),
			{
				method: "PATCH",
				path: "/api/v1/sales-invoice-official-receipt/invoices/12",
				body: { id: 12, notes: "Acme Corp" },
			},
			marker(invoices, "update")!
		)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			entityName: "Sales invoice draft",
			activity: "Denied sales invoice draft (page grant)",
			newValues: { status: 403, method: "PATCH" },
		})
		expect(JSON.stringify(row)).not.toContain("Acme")
	})
})

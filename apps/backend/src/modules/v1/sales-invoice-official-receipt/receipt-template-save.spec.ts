/**
 * SET-3 (QUANBY-168): saving the invoice template.
 *
 *   - AC5: a forced save without the Invoice Template grant, or from a
 *     read-only workspace (G08), is a 403 and is audited.
 *   - AC2: the save writes the template and the company's number length only.
 *     No number series and no saved document is touched.
 *
 * A new file: AGENTS.md keeps existing test files unmodified.
 */
import * as nest from "@nestjs/common"
import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { runInNewContext } from "node:vm"
import { getTableName } from "drizzle-orm"
import ts from "typescript"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyActor, requireHomeActor } from "@/common/security/actor-policy"
import * as denial from "@/common/security/audit-page-denial"
import { FreshActorGuard } from "@/common/security/fresh-actor.guard"
import * as decorators from "@/common/security/require-any-page"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@repo/db/workspace-access", () => ({
	...jest.requireActual("../../../../../../packages/db/src/workspace-access"),
	resolveWorkspaceAccess: jest.fn(),
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireHomeActor: jest.fn(),
	requireCompanyActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@/common/security/audit-page-denial", () => ({
	...jest.requireActual("@/common/security/audit-page-denial"),
	recordPageDenial: jest.fn(),
}))

const { AUDIT_PAGE_DENIAL, recordPageDenial } = denial
const { REQUIRED_PAGE_ACCESS } = decorators

/**
 * The real controller class with its real page and audit markers, without its
 * contract, database or auth imports (as `invoice-edit-post-denial.spec.ts`).
 */
function loadController() {
	const module = { exports: {} as Record<string, { prototype: Record<string, any> }> }
	const stub: any = new Proxy(() => undefined, { get: () => stub })
	const noDecorator = () => () => undefined
	runInNewContext(
		ts.transpileModule(
			readFileSync(resolve(__dirname, "sales-invoice-official-receipt.controller.ts"), "utf8"),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					experimentalDecorators: true,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			require(name: string) {
				if (name === "@nestjs/common") return nest
				if (name === "@/common/security/require-any-page") return decorators
				if (name === "@/common/security/audit-page-denial") return denial
				if (name === "@orpc/nest") return { Implement: noDecorator }
				if (name === "@thallesp/nestjs-better-auth") return { Session: noDecorator }
				if (name === "@/common/qlegal/qlegal-access")
					return { QlegalAccess: noDecorator, QlegalActor: noDecorator }
				if (name === "@/config/api-versions.config") return { v1: stub }
				return stub
			},
		}
	)
	return module.exports.SalesInvoiceOfficialReceiptController!
}

const controller = loadController()
const handler = controller.prototype.updateTemplate
const requirement = Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)
const audit = Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler) as denial.PageDenialAudit

const staff = { id: "u1", companyId: "company-a", role: "accountant", isAdmin: false }

function guardFor(grants: string[], workspaceRole: string | null) {
	jest.mocked(requireHomeActor).mockResolvedValue({ ...staff, mustChangePassword: false } as never)
	jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
		companyId: input.homeCompanyId ?? null,
		homeCompanyId: input.homeCompanyId ?? null,
		role: input.homeRole,
		isAdmin: input.homeIsAdmin,
		isClientWorkspace: workspaceRole !== null,
		workspaceRole: workspaceRole as never,
		isFirmAdmin: false,
		isReadOnlyWorkspace: workspaceRole === "viewer",
	}))
	const session = { user: { id: "u1", role: "accountant" }, session: { id: "s1" } }
	;(getAuth as jest.Mock).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	})
	const limit = jest.fn().mockResolvedValue([{ id: "s1" }])
	const loadGrants = async () => grants.map(routePath => ({ routePath }))
	;(createDBClient as jest.Mock).mockReturnValue({
		select: (selection: { routePath?: unknown }) => ({
			from: () => ({ where: selection.routePath ? loadGrants : () => ({ limit }) }),
		}),
	})
	const request = {
		method: "PUT",
		path: "/api/v1/sales-invoice-official-receipt/receipt-template/company-a",
		headers: {},
		session,
	}
	const context = {
		getType: () => "http",
		getHandler: () => handler,
		getClass: () => controller,
		switchToHttp: () => ({ getRequest: () => request }),
	} as unknown as ExecutionContext
	const guard = new FreshActorGuard({
		getAllAndOverride: (key: string) =>
			key === REQUIRED_PAGE_ACCESS ? requirement : key === AUDIT_PAGE_DENIAL ? audit : undefined,
	} as unknown as Reflector)
	return { guard, context }
}

describe("a refused template save (SET-3, G08)", () => {
	beforeEach(() => jest.mocked(recordPageDenial).mockReset())

	it("is decided by the Invoice Template grant and marked for audit", () => {
		expect(requirement).toEqual({ routes: ["/accounting/receipt-template"] })
		expect(audit).toEqual({ module: "receipt-template", entityName: "Invoice template" })
	})

	it("403s and audits staff without the grant", async () => {
		const { guard, context } = guardFor(["/accounting/invoice-setup"], null)
		await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 })
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
		expect(jest.mocked(recordPageDenial).mock.calls[0]!.slice(3)).toEqual([audit, "page_grant"])
	})

	it("403s and audits a read-only workspace, even with the grant", async () => {
		const { guard, context } = guardFor(["/accounting/receipt-template"], "viewer")
		await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 403 })
		expect(jest.mocked(recordPageDenial).mock.calls[0]!.slice(3)).toEqual([
			audit,
			"read_only_workspace",
		])
	})
})

describe("what a template save writes (SET-3 AC2)", () => {
	const input = {
		companyId: "company-a",
		templateType: "vat_invoice",
		invoiceNumberDigits: 8,
		brandName: "Brand",
		brandSubtitle: "",
		logoUrl: "",
		logoAlt: "",
		sellerRegisteredName: "Seller Corp.",
		sellerTin: "123-456-789",
		sellerAddress: "1 Street",
		documentTitle: "Sales Invoice",
		accentColor: "#000000",
		footerHtml: "",
		showVatBreakdown: true,
		showDraftBadge: true,
	} as const

	it.each([
		["a first save", []],
		["a later save", [{ id: 4 }]],
	])("writes only the template and the number length on %s", async (_, existing) => {
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "u1", companyId: "company-a" } as never)
		jest.mocked(recordWorkspaceAudit).mockReset()
		const written: string[] = []
		const write = (table: Parameters<typeof getTableName>[0], values: object) => {
			written.push(getTableName(table))
			const rows = [{ ...input, ...values, id: 4, createdAt: new Date(), updatedAt: new Date() }]
			const result = Object.assign(Promise.resolve(rows), { returning: async () => rows })
			return result
		}
		const tx = {
			select: () => ({ from: () => ({ where: () => ({ limit: async () => existing }) }) }),
			update: (table: never) => ({
				set: (values: object) => ({ where: () => write(table, values) }),
			}),
			insert: (table: never) => ({ values: (values: object) => write(table, values) }),
		}
		const service = new SalesInvoiceOfficialReceiptService({} as never, {} as never, {} as never)
		Object.defineProperty(service, "db", {
			value: { transaction: (run: (db: typeof tx) => unknown) => run(tx) },
		})
		jest.spyOn(service as any, "getCompany").mockResolvedValue({ id: "company-a" })
		jest.spyOn(service as any, "resolveUserCompanyId").mockResolvedValue("company-a")

		const saved = await service.updateTemplate(input, "u1")

		expect(written).toEqual(["companies", "receipt_templates"])
		expect(saved.invoiceNumberDigits).toBe(8)
		expect(saved.sellerRegisteredName).toBe("Seller Corp.")
		expect(recordWorkspaceAudit).toHaveBeenCalledWith(
			tx,
			expect.objectContaining({ module: "receipt-template", userId: "u1" })
		)
	})
})

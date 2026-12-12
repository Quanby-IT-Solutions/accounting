/**
 * SET-5: a branch edit never touches the issued counter, a used series code
 * cannot be changed (it would restart the counter), the directory reports the
 * active fact, and every refused branch or series save is audited.
 */
import { PgDialect } from "drizzle-orm/pg-core"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyActor } from "@/common/security/actor-policy"
import { AUDIT_PAGE_DENIAL, recordPageDenial } from "@/common/security/audit-page-denial"

import { requireBranchAdministrator } from "./branch-setup-audit"
import { EinvoiceFunctionalController } from "./einvoice-functional.controller"
import { EinvoiceFunctionalService } from "./einvoice-functional.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Branch setup tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	DATABASE_UPDATE_MESSAGE: "Database update required",
	schemaCapability: jest.fn(async () => ({ birFunctional: true, branchSeries: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))
jest.mock("@/common/security/audit-page-denial", () => ({
	AUDIT_PAGE_DENIAL: "company:audit-page-denial",
	recordPageDenial: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)
jest.mock("./offline-serial.service", () => ({ OfflineSerialService: class {} }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
// The real contract package pulls in ESM-only oRPC; only the decorators read it.
jest.mock("@/config/api-versions.config", () => ({ v1: { einvoiceFunctional: {} } }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	AllowAnonymous: () => () => undefined,
	Session: () => () => undefined,
}))

type Query = ReturnType<PgDialect["sqlToQuery"]>

/**
 * `existing` is the branch's current series code; `used` whether it has issued
 * or configured numbers; `busy` whether a series save holds the series lock.
 *
 * Since the electronic-invoicing merge (2026-12-13) the save is one audited
 * transaction: it locks the branch row, checks a code change, then updates.
 */
function fixture({ existing = "001", used = false, found = true, busy = false } = {}) {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "admin", companyId: "company-a", isAdmin: true } as never)
	const saved = {
		id: 7,
		code: `00${existing}`,
		name: "Branch",
		address: "Address",
		seriesCode: existing,
		tinBranchSuffix: "00001",
		isHeadOffice: false,
	}
	const queries: Query[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("FROM branches") && query.sql.includes("FOR UPDATE"))
			return found ? [saved] : []
		if (query.sql.includes("pg_try_advisory_xact_lock")) return [{ locked: !busy }]
		if (query.sql.includes("AS used")) return [{ used }]
		if (query.sql.includes("UPDATE branches")) return [saved]
		return []
	})
	const database = {
		execute,
		transaction: jest.fn(async (run: (tx: { execute: typeof execute }) => Promise<unknown>) =>
			run({ execute })
		),
	}
	const service = Object.create(EinvoiceFunctionalService.prototype) as EinvoiceFunctionalService
	Object.defineProperty(service, "db", { value: database })
	jest.spyOn(service as never, "branchNames").mockResolvedValue([
		{ id: 7, code: "001" },
		{ id: 7, code: "002" },
	] as never)
	const writes = () => queries.filter(query => /^\s*(UPDATE|INSERT|DELETE)/i.test(query.sql))
	return { service, database, queries, writes }
}

const edit = {
	id: 7,
	code: "001",
	name: "Renamed",
	address: "New address",
	tinBranchSuffix: "00009",
}

beforeEach(() => jest.clearAllMocks())

describe("branch edits and the issued counter", () => {
	it("saves name, address and suffix without writing any series or counter", async () => {
		const f = fixture({ used: true })
		await f.service.saveBranch(edit, "admin")
		expect(f.writes()).toHaveLength(1)
		expect(f.writes()[0]!.sql).toContain("UPDATE branches")
		for (const query of f.queries)
			expect(query.sql).not.toMatch(/document_series|next_no|sales_invoice/)
		expect(f.writes()[0]!.params).toContain("00009")
		// The code is unchanged: the series lock and the usage check are not needed.
		expect(f.queries.some(query => query.sql.includes("pg_try_advisory_xact_lock"))).toBe(false)
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
	})

	it("refuses a new series code on a branch with a series or issued numbers", async () => {
		const f = fixture({ used: true })
		await expect(f.service.saveBranch({ ...edit, code: "002" }, "admin")).rejects.toThrow(
			/series code cannot change/
		)
		// Nothing was written or audited; the series lock was taken for the check.
		expect(f.writes()).toHaveLength(0)
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
		expect(f.queries[1]!.sql).toContain("pg_try_advisory_xact_lock")
		expect(f.queries[1]!.params).toEqual(["invoice-series-config:company-a"])
	})

	it("refuses a new series code while a series save holds the series lock", async () => {
		const f = fixture({ busy: true })
		await expect(f.service.saveBranch({ ...edit, code: "002" }, "admin")).rejects.toMatchObject({
			status: 409,
		})
		expect(f.writes()).toHaveLength(0)
	})

	it("lets an unused branch change its code", async () => {
		const f = fixture({ used: false })
		await f.service.saveBranch({ ...edit, code: "002" }, "admin")
		const last = f.writes().at(-1)!
		expect(last.sql).toContain("UPDATE branches")
		expect(last.params).toEqual(expect.arrayContaining(["00002", "002", "company-a"]))
	})

	it("answers not found for another company's branch and writes nothing more", async () => {
		const f = fixture({ found: false })
		await expect(f.service.saveBranch(edit, "admin")).rejects.toThrow(/not found/)
		expect(f.writes()).toHaveLength(0)
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	})
})

describe("directory facts", () => {
	it("reports whether each branch is active", async () => {
		const service = Object.create(EinvoiceFunctionalService.prototype) as EinvoiceFunctionalService
		const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
			expect(new PgDialect().sqlToQuery(statement).sql).toContain(`AS "isActive"`)
			return [
				{ id: 7, code: "001", name: "A", address: "B", tinBranchSuffix: "00001", isActive: false },
			]
		})
		Object.defineProperty(service, "db", { value: { execute } })
		const rows = await (service as any).branchNames("company-a", true)
		expect(rows[0]).toMatchObject({ code: "001", tinBranchSuffix: "00001", isActive: false })
	})
})

describe("refused saves are audited", () => {
	const actor = { id: "staff", companyId: "company-a", isAdmin: false }

	it.each([
		["branch", "Branch", /change branches/],
		["series", "Branch series", /change a branch series/],
	] as const)(
		"a non-administrator %s save is a 403 with an audit row",
		async (kind, name, message) => {
			const request = { currentActor: actor as never, method: "POST", path: "/x" }
			await expect(requireBranchAdministrator(request, kind)).rejects.toMatchObject({
				status: 403,
				message: expect.stringMatching(message),
			})
			expect(recordPageDenial).toHaveBeenCalledWith(
				actor,
				expect.anything(),
				request,
				{ module: "setup", entityName: name },
				"administrator_required"
			)
		}
	)

	it("lets an administrator through without a row", async () => {
		await requireBranchAdministrator({ currentActor: { isAdmin: true } as never }, "branch")
		expect(recordPageDenial).not.toHaveBeenCalled()
	})

	it("marks both save routes so the guard audits read-only and page refusals", () => {
		const prototype = EinvoiceFunctionalController.prototype
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype.saveBranch)).toEqual({
			module: "setup",
			entityName: "Branch",
		})
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, prototype.saveBranchSeries)).toEqual({
			module: "setup",
			entityName: "Branch series",
		})
	})
})

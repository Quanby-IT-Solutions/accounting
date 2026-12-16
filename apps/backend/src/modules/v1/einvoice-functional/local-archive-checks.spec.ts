import { BadRequestException, ForbiddenException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"

import { LocalArchiveChecksSchema } from "@repo/contracts/src/modules/v1/einvoice-functional/einvoice-functional.schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import { diagnoseInvoiceEvidence } from "@/modules/bir-eis/eis-reconciliation"

import { LocalArchiveChecksController } from "./local-archive-checks.controller"
import { loadLocalArchiveChecks, LocalArchiveChecksService } from "./local-archive-checks.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: () => {
		throw new Error("Archive check tests must never connect to a database")
	},
}))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))

// Jest cannot load ESM-only oRPC; only the controller's decorators need it.
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (handler: unknown) => handler }),
	ORPCError: class extends Error {},
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { einvoiceFunctional: { localArchiveChecks: {} } },
}))

const scope = { companyId: "company-a", branchId: 3 }

function facts() {
	return {
		invoiceId: 7,
		branchId: 3,
		invoiceNo: "BR-007",
		invoiceStatus: "posted",
		netAmount: "112.00",
		outputVat: "12.00",
		archive: {
			documentNumber: "BR-007",
			status: "ready",
			receipt: { companyId: "company-a", documentNo: "BR-007", netAmount: 112, outputVat: 12 },
			sourceIdentity: { companyId: "company-a", invoiceId: 7, branchId: 3 },
		},
	}
}

function database(rows: unknown[]) {
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		return { rows: query.sql.includes("FROM branches") ? [{ id: 3 }] : rows }
	})
	return { db: { execute } as never, execute, queries }
}

const cases: [string, (row: ReturnType<typeof facts>) => void, string[]][] = [
	["a matching archive", () => undefined, []],
	["no archive", row => void (row.archive = null as never), ["LOCAL_ARCHIVE_MISSING"]],
	["an unfinished PDF", row => void (row.archive.status = "pending"), ["LOCAL_ARCHIVE_INCOMPLETE"]],
	[
		"another company's receipt",
		row => void (row.archive.receipt.companyId = "company-b"),
		["LOCAL_ARCHIVE_INVALID"],
	],
	[
		"another branch's identity",
		row => void (row.archive.sourceIdentity.branchId = 4),
		["LOCAL_ARCHIVE_INVALID"],
	],
	[
		"a different number",
		row => void (row.archive.documentNumber = "BR-008"),
		["LOCAL_ARCHIVE_NUMBER_MISMATCH"],
	],
	[
		"a one-cent difference",
		row => void (row.netAmount = "112.01"),
		["LOCAL_ARCHIVE_AMOUNT_MISMATCH"],
	],
	[
		"several findings",
		row => {
			row.invoiceNo = "BR-009"
			row.outputVat = "12.01"
			row.archive.status = "failed"
		},
		["LOCAL_ARCHIVE_NUMBER_MISMATCH", "LOCAL_ARCHIVE_AMOUNT_MISMATCH", "LOCAL_ARCHIVE_INCOMPLETE"],
	],
]

it.each(cases)("reports %s exactly as the web's diagnostics do", async (_name, change, issues) => {
	const row = facts()
	change(row)
	const result = await loadLocalArchiveChecks(database([row]).db, scope, {})
	expect(result.rows).toEqual([
		{ invoiceId: 7, invoiceNo: row.invoiceNo, invoiceStatus: "posted", issues },
	])
	expect(
		diagnoseInvoiceEvidence({ ...row, submissionCount: 0, submissions: [] }, "company-a").issues
	).toEqual(issues)
	expect(() => LocalArchiveChecksSchema.parse(result)).not.toThrow()
})

it("never reads or returns retained certification evidence", async () => {
	const f = database([
		{ ...facts(), submissionCount: 2, submissions: [{ status: "rejected", submitId: "kept" }] },
	])
	const result = await loadLocalArchiveChecks(f.db, scope, {})
	expect(f.queries).toHaveLength(1)
	expect(f.queries[0]!.sql).not.toMatch(/eis_|\b(?:INSERT|UPDATE|DELETE)\b/i)
	expect(Object.keys(result.rows[0]!)).toEqual([
		"invoiceId",
		"invoiceNo",
		"invoiceStatus",
		"issues",
	])
	expect(JSON.stringify(result)).not.toMatch(/RETAINED|LOCAL_INVOICE_MISSING|rejected|kept/)
})

it("bounds each page and continues after the last invoice", async () => {
	const f = database([facts(), { ...facts(), invoiceId: 8 }])
	const result = await loadLocalArchiveChecks(f.db, scope, { limit: 1, afterInvoiceId: 6 })
	expect(result.rows.map(row => row.invoiceId)).toEqual([7])
	expect(result).toMatchObject({ hasMore: true, nextAfterInvoiceId: 7 })
	expect(f.queries[0]!.params).toEqual(expect.arrayContaining(["company-a", 3, 6, 2]))
	await expect(loadLocalArchiveChecks(f.db, scope, { limit: 51 })).rejects.toThrow(
		BadRequestException
	)
	expect(f.execute).toHaveBeenCalledTimes(1)
})

describe("scope", () => {
	function service({ admin = false, selected = 3 as number | null } = {}) {
		jest.mocked(requireCompanyActor).mockResolvedValue({
			id: "actor",
			companyId: "company-a",
			homeCompanyId: "company-a",
			isAdmin: admin,
			branchId: admin ? null : 3,
			workspaceBranchId: selected,
			role: "accountant",
		} as never)
		const f = database([facts()])
		const instance = Object.create(LocalArchiveChecksService.prototype) as LocalArchiveChecksService
		Object.defineProperty(instance, "db", { value: f.db })
		return { instance, ...f }
	}

	it("limits staff to their branch and lets an administrator read all branches", async () => {
		const staff = service()
		await staff.instance.list({}, "actor")
		expect(staff.queries.at(-1)!.sql).toMatch(/i\.branch_id = \$/)
		const admin = service({ admin: true, selected: null })
		await admin.instance.list({}, "actor")
		expect(admin.queries.at(-1)!.sql).not.toMatch(/i\.branch_id = \$/)
		expect(admin.queries.at(-1)!.params).toContain("company-a")
	})

	it("refuses a forged staff branch before reading anything", async () => {
		const forged = service({ selected: 4 })
		await expect(forged.instance.list({}, "actor")).rejects.toThrow(ForbiddenException)
		expect(forged.execute).not.toHaveBeenCalled()
	})
})

// PGlite cannot load inside Jest's VM, so the SQL runs in a child process.
it("selects, scopes and pages with real SQL, equal to the web's local findings", () => {
	const result = spawnSync(
		process.execPath,
		[
			require.resolve("tsx/cli"),
			"--tsconfig",
			join(__dirname, "../../../../tsconfig.json"),
			join(__dirname, "local-archive-checks.pglite.run.ts"),
		],
		{
			encoding: "utf8",
			env: { ...process.env, DATABASE_URL: "postgres://ci:ci@127.0.0.1:1/ci_unreachable" },
			timeout: 170_000,
		}
	)
	if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error))
	expect(result.stdout).toContain("RON-365 pglite ok")
}, 180_000)

it("opens with either invoice grant, not the reconciliation grant, and audits a refusal", () => {
	const handler = LocalArchiveChecksController.prototype.localArchiveChecks
	expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
		routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
	})
	expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toEqual({
		module: "offline-reconciliation",
		entityName: "Local archive checks",
	})
})

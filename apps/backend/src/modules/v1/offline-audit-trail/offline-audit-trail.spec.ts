import { ForbiddenException } from "@nestjs/common"
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from "@nestjs/common/constants"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"

import {
	OFFLINE_AUDIT_TRAIL_KINDS,
	OfflineAuditTrailInputSchema,
	OfflineAuditTrailRowSchema,
} from "@repo/contracts/src/modules/v1/offline-audit-trail/offline-audit-trail.schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import type { CurrentActor } from "@/common/security/actor-policy"
import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import {
	OFFLINE_RESERVATION_AUDIT_ENTITY,
	OFFLINE_RESERVATION_AUDIT_MODULE,
} from "./offline-audit-trail-kinds"
import { OfflineAuditTrailController } from "./offline-audit-trail.controller"
import { OfflineAuditTrailModule } from "./offline-audit-trail.module"
import { OfflineAuditTrailService, toRow } from "./offline-audit-trail.service"

const mockExecute = jest.fn()
jest.mock("@repo/db/client", () => ({ createDBClient: () => ({ execute: mockExecute }) }))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { offlineAuditTrail: { list: { route: "offline-audit-trail.list" } } },
}))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: () => ({ handler: (fn: (options: { input: unknown }) => unknown) => fn }),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

const CONTRACT_FILE = resolve(
	__dirname,
	"../../../../../../packages/contracts/src/modules/v1/offline-audit-trail/offline-audit-trail.contract.ts"
)
const dialect = new PgDialect()
const admin = {
	id: "admin-1",
	companyId: "north",
	name: "Admin",
	email: "admin@x.test",
	role: "admin",
	isAdmin: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	workspaceBranchId: null,
} as unknown as CurrentActor & { companyId: string }
const staff = {
	...admin,
	id: "staff-1",
	name: "Staff",
	role: "accountant",
	isAdmin: false,
	branchId: 3,
	workspaceBranchId: 3,
} as unknown as CurrentActor & { companyId: string }

function scope(actor: CurrentActor & { companyId: string }, branchId: number | null) {
	jest.mocked(requireCompanyBranchScope).mockResolvedValue({
		actor,
		companyId: actor.companyId,
		branchId,
	})
}

/** The two statements the service ran: the count, then the page. */
function queries() {
	return mockExecute.mock.calls.map(([statement]) => dialect.sqlToQuery(statement))
}

function answer(rows: Array<Record<string, unknown>>, total = rows.length) {
	mockExecute.mockResolvedValueOnce({ rows: [{ total }] }).mockResolvedValueOnce({ rows })
}

const rawDraft = {
	id: 9,
	kind: "draft_printed",
	occurredAt: new Date("2026-12-14T02:00:00.000Z"),
	deviceTime: "2026-12-14T01:59:30.000Z",
	actorUserId: "staff-1",
	actorName: "Staff",
	branchId: 3,
	reference: "OFF-3-20261214-0001",
	oldNumber: null,
	newNumber: null,
	reasonText: null,
	reasons: null,
	activity:
		"Offline draft provisional slip printed on the device at 2026-12-14T01:59:30.000Z (device time)",
}

beforeEach(() => {
	mockExecute.mockReset()
	jest.mocked(recordWorkspaceAudit).mockReset()
	jest.mocked(requireCompanyBranchScope).mockReset()
})

describe("RON-357 contract", () => {
	it("is a single read-only GET route", () => {
		// @orpc/contract is ESM-only under Jest, so the contract is read as text.
		const contract = readFileSync(CONTRACT_FILE, "utf8")
		expect(contract.match(/: oc\s*\.route/g)).toHaveLength(1)
		expect(contract).toContain("list: oc")
		expect(contract).toContain('method: "GET"')
		expect(contract).toContain('path: "/offline-audit-trail"')
	})

	it("pages 50 by default, at most 100, and refuses unknown filters", () => {
		expect(OfflineAuditTrailInputSchema.parse({})).toEqual({ limit: 50, offset: 0 })
		expect(OfflineAuditTrailInputSchema.parse({ limit: "100", offset: "200" })).toMatchObject({
			limit: 100,
			offset: 200,
		})
		expect(OfflineAuditTrailInputSchema.safeParse({ limit: 101 }).success).toBe(false)
		expect(OfflineAuditTrailInputSchema.safeParse({ companyId: "other" }).success).toBe(false)
		expect(
			OfflineAuditTrailInputSchema.safeParse({ from: "2026-12-10", to: "2026-12-01" }).success
		).toBe(false)
		expect(OfflineAuditTrailInputSchema.safeParse({ from: "2026-02-30" }).success).toBe(false)
		expect(OfflineAuditTrailInputSchema.safeParse({ kind: "void" }).success).toBe(false)
	})

	it("lists exactly the agreed kinds and no buyer, TIN or amount field", () => {
		expect(OFFLINE_AUDIT_TRAIL_KINDS).toEqual([
			"number_change",
			"reservation",
			"draft_captured",
			"draft_edited",
			"draft_printed",
			"draft_removed",
			"offline_issued",
			"review",
			"refused",
		])
		const keys = Object.keys(OfflineAuditTrailRowSchema.shape)
		expect(keys).toEqual([
			"id",
			"kind",
			"occurredAt",
			"deviceTime",
			"actorUserId",
			"actorName",
			"branchId",
			"reference",
			"oldNumber",
			"newNumber",
			"reason",
			"activity",
		])
		expect(keys.join(" ")).not.toMatch(/buyer|customer|tin|amount|total|vat/i)
	})
})

describe("RON-357 service: scope", () => {
	it("reads the whole company in All branches and binds the company from the session", async () => {
		scope(admin, null)
		answer([])
		await new OfflineAuditTrailService().list("admin-1", {})
		expect(requireCompanyBranchScope).toHaveBeenCalledWith(
			"admin-1",
			{ requestedBranchId: undefined },
			expect.anything()
		)
		const [count, page] = queries()
		expect(count!.sql).toContain("a.company_id = $")
		expect(count!.params).toContain("north")
		expect(count!.sql).not.toContain("a.branch_id =")
		expect(page!.sql).not.toContain("a.branch_id =")
		expect(page!.sql).toContain("ORDER BY t.created_at DESC, t.id DESC")
	})

	it("narrows to the concrete branch the scope resolved", async () => {
		scope(admin, 7)
		answer([])
		await new OfflineAuditTrailService().list("admin-1", { branchId: 7 })
		expect(requireCompanyBranchScope).toHaveBeenCalledWith(
			"admin-1",
			{ requestedBranchId: 7 },
			expect.anything()
		)
		for (const query of queries()) {
			expect(query.sql).toContain("a.branch_id = $")
			expect(query.params).toEqual(expect.arrayContaining(["north", 7]))
		}
	})

	it("refuses a non-administrator before any audit row is read", async () => {
		scope(staff, 3)
		await expect(new OfflineAuditTrailService().list("staff-1", {})).rejects.toBeInstanceOf(
			ForbiddenException
		)
		expect(mockExecute).not.toHaveBeenCalled()
	})

	it("passes a scope refusal through unchanged", async () => {
		jest
			.mocked(requireCompanyBranchScope)
			.mockRejectedValue(new ForbiddenException("Return to your own company workspace."))
		await expect(new OfflineAuditTrailService().list("admin-1", {})).rejects.toThrow(
			"Return to your own company workspace."
		)
		expect(mockExecute).not.toHaveBeenCalled()
	})
})

describe("RON-357 service: paging and filters", () => {
	it("pages with limit and offset and returns the total", async () => {
		scope(admin, null)
		answer([rawDraft], 61)
		const page = await new OfflineAuditTrailService().list("admin-1", { limit: 10, offset: 50 })
		expect(page).toMatchObject({ total: 61, limit: 10, offset: 50 })
		expect(page.rows).toEqual([
			{
				id: 9,
				kind: "draft_printed",
				occurredAt: "2026-12-14T02:00:00.000Z",
				deviceTime: "2026-12-14T01:59:30.000Z",
				actorUserId: "staff-1",
				actorName: "Staff",
				branchId: 3,
				reference: "OFF-3-20261214-0001",
				oldNumber: null,
				newNumber: null,
				reason: null,
				activity: rawDraft.activity,
			},
		])
		const page2 = queries()[1]!
		expect(page2.sql).toMatch(/LIMIT \$\d+ OFFSET \$\d+/)
		expect(page2.params.slice(-2)).toEqual([10, 50])
	})

	it("defaults to 50 rows and never more than 100", async () => {
		scope(admin, null)
		answer([])
		const defaults = await new OfflineAuditTrailService().list("admin-1", {})
		expect(defaults).toMatchObject({ limit: 50, offset: 0 })
		answer([])
		const capped = await new OfflineAuditTrailService().list("admin-1", { limit: 500 })
		expect(capped.limit).toBe(100)
	})

	it("filters by kind, Manila period and reference search", async () => {
		scope(admin, null)
		answer([])
		await new OfflineAuditTrailService().list("admin-1", {
			kind: "number_change",
			from: "2026-12-01",
			to: "2026-12-15",
			search: "00_12%",
		})
		const [count, page] = queries()
		for (const query of [count!, page!]) {
			expect(query.sql).toContain("t.kind = $")
			expect(query.params).toContain("number_change")
			// Manila midnight of the first day and of the day after the last (P06).
			expect(query.params).toContain("2026-11-30T16:00:00.000Z")
			expect(query.params).toContain("2026-12-15T16:00:00.000Z")
			expect(query.sql).toContain("t.reference ILIKE $")
			expect(query.params).toContain("%00\\_12\\%%")
		}
	})

	it("reads only the offline and numbering audit rows", async () => {
		scope(admin, null)
		answer([])
		await new OfflineAuditTrailService().list("admin-1", {})
		const { params, sql } = queries()[1]!
		for (const value of [
			"Invoice number change",
			"Offline number reservation",
			"Offline draft",
			"Offline issued invoice",
			"Offline issued invoice review",
			"Offline issued number refused",
		])
			expect(params).toContain(value)
		expect(sql).toContain("t.kind IS NOT NULL")
		expect(sql).not.toMatch(/customer|buyer|tin|amount|total_amount/i)
	})
})

describe("RON-357 row mapping", () => {
	it("keeps number changes' old and new numbers and reason as stored", () => {
		expect(
			toRow({
				...rawDraft,
				kind: "number_change",
				deviceTime: null,
				reference: "INV-000124",
				oldNumber: "INV-000120",
				newNumber: "INV-000124",
				reasonText: "created_later",
				activity: "Invoice number changed",
			})
		).toMatchObject({
			kind: "number_change",
			reference: "INV-000124",
			oldNumber: "INV-000120",
			newNumber: "INV-000124",
			reason: "created_later",
			deviceTime: null,
		})
	})

	it("joins review reasons and never shows numbers or reasons on other kinds", () => {
		expect(
			toRow({ ...rawDraft, kind: "review", reasons: ["totals_mismatch", "device_date_mismatch"] })
				.reason
		).toBe("totals_mismatch, device_date_mismatch")
		expect(
			toRow({
				...rawDraft,
				kind: "refused",
				oldNumber: "1",
				newNumber: "2",
				reasonText: "x",
				deviceTime: "not a time",
			})
		).toMatchObject({ oldNumber: null, newNumber: null, reason: null, deviceTime: null })
	})
})

describe("RON-357 controller: administrators only, refusals audited", () => {
	it("requires the reconciliation page and audits its refusals", () => {
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, OfflineAuditTrailController)).toEqual({
			routes: ["/accounting/offline-reconciliation"],
		})
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, OfflineAuditTrailController)).toEqual({
			module: "offline-audit-trail",
			entityName: "Offline audit trail",
		})
		expect(Reflect.getMetadata("PUBLIC", OfflineAuditTrailController)).toBeUndefined()
	})

	it("answers a non-administrator 403 and writes one audited refusal", async () => {
		const service = { list: jest.fn() }
		const controller = new OfflineAuditTrailController(service as never)
		await expect(
			controller.list({ user: { id: "staff-1" } } as never, {
				currentActor: staff,
				method: "GET",
				url: "/api/v1/offline-audit-trail?search=INV-0001",
			})
		).rejects.toBeInstanceOf(ForbiddenException)
		expect(service.list).not.toHaveBeenCalled()
		expect(recordWorkspaceAudit).toHaveBeenCalledTimes(1)
		const row = jest.mocked(recordWorkspaceAudit).mock.calls[0]![1]
		expect(row).toMatchObject({
			companyId: "north",
			branchId: 3,
			userId: "staff-1",
			action: "read",
			module: "offline-audit-trail",
			entityName: "Offline audit trail",
			newValues: {
				outcome: "denied",
				status: 403,
				method: "GET",
				path: "/api/v1/offline-audit-trail",
				requiredPages: ["/accounting/offline-reconciliation"],
				reason: "administrator_required",
			},
		})
		expect(JSON.stringify(row)).not.toContain("INV-0001")
	})

	it("lets a company administrator read with the session's user", async () => {
		const page = { rows: [], total: 0, limit: 50, offset: 0 }
		const service = { list: jest.fn(async () => page) }
		const controller = new OfflineAuditTrailController(service as never)
		const handler = (await controller.list({ user: { id: "admin-1" } } as never, {
			currentActor: admin,
			method: "GET",
			url: "/api/v1/offline-audit-trail",
		})) as unknown as (options: { input: unknown }) => Promise<unknown>
		await expect(handler({ input: { limit: 50, offset: 0 } })).resolves.toEqual(page)
		expect(service.list).toHaveBeenCalledWith("admin-1", { limit: 50, offset: 0 })
		expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	})
})

describe("RON-357: no write route beside the trail (administrators cannot void a number)", () => {
	const source = (file: string) => readFileSync(resolve(__dirname, file), "utf8")

	it("the controller has one handler and no Nest write route", () => {
		const methods = Object.getOwnPropertyNames(OfflineAuditTrailController.prototype).filter(
			name => name !== "constructor"
		)
		expect(methods).toEqual(["list"])
		for (const name of methods) {
			const handler = (OfflineAuditTrailController.prototype as unknown as Record<string, object>)[
				name
			]!
			expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBeUndefined()
			expect(Reflect.getMetadata(PATH_METADATA, handler)).toBeUndefined()
		}
		expect(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, OfflineAuditTrailModule)).toEqual([
			OfflineAuditTrailController,
		])
	})

	it("neither the controller nor the service writes, voids, retires or releases", () => {
		for (const file of [
			"offline-audit-trail.controller.ts",
			"offline-audit-trail.service.ts",
			"offline-audit-trail-kinds.ts",
		]) {
			const text = source(file)
			expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/)
			expect(text).not.toMatch(/\.(insert|update|delete|transaction)\(/)
			expect(text).not.toMatch(/@(Post|Put|Patch|Delete)\(/)
			expect(text).not.toMatch(/\b(void|retire|release)[A-Z]\w*\(/)
		}
		const contract = readFileSync(CONTRACT_FILE, "utf8")
		expect(contract.match(/method: "/g)).toHaveLength(1)
		expect(contract).not.toMatch(/method: "(POST|PUT|PATCH|DELETE)"/)
	})
})

it("reads the reservation rows the reservation service writes", () => {
	const text = readFileSync(
		resolve(__dirname, "../einvoice-functional/offline-number-reservation.service.ts"),
		"utf8"
	)
	expect(text).toContain(`module: "${OFFLINE_RESERVATION_AUDIT_MODULE}"`)
	expect(text).toContain(`entityName: "${OFFLINE_RESERVATION_AUDIT_ENTITY}"`)
})

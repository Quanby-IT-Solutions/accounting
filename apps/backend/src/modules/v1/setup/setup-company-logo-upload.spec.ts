import { ForbiddenException, UnauthorizedException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { requireCurrentActor } from "@/common/security/actor-policy"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import { SetupController } from "./setup.controller"
import { SetupService } from "./setup.service"

jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({ requireCurrentActor: jest.fn() }))
jest.mock("@/common/security/workspace-context", () => ({ getWorkspaceActor: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))

function fixture(options: { companyId?: string | null; isAdmin?: boolean } = {}) {
	const service = new SetupService()
	let companyId = options.companyId ?? null
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: any) => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes('"isAdmin" AS "isAdmin"'))
			return {
				rows: [{ companyId, isAdmin: options.isAdmin ?? true, email: "owner@example.test" }],
			}
		if (query.sql.includes("FROM system_provider_profile"))
			return {
				rows: [
					{
						softwareName: "QAccounting",
						softwareVersion: "1.0",
						posSupplierAccreditationIssuedAt: "2026-01-01",
						posSupplierAccreditationValidUntil: "2031-01-01",
					},
				],
			}
		if (query.sql.includes('INSERT INTO "companies"')) return { rows: [{ id: "private-company" }] }
		if (query.sql.includes('UPDATE "users"')) companyId = "private-company"
		return { rows: [] }
	})
	const db: { execute: typeof execute; transaction: jest.Mock } = {
		execute,
		transaction: jest.fn((callback: any) => callback(db)),
	}
	Object.defineProperty(service, "db", { value: db })
	return { service, queries, execute, db }
}

function writes(queries: ReturnType<PgDialect["sqlToQuery"]>[]) {
	return queries.filter(query =>
		/\b(?:INSERT|UPDATE|DELETE)\b/.test(query.sql.replace("FOR UPDATE", ""))
	)
}

describe("company logo upload preparation", () => {
	beforeEach(() => {
		jest.mocked(requireCurrentActor).mockReset()
		jest.mocked(requireCurrentActor).mockResolvedValue({ id: "owner", isAdmin: true } as never)
		jest.mocked(getWorkspaceActor).mockReset()
	})

	it("provisions a private draft company before the first logo upload without completing setup", async () => {
		const { service, queries } = fixture()
		await expect(service.prepareCompanyLogoUpload("owner")).resolves.toEqual({
			ok: true,
			companyId: "private-company",
		})
		expect(requireCurrentActor).toHaveBeenCalledWith("owner")
		expect(queries[0]!.sql).toContain("FOR UPDATE")
		expect(queries[0]!.params).toContain("owner")
		const changed = writes(queries)
		expect(changed).toHaveLength(2)
		const insert = changed.find(query => query.sql.includes('INSERT INTO "companies"'))!
		expect(insert.params).toContain("draft")
		expect(insert.params).toContain("")
		expect(insert.params.some(value => /^PENDING:[a-f0-9-]{36}$/.test(String(value)))).toBe(true)
		expect(insert.params).not.toContain("active")
		const assignment = changed.find(query => query.sql.includes('UPDATE "users"'))!
		expect(assignment.params).toEqual(["private-company", "owner"])
		expect(
			changed.some(query =>
				/setup_completed_at|company_onboarding_progress|setup_checklist/.test(query.sql)
			)
		).toBe(false)
		expect(
			changed.some(query =>
				/(?:chart_of_accounts|tax_configurations|customers|products_services|document_series)/.test(
					query.sql
				)
			)
		).toBe(false)
	})

	it("reuses an assigned company without overwriting its saved profile", async () => {
		const { service, queries } = fixture({ companyId: "existing-company" })
		await expect(service.prepareCompanyLogoUpload("owner")).resolves.toEqual({
			ok: true,
			companyId: "existing-company",
		})
		expect(writes(queries)).toEqual([])
	})

	it.each([null, "home-company"])(
		"prepares the selected client for its administrator without changing home company %s",
		async companyId => {
			const { service, queries } = fixture({ companyId, isAdmin: false })
			const actor = { id: "owner", companyId: "selected-client", isAdmin: true }
			jest.mocked(requireCurrentActor).mockResolvedValue(actor as never)
			jest.mocked(getWorkspaceActor).mockReturnValue(actor as never)
			await expect(service.prepareCompanyLogoUpload("owner")).resolves.toEqual({
				ok: true,
				companyId: "selected-client",
			})
			expect(writes(queries)).toEqual([])
		}
	)

	it("does not use home administrator privileges to change a read-only selected client", async () => {
		const { service, queries } = fixture({ companyId: "home-company", isAdmin: true })
		const actor = { id: "owner", companyId: "selected-client", isAdmin: false }
		jest.mocked(requireCurrentActor).mockResolvedValue(actor as never)
		jest.mocked(getWorkspaceActor).mockReturnValue(actor as never)
		await expect(service.prepareCompanyLogoUpload("owner")).rejects.toBeInstanceOf(
			ForbiddenException
		)
		expect(writes(queries)).toEqual([])
	})

	it("reuses the provisioned company when logo preparation is retried", async () => {
		const { service, queries, db } = fixture()
		await service.prepareCompanyLogoUpload("owner")
		await expect(service.prepareCompanyLogoUpload("owner")).resolves.toEqual({
			ok: true,
			companyId: "private-company",
		})
		expect(db.transaction).toHaveBeenCalledTimes(2)
		expect(queries.filter(query => query.sql.includes('INSERT INTO "companies"'))).toHaveLength(1)
		expect(queries.filter(query => query.sql.includes('UPDATE "users"'))).toHaveLength(1)
	})

	it.each([null, "existing-company"])(
		"denies non-admin preparation for company %s",
		async companyId => {
			const { service, queries } = fixture({ companyId, isAdmin: false })
			jest
				.mocked(requireCurrentActor)
				.mockResolvedValue({ id: "owner", isAdmin: false, companyId } as never)
			await expect(service.prepareCompanyLogoUpload("owner")).rejects.toBeInstanceOf(
				ForbiddenException
			)
			expect(writes(queries)).toEqual([])
		}
	)

	it.each([
		new UnauthorizedException("This account is unavailable"),
		new ForbiddenException("Change your password before continuing"),
	])("does not provision a company when the current actor is denied: %s", async error => {
		const { service, execute, db } = fixture()
		jest.mocked(requireCurrentActor).mockRejectedValueOnce(error)
		await expect(service.prepareCompanyLogoUpload("owner")).rejects.toBe(error)
		expect(db.transaction).not.toHaveBeenCalled()
		expect(execute).not.toHaveBeenCalled()
	})
})

describe("company logo preparation endpoint", () => {
	it("derives the owner from the session without accepting a client-selected company", async () => {
		const prepareCompanyLogoUpload = jest
			.fn()
			.mockResolvedValue({ ok: true, companyId: "private-company" })
		const controller = new SetupController({ prepareCompanyLogoUpload } as never)
		const session = { user: { id: "session-owner", companyId: "forged-company" } } as any
		await expect(controller.prepareCompanyLogoUpload(session)).resolves.toEqual({
			ok: true,
			companyId: "private-company",
		})
		expect(prepareCompanyLogoUpload).toHaveBeenCalledWith("session-owner")
	})

	it.each([undefined, null, { user: {} }])(
		"rejects a missing authenticated owner: %s",
		async session => {
			const prepareCompanyLogoUpload = jest.fn()
			const controller = new SetupController({ prepareCompanyLogoUpload } as never)
			await expect(controller.prepareCompanyLogoUpload(session as any)).rejects.toBeInstanceOf(
				UnauthorizedException
			)
			expect(prepareCompanyLogoUpload).not.toHaveBeenCalled()
		}
	)
})

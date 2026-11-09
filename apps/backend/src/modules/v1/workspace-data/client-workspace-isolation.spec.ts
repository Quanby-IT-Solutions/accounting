import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"
import { workspaceCompanySql } from "@/common/security/workspace-sql"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"

import { AccountsPayableService } from "../accounts-payable-ap/accounts-payable-ap.service"
import { FinancialStatementsService } from "../financial-statements/financial-statements.service"
import { SetupService } from "../setup/setup.service"
import { TrialBalanceService } from "../trial-balance/trial-balance.service"

const home = {
	id: "firm-staff",
	companyId: "firm",
	role: "accountant" as const,
	isAdmin: false,
	name: "Example accountant",
	email: "accountant@example.test",
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	branchId: 101,
}

function inClient<T>(companyId: string, work: () => T, viewer = false): T {
	return runWorkspaceContext(() => {
		bindWorkspaceActor(
			{
				...home,
				companyId,
				homeCompanyId: home.companyId,
				branchId: null,
				isClientWorkspace: true,
				workspaceRole: viewer ? "viewer" : "administrator",
				role: "super_administrator",
				isAdmin: !viewer,
			},
			home,
			`session-${companyId}`
		)
		return work()
	})
}

describe("accounting consumers use the selected client", () => {
	const service = <T extends object>(prototype: T) => {
		const instance = Object.create(prototype) as any
		instance.db = {
			select: jest.fn(() => {
				throw new Error("Must not resolve the home company")
			}),
		}
		return instance
	}

	it("keeps simultaneous client requests for the same firm user separate and drops the firm branch", async () => {
		const payable = service(AccountsPayableService.prototype)
		const companies = await Promise.all(
			["client-a", "client-b"].map(companyId =>
				inClient(companyId, async () => {
					await Promise.resolve()
					return payable.resolveUserWorkspace(home.id)
				})
			)
		)
		expect(companies).toEqual([
			{ companyId: "client-a", branchId: null },
			{ companyId: "client-b", branchId: null },
		])
		expect(payable.db.select).not.toHaveBeenCalled()
	})

	it("binds financial reports to the selected client and rejects a foreign trial-balance company", async () => {
		const statements = service(FinancialStatementsService.prototype)
		const trial = service(TrialBalanceService.prototype)
		await inClient("client-a", async () => {
			await expect(statements.resolveActorCompanyId(home.id)).resolves.toBe("client-a")
			await expect(trial.resolveCompanyId("client-b", home.id)).rejects.toThrow(
				/outside the active workspace/
			)
		})
	})

	it("continues client setup without changing the staff user's home-company assignment", async () => {
		const setup = service(SetupService.prototype)
		const database = {
			execute: jest.fn(async (_query: SQL) => [
				{ companyId: "firm", isAdmin: false, email: home.email },
			]),
		}
		await inClient("client-a", async () => {
			await expect(setup.getUserCompanyId(home.id)).resolves.toBe("client-a")
			await expect(
				setup.saveCompanyForUser(home.id, {}, database, { requireAdmin: true })
			).resolves.toBe("client-a")
		})
		expect(database.execute).toHaveBeenCalledTimes(1)
		const query = new PgDialect().sqlToQuery(database.execute.mock.calls[0]![0]!)
		expect(query.sql).toContain("FROM users")
		expect(query.sql).not.toMatch(/^\s*UPDATE\s/i)
	})

	it("preserves fresh home-user checks while preventing inherited administrator or branch authority", () => {
		const freshHome = { ...home, isAdmin: true, branchId: 101 }
		inClient(
			"client-a",
			() => {
				const current = workspaceUser(home.id, freshHome)!
				expect(current).toMatchObject({ companyId: "client-a", isAdmin: false, branchId: null })
				expect(homeCompanyForWorkspace(home.id, "client-a")).toBe("firm")
			},
			true
		)
		expect(workspaceUser(home.id, freshHome)).toBe(freshHome)
	})

	it("retains security restrictions reloaded after the request guard", () => {
		inClient("client-a", () => {
			const lockedAt = new Date()
			const current = workspaceUser(home.id, {
				...home,
				isSuspended: true,
				lockedAt,
				mustChangePassword: true,
			})!
			expect(current.isSuspended).toBe(true)
			expect(current.lockedAt).toBe(lockedAt)
			expect(current.mustChangePassword).toBe(true)
		})
	})

	it("attributes branchless supplier audits to the client without inheriting the firm branch", async () => {
		const payable = service(AccountsPayableService.prototype)
		const values = jest.fn(async (_input: unknown) => undefined)
		payable.db.insert = jest.fn(() => ({ values }))
		await inClient("client-a", () =>
			payable.writeAudit({
				companyId: "client-a",
				userId: home.id,
				action: "create",
				entityName: "Invoice",
				entityId: "1",
				activity: "Created invoice",
			})
		)
		expect(payable.db.select).not.toHaveBeenCalled()
		expect(values).toHaveBeenCalledWith(
			expect.objectContaining({ companyId: "client-a", branchId: null })
		)
	})

	it("uses the selected client in legacy SQL handlers, with home lookup only outside a bound request", () => {
		inClient("client-a", () => {
			const query = new PgDialect().sqlToQuery(workspaceCompanySql(home.id))
			expect(query.params).toEqual(["client-a"])
			expect(query.sql).not.toContain("users")
		})
		const legacy = new PgDialect().sqlToQuery(workspaceCompanySql(home.id))
		expect(legacy.sql).toContain("SELECT company_id FROM users")
		expect(legacy.params).toEqual([home.id])
	})
})

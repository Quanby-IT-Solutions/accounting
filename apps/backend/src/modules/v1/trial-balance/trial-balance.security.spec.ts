import { NotFoundException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { SupportingScheduleService } from "./supporting-schedule.service"
import { TrialBalanceService } from "./trial-balance.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
function query(rows: unknown[] = []) {
	const chain: any = { then: (resolve: any) => Promise.resolve(rows).then(resolve) }
	for (const key of ["from", "where", "leftJoin", "innerJoin", "orderBy", "limit", "for"])
		chain[key] = jest.fn(() => chain)
	return chain
}

describe("reporting tenant and account scope", () => {
	it("filters ledger rows by company, posted status and exact cutoff, not fiscal labels", async () => {
		const chain = query()
		jest.mocked(createDBClient).mockReturnValue({ select: jest.fn(() => chain) } as any)
		const service = new TrialBalanceService()
		const cutoff = new Date("2026-11-30T15:59:59.999Z")
		await service.ledgerRows("company-a", cutoff)
		const filter = new PgDialect().sqlToQuery(chain.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining(["company-a", "Posted", "Reversed"]))
		expect(filter.sql).toContain('"gl_journal_entries"."entry_date" <=')
		expect(filter.sql).not.toContain('"fiscal_year"')
		const join = new PgDialect().sqlToQuery(chain.leftJoin.mock.calls[1][1])
		expect(join.sql).toContain(
			'"chart_of_accounts"."company_id" = "gl_journal_entries"."company_id"'
		)
	})
	it("rejects a run from another tenant before hydrating its account details", async () => {
		const chain = query()
		jest.mocked(createDBClient).mockReturnValue({ select: jest.fn(() => chain) } as any)
		const service = new TrialBalanceService()
		jest.spyOn(service as any, "resolveCompanyId").mockResolvedValue("company-a")
		const hydrate = jest.spyOn(service as any, "hydrateRun")
		await expect(service.get(1, "actor-a")).rejects.toThrow(NotFoundException)
		expect(hydrate).not.toHaveBeenCalled()
		const filter = new PgDialect().sqlToQuery(chain.where.mock.calls[0][0])
		expect(filter.params).toEqual([1, "company-a"])
	})
	it.each(["review", "createAnnotation", "exportRun"] as const)(
		"scopes %s to the authenticated company before any write or export",
		async operation => {
			const chain = query()
			const db: any = { select: jest.fn(() => chain), insert: jest.fn(), update: jest.fn() }
			db.transaction = jest.fn((fn: any) => fn(db))
			jest.mocked(createDBClient).mockReturnValue(db)
			const service = new TrialBalanceService()
			jest.spyOn(service as any, "resolveUserId").mockResolvedValue("actor-a")
			jest.spyOn(service as any, "resolveCompanyId").mockResolvedValue("company-a")
			await expect(
				service[operation]({ id: 42, comment: "Review", format: "csv" } as any, "actor-a")
			).rejects.toThrow(NotFoundException)
			expect(new PgDialect().sqlToQuery(chain.where.mock.calls[0][0]).params).toEqual([
				42,
				"company-a",
			])
			expect(db.insert).not.toHaveBeenCalled()
			expect(db.update).not.toHaveBeenCalled()
		}
	)
	it("does not accept a client-supplied audit actor without an authenticated actor", async () => {
		jest.mocked(createDBClient).mockReturnValue({} as any)
		const service = new TrialBalanceService()
		await expect(
			service.generate({ periodId: 1, generatedById: "spoofed-user" } as any)
		).rejects.toThrow("An authenticated actor is required")
	})
	it("rejects a requested company that differs from the authenticated actor", async () => {
		jest
			.mocked(createDBClient)
			.mockReturnValue({ select: jest.fn(() => query([{ companyId: "company-a" }])) } as any)
		const service = new TrialBalanceService()
		await expect(service.list({ companyId: "company-b" }, "actor-a")).rejects.toThrow(
			/outside the active workspace/
		)
	})
	it("cannot select a line belonging to another run", async () => {
		const transaction = jest.fn()
		jest.mocked(createDBClient).mockReturnValue({ transaction } as any)
		const trial = {
			get: jest.fn().mockResolvedValue({ id: 4, companyId: "company-a", lines: [{ id: 10 }] }),
		}
		const service = new SupportingScheduleService(trial as any)
		await expect(service.get({ runId: 4, lineId: 99 }, "actor-a")).rejects.toThrow(
			NotFoundException
		)
		expect(trial.get).toHaveBeenCalledWith(4, "actor-a")
		expect(transaction).not.toHaveBeenCalled()
	})
	it("propagates unauthorized run access before reading any subledger sources", async () => {
		const transaction = jest.fn()
		jest.mocked(createDBClient).mockReturnValue({ transaction } as any)
		const service = new SupportingScheduleService({
			get: jest.fn().mockRejectedValue(new NotFoundException()),
		} as any)
		await expect(service.get({ runId: 4, lineId: 10 }, "actor-b")).rejects.toThrow(
			NotFoundException
		)
		expect(transaction).not.toHaveBeenCalled()
	})
})

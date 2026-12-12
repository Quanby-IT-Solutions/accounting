import { PgDialect } from "drizzle-orm/pg-core"

import { branchDocumentSeries, offlineNumberBlocks, offlineNumberUsage } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Branch series tests must never connect to a database.")
	}),
}))
jest.mock("@repo/db/schema-capability", () => ({
	DATABASE_UPDATE_MESSAGE: "Database update required",
	schemaCapability: jest.fn(async () => ({ birFunctional: true, branchSeries: true })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
const audit = jest.mocked(recordWorkspaceAudit)

beforeEach(() => audit.mockReset().mockResolvedValue(1))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))
jest.mock(
	"@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service",
	() => ({ SalesInvoiceOfficialReceiptService: class {} })
)

type Row = Record<string, any>
const input = {
	branchCode: "001",
	documentType: "sales_invoice",
	prefix: "BR001-",
	startNo: 1,
	nextNo: 1,
	endNo: 100,
	atpNo: " ATP ",
	ptuNo: " PTU ",
}
const reserveInput = {
	branchCode: "001",
	documentType: "sales_invoice",
	deviceId: "device-a",
	size: 5,
}

function fixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ companyId: "company-a", isAdmin: true } as never)
	jest.mocked(canWriteCompanyAccounting).mockReturnValue(true)
	const state = {
		branches: [{ id: 7 }],
		series: [
			{
				id: 8,
				companyId: "company-a",
				branchCode: "00001",
				documentType: "sales_invoice",
				prefix: "BR001-",
				startNo: 1,
				nextNo: 1,
				endNo: 100,
			},
		] as Row[],
		peers: [] as Row[],
		issued: 0,
		reserved: 0,
		failPermit: false,
		atpNo: "PAPER-ATP-EXISTING" as string | null,
		ptuNo: "PTU-EXISTING" as string | null,
		blocks: [] as Row[],
		usage: [] as Row[],
	}
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const committed: string[] = []
	let beforeSeriesRead: (() => Promise<void>) | undefined
	const database = {
		transaction: jest.fn(async (operation: (tx: any) => Promise<unknown>) => {
			const pending: (() => void)[] = []
			function write(rows: Row[], apply: () => void) {
				let queued = false
				const schedule = () => {
					if (!queued) {
						pending.push(apply)
						queued = true
					}
					return rows
				}
				return {
					returning: async () => schedule(),
					then: (resolve: (value: Row[]) => unknown, reject: (reason: unknown) => unknown) =>
						Promise.resolve(schedule()).then(resolve, reject),
				}
			}
			const tx = {
				execute: async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
					const query = new PgDialect().sqlToQuery(statement)
					queries.push(query)
					if (query.sql.includes("pg_advisory_xact_lock")) return { rows: [] }
					if (query.sql.includes("SELECT id FROM branches")) return { rows: state.branches }
					if (
						query.sql.includes("FROM branch_document_series WHERE") &&
						query.sql.includes("FOR UPDATE")
					) {
						await beforeSeriesRead?.()
						return {
							rows: state.series.map(row => ({ ...row, atpNo: state.atpNo, ptuNo: state.ptuNo })),
						}
					}
					if (query.sql.includes("AS issued"))
						return { rows: [{ issued: state.issued, reserved: state.reserved }] }
					if (query.sql.includes("invoice_number_digits")) return { rows: [{ digits: 6 }] }
					if (query.sql.includes("UNION ALL"))
						return {
							rows: [...state.peers, ...state.series.map(row => ({ ...row, scope: "branch" }))],
						}
					if (query.sql.includes("UPDATE branch_document_series")) {
						if (state.failPermit) throw new Error("Permit update failed")
						const [hasAtp, atpNo, ptuNo] = query.params
						const permits = {
							atpNo: hasAtp ? (atpNo as string | null) : state.atpNo,
							ptuNo: ptuNo as string | null,
						}
						pending.push(() => {
							Object.assign(state, permits)
							committed.push("permits")
						})
						return { rows: [permits] }
					}
					if (query.sql.includes("UPDATE offline_number_blocks")) {
						pending.push(() => committed.push("scope"))
						return { rows: [] }
					}
					throw new Error(`Unexpected query: ${query.sql}`)
				},
				select: jest.fn(() => {
					throw new Error("Non-head branch must never fall through to company allocation")
				}),
				update: (table: unknown) => ({
					set: (values: Row) => ({
						where: () => {
							expect(table).toBe(branchDocumentSeries)
							const next = { ...state.series[0], ...values }
							return write([next], () => {
								state.series[0] = next
								committed.push("counter")
							})
						},
					}),
				}),
				insert: (table: unknown) => ({
					values: (values: Row | Row[]) => {
						if (table === branchDocumentSeries) {
							const next = { id: 8, ...values }
							return write([next], () => {
								state.series.push(next)
								committed.push("insert")
							})
						}
						if (table === offlineNumberBlocks) {
							const block = { id: 50, ...values }
							return write([block], () => {
								state.blocks.push(block)
								committed.push("block")
							})
						}
						expect(table).toBe(offlineNumberUsage)
						return write([], () => {
							state.usage.push(...(values as Row[]))
							committed.push("usage")
						})
					},
				}),
			}
			const result = await operation(tx)
			for (const apply of pending) apply()
			return result
		}),
	}
	const service = Object.create(EinvoiceFunctionalService.prototype) as EinvoiceFunctionalService
	Object.defineProperty(service, "db", { value: database })
	jest.spyOn(service, "branchSeries").mockResolvedValue([])
	return {
		service,
		database,
		state,
		queries,
		committed,
		beforeSeriesRead: (callback: () => Promise<void>) => {
			beforeSeriesRead = callback
		},
	}
}

beforeEach(() => jest.clearAllMocks())

it("denies staff branch and numbering configuration before opening a write transaction", async () => {
	const f = fixture()
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "staff",
		companyId: "company-a",
		branchId: 7,
		isAdmin: false,
		role: "accountant",
	} as never)
	await expect(f.service.saveBranchSeries(input as never, "staff")).rejects.toThrow(
		/Company administrator/
	)
	await expect(
		f.service.saveBranch(
			{ code: "001", name: "Changed branch", address: "Changed address", id: 7 } as never,
			"staff"
		)
	).rejects.toThrow(/Company administrator/)
	expect(f.database.transaction).not.toHaveBeenCalled()
})

it("lets a company admin change only a branch owned by that company", async () => {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "admin", companyId: "company-a", isAdmin: true } as never)
	const execute = jest
		.fn()
		.mockResolvedValueOnce([{ id: 7, name: "Previous branch name" }])
		.mockResolvedValueOnce([{ id: 7, name: "Own branch" }])
	const service = Object.create(EinvoiceFunctionalService.prototype) as EinvoiceFunctionalService
	const tx = { execute }
	const transaction = async (work: (writer: typeof tx) => Promise<number>) => work(tx)
	Object.defineProperty(service, "db", { value: { transaction } })
	jest
		.spyOn(service as any, "branchNames")
		.mockResolvedValue([{ id: 7, code: "001", name: "Own branch" }])
	await expect(
		service.saveBranch(
			{ id: 7, code: "001", name: "Own branch", address: "Saved address" } as never,
			"admin"
		)
	).resolves.toMatchObject({ id: 7 })
	const update = new PgDialect().sqlToQuery(execute.mock.calls[1][0])
	expect(update.sql).toContain("WHERE id =")
	expect(update.sql).toContain("AND company_id =")
	expect(update.params).toContain("company-a")
	expect(audit).toHaveBeenCalledWith(
		tx,
		expect.objectContaining({
			companyId: "company-a",
			branchId: 7,
			userId: "admin",
			entityId: "7",
			action: "update",
			oldValues: { id: 7, name: "Previous branch name" },
			newValues: { id: 7, name: "Own branch" },
		})
	)
	execute.mockResolvedValue([])
	await expect(
		service.saveBranch(
			{ id: 99, code: "001", name: "Foreign branch", address: "Address" } as never,
			"admin"
		)
	).rejects.toThrow(/not found in this workspace/)
	expect(audit).toHaveBeenCalledTimes(1)
})

describe("transactional branch-series administration", () => {
	it("audits the prior and saved series permits and number range", async () => {
		const f = fixture()
		await f.service.saveBranchSeries({ ...input, endNo: 80 } as never, "admin")
		expect(audit).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				companyId: "company-a",
				branchId: 7,
				userId: "admin",
				entityId: "8",
				action: "update",
				oldValues: expect.objectContaining({ endNo: 100, atpNo: "PAPER-ATP-EXISTING" }),
				newValues: expect.objectContaining({ endNo: 80, atpNo: "ATP" }),
			})
		)
	})

	it("aborts the branch series and permit changes when audit recording fails", async () => {
		const f = fixture()
		audit.mockRejectedValueOnce(new Error("Audit storage unavailable"))
		await expect(f.service.saveBranchSeries(input as never, "admin")).rejects.toThrow(
			"Audit storage unavailable"
		)
		expect(f.state.atpNo).toBe("PAPER-ATP-EXISTING")
	})

	it("rechecks a stale administrator's counter after the allocator's held row lock releases", async () => {
		const f = fixture()
		let release!: () => void
		let entered!: () => void
		const gate = new Promise<void>(resolve => {
			release = resolve
		})
		const locked = new Promise<void>(resolve => {
			entered = resolve
		})
		f.beforeSeriesRead(async () => {
			entered()
			await gate
		})
		const result = f.service.saveBranchSeries(input as never, "admin")
		await locked
		f.state.series[0]!.nextNo = 11 // Another transaction consumes ten numbers before releasing its lock.
		release()
		await expect(result).rejects.toThrow("cannot go backwards")
		expect(f.state.series[0]!.nextNo).toBe(11)
		expect(f.committed).toEqual([])
		expect(f.queries[0]!.params).toEqual(["invoice-series-config:company-a"])
		expect(f.queries[2]!.sql).toContain("FOR UPDATE")
		expect(f.queries[2]!.sql).not.toContain("LIMIT")
	})

	it.each([{ prefix: "CHANGED-" }, { startNo: 2 }])(
		"refuses consumed prefix/start replacement %j",
		async change => {
			const f = fixture()
			f.state.series[0]!.nextNo = 11
			await expect(
				f.service.saveBranchSeries({ ...input, nextNo: 11, ...change } as never, "admin")
			).rejects.toThrow("cannot change")
			expect(f.committed).toEqual([])
		}
	)

	it("keeps every reserved number inside the saved range and beyond the new cursor", async () => {
		const f = fixture()
		f.state.reserved = 80
		await expect(
			f.service.saveBranchSeries({ ...input, nextNo: 50, endNo: 70 } as never, "admin")
		).rejects.toThrow("preserve all issued and reserved")
		expect(f.committed).toEqual([])
	})

	it.each(["company", "branch"])("rejects overlap with a retired %s range", async scope => {
		const f = fixture()
		f.state.series = []
		f.state.peers = [
			{
				scope,
				id: 90,
				documentType: "sales_invoice",
				prefix: scope === "company" ? "IGNORED-" : "",
				startNo: 1,
				endNo: 100,
				isActive: false,
			},
		]
		await expect(
			f.service.saveBranchSeries({ ...input, prefix: "" } as never, "admin")
		).rejects.toThrow("overlap")
		expect(f.committed).toEqual([])
		const peerQuery = f.queries.find(query => query.sql.includes("UNION ALL"))!
		expect(peerQuery.sql).not.toContain("is_active")
	})

	it("accepts a distinct prefix and commits its permits with the counter", async () => {
		const f = fixture()
		f.state.series = []
		f.state.peers = [
			{
				scope: "company",
				id: 90,
				documentType: "sales_invoice",
				prefix: "",
				startNo: 1,
				endNo: 100,
			},
		]
		const result = await f.service.saveBranchSeries(input as never, "admin")
		expect(result).toMatchObject({ branchCode: "001", prefix: "BR001-", nextNo: 1 })
		expect(f.state.series[0]!.branchCode).toBe("00001")
		expect(f.committed).toEqual(["insert", "permits"])
	})

	it("preserves stored paper ATP when electronic series settings omit the ATP field", async () => {
		const f = fixture()
		const electronicSettings: Partial<typeof input> = { ...input }
		delete electronicSettings.atpNo
		const result = await f.service.saveBranchSeries(electronicSettings as never, "admin")
		expect(f.state.atpNo).toBe("PAPER-ATP-EXISTING")
		expect(result.atpNo).toBe("PAPER-ATP-EXISTING")
		expect(f.state.ptuNo).toBe("PTU")
		expect(
			f.queries.find(query => query.sql.includes("UPDATE branch_document_series"))!.params[0]
		).toBe(false)
	})

	it.each([
		{ value: " MANUAL-ATP-NEW ", expected: "MANUAL-ATP-NEW" },
		{ value: "", expected: null },
		{ value: null, expected: null },
	])("retains explicit manual ATP updates/clear with $value", async ({ value, expected }) => {
		const f = fixture()
		const result = await f.service.saveBranchSeries({ ...input, atpNo: value } as never, "admin")
		expect(f.state.atpNo).toBe(expected)
		expect(result.atpNo).toBe(expected)
	})

	it("rolls back the counter edit when its permit update fails", async () => {
		const f = fixture()
		f.state.failPermit = true
		await expect(
			f.service.saveBranchSeries({ ...input, nextNo: 10 } as never, "admin")
		).rejects.toThrow("Permit update failed")
		expect(f.state.series[0]!.nextNo).toBe(1)
		expect(f.committed).toEqual([])
	})

	it("permits an exhausted cursor without resetting its identity", async () => {
		const f = fixture()
		f.state.series[0]!.nextNo = 101
		await expect(
			f.service.saveBranchSeries({ ...input, nextNo: 101 } as never, "admin")
		).resolves.toMatchObject({ nextNo: 101, endNo: 100 })
	})

	it("rejects ambiguous active three/five-digit series aliases on save", async () => {
		const f = fixture()
		f.state.series.push({ ...f.state.series[0], id: 9, branchCode: "001" })
		await expect(f.service.saveBranchSeries(input as never, "admin")).rejects.toThrow(
			"ambiguous active series aliases"
		)
		expect(f.committed).toEqual([])
	})

	it("rejects ambiguous branch aliases on save", async () => {
		const f = fixture()
		f.state.branches.push({ id: 9 })
		await expect(f.service.saveBranchSeries(input as never, "admin")).rejects.toThrow(
			"ambiguous branch aliases"
		)
		expect(f.committed).toEqual([])
	})

	it.each(["001", "00001"])(
		"keeps new offline final-number reservation gated for branch %s before any database work",
		async branchCode => {
			const f = fixture()
			await expect(
				f.service.reserveOfflineBlock({ ...reserveInput, branchCode } as never, "admin")
			).rejects.toThrow("Offline final invoice issuance is gated")
			expect(f.queries).toEqual([])
			expect(f.committed).toEqual([])
			expect(f.state.series[0]!.nextNo).toBe(1)
			expect(f.state.blocks).toEqual([])
			expect(f.state.usage).toEqual([])
		}
	)
})

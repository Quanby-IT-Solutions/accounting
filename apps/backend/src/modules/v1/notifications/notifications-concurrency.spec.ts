import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor, requireCurrentActor } from "@/common/security/actor-policy"

import { NotificationsService } from "./notifications.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/realtime/realtime.service", () => ({ RealtimeService: class {} }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	requireCurrentActor: jest.fn(),
	isPlatformAdministrator: () => false,
}))
jest.mock("@repo/contracts", () => ({
	APP_ROLES: ["super_administrator"],
	isAppRole: (value: unknown) => value === "super_administrator",
	toAppRole: (value: unknown) => (value === "super_administrator" ? value : null),
}))

function fixture(options: { failCommit?: boolean } = {}) {
	let rows: any[] | null = null
	let lockQueue = Promise.resolve()
	const locks: string[] = []
	const committedSnapshots: any[][] = []
	const deliveredSnapshots: any[][] = []
	const realtime = {
		emitCollectionUpdated: jest.fn((event: any) => {
			expect(rows?.some(row => row.context.companyId === event.companyId)).toBe(true)
			deliveredSnapshots.push(structuredClone(rows ?? []))
		}),
		emitNotificationCreated: jest.fn(),
	}
	const dialect = new PgDialect()
	const query = (read: () => any[]) => ({
		from: () => ({ where: () => ({ limit: async () => read() }) }),
	})
	const db = {
		select: () => query(() => (rows ? [{ payload: structuredClone(rows) }] : [])),
		transaction: async (work: (tx: any) => Promise<unknown>) => {
			let release: (() => void) | undefined
			let stagedRows: any[] | null = null
			const tx = {
				execute: async (statement: any) => {
					const sql = dialect.sqlToQuery(statement)
					expect(sql.sql).toContain("pg_advisory_xact_lock")
					locks.push(String(sql.params[0]))
					const previous = lockQueue
					lockQueue = new Promise<void>(resolve => {
						release = resolve
					})
					await previous
				},
				select: () =>
					query(() => {
						expect(release).toBeDefined()
						return rows ? [{ payload: structuredClone(rows) }] : []
					}),
				insert: () => ({
					values: (input: any) => ({
						onConflictDoUpdate: async () => {
							stagedRows = structuredClone(input.payload)
						},
					}),
				}),
			}
			try {
				const result = await work(tx)
				if (options.failCommit) throw new Error("commit failed")
				rows = stagedRows
				committedSnapshots.push(structuredClone(rows ?? []))
				return result
			} finally {
				release?.()
			}
		},
	}
	function service() {
		const instance = new NotificationsService(realtime as any)
		Object.defineProperty(instance, "db", { value: db })
		jest.spyOn(instance as any, "ensureStorage").mockResolvedValue(undefined)
		return instance
	}
	return { service, realtime, locks, committedSnapshots, deliveredSnapshots, rows: () => rows }
}

describe("serialized notification storage", () => {
	beforeEach(() => {
		const actor = async (id?: string | null) =>
			({
				id,
				companyId: id?.endsWith("b") ? "company-b" : "company-a",
				role: "super_administrator",
			}) as any
		jest.mocked(requireCompanyActor).mockImplementation(actor)
		jest.mocked(requireCurrentActor).mockImplementation(actor)
	})
	afterEach(() => jest.clearAllMocks())

	it("serializes two company appends even when the storage row is initially absent", async () => {
		const state = fixture()
		const a = state.service(),
			b = state.service()
		const [first, second] = await Promise.all([
			a.publishWorkflow({ title: "A", message: "Company A workflow" }, "actor-a"),
			b.publishWorkflow({ title: "B", message: "Company B workflow" }, "actor-b"),
		])
		expect(new Set(state.rows()?.map(row => row.id))).toEqual(new Set([first.id, second.id]))
		expect(state.locks).toEqual(["system-notifications:items", "system-notifications:items"])
		expect(state.committedSnapshots.map(rows => rows.length)).toEqual([1, 2])
		expect(state.deliveredSnapshots.map(rows => rows.length)).toEqual([1, 2])
		await expect(a.list({}, "actor-a")).resolves.toEqual([first])
		await expect(b.list({}, "actor-b")).resolves.toEqual([second])
	})

	it("preserves concurrent read markers and newly appended notifications", async () => {
		const state = fixture()
		const a = state.service(),
			b = state.service()
		const first = await a.publishWorkflow({ title: "Existing", message: "Review me" }, "actor-a")
		await Promise.all([
			a.markRead({ id: first.id }, "reader-a"),
			b.publishWorkflow({ title: "New", message: "Another workflow" }, "actor-a"),
		])
		expect(state.rows()).toHaveLength(2)
		expect(state.rows()?.find(row => row.id === first.id).readByUserIds).toEqual(["reader-a"])
		const foreign = await b.publishWorkflow({ title: "Foreign", message: "Company B" }, "actor-b")
		await Promise.all([a.markAllRead({}, "reader-a"), b.markAllRead({}, "reader-b")])
		expect(state.rows()?.find(row => row.id === foreign.id).readByUserIds).toEqual(["reader-b"])
		expect(
			state
				.rows()
				?.filter(row => row.context.companyId === "company-a")
				.every(
					row => row.readByUserIds.includes("reader-a") && !row.readByUserIds.includes("reader-b")
				)
		).toBe(true)
	})

	it("does not emit collection or notification events when a transaction fails to commit", async () => {
		const state = fixture({ failCommit: true })
		await expect(
			state.service().publishWorkflow({ title: "Failure", message: "Rollback" }, "actor-a")
		).rejects.toThrow("commit failed")
		expect(state.rows()).toBeNull()
		expect(state.realtime.emitCollectionUpdated).not.toHaveBeenCalled()
		expect(state.realtime.emitNotificationCreated).not.toHaveBeenCalled()
	})
})

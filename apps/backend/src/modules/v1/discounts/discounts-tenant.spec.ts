import { ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import { DiscountsService } from "./discounts.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => {
	const tables: Record<string, any> = {}
	for (const name of [
		"auditLogs",
		"branches",
		"chartOfAccounts",
		"customers",
		"discountConfigurations",
		"glJournalEntries",
		"looseleafSourceDocuments",
		"salesDiscounts",
		"salesInvoiceLines",
		"salesInvoices",
		"taxConfigurations",
		"posTerminals",
		"users",
	]) {
		tables[name] = new Proxy(
			{ table: name },
			{
				get: (target: any, key: string) =>
					key === "table"
						? target.table
						: key === "column"
							? undefined
							: { table: name, column: key },
			}
		)
	}
	return tables
})
jest.mock("drizzle-orm", () => ({
	eq: (left: unknown, right: unknown) => ({ op: "eq", left, right }),
	and: (...conditions: unknown[]) => ({ op: "and", conditions: conditions.filter(Boolean) }),
	isNull: (left: unknown) => ({ op: "isNull", left }),
	inArray: (left: unknown, right: unknown) => ({ op: "in", left, right }),
	desc: (value: unknown) => value,
	sql: (_: unknown, ...values: unknown[]) => ({ op: "coalesce", values }),
}))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: (actor: any) =>
		Boolean(actor.companyId && (actor.isAdmin || actor.role === "accountant")),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
// Execute the service's actual predicates and joins, and roll all tables back on
// failure. Foreign records deliberately share invoice references and account codes.
function database(tables: Record<string, any[]>) {
	const value = (input: any, context: any): any =>
		input?.column
			? context[input.table]?.[input.column]
			: input?.op === "coalesce"
				? input.values
						.map((entry: any) => value(entry, context))
						.find((entry: any) => entry !== null && entry !== undefined)
				: input
	const matches = (condition: any, context: any): boolean =>
		!condition
			? true
			: condition.op === "and"
				? condition.conditions.every((entry: any) => matches(entry, context))
				: condition.op === "isNull"
					? value(condition.left, context) === null || value(condition.left, context) === undefined
					: condition.op === "in"
						? condition.right.includes(value(condition.left, context))
						: value(condition.left, context) !== null &&
							value(condition.left, context) !== undefined &&
							value(condition.right, context) !== null &&
							value(condition.right, context) !== undefined &&
							value(condition.left, context) === value(condition.right, context)
	const project = (selection: any, context: any, table: any) =>
		!selection
			? { ...context[table.table] }
			: Object.fromEntries(
					Object.entries(selection).map(([key, entry]: [string, any]) => [
						key,
						entry.table && !entry.column ? { ...context[entry.table] } : value(entry, context),
					])
				)
	const writes: string[] = []
	const reads: string[] = []
	const db: any = {
		select: (selection?: any) => {
			let table: any,
				condition: any,
				limit = Infinity
			const joins: any[] = []
			const query: any = {
				from: (next: any) => {
					table = next
					reads.push(next.table)
					return query
				},
				where: (next: any) => {
					condition = next
					return query
				},
				innerJoin: (next: any, predicate: any) => {
					joins.push({ table: next, predicate })
					return query
				},
				leftJoin: (next: any, predicate: any) => {
					joins.push({ table: next, predicate, left: true })
					return query
				},
				orderBy: () => query,
				limit: (next: number) => {
					limit = next
					return query
				},
				for: () => query,
				then: (resolve: any, reject: any) =>
					Promise.resolve()
						.then(() => {
							let contexts = (tables[table.table] ?? []).map(row => ({ [table.table]: row }))
							for (const join of joins)
								contexts = contexts.flatMap(context => {
									const candidates = (tables[join.table.table] ?? [])
										.map(row => ({ ...context, [join.table.table]: row }))
										.filter(candidate => matches(join.predicate, candidate))
									return candidates.length ? candidates : join.left ? [context] : []
								})
							return contexts
								.filter(context => matches(condition, context))
								.slice(0, limit)
								.map(context => project(selection, context, table))
						})
						.then(resolve, reject),
			}
			return query
		},
		insert: (table: any) => ({
			values: (values: any) => {
				let result: any[] | undefined
				const execute = () => {
					if (!result) {
						const row = {
							id:
								Math.max(0, ...(tables[table.table] ?? []).map(entry => Number(entry.id) || 0)) + 1,
							discountConfigId: null,
							canonicalJournalEntryId: null,
							reversalOfId: null,
							...values,
						}
						;(tables[table.table] ??= []).push(row)
						writes.push(`insert:${table.table}`)
						result = [{ ...row }]
					}
					return result
				}
				return {
					returning: async () => execute(),
					then: (resolve: any, reject: any) =>
						Promise.resolve().then(execute).then(resolve, reject),
				}
			},
		}),
		update: (table: any) => ({
			set: (values: any) => ({
				where: (condition: any) => {
					let result: any[] | undefined
					const execute = () => {
						if (!result)
							result = (tables[table.table] ?? [])
								.filter(row => matches(condition, { [table.table]: row }))
								.map(row => {
									Object.assign(row, values)
									writes.push(`update:${table.table}`)
									return { ...row }
								})
						return result
					}
					return {
						returning: async () => execute(),
						then: (resolve: any, reject: any) =>
							Promise.resolve().then(execute).then(resolve, reject),
					}
				},
			}),
		}),
		delete: (table: any) => ({
			where: async (condition: any) => {
				const removed = (tables[table.table] ?? []).filter(row =>
					matches(condition, { [table.table]: row })
				)
				tables[table.table] = (tables[table.table] ?? []).filter(row => !removed.includes(row))
				if (removed.length) writes.push(`delete:${table.table}`)
			},
		}),
		transaction: async (operation: any) => {
			const before = structuredClone(tables),
				count = writes.length
			try {
				return await operation(db)
			} catch (error) {
				for (const key of Object.keys(tables)) delete tables[key]
				Object.assign(tables, before)
				writes.length = count
				throw error
			}
		},
	}
	return { db, writes, reads }
}

const newDiscount = {
	salesInvoiceId: 10,
	discountType: "senior_citizen" as const,
	amount: "100",
	beneficiaryIdNo: "SYNTHETIC-ID",
	requestedById: "foreign-admin",
}
function fixture() {
	const actors: Record<string, any> = {
		admin: { id: "admin", companyId: "own", isAdmin: true, role: "company_admin" },
		accountant: { id: "accountant", companyId: "own", isAdmin: false, role: "accountant" },
		viewer: { id: "viewer", companyId: "own", isAdmin: false, role: "staff" },
		legacy: { id: "legacy", companyId: "own", isAdmin: false, role: "super_administrator" },
	}
	const invoice = (id: number, companyId: string, branchId: number) => ({
		id,
		companyId,
		branchId,
		terminalId: null,
		customerId: null,
		grossAmount: "10000.00",
		netAmount: "10000.00",
		outputVatAmount: "0.00",
		amountPaid: "0.00",
		sellerVatRegistrationType: "non_vat",
		status: "draft",
		transactionNo: "SHARED-REFERENCE",
		receiptNo: "SHARED-RECEIPT",
	})
	const discount = (id: number, salesInvoiceId: number, approvedById: string | null = null) => ({
		id,
		salesInvoiceId,
		discountType: "senior_citizen",
		amount: "1500.00",
		rate: "0.1500",
		vatImpactAmount: "0.00",
		discountConfigId: null,
		approvedById,
		beneficiaryName: null,
		beneficiaryIdNo: "SYNTHETIC-ID",
		referenceNo: "",
		beneficiaryEvidence: null,
		discountBasis: null,
		notes: null,
		reversalOfId: null,
		canonicalJournalEntryId: null,
		createdAt: new Date("2026-01-01"),
	})
	const tables: Record<string, any[]> = {
		users: Object.values(actors).map(actor => ({
			...actor,
			isSuspended: false,
			lockedAt: null,
			mustChangePassword: false,
			branchId: actor.id === "accountant" ? 1 : null,
		})),
		branches: [
			{ id: 1, companyId: "own" },
			{ id: 2, companyId: "own" },
			{ id: 3, companyId: "foreign" },
		],
		posTerminals: [
			{ id: 1, companyId: "own", branchId: 1 },
			{ id: 2, companyId: "foreign", branchId: 3 },
			{ id: 3, companyId: "own", branchId: 2 },
		],
		customers: [
			{ id: 1, companyId: "own", name: "Own customer" },
			{ id: 2, companyId: "foreign", name: "Foreign customer" },
		],
		salesInvoices: [invoice(10, "own", 1), invoice(20, "foreign", 3), invoice(30, "own", 2)],
		salesInvoiceLines: [10, 20, 30].map(id => ({
			id,
			salesInvoiceId: id,
			grossAmount: "10000.00",
			discountAmount: "0",
			netAmount: "10000.00",
			outputVatAmount: "0",
			taxType: "non_vat",
			taxConfigId: null,
		})),
		salesDiscounts: [
			discount(1, 10),
			discount(2, 20),
			discount(3, 30),
			discount(4, 10, "admin"),
			discount(5, 20, "foreign-admin"),
		],
		discountConfigurations: [
			{ id: 1, companyId: "own", discountType: "senior_citizen", rate: "0.2", isActive: true },
			{ id: 2, companyId: "foreign", discountType: "senior_citizen", rate: "0.2", isActive: true },
			{ id: 3, companyId: "own", discountType: "pwd", rate: "0.2", isActive: true },
			{ id: 4, companyId: "own", discountType: "senior_citizen", rate: "0.2", isActive: false },
		],
		chartOfAccounts: ["own", "foreign"].flatMap((companyId, index) =>
			["4030", "1100"].map((accountCode, offset) => ({
				id: index * 10 + offset + 1,
				companyId,
				accountCode,
				isActive: true,
				isPostingAccount: true,
			}))
		),
		looseleafSourceDocuments: [10, 20].map((id, index) => ({
			id,
			companyId: index ? "foreign" : "own",
			journalKind: "sales_book",
			sourceModule: "sales-invoice",
			sourceRecordId: String(id),
			partyName: index ? "Foreign book" : "Own book",
			invoiceNo: "SHARED-RECEIPT",
			taxTreatment: "non_vat",
			vatRate: "0",
		})),
		glJournalEntries: [],
		taxConfigurations: [],
		auditLogs: [],
	}
	const { db, writes, reads } = database(tables)
	jest.mocked(createDBClient).mockReturnValue(db)
	jest.mocked(requireCompanyActor).mockImplementation(async id => {
		if (id === "suspended") throw new UnauthorizedException("This account is unavailable")
		if (!actors[id!]) throw new ForbiddenException("A company assignment is required")
		return actors[id!]
	})
	jest.mocked(assertActionPageAccess).mockReset()
	jest.mocked(assertActionPageAccess).mockResolvedValue(undefined)
	const canonical = {
		postWithinTransaction: jest.fn(async (_: any, input: any) => {
			const id = 100 + tables.glJournalEntries!.length
			tables.glJournalEntries!.push({ id, status: "Posted", ...input })
			return { journalEntryId: id }
		}),
	}
	const archive = { captureInvoice: jest.fn(async () => undefined) }
	const service = new DiscountsService(canonical as any, archive as any)
	return { service, tables, writes, reads, actors, canonical, archive }
}

describe("Discounts tenant ownership", () => {
	it.each(["senior_citizen", "pwd", "national_athlete_coach", "solo_parent"] as const)(
		"routes new %s creation, edits and approval through verified invoice lines without side effects",
		async discountType => {
			for (const action of ["create", "update", "approve"] as const) {
				const { service, tables, writes, canonical, archive } = fixture()
				Object.assign(tables.salesInvoices![0], {
					grossAmount: "1120.00",
					netAmount: "1120.00",
					outputVatAmount: "120.00",
					sellerVatRegistrationType: "vat",
				})
				tables.salesDiscounts!.find(row => row.id === 1)!.discountType = discountType
				const before = structuredClone(tables)
				const operation =
					action === "create"
						? service.create({ ...newDiscount, discountType }, "admin")
						: action === "update"
							? service.update({ id: 1, amount: "112.00" }, "admin")
							: service.approve({ id: 1 }, "admin")
				await expect(operation).rejects.toThrow(
					"Use Sales Invoice to apply a verified per-item statutory benefit"
				)
				expect(tables).toEqual(before)
				expect(writes).toEqual([])
				expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
				expect(archive.captureInvoice).not.toHaveBeenCalled()
			}
		}
	)
	it.each(["create", "update", "approve"] as const)(
		"prevents invoice-wide %s from stacking onto a saved per-item benefit",
		async action => {
			const { service, tables, writes, canonical, archive } = fixture()
			Object.assign(
				tables.salesInvoices!.find(row => row.id === 10),
				{
					status: "draft",
					statutoryDiscountBreakdown: [{ policyCode: "sc_pwd_20", policyVersion: "2026-11-28" }],
				}
			)
			const before = structuredClone(tables)
			const operation =
				action === "create"
					? service.create(
							{
								salesInvoiceId: 10,
								discountType: "pwd",
								beneficiaryIdNo: "SYNTHETIC-ID",
								amount: "10.00",
							},
							"admin"
						)
					: action === "update"
						? service.update({ id: 1, amount: "10.00" }, "admin")
						: service.approve({ id: 1 }, "admin")
			await expect(operation).rejects.toThrow("stacking an invoice-wide discount")
			expect(tables).toEqual(before)
			expect(writes).toEqual([])
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
			expect(archive.captureInvoice).not.toHaveBeenCalled()
		}
	)

	it("lists only invoice-owned company records, with branch filtering and scoped search filters", async () => {
		const { service } = fixture()
		expect((await service.list({}, "admin")).map(row => row.id)).toEqual([1, 3, 4])
		expect((await service.list({}, "accountant")).map(row => row.id)).toEqual([1, 4])
		expect(await service.list({ salesInvoiceId: 20 }, "admin")).toEqual([])
		expect(await service.list({ search: "foreign" }, "admin")).toEqual([])
	})

	it.each(["get", "update", "approve", "reject", "reverse"] as const)(
		"denies foreign %s without any side effect",
		async method => {
			const { service, tables, writes, canonical, archive } = fixture()
			const before = structuredClone(tables)
			const id = method === "reverse" ? 5 : 2
			await expect(
				method === "get"
					? service.get(id, "admin")
					: (service[method] as any)(
							{
								id,
								notes: "spoofed",
								approvedById: "foreign-admin",
								rejectedById: "foreign-admin",
								reversedById: "foreign-admin",
							},
							"admin"
						)
			).rejects.toBeInstanceOf(NotFoundException)
			expect(tables).toEqual(before)
			expect(writes).toEqual([])
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
			expect(archive.captureInvoice).not.toHaveBeenCalled()
		}
	)

	it("denies create against another company invoice without even an audit row", async () => {
		const { service, tables, writes } = fixture(),
			before = structuredClone(tables)
		await expect(
			service.create({ ...newDiscount, salesInvoiceId: 20 }, "admin")
		).rejects.toBeInstanceOf(NotFoundException)
		expect(tables).toEqual(before)
		expect(writes).toEqual([])
	})

	it.each(["get", "create", "update", "approve", "reject", "reverse"] as const)(
		"enforces an accountant branch on %s",
		async method => {
			const { service, tables, writes } = fixture()
			tables.salesDiscounts!.find(row => row.id === 3)!.approvedById =
				method === "reverse" ? "admin" : null
			const before = structuredClone(tables)
			await expect(
				method === "get"
					? service.get(3, "accountant")
					: method === "create"
						? service.create({ ...newDiscount, salesInvoiceId: 30 }, "accountant")
						: (service[method] as any)({ id: 3 }, "accountant")
			).rejects.toBeInstanceOf(NotFoundException)
			expect(tables).toEqual(before)
			expect(writes).toEqual([])
		}
	)

	it.each([2, 3, 4])(
		"rejects foreign, wrong-type, or inactive config %s before writes",
		async discountConfigId => {
			const { service, tables, writes } = fixture(),
				before = structuredClone(tables)
			await expect(
				service.create({ ...newDiscount, discountConfigId }, "admin")
			).rejects.toBeInstanceOf(NotFoundException)
			expect(tables).toEqual(before)
			expect(writes).toEqual([])
		}
	)

	it.each(["viewer", "legacy", "missing", "suspended"])(
		"denies mutations for unavailable or non-writing actor %s",
		async actorId => {
			const { service, writes } = fixture()
			await expect(service.create(newDiscount, actorId)).rejects.toThrow()
			expect(writes).toEqual([])
		}
	)

	it.each(["list", "get"] as const)(
		"denies ungranted %s before querying beneficiary or invoice records",
		async method => {
			const { service, reads, writes } = fixture()
			jest
				.mocked(assertActionPageAccess)
				.mockRejectedValueOnce(new ForbiddenException("Page denied"))
			await expect(
				method === "list" ? service.list({}, "admin") : service.get(1, "admin")
			).rejects.toThrow("Page denied")
			expect(reads).toEqual(["users"])
			expect(writes).toEqual([])
		}
	)

	it("checks fresh assignment and page permission, even on direct service calls", async () => {
		const { service, tables, writes } = fixture()
		jest.mocked(assertActionPageAccess).mockRejectedValueOnce(new ForbiddenException("Page denied"))
		await expect(service.create(newDiscount, "admin")).rejects.toThrow("Page denied")
		tables.users!.find(row => row.id === "accountant")!.branchId = 3
		await expect(service.list({}, "accountant")).rejects.toThrow("Branch workspace assignment")
		tables.users!.find(row => row.id === "admin")!.companyId = "foreign"
		await expect(service.get(1, "admin")).rejects.toThrow("Company workspace assignment")
		expect(writes).toEqual([])
	})

	it.each(["company", "branch", "role", "suspended"])(
		"rechecks %s assignment inside the write transaction",
		async change => {
			const { service, tables, writes, canonical, archive } = fixture()
			const db = (service as any).db
			const transaction = db.transaction.bind(db)
			db.transaction = async (operation: any) => {
				const assignment = tables.users!.find(row => row.id === "accountant")!
				if (change === "company") assignment.companyId = "foreign"
				if (change === "branch") assignment.branchId = 2
				if (change === "role") assignment.role = "staff"
				if (change === "suspended") assignment.isSuspended = true
				return transaction(operation)
			}
			await expect(service.create(newDiscount, "accountant")).rejects.toThrow()
			expect(writes).toEqual([])
			expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
			expect(archive.captureInvoice).not.toHaveBeenCalled()
		}
	)

	it.each([
		{ customerId: 2 },
		{ branchId: 3 },
		{ terminalId: 2 },
		{ terminalId: 3 },
		{ branchId: null, terminalId: 1 },
	])("denies malformed cross-company invoice relations %j on read and create", async invalid => {
		const { service, tables, writes } = fixture()
		Object.assign(tables.salesInvoices![0]!, invalid)
		await expect(service.get(1, "admin")).rejects.toBeInstanceOf(NotFoundException)
		await expect(service.create(newDiscount, "admin")).rejects.toBeInstanceOf(NotFoundException)
		expect(writes).toEqual([])
	})

	it("reads, rejects and reverses historical records with actual actor authorship", async () => {
		const { service, tables, archive } = fixture()
		expect(await service.get(4, "accountant")).toMatchObject({
			amount: "1500.00",
			approvedById: "admin",
		})
		const reversed = await service.reverse({ id: 4, reversedById: "foreign-admin" }, "accountant")
		expect(reversed).toMatchObject({
			approvedById: "accountant",
			amount: "-1500.00",
			vatImpactAmount: "0.00",
		})
		expect((await service.reverse({ id: 4 }, "accountant")).id).toBe(reversed.id)
		await service.reject({ id: 1, rejectedById: "foreign-admin" }, "accountant")
		expect(tables.salesDiscounts!.some(row => row.id === 1)).toBe(false)
		expect(
			tables.auditLogs!.every(
				row => row.companyId === "own" && row.branchId === 1 && row.userId === "accountant"
			)
		).toBe(true)
		expect(archive.captureInvoice).toHaveBeenCalledWith(
			expect.anything(),
			10,
			"discount_reversed",
			"accountant"
		)
	})

	it("reverses a historical NON-VAT discount using only own accounts, books and authenticated author", async () => {
		const { service, tables, canonical } = fixture()
		tables.salesInvoices![0]!.status = "posted"
		tables.salesDiscounts!.find(row => row.id === 4)!.canonicalJournalEntryId = 80
		tables.glJournalEntries!.push({
			id: 80,
			companyId: "own",
			branchId: 1,
			sourceModule: "discounts",
			sourceDocumentId: "4",
			sourceDocumentType: "sales_discount",
			status: "Posted",
		})
		const saved = await service.reverse({ id: 4, reversedById: "foreign-admin" }, "admin")
		expect(saved).toMatchObject({
			approvedById: "admin",
			amount: "-1500.00",
			vatImpactAmount: "0.00",
		})
		expect(canonical.postWithinTransaction).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({
				companyId: "own",
				branchId: 1,
				postedById: "admin",
				reversesJournalEntryId: 80,
				sourceDocumentId: String(saved.id),
				lines: expect.arrayContaining([
					expect.objectContaining({ primaryAccountId: 1 }),
					expect.objectContaining({ primaryAccountId: 2 }),
				]),
			})
		)
		expect(tables.looseleafSourceDocuments!.at(-1)).toMatchObject({
			companyId: "own",
			partyName: "Own book",
			sourceModule: "discounts",
			createdById: "admin",
		})
		expect(tables.salesInvoices![1]!.netAmount).toBe("10000.00")
	})

	it.each([
		{ companyId: "foreign", sourceModule: "discounts", sourceDocumentId: "4" },
		{ companyId: "own", sourceModule: "refunds", sourceDocumentId: "4" },
		{ companyId: "own", sourceModule: "discounts", sourceDocumentId: "999" },
	])("cannot reverse a journal outside the owned discount identity %j", async journal => {
		const { service, tables, writes, canonical, archive } = fixture()
		tables.salesDiscounts!.find(row => row.id === 4)!.canonicalJournalEntryId = 80
		tables.glJournalEntries!.push({
			id: 80,
			branchId: 1,
			sourceDocumentType: "sales_discount",
			status: "Posted",
			...journal,
		})
		const before = structuredClone(tables)
		await expect(service.reverse({ id: 4 }, "admin")).rejects.toBeInstanceOf(NotFoundException)
		expect(tables).toEqual(before)
		expect(writes).toEqual([])
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
		expect(archive.captureInvoice).not.toHaveBeenCalled()
	})

	it("cannot substitute another company's matching posting accounts", async () => {
		const { service, tables, writes, canonical } = fixture()
		tables.salesInvoices![0]!.status = "posted"
		tables.chartOfAccounts = tables.chartOfAccounts!.filter(row => row.companyId === "foreign")
		const before = structuredClone(tables)
		await expect(service.reverse({ id: 4 }, "admin")).rejects.toThrow("active account")
		expect(tables).toEqual(before)
		expect(writes).toEqual([])
		expect(canonical.postWithinTransaction).not.toHaveBeenCalled()
	})

	it.each(["get", "approve", "update", "reject", "reverse"] as const)(
		"rejects a legacy foreign configuration on %s",
		async method => {
			const { service, tables, writes } = fixture()
			const row = tables.salesDiscounts!.find(entry => entry.id === (method === "reverse" ? 4 : 1))!
			row.discountConfigId = 2
			const before = structuredClone(tables)
			await expect(
				method === "get"
					? service.get(row.id, "admin")
					: (service[method] as any)({ id: row.id }, "admin")
			).rejects.toBeInstanceOf(NotFoundException)
			expect(tables).toEqual(before)
			expect(writes).toEqual([])
		}
	)

	it("rolls back historical reversal when a line points at a foreign-company tax configuration", async () => {
		const { service, tables, writes } = fixture()
		tables.salesInvoiceLines![0]!.taxConfigId = 99
		tables.taxConfigurations!.push({ id: 99, companyId: "foreign", taxType: "vatable" })
		const before = structuredClone(tables)
		await expect(service.reverse({ id: 4 }, "admin")).rejects.toThrow("Invoice tax configuration")
		expect(tables).toEqual(before)
		expect(writes).toEqual([])
	})

	it.each(["cancelled", "voided"])("denies financial adjustments on %s invoices", async status => {
		const { service, tables, writes } = fixture()
		tables.salesInvoices![0]!.status = status
		await expect(service.create(newDiscount, "admin")).rejects.toThrow("cannot be adjusted")
		await expect(service.approve({ id: 1 }, "admin")).rejects.toThrow("cannot be adjusted")
		await expect(service.reverse({ id: 4 }, "admin")).rejects.toThrow("cannot be adjusted")
		expect(writes).toEqual([])
	})

	it("rolls back all owned financial changes if the document archive fails", async () => {
		const { service, tables, writes, archive } = fixture()
		tables.salesInvoices![0]!.status = "posted"
		const before = structuredClone(tables)
		archive.captureInvoice.mockRejectedValueOnce(new Error("Archive unavailable"))
		await expect(service.reverse({ id: 4 }, "admin")).rejects.toThrow("Archive unavailable")
		expect(tables).toEqual(before)
		expect(writes).toEqual([])
	})
})

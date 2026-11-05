import { PgDialect } from "drizzle-orm/pg-core"

import {
	createPreservationRepository,
	CURRENT_RECORD_EVENT,
	parsePreservationArguments,
	PreservationError,
	preserveCurrentInvoices,
	type PreservationOptions,
	type PreservationRepository,
} from "./preserve-current-invoices"

const preview = (): PreservationOptions =>
	parsePreservationArguments(["--expected-database", "test_records"])
const apply = (): PreservationOptions =>
	parsePreservationArguments([
		"--expected-database",
		"test_records",
		"--company-id",
		"company-a",
		"--apply",
		"--actor-id",
		"operator:recovery",
	])

function fixture() {
	const repository = {
		databaseName: jest.fn(async () => "test_records"),
		compatibleSchema: jest.fn(async (): Promise<boolean> => true),
		inventory: jest.fn(async (_scope: { companyId?: string }) => ({
			invoices: 3,
			alreadyArchived: 1,
			eligible: 2,
		})),
		candidates: jest.fn(
			async (_scope: { companyId?: string }, _afterId: number) =>
				[] as { id: number; companyId: string }[]
		),
		preserve: jest.fn(
			async (
				_invoice: { id: number; companyId: string },
				_actorId: string
			): Promise<"queued" | "skipped"> => "queued"
		),
	} satisfies PreservationRepository
	return repository
}

describe("explicit current invoice preservation", () => {
	it("defaults to a read-only aggregate preview without scanning or capturing documents", async () => {
		const repository = fixture()
		await expect(preserveCurrentInvoices(preview(), repository)).resolves.toEqual({
			mode: "preview",
			invoices: 3,
			alreadyArchived: 1,
			eligible: 2,
			queued: 0,
			skipped: 0,
		})
		expect(repository.candidates).not.toHaveBeenCalled()
		expect(repository.preserve).not.toHaveBeenCalled()
	})

	it.each(
		[
			[],
			["--expected-database", "test_records", "--apply", "--actor-id", "operator"],
			["--expected-database", "test_records", "--apply", "--all-companies"],
			["--expected-database", "test_records", "--company-id", "a", "--all-companies"],
			["--expected-database", "test_records", "--apply", "--apply"],
			["--expected-database", "test_records", "--company-id", "bad\ncompany"],
			["--expected-database", "test_records", "--company-id", "--apply"],
		].map(args => ({ args }))
	)("rejects incomplete or ambiguous target/scope/provenance arguments $args", ({ args }) => {
		expect(() => parsePreservationArguments(args)).toThrow(PreservationError)
	})

	it("requires an explicit all-company decision for a multi-company apply", () => {
		expect(
			parsePreservationArguments([
				"--expected-database",
				"test_records",
				"--apply",
				"--all-companies",
				"--actor-id",
				"operator",
			])
		).toMatchObject({ apply: true, allCompanies: true, actorId: "operator" })
	})

	it("refuses the wrong database before inspecting data or schema", async () => {
		const repository = fixture()
		repository.databaseName.mockResolvedValue("other_records")
		await expect(preserveCurrentInvoices(apply(), repository)).rejects.toMatchObject({
			code: "PRESERVATION_UNEXPECTED_DATABASE",
		})
		expect(repository.compatibleSchema).not.toHaveBeenCalled()
		expect(repository.inventory).not.toHaveBeenCalled()
		expect(repository.preserve).not.toHaveBeenCalled()
	})

	it("does not install a missing archive schema or continue into source data", async () => {
		const repository = fixture()
		repository.compatibleSchema.mockResolvedValue(false)
		await expect(preserveCurrentInvoices(apply(), repository)).rejects.toMatchObject({
			code: "PRESERVATION_ARCHIVE_SCHEMA_REQUIRED",
		})
		expect(repository.inventory).not.toHaveBeenCalled()
		expect(repository.preserve).not.toHaveBeenCalled()
	})

	it("is idempotent, scopes candidates, and skips invoices with an existing archive", async () => {
		const archived = new Set([1])
		const invoices = [
			{ id: 1, companyId: "company-a" },
			{ id: 2, companyId: "company-a" },
			{ id: 3, companyId: "company-b" },
		]
		const repository = fixture()
		repository.inventory.mockImplementation(async () => ({
			invoices: 2,
			alreadyArchived: archived.size,
			eligible: 2 - archived.size,
		}))
		repository.candidates.mockImplementation(async (scope, afterId) =>
			invoices.filter(
				invoice =>
					invoice.companyId === scope.companyId && invoice.id > afterId && !archived.has(invoice.id)
			)
		)
		repository.preserve.mockImplementation(async invoice => {
			archived.add(invoice.id)
			return "queued"
		})
		await expect(preserveCurrentInvoices(apply(), repository)).resolves.toMatchObject({
			queued: 1,
			alreadyArchived: 1,
		})
		await expect(preserveCurrentInvoices(apply(), repository)).resolves.toMatchObject({
			queued: 0,
			eligible: 0,
		})
		expect(repository.preserve).toHaveBeenCalledTimes(1)
		expect(repository.preserve).toHaveBeenCalledWith(invoices[1], "operator:recovery")
		expect(archived.has(3)).toBe(false)
	})

	it("refuses an out-of-scope candidate without invoking capture", async () => {
		const repository = fixture()
		repository.candidates.mockResolvedValueOnce([{ id: 1, companyId: "company-b" }])
		await expect(preserveCurrentInvoices(apply(), repository)).rejects.toMatchObject({
			code: "PRESERVATION_APPLY_STOPPED",
			progress: { queued: 0, skipped: 0 },
		})
		expect(repository.preserve).not.toHaveBeenCalled()
	})
})

describe("current invoice preservation transaction", () => {
	const dialect = new PgDialect()
	function transactionalFixture(existing = false) {
		const documents: unknown[] = []
		const statements: string[] = []
		const tx = {
			execute: jest.fn(async (query: any) => {
				const command = dialect.sqlToQuery(query).sql
				statements.push(command)
				if (command.includes("FOR UPDATE")) return { rows: [{ id: 5 }] }
				if (command.includes("FROM public.transaction_documents"))
					return { rows: existing ? [{ id: "original" }] : [] }
				return { rows: [] }
			}),
		}
		const db = {
			transaction: jest.fn(async (operation: (client: typeof tx) => Promise<unknown>) => {
				const before = [...documents]
				try {
					return await operation(tx)
				} catch (error) {
					documents.splice(0, documents.length, ...before)
					throw error
				}
			}),
		}
		const capture = jest.fn(async (_tx: unknown, id: number, event: string, actor?: string) => {
			documents.push({ id, event, actor })
			return "new-document"
		})
		const repository = createPreservationRepository(db as any, capture, async () => true)
		return { documents, statements, tx, db, capture, repository }
	}

	it("locks the source and rechecks archive presence before capturing a current snapshot", async () => {
		const f = transactionalFixture()
		await expect(
			f.repository.preserve({ id: 5, companyId: "company-a" }, "operator")
		).resolves.toBe("queued")
		expect(f.statements[2]).toContain("FOR UPDATE")
		expect(f.statements[3]).toContain("FROM public.transaction_documents")
		expect(f.capture).toHaveBeenCalledWith(f.tx, 5, CURRENT_RECORD_EVENT, "operator")
		expect(f.documents).toHaveLength(1)
		expect(f.statements.every(query => !/UPDATE\s+public\.sales_|DELETE\s+FROM/i.test(query))).toBe(
			true
		)
	})

	it("skips an archive discovered after candidate selection, including concurrent runs", async () => {
		const f = transactionalFixture(true)
		await expect(
			f.repository.preserve({ id: 5, companyId: "company-a" }, "operator")
		).resolves.toBe("skipped")
		expect(f.capture).not.toHaveBeenCalled()
		expect(f.documents).toEqual([])
	})

	it("rolls back a failed capture and reports partial progress without raw database errors", async () => {
		const f = transactionalFixture()
		f.capture.mockImplementation(async () => {
			f.documents.push({ partial: true })
			throw new Error("private SQL details")
		})
		const repository = fixture()
		repository.candidates.mockResolvedValueOnce([{ id: 5, companyId: "company-a" }])
		repository.preserve.mockImplementation(f.repository.preserve)
		await expect(preserveCurrentInvoices(apply(), repository)).rejects.toMatchObject({
			message: "PRESERVATION_APPLY_STOPPED",
			progress: { queued: 0, skipped: 0 },
		})
		expect(f.documents).toEqual([])
	})
})

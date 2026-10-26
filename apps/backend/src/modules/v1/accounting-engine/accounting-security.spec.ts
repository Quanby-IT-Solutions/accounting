import { journalBatchAuditEvents, journalBatches, journalBatchLines } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { AccountingEngineService } from "./accounting-engine.service"
import { CanonicalPostingService } from "./canonical-posting.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))

const admin = { id: "admin-a", companyId: "company-a", isAdmin: true }
const lines = [
	{ accountCode: "1100", debit: "100.00", credit: "0.00" },
	{ accountCode: "4000", debit: "0.00", credit: "100.00" },
]
const batch = {
	id: 7,
	batchNo: "JB-7",
	companyId: "company-a",
	sourceModule: "manual",
	sourceDocumentType: "manual-journal",
	sourceRecordId: "server-identity",
	status: "reviewed",
	generatedById: "author-a",
	description: "Manual correction",
	entryDate: new Date("2026-10-22T00:00:00Z"),
	totalDebit: "100.00",
	totalCredit: "100.00",
	journalEntryId: null,
}

function transaction(rows: Map<unknown, unknown[]>) {
	return {
		select: jest.fn(() => {
			let table: unknown
			const q: any = {
				from: (value: unknown) => {
					table = value
					return q
				},
				where: () => q,
				orderBy: () => q,
				limit: () => q,
				for: () => q,
				then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
					Promise.resolve(rows.get(table) ?? []).then(resolve, reject),
			}
			return q
		}),
	}
}

beforeEach(() => {
	jest.mocked(requireCompanyActor).mockResolvedValue(admin as never)
})

describe("journal source and review authorization", () => {
	it.each(["sales-invoice", "payments", "accounts-payable", "unknown-module"])(
		"rejects caller claims to %s even with an approved status",
		async sourceModule => {
			const service = new AccountingEngineService({} as never)
			await expect(
				service.generateBatch(
					{
						sourceModule,
						companyId: "company-a",
						sourceRecordId: "foreign-id",
						sourceStatus: "approved",
						description: "Forged source",
						lines,
					} as never,
					admin.id,
					"super_administrator"
				)
			).rejects.toThrow("source document module")
		}
	)

	it("does not let a forged super-administrator role grant manual permission", async () => {
		jest.mocked(requireCompanyActor).mockResolvedValue({ ...admin, isAdmin: false } as never)
		const service = new AccountingEngineService({} as never)
		await expect(
			service.generateBatch(
				{ sourceModule: "manual", lines } as never,
				admin.id,
				"super_administrator"
			)
		).rejects.toThrow("Company accounting access")
	})

	it.each(["queued", "exception"])("cannot post an unreviewed %s batch", async status => {
		const canonical = { post: jest.fn() }
		const service = new AccountingEngineService(canonical as never) as any
		service.getBatchRowForActor = jest.fn(async () => ({ ...batch, status }))
		await expect(service.postBatch({ id: batch.id }, admin.id)).rejects.toThrow(
			"independent review"
		)
		expect(canonical.post).not.toHaveBeenCalled()
	})

	it("retry cannot turn an old unapproved source proposal into a postable manual batch", async () => {
		const service = new AccountingEngineService({} as never) as any
		service.getBatchRowForActor = jest.fn(async () => ({
			...batch,
			sourceModule: "sales-invoice",
			status: "exception",
		}))
		await expect(
			service.retryBatch({ id: batch.id, reason: "retry", lines }, admin.id)
		).rejects.toThrow("source document module")
	})

	it("rejects a generator reviewing their own batch inside the locked transaction", async () => {
		const service = new AccountingEngineService({} as never) as any
		const tx = transaction(
			new Map([[journalBatches, [{ ...batch, status: "queued", generatedById: admin.id }]]])
		)
		service.db = { transaction: (work: (tx: unknown) => unknown) => work(tx) }
		await expect(
			service.setBatchStatus({ id: batch.id, status: "reviewed" }, admin.id)
		).rejects.toThrow("different company reviewer")
	})

	it.each([
		[{ ...batch, status: "queued" }, "reviewer-a", lines, "no longer reviewed"],
		[batch, batch.generatedById, lines, "independent review"],
		[batch, "reviewer-a", [lines[1], lines[0]], "batch changed"],
	])(
		"rechecks persisted review and exact lines under the posting transaction lock",
		async (storedBatch, reviewerId, suppliedLines, error) => {
			const service = new CanonicalPostingService() as any
			const tx = transaction(
				new Map<unknown, unknown[]>([
					[journalBatches, [storedBatch]],
					[journalBatchAuditEvents, [{ actorId: reviewerId }]],
					[journalBatchLines, lines.map((line, index) => ({ ...line, lineNo: index + 1 }))],
				])
			)
			await expect(
				service.assertReviewedManualBatch(tx, {
					...batch,
					reviewedManualBatchId: batch.id,
					postedById: admin.id,
					sourceDocumentId: batch.sourceRecordId,
					lines: suppliedLines,
				})
			).rejects.toThrow(error as string)
		}
	)

	it.each(["super_administrator", "accountant"])(
		"accepts an unchanged independently reviewed manual batch for %s",
		async role => {
			jest
				.mocked(requireCompanyActor)
				.mockResolvedValue({ ...admin, role, isAdmin: role === "super_administrator" } as never)
			const service = new CanonicalPostingService() as any
			const tx = transaction(
				new Map<unknown, unknown[]>([
					[journalBatches, [batch]],
					[journalBatchAuditEvents, [{ actorId: "reviewer-a" }]],
					[journalBatchLines, lines.map((line, index) => ({ ...line, lineNo: index + 1 }))],
				])
			)
			await expect(
				service.assertReviewedManualBatch(tx, {
					...batch,
					reviewedManualBatchId: batch.id,
					postedById: admin.id,
					sourceDocumentId: batch.sourceRecordId,
					lines,
				})
			).resolves.toBeUndefined()
		}
	)
})

import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { OfflineService, OfflineWorkspaceMismatch } from "./offline"
import {
	OfflineAuditUserMismatch,
	parseOfflineDraftAuditBatch,
	recordOfflineDraftAuditEvents,
} from "./offline-audit-events"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("@/common/security/workspace-context", () => ({
	getWorkspaceActor: jest.fn(() => ({ name: "Staff One", role: "cashier" })),
}))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("../sales-invoice-official-receipt/sales-invoice-official-receipt.service", () => ({
	SalesInvoiceOfficialReceiptService: class {},
}))
jest.mock("./offline-receipts", () => ({ findOfflineReceipt: jest.fn() }))

const operationUuid = "b8d1b910-ccf7-41cd-926f-52a376388e11"
const createdAt = "2026-12-15T01:02:03.456Z"
const offlineReference = formatOfflineInvoiceReference(createdAt, operationUuid)

function event(overrides: Record<string, unknown> = {}) {
	return {
		eventId: "0f6d2f0c-3a1b-4c5d-8e9f-0a1b2c3d4e5f",
		operationUuid,
		offlineReference,
		branchId: 3,
		event: "created",
		userId: "user",
		occurredAt: createdAt,
		...overrides,
	}
}

/** A transaction that keeps inserted audit rows, looked up by event ID. */
function fakeDb() {
	const rows: Array<Record<string, any>> = []
	const executed: unknown[] = []
	let lookingFor: string | undefined
	const tx = {
		execute: jest.fn(async (query: unknown) => executed.push(query)),
		select: jest.fn(() => ({
			from: () => ({
				where: () => ({
					limit: async () =>
						rows
							.filter(row => row.newValues?.eventId === lookingFor)
							.map(row => ({ entityId: row.entityId, newValues: row.newValues })),
				}),
			}),
		})),
		insert: jest.fn(() => ({
			values: (values: Record<string, unknown>) => {
				rows.push(values)
				return Promise.resolve()
			},
		})),
	}
	const db = {
		transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) => work(tx)),
	}
	return {
		db,
		rows,
		executed,
		/** The next lookup's event ID (the fake ignores the SQL condition). */
		expect(eventId: string) {
			lookingFor = eventId
		},
	}
}

describe("RON-339 offline draft audit events", () => {
	beforeEach(() => {
		jest.mocked(requireCompanyBranchScope).mockReset()
		jest
			.mocked(requireCompanyBranchScope)
			.mockResolvedValue({ companyId: "company", branchId: 3, actor: { id: "user" } } as never)
	})

	describe("the request", () => {
		it("accepts the reference, branch, event and device time only", () => {
			const parsed = parseOfflineDraftAuditBatch({ companyId: "company", events: [event()] })
			expect(parsed.events[0]).toMatchObject({ event: "created", branchId: 3 })
		})

		it.each([
			["a buyer TIN", { tin: "123-456-789-000" }],
			["an amount", { total: "112.00" }],
			["a beneficiary ID", { beneficiaryIdNo: "SC-1" }],
			["an unknown event", { event: "posted" }],
			["a local (non-UTC) device time", { occurredAt: "2026-12-15T09:02:03" }],
			["a reference that is not an OFF reference", { offlineReference: "000123" }],
		])("refuses an event carrying %s", (_label, overrides) => {
			expect(() =>
				parseOfflineDraftAuditBatch({ companyId: "company", events: [event(overrides)] })
			).toThrow(BadRequestException)
		})

		it("refuses the same event twice in one request and an empty batch", () => {
			expect(() =>
				parseOfflineDraftAuditBatch({ companyId: "company", events: [event(), event()] })
			).toThrow("sent twice")
			expect(() => parseOfflineDraftAuditBatch({ companyId: "company", events: [] })).toThrow(
				BadRequestException
			)
		})
	})

	describe("writing", () => {
		it("writes one masked audit row per event: server time as created_at, device time beside it", async () => {
			const fake = fakeDb()
			fake.expect(event().eventId)
			const result = await recordOfflineDraftAuditEvents(fake.db as never, {
				actorId: "user",
				companyId: "company",
				events: parseOfflineDraftAuditBatch({ companyId: "company", events: [event()] }).events,
			})
			expect(result).toEqual({ events: [{ eventId: event().eventId, status: "recorded" }] })
			expect(fake.rows).toHaveLength(1)
			const row = fake.rows[0]!
			expect(row).toMatchObject({
				companyId: "company",
				branchId: 3,
				userId: "user",
				userName: "Staff One",
				action: "create",
				module: "sales-invoice",
				entityName: "Offline draft",
				entityId: operationUuid,
			})
			expect(row.createdAt).toBeInstanceOf(Date)
			expect(row.newValues).toMatchObject({
				eventId: event().eventId,
				event: "created",
				offlineReference,
				referenceNo: offlineReference,
				deviceTime: createdAt,
				timeSource: "offline_device",
			})
			expect(row.activity).toContain("(device time)")
			// The lock serialises concurrent resends of the same event.
			expect(fake.executed).toHaveLength(1)
		})

		it.each([
			["edited", "update"],
			["printed", "export"],
			["removed", "delete"],
		])("maps %s to the audit action %s", async (kind, action) => {
			const fake = fakeDb()
			fake.expect(event().eventId)
			await recordOfflineDraftAuditEvents(fake.db as never, {
				actorId: "user",
				companyId: "company",
				events: parseOfflineDraftAuditBatch({
					companyId: "company",
					events: [event({ event: kind })],
				}).events,
			})
			expect(fake.rows[0]).toMatchObject({ action })
		})

		it("a resend of the same event is answered duplicate and writes nothing", async () => {
			const fake = fakeDb()
			fake.expect(event().eventId)
			const input = {
				actorId: "user",
				companyId: "company",
				events: parseOfflineDraftAuditBatch({ companyId: "company", events: [event()] }).events,
			}
			await recordOfflineDraftAuditEvents(fake.db as never, input)
			const again = await recordOfflineDraftAuditEvents(fake.db as never, input)
			expect(again).toEqual({ events: [{ eventId: event().eventId, status: "duplicate" }] })
			expect(fake.rows).toHaveLength(1)
		})

		it("the same event ID with other facts is a 409", async () => {
			const fake = fakeDb()
			fake.expect(event().eventId)
			const write = (overrides: Record<string, unknown>) =>
				recordOfflineDraftAuditEvents(fake.db as never, {
					actorId: "user",
					companyId: "company",
					events: parseOfflineDraftAuditBatch({
						companyId: "company",
						events: [event(overrides)],
					}).events,
				})
			await write({})
			await expect(write({ event: "removed" })).rejects.toThrow(ConflictException)
			expect(fake.rows).toHaveLength(1)
		})
	})

	describe("the service: same grant, company and branch scope as offline sync", () => {
		function fixture(routes = ["/accounting/sales-invoice"]) {
			const service = new OfflineService({} as never)
			jest.spyOn(service as any, "workspace").mockResolvedValue({
				actor: { id: "user" },
				companyId: "company",
				allowedRoutes: routes,
				role: "super_administrator",
			})
			const fake = fakeDb()
			fake.expect(event().eventId)
			;(service as any).db = fake.db
			return { service, fake }
		}
		const body = { companyId: "company", events: [event()] }

		it("records the events after checking the branch with write authority", async () => {
			const { service, fake } = fixture()
			await expect(service.auditEvents({ user: { id: "user" } }, body)).resolves.toEqual({
				events: [{ eventId: event().eventId, status: "recorded" }],
			})
			expect(requireCompanyBranchScope).toHaveBeenCalledWith(
				"user",
				{ write: true, requestedBranchId: 3, requireConcrete: true },
				fake.db
			)
		})

		it("another company workspace is a 403 told apart, before anything is written", async () => {
			const { service, fake } = fixture()
			await expect(
				service.auditEvents({ user: { id: "user" } }, { ...body, companyId: "other" })
			).rejects.toBeInstanceOf(OfflineWorkspaceMismatch)
			expect(fake.rows).toHaveLength(0)
		})

		it("without the invoice grant it is a 403", async () => {
			const { service, fake } = fixture([])
			await expect(service.auditEvents({ user: { id: "user" } }, body)).rejects.toBeInstanceOf(
				ForbiddenException
			)
			expect(fake.rows).toHaveLength(0)
		})

		it("events recorded for another user are refused", async () => {
			const { service, fake } = fixture()
			await expect(
				service.auditEvents(
					{ user: { id: "user" } },
					{ ...body, events: [event({ userId: "someone-else" })] }
				)
			).rejects.toBeInstanceOf(OfflineAuditUserMismatch)
			expect(fake.rows).toHaveLength(0)
		})

		it("a branch outside the actor's scope refuses the whole batch", async () => {
			const { service, fake } = fixture()
			jest.mocked(requireCompanyBranchScope).mockRejectedValue(new ForbiddenException("Branch"))
			await expect(service.auditEvents({ user: { id: "user" } }, body)).rejects.toThrow("Branch")
			expect(fake.rows).toHaveLength(0)
		})
	})
})

import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import * as branches from "./branches"
import * as terminals from "./pos-terminals"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema-capability", () => ({
	schemaCapability: jest.fn(async () => ({ branchSeries: true })),
}))
jest.mock("@/common/security/actor-policy", () => ({
	canWriteCompanyAccounting: jest.fn(() => true),
	requireCompanyActor: jest.fn(async () => ({ isAdmin: true, companyId: "company-a" })),
}))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))

const audit = jest.mocked(recordWorkspaceAudit)
const session = { user: { id: "operator" } }
const dialect = new PgDialect()

function request(body: Record<string, unknown>) {
	return new Request("http://localhost/example", { method: "POST", body: JSON.stringify(body) })
}

beforeEach(() => audit.mockReset().mockResolvedValue(1))

it("locks and records the actual branch registration before and after a legacy route edit", async () => {
	const before = { id: 7, code: "00001", seriesCode: "001", name: "Old branch" }
	const saved = { ...before, seriesCode: "002", code: "00002", name: "New branch" }
	const execute = jest.fn().mockResolvedValue({ rows: [] })
	const tx = {
		execute: jest
			.fn()
			.mockResolvedValueOnce({ rows: [before] })
			.mockResolvedValueOnce({ rows: [saved] }),
	}
	const transaction = async (work: (writer: typeof tx) => Promise<Response>) => work(tx)
	jest.mocked(createDBClient).mockReturnValue({ execute, transaction } as never)
	const response = await branches.POST(
		session,
		request({ id: "7", mode: "edit", code: "002", name: "New branch" })
	)
	expect(response.status).toBe(200)
	const lock = dialect.sqlToQuery(tx.execute.mock.calls[0]![0])
	expect(lock.sql).toContain("FOR UPDATE")
	expect(lock.params).toEqual([7, "company-a"])
	expect(audit).toHaveBeenCalledWith(
		tx,
		expect.objectContaining({
			companyId: "company-a",
			branchId: 7,
			userId: "operator",
			entityName: "branches",
			action: "update",
			oldValues: before,
			newValues: saved,
		})
	)
})

it("records the actual terminal invoice series, including a preserved allocator cursor", async () => {
	const old = { id: 6, nextNo: 9, endNo: 20 }
	const saved = { id: 6, nextNo: 9, endNo: 30 }
	const tx = {
		execute: jest
			.fn()
			.mockResolvedValueOnce({ rows: [{ id: "company-a" }] })
			.mockResolvedValueOnce({ rows: [{ id: 7 }] })
			.mockResolvedValueOnce({ rows: [{ id: 8, sequenceNext: 9 }] })
			.mockResolvedValueOnce({ rows: [{ id: 8, sequenceNext: 8 }] })
			.mockResolvedValueOnce({ rows: [{ id: "company-a" }] })
			.mockResolvedValueOnce({ rows: [old] })
			.mockResolvedValueOnce({ rows: [saved] }),
	}
	const transaction = async (work: (writer: typeof tx) => Promise<Response>) => work(tx)
	jest.mocked(createDBClient).mockReturnValue({ transaction } as never)
	const response = await terminals.POST(
		session,
		request({
			id: "8",
			mode: "edit",
			branch: "Branch",
			// mobile-app merge: the terminal save requires its identifiers (SET-6).
			terminalCode: "T01",
			machineIdentificationNo: "MIN-1",
			serialNo: "SN-1",
			trainingMode: "Enabled",
			sequencePrefix: "T01-",
			sequenceStart: 1,
			sequenceNext: 8,
			sequenceEnd: 30,
			status: "Active",
		})
	)
	expect(response.status).toBe(200)
	const update = dialect.sqlToQuery(tx.execute.mock.calls[6]![0])
	expect(update.sql).toContain("GREATEST(next_no,")
	expect(audit).toHaveBeenCalledWith(
		tx,
		expect.objectContaining({
			companyId: "company-a",
			branchId: 7,
			terminalId: 8,
			userId: "operator",
			entityName: "pos_terminals",
			action: "update",
			oldValues: { id: 8, sequenceNext: 9, salesInvoiceSeries: [old] },
			newValues: { id: 8, sequenceNext: 8, salesInvoiceSeries: [saved] },
		})
	)
})

import { PgDialect } from "drizzle-orm/pg-core"

import { PosTerminalSaveSchema } from "@repo/contracts/src/pos-terminal-dto"
import { createDBClient } from "@repo/db/client"

import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"

import { GET, POST } from "./pos-terminals"
import { WorkspaceDataController } from "./workspace-data.controller"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
// electronic-invoicing merge (2026-12-13): these saves are audited now.
jest.mock("@/common/audit/record-workspace-audit", () => ({
	recordWorkspaceAudit: jest.fn(async () => 1),
}))
// The controller is only read for its metadata; these packages are ESM only.
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@repo/contracts", () => ({}))

// SET-6: the published terminal DTO, the additive branchId and its rules.
const session = { user: { id: "user-a" } }
const request = (body: unknown) =>
	new Request("http://backend/pos-terminals", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})

// Today's web bodies, verbatim in shape (TERMINAL_FIELDS plus `mode`).
const webCreate = {
	id: "",
	referenceNo: "",
	status: "Draft",
	terminalCode: "POS-01",
	branch: "Head Office",
	machineIdentificationNo: "MIN-1",
	serialNo: "SN-1",
	model: "",
	softwareVersion: "",
	permitToUseNo: "",
	accreditationNo: "",
	trainingMode: "Enabled",
	onlineStatus: "Offline",
	notes: "",
	mode: "create",
}
const webEdit = {
	...webCreate,
	id: "7",
	referenceNo: "POS-2026-0001",
	status: "Active",
	trainingMode: "Disabled",
	softwareVersion: "2.0.0",
	permitToUseNo: "PTU-1",
	accreditationNo: "ACC-1",
	mode: "edit",
}
const webArchive = { ...webCreate, id: "7", status: "Archived", mode: "edit" }
const webRestore = { ...webArchive, status: "Draft" }

type Branch = { id: number; name: string; isActive: boolean }
const headOffice: Branch = { id: 1, name: "Head Office", isActive: true }
const cebu: Branch = { id: 2, name: "Cebu", isActive: true }
const closed: Branch = { id: 3, name: "Closed", isActive: false }

function fixture(options: { currentBranchId?: number; duplicate?: string } = {}) {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const branches = [headOffice, cebu, closed]
	const execute = jest.fn(async statement => {
		const query = new PgDialect().sqlToQuery(statement)
		queries.push(query)
		if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
		if (query.sql.includes('AS "isActive"'))
			// Only the actor's company branches exist here.
			return branches.filter(
				branch => query.params[0] === "company-a" && branch.id === query.params[1]
			)
		if (query.sql.includes('t.branch_id AS "branchId"'))
			return options.currentBranchId ? [{ branchId: options.currentBranchId }] : []
		if (query.sql.includes("b.name = $2"))
			return branches.filter(branch => branch.name === query.params[1])
		// electronic-invoicing merge (2026-12-13): an edit locks the saved row first.
		if (query.sql.includes("FROM pos_terminals") && query.sql.includes("FOR UPDATE"))
			return [{ id: 7 }]
		if (/INSERT INTO pos_terminals|UPDATE pos_terminals/.test(query.sql)) {
			if (options.duplicate)
				// As drizzle reports it: the constraint is only in the cause.
				throw Object.assign(new Error("Failed query: insert into pos_terminals"), {
					cause: new Error(`duplicate key value violates unique constraint "${options.duplicate}"`),
				})
			return [{ id: 7 }]
		}
		return []
	})
	const db = { execute, transaction: (run: (tx: unknown) => unknown) => run({ execute }) }
	jest.mocked(createDBClient).mockReturnValue(db as never)
	const writes = () =>
		queries.filter(query =>
			/INSERT INTO pos_terminals|UPDATE pos_terminals|document_series/.test(query.sql)
		)
	return { queries, writes }
}

async function save(body: unknown) {
	const response = await POST(session, request(body))
	return { status: response.status, json: (await response.json()) as Record<string, unknown> }
}

describe("POS terminal DTO (SET-6)", () => {
	it.each([
		["create", webCreate],
		["edit", webEdit],
		["archive", webArchive],
		["restore to Draft", webRestore],
	])("accepts today's web body: %s", async (_name, body) => {
		expect(PosTerminalSaveSchema.safeParse(body).success).toBe(true)
		const { writes } = fixture()
		expect(await save(body)).toEqual({ status: 200, json: { ok: true } })
		expect(writes()).toHaveLength(1)
		// The branch is still found by its name, and no series is touched.
		expect(writes()[0]!.params).toContain(1)
	})

	it("keeps the saved values the web sends and the old defaults", async () => {
		const { writes } = fixture()
		const body = { ...webCreate, softwareVersion: undefined, trainingMode: undefined }
		expect((await save(body)).status).toBe(200)
		const insert = writes()[0]!
		expect(insert.params).toContain("1.0.0")
		// is_online false ("Offline"), training disabled by default.
		expect(insert.params).toEqual(expect.arrayContaining([false, true, "draft"]))
	})

	it("keeps the legacy series keys working", async () => {
		const { queries } = fixture()
		const body = {
			...webCreate,
			sequencePrefix: "SI",
			sequenceStart: "1",
			sequenceEnd: "100",
			sequenceNext: "1",
		}
		expect((await save(body)).status).toBe(200)
		expect(queries.find(q => q.sql.includes("INSERT INTO pos_terminals"))!.params).toContain("SI")
	})

	it("leaves the saved series columns alone when no series key is sent", async () => {
		const { writes } = fixture()
		await save(webEdit)
		expect(writes()[0]!.sql).toContain("sequence_prefix            = sequence_prefix")
	})

	describe("branchId", () => {
		it("maps to pos_terminals.branch_id, with or without the matching name", async () => {
			for (const body of [
				{ ...webCreate, branch: undefined, branchId: 2 },
				{ ...webCreate, branch: "Cebu", branchId: "2" },
			]) {
				const { writes, queries } = fixture()
				expect((await save(body)).status).toBe(200)
				expect(writes()[0]!.params[0]).toBe(2)
				expect(queries.some(q => q.sql.includes("b.name = $2"))).toBe(false)
			}
		})

		it("refuses an ID and a name that disagree with 400 and writes nothing", async () => {
			for (const body of [
				{ ...webCreate, branchId: 2 },
				{ ...webEdit, branchId: 2 },
			]) {
				const { writes } = fixture({ currentBranchId: 1 })
				const answer = await save(body)
				expect(answer.status).toBe(400)
				expect(answer.json.field).toBe("branch")
				expect(writes()).toHaveLength(0)
			}
		})

		it("refuses a branch that is not in the company's registry", async () => {
			const { writes } = fixture()
			const answer = await save({ ...webCreate, branch: "", branchId: 99 })
			expect(answer).toEqual({
				status: 400,
				json: { message: "Select a branch from your company registry.", field: "branchId" },
			})
			expect(writes()).toHaveLength(0)
		})

		it.each(["abc", 0, -1, 1.5])("refuses the branch ID %p", async branchId => {
			const { writes } = fixture()
			const answer = await save({ ...webCreate, branchId })
			expect(answer.status).toBe(400)
			expect(answer.json.field).toBe("branchId")
			expect(writes()).toHaveLength(0)
		})

		it("never moves a terminal to an inactive branch", async () => {
			for (const [body, currentBranchId] of [
				[{ ...webCreate, branch: "", branchId: 3 }, undefined],
				[{ ...webEdit, branch: "", branchId: 3 }, 1],
			] as const) {
				const { writes } = fixture({ currentBranchId })
				const answer = await save(body)
				expect(answer).toEqual({
					status: 400,
					json: { message: "Select an active branch.", field: "branchId" },
				})
				expect(writes()).toHaveLength(0)
			}
		})

		it("lets a terminal already on an inactive branch be archived", async () => {
			const { writes } = fixture({ currentBranchId: 3 })
			expect((await save({ ...webArchive, branch: "", branchId: 3 })).status).toBe(200)
			expect(writes()).toHaveLength(1)
		})
	})

	describe("production terminals", () => {
		it.each([
			["permitToUseNo", { permitToUseNo: " " }],
			["accreditationNo", { accreditationNo: "" }],
			["softwareVersion", { softwareVersion: "" }],
			["softwareVersion", { softwareVersion: undefined }],
		])("refuses Active with training off without %s", async (field, change) => {
			const { writes } = fixture()
			const answer = await save({ ...webEdit, ...change })
			expect(answer.status).toBe(400)
			expect(answer.json.field).toBe(field)
			expect(answer.json.message).toContain("Production terminals require")
			expect(writes()).toHaveLength(0)
		})

		it("treats training mode left out as off", async () => {
			fixture()
			const answer = await save({ ...webEdit, trainingMode: undefined, permitToUseNo: "" })
			expect(answer.status).toBe(400)
		})

		it.each([
			["in training mode", { trainingMode: "Enabled" }],
			["a draft", { status: "Draft" }],
			["archived", { status: "Archived" }],
		])("does not require them when %s", async (_name, change) => {
			fixture()
			const body = { ...webEdit, permitToUseNo: "", accreditationNo: "", ...change }
			expect((await save(body)).status).toBe(200)
		})
	})

	it.each([
		["terminalCode", { terminalCode: "  " }, "Terminal code is required."],
		[
			"machineIdentificationNo",
			{ machineIdentificationNo: "" },
			"Machine Identification Number (MIN) is required.",
		],
		["serialNo", { serialNo: "" }, "Serial number is required."],
		["status", { status: "Deleted" }, "Select a valid terminal status."],
		["trainingMode", { trainingMode: "Off" }, "Select a valid training mode."],
		["onlineStatus", { onlineStatus: "Idle" }, "Select a valid connection status."],
	])("refuses a bad %s with 400 and writes nothing", async (field, change, message) => {
		const { writes } = fixture()
		expect(await save({ ...webCreate, ...change })).toEqual({
			status: 400,
			json: { message, field },
		})
		expect(writes()).toHaveLength(0)
	})

	it("refuses a body that is not an object", async () => {
		const { writes } = fixture()
		expect((await save(null)).status).toBe(400)
		expect((await save([])).status).toBe(400)
		expect(writes()).toHaveLength(0)
	})

	it("stores the identifiers the unique indexes compare without outer spaces", async () => {
		const { writes } = fixture()
		await save({ ...webCreate, machineIdentificationNo: " MIN-1 ", serialNo: "SN-1 " })
		expect(writes()[0]!.params).toEqual(expect.arrayContaining(["MIN-1", "SN-1"]))
	})

	it.each(["pos_terminals_branch_code_idx", "pos_terminals_min_idx", "pos_terminals_serial_idx"])(
		"answers 409 for a duplicate (%s), not the failed query",
		async duplicate => {
			fixture({ duplicate })
			expect(await save(webCreate)).toEqual({
				status: 409,
				json: { message: "Terminal code, MIN, and serial number must each be unique." },
			})
		}
	)

	it("returns the branch ID beside the name", async () => {
		const execute = jest.fn(async statement => {
			const query = new PgDialect().sqlToQuery(statement)
			if (query.sql.includes("SELECT company_id")) return [{ id: "company-a" }]
			return [{ id: 7, branchId: 2, branchName: "Cebu", status: "draft", branchStatus: "active" }]
		})
		jest.mocked(createDBClient).mockReturnValue({ execute } as never)
		const body = (await (await GET(session)).json()) as { records: Record<string, unknown>[] }
		expect(body.records[0]).toMatchObject({ branch: "Cebu", branchId: "2" })
	})

	it("audits a refused save and keeps the page grant (G08)", () => {
		const handler = WorkspaceDataController.prototype.pos_terminals_POST
		expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toEqual({
			module: "setup",
			entityName: "POS terminal",
		})
		expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
			routes: ["/accounting/pos-terminals"],
		})
	})
})

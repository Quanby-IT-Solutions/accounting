import { PgDialect } from "drizzle-orm/pg-core"

import {
	assertPlatformAdministrator,
	isPlatformAdministrator,
	requireCompanyActor,
} from "@/common/security/actor-policy"

import { SupportService } from "./support.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	assertPlatformAdministrator: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
	isCompanyAdministrator: (actor: { isAdmin: boolean }) => actor.isAdmin,
	canWriteCompanyAccounting: () => true,
}))

const actor = { id: "operator-a", companyId: "company-a", isAdmin: false, name: "Operator A" }
const ticket = { subject: "JSON retrieval", body: "A saved invoice export needs review." }

function fixture(...responses: Record<string, unknown>[][]) {
	const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
	const execute = jest.fn(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
		queries.push(new PgDialect().sqlToQuery(statement))
		return { rows: responses.shift() ?? [] }
	})
	const service = Object.create(SupportService.prototype) as SupportService
	Object.defineProperty(service, "db", {
		value: {
			execute,
			transaction: (run: (db: { execute: typeof execute }) => unknown) => run({ execute }),
		},
	})
	return { service, queries }
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(requireCompanyActor).mockResolvedValue(actor as never)
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
})

it("limits regular users to tickets they opened inside the active company", async () => {
	const f = fixture([], [])
	await expect(f.service.list(actor.id)).resolves.toMatchObject({ tickets: [], canResolve: false })
	const lookup = f.queries.find(query => query.sql.includes("support_tickets"))
	expect(lookup?.sql).toContain("WHERE company_id =")
	expect(lookup?.sql).toContain("AND created_by =")
	expect(lookup?.params).toContain("company-a")
	expect(lookup?.params).toContain("operator-a")
})

it("creates in the authenticated company and returns the existing open ticket on retry", async () => {
	const f = fixture([], [], [{ id: "45" }])
	await expect(f.service.create(actor.id, ticket)).resolves.toEqual({ id: "45" })
	expect(f.queries.at(-1)?.params).toEqual([actor.companyId, ticket.subject, ticket.body, actor.id])

	const retry = fixture([], [{ id: "45" }])
	await expect(retry.service.create(actor.id, ticket)).resolves.toEqual({ id: "45" })
	expect(retry.queries.some(query => query.sql.includes("INSERT INTO"))).toBe(false)
})

it("denies resolution without company administrator or platform authority", async () => {
	const f = fixture()
	await expect(f.service.resolve(actor.id, "45")).rejects.toMatchObject({ status: 403 })
	expect(f.queries).toHaveLength(0)
})

it("requires administrator authority before acknowledging a ticket", async () => {
	const f = fixture()
	await expect(f.service.acknowledge(actor.id, "45")).rejects.toMatchObject({ status: 403 })
	expect(f.queries).toHaveLength(0)
})

it("records the first acknowledgment for an open ticket in the same company", async () => {
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, isAdmin: true } as never)
	const f = fixture([{ id: "45", status: "open" }], [], [{ id: "45" }])
	await expect(f.service.acknowledge(actor.id, "45")).resolves.toEqual({ id: "45" })
	expect(f.queries[0]?.sql).toContain("created_by IS DISTINCT FROM")
	expect(f.queries[0]?.sql).toContain("FOR UPDATE")
	expect(f.queries[0]?.params).toEqual([actor.companyId, "45", actor.id])
	expect(f.queries[2]?.sql).toContain("INSERT INTO public.audit_logs")
	expect(f.queries[2]?.params).toEqual([actor.companyId, actor.id, actor.name, "45"])

	const retry = fixture([{ id: "45", status: "resolved" }], [{ id: "45" }])
	await expect(retry.service.acknowledge(actor.id, "45")).resolves.toEqual({ id: "45" })
	expect(retry.queries.some(query => query.sql.includes("INSERT INTO"))).toBe(false)

	const missing = fixture([])
	await expect(missing.service.acknowledge(actor.id, "99")).rejects.toMatchObject({ status: 404 })
	expect(missing.queries).toHaveLength(1)
})

it("resolves and audits only a ticket in the administrator's selected company", async () => {
	jest.mocked(requireCompanyActor).mockResolvedValue({ ...actor, isAdmin: true } as never)
	const f = fixture([{ id: "45" }])
	await expect(f.service.resolve(actor.id, "45")).resolves.toEqual({ id: "45" })
	expect(f.queries[0]?.sql).toContain("WHERE company_id =")
	expect(f.queries[0]?.sql).toContain("INSERT INTO public.audit_logs")
	expect(f.queries[0]?.params).toEqual([
		actor.companyId,
		"45",
		actor.companyId,
		actor.id,
		actor.name,
	])

	const missing = fixture([], [])
	await expect(missing.service.resolve(actor.id, "99")).rejects.toMatchObject({ status: 404 })
	expect(missing.queries[1]?.params).toEqual([actor.companyId, "99"])
})

it("requires platform authorization before saving provider-wide contact information", async () => {
	const settings = { channels: "Support portal", hours: "Weekdays", escalation: "Shift lead" }
	jest.mocked(assertPlatformAdministrator).mockRejectedValue(new Error("Platform access denied"))
	const f = fixture()
	await expect(f.service.updateContacts(actor.id, settings)).rejects.toThrow(
		"Platform access denied"
	)
	expect(f.queries).toHaveLength(0)
})

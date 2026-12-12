import { PgDialect } from "drizzle-orm/pg-core"

import { createDBClient } from "@repo/db/client"

import { hasBirMonitoringCompanyGrant, requireBirMonitoringAccess } from "./bir-monitoring-access"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const priorGrants = process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
const priorPlatform = process.env.PLATFORM_ADMIN_USER_IDS
const grants = [{ userId: "officer-1", companyIds: ["company-a", "company-b"] }]
const account = () => ({
	id: "officer-1",
	name: "Officer",
	email: "officer@example.test",
	companyId: null,
	branchId: null,
	role: "accountant",
	isAdmin: false,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
})
function fixture() {
	process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = JSON.stringify(grants)
	process.env.PLATFORM_ADMIN_USER_IDS = ""
	const actor = account()
	const execute = jest.fn(async (_statement: unknown) => ({ rows: [actor] }))
	const db = { execute }
	jest.mocked(createDBClient).mockReturnValue(db as never)
	return { actor, execute, db }
}
afterEach(() => {
	if (priorGrants === undefined) delete process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
	else process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = priorGrants
	if (priorPlatform === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
	else process.env.PLATFORM_ADMIN_USER_IDS = priorPlatform
	jest.clearAllMocks()
})

it("returns only the named officer's exact company grants after a fresh account read", async () => {
	const f = fixture()
	const result = await requireBirMonitoringAccess("officer-1")
	expect(result).toMatchObject({
		actorId: "officer-1",
		companyIds: ["company-a", "company-b"],
		name: "Officer",
		role: "accountant",
	})
	expect(result.actor.companyId).toBeNull()
	const query = new PgDialect().sqlToQuery(f.execute.mock.calls[0]![0] as never)
	expect(query.params).toEqual(["officer-1"])
	expect(query.sql).toContain("FROM users")
	expect(query.sql).toContain('"users"."isAdmin" AS "isAdmin"')
	expect(query.sql).not.toContain("is_admin")
})

it.each([
	undefined,
	"",
	"not-json",
	"{}",
	"[]",
	JSON.stringify([{ userId: "officer-1", companyIds: ["*"] }]),
	JSON.stringify([{ userId: "officer-1", companyIds: [] }]),
	JSON.stringify([{ userId: "officer-1", companyIds: ["company-a", "company-a"] }]),
	JSON.stringify([...grants, ...grants]),
	JSON.stringify([{ userId: "officer-1", companyIds: ["company-a"], isAdmin: true }]),
])("denies absent, malformed or ambiguous grants without taxpayer reads: %s", async config => {
	const f = fixture()
	if (config === undefined) delete process.env.BIR_MONITORING_OFFICER_GRANTS_JSON
	else process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = config
	await expect(requireBirMonitoringAccess("officer-1")).rejects.toMatchObject({ status: 403 })
	expect(f.execute).not.toHaveBeenCalled()
})

it("does not infer access for another officer, a role label or a company hint", async () => {
	const f = fixture()
	await expect(requireBirMonitoringAccess("officer-2")).rejects.toMatchObject({ status: 403 })
	expect(f.execute).not.toHaveBeenCalled()
})

it("allows a portal handoff only to an explicitly configured company grant", () => {
	const f = fixture()
	expect(hasBirMonitoringCompanyGrant("company-a")).toBe(true)
	expect(hasBirMonitoringCompanyGrant("company-c")).toBe(false)
	process.env.PLATFORM_ADMIN_USER_IDS = "officer-1"
	expect(hasBirMonitoringCompanyGrant("company-a")).toBe(false)
	process.env.PLATFORM_ADMIN_USER_IDS = ""
	process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = "[]"
	expect(hasBirMonitoringCompanyGrant("company-a")).toBe(false)
	expect(f.execute).not.toHaveBeenCalled()
})

it.each([
	{ companyId: "company-a" },
	{ branchId: 3 },
	{ isAdmin: true },
	{ role: "super_administrator" },
])("denies taxpayer/administrator identity %j", async changes => {
	const f = fixture()
	Object.assign(f.actor, changes)
	await expect(requireBirMonitoringAccess("officer-1")).rejects.toMatchObject({ status: 403 })
})

it("denies platform-administrator identities even if the account itself is unassigned", async () => {
	fixture()
	process.env.PLATFORM_ADMIN_USER_IDS = "officer-1"
	await expect(requireBirMonitoringAccess("officer-1")).rejects.toMatchObject({ status: 403 })
})

it.each([{ isSuspended: true }, { lockedAt: new Date() }])(
	"rejects unavailable fresh accounts %j",
	async changes => {
		const f = fixture()
		Object.assign(f.actor, changes)
		await expect(requireBirMonitoringAccess("officer-1")).rejects.toMatchObject({ status: 401 })
	}
)

it("requires password change before monitoring access", async () => {
	const f = fixture()
	f.actor.mustChangePassword = true
	await expect(requireBirMonitoringAccess("officer-1")).rejects.toMatchObject({ status: 403 })
})

it("uses a supplied transaction reader and rechecks changed grants on the next call", async () => {
	const f = fixture()
	await expect(requireBirMonitoringAccess("officer-1", f.db as never)).resolves.toMatchObject({
		companyIds: ["company-a", "company-b"],
	})
	expect(createDBClient).not.toHaveBeenCalled()
	process.env.BIR_MONITORING_OFFICER_GRANTS_JSON = "[]"
	await expect(requireBirMonitoringAccess("officer-1", f.db as never)).rejects.toMatchObject({
		status: 403,
	})
	expect(f.execute).toHaveBeenCalledTimes(1)
})

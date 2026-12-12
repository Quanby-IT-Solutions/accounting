import { BadRequestException, ForbiddenException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { assertPlatformAdministrator } from "@/common/security/actor-policy"

import { ReleaseLogService } from "./release-log.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Release log tests must not connect to a database")
	}),
}))
jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))

const input = {
	version: "1.0.0",
	buildCommit: "fixture-build",
	classification: "minor" as const,
	approver: "Release reviewer",
	deployedAt: "2026-12-06T02:00:00.000Z",
	notes: "Fixture release and approval reference",
}
const material = {
	...input,
	classification: "material" as const,
	materialReview: {
		impacts: ["security", "architecture"] as ("security" | "architecture")[],
		approvalReference: "Release approval QEI-61",
		approvedAt: "2026-12-06T09:00:00+08:00",
		verificationReference: "Release validation QEI-61",
	},
}

function fixture() {
	const execute = jest.fn()
	const transaction = jest.fn(operation => operation({ execute }))
	const service = Object.create(ReleaseLogService.prototype) as ReleaseLogService
	Object.defineProperty(service, "db", { value: { execute, transaction } })
	return { execute, transaction, service }
}

beforeEach(() => {
	jest.resetAllMocks()
	jest.mocked(assertPlatformAdministrator).mockResolvedValue({ id: "platform-admin" } as never)
})

it("denies workspace users before any release log query or mutation", async () => {
	const { execute, transaction, service } = fixture()
	jest.mocked(assertPlatformAdministrator).mockRejectedValue(new ForbiddenException())
	await expect(service.list("company-admin", {})).rejects.toBeInstanceOf(ForbiddenException)
	await expect(service.create("company-admin", input)).rejects.toBeInstanceOf(ForbiddenException)
	expect(execute).not.toHaveBeenCalled()
	expect(transaction).not.toHaveBeenCalled()
})

it("returns the existing record on an identical retry inside the write transaction", async () => {
	const { execute, transaction, service } = fixture()
	execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ id: "5" }] })
	await expect(service.create("platform-admin", input)).resolves.toEqual({ id: "5" })
	expect(transaction).toHaveBeenCalledTimes(1)
	expect(execute).toHaveBeenCalledTimes(2)
})

it("binds normalized impact and approval evidence to the insert and retry identity", async () => {
	const { execute, service } = fixture()
	execute
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [] })
		.mockResolvedValueOnce({ rows: [{ id: "6" }] })
	await expect(service.create("platform-admin", material)).resolves.toEqual({ id: "6" })
	const expected = JSON.stringify({
		...material.materialReview,
		impacts: ["architecture", "security"],
		approvedAt: "2026-12-06T01:00:00.000Z",
	})
	const dialect = new PgDialect()
	const duplicateLookup = dialect.sqlToQuery(execute.mock.calls[1]![0])
	const insert = dialect.sqlToQuery(execute.mock.calls[2]![0])
	expect(duplicateLookup.sql).toContain("material_review IS NOT DISTINCT FROM")
	expect(duplicateLookup.params).toContain(expected)
	expect(insert.sql).toContain("material_review")
	expect(insert.params).toContain(expected)
})

it("rejects an approval recorded after deployment before opening a transaction", async () => {
	const { transaction, service } = fixture()
	await expect(
		service.create("platform-admin", {
			...material,
			materialReview: { ...material.materialReview, approvedAt: "2026-12-06T02:00:01Z" },
		})
	).rejects.toBeInstanceOf(BadRequestException)
	expect(transaction).not.toHaveBeenCalled()
})

it("keeps a precise pagination cursor for older entries", async () => {
	const { execute, service } = fixture()
	const rows = Array.from({ length: 51 }, (_, index) => ({
		...input,
		id: String(9007199254741090n - BigInt(index)),
		createdAt: new Date("2026-12-07T02:00:00.000Z"),
		deployedAt: new Date(input.deployedAt),
		createdBy: "platform-admin",
	}))
	execute.mockResolvedValue({ rows })
	const result = await service.list("platform-admin", {})
	expect(result.entries).toHaveLength(50)
	expect(result.nextCursor).toBe(rows[49]!.id)
	expect(result.entries[0]?.deployedAt).toBe(input.deployedAt)
})

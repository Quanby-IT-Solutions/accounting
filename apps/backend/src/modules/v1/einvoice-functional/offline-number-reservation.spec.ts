import { ConflictException } from "@nestjs/common"
import { spawnSync } from "node:child_process"
import { join } from "node:path"

import { AUDIT_PAGE_DENIAL } from "@/common/security/audit-page-denial"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { REQUIRED_PAGE_ACCESS } from "@/common/security/require-any-page"
import {
	firstUnreservedNumber,
} from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import { OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE } from "@/modules/v1/sales-controls/paper-recovery-policy"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"
import { OfflineNumberReservationController } from "./offline-number-reservation.controller"
import { OfflineNumberReservationService } from "./offline-number-reservation.service"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@repo/contracts", () => ({
	...jest.requireActual("@repo/contracts/src/app-roles"),
	...jest.requireActual("@repo/contracts/src/app-routes"),
}))
jest.mock("@repo/db/schema-capability", () => ({
	...jest.requireActual("@repo/db/schema-capability"),
	schemaCapability: jest.fn(async () => ({
		birFunctional: true,
		branchSeries: true,
		unappliedReceipts: true,
		commercialInvoice: true,
	})),
}))
// The controller is loaded for its decorators only.
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: (fn: unknown) => fn }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({ v1: { einvoiceFunctional: {} } }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))

const scope = requireCompanyBranchScope as jest.MockedFunction<typeof requireCompanyBranchScope>
const FLAG = "OFFLINE_NUMBER_RESERVATION_ENABLED"
const REQUEST_A = "3f2b8f0e-8c1d-4a51-9a4e-7d2f6b0c1a11"

describe("RON-340 offline number reservation (flag unset = today)", () => {
	afterEach(() => {
		delete process.env[FLAG]
	})

	it("answers the unchanged offline gate on both routes when the flag is unset", async () => {
		delete process.env[FLAG]
		const service = new OfflineNumberReservationService({} as never)
		const reserve = service.reserve(
			{ requestId: REQUEST_A, deviceId: "phone-1", documentType: "sales_invoice" },
			"user-a"
		)
		await expect(reserve).rejects.toBeInstanceOf(ConflictException)
		await expect(reserve).rejects.toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
		await expect(service.list({ deviceId: "phone-1" }, "user-a")).rejects.toThrow(
			OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE
		)
		expect(scope).not.toHaveBeenCalled()
	})

	it("treats any value other than true as unset", async () => {
		process.env[FLAG] = "yes"
		const service = new OfflineNumberReservationService({} as never)
		await expect(service.list({ deviceId: "phone-1" }, "user-a")).rejects.toThrow(
			OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE
		)
	})

	it("keeps the old reserve route gated even with the flag on", async () => {
		process.env[FLAG] = "true"
		const service = new EinvoiceFunctionalService({} as never)
		await expect(
			service.reserveOfflineBlock(
				{ deviceId: "phone-1", branchCode: "00001", documentType: "sales_invoice", size: 20 },
				"user-a"
			)
		).rejects.toThrow(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
	})

	it("uses the invoice page grants and audits page denials", () => {
		const proto = OfflineNumberReservationController.prototype
		for (const handler of [proto.reserveOfflineNumbers, proto.offlineNumberReservations]) {
			expect(Reflect.getMetadata(REQUIRED_PAGE_ACCESS, handler)).toEqual({
				routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
			})
			expect(Reflect.getMetadata(AUDIT_PAGE_DENIAL, handler)).toMatchObject({
				module: "offline-numbers",
			})
		}
	})

	it("skips every reserved block when finding the next online number", async () => {
		const blocks = [
			{ startNo: "21", endNo: "40" },
			{ startNo: "41", endNo: "60" },
			{ startNo: "80", endNo: "99" },
		]
		const tx = { execute: jest.fn(async () => ({ rows: blocks })) }
		const base = {
			companyId: "company-a",
			documentTypes: ["sales_invoice"],
			scope: "branch" as const,
			branchCodes: ["001", "00001"],
			hasCounterScope: true,
		}
		expect(await firstUnreservedNumber(tx, { ...base, candidate: 25 })).toBe(61)
		expect(await firstUnreservedNumber(tx, { ...base, candidate: 61 })).toBe(61)
		expect(await firstUnreservedNumber(tx, { ...base, candidate: 85 })).toBe(100)
	})
})

// RON-340: the database checks run on an in-memory PGlite harness in a child
// process (tsx), because PGlite cannot load inside Jest's VM. Never the
// configured database.
it("reserves, replays, binds and skips on a PGlite harness", () => {
	const runner = join(__dirname, "offline-number-reservation.pglite.run.ts")
	const result = spawnSync(
		process.execPath,
		[
			require.resolve("tsx/cli"),
			"--tsconfig",
			join(__dirname, "../../../../tsconfig.json"),
			runner,
		],
		{
			encoding: "utf8",
			env: { ...process.env, DATABASE_URL: "postgres://ci:ci@127.0.0.1:1/ci_unreachable" },
			timeout: 170_000,
		}
	)
	if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error))
	expect(result.stdout).toContain("RON-340 pglite ok")
}, 180_000)

import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"

import { BirEisService } from "./bir-eis.service"
import { loadEisCertificationConfig } from "./eis-config"
import { loadInvoiceReconciliation } from "./eis-reconciliation"
import { PgEisRepository } from "./eis-repository"
import { STANDALONE_EIS_GATE_CONFIG, STANDALONE_EIS_GATE_REASONS } from "./eis-standalone-policy"
import { EisWorker } from "./eis-worker"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	canWriteCompanyAccounting: jest.fn(),
}))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("./eis-reconciliation", () => ({ loadInvoiceReconciliation: jest.fn() }))
jest.mock("./eis-config", () => ({ loadEisCertificationConfig: jest.fn() }))
jest.mock("./eis-repository", () => ({ PgEisRepository: jest.fn() }))
jest.mock("./eis-worker", () => ({ EisWorker: jest.fn() }))
jest.mock("./eis-transport", () => ({ CertificationEisTransport: jest.fn() }))

const id = "4ac34f71-9e0a-4cae-b8be-e58118843b8f"
const row = {
	id,
	invoiceId: 1,
	documentNo: "000001",
	environment: "certification" as const,
	status: "retry" as const,
	attemptCount: 1,
	nextRetryAt: "2026-11-28T08:00:00.000Z",
	submitId: null,
	submittedAt: null,
	acceptedAt: null,
	lastError: "EIS_REMOTE_UNAVAILABLE",
	createdAt: "2026-11-28T07:00:00.000Z",
	updatedAt: "2026-11-28T07:00:00.000Z",
}
let service: BirEisService
let repository: {
	list: jest.Mock
	detail: jest.Mock
	retry: jest.Mock
	resumeConfigured: jest.Mock
}
const originalJobs = process.env.BACKGROUND_JOBS_ENABLED
beforeEach(() => {
	jest.clearAllMocks()
	process.env.BACKGROUND_JOBS_ENABLED = "true"
	repository = {
		list: jest.fn().mockResolvedValue([row]),
		detail: jest.fn().mockResolvedValue({ submission: row, attempts: [] }),
		retry: jest.fn().mockResolvedValue(true),
		resumeConfigured: jest.fn(),
	}
	;(PgEisRepository as jest.Mock).mockImplementation(() => repository)
	;(EisWorker as jest.Mock).mockImplementation(() => ({
		process: jest.fn().mockResolvedValue(false),
	}))
	;(requireCompanyActor as jest.Mock).mockResolvedValue({
		id: "user-a",
		companyId: "company-a",
		isAdmin: true,
		workspaceRole: "administrator",
	})
	;(canWriteCompanyAccounting as jest.Mock).mockReturnValue(true)
	;(assertActionPageAccess as jest.Mock).mockResolvedValue(undefined)
	;(loadEisCertificationConfig as jest.Mock).mockReturnValue({
		environment: "certification",
		enabled: true,
		ready: true,
		companyId: "company-a",
		missingConfig: [],
		settings: { password: "synthetic-secret-not-for-client" },
	})
	service = new BirEisService()
})
afterEach(() => {
	service.onModuleDestroy()
	if (originalJobs === undefined) delete process.env.BACKGROUND_JOBS_ENABLED
	else process.env.BACKGROUND_JOBS_ENABLED = originalJobs
})
it("scopes status reads to the fresh selected company, never request hints", async () => {
	await service.list({ invoiceId: 1, status: "retry" }, "user-a")
	expect(repository.list).toHaveBeenCalledWith("company-a", { invoiceId: 1, status: "retry" })
	expect(requireCompanyActor).toHaveBeenCalledWith("user-a")
	expect(assertActionPageAccess).toHaveBeenCalled()
})
it("cannot read another company's detail", async () => {
	repository.detail.mockResolvedValue(null)
	await expect(service.get(id, "user-a")).rejects.toBeInstanceOf(NotFoundException)
	expect(repository.detail).toHaveBeenCalledWith("company-a", id)
})
it("denies page access before listing any evidence", async () => {
	;(assertActionPageAccess as jest.Mock).mockRejectedValue(new ForbiddenException())
	await expect(service.list({}, "user-a")).rejects.toBeInstanceOf(ForbiddenException)
	expect(repository.list).not.toHaveBeenCalled()
})
it("passes only verified branch authority to the read-only diagnostic loader", async () => {
	const scope = { actor: { id: "user-a" }, companyId: "company-a", branchId: 3 }
	jest.mocked(requireCompanyBranchScope).mockResolvedValue(scope as never)
	jest
		.mocked(loadInvoiceReconciliation)
		.mockResolvedValue({ rows: [], integrationStatus: "gated" } as never)
	await service.reconciliation({ limit: 25, afterInvoiceId: 7 }, "user-a")
	expect(requireCompanyBranchScope).toHaveBeenCalledWith("user-a", {}, expect.any(Object))
	expect(loadInvoiceReconciliation).toHaveBeenCalledWith(expect.any(Object), scope, {
		limit: 25,
		afterInvoiceId: 7,
	})
	expect(repository.retry).not.toHaveBeenCalled()
	expect(repository.resumeConfigured).not.toHaveBeenCalled()
})
it("denies diagnostic data before branch/source reads when invoice-page authority is absent", async () => {
	jest.mocked(assertActionPageAccess).mockRejectedValue(new ForbiddenException())
	await expect(service.reconciliation({ limit: 25 }, "user-a")).rejects.toBeInstanceOf(
		ForbiddenException
	)
	expect(requireCompanyBranchScope).not.toHaveBeenCalled()
	expect(loadInvoiceReconciliation).not.toHaveBeenCalled()
})
it("exposes configuration names, not secrets or configured credential values", async () => {
	const health = await service.health("user-a")
	expect(health).toEqual({
		environment: "certification",
		enabled: true,
		ready: false,
		integrationStatus: "gated",
		gateReasons: [...STANDALONE_EIS_GATE_REASONS],
		missingConfig: [...STANDALONE_EIS_GATE_CONFIG],
	})
	expect(JSON.stringify(health)).not.toContain("synthetic-secret")
	;(loadEisCertificationConfig as jest.Mock).mockReturnValue({
		enabled: true,
		ready: true,
		companyId: "company-b",
		missingConfig: [],
		settings: {},
	})
	expect(await service.health("user-a")).toMatchObject({
		ready: false,
		enabled: false,
		missingConfig: [...STANDALONE_EIS_GATE_CONFIG, "BIR_EIS_COMPANY_ID"],
	})
})
it("read-only viewers can inspect but cannot retry", async () => {
	;(requireCompanyActor as jest.Mock).mockResolvedValue({
		id: "viewer",
		companyId: "company-a",
		workspaceRole: "viewer",
	})
	;(canWriteCompanyAccounting as jest.Mock).mockReturnValue(false)
	expect((await service.list({}, "viewer"))[0]!.canRetry).toBe(false)
	await expect(service.retry(id, "viewer")).rejects.toBeInstanceOf(ForbiddenException)
	expect(repository.retry).not.toHaveBeenCalled()
})
it("never retries accepted, rejected or partially accepted records", async () => {
	for (const protectedRow of [
		{ ...row, status: "accepted" },
		{ ...row, status: "rejected" },
		{ ...row, status: "needs_review", lastError: "EIS_PARTIALLY_ACCEPTED" },
	]) {
		repository.detail.mockResolvedValue({ submission: protectedRow, attempts: [] })
		await expect(service.retry(id, "user-a")).rejects.toBeInstanceOf(ConflictException)
	}
	expect(repository.retry).not.toHaveBeenCalled()
})
it("requires configured background processing before enabling retry", async () => {
	process.env.BACKGROUND_JOBS_ENABLED = "false"
	expect(await service.health("user-a")).toMatchObject({
		ready: false,
		missingConfig: [...STANDALONE_EIS_GATE_CONFIG, "BACKGROUND_JOBS_ENABLED"],
	})
	await expect(service.retry(id, "user-a")).rejects.toBeInstanceOf(ConflictException)
})
it("denies an authorized retry even when injected configuration claims ready", async () => {
	await expect(service.retry(id, "user-a")).rejects.toThrow("BIR transmission is gated")
	expect(repository.detail).not.toHaveBeenCalled()
	expect(repository.retry).not.toHaveBeenCalled()
	expect(repository.resumeConfigured).not.toHaveBeenCalled()
})
it("does not start a timer, resume submissions or claim work on module startup", async () => {
	const interval = jest.spyOn(global, "setInterval")
	service.onModuleInit()
	await Promise.resolve()
	expect(interval).not.toHaveBeenCalled()
	expect(loadEisCertificationConfig).not.toHaveBeenCalled()
	expect(repository.resumeConfigured).not.toHaveBeenCalled()
	const worker = (EisWorker as jest.Mock).mock.results[0]!.value
	expect(worker.process).not.toHaveBeenCalled()
	interval.mockRestore()
})
it("pauses capture before touching the caller's transaction", async () => {
	const tx = { execute: jest.fn() }
	await expect(service.capture(tx, 25, null)).resolves.toBeNull()
	expect(tx.execute).not.toHaveBeenCalled()
})
it("keeps existing attempt evidence readable while all retry controls remain disabled", async () => {
	const attempt = { id: "old-attempt", outcome: "accepted" }
	repository.detail.mockResolvedValue({ submission: row, attempts: [attempt] })
	expect(await service.get(id, "user-a")).toMatchObject({
		id,
		canRetry: false,
		attempts: [attempt],
	})
	expect((await service.list({}, "user-a"))[0]!.canRetry).toBe(false)
	expect(repository.retry).not.toHaveBeenCalled()
})

it("returns scoped acknowledgment history and describes validation without provider descriptions", async () => {
	const acknowledgmentId = "BIR-20261128150045-EXAMPLE"
	const acknowledgedAt = "2026-11-28T07:00:46.000Z"
	const providerRespondedAt = "2026-11-28T07:00:45.000Z"
	const attempt = {
		acknowledgmentId,
		acknowledgedAt,
		providerRespondedAt,
		resultCode: "EIS_REJECTED_SYN004",
		error: "EIS_REJECTED_SYN004",
		documentResults: [
			{
				invoiceUid: "202611282098765400000015",
				status: "rejected",
				code: "SYN004",
				description: "Untrusted provider text with a private identifier",
			},
		],
	}
	repository.detail.mockResolvedValue({ submission: row, attempts: [attempt] })
	const detail = await service.get(id, "user-a")
	expect(repository.detail).toHaveBeenCalledWith("company-a", id)
	expect(detail.attempts[0]).toMatchObject({
		acknowledgmentId,
		acknowledgedAt,
		providerRespondedAt,
		resultCode: "EIS_REJECTED_SYN004",
		rejectionMessage: "The document failed BIR schema validation.",
		documentResults: [
			{ status: "rejected", code: "SYN004", message: "The document failed BIR schema validation." },
		],
	})
	expect(JSON.stringify(detail)).not.toContain("private identifier")
})

import { eisPayloadHash } from "./eis-repository"
import type {
	EisDocumentUidPreparation,
	EisJob,
	EisRepository,
	EisTransport,
	EisTransportResult,
} from "./eis-types"
import { eisRetryDelay, EisWorker } from "./eis-worker"

// Test-only module replacement exercises retained legacy mechanics, not standalone approval.
jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))

const documentUids = ["2026112820146IT40000000A", "2026112820146IT40000000B"]

function fixture(
	overrides: Partial<EisJob> = {},
	result: EisTransportResult = { kind: "pending", code: "EIS_PROCESSING" }
) {
	const snapshot = {
		version: 1,
		eisPayload: [{ EisUniqueId: "synthetic-id", TotalAmount: "1120.00" }],
	}
	const job: EisJob = {
		id: "b8d1b910-ccf7-41cd-926f-52a376388e11",
		companyId: "synthetic-company",
		invoiceId: 1,
		documentNo: "000001",
		eventType: "invoice_posted",
		environment: "certification",
		snapshot,
		payloadHash: eisPayloadHash(snapshot),
		submitId: null,
		submittedAt: null,
		reconciliationStartedAt: null,
		status: "sending",
		action: "submit",
		attemptCount: 1,
		retryCount: 0,
		reconcileRequired: false,
		leaseToken: "6f579386-114f-4da4-8820-c842300c912f",
		leaseUntil: "2026-11-28T07:31:30.000Z",
		createdAt: "2026-11-28T07:30:00.000Z",
		...overrides,
	}
	const repository = {
		claim: jest.fn(async () => job),
		prepareSubmission: jest.fn(async (): ReturnType<EisRepository["prepareSubmission"]> => true),
		finish: jest.fn(async (): Promise<boolean> => true),
	} satisfies EisRepository
	const transport = {
		createSubmitId: jest.fn(() => "20146IT4-20261128-aabbccddeeff"),
		prepareDocumentUids: jest.fn((): EisDocumentUidPreparation => ({
			kind: "ready",
			documentUids: [...documentUids].reverse(),
		})),
		submit: jest.fn(async () => result),
		inquire: jest.fn(async () => result),
	} satisfies EisTransport
	const worker = new EisWorker(repository, transport, {
		now: () => Date.parse("2026-11-28T07:30:10.000Z"),
		random: () => 0.5,
		timeoutMs: 20,
		maxRetries: 12,
	})
	return { job, repository, transport, worker }
}

it("persists the stable submit ID and uncertainty fence before any invoice HTTP", async () => {
	const f = fixture()
	await expect(f.worker.process()).resolves.toBe(true)
	expect(f.repository.prepareSubmission).toHaveBeenCalledWith(
		f.job,
		"20146IT4-20261128-aabbccddeeff",
		documentUids
	)
	expect(f.repository.prepareSubmission.mock.invocationCallOrder[0]).toBeLessThan(
		f.transport.submit.mock.invocationCallOrder[0]!
	)
	expect(f.transport.submit).toHaveBeenCalledWith(
		expect.objectContaining({
			submitId: "20146IT4-20261128-aabbccddeeff",
			documentUids,
			reconcileRequired: true,
		}),
		expect.any(AbortSignal)
	)
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({
			status: "awaiting_result",
			reconcileRequired: true,
			incrementRetry: false,
		})
	)
})

it.each([
	["uid_conflict", "EIS_DOCUMENT_UID_ALREADY_RESERVED"],
	["uid_mismatch", "EIS_DOCUMENT_UID_SET_MISMATCH"],
] as const)(
	"holds the submission for review when the UID fence reports %s",
	async (failure, code) => {
		const f = fixture()
		f.repository.prepareSubmission.mockResolvedValueOnce(failure)
		await expect(f.worker.process()).resolves.toBe(true)
		expect(f.transport.submit).not.toHaveBeenCalled()
		expect(f.repository.finish).toHaveBeenCalledWith(
			f.job,
			expect.objectContaining({ status: "needs_review", code, reconcileRequired: false })
		)
	}
)

it("retransmits using the same submit ID and identical document UID set", async () => {
	const submitId = "20146IT4-20261128-aabbccddeeff"
	const f = fixture({ submitId, documentUids })
	await f.worker.process()
	expect(f.transport.createSubmitId).not.toHaveBeenCalled()
	expect(f.repository.prepareSubmission).toHaveBeenCalledWith(f.job, submitId, documentUids)
	expect(f.transport.submit).toHaveBeenCalledWith(
		expect.objectContaining({ submitId, documentUids }),
		expect.any(AbortSignal)
	)
})

it("rejects a purported acceptance without results for every reserved UID", async () => {
	const f = fixture(
		{},
		{
			kind: "accepted",
			code: "EIS_ACCEPTED",
			documentResults: [{ invoiceUid: documentUids[0]!, status: "accepted", code: "SUC001" }],
		}
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({
			status: "needs_review",
			code: "EIS_DOCUMENT_UID_RESULT_MISMATCH",
			reconcileRequired: true,
		})
	)
})

it("never performs HTTP after losing the pre-send lease fence", async () => {
	const f = fixture()
	f.repository.prepareSubmission.mockResolvedValueOnce(false)
	await expect(f.worker.process()).resolves.toBe(false)
	expect(f.transport.submit).not.toHaveBeenCalled()
	expect(f.repository.finish).not.toHaveBeenCalled()
})

it("holds missing configuration without creating a submit ID or touching the network", async () => {
	const f = fixture()
	f.transport.createSubmitId.mockReturnValueOnce(null as never)
	await f.worker.process()
	expect(f.transport.submit).not.toHaveBeenCalled()
	expect(f.repository.prepareSubmission).not.toHaveBeenCalled()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({
			status: "configuration_required",
			delayMs: null,
			reconcileRequired: false,
		})
	)
})

it("reconciles a crashed sending attempt using its persisted ID instead of posting again", async () => {
	const f = fixture(
		{
			action: "inquiry",
			submitId: "20146IT4-20261128-aabbccddeeff",
			submittedAt: "2026-11-28T07:30:00.000Z",
			reconcileRequired: true,
		},
		{ kind: "accepted", code: "EIS_ACCEPTED" }
	)
	await f.worker.process()
	expect(f.transport.inquire).toHaveBeenCalledWith(f.job, expect.any(AbortSignal))
	expect(f.transport.submit).not.toHaveBeenCalled()
	expect(f.transport.createSubmitId).not.toHaveBeenCalled()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "accepted", delayMs: null })
	)
})

it.each([
	{ kind: "retry", code: "EIS_SERVER_UNAVAILABLE", ambiguous: true, httpStatus: 503 },
	{ kind: "retry", code: "EIS_HTTP_404", httpStatus: 404 },
] satisfies EisTransportResult[])(
	"never authorizes a blind resend for an uncertain POST result %j",
	async result => {
		const f = fixture({}, result)
		await f.worker.process()
		expect(f.repository.finish).toHaveBeenCalledWith(
			f.job,
			expect.objectContaining({ status: "retry", reconcileRequired: true })
		)
	}
)

it("authorizes reuse of the same submit ID only after explicit official inquiry not-found", async () => {
	const f = fixture(
		{ action: "inquiry", submitId: "20146IT4-20261128-aabbccddeeff", reconcileRequired: true },
		{ kind: "not_found", code: "EIS_SUBMIT_NOT_FOUND" }
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "retry", reconcileRequired: false, delayMs: 2000 })
	)
	expect(f.job.submitId).toBe("20146IT4-20261128-aabbccddeeff")
	const forged = fixture({}, { kind: "not_found", code: "EIS_SUBMIT_NOT_FOUND" })
	await forged.worker.process()
	expect(forged.repository.finish).toHaveBeenCalledWith(
		forged.job,
		expect.objectContaining({ status: "needs_review", code: "EIS_UNVERIFIED_RESEND_BLOCKED" })
	)
})

it("keeps inquiry failures in reconciliation mode even when the GET itself was unambiguous", async () => {
	const f = fixture(
		{ action: "inquiry", submitId: "20146IT4-20261128-aabbccddeeff", reconcileRequired: true },
		{ kind: "retry", code: "EIS_RATE_LIMITED", ambiguous: false, retryAfterMs: 45000 }
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ reconcileRequired: true, delayMs: 45000 })
	)
})

it("limits failed delivery retries and does not exhaust that budget on valid pending results", async () => {
	const exhausted = fixture({ retryCount: 11 }, { kind: "retry", code: "EIS_TEMPORARY_FAILURE" })
	await exhausted.worker.process()
	expect(exhausted.repository.finish).toHaveBeenCalledWith(
		exhausted.job,
		expect.objectContaining({
			status: "needs_review",
			code: "EIS_RETRY_LIMIT_REACHED",
			delayMs: null,
		})
	)
	const pending = fixture({
		retryCount: 11,
		action: "inquiry",
		submitId: "20146IT4-20261128-aabbccddeeff",
		reconcileRequired: true,
	})
	await pending.worker.process()
	expect(pending.repository.finish).toHaveBeenCalledWith(
		pending.job,
		expect.objectContaining({ status: "awaiting_result", incrementRetry: false })
	)
})

it("bounds stalled requests, preserves uncertainty and ignores late transport results", async () => {
	const f = fixture()
	let finish!: (result: EisTransportResult) => void
	f.transport.submit.mockImplementationOnce(
		async () =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "retry", reconcileRequired: true })
	)
	finish({ kind: "accepted", code: "EIS_ACCEPTED" })
	await Promise.resolve()
	expect(f.repository.finish).toHaveBeenCalledTimes(1)
})

it("does not send altered payloads or reconcile indefinitely", async () => {
	const corrupt = fixture({ payloadHash: "0".repeat(64) })
	await corrupt.worker.process()
	expect(corrupt.transport.submit).not.toHaveBeenCalled()
	expect(corrupt.repository.finish).toHaveBeenCalledWith(
		corrupt.job,
		expect.objectContaining({ status: "needs_review", code: "EIS_PAYLOAD_HASH_MISMATCH" })
	)
	const old = fixture({
		action: "inquiry",
		submitId: "20146IT4-20261128-aabbccddeeff",
		reconcileRequired: true,
		submittedAt: "2026-11-20T00:00:00.000Z",
	})
	await old.worker.process()
	expect(old.transport.inquire).not.toHaveBeenCalled()
	expect(old.repository.finish).toHaveBeenCalledWith(
		old.job,
		expect.objectContaining({ status: "needs_review", reconcileRequired: true })
	)
})

it("does not persist provider messages and honors a bounded Retry-After without shortening it", async () => {
	const f = fixture(
		{},
		{ kind: "retry", code: "Bearer secret-token customer@example.invalid", retryAfterMs: 120000 }
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ code: "EIS_TRANSPORT_ERROR", delayMs: 120000 })
	)
	expect(eisRetryDelay(99, 1)).toBe(3600000)
	expect(eisRetryDelay(0, 0)).toBe(1600)
	const excessive = fixture(
		{},
		{ kind: "retry", code: "EIS_RATE_LIMITED", retryAfterMs: 172800000 }
	)
	await excessive.worker.process()
	expect(excessive.repository.finish).toHaveBeenCalledWith(
		excessive.job,
		expect.objectContaining({ status: "needs_review", delayMs: null })
	)
})

it("bounds one in-flight job per instance", async () => {
	const f = fixture()
	let finish!: (result: EisTransportResult) => void
	f.transport.submit.mockImplementationOnce(
		async () =>
			new Promise(resolve => {
				finish = resolve
			})
	)
	const first = f.worker.process()
	for (let n = 0; n < 5; n++) await Promise.resolve()
	await expect(f.worker.process()).resolves.toBe(false)
	expect(f.repository.claim).toHaveBeenCalledTimes(1)
	finish({ kind: "pending", code: "EIS_PROCESSING" })
	await first
})

it("retains each correlated mixed-document result and holds partial acceptance for review", async () => {
	const documentResults = [
		{ invoiceUid: "123456789012345678901234", status: "accepted" as const, code: "SUC001" },
		{ invoiceUid: "123456789012345678901235", status: "rejected" as const, code: "ERR001" },
	]
	const f = fixture(
		{ action: "inquiry", submitId: "20146IT4-20261128-aabbccddeeff", reconcileRequired: true },
		{ kind: "needs_review", code: "EIS_PARTIALLY_ACCEPTED", documentResults }
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({
			status: "needs_review",
			code: "EIS_PARTIALLY_ACCEPTED",
			documentResults,
			delayMs: null,
			reconcileRequired: true,
		})
	)
	expect(f.transport.submit).not.toHaveBeenCalled()
})

it.each([
	[{ invoiceUid: "customer@example.invalid", status: "accepted", code: "SUC001" }],
	[{ invoiceUid: "123456789012345678901234", status: "accepted", code: "SUC999" }],
	[
		{
			invoiceUid: "123456789012345678901234",
			status: "rejected",
			code: "private provider message",
		},
	],
])("does not accept malformed or unrecognized per-document evidence %j", async documentResults => {
	const f = fixture(
		{},
		{ kind: "accepted", code: "EIS_ACCEPTED", documentResults: documentResults as never }
	)
	await f.worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "needs_review", code: "EIS_DOCUMENT_RESULT_INVALID" })
	)
})

it("uses a hundred-failure default budget for automatic outage catch-up", async () => {
	const f = fixture(
		{ retryCount: 11 },
		{ kind: "retry", code: "EIS_AUTH_UNAVAILABLE", ambiguous: false }
	)
	const worker = new EisWorker(f.repository, f.transport, {
		now: () => Date.parse("2026-11-28T07:30:10.000Z"),
		random: () => 0.5,
	})
	await worker.process()
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "retry", delayMs: 3600000, reconcileRequired: false })
	)
	f.job.retryCount = 99
	await worker.process()
	expect(f.repository.finish).toHaveBeenLastCalledWith(
		f.job,
		expect.objectContaining({ status: "needs_review", code: "EIS_RETRY_LIMIT_REACHED" })
	)
})

it("allows explicitly renewed reconciliation without rewriting the original dispatch time", async () => {
	const original = "2026-11-20T00:00:00.000Z"
	const f = fixture(
		{
			action: "inquiry",
			submitId: "20146IT4-20261120-aabbccddeeff",
			reconcileRequired: true,
			submittedAt: original,
			reconciliationStartedAt: "2026-11-28T07:30:00.000Z",
		},
		{ kind: "accepted", code: "EIS_ACCEPTED" }
	)
	await f.worker.process()
	expect(f.transport.inquire).toHaveBeenCalledTimes(1)
	expect(f.transport.submit).not.toHaveBeenCalled()
	expect(f.job.submittedAt).toBe(original)
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({ status: "accepted" })
	)
})

it("does not reuse aged missing-result history as authorization to post again", async () => {
	const f = fixture(
		{
			action: "inquiry",
			submitId: "20146IT4-20261120-aabbccddeeff",
			reconcileRequired: true,
			submittedAt: "2026-11-20T00:00:00.000Z",
			reconciliationStartedAt: "2026-11-28T07:30:00.000Z",
		},
		{ kind: "not_found", code: "EIS_SUBMIT_NOT_FOUND" }
	)
	await f.worker.process()
	expect(f.transport.inquire).toHaveBeenCalledTimes(1)
	expect(f.repository.finish).toHaveBeenCalledWith(
		f.job,
		expect.objectContaining({
			status: "needs_review",
			code: "EIS_RESULT_HISTORY_REVIEW_REQUIRED",
			reconcileRequired: true,
			delayMs: null,
		})
	)
})

it("passes the configured taxpayer scope into queue claiming", async () => {
	const f = fixture()
	await f.worker.process("configured-company")
	expect(f.repository.claim).toHaveBeenCalledWith("configured-company")
})

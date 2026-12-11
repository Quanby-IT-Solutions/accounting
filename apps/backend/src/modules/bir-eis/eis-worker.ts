import {
	canonicalEisDocumentUids,
	eisPayloadHash,
	sanitizedEisCode,
	sanitizedEisDocumentResults,
} from "./eis-repository"
import { isStandaloneEisAuthorized } from "./eis-standalone-policy"
import type {
	EisCompletion,
	EisJob,
	EisRepository,
	EisTransport,
	EisTransportResult,
} from "./eis-types"

type Options = {
	timeoutMs?: number
	maxRetries?: number
	baseDelayMs?: number
	maxDelayMs?: number
	pendingDelayMs?: number
	maxAwaitMs?: number
	random?: () => number
	now?: () => number
}

/** Bounded backoff with jitter. A valid Retry-After is a minimum, never shortened. */
export function eisRetryDelay(
	retryCount: number,
	random: number,
	baseMs = 2_000,
	maxMs = 3_600_000,
	retryAfterMs = 0
) {
	const exponential = Math.min(maxMs, baseMs * 2 ** Math.min(Math.max(0, retryCount), 20))
	return Math.max(
		1_000,
		Math.min(maxMs, Math.round(exponential * (0.8 + Math.min(1, Math.max(0, random)) * 0.4))),
		retryAfterMs
	)
}

export class EisWorker {
	private busy = false
	private readonly options: Required<Options>
	constructor(
		private readonly repository: EisRepository,
		private readonly transport: EisTransport,
		options: Options = {}
	) {
		this.options = {
			timeoutMs: options.timeoutMs ?? 30_000,
			maxRetries: options.maxRetries ?? 100,
			baseDelayMs: options.baseDelayMs ?? 2_000,
			maxDelayMs: options.maxDelayMs ?? 3_600_000,
			pendingDelayMs: options.pendingDelayMs ?? 5_000,
			maxAwaitMs: options.maxAwaitMs ?? 86_400_000,
			random: options.random ?? Math.random,
			now: options.now ?? Date.now,
		}
		if (
			!Number.isFinite(this.options.timeoutMs) ||
			this.options.timeoutMs <= 0 ||
			this.options.timeoutMs > 60_000 ||
			!Number.isInteger(this.options.maxRetries) ||
			this.options.maxRetries < 1 ||
			this.options.maxRetries > 100
		)
			throw new Error("EIS_WORKER_OPTIONS_INVALID")
	}

	/** Root service controls wakeups/polling. Each instance bounds itself to one request. */
	async process(companyId?: string): Promise<boolean> {
		if (!isStandaloneEisAuthorized()) return false
		if (this.busy) return false
		this.busy = true
		try {
			const job = await this.repository.claim(companyId)
			if (!job) return false
			return await this.processJob(job)
		} finally {
			this.busy = false
		}
	}

	private async processJob(job: EisJob): Promise<boolean> {
		let result: EisTransportResult
		let dispatched = job.reconcileRequired
		try {
			if (eisPayloadHash(job.snapshot) !== job.payloadHash)
				return await this.repository.finish(job, this.review(job, "EIS_PAYLOAD_HASH_MISMATCH"))
			if (job.action === "inquiry") {
				if (!job.submitId)
					return await this.repository.finish(job, this.review(job, "EIS_SUBMIT_ID_MISSING"))
				const started = Date.parse(job.reconciliationStartedAt ?? job.submittedAt ?? job.createdAt)
				if (!Number.isFinite(started) || this.options.now() - started > this.options.maxAwaitMs)
					return await this.repository.finish(
						job,
						this.review(job, "EIS_RECONCILIATION_REVIEW_REQUIRED")
					)
			} else {
				const submitId = job.submitId ?? this.transport.createSubmitId(job)
				if (!submitId)
					return await this.repository.finish(job, {
						status: "configuration_required",
						code: "EIS_CONFIGURATION_REQUIRED",
						delayMs: null,
						reconcileRequired: false,
						incrementRetry: false,
					})
				if (!/^[A-Za-z0-9]{8}-\d{8}-[a-f0-9]{12}$/.test(submitId))
					return await this.repository.finish(job, this.review(job, "EIS_SUBMIT_ID_INVALID"))
				const ids = this.transport.prepareDocumentUids(job, submitId)
				if (ids.kind !== "ready")
					return await this.repository.finish(job, {
						...this.review(job, sanitizedEisCode(ids.code)),
						status: ids.kind,
					})
				const documentUids = canonicalEisDocumentUids(ids.documentUids)
				if (!documentUids)
					return await this.repository.finish(
						job,
						this.review(job, "EIS_DOCUMENT_IDENTITIES_INVALID")
					)
				// A failed/expired fence must never proceed to the remote POST.
				const prepared = await this.repository.prepareSubmission(job, submitId, documentUids)
				if (prepared === false) return false
				if (prepared !== true)
					return await this.repository.finish(
						job,
						this.review(
							job,
							prepared === "uid_conflict"
								? "EIS_DOCUMENT_UID_ALREADY_RESERVED"
								: "EIS_DOCUMENT_UID_SET_MISMATCH"
						)
					)
				job.submitId = submitId
				job.documentUids = documentUids
				job.submittedAt ??= new Date(this.options.now()).toISOString()
				job.reconciliationStartedAt ??= new Date(this.options.now()).toISOString()
				job.reconcileRequired = true
				dispatched = true
			}
			result = await this.request(job)
		} catch {
			// Includes an uncertain POST, a deadline, or a transport exception. Never
			// expose provider errors or turn a committed invoice into a posting failure.
			result = { kind: "retry", code: "EIS_TRANSPORT_UNAVAILABLE", ambiguous: dispatched }
		}
		return this.repository.finish(job, this.completion(job, result, dispatched))
	}

	private async request(job: EisJob): Promise<EisTransportResult> {
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		try {
			return await Promise.race([
				new Promise<never>((_resolve, reject) => {
					timer = setTimeout(() => {
						controller.abort()
						reject(new Error("EIS_REQUEST_TIMEOUT"))
					}, this.options.timeoutMs)
				}),
				job.action === "inquiry"
					? this.transport.inquire(job, controller.signal)
					: this.transport.submit(job, controller.signal),
			])
		} finally {
			if (timer) clearTimeout(timer)
			controller.abort()
		}
	}

	private review(job: EisJob, code: string): EisCompletion {
		return {
			status: "needs_review",
			code,
			delayMs: null,
			reconcileRequired: job.reconcileRequired,
			incrementRetry: false,
		}
	}

	private completion(job: EisJob, result: EisTransportResult, dispatched: boolean): EisCompletion {
		const documentResults = sanitizedEisDocumentResults(result.documentResults)
		if (!documentResults) return this.review(job, "EIS_DOCUMENT_RESULT_INVALID")
		const assigned = job.documentUids
		if (
			assigned &&
			(documentResults.some(row => !assigned.includes(row.invoiceUid)) ||
				(result.kind === "accepted" &&
					(documentResults.length !== assigned.length ||
						documentResults.some(row => row.status !== "accepted"))))
		)
			return this.review(job, "EIS_DOCUMENT_UID_RESULT_MISMATCH")
		const retryAfter = result.retryAfterMs ?? 0
		if (!Number.isFinite(retryAfter) || retryAfter < 0 || retryAfter > 86_400_000)
			return this.review(job, "EIS_RETRY_AFTER_REVIEW_REQUIRED")
		const common = {
			code: sanitizedEisCode(result.code),
			httpStatus: result.httpStatus,
			remoteReference: result.remoteReference,
			providerRespondedAt: result.providerRespondedAt,
			delayMs: null,
			reconcileRequired: dispatched,
			incrementRetry: false,
			documentResults,
		}
		if (
			documentResults.some(row => row.status === "accepted") &&
			(result.kind === "rejected" || documentResults.some(row => row.status === "rejected"))
		)
			return { ...common, status: "needs_review", code: "EIS_PARTIALLY_ACCEPTED" }
		switch (result.kind) {
			case "accepted":
				return { ...common, status: "accepted" }
			case "rejected":
				return { ...common, status: "rejected" }
			case "configuration_required":
				return {
					...common,
					status: "configuration_required",
					reconcileRequired:
						job.action === "inquiry" ? dispatched : dispatched && result.ambiguous !== false,
				}
			case "needs_review":
				return { ...common, status: "needs_review" }
			case "pending":
				return {
					...common,
					status: "awaiting_result",
					delayMs: Math.max(1_000, this.options.pendingDelayMs, retryAfter),
				}
			case "not_found":
				// Only the official explicit inquiry result FRS001 can authorize a
				// resend. A generic 404/timeout/retry cannot clear uncertainty.
				if (job.action !== "inquiry" || result.code !== "EIS_SUBMIT_NOT_FOUND")
					return this.review(job, "EIS_UNVERIFIED_RESEND_BLOCKED")
				if (this.options.now() - Date.parse(job.submittedAt ?? job.createdAt) > 86_400_000)
					return {
						...common,
						status: "needs_review",
						code: "EIS_RESULT_HISTORY_REVIEW_REQUIRED",
						reconcileRequired: true,
					}
				break
			case "retry":
				break
			default:
				return this.review(job, "EIS_RESPONSE_UNRECOGNIZED")
		}
		const reconcileRequired =
			result.kind === "not_found"
				? false
				: job.action === "inquiry"
					? dispatched
					: dispatched && result.ambiguous !== false
		if (job.retryCount + 1 >= this.options.maxRetries)
			return {
				...common,
				status: "needs_review",
				code: "EIS_RETRY_LIMIT_REACHED",
				reconcileRequired,
				incrementRetry: true,
			}
		return {
			...common,
			status: "retry",
			reconcileRequired,
			incrementRetry: true,
			delayMs: eisRetryDelay(
				job.retryCount,
				this.options.random(),
				this.options.baseDelayMs,
				this.options.maxDelayMs,
				retryAfter
			),
		}
	}
}

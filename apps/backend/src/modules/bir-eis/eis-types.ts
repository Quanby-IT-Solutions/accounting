export const EIS_STATUSES = [
	"queued",
	"configuration_required",
	"sending",
	"awaiting_result",
	"retry",
	"accepted",
	"rejected",
	"needs_review",
] as const
export type EisStatus = (typeof EIS_STATUSES)[number]
export type EisAction = "submit" | "inquiry"
export type EisDocumentResult = {
	invoiceUid: string
	status: "accepted" | "rejected"
	code: string
}
export type EisOutcome =
	| "accepted"
	| "rejected"
	| "pending"
	| "retry"
	| "configuration_required"
	| "needs_review"
	| "not_found"

export type EisTransportResult = {
	kind: EisOutcome
	/** A machine code only. Provider messages, credentials and response bodies are never persisted. */
	code: string
	httpStatus?: number
	remoteReference?: string
	providerRespondedAt?: string
	retryAfterMs?: number
	/** False only when the transport can prove that the invoice POST was not accepted. */
	ambiguous?: boolean
	documentResults?: EisDocumentResult[]
}

export type EisJob = {
	id: string
	companyId: string
	invoiceId: number
	documentNo: string
	eventType: "invoice_posted"
	environment: "certification"
	snapshot: Record<string, unknown>
	payloadHash: string
	documentUids?: string[]
	submitId: string | null
	submittedAt: string | null
	reconciliationStartedAt: string | null
	status: EisStatus
	action: EisAction
	attemptCount: number
	retryCount: number
	reconcileRequired: boolean
	leaseToken: string
	leaseUntil: string
	createdAt: string
}

export type EisDocumentUidPreparation =
	| { kind: "ready"; documentUids: string[] }
	| { kind: "configuration_required" | "needs_review"; code: string }

export interface EisTransport {
	/** Pure configuration/ID preparation; no network calls. */
	createSubmitId(job: EisJob): string | null
	prepareDocumentUids(job: EisJob, submitId: string): EisDocumentUidPreparation
	submit(job: EisJob, signal: AbortSignal): Promise<EisTransportResult>
	inquire(job: EisJob, signal: AbortSignal): Promise<EisTransportResult>
}

export type EisCompletion = {
	status: Exclude<EisStatus, "queued" | "sending">
	code: string
	httpStatus?: number
	remoteReference?: string
	providerRespondedAt?: string
	delayMs: number | null
	reconcileRequired: boolean
	incrementRetry: boolean
	documentResults?: EisDocumentResult[]
}

export interface EisRepository {
	claim(companyId?: string): Promise<EisJob | null>
	/** Fences the lease and records the stable ID/uncertainty before any invoice POST. */
	prepareSubmission(
		job: EisJob,
		submitId: string,
		documentUids: string[]
	): Promise<boolean | "uid_conflict" | "uid_mismatch">
	finish(job: EisJob, result: EisCompletion): Promise<boolean>
}

export type EisSubmissionSummary = {
	id: string
	invoiceId: number
	documentNo: string
	environment: "certification"
	status: EisStatus
	attemptCount: number
	nextRetryAt: string | null
	submitId: string | null
	submittedAt: string | null
	acceptedAt: string | null
	lastError: string | null
	createdAt: string
	updatedAt: string
}

export type EisAttempt = {
	id: string
	action: EisAction
	attemptNo: number
	status: string
	httpStatus: number | null
	startedAt: string
	preparedAt?: string | null
	isRetransmission?: boolean | null
	completedAt: string | null
	error: string | null
	resultCode?: string | null
	acknowledgmentId?: string | null
	acknowledgedAt?: string | null
	providerRespondedAt?: string | null
	rejectionMessage?: string | null
	documentResults: EisDocumentResult[]
}

export type EisSubmissionDetail = { submission: EisSubmissionSummary; attempts: EisAttempt[] }

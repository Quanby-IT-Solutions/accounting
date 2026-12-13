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

export interface EisTransport {
	/** Pure configuration/ID preparation; no network calls. */
	createSubmitId(job: EisJob): string | null
	submit(job: EisJob, signal: AbortSignal): Promise<EisTransportResult>
	inquire(job: EisJob, signal: AbortSignal): Promise<EisTransportResult>
}

export type EisCompletion = {
	status: Exclude<EisStatus, "queued" | "sending">
	code: string
	httpStatus?: number
	remoteReference?: string
	delayMs: number | null
	reconcileRequired: boolean
	incrementRetry: boolean
	documentResults?: EisDocumentResult[]
}

export interface EisRepository {
	claim(companyId?: string): Promise<EisJob | null>
	/** Fences the lease and records the stable ID/uncertainty before any invoice POST. */
	prepareSubmission(job: EisJob, submitId: string): Promise<boolean>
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
	completedAt: string | null
	error: string | null
	documentResults: EisDocumentResult[]
}

export type EisSubmissionDetail = {
	submission: EisSubmissionSummary
	acknowledgmentId: string | null
	attempts: EisAttempt[]
}

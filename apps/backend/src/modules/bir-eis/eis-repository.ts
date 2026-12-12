import { createHash, randomUUID } from "node:crypto"
import { sql, type SQL } from "drizzle-orm"

import { eisValidationMessage } from "./eis-result-messages"
import { isStandaloneEisAuthorized } from "./eis-standalone-policy"
import {
	EIS_STATUSES,
	type EisAttempt,
	type EisCompletion,
	type EisDocumentResult,
	type EisJob,
	type EisRepository,
	type EisStatus,
	type EisSubmissionDetail,
	type EisSubmissionSummary,
} from "./eis-types"

export type EisExecutor = { execute(query: SQL): PromiseLike<unknown> }
type Row = Record<string, unknown>
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const SUBMIT_ID = /^[A-Za-z0-9]{8}-\d{8}-[a-f0-9]{12}$/
const EIS_DOCUMENT_UID = /^\d{8}[A-Za-z0-9]{16}$/
const EIS_ACK_ID = /^BIR-[A-Za-z0-9-]{1,120}$/
const rows = (result: unknown): Row[] =>
	Array.isArray(result) ? result : ((result as { rows?: Row[] } | null)?.rows ?? [])
const time = (value: unknown) =>
	value === null || value === undefined ? null : new Date(value as string | Date).toISOString()

export function canonicalEisDocumentUids(input: unknown): string[] | null {
	if (!Array.isArray(input) || !input.length || input.length > 100) return null
	const ids = new Set<string>()
	for (const value of input) {
		if (typeof value !== "string" || !EIS_DOCUMENT_UID.test(value) || ids.has(value)) return null
		ids.add(value)
	}
	return [...ids].sort()
}

function isEisDocumentUidCollision(error: unknown) {
	const outer = error as { code?: string; constraint?: string; cause?: unknown } | null
	const database = (outer?.cause ?? outer) as { code?: string; constraint?: string } | null
	return database?.code === "23505" && database.constraint === "eis_document_uids_pkey"
}

/** Stable JSON for immutable payload identity; never log the JSON or hash inputs. */
export function canonicalEisJson(value: unknown): string {
	if (value === null || typeof value === "string" || typeof value === "boolean")
		return JSON.stringify(value)
	if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value)
	if (Array.isArray(value)) return `[${value.map(canonicalEisJson).join(",")}]`
	if (
		value &&
		typeof value === "object" &&
		[Object.prototype, null].includes(Object.getPrototypeOf(value))
	)
		return `{${Object.entries(value)
			.filter(([, item]) => item !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([key, item]) => `${JSON.stringify(key)}:${canonicalEisJson(item)}`)
			.join(",")}}`
	throw new Error("EIS_SNAPSHOT_INVALID")
}

export const eisPayloadHash = (snapshot: Record<string, unknown>) =>
	createHash("sha256").update(canonicalEisJson(snapshot)).digest("hex")

export function sanitizedEisCode(code: unknown): string {
	return typeof code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(code)
		? code
		: "EIS_TRANSPORT_ERROR"
}

export function sanitizedEisDocumentResults(input: unknown): EisDocumentResult[] | null {
	if (input === undefined) return []
	if (!Array.isArray(input) || input.length > 100) return null
	const seen = new Set<string>()
	const result: EisDocumentResult[] = []
	for (const value of input) {
		if (
			!value ||
			typeof value !== "object" ||
			typeof value.invoiceUid !== "string" ||
			!/^[A-Za-z0-9]{24}$/.test(value.invoiceUid) ||
			seen.has(value.invoiceUid) ||
			!["accepted", "rejected"].includes(value.status) ||
			typeof value.code !== "string" ||
			!/^(?:SUC|SYN|ERR)[0-9]{3}$/.test(value.code) ||
			(value.status === "accepted"
				? value.code !== "SUC001"
				: !/^(?:SYN|ERR)[0-9]{3}$/.test(value.code))
		)
			return null
		seen.add(value.invoiceUid)
		result.push({ invoiceUid: value.invoiceUid, status: value.status, code: value.code })
	}
	return result
}

export async function enqueueEisSubmission(
	tx: EisExecutor,
	input: {
		companyId: string
		invoiceId: number
		documentNo: string
		snapshot: Record<string, unknown>
		payloadHash?: string
		eventType?: "invoice_posted"
		environment?: "certification"
	}
): Promise<string | null> {
	if (!isStandaloneEisAuthorized()) return null
	if (
		!input.companyId ||
		!Number.isSafeInteger(input.invoiceId) ||
		input.invoiceId <= 0 ||
		!input.documentNo.trim() ||
		input.documentNo.length > 128 ||
		(input.environment !== undefined && input.environment !== "certification") ||
		(input.eventType !== undefined && input.eventType !== "invoice_posted") ||
		!input.snapshot ||
		Array.isArray(input.snapshot)
	)
		throw new Error("EIS_SOURCE_INVALID")
	const serialized = canonicalEisJson(input.snapshot)
	if (Buffer.byteLength(serialized) > 1024 * 1024) throw new Error("EIS_SNAPSHOT_TOO_LARGE")
	const payloadHash = createHash("sha256").update(serialized).digest("hex")
	if (input.payloadHash !== undefined && input.payloadHash !== payloadHash)
		throw new Error("EIS_PAYLOAD_HASH_MISMATCH")
	const inserted = rows(
		await tx.execute(sql`
		INSERT INTO public.eis_submissions(id,company_id,invoice_id,document_no,event_type,environment,snapshot,payload_hash)
		SELECT ${randomUUID()}::uuid, i.company_id, i.id, ${input.documentNo}, 'invoice_posted', 'certification', ${serialized}::jsonb, ${payloadHash}
		FROM public.sales_invoice i WHERE i.id=${input.invoiceId} AND i.company_id=${input.companyId} AND i.invoice_no=${input.documentNo}
		AND i.status IN ('posted','paid','partially_paid') AND coalesce(i.record_origin,'system_issued')='system_issued'
		ON CONFLICT(company_id,invoice_id,event_type,environment) DO NOTHING RETURNING id
	`)
	)[0]
	if (inserted) return String(inserted.id)
	const existing = rows(
		await tx.execute(sql`
		SELECT id,payload_hash FROM public.eis_submissions WHERE company_id=${input.companyId}
		AND invoice_id=${input.invoiceId} AND event_type='invoice_posted' AND environment='certification'
	`)
	)[0]
	if (!existing) throw new Error("EIS_POSTED_SOURCE_REQUIRED")
	if (existing.payload_hash !== payloadHash) throw new Error("EIS_EXISTING_SNAPSHOT_CONFLICT")
	return String(existing.id)
}

const SUMMARY = sql`id,invoice_id,document_no,environment,status,attempt_count,next_retry_at,submit_id,submitted_at,accepted_at,last_error,created_at,updated_at`
function summary(row: Row): EisSubmissionSummary {
	if (!EIS_STATUSES.includes(row.status as EisSubmissionSummary["status"]))
		throw new Error("EIS_STATE_INVALID")
	return {
		id: String(row.id),
		invoiceId: Number(row.invoice_id),
		documentNo: String(row.document_no),
		environment: "certification",
		status: row.status as EisSubmissionSummary["status"],
		attemptCount: Number(row.attempt_count),
		nextRetryAt: time(row.next_retry_at),
		submitId: typeof row.submit_id === "string" ? row.submit_id : null,
		submittedAt: time(row.submitted_at),
		acceptedAt: time(row.accepted_at),
		lastError: typeof row.last_error === "string" ? sanitizedEisCode(row.last_error) : null,
		createdAt: time(row.created_at)!,
		updatedAt: time(row.updated_at)!,
	}
}

export class PgEisRepository implements EisRepository {
	constructor(
		private readonly db: EisExecutor,
		private readonly leaseMs = 90_000
	) {
		if (!Number.isSafeInteger(leaseMs) || leaseMs < 5_000 || leaseMs > 600_000)
			throw new Error("EIS_LEASE_INVALID")
	}

	async claim(companyId?: string): Promise<EisJob | null> {
		if (!isStandaloneEisAuthorized()) return null
		const token = randomUUID()
		const scope = companyId === undefined ? sql`` : sql`AND company_id=${companyId}`
		const row = rows(
			await this.db.execute(sql`
			WITH candidate AS (
				SELECT id FROM public.eis_submissions WHERE (
				(status IN ('queued','retry','awaiting_result') AND next_retry_at<=now())
				OR (status='sending' AND lease_until<=now())) ${scope}
				ORDER BY coalesce(next_retry_at,lease_until),created_at,id FOR UPDATE SKIP LOCKED LIMIT 1
			), claimed AS (
				UPDATE public.eis_submissions s SET status='sending',lease_token=${token}::uuid,
				lease_until=now()+${this.leaseMs}*interval '1 millisecond',next_retry_at=NULL,
				attempt_count=attempt_count+1,updated_at=now() FROM candidate c WHERE s.id=c.id RETURNING s.*
			), logged AS (
				INSERT INTO public.eis_submission_attempts(id,submission_id,company_id,action,attempt_no,status,started_at)
				SELECT ${randomUUID()}::uuid,id,company_id,CASE WHEN reconcile_required THEN 'inquiry' ELSE 'submit' END,attempt_count,'started',now()
				FROM claimed RETURNING submission_id
			) SELECT c.* FROM claimed c JOIN logged l ON l.submission_id=c.id
		`)
		)[0]
		if (!row) return null
		if (!row.snapshot || typeof row.snapshot !== "object" || Array.isArray(row.snapshot))
			throw new Error("EIS_SNAPSHOT_INVALID")
		const documentUids =
			row.document_uids === null || row.document_uids === undefined
				? undefined
				: canonicalEisDocumentUids(row.document_uids)
		if (documentUids === null) throw new Error("EIS_DOCUMENT_IDENTITIES_INVALID")
		return {
			id: String(row.id),
			companyId: String(row.company_id),
			invoiceId: Number(row.invoice_id),
			documentNo: String(row.document_no),
			eventType: "invoice_posted",
			environment: "certification",
			snapshot: row.snapshot as Record<string, unknown>,
			payloadHash: String(row.payload_hash),
			...(documentUids ? { documentUids } : {}),
			submitId: typeof row.submit_id === "string" ? row.submit_id : null,
			status: "sending",
			submittedAt: time(row.submitted_at),
			reconciliationStartedAt: time(row.reconciliation_started_at),
			action: row.reconcile_required ? "inquiry" : "submit",
			attemptCount: Number(row.attempt_count),
			retryCount: Number(row.retry_count),
			reconcileRequired: Boolean(row.reconcile_required),
			leaseToken: token,
			leaseUntil: time(row.lease_until)!,
			createdAt: time(row.created_at)!,
		}
	}

	async prepareSubmission(
		job: EisJob,
		submitId: string,
		documentUids: string[]
	): Promise<boolean | "uid_conflict" | "uid_mismatch"> {
		if (!isStandaloneEisAuthorized()) return false
		if (!SUBMIT_ID.test(submitId)) return false
		const ids = canonicalEisDocumentUids(documentUids)
		if (!ids || ids.some(id => id.slice(8, 16) !== submitId.slice(0, 8))) return "uid_mismatch"
		const serialized = JSON.stringify(ids)
		try {
			const row = rows(
				await this.db.execute(sql`
				WITH eligible AS MATERIALIZED (
					SELECT s.id,s.document_uids,a.id AS attempt_id,s.submitted_at IS NOT NULL AS is_retransmission
					FROM public.eis_submissions s
					JOIN public.eis_submission_attempts a ON a.submission_id=s.id AND a.company_id=s.company_id
						AND a.attempt_no=s.attempt_count AND a.status='started' AND a.action='submit'
					WHERE s.id=${job.id}::uuid AND s.company_id=${job.companyId} AND s.lease_token=${job.leaseToken}::uuid
						AND s.lease_until>now() AND s.status='sending' AND NOT s.reconcile_required
						AND (s.submit_id IS NULL OR s.submit_id=${submitId})
						AND NOT EXISTS(SELECT 1 FROM public.eis_submission_attempts a WHERE a.submission_id=s.id AND a.document_results @> '[{"status":"accepted"}]'::jsonb)
					FOR UPDATE OF s
				), requested AS (
					SELECT jsonb_array_elements_text(${serialized}::jsonb) AS uid
				), ownership AS (
					SELECT count(r.invoice_uid) FILTER (WHERE r.submission_id=e.id) AS owned,
						count(r.invoice_uid) FILTER (WHERE r.submission_id IS DISTINCT FROM e.id) AS conflicts,
						(SELECT count(*) FROM public.eis_document_uids prior WHERE prior.submission_id=(SELECT id FROM eligible)) AS registered
					FROM eligible e CROSS JOIN requested q LEFT JOIN public.eis_document_uids r ON r.invoice_uid=q.uid
				), reserved AS (
					INSERT INTO public.eis_document_uids(invoice_uid,submission_id)
					SELECT q.uid,e.id FROM eligible e CROSS JOIN requested q CROSS JOIN ownership o
					WHERE e.document_uids IS NULL AND o.conflicts=0 AND o.owned=o.registered
						AND NOT EXISTS (SELECT 1 FROM public.eis_document_uids r WHERE r.invoice_uid=q.uid)
					ORDER BY q.uid RETURNING invoice_uid
				), prepared AS (
					UPDATE public.eis_submissions s SET document_uids=coalesce(s.document_uids,${serialized}::jsonb),
						submit_id=${submitId},reconcile_required=true,submitted_at=coalesce(s.submitted_at,now()),
						reconciliation_started_at=coalesce(s.reconciliation_started_at,now()),updated_at=now()
					FROM eligible e CROSS JOIN ownership o WHERE s.id=e.id AND o.conflicts=0 AND o.owned=o.registered AND (
						(e.document_uids IS NULL AND o.owned+(SELECT count(*) FROM reserved)=${ids.length}) OR
						(e.document_uids=${serialized}::jsonb AND o.owned=${ids.length})
					) RETURNING e.attempt_id,e.is_retransmission
				), recorded AS (
					INSERT INTO public.eis_dispatch_events(attempt_id,is_retransmission,prepared_at)
					SELECT attempt_id,is_retransmission,now() FROM prepared RETURNING attempt_id
				)
				SELECT CASE
					WHEN EXISTS (SELECT 1 FROM recorded) THEN 'prepared'
					WHEN NOT EXISTS (SELECT 1 FROM eligible) THEN 'unavailable'
					WHEN conflicts>0 THEN 'uid_conflict'
					ELSE 'uid_mismatch' END AS outcome FROM ownership
			`)
			)[0]
			if (row?.outcome === "uid_conflict" || row?.outcome === "uid_mismatch") return row.outcome
			return row?.outcome === "prepared"
		} catch (error) {
			// A concurrent claimant may win the unique UID race after this statement's snapshot.
			// PostgreSQL rolls the entire statement back, including any other reserved class IDs.
			if (isEisDocumentUidCollision(error)) return "uid_conflict"
			throw error
		}
	}

	async finish(job: EisJob, result: EisCompletion): Promise<boolean> {
		if (!isStandaloneEisAuthorized()) return false
		const documentResults = sanitizedEisDocumentResults(result.documentResults)
		if (!documentResults) throw new Error("EIS_DOCUMENT_RESULT_INVALID")
		const code = sanitizedEisCode(result.code)
		const httpStatus =
			Number.isInteger(result.httpStatus) && result.httpStatus! >= 100 && result.httpStatus! <= 599
				? result.httpStatus!
				: null
		const remote =
			result.remoteReference && /^[A-Za-z0-9_.:-]{1,128}$/.test(result.remoteReference)
				? result.remoteReference
				: null
		const acknowledgmentId = remote && EIS_ACK_ID.test(remote) ? remote : null
		const providerRespondedAt =
			result.providerRespondedAt &&
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(result.providerRespondedAt) &&
			Number.isFinite(Date.parse(result.providerRespondedAt))
				? result.providerRespondedAt
				: null
		const rejected = documentResults.find(row => row.status === "rejected")
		const rejectionMessage =
			result.status === "rejected" || rejected
				? (eisValidationMessage(code) ?? eisValidationMessage(rejected?.code))
				: null
		const delay =
			result.delayMs === null
				? null
				: Math.min(86_400_000, Math.max(1_000, Math.round(result.delayMs)))
		if (delay !== null && !Number.isFinite(delay)) throw new Error("EIS_RETRY_DELAY_INVALID")
		const failed = !["accepted", "awaiting_result"].includes(result.status)
		return (
			rows(
				await this.db.execute(sql`
			WITH owned AS (
				UPDATE public.eis_submissions SET status=${result.status},last_error=${failed ? code : null},
				reconcile_required=${result.reconcileRequired},reconciliation_started_at=CASE WHEN ${result.reconcileRequired} THEN reconciliation_started_at ELSE NULL END,retry_count=retry_count+${result.incrementRetry ? 1 : 0},
				next_retry_at=CASE WHEN ${delay}::bigint IS NULL THEN NULL ELSE now()+${delay}::bigint*interval '1 millisecond' END,
				remote_reference=coalesce(${remote},remote_reference),accepted_at=CASE WHEN ${result.status}='accepted' THEN now() ELSE accepted_at END,
				lease_token=NULL,lease_until=NULL,updated_at=now()
				WHERE id=${job.id}::uuid AND company_id=${job.companyId} AND lease_token=${job.leaseToken}::uuid
				AND lease_until>now() AND status='sending' RETURNING id,company_id,attempt_count,document_uids
			), logged AS (
				INSERT INTO public.eis_submission_attempts(id,submission_id,company_id,action,attempt_no,status,http_status,code,started_at,completed_at,
					document_results,acknowledgment_id,acknowledged_at,provider_responded_at,rejection_message)
				SELECT ${randomUUID()}::uuid,o.id,o.company_id,${job.action},o.attempt_count,${result.status},${httpStatus},${code},s.started_at,now(),
					${JSON.stringify(documentResults)}::jsonb,${acknowledgmentId},CASE WHEN ${acknowledgmentId}::text IS NOT NULL THEN now() END,
					${providerRespondedAt}::timestamptz,${rejectionMessage}
				FROM owned o JOIN public.eis_submission_attempts s ON s.submission_id=o.id AND s.attempt_no=o.attempt_count AND s.status='started'
				RETURNING submission_id,document_results
			), observed_legacy AS (
				INSERT INTO public.eis_document_uids(invoice_uid,submission_id)
				SELECT r.value->>'invoiceUid',o.id FROM owned o JOIN logged l ON l.submission_id=o.id
					CROSS JOIN LATERAL jsonb_array_elements(l.document_results) r
				WHERE o.document_uids IS NULL AND r.value->>'invoiceUid' ~ '^[0-9]{8}[A-Za-z0-9]{16}$'
				ORDER BY r.value->>'invoiceUid'
				ON CONFLICT(invoice_uid) DO NOTHING
			) SELECT id FROM owned WHERE EXISTS(SELECT 1 FROM logged)
		`)
			).length === 1
		)
	}

	async list(
		companyId: string,
		input: { invoiceId?: number; limit?: number; status?: EisStatus } = {}
	): Promise<EisSubmissionSummary[]> {
		const limit = Math.min(100, Math.max(1, Number.isInteger(input.limit) ? input.limit! : 50))
		const filter = input.invoiceId === undefined ? sql`` : sql`AND invoice_id=${input.invoiceId}`
		const status = input.status === undefined ? sql`` : sql`AND status=${input.status}`
		return rows(
			await this.db.execute(
				sql`SELECT ${SUMMARY} FROM public.eis_submissions WHERE company_id=${companyId} ${filter} ${status} ORDER BY created_at DESC,id DESC LIMIT ${limit}`
			)
		).map(summary)
	}

	async detail(companyId: string, id: string): Promise<EisSubmissionDetail | null> {
		if (!UUID.test(id)) return null
		const row = rows(
			await this.db.execute(
				sql`SELECT ${SUMMARY} FROM public.eis_submissions WHERE company_id=${companyId} AND id=${id}::uuid`
			)
		)[0]
		if (!row) return null
		const attempts: EisAttempt[] = rows(
			await this.db.execute(sql`
			SELECT s.id,s.action,s.attempt_no,coalesce(c.status,s.status) AS status,c.http_status,s.started_at,c.completed_at,c.code,c.document_results,
				c.acknowledgment_id,c.acknowledged_at,c.provider_responded_at,c.rejection_message,d.prepared_at,d.is_retransmission
			FROM public.eis_submission_attempts s LEFT JOIN public.eis_submission_attempts c
			ON c.submission_id=s.submission_id AND c.company_id=s.company_id AND c.attempt_no=s.attempt_no AND c.status<>'started'
			LEFT JOIN public.eis_dispatch_events d ON d.attempt_id=s.id
			WHERE s.company_id=${companyId} AND s.submission_id=${id}::uuid AND s.status='started'
			ORDER BY s.attempt_no DESC LIMIT 100
		`)
		).map(attempt => ({
			id: String(attempt.id),
			action: attempt.action as EisAttempt["action"],
			attemptNo: Number(attempt.attempt_no),
			status: String(attempt.status),
			httpStatus:
				attempt.http_status === null || attempt.http_status === undefined
					? null
					: Number(attempt.http_status),
			startedAt: time(attempt.started_at)!,
			preparedAt: time(attempt.prepared_at),
			isRetransmission:
				typeof attempt.is_retransmission === "boolean" ? attempt.is_retransmission : null,
			completedAt: time(attempt.completed_at),
			resultCode:
				attempt.code === null || attempt.code === undefined ? null : sanitizedEisCode(attempt.code),
			acknowledgmentId:
				typeof attempt.acknowledgment_id === "string" ? attempt.acknowledgment_id : null,
			acknowledgedAt: time(attempt.acknowledged_at),
			providerRespondedAt: time(attempt.provider_responded_at),
			rejectionMessage:
				typeof attempt.rejection_message === "string" ? attempt.rejection_message : null,
			error:
				attempt.code === null ||
				attempt.code === undefined ||
				["accepted", "awaiting_result"].includes(String(attempt.status))
					? null
					: sanitizedEisCode(attempt.code),
			documentResults: sanitizedEisDocumentResults(attempt.document_results ?? []) ?? [],
		}))
		return { submission: summary(row), attempts }
	}

	/** Explicit authorized operator retry; accepted/rejected payloads cannot be resubmitted. */
	async retry(companyId: string, id: string, actorId?: string): Promise<boolean> {
		if (!isStandaloneEisAuthorized()) return false
		if (!UUID.test(id)) return false
		return (
			rows(
				await this.db.execute(sql`
			WITH retried AS (
				UPDATE public.eis_submissions SET status=CASE WHEN reconcile_required THEN 'awaiting_result' ELSE 'queued' END,
				retry_count=0,next_retry_at=now(),last_error=NULL,updated_at=now()
				,reconciliation_started_at=CASE WHEN reconcile_required THEN now() ELSE NULL END
				WHERE company_id=${companyId} AND id=${id}::uuid AND status IN ('configuration_required','retry','awaiting_result','needs_review')
				AND NOT EXISTS(SELECT 1 FROM public.eis_submission_attempts a WHERE a.submission_id=eis_submissions.id AND a.document_results @> '[{"status":"accepted"}]'::jsonb)
				RETURNING id,status
			), logged AS (
				INSERT INTO public.audit_logs(company_id,user_id,action,module,entity_name,entity_id,activity,new_values,created_at)
				SELECT ${companyId},${actorId ?? null},'update','bir_eis','eis_submission',id::text,'Requested EIS transmission retry',jsonb_build_object('status',status),now()
				FROM retried RETURNING entity_id
			) SELECT id FROM retried WHERE EXISTS(SELECT 1 FROM logged)
		`)
			).length === 1
		)
	}

	/** Only call after verifying this company's certification credentials are ready. */
	async resumeConfigured(companyId: string): Promise<number> {
		if (!isStandaloneEisAuthorized()) return 0
		return rows(
			await this.db.execute(sql`
			UPDATE public.eis_submissions SET status=CASE WHEN reconcile_required THEN 'awaiting_result' ELSE 'queued' END,
			retry_count=0,next_retry_at=now(),last_error=NULL,updated_at=now()
			WHERE company_id=${companyId} AND status='configuration_required' RETURNING id
		`)
		).length
	}
}

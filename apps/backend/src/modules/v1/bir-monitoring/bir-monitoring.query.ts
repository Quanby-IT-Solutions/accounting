import { sql, type SQL } from "drizzle-orm"

import type { VatOnLocalSalesSummary } from "@repo/contracts"

import {
	issuedInvoiceArchiveIdentity,
	issuedInvoicePdfReady,
	originalIssuedInvoiceArchive,
} from "./bir-monitoring-issued-invoice"

export const BIR_MONITORING_KINDS = [
	"invoices",
	"adjustments",
	"payments",
	"archive",
	"audit",
	"delivery",
	"transmission",
	"monitoring",
	"continuity",
] as const
export const BIR_CONTINUITY_EXERCISE_TYPES = [
	"continuity",
	"backup",
	"failover",
	"recovery",
	"incident-response",
] as const
export const BIR_MONITORING_PAGE_SIZE = 50
export const BIR_MONITORING_MAX_PAGE = 42_949_672

export type BirMonitoringKind = (typeof BIR_MONITORING_KINDS)[number]
export type BirContinuityExerciseType = (typeof BIR_CONTINUITY_EXERCISE_TYPES)[number]
export type BirMonitoringQuery = {
	companyId: string
	year: number
	kind: BirMonitoringKind
	page: number
	status?: string
	exerciseType?: BirContinuityExerciseType
}
export type BirMonitoringTransmissionEvidence = {
	profile: "cas-v2.1" | "cas-v2.2"
	submissionId: string
	submitId: string | null
	payloadSha256?: string
	queuedAt?: string
	submittedAt?: string | null
	acceptedAt?: string | null
	attemptNo?: number
	action?: "submit" | "inquiry"
	attemptCount?: number
	retryCount?: number
	resultCode: string | null
	httpStatus?: number | null
	acknowledgmentId: string | null
	acknowledgedAt?: string | null
	providerRespondedAt?: string | null
	preparedAt?: string | null
	isRetransmission?: boolean | null
	completedAt?: string | null
	nextRetryAt?: string | null
	rejectionMessage?: string | null
	documentResults?: {
		invoiceUid: string
		status: "accepted" | "rejected"
		code: string
		message?: string | null
	}[]
}
export type BirMonitoringRecord = {
	id: string
	occurredAt: string
	reference: string
	status: string
	detail: string
	amount: string | null
	issuedInvoicePdfAvailable?: boolean
	issuedInvoiceJsonAvailable?: boolean
	salesData?: {
		branchId: number | null
		grossAmount: string | null
		discountAmount: string | null
		vatableSales: string | null
		vatExemptSales: string | null
		zeroRatedSales: string | null
		outputVat: string | null
		withholdingTax: string | null
		vatOnLocalSales?: VatOnLocalSalesSummary
	}
	archiveMetadata?: {
		invoiceId: number
		paymentId: number | null
		kind: string
		event: string
		byteSize: number | null
		pdfSha256: string | null
		readyAt: string | null
	}
	auditEvidence?: {
		actorId: string | null
		actorRole: string | null
		branchId: number | null
		terminalId: number | null
		activity: string
	}
	creditMemoPdfAvailable?: boolean
	transmissionEvidence?: BirMonitoringTransmissionEvidence
	continuityEvidence?: {
		exerciseType: BirContinuityExerciseType
		performedOn: string
		result: "pass" | "partial" | "fail"
		planVersion: string
		evidenceReference: string
		recordedAt: string
		recordedBy: string | null
	}
}

// The immutable adjustment must belong to the same sale and branch as its posted source.
const postedCreditMemoEvidence = sql`
	d.document_type='sales_return' AND d.source_module='sales-returns'
	AND NULLIF(BTRIM(d.original_document_no),'') IS NOT NULL
	AND EXISTS (
		SELECT 1 FROM public.sales_invoice i
		JOIN public.sales_returns r ON r.sales_invoice_id=i.id
		WHERE i.id=d.original_sales_invoice_id AND i.company_id=d.company_id
			AND i.branch_id IS NOT DISTINCT FROM d.branch_id AND i.status<>'draft'
			AND r.id::text=d.source_record_id AND r.returned_at > TIMESTAMP '1970-01-01 00:00:00'
	)
`

export function birMonitoringCreditMemoQuery(companyId: string, adjustmentId: number) {
	return sql`
		SELECT d.id, d.company_id AS "companyId", d.branch_id AS "branchId",
			d.terminal_id AS "terminalId", d.document_no AS "documentNo", d.document_type AS "documentType",
			d.original_document_no AS "originalDocumentNo", d.original_sales_invoice_id AS "invoiceId",
			d.original_sales_invoice_id AS "originalSalesInvoiceId",
			d.issued_at AT TIME ZONE 'UTC' AS "issuedAt", d.original_snapshot AS "originalSnapshot",
			d.adjustment_snapshot AS "adjustmentSnapshot"
		FROM public.adjustment_documents d
		JOIN public.companies c ON c.id=d.company_id
		WHERE d.company_id=${companyId} AND d.id=${adjustmentId}
			AND c.workspace_status IN ('active','archived') AND (${postedCreditMemoEvidence})
		LIMIT 1
	`
}

function continuityExerciseRows(
	companyId: string,
	firstDay: string,
	nextYear: string,
	exerciseType?: BirContinuityExerciseType
) {
	const typeFilter = exerciseType ? sql`AND facts.exercise_type = ${exerciseType}` : sql``
	return sql`
		SELECT 'exercise-' || a.id::text AS id,
			(exercise.day::timestamp AT TIME ZONE 'UTC') - interval '8 hours' AS at,
			facts.evidence_reference AS reference, facts.result AS status,
			CONCAT('Continuity exercise · ', facts.exercise_type, ' · ', facts.performed_on,
				' · Plan ', facts.plan_version) AS detail, NULL::text AS amount,
			jsonb_build_object(
				'exerciseType', facts.exercise_type, 'performedOn', facts.performed_on,
				'result', facts.result, 'planVersion', facts.plan_version,
				'evidenceReference', facts.evidence_reference, 'recordedBy', LEFT(a.user_id,180),
				'recordedAt', TO_CHAR(a.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
			) AS "continuityEvidence"
		FROM public.audit_logs a
		CROSS JOIN LATERAL (
			SELECT a.new_values->>'performedOn' AS performed_on,
				a.new_values->>'exerciseType' AS exercise_type, a.new_values->>'result' AS result,
				a.new_values->>'planVersion' AS plan_version,
				a.new_values->>'evidenceReference' AS evidence_reference
		) facts
		CROSS JOIN LATERAL (
			SELECT CASE WHEN facts.performed_on ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
				THEN (LEFT(facts.performed_on,7) || '-01')::date + (RIGHT(facts.performed_on,2)::int - 1)
				END AS day
		) exercise
		WHERE a.company_id = ${companyId} AND a.module='continuity-exercise'
			AND a.entity_name='continuity-exercise' AND a.action='create'
			AND facts.exercise_type = ANY(${sql.param(BIR_CONTINUITY_EXERCISE_TYPES)}::text[])
			AND facts.result IN ('pass','partial','fail')
			AND jsonb_typeof(a.new_values->'planVersion')='string'
			AND jsonb_typeof(a.new_values->'evidenceReference')='string'
			AND facts.plan_version ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
			AND facts.evidence_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'
			AND TO_CHAR(exercise.day,'YYYY-MM-DD') = facts.performed_on
			AND exercise.day >= ${firstDay}::date AND exercise.day < ${nextYear}::date
			${typeFilter}
	`
}

function sourceRows({ companyId, year, kind, exerciseType }: BirMonitoringQuery) {
	const firstDay = `${year}-01-01`
	const nextYear = `${year + 1}-01-01`
	const start = sql`${`${firstDay}T00:00:00+08:00`}::timestamptz`
	const end = sql`${`${nextYear}T00:00:00+08:00`}::timestamptz`
	const startUtc = sql`(${start} AT TIME ZONE 'UTC')`
	const endUtc = sql`(${end} AT TIME ZONE 'UTC')`

	switch (kind) {
		case "invoices":
			// Invoice dates are civil days encoded as midnight, unlike event timestamps.
			return sql`
				SELECT i.id::text AS id, i.transaction_date AT TIME ZONE 'UTC' AS at,
					COALESCE(NULLIF(BTRIM(i.invoice_no),''),i.receipt_no) AS reference,
					i.status::text AS status, i.document_type::text AS detail, i.net_amount::text AS amount,
					jsonb_build_object('branchId',i.branch_id,'grossAmount',i.gross_amount::text,
						'discountAmount',i.discount_amount::text,'vatableSales',i.vatable_amount::text,
						'vatExemptSales',i.vat_exempt_amount::text,'zeroRatedSales',i.zero_rated_amount::text,
						'outputVat',i.output_vat_amount::text,'withholdingTax',i.withholding_tax::text)
						|| CASE WHEN jsonb_typeof(d.snapshot->'receipt'->'vatOnLocalSales')='object'
							THEN jsonb_build_object('vatOnLocalSales',d.snapshot->'receipt'->'vatOnLocalSales')
							ELSE '{}'::jsonb END AS "salesData",
					${issuedInvoicePdfReady} AS "issuedInvoicePdfAvailable",
					(d.id IS NOT NULL) AS "issuedInvoiceJsonAvailable"
				FROM public.sales_invoice i
				LEFT JOIN LATERAL (${originalIssuedInvoiceArchive}) d ON (${issuedInvoiceArchiveIdentity})
				WHERE i.company_id = ${companyId} AND i.record_origin='system_issued'
					AND i.status <> 'draft' AND i.transaction_date >= ${firstDay}::date
					AND i.transaction_date < ${nextYear}::date
			`
		case "adjustments":
			return sql`
				SELECT d.id::text AS id, d.issued_at AT TIME ZONE 'UTC' AS at,
					d.document_no AS reference, 'issued'::text AS status,
					CONCAT(d.document_type::text, ' · Invoice ', d.original_document_no) AS detail,
					CASE WHEN d.adjustment_snapshot->>'adjustmentAmount' ~ '^-?[0-9]{1,14}([.][0-9]{1,2})?$'
						THEN d.adjustment_snapshot->>'adjustmentAmount' END AS amount,
					(${postedCreditMemoEvidence}) AS "creditMemoPdfAvailable"
				FROM public.adjustment_documents d
				WHERE d.company_id = ${companyId}
					AND d.issued_at >= ${startUtc} AND d.issued_at < ${endUtc}
			`
		case "payments":
			return sql`
				SELECT p.id::text AS id, p.received_at AT TIME ZONE 'UTC' AS at,
					COALESCE(NULLIF(BTRIM(i.invoice_no),''),i.receipt_no) AS reference,
					p.status::text AS status, p.payment_method::text AS detail, p.amount::text AS amount
				FROM public.sales_payments p JOIN public.sales_invoice i ON i.id=p.sales_invoice_id
				WHERE i.company_id = ${companyId}
					AND p.received_at >= ${startUtc} AND p.received_at < ${endUtc}
			`
		case "archive":
			return sql`
				SELECT d.id::text AS id, d.created_at AS at, d.document_number AS reference, d.status,
					CONCAT_WS(' · ', d.kind, d.event) AS detail, NULL::text AS amount,
					jsonb_build_object('invoiceId',d.invoice_id,'paymentId',d.payment_id,'kind',d.kind,
						'event',d.event,'byteSize',d.byte_size,'pdfSha256',d.pdf_sha256,
						'readyAt',TO_CHAR(d.ready_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS "archiveMetadata"
				FROM public.transaction_documents d
				WHERE d.company_id = ${companyId} AND d.created_at >= ${start} AND d.created_at < ${end}
			`
		case "audit":
			return sql`
				SELECT a.id::text AS id, a.created_at AT TIME ZONE 'UTC' AS at,
					CONCAT_WS(' ', a.entity_name, a.entity_id) AS reference,
					a.action::text AS status, a.module AS detail, NULL::text AS amount,
					jsonb_build_object('actorId',LEFT(a.user_id,128),'branchId',a.branch_id,'terminalId',a.terminal_id,
						'actorRole',CASE WHEN a.new_values->>'actorRole' ~ '^[A-Za-z0-9_-]{1,64}$'
							THEN a.new_values->>'actorRole' END,
						'activity',LEFT(a.activity,280)) AS "auditEvidence"
				FROM public.audit_logs a
				WHERE a.company_id = ${companyId} AND a.module <> 'bir-monitoring'
					AND a.created_at >= ${startUtc} AND a.created_at < ${endUtc}
			`
		case "delivery":
			return sql`
				SELECT e.id::text AS id, e.occurred_at AT TIME ZONE 'UTC' AS at,
					COALESCE(NULLIF(BTRIM(i.invoice_no),''),i.receipt_no,'Invoice ' || e.sales_invoice_id::text) AS reference,
					e.status, 'Buyer delivery event'::text AS detail, NULL::text AS amount
				FROM public.invoice_delivery_events e
				LEFT JOIN public.sales_invoice i ON i.id=e.sales_invoice_id AND i.company_id=e.company_id
				WHERE e.company_id = ${companyId} AND e.occurred_at >= ${startUtc} AND e.occurred_at < ${endUtc}
			`
		case "transmission":
			return sql`
				SELECT 'submission-' || e.id::text AS id, COALESCE(e.submitted_at,e.created_at) AS at,
					e.document_no AS reference, e.status,
					CONCAT_WS(' · ', 'CAS certification submission',
						'First dispatch prepared ' || TO_CHAR(e.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
						'Accepted ' || TO_CHAR(e.accepted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
					) AS detail, NULL::text AS amount,
					jsonb_build_object(
						'profile', e.snapshot->>'profile', 'submissionId', e.id, 'submitId', e.submit_id,
						'payloadSha256', e.payload_hash, 'queuedAt', e.created_at,
						'submittedAt', e.submitted_at, 'acceptedAt', e.accepted_at,
						'attemptCount', e.attempt_count, 'retryCount', e.retry_count,
						'nextRetryAt', e.next_retry_at, 'resultCode', e.last_error,
						'acknowledgmentId', CASE WHEN e.remote_reference ~ '^BIR-[A-Za-z0-9-]{1,120}$'
							THEN e.remote_reference END
					) AS "transmissionEvidence"
				FROM public.eis_submissions e
				WHERE e.company_id = ${companyId} AND e.environment='certification'
					AND e.snapshot->>'profile' IN ('cas-v2.1','cas-v2.2')
					AND COALESCE(e.submitted_at,e.created_at) >= ${start}
					AND COALESCE(e.submitted_at,e.created_at) < ${end}
				UNION ALL
				SELECT 'attempt-' || s.id::text AS id, s.started_at AS at,
					e.document_no AS reference, COALESCE(c.status,s.status) AS status,
					'CAS certification attempt'::text AS detail, NULL::text AS amount,
					jsonb_build_object(
						'profile', e.snapshot->>'profile', 'submissionId', e.id, 'submitId', e.submit_id,
						'attemptNo', s.attempt_no, 'action', s.action,
						'preparedAt', d.prepared_at, 'isRetransmission', d.is_retransmission,
						'httpStatus', c.http_status, 'resultCode', c.code, 'completedAt', c.completed_at,
						'acknowledgmentId', c.acknowledgment_id, 'acknowledgedAt', c.acknowledged_at,
						'providerRespondedAt', c.provider_responded_at,
						'rejectionMessage', c.rejection_message,
						'documentResults', COALESCE(c.document_results,'[]'::jsonb)
					) AS "transmissionEvidence"
				FROM public.eis_submission_attempts s
				JOIN public.eis_submissions e ON e.id=s.submission_id AND e.company_id=s.company_id
				LEFT JOIN public.eis_dispatch_events d ON d.attempt_id=s.id
				LEFT JOIN public.eis_submission_attempts c
					ON c.submission_id=s.submission_id AND c.company_id=s.company_id
					AND c.attempt_no=s.attempt_no AND c.status<>'started'
				WHERE s.company_id = ${companyId} AND s.status='started' AND e.environment='certification'
					AND e.snapshot->>'profile' IN ('cas-v2.1','cas-v2.2')
					AND s.started_at >= ${start} AND s.started_at < ${end}
			`
		case "continuity":
			return continuityExerciseRows(companyId, firstDay, nextYear, exerciseType)
		case "monitoring":
			return sql`
				SELECT 'incident-' || i.id::text AS id, COALESCE(i.discovered_at,i.started_at) AS at,
					'Incident ' || i.id::text AS reference,
					CASE WHEN i.ended_at IS NULL THEN 'open' ELSE 'resolved' END AS status,
					CONCAT_WS(' · ', 'Incident report', i.classification) AS detail, NULL::text AS amount
				FROM public.incident_reports i
				WHERE i.company_id = ${companyId} AND COALESCE(i.discovered_at,i.started_at) >= ${start}
					AND COALESCE(i.discovered_at,i.started_at) < ${end}
				UNION ALL
				SELECT 'ticket-' || t.id::text AS id, t.created_at AS at,
					'Support ticket ' || t.id::text AS reference, t.status,
					'Support activity'::text AS detail, NULL::text AS amount
				FROM public.support_tickets t
				WHERE t.company_id = ${companyId} AND t.created_at >= ${start} AND t.created_at < ${end}
				UNION ALL
				SELECT 'probe-' || p.request_id::text AS id, p.observed_at AS at,
					'Operations sample'::text AS reference, 'sampled'::text AS status,
					CONCAT('Database query ', ROUND(p.database_query_ms::numeric,2)::text, ' ms') AS detail,
					NULL::text AS amount
				FROM public.operations_probe_samples p
				WHERE p.company_id = ${companyId} AND p.observed_at >= ${start} AND p.observed_at < ${end}
				UNION ALL
				SELECT id, at, reference, status, detail, amount
				FROM (${continuityExerciseRows(companyId, firstDay, nextYear)}) exercises
			`
	}
}

export function birMonitoringReportQuery(input: BirMonitoringQuery) {
	const dateFormat = input.kind === "invoices" ? "YYYY-MM-DD" : 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
	const occurredAt =
		input.kind === "continuity"
			? sql`r."continuityEvidence"->>'performedOn'`
			: sql`TO_CHAR(r.at AT TIME ZONE 'UTC', ${dateFormat})`
	const status = input.status ? sql`WHERE r.status = ${input.status}` : sql``
	const details: Partial<Record<BirMonitoringKind, SQL>> = {
		invoices: sql`, r."salesData", r."issuedInvoicePdfAvailable", r."issuedInvoiceJsonAvailable"`,
		adjustments: sql`, r."creditMemoPdfAvailable"`,
		archive: sql`, r."archiveMetadata"`,
		audit: sql`, r."auditEvidence"`,
		transmission: sql`, r."transmissionEvidence"`,
		continuity: sql`, r."continuityEvidence"`,
	}
	return sql`
		SELECT r.id, ${occurredAt} AS "occurredAt",
			LEFT(r.reference,180) AS reference, LEFT(r.status,48) AS status,
			LEFT(r.detail,280) AS detail, r.amount ${details[input.kind] ?? sql``}
		FROM (${sourceRows(input)}) r ${status}
		ORDER BY r.at DESC,r.id DESC
		LIMIT ${BIR_MONITORING_PAGE_SIZE + 1}
		OFFSET ${(input.page - 1) * BIR_MONITORING_PAGE_SIZE}
	`
}

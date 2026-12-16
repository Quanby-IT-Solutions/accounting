import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { sanitizedEisDocumentResults } from "@/modules/bir-eis/eis-repository"
import { eisValidationMessage } from "@/modules/bir-eis/eis-result-messages"

const FORMAT = "quanby-invoice-audit"
const MAX_EVENTS = 5_000
const AUDIT_FIELDS = [
	"status",
	"invoiceNo",
	"receiptNo",
	"documentNo",
	"originalDocumentNo",
	"originalInvoiceNo",
	"salesType",
	"documentType",
	"netAmount",
	"balanceDue",
	"outputVatAmount",
	"discountAmount",
	"mode",
	"actorRole",
	"format",
	"eventCount",
	"sha256",
	"byteSize",
	"accessMethod",
	"deliveryMode",
	"archiveBranchId",
	"invoiceId",
	"validationScope",
	"validationResult",
	"validationReason",
	"validatedLineCount",
	"recordOrigin",
	"documentDate",
	"postedAt",
	"canonicalJournalEntryId",
	"archiveDocumentId",
	"profile",
	"paymentId",
	"documentCount",
	"phase",
	"attemptNo",
	"submitId",
	"invoiceOperation",
	"historicalReceivableConfirmed",
	"migrationSourceSha256",
	"sourceRecordId",
] as const

type IssuedInvoice = {
	id: number
	branchId: number | null
	terminalId: number | null
	number: string
	/** False when the database predates `20261209130000_invoice_audit_dispatch`. */
	hasDispatchEvents?: boolean
}

type AuditEvent = {
	id: number
	action: string
	module: string
	entityName: string
	entityId: string
	actorId: string | null
	occurredAt: Date | string
	previous: Record<string, unknown> | null
	result: Record<string, unknown> | null
}

type Transmission = {
	id: string
	profile: string
	status: string
	payloadSha256: string
	createdAt: string
	submittedAt: string | null
	acceptedAt: string | null
	submitId: string | null
	attemptCount: number
	retryCount: number
}

type TransmissionAttempt = {
	id: string
	attemptNo: number
	action: string
	status: string
	startedAt: string
	preparedAt: string | null
	isRetransmission: boolean | null
	completedAt: string | null
	httpStatus: number | null
	resultCode: string | null
	acknowledgmentId: string | null
	acknowledgedAt: string | null
	providerRespondedAt: string | null
	rejectionMessage: string | null
	documentResults: unknown
}

type TransmissionRow = { submission: Transmission; attempt: TransmissionAttempt | null }

function auditFields(values: Record<string, unknown> | null) {
	if (!values) return null
	const fields: Record<string, string | number | boolean | null> = {}
	for (const key of AUDIT_FIELDS) {
		const value = values[key]
		if (
			value === null ||
			typeof value === "boolean" ||
			typeof value === "number" ||
			(typeof value === "string" && value.length <= 200)
		)
			fields[key] = value
	}
	return fields
}

@Injectable()
export class InvoiceAuditExportService {
	private readonly db = createDBClient()

	async export(actorId: string, invoiceId: number) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const actor = scope.actor
		if (!actor.isAdmin || actor.workspaceRole === "viewer")
			throw new ForbiddenException("Company administrator access is required.")

		return this.db.transaction(async tx => {
			const branchFilter = scope.branchId === null ? sql`` : sql`AND i.branch_id=${scope.branchId}`
			const {
				rows: [invoice],
			} = await tx.execute<IssuedInvoice>(sql`
				SELECT i.id, i.branch_id AS "branchId", i.terminal_id AS "terminalId",
					original.document_number AS number,
					to_regclass('public.eis_dispatch_events') IS NOT NULL AS "hasDispatchEvents"
				FROM sales_invoice i
				JOIN LATERAL (
					SELECT d.document_number FROM transaction_documents d
					WHERE d.company_id=i.company_id AND d.invoice_id=i.id
						AND d.kind='invoice' AND d.event='invoice_posted' AND d.payment_id IS NULL
					ORDER BY d.created_at,d.id LIMIT 1
				) original ON TRUE
				WHERE i.id=${invoiceId} AND i.company_id=${scope.companyId} ${branchFilter}
				AND i.record_origin='system_issued'
				LIMIT 1
			`)
			if (!invoice) throw new NotFoundException("Issued invoice not found in this workspace.")

			const entityId = String(invoice.id)
			const { rows } = await tx.execute<AuditEvent>(sql`
				SELECT a.id,a.action,a.module,a.entity_name AS "entityName",a.entity_id AS "entityId",
					a.user_id AS "actorId",a.created_at AT TIME ZONE 'UTC' AS "occurredAt",
					a.old_values AS previous,a.new_values AS result
				FROM audit_logs a
				WHERE a.company_id=${scope.companyId}
				AND (a.branch_id IS NULL OR a.branch_id IS NOT DISTINCT FROM ${invoice.branchId})
				AND (
					(a.entity_name='sales_invoice' AND a.entity_id=${entityId})
					OR (a.entity_name='transaction_documents' AND EXISTS (
						SELECT 1 FROM transaction_documents d
						WHERE d.company_id=a.company_id AND d.invoice_id=${invoice.id}
							AND d.id::text=a.entity_id
					))
					OR (a.entity_name='invoice_delivery_events' AND EXISTS (
						SELECT 1 FROM invoice_delivery_events e
						WHERE e.company_id=a.company_id AND e.sales_invoice_id=${invoice.id}
							AND e.id::text=a.entity_id
					))
					OR (a.module='bir_eis' AND a.entity_name='eis_submission' AND EXISTS (
						SELECT 1 FROM public.eis_submissions e
						WHERE e.company_id=a.company_id AND e.invoice_id=${invoice.id}
							AND e.id::text=a.entity_id AND e.environment='certification'
					))
					OR (a.module='payments' AND a.entity_name='sales_payment' AND EXISTS (
						SELECT 1 FROM sales_payments p
						WHERE p.sales_invoice_id=${invoice.id} AND p.id::text=a.entity_id
					))
					OR (a.module='sales-returns' AND a.entity_name='sales_return' AND EXISTS (
						SELECT 1 FROM sales_returns r
						WHERE r.sales_invoice_id=${invoice.id} AND r.id::text=a.entity_id
					))
					OR (a.module='refund-transactions' AND a.entity_name='refund_transaction' AND EXISTS (
						SELECT 1 FROM refund_transactions f
						WHERE f.sales_invoice_id=${invoice.id} AND f.id::text=a.entity_id
					))
					OR ((
						(a.module='sales_adjustments' AND a.entity_name='adjustment_document')
						OR (a.module='credit-memo' AND a.entity_name='Credit memo')
					) AND EXISTS (
						SELECT 1 FROM adjustment_documents d
						WHERE d.company_id=a.company_id AND d.original_sales_invoice_id=${invoice.id}
							AND d.branch_id IS NOT DISTINCT FROM ${invoice.branchId}
							AND d.id::text=a.entity_id
					))
				)
				ORDER BY a.created_at,a.id
				LIMIT ${MAX_EVENTS + 1}
			`)
			if (rows.length > MAX_EVENTS)
				throw new ConflictException("This invoice's audit history exceeds the download limit.")
			// A database without the December 2026 EIS evidence updates has no dispatch table or
			// receipt columns. Nothing was recorded there, so those fields export as null.
			const dispatchEvents =
				invoice.hasDispatchEvents === false
					? sql`(SELECT NULL::uuid AS attempt_id, NULL::boolean AS is_retransmission,
						NULL::timestamptz AS prepared_at WHERE FALSE)`
					: sql`public.eis_dispatch_events`
			const { rows: transmissionRows } = await tx.execute<TransmissionRow>(sql`
				SELECT jsonb_build_object(
					'id', e.id, 'profile', e.snapshot->>'profile', 'status', e.status,
					'payloadSha256', e.payload_hash, 'createdAt', e.created_at,
					'submittedAt', e.submitted_at, 'acceptedAt', e.accepted_at, 'submitId', e.submit_id,
					'attemptCount', e.attempt_count, 'retryCount', e.retry_count
				) AS submission,
				CASE WHEN s.id IS NOT NULL THEN jsonb_build_object(
					'id', s.id, 'attemptNo', s.attempt_no, 'action', s.action,
					'status', COALESCE(c.status,s.status), 'startedAt', s.started_at,
					'preparedAt', d.prepared_at, 'isRetransmission', d.is_retransmission,
					'completedAt', c.completed_at, 'httpStatus', c.http_status, 'resultCode', c.code,
					'acknowledgmentId', to_jsonb(c)->'acknowledgment_id',
					'acknowledgedAt', to_jsonb(c)->'acknowledged_at',
					'providerRespondedAt', to_jsonb(c)->'provider_responded_at',
					'rejectionMessage', to_jsonb(c)->'rejection_message',
					'documentResults', COALESCE(c.document_results,'[]'::jsonb)
				) END AS attempt
				FROM public.eis_submissions e
				LEFT JOIN public.eis_submission_attempts s ON s.submission_id=e.id
					AND s.company_id=e.company_id AND s.status='started'
				LEFT JOIN ${dispatchEvents} d ON d.attempt_id=s.id
				LEFT JOIN public.eis_submission_attempts c ON c.submission_id=e.id
					AND c.company_id=e.company_id AND c.attempt_no=s.attempt_no AND c.status<>'started'
				WHERE e.company_id=${scope.companyId} AND e.invoice_id=${invoice.id}
					AND e.environment='certification' AND e.snapshot->>'profile' IN ('cas-v2.1','cas-v2.2')
				ORDER BY e.created_at,e.id,s.attempt_no
				LIMIT ${MAX_EVENTS - rows.length + 1}
			`)
			if (rows.length + transmissionRows.length > MAX_EVENTS)
				throw new ConflictException("This invoice's audit history exceeds the download limit.")
			const transmissions = new Map<string, Transmission & { attempts: TransmissionAttempt[] }>()
			for (const { submission, attempt } of transmissionRows) {
				const evidence = transmissions.get(submission.id) ?? { ...submission, attempts: [] }
				transmissions.set(submission.id, evidence)
				if (attempt)
					evidence.attempts.push({
						...attempt,
						rejectionMessage: attempt.rejectionMessage ?? eisValidationMessage(attempt.resultCode),
						documentResults: (sanitizedEisDocumentResults(attempt.documentResults) ?? []).map(
							result => ({ ...result, message: eisValidationMessage(result.code) })
						),
					})
			}

			const bytes = Buffer.from(
				`${JSON.stringify(
					{
						format: FORMAT,
						version: 1,
						generatedAt: new Date().toISOString(),
						invoice: { id: invoice.id, branchId: invoice.branchId, number: invoice.number },
						eventCount: rows.length,
						events: rows.map(event => ({
							...event,
							occurredAt: new Date(event.occurredAt).toISOString(),
							previous: auditFields(event.previous),
							result: auditFields(event.result),
						})),
						transmissions: [...transmissions.values()],
					},
					null,
					2
				)}\n`,
				"utf8"
			)

			const auditId = await recordWorkspaceAudit(tx, {
				companyId: scope.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				userId: actor.id,
				userName: actor.name,
				actorRole: actor.role,
				action: "export",
				module: "sales-invoice",
				entityName: "sales_invoice",
				entityId,
				activity: "Exported recorded invoice audit events",
				reference: invoice.number,
				newValues: {
					format: FORMAT,
					eventCount: rows.length,
					byteSize: bytes.length,
					sha256: createHash("sha256").update(bytes).digest("hex"),
				},
			}).catch(() => null)
			if (!auditId)
				throw new ServiceUnavailableException("The invoice audit export could not be recorded.")
			return { bytes, number: invoice.number }
		})
	}
}

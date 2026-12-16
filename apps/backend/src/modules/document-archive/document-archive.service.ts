import {
	BadRequestException,
	Inject,
	Injectable,
	Logger,
	NotFoundException,
	Optional,
	ServiceUnavailableException,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { sql } from "drizzle-orm"

import { HEAD_OFFICE_SERIES_CODE } from "@repo/contracts/bir-functional"
import { createDBClient, type PooledDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"

import { S3Service } from "../s3/s3.service"
import { renderInvoicePdf } from "../v1/sales-invoice-official-receipt/qlegal-invoice-pdf"
import { archiveRetentionMetadata, selectArchiveHistory } from "./archive-retention"
import {
	buildArchivedInvoiceEisSource,
	buildDocumentSnapshot,
	captureArchiveSourceIdentity,
	snapshotInvoiceNo,
	type SnapshotSource,
} from "./archive-snapshot"
import type {
	ArchivedInvoiceEisPostingFacts,
	ArchiveJob,
	ArchiveRepository,
	DocumentKind,
	DocumentMetadata,
	InvoicePostingCostLine,
} from "./archive-types"
import { ArchiveWorker } from "./archive-worker"
import { printedInvoiceQrUrlOrWarn, requirePrintedInvoiceQrUrl } from "./invoice-printed-qr"
import {
	buildInvoiceQrRendition,
	INVOICE_QR_ISSUED_STATUSES,
	INVOICE_QR_RENDITION_EVENT,
	INVOICE_QR_RENDITION_VERSION,
	InvoiceQrSourceReviewError,
} from "./invoice-qr-rendition"
import {
	invoiceSeriesCode,
	loadBranchSeries,
	selectIssuingSeries,
	storedSeriesFacts,
} from "./issuing-series"

export type InvoiceQrRefreshResult = {
	id: string
	invoiceId: number
	documentNumber: string
	event: typeof INVOICE_QR_RENDITION_EVENT
	status: "pending" | "ready"
	created: boolean
}

type Transaction = { execute(query: any): Promise<any> }
const rows = (result: any): any[] => (Array.isArray(result) ? result : result?.rows || [])
const LIMIT = 20 * 1024 * 1024
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const FAILURE_LOG_INTERVAL_MS = 60_000
// Leave time for the verified checkpoint fallback before the viewer's 30s deadline.
const CONTENT_READ_TIMEOUT_MS = 20_000

/** Raw Drizzle timestamptz reads retain PostgreSQL spacing, microseconds and short UTC offsets. */
function savedDocumentTimestamp(value: Date | string): string {
	if (typeof value === "string") {
		const fields =
			/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d{1,6})?(Z|[+-]\d{2}(?::\d{2})?)$/.exec(value)
		if (fields) {
			const offset = fields[4]!.length === 3 ? `${fields[4]}:00` : fields[4]
			value = `${fields[1]}T${fields[2]}${fields[3]?.slice(0, 4) ?? ""}${offset}`
		}
	}
	// Reuse strict calendar/instant validation rather than inventing a timestamp on malformed data.
	return archiveRetentionMetadata(value).capturedAt
}

type DocumentReadFailure =
	| "STORAGE_NOT_FOUND"
	| "STORAGE_ACCESS_DENIED"
	| "STORAGE_TIMEOUT"
	| "STORAGE_UNAVAILABLE"
	| "CONTENT_INTEGRITY_FAILED"

/** Provider messages, URLs and paths must never become API responses or logs. */
function documentReadFailure(error: unknown): DocumentReadFailure {
	const seen = new Set<object>()
	let current = error
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
		if (seen.has(current)) break
		seen.add(current)
		const failure = current as {
			name?: unknown
			code?: unknown
			status?: unknown
			statusCode?: unknown
			$metadata?: { httpStatusCode?: unknown }
			cause?: unknown
		}
		const identifiers = [failure.name, failure.code]
		const status = failure.$metadata?.httpStatusCode ?? failure.statusCode ?? failure.status
		if (
			identifiers.some(
				value => typeof value === "string" && ["NoSuchKey", "NotFound", "ENOENT"].includes(value)
			) ||
			status === 404
		)
			return "STORAGE_NOT_FOUND"
		if (
			identifiers.some(
				value =>
					typeof value === "string" &&
					[
						"AccessDenied",
						"EACCES",
						"EPERM",
						"InvalidAccessKeyId",
						"SignatureDoesNotMatch",
						"ExpiredToken",
					].includes(value)
			) ||
			status === 401 ||
			status === 403
		)
			return "STORAGE_ACCESS_DENIED"
		if (
			identifiers.some(
				value =>
					typeof value === "string" && ["AbortError", "TimeoutError", "ETIMEDOUT"].includes(value)
			) ||
			status === 504
		)
			return "STORAGE_TIMEOUT"
		current = failure.cause
	}
	return "STORAGE_UNAVAILABLE"
}

function verifiedDocumentBytes(value: unknown, size: unknown, hash: unknown): value is Buffer {
	return (
		Buffer.isBuffer(value) &&
		value.length > 0 &&
		value.length <= LIMIT &&
		Number.isSafeInteger(Number(size)) &&
		value.length === Number(size) &&
		typeof hash === "string" &&
		/^[a-f0-9]{64}$/.test(hash) &&
		value.subarray(0, 5).toString("ascii") === "%PDF-" &&
		createHash("sha256").update(value).digest("hex") === hash
	)
}
const DATABASE_ERROR_CODES = new Set([
	"42P01",
	"42703",
	"42501",
	"28P01",
	"28000",
	"3D000",
	"53300",
	"57P01",
	"57P02",
	"57P03",
	"08000",
	"08001",
	"08003",
	"08004",
	"08006",
	"08007",
	"08P01",
	"ECONNREFUSED",
	"ECONNRESET",
	"ENOTFOUND",
	"ETIMEDOUT",
	"EAI_AGAIN",
	"DEPTH_ZERO_SELF_SIGNED_CERT",
	"SELF_SIGNED_CERT_IN_CHAIN",
	"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
	"CERT_HAS_EXPIRED",
	"ERR_TLS_CERT_ALTNAME_INVALID",
])

function archiveFailureCode(error: unknown): string {
	// Drizzle wraps driver errors in cause. Never log messages, SQL, stack traces,
	// or arbitrary provider-supplied codes, which may contain connection details.
	let current = error
	const seen = new Set<object>()
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
		if (seen.has(current)) break
		seen.add(current)
		const { code, cause } = current as { code?: unknown; cause?: unknown }
		if (typeof code === "string" && DATABASE_ERROR_CODES.has(code)) return code
		current = cause
	}
	return "UNKNOWN"
}

function archiveFailureAction(code: string): string {
	if (code === "42P01" || code === "42703") return "check the document archive schema migration"
	if (code === "42501") return "check document archive database privileges"
	if (code === "28P01" || code === "28000") return "check database authentication"
	if (code.includes("CERT") || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE")
		return "check the configured database TLS certificate"
	return "check database connectivity and availability"
}
export const DOCUMENT_ARCHIVE_DATABASE = Symbol("DOCUMENT_ARCHIVE_DATABASE")

@Injectable()
export class DocumentArchiveService implements OnModuleInit, OnModuleDestroy {
	private readonly db: PooledDBClient
	private readonly logger = new Logger(DocumentArchiveService.name)
	private timer?: ReturnType<typeof setInterval>
	private running = false
	private lastDrainFailure?: { code: string; warnedAt: number }
	private readonly contentFailures = new Map<string, number>()
	private readonly worker: ArchiveWorker
	constructor(
		private readonly storage: S3Service,
		@Optional() @Inject(DOCUMENT_ARCHIVE_DATABASE) database?: PooledDBClient
	) {
		this.db = database ?? createDBClient()
		this.worker = new ArchiveWorker(
			this.repository(),
			(snapshot, signal) => renderInvoicePdf(snapshot.receipt, snapshot.template, signal),
			(bytes, key, signal) => this.storeVerifiedPdf(bytes, key, signal)
		)
	}
	onModuleInit() {
		if (!backgroundJobsEnabled()) return
		this.timer = setInterval(() => {
			void this.drain()
		}, 15_000)
		this.timer.unref()
		void this.drain()
	}
	onModuleDestroy() {
		if (this.timer) clearInterval(this.timer)
	}
	private async drain() {
		if (this.running) return
		this.running = true
		try {
			for (let index = 0; index < 3; index++) if (!(await this.worker.process())) break
			if (this.lastDrainFailure) {
				this.logger.log(
					"Document archive database processing recovered; durable retries remain active"
				)
				this.lastDrainFailure = undefined
			}
		} catch (error) {
			const code = archiveFailureCode(error)
			const now = Date.now()
			if (
				!this.lastDrainFailure ||
				this.lastDrainFailure.code !== code ||
				now - this.lastDrainFailure.warnedAt >= FAILURE_LOG_INTERVAL_MS
			) {
				this.logger.warn(
					`Document archive processing unavailable [${code}]; ${archiveFailureAction(code)}; durable retry will continue`
				)
				this.lastDrainFailure = { code, warnedAt: now }
			}
		} finally {
			this.running = false
		}
	}

	async captureInvoice(
		tx: Transaction,
		invoiceId: number,
		event: string,
		actorId?: string,
		postingCostLines?: InvoicePostingCostLine[],
		eisPostingFacts?: ArchivedInvoiceEisPostingFacts
	) {
		return this.capture(
			tx,
			invoiceId,
			null,
			"invoice",
			event,
			actorId,
			postingCostLines,
			eisPostingFacts
		)
	}
	async capturePayment(
		tx: Transaction,
		paymentId: number,
		event: "payment_recorded" | "payment_reversed",
		actorId?: string
	) {
		const payment = rows(
			await tx.execute(
				sql`SELECT sales_invoice_id FROM public.sales_payments WHERE id=${paymentId}`
			)
		)[0]
		if (!payment) throw new Error("DOCUMENT_PAYMENT_SOURCE_MISSING")
		return this.capture(
			tx,
			Number(payment.sales_invoice_id),
			paymentId,
			event === "payment_reversed" ? "refund-receipt" : "payment-receipt",
			event,
			actorId
		)
	}
	private async capture(
		tx: Transaction,
		invoiceId: number,
		paymentId: number | null,
		kind: DocumentKind,
		event: string,
		actorId?: string,
		postingCostLines?: InvoicePostingCostLine[],
		eisPostingFacts?: ArchivedInvoiceEisPostingFacts
	) {
		if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0 || !event || event.length > 100)
			throw new Error("DOCUMENT_SOURCE_INVALID")
		const source = rows(
			await tx.execute(sql`
			SELECT to_jsonb(i) AS invoice,to_jsonb(c) AS company,to_jsonb(b) AS branch,
			 to_jsonb(t) AS terminal,to_jsonb(u) AS customer,
			 (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.line_no),'[]'::jsonb) FROM sales_invoice_line l WHERE l.sales_invoice_id=i.id) AS lines,
			 (SELECT coalesce(jsonb_agg(to_jsonb(discount)), '[]'::jsonb) FROM sales_discounts discount WHERE discount.sales_invoice_id=i.id) AS discounts,
			 (SELECT coalesce(jsonb_agg(DISTINCT tax.tax_type), '[]'::jsonb) FROM sales_invoice_line line JOIN tax_configurations tax ON tax.id=line.tax_config_id AND tax.company_id=i.company_id WHERE line.sales_invoice_id=i.id) AS "taxTypes",
			 (SELECT to_jsonb(rt) FROM receipt_templates rt WHERE rt.company_id=i.company_id AND rt.template_type=${kind === "invoice" ? "vat_invoice" : "payment_receipt"} LIMIT 1) AS template,
			 (SELECT to_jsonb(p) FROM system_provider_profile p WHERE p.id='quanby' LIMIT 1) AS provider,
			 (SELECT jsonb_agg(to_jsonb(ds)) FROM document_series ds WHERE ds.company_id=i.company_id AND ds.is_primary=true) AS "companySeries",
			 (SELECT to_jsonb(pay) FROM sales_payments pay WHERE pay.id=${paymentId} AND pay.sales_invoice_id=i.id) AS payment
			FROM sales_invoice i JOIN companies c ON c.id=i.company_id
			LEFT JOIN branches b ON b.id=i.branch_id AND b.company_id=i.company_id LEFT JOIN pos_terminals t ON t.id=i.terminal_id AND t.branch_id=b.id
			LEFT JOIN customers u ON u.id=i.customer_id AND u.company_id=i.company_id WHERE i.id=${invoiceId}
		`)
		)[0] as (SnapshotSource & { companySeries?: Record<string, any>[] | null }) | undefined
		if (!source) throw new Error("DOCUMENT_INVOICE_SOURCE_MISSING")
		if (kind === "invoice" && source.invoice.record_origin === "historical") return null
		const sourceIdentity = captureArchiveSourceIdentity(source, kind)
		if (sourceIdentity.invoiceId !== invoiceId || sourceIdentity.paymentId !== paymentId)
			throw new Error("DOCUMENT_SOURCE_IDENTITY_MISMATCH")
		const series = await this.issuingSeries(tx, source)
		const snapshot = buildDocumentSnapshot(
			{ ...source, series, ...(postingCostLines ? { postingCostLines } : {}) },
			kind
		)
		snapshot.sourceIdentity = sourceIdentity
		if (kind === "invoice" && event === "invoice_posted" && eisPostingFacts) {
			const eisSource = buildArchivedInvoiceEisSource(source, snapshot, eisPostingFacts)
			if (eisSource) snapshot.eisSource = eisSource
		}
		if (
			kind === "invoice" &&
			snapshot.receipt.isDraft !== true &&
			!source.invoice.manual_serial?.trim()
		) {
			const qrUrl = printedInvoiceQrUrlOrWarn(source.invoice.company_id, invoiceId)
			if (qrUrl) snapshot.receipt.invoiceQrUrl = qrUrl
		}
		const id = randomUUID(),
			storageKey = `documents/${source.invoice.company_id}/${invoiceId}/${kind}/${id}.pdf`
		const inserted = rows(
			await tx.execute(sql`
			INSERT INTO transaction_documents(id,company_id,invoice_id,payment_id,kind,event,document_number,storage_key,snapshot,actor_id)
			VALUES(${id}::uuid,${source.invoice.company_id},${invoiceId},${paymentId},${kind},${event},${snapshot.receipt.documentNo || `DRAFT-${invoiceId}`},${storageKey},${JSON.stringify(snapshot)}::jsonb,${actorId || null})
			ON CONFLICT(payment_id,kind) DO NOTHING RETURNING id
		`)
		)[0]
		if (inserted) return String(inserted.id)
		const existing = rows(
			await tx.execute(
				sql`SELECT id FROM transaction_documents WHERE payment_id=${paymentId} AND kind=${kind}`
			)
		)[0]
		if (!existing) throw new Error("DOCUMENT_CAPTURE_FAILED")
		return String(existing.id)
	}

	/** RON-421: a branch prints its own range and permit, never the head office's. */
	private async issuingSeries(
		tx: Transaction,
		source: SnapshotSource & { companySeries?: Record<string, any>[] | null }
	) {
		const { invoice, branch } = source
		const number = snapshotInvoiceNo(invoice)
		if (!number && invoice.status !== "draft") return null
		const code = invoiceSeriesCode({ savedCode: invoice.series_branch_code, branch, number })
		const candidates =
			code === HEAD_OFFICE_SERIES_CODE
				? (source.companySeries ?? [])
				: await loadBranchSeries(tx, {
						companyId: invoice.company_id,
						code,
						branch,
						documentType: invoice.document_type,
					})
		return (
			selectIssuingSeries(candidates, storedSeriesFacts, {
				documentType: invoice.document_type,
				number,
			}) ?? null
		)
	}

	/** Caller authorizes company/branch write scope; no financial operation is performed here. */
	async refreshInvoiceQr(
		companyId: string,
		invoiceId: number,
		actorId: string,
		frontendUrl = process.env.FRONTEND_URL,
		options: { operatorMarker?: boolean } = {}
	): Promise<InvoiceQrRefreshResult> {
		if (
			!companyId?.trim() ||
			!actorId?.trim() ||
			!Number.isSafeInteger(invoiceId) ||
			invoiceId <= 0
		)
			throw new BadRequestException("Select a valid company invoice and operator.")
		const url = requirePrintedInvoiceQrUrl(companyId, invoiceId, frontendUrl)
		const result = await this.db.transaction(async tx => {
			await tx.execute(sql`SET LOCAL lock_timeout='3000'`)
			await tx.execute(sql`SET LOCAL statement_timeout='15000'`)
			const current = rows(
				await tx.execute(sql`
				SELECT id,company_id,branch_id,status,record_origin,manual_serial FROM sales_invoice
				WHERE id=${invoiceId} AND company_id=${companyId} FOR UPDATE
			`)
			)[0]
			if (!current || current.id !== invoiceId || current.company_id !== companyId)
				throw new NotFoundException("Invoice not found")
			if (
				!INVOICE_QR_ISSUED_STATUSES.includes(current.status) ||
				current.record_origin === "historical" ||
				current.manual_serial?.trim()
			)
				throw new InvoiceQrSourceReviewError()
			const source = rows(
				await tx.execute(sql`
				SELECT id,company_id AS "companyId",invoice_id AS "invoiceId",document_number AS "documentNumber",event,snapshot
				FROM transaction_documents WHERE company_id=${companyId} AND invoice_id=${invoiceId}
				AND kind='invoice' AND payment_id IS NULL AND event<>${INVOICE_QR_RENDITION_EVENT}
				AND (event='invoice_posted' OR (snapshot->'receipt'->>'isDraft'='false'
					AND snapshot->'receipt'->>'documentStatus' IN ('posted','paid','partially_paid','voided','refunded','cancelled')))
				ORDER BY CASE WHEN event='invoice_posted' THEN 0 ELSE 1 END,
				CASE WHEN event='invoice_posted' THEN created_at END ASC,created_at DESC,id ASC LIMIT 1
			`)
			)[0]
			if (!source) throw new InvoiceQrSourceReviewError()
			const snapshot = buildInvoiceQrRendition(source, companyId, invoiceId, url, current.status)
			if (
				snapshot.sourceIdentity &&
				snapshot.sourceIdentity.branchId !== (current.branch_id ?? null)
			)
				throw new InvoiceQrSourceReviewError()
			const provenance = snapshot.qrRendition!
			const existing = rows(
				await tx.execute(sql`
				SELECT id,status,document_number FROM transaction_documents
				WHERE company_id=${companyId} AND invoice_id=${invoiceId} AND kind='invoice'
				AND event=${INVOICE_QR_RENDITION_EVENT}
				AND snapshot->'qrRendition'->>'protocol'=${INVOICE_QR_RENDITION_VERSION}
				AND snapshot->'qrRendition'->>'sourceDocumentId'=${source.id}
				AND snapshot->'qrRendition'->>'sourceSnapshotSha256'=${provenance.sourceSnapshotSha256}
				AND snapshot->'qrRendition'->>'invoiceQrUrl'=${url}
				AND snapshot->'receipt'->>'documentStatus' IS NOT DISTINCT FROM ${snapshot.receipt.documentStatus ?? null}
				ORDER BY created_at DESC,id DESC LIMIT 1
			`)
			)[0]
			if (existing)
				return {
					id: String(existing.id),
					status: existing.status === "ready" ? "ready" : "pending",
					created: false,
					documentNumber: source.documentNumber,
				} as const
			const id = randomUUID()
			const storageKey = `documents/${companyId}/${invoiceId}/invoice/${id}.pdf`
			await tx.execute(sql`
				INSERT INTO transaction_documents(id,company_id,invoice_id,payment_id,kind,event,document_number,storage_key,snapshot,actor_id)
				VALUES(${id}::uuid,${companyId},${invoiceId},NULL,'invoice',${INVOICE_QR_RENDITION_EVENT},${source.documentNumber},${storageKey},${JSON.stringify(snapshot)}::jsonb,${actorId})
			`)
			await recordWorkspaceAudit(tx, {
				companyId,
				userId: options.operatorMarker ? null : actorId,
				userName: options.operatorMarker ? actorId : undefined,
				action: "export",
				module: "sales-invoice",
				entityName: "transaction_documents",
				entityId: id,
				activity: `Saved a QR document rendition for invoice ${source.documentNumber}`,
				newValues: {
					invoiceId,
					sourceDocumentId: source.id,
					sourceSnapshotSha256: provenance.sourceSnapshotSha256,
					rendition: INVOICE_QR_RENDITION_VERSION,
					...(options.operatorMarker ? { operatorMarker: actorId } : {}),
				},
			})
			return {
				id,
				status: "pending",
				created: true,
				documentNumber: source.documentNumber,
			} as const
		})
		// A committed queue entry remains retryable if rendering/storage is unavailable.
		let status: "ready" | "pending" = result.status
		if (status !== "ready") {
			try {
				if (await this.processDocument(companyId, result.id)) status = "ready"
			} catch {
				/* durable pending entry retained */
			}
		}
		return { ...result, status, invoiceId, event: INVOICE_QR_RENDITION_EVENT }
	}

	async list(
		companyId: string,
		filter: { invoiceId?: number; paymentId?: number; kind?: DocumentKind } = {}
	): Promise<DocumentMetadata[]> {
		const conditions = [sql`company_id=${companyId}`]
		if (filter.invoiceId !== undefined && filter.invoiceId !== null)
			conditions.push(sql`invoice_id=${filter.invoiceId}`)
		if (filter.paymentId !== undefined && filter.paymentId !== null)
			conditions.push(sql`payment_id=${filter.paymentId}`)
		if (filter.kind !== undefined) conditions.push(sql`kind=${filter.kind}`)
		const candidates = rows(
			await this.db.execute(sql`
			WITH scoped AS MATERIALIZED (
			SELECT id,kind,event,CASE WHEN status='ready' THEN 'ready' ELSE 'pending' END AS status,
			document_number AS "documentNumber",invoice_id AS "invoiceId",payment_id AS "paymentId",
			created_at AS "createdAt",ready_at AS "readyAt",attempts,last_error_code AS "lastErrorCode"
			FROM transaction_documents WHERE ${sql.join(conditions, sql` AND `)}
			), recent AS (
				SELECT * FROM scoped ORDER BY "createdAt" DESC,id DESC LIMIT 100
			), original AS (
				SELECT * FROM scoped WHERE kind='invoice' AND event='invoice_posted'
				ORDER BY "createdAt" ASC,id ASC LIMIT 1
			) SELECT * FROM recent UNION SELECT * FROM original
		`)
		)
		const datedCandidates = candidates.map(row => ({
			...row,
			createdAt: savedDocumentTimestamp(row.createdAt),
		}))
		return selectArchiveHistory(datedCandidates).map(row => ({
			...row,
			readyAt: row.readyAt ? savedDocumentTimestamp(row.readyAt) : null,
			retention: archiveRetentionMetadata(row.createdAt),
		})) as DocumentMetadata[]
	}
	async processDocument(companyId: string, id: string) {
		if (!UUID.test(id)) throw new NotFoundException("Document not found")
		return this.worker.process(companyId, id)
	}
	async getContent(
		companyId: string,
		id: string,
		actorId?: string,
		options: { originalOnly?: boolean } = {}
	): Promise<{ bytes: Buffer; filename: string }> {
		if (!UUID.test(id)) throw new NotFoundException("Document not found")
		const row = rows(
			await this.db.execute(
				sql`SELECT status,storage_key,pdf_sha256,byte_size,document_number,kind,invoice_id,
					(SELECT i.status FROM sales_invoice i WHERE i.id=transaction_documents.invoice_id AND i.company_id=transaction_documents.company_id) AS invoice_status
					FROM transaction_documents WHERE id=${id}::uuid AND company_id=${companyId}`
			)
		)[0]
		if (!row) throw new NotFoundException("Document not found")
		if (row.status !== "ready")
			throw new ServiceUnavailableException({
				code: "DOCUMENT_PDF_PENDING",
				message:
					"The document is saved. Its PDF is still being prepared. Retry the saved PDF, not the invoice or payment.",
			})
		if (!options.originalOnly && row.invoice_status && row.invoice_status !== "draft") {
			const clean = await this.issuedCopyWithoutDraftWatermark(
				companyId,
				id,
				row,
				String(row.invoice_status),
				actorId
			)
			if (clean) {
				const name = String(row.document_number).replace(/[^a-zA-Z0-9_-]/g, "-")
				return { bytes: clean, filename: `${row.kind}-${name}-${id}.pdf` }
			}
		}
		let bytes: Buffer | undefined
		let failure: DocumentReadFailure | undefined
		try {
			const stored = await this.readStoredContent(row.storage_key)
			if (verifiedDocumentBytes(stored, row.byte_size, row.pdf_sha256)) bytes = stored
			else failure = "CONTENT_INTEGRITY_FAILED"
		} catch (error) {
			failure = documentReadFailure(error)
		}
		if (!bytes) {
			this.warnContentFailure(id, failure ?? "STORAGE_UNAVAILABLE")
			// Some imported or older archives retain their exact checkpoint bytes.
			// Fetch those only on a failed storage read, never rerender from mutable
			// invoice/company data or replace this immutable document's identity.
			try {
				const retained = rows(
					await this.db.execute(sql`
					SELECT pdf_bytes FROM transaction_documents
					WHERE id=${id}::uuid AND company_id=${companyId} AND status='ready'
					 AND storage_key=${row.storage_key} AND pdf_sha256=${row.pdf_sha256} AND byte_size=${row.byte_size}
					 AND octet_length(pdf_bytes) BETWEEN 1 AND ${LIMIT} AND octet_length(pdf_bytes)=byte_size
				`)
				)[0]?.pdf_bytes
				if (verifiedDocumentBytes(retained, row.byte_size, row.pdf_sha256)) bytes = retained
			} catch {
				// A fallback database error is not permission to expose different bytes.
			}
		}
		if (!options.originalOnly && !bytes && failure === "STORAGE_NOT_FOUND")
			bytes = await this.restoreMissingPdf(companyId, id, row, actorId)
		if (!bytes)
			throw new ServiceUnavailableException({
				code:
					failure === "CONTENT_INTEGRITY_FAILED"
						? "DOCUMENT_PDF_INTEGRITY_FAILED"
						: "DOCUMENT_PDF_UNAVAILABLE",
				message:
					failure === "CONTENT_INTEGRITY_FAILED"
						? "The saved PDF could not be verified. Its original file must be recovered before downloading."
						: "The saved PDF is unavailable in storage. Retry the saved PDF; if this continues, check the original storage copies.",
			})
		const name = String(row.document_number).replace(/[^a-zA-Z0-9_-]/g, "-")
		return { bytes, filename: `${row.kind}-${name}-${id}.pdf` }
	}
	/** Confirm the object can be read back before the database copy is treated as stored. */
	private async storeVerifiedPdf(bytes: Buffer, key: string, signal: AbortSignal) {
		await this.storage.uploadBuffer(bytes, key, "application/pdf", undefined, signal)
		signal.throwIfAborted()
		const stored = await this.storage.getFile(key, LIMIT, signal)
		const hash = createHash("sha256").update(bytes).digest("hex")
		if (!verifiedDocumentBytes(stored, bytes.length, hash))
			throw new Error("DOCUMENT_STORAGE_UNREADABLE")
	}

	async ensurePostedInvoicePdf(companyId: string, invoiceId: number, actorId?: string) {
		const posted = rows(
			await this.db.execute(sql`
				SELECT id, status FROM transaction_documents
				WHERE company_id=${companyId} AND invoice_id=${invoiceId}
					AND kind='invoice' AND event='invoice_posted'
				ORDER BY created_at DESC LIMIT 1
			`)
		)[0]
		if (!posted) return
		if (posted.status !== "ready") {
			for (let attempt = 0; attempt < 8 && posted.status !== "ready"; attempt += 1) {
				const done = await this.worker.process(companyId, String(posted.id))
				if (done) break
				await new Promise(resolve => setTimeout(resolve, 250))
			}
		}
		try {
			await this.getContent(companyId, String(posted.id), actorId)
		} catch {
			const reference = createHash("sha256").update(String(invoiceId)).digest("hex").slice(0, 12)
			this.logger.warn(`Posted invoice PDF was not readable after posting invoice=${reference}`)
		}
	}

	private async restoreMissingPdf(
		companyId: string,
		id: string,
		row: { invoice_id: number; kind: string; document_number: string },
		actorId?: string
	) {
		const repaired = await this.readRepair(id)
		if (repaired) return repaired
		const snapshot = rows(
			await this.db.execute(sql`
				SELECT snapshot FROM transaction_documents
				WHERE id=${id}::uuid AND company_id=${companyId} AND status='ready'
			`)
		)[0]?.snapshot
		const receipt = snapshot?.receipt
		const template = snapshot?.template
		if (!receipt || !template) return undefined
		let bytes: Buffer
		try {
			bytes = await renderInvoicePdf(receipt, template)
			if (!Buffer.isBuffer(bytes) || bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
				return undefined
			const storageKey = `documents/${companyId}/${row.invoice_id}/${row.kind}/${randomUUID()}.pdf`
			await this.storeVerifiedPdf(bytes, storageKey, new AbortController().signal)
			const hash = createHash("sha256").update(bytes).digest("hex")
			try {
				const inserted = rows(
					await this.db.execute(sql`
						INSERT INTO transaction_document_repairs(document_id, storage_key, pdf_sha256, byte_size)
						VALUES(${id}::uuid, ${storageKey}, ${hash}, ${bytes.length})
						ON CONFLICT (document_id) DO NOTHING
						RETURNING document_id
					`)
				)[0]
				if (!inserted) {
					const existing = await this.readRepair(id)
					if (existing) return existing
				} else {
					try {
						await recordWorkspaceAudit(this.db, {
							companyId,
							userId: actorId ?? null,
							action: "export",
							module: "sales-invoice",
							entityName: "transaction_documents",
							entityId: id,
							activity: `Restored missing saved PDF for invoice ${row.document_number}`,
							newValues: { status: "restored", invoiceId: row.invoice_id },
						})
					} catch {
						const reference = createHash("sha256").update(id).digest("hex").slice(0, 12)
						this.logger.warn(`Saved PDF restore was stored but not audited document=${reference}`)
					}
				}
			} catch {
				const reference = createHash("sha256").update(id).digest("hex").slice(0, 12)
				this.logger.warn(`Saved PDF restore was stored but not recorded document=${reference}`)
			}
			return bytes
		} catch {
			return undefined
		}
	}

	/**
	 * A snapshot captured before posting keeps isDraft. An issued invoice must
	 * not download that watermark. Amounts and the document number stay as snapshotted.
	 */
	private async issuedCopyWithoutDraftWatermark(
		companyId: string,
		id: string,
		row: { document_number: string; invoice_id: number },
		invoiceStatus: string,
		actorId?: string
	) {
		const snapshot = rows(
			await this.db.execute(sql`
				SELECT snapshot FROM transaction_documents
				WHERE id=${id}::uuid AND company_id=${companyId} AND status='ready'
			`)
		)[0]?.snapshot
		const groupCopy = snapshot?.receipt?.groupDiscountAllocation?.allocations?.length
		if (snapshot?.receipt?.isDraft !== true && !groupCopy) return undefined
		const receipt = {
			...snapshot.receipt,
			isDraft: false,
			documentStatus: invoiceStatus,
		}
		try {
			const bytes = await renderInvoicePdf(receipt, snapshot.template)
			if (!Buffer.isBuffer(bytes) || bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
				return undefined
			const hash = createHash("sha256").update(bytes).digest("hex")
			const repair = rows(
				await this.db.execute(sql`
					SELECT storage_key, pdf_sha256, byte_size FROM transaction_document_repairs
					WHERE document_id=${id}::uuid
				`)
			)[0]
			if (repair?.pdf_sha256 === hash) {
				const stored = await this.readRepair(id)
				if (stored) return stored
			}
			const storageKey = `documents/${companyId}/${row.invoice_id}/invoice/${randomUUID()}.pdf`
			await this.storeVerifiedPdf(bytes, storageKey, new AbortController().signal)
			try {
				if (repair) {
					await this.db.execute(sql`
						UPDATE transaction_document_repairs
						SET storage_key=${storageKey}, pdf_sha256=${hash}, byte_size=${bytes.length}
						WHERE document_id=${id}::uuid AND pdf_sha256=${repair.pdf_sha256}
					`)
				} else {
					await this.db.execute(sql`
						INSERT INTO transaction_document_repairs(document_id, storage_key, pdf_sha256, byte_size)
						VALUES(${id}::uuid, ${storageKey}, ${hash}, ${bytes.length})
						ON CONFLICT (document_id) DO NOTHING
					`)
				}
				try {
					await recordWorkspaceAudit(this.db, {
						companyId,
						userId: actorId ?? null,
						action: "export",
						module: "sales-invoice",
						entityName: "transaction_documents",
						entityId: id,
						activity: `Removed the draft watermark from the saved PDF for issued invoice ${row.document_number}`,
						newValues: { status: invoiceStatus, invoiceId: row.invoice_id },
					})
				} catch {
					const reference = createHash("sha256").update(id).digest("hex").slice(0, 12)
					this.logger.warn(
						`Issued PDF watermark removal was stored but not audited document=${reference}`
					)
				}
			} catch {
				const reference = createHash("sha256").update(id).digest("hex").slice(0, 12)
				this.logger.warn(
					`Issued PDF watermark removal was rendered but not recorded document=${reference}`
				)
			}
			return bytes
		} catch {
			return undefined
		}
	}

	private async readRepair(id: string) {
		const repair = rows(
			await this.db.execute(sql`
				SELECT storage_key, pdf_sha256, byte_size FROM transaction_document_repairs
				WHERE document_id=${id}::uuid
			`)
		)[0]
		if (!repair) return undefined
		try {
			const stored = await this.readStoredContent(repair.storage_key)
			return verifiedDocumentBytes(stored, repair.byte_size, repair.pdf_sha256) ? stored : undefined
		} catch {
			return undefined
		}
	}

	private async readStoredContent(key: string) {
		const controller = new AbortController()
		let timer: ReturnType<typeof setTimeout> | undefined
		try {
			return await Promise.race([
				this.storage.getFile(key, LIMIT, controller.signal),
				new Promise<never>((_resolve, reject) => {
					timer = setTimeout(() => {
						controller.abort()
						reject(new DOMException("Archived PDF storage read timed out", "TimeoutError"))
					}, CONTENT_READ_TIMEOUT_MS)
					timer.unref()
				}),
			])
		} finally {
			if (timer) clearTimeout(timer)
		}
	}
	private warnContentFailure(id: string, code: DocumentReadFailure) {
		const reference = createHash("sha256").update(id).digest("hex").slice(0, 12)
		const key = `${reference}:${code}`
		const now = Date.now()
		const previous = this.contentFailures.get(key)
		if (previous !== undefined && now - previous < FAILURE_LOG_INTERVAL_MS) return
		if (this.contentFailures.size >= 100) this.contentFailures.clear()
		this.contentFailures.set(key, now)
		this.logger.warn(
			`Archived PDF storage read failed [${code}] document=${reference}; check original storage copies and deployment configuration`
		)
	}
	private repository(): ArchiveRepository {
		return {
			claim: async (companyId, id) => {
				const token = randomUUID()
				const scope = companyId && id ? sql`AND company_id=${companyId} AND id=${id}::uuid` : sql``
				const row = rows(
					await this.db.execute(sql`
					WITH candidate AS (SELECT id FROM transaction_documents
					 WHERE status<>'ready' AND next_attempt_at<=now() AND (lease_until IS NULL OR lease_until<now()) ${scope}
					 ORDER BY next_attempt_at,created_at FOR UPDATE SKIP LOCKED LIMIT 1)
					UPDATE transaction_documents d SET status='processing',lease_token=${token}::uuid,lease_until=now()+interval '120 seconds',attempts=attempts+1
					FROM candidate c WHERE d.id=c.id RETURNING d.*
				`)
				)[0]
				return row
					? ({
							id: row.id,
							companyId: row.company_id,
							invoiceId: row.invoice_id,
							paymentId: row.payment_id,
							kind: row.kind,
							event: row.event,
							documentNumber: row.document_number,
							storageKey: row.storage_key,
							snapshot: row.snapshot,
							leaseToken: row.lease_token,
							attempts: row.attempts,
							pdfBytes: row.pdf_bytes,
							pdfSha256: row.pdf_sha256,
							byteSize: row.byte_size,
						} as ArchiveJob)
					: null
			},
			checkpoint: async (job, bytes, hash) =>
				rows(
					await this.db.execute(sql`
				UPDATE transaction_documents SET pdf_bytes=${bytes},pdf_sha256=${hash},byte_size=${bytes.length}
				WHERE id=${job.id}::uuid AND lease_token=${job.leaseToken}::uuid AND lease_until>now() AND status='processing' AND pdf_sha256 IS NULL RETURNING id
			`)
				).length === 1,
			complete: async job =>
				rows(
					await this.db.execute(sql`
				UPDATE transaction_documents SET status='ready',ready_at=now(),lease_token=NULL,lease_until=NULL,last_error_code=NULL
				WHERE id=${job.id}::uuid AND lease_token=${job.leaseToken}::uuid AND lease_until>now() AND status='processing' RETURNING id
			`)
				).length === 1,
			fail: async job => {
				await this.db.execute(sql`
				UPDATE transaction_documents SET status='pending',lease_token=NULL,lease_until=NULL,last_error_code='DOCUMENT_RENDER_OR_STORAGE_UNAVAILABLE',
				next_attempt_at=now()+(least(3600,30*power(2,least(attempts-1,7)))::integer*interval '1 second')
				WHERE id=${job.id}::uuid AND lease_token=${job.leaseToken}::uuid AND status='processing'
			`)
			},
		}
	}
}

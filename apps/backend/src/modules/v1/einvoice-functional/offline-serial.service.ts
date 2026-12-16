import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"
import PDFDocument from "pdfkit"

import {
	DOWNTIME_INVOICE_REPORT_NAME,
	DOWNTIME_REPORT_COLUMNS,
	downtimeInvoiceCsv,
	downtimeInvoiceTotals,
	filterDowntimeInvoices,
	type DowntimeInvoiceRow,
	type DowntimeReportHeader,
} from "@repo/contracts/downtime-invoice-report"
import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"
import { CreateSalesInvoiceSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { createDBClient } from "@repo/db/client"
import { DATABASE_UPDATE_MESSAGE, isMissingSchemaError } from "@repo/db/schema-capability"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import {
	assertRecordBranch,
	requireCompanyBranchScope,
	resolveCompanyBranchScope,
} from "@/common/security/company-branch-scope"
import type { V1Inputs } from "@/config/contract-types"
import { offlineNumberReservationEnabled } from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"
import { offlineRequestHash } from "@/modules/v1/workspace-data/offline.model"

import { OFFLINE_ISSUE_AUDIT } from "./offline-issued-invoice"
import {
	nullablePaperText,
	PAPER_PROTOCOL,
	paperCents,
	PaperEnvelopeSchema,
	paperHash,
	paperMoney,
	readPaperEnvelope,
	savedPaperFacts,
	type PaperFacts,
} from "./paper-registration-source"

type SyncInput = V1Inputs["einvoiceFunctional"]["syncOfflineSerial"]
type PaperInput = V1Inputs["einvoiceFunctional"]["recordDowntimePaperInvoice"]
type ReportInput = V1Inputs["einvoiceFunctional"]["downtimeInvoices"]

type StoredInvoice = {
	id: number
	companyId: string
	cashierId: string | null
	transactionNo: string
	requestHash: string | null
	documentType: string
	invoiceNo: string | null
	finalNumber: string | null
	recordOrigin: string | null
	status: string
	branchId: number | null
	zReadingId: number | null
	lockedAt: Date | string | null
	provisional: string | null
	deviceId: string | null
	serverReceivedAt: Date | string | null
	deviceCreatedAt: Date | string | null
	idempotencyKey: string | null
	offlineReference: string | null
	offlineCreatedAt: Date | string | null
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

function iso(value: Date | string | null | undefined) {
	if (!value) return null
	const date = value instanceof Date ? value : new Date(value)
	return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function money(value: unknown) {
	const parsed = Number(value ?? 0)
	return (Number.isFinite(parsed) ? parsed : 0).toFixed(2)
}

@Injectable()
export class OfflineSerialService {
	private readonly db = createDBClient()

	constructor(private readonly invoices: SalesInvoiceOfficialReceiptService) {}

	async ready() {
		const columns = rowsOf<{ columnName: string }>(
			await this.db.execute(sql`
				SELECT column_name AS "columnName"
				FROM information_schema.columns
				WHERE table_schema = current_schema()
					AND table_name = 'sales_invoice'
					AND column_name = 'offline_provisional_number'
			`)
		)
		const tables = rowsOf<{ notices: string | null; paper: string | null }>(
			await this.db.execute(sql`
				SELECT to_regclass('offline_sync_adjustment_notices') AS notices,
					to_regclass('downtime_paper_invoices') AS paper
			`)
		)
		return Boolean(columns[0] && tables[0]?.notices && tables[0]?.paper)
	}

	private async assertReady() {
		if (!(await this.ready())) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
	}

	async sync(input: SyncInput, actorId: string) {
		await this.assertReady()
		const actor = await requireCompanyActor(actorId)
		const createdAt = iso(input.createdAt)
		const canonicalInput = input.createdAt.replace(
			/(?:\.(\d{1,3}))?Z$/,
			(_match, fraction: string | undefined) => `.${(fraction ?? "").padEnd(3, "0")}Z`
		)
		if (!createdAt || createdAt !== canonicalInput)
			throw new BadRequestException("Enter the actual UTC capture time of this offline draft.")
		const reference = input.offlineReference ?? null
		if (
			reference !== null &&
			reference !== formatOfflineInvoiceReference(createdAt, input.idempotencyKey)
		)
			throw new BadRequestException(
				"The offline reference does not match this draft's capture time and key."
			)
		if (input.payload.companyId !== undefined && input.payload.companyId !== actor.companyId)
			throw new ConflictException("This offline draft belongs to another company workspace.")
		const payload = { ...input.payload }
		delete payload.reservedOfficialNumber
		delete payload.deviceId
		// The normal allocator resolves the selected branch; a provisional wire field cannot override it.
		delete payload.issuingBranchCode
		payload.companyId = actor.companyId
		payload.cashierId = actor.id
		const parsed = CreateSalesInvoiceSchema.safeParse(payload)
		if (!parsed.success)
			throw new BadRequestException(parsed.error.issues[0]?.message ?? "Invalid offline invoice.")
		if (parsed.data.recordOrigin === "historical" || parsed.data.manualSerial?.trim())
			throw new BadRequestException(
				"Record original historical or paper invoices in their separate workflow."
			)
		const branchScope = await requireCompanyBranchScope(
			actorId,
			{ write: true, requestedBranchId: parsed.data.branchId, requireConcrete: true },
			this.db
		)
		// Hash the normalized original request before creation assigns its server invoice day.
		// lastCommonNumber is ignored compatibility metadata and never affects hashing or allocation.
		const requestHash = offlineRequestHash(
			actor.id,
			actor.companyId,
			input.idempotencyKey,
			"sales-draft",
			{
				protocol: "immutable-offline-ack-v1",
				payload: parsed.data,
				deviceId: input.deviceId,
				createdAt,
				provisionalNumber: input.provisionalNumber,
				offlineReference: reference,
			}
		)
		const transactionNo = `OFFLINE-${input.idempotencyKey}`
		let invoiceId = await this.findExisting(actor.companyId, input.idempotencyKey, transactionNo)
		if (!invoiceId) {
			try {
				const created = await this.invoices.create(
					parsed.data,
					{ transactionNo, draftOnly: true, qlegalRequestHash: requestHash },
					actor.id
				)
				invoiceId = created.id
			} catch (error) {
				invoiceId = await this.findExisting(actor.companyId, input.idempotencyKey, transactionNo)
				if (!invoiceId) throw error
			}
		}
		return this.db.transaction(async tx => {
			const row = rowsOf<StoredInvoice>(
				await tx.execute(sql`
				SELECT id, company_id AS "companyId", cashier_id AS "cashierId", transaction_no AS "transactionNo",
					qlegal_request_hash AS "requestHash", document_type AS "documentType", invoice_no AS "invoiceNo",
					final_number AS "finalNumber", record_origin AS "recordOrigin", status, branch_id AS "branchId",
					z_reading_id AS "zReadingId", locked_at AS "lockedAt", offline_provisional_number AS provisional,
					client_device_id AS "deviceId", server_received_at AS "serverReceivedAt",
					offline_device_created_at AS "deviceCreatedAt", offline_idempotency_key AS "idempotencyKey",
					offline_reference AS "offlineReference", offline_created_at AS "offlineCreatedAt"
				FROM sales_invoice WHERE id = ${invoiceId} AND company_id = ${actor.companyId} FOR UPDATE
			`)
			)[0]
			if (!row) throw new NotFoundException("The offline invoice could not be found.")
			assertRecordBranch(branchScope, row)
			if (!row.requestHash)
				throw new ConflictException(
					"This earlier offline invoice needs online review because its original request cannot be verified. Do not submit it under a new reference."
				)
			if (
				row.companyId !== actor.companyId ||
				row.cashierId !== actor.id ||
				row.transactionNo !== transactionNo ||
				row.requestHash !== requestHash ||
				row.recordOrigin === "historical" ||
				row.documentType !== parsed.data.documentType ||
				(parsed.data.branchId !== undefined && row.branchId !== parsed.data.branchId)
			)
				throw new ConflictException(
					"This offline reference is already bound to a different invoice request."
				)
			const invoiceNo = row.invoiceNo
			if (!invoiceNo?.trim())
				throw new ConflictException(
					"The saved offline draft has no server invoice number. Review it online."
				)
			if (row.finalNumber !== null && row.finalNumber !== invoiceNo)
				throw new ConflictException(
					"The saved offline mapping disagrees with the issued invoice number. Review it online."
				)
			if (
				(row.idempotencyKey !== null && row.idempotencyKey !== input.idempotencyKey) ||
				(row.deviceId !== null && row.deviceId !== input.deviceId) ||
				(row.provisional !== null && row.provisional !== String(input.provisionalNumber)) ||
				(row.deviceCreatedAt !== null && iso(row.deviceCreatedAt) !== createdAt) ||
				(row.offlineReference !== null && row.offlineReference !== reference) ||
				(row.offlineCreatedAt !== null &&
					(reference === null || iso(row.offlineCreatedAt) !== createdAt))
			)
				throw new ConflictException(
					"The saved offline device or capture provenance does not match this request."
				)
			const complete =
				row.idempotencyKey === input.idempotencyKey &&
				row.deviceId === input.deviceId &&
				row.provisional === String(input.provisionalNumber) &&
				iso(row.deviceCreatedAt) === createdAt &&
				row.finalNumber === invoiceNo &&
				Boolean(iso(row.serverReceivedAt)) &&
				row.offlineReference === reference &&
				(reference === null || iso(row.offlineCreatedAt) === createdAt)
			let syncedAt = iso(row.serverReceivedAt)
			if (!complete) {
				if (row.status !== "draft" || row.lockedAt || row.zReadingId)
					throw new ConflictException(
						"Review this issued or locked invoice online before attaching missing offline provenance."
					)
				const saved = rowsOf<{ serverReceivedAt: Date | string }>(
					await tx.execute(sql`
					UPDATE sales_invoice SET
						offline_provisional_number = ${String(input.provisionalNumber)}, client_device_id = ${input.deviceId},
						offline_device_created_at = ${createdAt}::timestamptz,
						server_received_at = COALESCE(server_received_at, now()), offline_idempotency_key = ${input.idempotencyKey},
						offline_reference = ${reference}, offline_created_at = ${reference === null ? null : createdAt}::timestamptz,
						final_number = ${invoiceNo}
					WHERE id = ${row.id} AND company_id = ${actor.companyId}
					RETURNING server_received_at AS "serverReceivedAt"
				`)
				)[0]
				syncedAt = iso(saved?.serverReceivedAt)
				if (!syncedAt)
					throw new ConflictException(
						"The offline acknowledgment could not be confirmed. Retry the same draft."
					)
			}
			return {
				id: row.id,
				mutationId: input.idempotencyKey,
				recordId: String(row.id),
				referenceNo: invoiceNo,
				invoiceNo,
				provisionalNumber: String(input.provisionalNumber),
				finalNumber: invoiceNo,
				renumbered: false,
				adjustmentDocumentNo: null,
				adjustmentDocumentName: null,
				syncedAt: syncedAt!,
				offlineReference: reference,
				offlineCreatedAt: iso(row.deviceCreatedAt) ?? createdAt,
			}
		})
	}

	/**
	 * OFF-6 (G04): assigned-branch staff read only their branch's offline rows.
	 * Administrators keep today's company-wide result (null = no predicate).
	 */
	private async reconciliationBranch(actor: Awaited<ReturnType<typeof requireCompanyActor>>) {
		if (actor.isAdmin === true) return null
		return (await resolveCompanyBranchScope(actor, {}, this.db)).branchId
	}

	async reconciliation(actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		await this.assertReady()
		const branchFilter = scope.branchId === null ? sql`` : sql`AND i.branch_id = ${scope.branchId}`
		const invoices = rowsOf<{
			id: number
			invoiceNo: string | null
			provisional: string | null
			offlineReference: string | null
			finalNumber: string | null
			createdAt: Date | string | null
			receivedAt: Date | string | null
			deviceId: string | null
			status: string
			renumberedAt: Date | string | null
			reason: string | null
		}>(
			await this.db.execute(sql`
				SELECT i.id, i.invoice_no AS "invoiceNo", i.offline_provisional_number AS provisional,
					i.offline_reference AS "offlineReference",
					COALESCE(i.final_number, receipt.payload->'result'->>'referenceNo') AS "finalNumber",
					COALESCE(i.offline_created_at, i.offline_device_created_at) AS "createdAt",
					COALESCE(i.server_received_at::text, receipt.payload->'result'->>'syncedAt') AS "receivedAt",
					i.client_device_id AS "deviceId", i.status,
					i.renumbered_at AS "renumberedAt", i.renumber_reason AS reason
				FROM sales_invoice i
				LEFT JOIN LATERAL (
					SELECT r.payload FROM gam_page_collections r
					WHERE r.module_key = 'offline-sync-receipts'
						AND r.payload->>'version' = '1'
						AND r.updated_by = i.cashier_id
						AND r.payload->>'requestHash' = i.qlegal_request_hash
						AND r.payload->'result'->>'recordId' = i.id::text
						AND r.payload->'result'->>'mutationId' = substring(i.transaction_no from 9)
						AND i.transaction_no LIKE 'OFFLINE-%'
						AND r.payload->'result'->>'kind' = 'sales-draft'
						AND r.payload->'result'->>'offlineReference' = i.offline_reference
					LIMIT 1
				) receipt ON true
				WHERE i.company_id = ${scope.companyId}
					AND (i.offline_idempotency_key IS NOT NULL OR i.offline_reference IS NOT NULL)
					${branchFilter}
				ORDER BY COALESCE(i.offline_created_at, i.offline_device_created_at) NULLS LAST, i.id
			`)
		)
		const notices = rowsOf<{
			id: number
			documentNo: string
			documentName: string
			salesInvoiceId: number | null
			provisionalNumber: string
			finalNumber: string | null
			offlineCreatedAt: Date | string
			syncedAt: Date | string
			reason: string
			deviceId: string
			userName: string | null
			outcome: string
		}>(
			await this.db.execute(sql`
				SELECT n.id, n.document_no AS "documentNo", n.document_name AS "documentName",
					n.sales_invoice_id AS "salesInvoiceId", n.provisional_number AS "provisionalNumber",
					n.final_number AS "finalNumber", n.offline_created_at AS "offlineCreatedAt",
					n.synced_at AS "syncedAt", n.reason, n.device_id AS "deviceId", n.user_name AS "userName", n.outcome
				FROM offline_sync_adjustment_notices n
				LEFT JOIN sales_invoice i ON i.id = n.sales_invoice_id AND i.company_id = n.company_id
				WHERE n.company_id = ${scope.companyId} ${branchFilter}
				ORDER BY n.id DESC
			`)
		)
		const offlineIssueReviews = await this.offlineIssueReviews(
			scope.companyId,
			invoices.map(row => row.id)
		)
		return {
			invoices: invoices.map(row => {
				const reviewReasons: string[] = [...(offlineIssueReviews.get(row.id) ?? [])]
				if (!row.invoiceNo?.trim()) reviewReasons.push("Server invoice number is missing.")
				if (!iso(row.createdAt)) reviewReasons.push("Device capture time is missing or invalid.")
				if (!iso(row.receivedAt))
					reviewReasons.push("Synchronization acknowledgment time is missing or invalid.")
				if (row.finalNumber && row.invoiceNo && row.finalNumber !== row.invoiceNo)
					reviewReasons.push("Saved acknowledgment number differs from the server invoice number.")
				return {
					id: row.id,
					invoiceNo: row.invoiceNo,
					provisionalNumber: row.provisional,
					offlineReference: row.offlineReference,
					finalNumber: row.finalNumber,
					offlineCreatedAt: iso(row.createdAt),
					syncedAt: iso(row.receivedAt),
					deviceId: row.deviceId,
					status: row.status,
					renumberedAt: iso(row.renumberedAt),
					reason: row.reason,
					reviewReasons,
				}
			}),
			notices: notices.map(row => ({
				id: row.id,
				documentNo: row.documentNo,
				documentName: row.documentName,
				salesInvoiceId: row.salesInvoiceId,
				provisionalNumber: row.provisionalNumber,
				finalNumber: row.finalNumber,
				offlineCreatedAt: iso(row.offlineCreatedAt) ?? "",
				syncedAt: iso(row.syncedAt) ?? "",
				reason: row.reason,
				deviceId: row.deviceId,
				userName: row.userName,
				outcome: row.outcome,
			})),
		}
	}

	/**
	 * RON-342: with the flag on, the review flags of invoices a phone issued
	 * offline with a reserved number (printed totals or date that differ, a
	 * refused posting still unposted). Flag unset: nothing is read.
	 */
	private async offlineIssueReviews(companyId: string, invoiceIds: number[]) {
		const reviews = new Map<number, string[]>()
		if (!offlineNumberReservationEnabled() || !invoiceIds.length) return reviews
		const ids = sql.join(
			invoiceIds.map(id => sql`${String(id)}`),
			sql`, `
		)
		const rows = rowsOf<{ invoiceId: string; reasons: unknown; posted: boolean }>(
			await this.db.execute(sql`
				SELECT a.entity_id AS "invoiceId", a.new_values->'reasons' AS reasons,
					(i.status <> 'draft') AS posted
				FROM audit_logs a
				JOIN sales_invoice i ON i.id::text = a.entity_id AND i.company_id = a.company_id
				WHERE a.company_id = ${companyId} AND a.module = ${OFFLINE_ISSUE_AUDIT.module}
					AND a.entity_name = ${OFFLINE_ISSUE_AUDIT.review} AND a.entity_id IN (${ids})
				ORDER BY a.id
			`)
		)
		const text: Record<string, string> = {
			totals_mismatch: "Printed offline totals differ from the server's calculation.",
			device_date_mismatch: "The device clock's date differs from the printed invoice date.",
			posting_failed: "Recorded with its offline number but not yet posted.",
		}
		for (const row of rows) {
			const id = Number(row.invoiceId)
			const list = reviews.get(id) ?? []
			for (const reason of Array.isArray(row.reasons) ? row.reasons : []) {
				if (reason === "posting_failed" && row.posted) continue
				const message = typeof reason === "string" ? text[reason] : undefined
				if (message && !list.includes(message)) list.push(message)
			}
			reviews.set(id, list)
		}
		return reviews
	}

	async noticePdf(id: number, actorId: string) {
		await this.assertReady()
		const actor = await requireCompanyActor(actorId)
		const notice = (await this.reconciliation(actor.id)).notices.find(row => row.id === id)
		if (!notice) throw new NotFoundException("That adjustment notice was not found.")
		const company = await this.companyHeader(actor.companyId)
		const pdf = await renderNoticePdf(company, notice)
		return {
			filename: `${notice.documentNo}.pdf`,
			pdfBase64: pdf.toString("base64"),
		}
	}

	async recordPaper(input: PaperInput, actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor) || actor.workspaceRole === "viewer")
			throw new ForbiddenException(
				"Accounting write access is required to register paper invoice evidence."
			)
		const issuedDate = input.issuedDate
		if (Boolean(issuedDate) === Boolean(input.issuedAt))
			throw new BadRequestException(
				"Provide either the date printed on the paper invoice or its actual UTC timestamp."
			)
		const now = new Date()
		let issuedAt: string
		if (issuedDate)
			issuedAt = parsePhilippineBusinessDate(issuedDate, "Paper invoice date", now).toISOString()
		else {
			const source = input.issuedAt ?? ""
			const canonical = source.replace(
				/(?:\.(\d{1,3}))?Z$/,
				(_match, part: string | undefined) => `.${(part ?? "").padEnd(3, "0")}Z`
			)
			issuedAt = iso(source) ?? ""
			if (
				!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(source) ||
				!issuedAt ||
				issuedAt !== canonical
			)
				throw new BadRequestException(
					"Enter the actual valid UTC timestamp printed on the paper invoice."
				)
			if (Date.parse(issuedAt) > now.getTime())
				throw new BadRequestException("The paper invoice timestamp cannot be in the future.")
		}
		const bookletSerial = input.bookletSerial?.trim()
		if (
			!bookletSerial ||
			bookletSerial.length > 40 ||
			!/^[A-Za-z0-9][A-Za-z0-9./-]*$/.test(bookletSerial)
		)
			throw new BadRequestException("Enter the original paper booklet serial.")
		const buckets = {
			vatable: paperMoney(input.vatable),
			vat: paperMoney(input.vat),
			exempt: paperMoney(input.exempt),
			zeroRated: paperMoney(input.zeroRated),
		}
		const summed = Object.values(buckets).reduce((sum, value) => sum + paperCents(value), 0n)
		const total = input.total?.trim()
			? paperMoney(input.total)
			: `${summed / 100n}.${String(summed % 100n).padStart(2, "0")}`
		paperMoney(total)
		if (paperCents(total) <= 0n) throw new BadRequestException("Enter the invoice amounts.")
		if (paperCents(total) !== summed)
			throw new BadRequestException(
				"The paper invoice total must equal VATable amount plus VAT, exempt and zero-rated amounts. Review the printed facts; include any discount in its recorded bucket amounts."
			)
		const facts: PaperFacts = {
			companyId: actor.companyId,
			bookletSerial,
			sourceDatePrecision: issuedDate ? "date" : "timestamp",
			sourceIssueDate: issuedDate ?? philippineDateOnly(new Date(issuedAt)),
			issuedAt,
			deviceId: nullablePaperText(input.deviceId),
			customerName: nullablePaperText(input.customerName),
			customerTin: nullablePaperText(input.customerTin),
			humanDetails: nullablePaperText(input.details),
			...buckets,
			total,
		}
		const requestHash = paperHash(facts)
		const envelope = PaperEnvelopeSchema.parse({
			protocol: PAPER_PROTOCOL,
			version: 1,
			requestHash,
			facts,
			recordedBy: { userId: actor.id, userName: actor.name ?? null },
		})
		await this.assertReady()
		const manual = rowsOf<{ id: number }>(
			await this.db.execute(sql`
			SELECT i.id FROM sales_invoice i WHERE i.company_id=${actor.companyId}
			AND btrim(coalesce(to_jsonb(i)->>'manual_serial',''))=${bookletSerial} LIMIT 1
		`)
		)
		if (manual.length)
			throw new ConflictException(
				"This paper serial already has a legacy invoice record. Review that original evidence instead of registering or booking it again."
			)
		const inserted = rowsOf<{ paper: Record<string, unknown> }>(
			await this.db.execute(sql`
			INSERT INTO downtime_paper_invoices (
				company_id, booklet_serial, issued_at, device_id, user_id, user_name,
				customer_name, customer_tin, details, vatable_amount, vat_amount,
				exempt_amount, zero_rated_amount, total_amount, status
			) VALUES (
				${actor.companyId}, ${bookletSerial}, ${issuedAt}::timestamptz,
				${facts.deviceId}, ${actor.id}, ${actor.name}, ${facts.customerName}, ${facts.customerTin}, ${JSON.stringify(envelope)},
				${facts.vatable}, ${facts.vat}, ${facts.exempt}, ${facts.zeroRated}, ${facts.total}, 'recorded'
			) ON CONFLICT (company_id, booklet_serial) DO NOTHING
			RETURNING to_jsonb(downtime_paper_invoices) AS paper
		`)
		)
		const paper =
			inserted[0]?.paper ??
			rowsOf<{ paper: Record<string, unknown> }>(
				await this.db.execute(sql`
			SELECT to_jsonb(p) AS paper FROM downtime_paper_invoices p
			WHERE p.company_id=${actor.companyId} AND p.booklet_serial=${bookletSerial} LIMIT 1
		`)
			)[0]?.paper
		if (!paper)
			throw new ConflictException("The paper invoice was not recorded. Refresh before retrying.")
		const saved = savedPaperFacts(paper, facts.sourceDatePrecision)
		if (paperHash(saved) !== requestHash)
			throw new ConflictException(
				"This paper serial is already bound to different original facts. Review the saved evidence; it was not changed."
			)
		return { id: Number(paper.id), bookletSerial: saved.bookletSerial, total: saved.total }
	}

	async downtimeReport(input: ReportInput, actorId: string) {
		const actor = await requireCompanyActor(actorId)
		// OFF-7 (G04): assigned-branch staff read their branch only. Administrators,
		// and accounts with no branch assignment, keep today's company-wide result.
		const branchId =
			actor.isAdmin !== true && typeof actor.branchId === "number" && actor.branchId > 0
				? await this.reconciliationBranch(actor)
				: null
		const company = await this.companyHeader(actor.companyId)
		const source = (await this.ready()) ? await this.downtimeRows(actor.companyId, branchId) : []
		let rows: DowntimeInvoiceRow[]
		try {
			rows = filterDowntimeInvoices(source, input)
		} catch (error) {
			throw new BadRequestException(
				error instanceof Error ? error.message : "Enter a valid date range."
			)
		}
		const header: DowntimeReportHeader = {
			companyName: company.name,
			tin: company.tin,
			address: company.address,
			from: input.from,
			to: input.to,
			deviceOrUser: input.deviceOrUser,
			generatedAt: new Date().toISOString(),
		}
		return {
			header,
			rows,
			totals: downtimeInvoiceTotals(rows),
			reportName: DOWNTIME_INVOICE_REPORT_NAME,
		}
	}

	async downtimeExport(input: ReportInput & { format: "csv" | "pdf" }, actorId: string) {
		const report = await this.downtimeReport(input, actorId)
		if (input.format === "csv") {
			return {
				filename: "invoices-issued-during-downtime.csv",
				contentType: "text/csv",
				bodyBase64: Buffer.from(downtimeInvoiceCsv(report.header, report.rows), "utf8").toString(
					"base64"
				),
			}
		}
		const pdf = await renderReportPdf(report.header, report.rows)
		return {
			filename: "invoices-issued-during-downtime.pdf",
			contentType: "application/pdf",
			bodyBase64: pdf.toString("base64"),
		}
	}

	private async findExisting(companyId: string, key: string, transactionNo: string) {
		const found = rowsOf<{ id: number }>(
			await this.db.execute(sql`
			SELECT id FROM sales_invoice
			WHERE transaction_no = ${transactionNo}
				OR (company_id = ${companyId} AND offline_idempotency_key = ${key})
			LIMIT 2
		`)
		)
		if (found.length > 1)
			throw new ConflictException(
				"This offline reference matches conflicting saved records. Review them online."
			)
		return found[0]?.id ?? null
	}

	/**
	 * Null branch = company-wide (administrators). With a branch, only invoices
	 * of that branch; the paper register has no branch column, so none of its
	 * rows are attributed to a branch (OFF-7).
	 */
	private async downtimeRows(
		companyId: string,
		branchId: number | null = null
	): Promise<DowntimeInvoiceRow[]> {
		const invoiceBranch = branchId === null ? sql`` : sql`AND i.branch_id = ${branchId}`
		const offline = rowsOf<Record<string, unknown>>(
			await this.db.execute(sql`
				SELECT i.id::text AS id, i.offline_provisional_number AS provisional,
					COALESCE(i.final_number, i.invoice_no) AS final,
					COALESCE(i.offline_device_created_at, i.offline_created_at, i.created_at) AS created,
					i.server_received_at AS synced, i.client_device_id AS device, u.name AS "issuedBy",
					i.cashier_id AS "userId", c.name AS customer, c.tin, i.vatable_amount AS vatable,
					i.output_vat_amount AS vat, i.vat_exempt_amount AS exempt, i.zero_rated_amount AS "zeroRated",
					i.net_amount AS total, i.status,
					(
						SELECT document_no FROM offline_sync_adjustment_notices n
						WHERE n.sales_invoice_id = i.id
						ORDER BY n.id DESC LIMIT 1
					) AS notice
				FROM sales_invoice i
				LEFT JOIN users u ON u.id = i.cashier_id
				LEFT JOIN customers c ON c.id = i.customer_id
				WHERE i.company_id = ${companyId} AND i.offline_provisional_number IS NOT NULL
					${invoiceBranch}
			`)
		).flatMap(row => toDowntimeRow(row, "offline"))
		const paper = (
			branchId !== null
				? []
				: rowsOf<Record<string, unknown>>(
						await this.db.execute(sql`
				SELECT id::text AS id, booklet_serial AS provisional, NULL AS final, issued_at AS created,
					created_at AS synced, device_id AS device, user_name AS "issuedBy", user_id AS "userId",
					customer_name AS customer, customer_tin AS tin, vatable_amount AS vatable,
					vat_amount AS vat, exempt_amount AS exempt, zero_rated_amount AS "zeroRated",
					total_amount AS total, status, details, 'paper_register' AS "sourceKind", NULL AS notice
				FROM downtime_paper_invoices
				WHERE company_id = ${companyId}
			`)
					)
		).flatMap(row => toDowntimeRow(row, "paper"))
		let manual: DowntimeInvoiceRow[] = []
		try {
			manual = rowsOf<Record<string, unknown>>(
				await this.db.execute(sql`
					SELECT i.id::text AS id, i.manual_serial AS provisional, i.invoice_no AS final,
						i.transaction_date AS created, i.created_at AS synced, NULL AS device,
						u.name AS "issuedBy", i.cashier_id AS "userId", c.name AS customer, c.tin,
						i.vatable_amount AS vatable, i.output_vat_amount AS vat,
						i.vat_exempt_amount AS exempt, i.zero_rated_amount AS "zeroRated",
						i.net_amount AS total, i.status, 'manual_invoice' AS "sourceKind", NULL AS notice
					FROM sales_invoice i
					LEFT JOIN users u ON u.id = i.cashier_id
					LEFT JOIN customers c ON c.id = i.customer_id
					WHERE i.company_id = ${companyId}
						AND i.manual_serial IS NOT NULL
						AND i.offline_provisional_number IS NULL
						${invoiceBranch}
				`)
			).flatMap(row => toDowntimeRow(row, "paper"))
		} catch (error) {
			if (!isMissingSchemaError(error)) throw error
		}
		return [...offline, ...paper, ...manual]
	}

	private async companyHeader(companyId: string) {
		const company = rowsOf<{ name: string | null; tin: string | null; address: string | null }>(
			await this.db.execute(sql`
				SELECT COALESCE(legal_name, trade_name) AS name, tin, business_address AS address
				FROM companies WHERE id = ${companyId} LIMIT 1
			`)
		)[0]
		return {
			name: company?.name?.trim() || "Company",
			tin: company?.tin?.trim() || "",
			address: company?.address?.trim() || "",
		}
	}
}

function toDowntimeRow(
	row: Record<string, unknown>,
	source: "offline" | "paper"
): DowntimeInvoiceRow[] {
	const envelope = source === "paper" ? readPaperEnvelope(row.details) : null
	const rawCreated =
		envelope?.facts.sourceDatePrecision === "date" ? envelope.facts.sourceIssueDate : row.created
	const created =
		typeof rawCreated === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawCreated)
			? rawCreated
			: iso(rawCreated as Date | string | null)
	if (!created || typeof row.provisional !== "string" || !row.provisional.trim()) return []
	return [
		{
			id: `${row.sourceKind === "manual_invoice" ? "manual-paper" : source}:${String(row.id)}`,
			source,
			...(row.sourceKind === "paper_register" &&
			Number.isSafeInteger(Number(row.id)) &&
			Number(row.id) > 0
				? { paperRecordId: Number(row.id) }
				: {}),
			provisionalNumber: row.provisional.trim(),
			finalNumber: typeof row.final === "string" && row.final.trim() ? row.final.trim() : null,
			offlineCreatedAt: created,
			syncedAt: iso(row.synced as Date | string | null),
			deviceId: typeof row.device === "string" ? row.device : null,
			issuedBy: typeof row.issuedBy === "string" ? row.issuedBy : null,
			userId: typeof row.userId === "string" ? row.userId : null,
			customerName: typeof row.customer === "string" ? row.customer : null,
			customerTin: typeof row.tin === "string" ? row.tin : null,
			vatable: money(row.vatable),
			vat: money(row.vat),
			exempt: money(row.exempt),
			zeroRated: money(row.zeroRated),
			total: money(row.total),
			status: typeof row.status === "string" ? row.status : "recorded",
			noticeNumber: typeof row.notice === "string" ? row.notice : null,
		},
	]
}

function renderNoticePdf(
	company: { name: string; tin: string; address: string },
	notice: {
		documentNo: string
		documentName: string
		provisionalNumber: string
		finalNumber: string | null
		offlineCreatedAt: string
		syncedAt: string
		reason: string
		deviceId: string
		userName: string | null
		salesInvoiceId: number | null
	}
) {
	return pdfDocument(doc => {
		doc.fontSize(14).text(company.name)
		doc.fontSize(9).text(`TIN: ${company.tin || "—"}`)
		doc.text(company.address || "—")
		doc.moveDown()
		doc.fontSize(13).text(notice.documentName)
		doc.fontSize(10).text(`Serial No. ${notice.documentNo}`)
		doc.moveDown()
		for (const [label, value] of [
			["Provisional offline number", notice.provisionalNumber],
			["Final number", notice.finalNumber || "—"],
			["Offline created", notice.offlineCreatedAt],
			["Sync date/time", notice.syncedAt],
			["Reason", notice.reason],
			["Device ID", notice.deviceId],
			["User", notice.userName || "—"],
			["Sales invoice", notice.salesInvoiceId ? String(notice.salesInvoiceId) : "—"],
		] as const)
			doc.fontSize(10).text(`${label}: ${value}`)
	})
}

function renderReportPdf(header: DowntimeReportHeader, rows: readonly DowntimeInvoiceRow[]) {
	const totals = downtimeInvoiceTotals(rows)
	return pdfDocument(doc => {
		doc.fontSize(14).text(header.companyName)
		doc.fontSize(9).text(`TIN: ${header.tin || "—"}`)
		doc.text(header.address || "—")
		doc.moveDown(0.4)
		doc.fontSize(12).text(DOWNTIME_INVOICE_REPORT_NAME)
		doc.fontSize(9).text(`Period: ${header.from} to ${header.to}`)
		doc.text(`Device or user: ${header.deviceOrUser?.trim() || "All"}`)
		doc.text(`Generated: ${header.generatedAt}`)
		doc.moveDown(0.6)
		doc.fontSize(7).text(DOWNTIME_REPORT_COLUMNS.join(" | "))
		doc.moveDown(0.3)
		for (const row of rows) {
			doc.text(
				[
					row.provisionalNumber,
					row.finalNumber ?? "",
					row.offlineCreatedAt,
					row.syncedAt ?? "",
					row.deviceId ?? "",
					row.issuedBy ?? "",
					row.customerName ?? "",
					row.customerTin ?? "",
					row.vatable,
					row.vat,
					row.exempt,
					row.zeroRated,
					row.total,
					row.status,
					row.noticeNumber ?? "",
				].join(" | ")
			)
		}
		doc.moveDown(0.4)
		doc
			.fontSize(9)
			.text(
				`TOTALS  Count ${totals.count}  VATable ${totals.vatable}  VAT ${totals.vat}  Exempt ${totals.exempt}  Zero-rated ${totals.zeroRated}  Total ${totals.total}`
			)
	}, true)
}

function pdfDocument(draw: (doc: InstanceType<typeof PDFDocument>) => void, landscape = false) {
	return new Promise<Buffer>((resolve, reject) => {
		const doc = new PDFDocument({
			size: "A4",
			layout: landscape ? "landscape" : "portrait",
			margin: 36,
		})
		const chunks: Buffer[] = []
		doc.on("data", chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
		doc.on("end", () => resolve(Buffer.concat(chunks)))
		doc.on("error", reject)
		draw(doc)
		doc.end()
	})
}

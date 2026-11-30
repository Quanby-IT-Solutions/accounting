import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { sql } from "drizzle-orm"
import PDFDocument from "pdfkit"

import {
	DOWNTIME_INVOICE_REPORT_NAME,
	DOWNTIME_REPORT_COLUMNS,
	downtimeInvoiceCsv,
	downtimeInvoiceTotals,
	downtimePaperTotal,
	filterDowntimeInvoices,
	type DowntimeInvoiceRow,
	type DowntimeReportHeader,
} from "@repo/contracts/downtime-invoice-report"
import {
	OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME,
	numericSerial,
	offlineSyncNoticeNumber,
	planOfflineSync,
	syncNotices,
	unrecordedNotices,
	type SerialParty,
} from "@repo/contracts/offline-serial-reconcile"
import { formatInvoiceNumber, normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import { CreateSalesInvoiceSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { createDBClient } from "@repo/db/client"
import { DATABASE_UPDATE_MESSAGE, isMissingSchemaError } from "@repo/db/schema-capability"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs } from "@/config/contract-types"
import { allocateAdjustmentSerial } from "@/modules/v1/adjustment-documents/adjustment-serial"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

type SyncInput = V1Inputs["einvoiceFunctional"]["syncOfflineSerial"]
type PaperInput = V1Inputs["einvoiceFunctional"]["recordDowntimePaperInvoice"]
type ReportInput = V1Inputs["einvoiceFunctional"]["downtimeInvoices"]

type StoredInvoice = {
	id: number
	invoiceNo: string | null
	receiptNo: string | null
	createdAt: Date | string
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
		const payload = { ...input.payload }
		delete payload.reservedOfficialNumber
		delete payload.deviceId
		payload.companyId = actor.companyId
		payload.cashierId = actor.id
		const parsed = CreateSalesInvoiceSchema.safeParse(payload)
		if (!parsed.success)
			throw new BadRequestException(parsed.error.issues[0]?.message ?? "Invalid offline invoice.")
		if (parsed.data.recordOrigin === "historical")
			throw new BadRequestException("A historical record is not an offline invoice.")
		const transactionNo = `OFFLINE-${input.idempotencyKey}`
		let invoiceId = await this.findExisting(actor.companyId, input.idempotencyKey, transactionNo)
		if (!invoiceId) {
			try {
				const created = await this.invoices.create(
					parsed.data,
					{ transactionNo, draftOnly: true },
					actor.id
				)
				invoiceId = created.id
			} catch (error) {
				invoiceId = await this.findExisting(actor.companyId, input.idempotencyKey, transactionNo)
				if (!invoiceId) throw error
			}
		}
		const reference = input.offlineReference?.trim().toUpperCase()
		const referenceOk =
			reference &&
			/^OFF-[0-9]{8}-[0-9]{9}-[0-9A-F]{32}$/.test(reference)
		await this.db.execute(sql`
			UPDATE sales_invoice
			SET offline_provisional_number = COALESCE(offline_provisional_number, ${String(input.provisionalNumber)}),
				client_device_id = COALESCE(client_device_id, ${input.deviceId}),
				offline_device_created_at = COALESCE(offline_device_created_at, ${input.createdAt}::timestamptz),
				server_received_at = COALESCE(server_received_at, now()),
				offline_idempotency_key = COALESCE(offline_idempotency_key, ${input.idempotencyKey}),
				offline_reference = CASE WHEN ${referenceOk} THEN COALESCE(offline_reference, ${reference ?? null}) ELSE offline_reference END,
				offline_created_at = CASE WHEN ${referenceOk} THEN COALESCE(offline_created_at, ${input.createdAt}::timestamptz) ELSE offline_created_at END
			WHERE id = ${invoiceId} AND company_id = ${actor.companyId}
		`)
		const result = await this.reconcile(actor.companyId, actor.id, actor.name, input.lastCommonNumber)
		const assignment = result.assignments.find(row => row.idempotencyKey === input.idempotencyKey)
		const invoiceNo = assignment ? result.formatted.get(assignment.key) : null
		if (!invoiceNo) throw new ConflictException("The offline invoice was saved but not numbered.")
		const notice = result.notices.find(row => row.idempotencyKey === input.idempotencyKey) ?? null
		return {
			id: invoiceId,
			mutationId: input.idempotencyKey,
			recordId: String(invoiceId),
			referenceNo: invoiceNo,
			invoiceNo,
			provisionalNumber: String(input.provisionalNumber),
			finalNumber: invoiceNo,
			renumbered: assignment?.outcome !== null,
			adjustmentDocumentNo: notice?.documentNo ?? null,
			adjustmentDocumentName: notice ? OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME : null,
			syncedAt: new Date().toISOString(),
			offlineReference: referenceOk ? reference : null,
			offlineCreatedAt: input.createdAt,
		}
	}

	async reconciliation(actorId: string) {
		if (!(await this.ready())) return { invoices: [], notices: [] }
		const actor = await requireCompanyActor(actorId)
		const invoices = rowsOf<{
			id: number
			invoiceNo: string | null
			provisional: string | null
			finalNumber: string | null
			createdAt: Date | string | null
			receivedAt: Date | string | null
			deviceId: string | null
			status: string
			renumberedAt: Date | string | null
			reason: string | null
		}>(
			await this.db.execute(sql`
				SELECT id, invoice_no AS "invoiceNo", offline_provisional_number AS provisional,
					final_number AS "finalNumber", offline_device_created_at AS "createdAt",
					server_received_at AS "receivedAt", client_device_id AS "deviceId", status,
					renumbered_at AS "renumberedAt", renumber_reason AS reason
				FROM sales_invoice
				WHERE company_id = ${actor.companyId} AND offline_idempotency_key IS NOT NULL
				ORDER BY offline_device_created_at NULLS LAST, id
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
				SELECT id, document_no AS "documentNo", document_name AS "documentName",
					sales_invoice_id AS "salesInvoiceId", provisional_number AS "provisionalNumber",
					final_number AS "finalNumber", offline_created_at AS "offlineCreatedAt",
					synced_at AS "syncedAt", reason, device_id AS "deviceId", user_name AS "userName", outcome
				FROM offline_sync_adjustment_notices
				WHERE company_id = ${actor.companyId}
				ORDER BY id DESC
			`)
		)
		return {
			invoices: invoices.map(row => ({
				id: row.id,
				invoiceNo: row.invoiceNo,
				provisionalNumber: row.provisional,
				finalNumber: row.finalNumber,
				offlineCreatedAt: iso(row.createdAt),
				syncedAt: iso(row.receivedAt),
				deviceId: row.deviceId,
				status: row.status,
				renumberedAt: iso(row.renumberedAt),
				reason: row.reason,
			})),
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

	async noticePdf(id: number, actorId: string) {
		await this.assertReady()
		const actor = await requireCompanyActor(actorId)
		const notice = (
			await this.reconciliation(actor.id)
		).notices.find(row => row.id === id)
		if (!notice) throw new NotFoundException("That adjustment notice was not found.")
		const company = await this.companyHeader(actor.companyId)
		const pdf = await renderNoticePdf(company, notice)
		return {
			filename: `${notice.documentNo}.pdf`,
			pdfBase64: pdf.toString("base64"),
		}
	}

	async recordPaper(input: PaperInput, actorId: string) {
		await this.assertReady()
		const actor = await requireCompanyActor(actorId)
		const total = downtimePaperTotal(input)
		if (Number(total) <= 0) throw new BadRequestException("Enter the invoice amounts.")
		const issuedAt = new Date(input.issuedAt)
		if (!Number.isFinite(issuedAt.getTime()))
			throw new BadRequestException("Enter the date and time printed on the paper invoice.")
		const inserted = rowsOf<{ id: number }>(
			await this.db.execute(sql`
				INSERT INTO downtime_paper_invoices (
					company_id, booklet_serial, issued_at, device_id, user_id, user_name,
					customer_name, customer_tin, details, vatable_amount, vat_amount,
					exempt_amount, zero_rated_amount, total_amount, status
				) VALUES (
					${actor.companyId}, ${input.bookletSerial}, ${issuedAt.toISOString()}::timestamptz,
					${input.deviceId ?? null}, ${actor.id}, ${actor.name},
					${input.customerName ?? null}, ${input.customerTin ?? null}, ${input.details ?? null},
					${money(input.vatable)}, ${money(input.vat)}, ${money(input.exempt)},
					${money(input.zeroRated)}, ${total}, 'recorded'
				)
				ON CONFLICT (company_id, booklet_serial) DO NOTHING
				RETURNING id
			`)
		)
		const id =
			inserted[0]?.id ??
			rowsOf<{ id: number }>(
				await this.db.execute(sql`
					SELECT id FROM downtime_paper_invoices
					WHERE company_id = ${actor.companyId} AND booklet_serial = ${input.bookletSerial}
					LIMIT 1
				`)
			)[0]?.id
		if (!id) throw new ConflictException("The paper invoice was not recorded.")
		return { id, bookletSerial: input.bookletSerial, total }
	}

	async downtimeReport(input: ReportInput, actorId: string) {
		const actor = await requireCompanyActor(actorId)
		const company = await this.companyHeader(actor.companyId)
		const source = (await this.ready()) ? await this.downtimeRows(actor.companyId) : []
		let rows: DowntimeInvoiceRow[]
		try {
			rows = filterDowntimeInvoices(source, input)
		} catch (error) {
			throw new BadRequestException(error instanceof Error ? error.message : "Enter a valid date range.")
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
		return { header, rows, totals: downtimeInvoiceTotals(rows), reportName: DOWNTIME_INVOICE_REPORT_NAME }
	}

	async downtimeExport(input: ReportInput & { format: "csv" | "pdf" }, actorId: string) {
		const report = await this.downtimeReport(input, actorId)
		if (input.format === "csv") {
			return {
				filename: "invoices-issued-during-downtime.csv",
				contentType: "text/csv",
				bodyBase64: Buffer.from(downtimeInvoiceCsv(report.header, report.rows), "utf8").toString("base64"),
			}
		}
		const pdf = await renderReportPdf(report.header, report.rows)
		return {
			filename: "invoices-issued-during-downtime.pdf",
			contentType: "application/pdf",
			bodyBase64: pdf.toString("base64"),
		}
	}

	private async noticeSerial(
		tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
		companyId: string,
		branchId: number | null,
		invoiceNumbers: string[]
	) {
		await tx.execute(sql`SAVEPOINT offline_notice_serial`)
		try {
			const allocated = await allocateAdjustmentSerial(tx, {
				companyId,
				branchId,
				documentType: "offline_sync",
				invoiceNumbers,
			})
			await tx.execute(sql`RELEASE SAVEPOINT offline_notice_serial`)
			return allocated.documentNo
		} catch (error) {
			await tx.execute(sql`ROLLBACK TO SAVEPOINT offline_notice_serial`)
			if (!(error instanceof BadRequestException) || error.message !== DATABASE_UPDATE_MESSAGE)
				throw error
		}
		const sequence = rowsOf<{ issued: string | number }>(
			await tx.execute(sql`
				INSERT INTO offline_sync_notice_series (company_id, next_no)
				VALUES (${companyId}, 2)
				ON CONFLICT (company_id) DO UPDATE
					SET next_no = offline_sync_notice_series.next_no + 1
				RETURNING next_no - 1 AS issued
			`)
		)[0]
		const issued = Number(sequence?.issued)
		if (!Number.isSafeInteger(issued) || issued < 1)
			throw new ConflictException("The adjustment notice number was not issued.")
		return offlineSyncNoticeNumber(issued)
	}

	private async findExisting(companyId: string, key: string, transactionNo: string) {
		const found = rowsOf<{ id: number }>(
			await this.db.execute(sql`
				SELECT id FROM sales_invoice
				WHERE company_id = ${companyId}
					AND (offline_idempotency_key = ${key} OR transaction_no = ${transactionNo})
				ORDER BY CASE WHEN offline_idempotency_key = ${key} THEN 0 ELSE 1 END, id
				LIMIT 1
			`)
		)
		return found[0]?.id ?? null
	}

	private async reconcile(companyId: string, userId: string, userName: string | null, watermark: number) {
		return this.db.transaction(async tx => {
			const series = rowsOf<{
				id: number
				startNo: string | number
				nextNo: string | number
				endNo: string | number
				digits: number | null
			}>(
				await tx.execute(sql`
					SELECT id, start_no AS "startNo", next_no AS "nextNo", end_no AS "endNo",
						(SELECT invoice_number_digits FROM companies WHERE companies.id = document_series.company_id) AS digits
					FROM document_series
					WHERE company_id = ${companyId}
						AND document_type IN ('sales_invoice', 'invoice')
						AND is_primary = true AND is_active = true AND status = 'active'
					ORDER BY CASE WHEN document_type = 'sales_invoice' THEN 0 ELSE 1 END, created_at
					LIMIT 1
					FOR UPDATE
				`)
			)[0]
			if (!series) throw new BadRequestException("No active sales invoice series is configured.")
			const stored = rowsOf<StoredInvoice>(
				await tx.execute(sql`
					SELECT id, invoice_no AS "invoiceNo", receipt_no AS "receiptNo", created_at AS "createdAt",
						record_origin AS "recordOrigin", status, branch_id AS "branchId",
						z_reading_id AS "zReadingId", locked_at AS "lockedAt",
						offline_provisional_number AS provisional, client_device_id AS "deviceId",
						server_received_at AS "serverReceivedAt", offline_device_created_at AS "deviceCreatedAt",
						offline_idempotency_key AS "idempotencyKey"
					FROM sales_invoice
					WHERE company_id = ${companyId}
					FOR UPDATE
				`)
			)
			const protectedNumbers = new Set(
				stored.flatMap(row => {
					if (
						row.recordOrigin === "historical" ||
						row.status === "void" ||
						row.lockedAt ||
						row.zReadingId
					) {
						const number = numericSerial(row.invoiceNo)
						return number ? [number] : []
					}
					return []
				})
			)
			const parties: SerialParty[] = stored.flatMap(row => {
				if (
					row.recordOrigin === "historical" ||
					row.status === "void" ||
					row.lockedAt ||
					row.zReadingId
				)
					return []
				const currentNumber = numericSerial(row.invoiceNo)
				const provisionalNumber = numericSerial(row.provisional)
				if (currentNumber === null && provisionalNumber === null) return []
				const created = iso(row.deviceCreatedAt) ?? iso(row.createdAt)
				const received = iso(row.serverReceivedAt) ?? iso(row.createdAt)
				if (!created || !received) return []
				return [
					{
						key: `invoice:${row.id}`,
						source: row.idempotencyKey ? "offline" : "online",
						createdAt: created,
						serverReceivedAt: received,
						deviceId: row.deviceId || (row.idempotencyKey ? "device" : "online"),
						currentNumber,
						provisionalNumber,
						idempotencyKey: row.idempotencyKey,
					},
				]
			})
			const plan = planOfflineSync({
				clientWatermark: watermark,
				seriesStartNo: Number(series.startNo) || 1,
				invoices: parties,
			})
			if (plan.assignments.length > 500)
				throw new BadRequestException(
					"Too many invoices sit after the last number this device synced. Refresh the invoice list while online, then sync again."
				)
			if (plan.assignments.some(row => protectedNumbers.has(row.finalNumber)))
				throw new ConflictException(
					"A closed or manual invoice already uses a number needed for this sync."
				)
			const digits = normalizeInvoiceNumberDigits(series.digits)
			const formatted = new Map<string, string>()
			for (const assignment of plan.assignments) {
				try {
					formatted.set(assignment.key, formatInvoiceNumber(assignment.finalNumber, digits))
				} catch (error) {
					throw new BadRequestException(
						error instanceof Error ? error.message : "The final invoice number is not valid."
					)
				}
			}
			const byId = new Map(stored.map(row => [row.id, row]))
			const changing = plan.assignments.filter(assignment => {
				const id = Number(assignment.key.slice("invoice:".length))
				const current = byId.get(id)
				return current && current.invoiceNo !== formatted.get(assignment.key)
			})
			for (const assignment of changing) {
				const id = Number(assignment.key.slice("invoice:".length))
				const temporary = `TMP-${id}`
				await tx.execute(sql`
					UPDATE sales_invoice
					SET invoice_no = ${temporary}, receipt_no = ${temporary}, updated_at = now()
					WHERE id = ${id} AND company_id = ${companyId}
				`)
			}
			for (const assignment of plan.assignments) {
				const id = Number(assignment.key.slice("invoice:".length))
				const number = formatted.get(assignment.key)!
				const current = byId.get(id)
				const changed = Boolean(assignment.reason)
				await tx.execute(sql`
					UPDATE sales_invoice
					SET invoice_no = ${number},
						receipt_no = ${number},
						final_number = ${number},
						renumbered_at = CASE WHEN ${changed} THEN COALESCE(renumbered_at, now()) ELSE renumbered_at END,
						renumber_reason = CASE WHEN ${changed} THEN ${assignment.reason} ELSE renumber_reason END,
						updated_at = now()
					WHERE id = ${id} AND company_id = ${companyId}
				`)
				if (changed && current?.invoiceNo !== number) {
					await tx.execute(sql`
						INSERT INTO audit_logs (
							company_id, branch_id, user_id, user_name, action, module, entity_name, entity_id, activity, old_values, new_values
						) VALUES (
							${companyId}, ${current?.branchId ?? null}, ${userId}, ${userName}, 'update',
							'offline_sync', 'sales_invoice', ${String(id)},
							${`Renumbered sales invoice ${current?.invoiceNo ?? "unnumbered"} to final No. ${number}.`},
							${JSON.stringify({ invoiceNo: current?.invoiceNo ?? null, provisional: assignment.provisionalNumber })}::jsonb,
							${JSON.stringify({ invoiceNo: number, reason: assignment.reason })}::jsonb
						)
					`)
				}
			}
			const recorded = rowsOf<{ idempotencyKey: string; finalNumber: string }>(
				await tx.execute(sql`
					SELECT idempotency_key AS "idempotencyKey", final_number AS "finalNumber"
					FROM offline_sync_adjustment_notices
					WHERE company_id = ${companyId}
				`)
			).flatMap(row => {
				const finalNumber = numericSerial(row.finalNumber)
				return finalNumber ? [{ idempotencyKey: row.idempotencyKey, finalNumber }] : []
			})
			const fresh = unrecordedNotices(syncNotices(plan.assignments), recorded)
			const notices: { idempotencyKey: string; documentNo: string }[] = []
			const invoiceNumbers = stored.flatMap(row => (row.invoiceNo ? [row.invoiceNo] : []))
			for (const notice of fresh) {
				const invoiceId = Number(notice.invoiceKey.slice("invoice:".length))
				const documentNo = await this.noticeSerial(
					tx,
					companyId,
					byId.get(invoiceId)?.branchId ?? null,
					invoiceNumbers
				)
				const inserted = rowsOf<{ id: number }>(
					await tx.execute(sql`
						INSERT INTO offline_sync_adjustment_notices (
							company_id, document_no, document_name, sales_invoice_id, idempotency_key,
							provisional_number, final_number, offline_created_at, synced_at, reason,
							device_id, user_id, user_name, outcome
						) VALUES (
							${companyId}, ${documentNo}, ${OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME}, ${invoiceId},
							${notice.idempotencyKey}, ${String(notice.provisionalNumber)}, ${formatted.get(notice.invoiceKey) ?? String(notice.finalNumber)},
							${notice.createdAt}::timestamptz, now(), ${notice.reason}, ${notice.deviceId},
							${userId}, ${userName}, ${notice.outcome}
						)
						ON CONFLICT (company_id, idempotency_key, final_number) DO NOTHING
						RETURNING id
					`)
				)
				if (inserted[0]) {
					notices.push({ idempotencyKey: notice.idempotencyKey, documentNo })
					await tx.execute(sql`
						INSERT INTO audit_logs (
							company_id, user_id, user_name, action, module, entity_name, entity_id, activity, new_values
						) VALUES (
							${companyId}, ${userId}, ${userName}, 'create', 'offline_sync',
							'offline_sync_adjustment_notice', ${String(inserted[0].id)},
							${`Generated ${OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME} ${documentNo} for sales invoice ${invoiceId}.`},
							${JSON.stringify({
								documentNo,
								documentName: OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME,
								salesInvoiceId: invoiceId,
								provisionalNumber: notice.provisionalNumber,
								finalNumber: notice.finalNumber,
							})}::jsonb
						)
					`)
				}
			}
			const kept = stored.flatMap(row => {
				if (plan.assignments.some(assignment => assignment.key === `invoice:${row.id}`)) return []
				const number = numericSerial(row.invoiceNo)
				return number ? [number] : []
			})
			const assignedMax = plan.assignments.reduce((highest, row) => Math.max(highest, row.finalNumber), 0)
			const nextNo = Math.max(assignedMax, ...kept, 0) + 1
			if (nextNo > Number(series.endNo))
				throw new BadRequestException("The sales invoice series does not have enough unused numbers.")
			await tx.execute(sql`
				UPDATE document_series
				SET next_no = ${nextNo}, updated_at = now()
				WHERE id = ${series.id} AND next_no IS DISTINCT FROM ${nextNo}
			`)
			return { assignments: plan.assignments, formatted, notices }
		})
	}

	private async downtimeRows(companyId: string): Promise<DowntimeInvoiceRow[]> {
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
			`)
		).flatMap(row => toDowntimeRow(row, "offline"))
		const paper = rowsOf<Record<string, unknown>>(
			await this.db.execute(sql`
				SELECT id::text AS id, booklet_serial AS provisional, NULL AS final, issued_at AS created,
					created_at AS synced, device_id AS device, user_name AS "issuedBy", user_id AS "userId",
					customer_name AS customer, customer_tin AS tin, vatable_amount AS vatable,
					vat_amount AS vat, exempt_amount AS exempt, zero_rated_amount AS "zeroRated",
					total_amount AS total, status, NULL AS notice
				FROM downtime_paper_invoices
				WHERE company_id = ${companyId}
			`)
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
						i.net_amount AS total, i.status, NULL AS notice
					FROM sales_invoice i
					LEFT JOIN users u ON u.id = i.cashier_id
					LEFT JOIN customers c ON c.id = i.customer_id
					WHERE i.company_id = ${companyId}
						AND i.manual_serial IS NOT NULL
						AND i.offline_provisional_number IS NULL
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

function toDowntimeRow(row: Record<string, unknown>, source: "offline" | "paper"): DowntimeInvoiceRow[] {
	const created = iso(row.created as Date | string | null)
	if (!created || typeof row.provisional !== "string" || !row.provisional.trim()) return []
	return [
		{
			id: `${source}:${String(row.id)}`,
			source,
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
		doc.fontSize(9).text(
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

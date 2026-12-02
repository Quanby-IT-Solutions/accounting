import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"
import PDFDocument from "pdfkit"
import { z } from "zod"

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
import type { V1Inputs } from "@/config/contract-types"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"
import { offlineRequestHash } from "@/modules/v1/workspace-data/offline.model"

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

const PAPER_PROTOCOL = "paper-downtime-registration-v1"
const PaperFactsSchema = z
	.object({
		companyId: z.string().min(1),
		bookletSerial: z.string().min(1).max(40),
		sourceDatePrecision: z.enum(["date", "timestamp"]),
		sourceIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
		issuedAt: z.string(),
		deviceId: z.string().max(64).nullable(),
		customerName: z.string().max(160).nullable(),
		customerTin: z.string().max(40).nullable(),
		humanDetails: z.string().max(500).nullable(),
		vatable: z.string(),
		vat: z.string(),
		exempt: z.string(),
		zeroRated: z.string(),
		total: z.string(),
	})
	.strict()
type PaperFacts = z.infer<typeof PaperFactsSchema>
const PaperEnvelopeSchema = z
	.object({
		protocol: z.literal(PAPER_PROTOCOL),
		version: z.literal(1),
		requestHash: z.string().regex(/^[a-f0-9]{64}$/),
		facts: PaperFactsSchema,
		recordedBy: z.object({ userId: z.string(), userName: z.string().nullable() }).strict(),
	})
	.strict()
const paperHash = (facts: PaperFacts) =>
	createHash("sha256").update(JSON.stringify(facts)).digest("hex")
const nullablePaperText = (value: unknown) =>
	typeof value === "string" && value.trim() ? value.trim() : null
function paperMoney(value: unknown): string {
	const source = value === undefined || value === null || value === "" ? "0" : String(value)
	if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(source))
		throw new BadRequestException(
			"Paper invoice amounts must be nonnegative amounts with at most two decimal places."
		)
	const [whole, fraction = ""] = source.split(".")
	return `${BigInt(whole!)}.${fraction.padEnd(2, "0")}`
}
const paperCents = (value: string) => BigInt(value.replace(".", ""))
function readPaperEnvelope(details: unknown) {
	if (typeof details !== "string" || !details.trim().startsWith("{")) return null
	let raw: unknown
	try {
		raw = JSON.parse(details)
	} catch {
		return null
	}
	if (!raw || typeof raw !== "object" || !("protocol" in raw) || raw.protocol !== PAPER_PROTOCOL)
		return null
	const parsed = PaperEnvelopeSchema.safeParse(raw)
	if (!parsed.success || paperHash(parsed.data.facts) !== parsed.data.requestHash)
		throw new ConflictException(
			"The saved paper invoice evidence needs review; it was not changed."
		)
	return parsed.data
}

function savedPaperFacts(
	row: Record<string, unknown>,
	requestedPrecision: PaperFacts["sourceDatePrecision"]
): PaperFacts {
	const envelope = readPaperEnvelope(row.details)
	if (!envelope && requestedPrecision === "date")
		throw new ConflictException(
			"This legacy paper invoice has no recorded date precision. Review its original evidence before retrying; it was not changed."
		)
	const issuedAt = iso(row.issued_at as Date | string)
	if (!issuedAt) throw new ConflictException("The saved paper invoice date needs review.")
	const savedMoney = (value: unknown) => {
		try {
			return paperMoney(value)
		} catch {
			throw new ConflictException(
				"The saved paper invoice amounts need review; they were not changed."
			)
		}
	}
	const facts: PaperFacts = {
		companyId: String(row.company_id),
		bookletSerial: String(row.booklet_serial),
		sourceDatePrecision: envelope?.facts.sourceDatePrecision ?? "timestamp",
		sourceIssueDate: envelope?.facts.sourceIssueDate ?? philippineDateOnly(new Date(issuedAt)),
		issuedAt,
		deviceId: nullablePaperText(row.device_id),
		customerName: nullablePaperText(row.customer_name),
		customerTin: nullablePaperText(row.customer_tin),
		humanDetails: envelope ? envelope.facts.humanDetails : nullablePaperText(row.details),
		vatable: savedMoney(row.vatable_amount),
		vat: savedMoney(row.vat_amount),
		exempt: savedMoney(row.exempt_amount),
		zeroRated: savedMoney(row.zero_rated_amount),
		total: savedMoney(row.total_amount),
	}
	if (envelope && paperHash(facts) !== envelope.requestHash)
		throw new ConflictException("The saved paper invoice facts need review; they were not changed.")
	return facts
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
		const company = await this.companyHeader(actor.companyId)
		const source = (await this.ready()) ? await this.downtimeRows(actor.companyId) : []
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
					total_amount AS total, status, details, NULL AS notice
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

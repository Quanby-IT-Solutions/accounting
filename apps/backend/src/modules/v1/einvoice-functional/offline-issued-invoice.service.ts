import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { HEAD_OFFICE_SERIES_CODE, seriesBranchCode } from "@repo/contracts/bir-functional"
import { normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import { CreateSalesInvoiceSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { createDBClient, type DBClient } from "@repo/db/client"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import {
	assertOfflineNumberReservationAllowed,
	OFFLINE_ISSUE_TRANSACTION_PREFIX,
} from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import type { OfflineIssueHooks } from "@/modules/v1/sales-invoice-official-receipt/invoice-create-options"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

import {
	canonicalDeviceInstant,
	compareOfflineTotals,
	OFFLINE_ISSUE_AUDIT,
	offlineIssueRequestHash,
	reservedInvoiceNumber,
	serverTotalsView,
	type OfflineIssueInput,
	type OfflineIssueResult,
	type PrintedTotals,
	type ReviewReason,
	type TotalsMismatch,
} from "./offline-issued-invoice"
import { RESERVATION_AUDIT } from "./offline-number-reservation.service"
import { OfflineSerialService } from "./offline-serial.service"

type Executor = Pick<DBClient, "execute">

type Reservation = {
	blockId: number
	userId: string | null
	deviceId: string
	branchCode: string
	documentType: string
	startNo: number
	endNo: number
	createdAt: Date | string
	counterScope: string | null
	values: {
		deviceId?: string
		branchId?: number | string
		documentType?: string
		prefix?: string
		digits?: number
	} | null
}

type StoredIssue = {
	id: number
	companyId: string
	branchId: number | null
	cashierId: string | null
	status: string
	invoiceNo: string | null
	requestHash: string | null
	journalEntryId: number | null
}

type IssuedEvidence = {
	operationId?: string
	reservationId?: number
	seriesNumber?: number
	invoiceNo?: string
	issuedDate?: string
	serverReceivedAt?: string
	totalsMatch?: boolean
	mismatches?: TotalsMismatch[]
	serverTotals?: PrintedTotals
	reviewReasons?: ReviewReason[]
}

/** Errors of the claim itself: they never bind a printed number to a refusal. */
const CLAIM_REASONS = new Set([
	"NOT_YOUR_RESERVATION",
	"NUMBER_NOT_IN_RESERVATION",
	"NUMBER_ALREADY_USED",
	"NUMBER_BOUND_TO_OTHER_OPERATION",
	"WRONG_DOCUMENT_TYPE",
])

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

function errorReason(error: unknown) {
	if (!(error instanceof HttpException)) return null
	const response = error.getResponse()
	return response && typeof response === "object" && "reason" in response
		? String((response as { reason?: unknown }).reason)
		: null
}

/**
 * RON-342: the server's record of an invoice a phone already issued and printed
 * offline with a reserved number (RON-340). Off unless
 * OFFLINE_NUMBER_RESERVATION_ENABLED=true; unset, the route answers the
 * unchanged offline gate (409).
 *
 * Two steps, so a printed invoice is never lost and its number never reused:
 * 1. One transaction claims the number (unused → used, only in a block this
 *    user reserved for this device and branch), writes the invoice with the
 *    printed date and the server's own totals, its offline provenance and an
 *    audit row comparing the printed figures (P05) with the server's.
 * 2. The invoice is posted through the normal posting path. A refused posting
 *    leaves the numbered record in place, flagged for review; the number stays
 *    claimed by it.
 * The same operation (transaction_no OFFLINE-ISSUE-<operationId>) is recorded once.
 */
@Injectable()
export class OfflineIssuedInvoiceService {
	private readonly db = createDBClient()

	constructor(
		private readonly invoices: SalesInvoiceOfficialReceiptService,
		private readonly offlineSerial: OfflineSerialService
	) {}

	async sync(input: OfflineIssueInput, actorId: string): Promise<OfflineIssueResult> {
		assertOfflineNumberReservationAllowed()
		await this.assertReady()
		const scope = await requireCompanyBranchScope(
			actorId,
			{ write: true, requireConcrete: true },
			this.db
		)
		const companyId = scope.companyId
		const branchId = scope.branchId as number
		const deviceIssuedAt = canonicalDeviceInstant(input.deviceIssuedAt)
		if (!deviceIssuedAt)
			throw new BadRequestException("Send the device's actual UTC time of issue.")
		parsePhilippineBusinessDate(input.issuedDate, "The printed invoice date")
		const payload = this.payload(input, companyId, actorId, branchId)
		const requestHash = offlineIssueRequestHash(actorId, companyId, input, payload)
		const transactionNo = `${OFFLINE_ISSUE_TRANSACTION_PREFIX}${input.operationId}`

		const existing = await this.findByOperation(companyId, transactionNo)
		if (existing) return this.settle(existing, actorId, branchId, requestHash, true)

		const documentType =
			payload.documentType === "service_invoice" || payload.documentType === "commercial_invoice"
				? payload.documentType
				: "sales_invoice"
		let reservation: Reservation | null = null
		let invoiceId: number
		try {
			reservation = await this.reservation(this.db, companyId, input, actorId, branchId)
			await this.assertNumberFree(this.db, companyId, reservation, input)
			if (documentType !== reservation.documentType)
				throw new ConflictException({
					message: "The invoice type differs from the reserved number's invoice type.",
					reason: "WRONG_DOCUMENT_TYPE",
				})
			const created = await this.invoices.create(
				payload,
				{
					transactionNo,
					draftOnly: true,
					qlegalRequestHash: requestHash,
					offlineIssue: this.hooks(input, {
						companyId,
						branchId,
						actorId,
						requestHash,
						deviceIssuedAt,
					}),
				},
				actorId
			)
			invoiceId = created.id
		} catch (error) {
			// A duplicate in flight: answer from the record the first one wrote.
			const raced = await this.findByOperation(companyId, transactionNo)
			if (raced) return this.settle(raced, actorId, branchId, requestHash, true)
			if (reservation)
				await this.recordRefusal(error, input, companyId, branchId, actorId, reservation)
			throw error
		}
		const created = await this.findByOperation(companyId, transactionNo)
		if (!created || created.id !== invoiceId)
			throw new ConflictException(
				"The offline invoice could not be read back. Retry the same sync."
			)
		return this.settle(created, actorId, branchId, requestHash, false)
	}

	private async assertReady() {
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional || !ready.branchSeries || !(await this.offlineSerial.ready()))
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
	}

	/** The invoice body as salesInvoices.create takes it; identity fields are the server's. */
	private payload(input: OfflineIssueInput, companyId: string, actorId: string, branchId: number) {
		const body: Record<string, unknown> = { ...input.payload }
		if (body.companyId !== undefined && body.companyId !== companyId)
			throw new ConflictException("This offline invoice belongs to another company workspace.")
		if (body.branchId !== undefined && body.branchId !== branchId)
			throw new ConflictException("This offline invoice belongs to another branch workspace.")
		if (
			body.recordOrigin === "historical" ||
			(typeof body.manualSerial === "string" && body.manualSerial.trim())
		)
			throw new BadRequestException(
				"Record original historical or paper invoices in their separate workflow."
			)
		for (const key of [
			"reservedOfficialNumber",
			"deviceId",
			"issuingBranchCode",
			"manualSerial",
			"downtimeReason",
			"downtimeFrom",
			"downtimeTo",
		])
			delete body[key]
		const parsed = CreateSalesInvoiceSchema.safeParse({
			...body,
			companyId,
			branchId,
			cashierId: actorId,
			transactionDate: input.issuedDate,
		})
		if (!parsed.success)
			throw new BadRequestException(parsed.error.issues[0]?.message ?? "Invalid offline invoice.")
		return parsed.data
	}

	private async findByOperation(companyId: string, transactionNo: string) {
		return (
			rowsOf<StoredIssue>(
				await this.db.execute(sql`
					SELECT id, company_id AS "companyId", branch_id AS "branchId", cashier_id AS "cashierId",
						status, invoice_no AS "invoiceNo", qlegal_request_hash AS "requestHash",
						canonical_journal_entry_id AS "journalEntryId"
					FROM sales_invoice
					WHERE company_id = ${companyId} AND transaction_no = ${transactionNo}
					LIMIT 1
				`)
			)[0] ?? null
		)
	}

	/**
	 * The block, read with its reservation audit row (RON-340): it must be this
	 * user's, for this device, branch and invoice type, and the printed number
	 * must be in it, formatted with the prefix and digits stored at reservation.
	 */
	private async reservation(
		tx: Executor,
		companyId: string,
		input: OfflineIssueInput,
		actorId: string,
		branchId: number,
		lock = false
	): Promise<Reservation & { prefix: string; digits: number }> {
		const row = rowsOf<Reservation>(
			await tx.execute(sql`
				SELECT b.id AS "blockId", a.user_id AS "userId", b.device_id AS "deviceId",
					b.branch_code AS "branchCode", b.document_type AS "documentType",
					b.start_no AS "startNo", b.end_no AS "endNo", b.created_at AS "createdAt",
					to_jsonb(b)->>'counter_scope' AS "counterScope", a.new_values AS "values"
				FROM offline_number_blocks b
				JOIN audit_logs a ON a.entity_id = b.id::text AND a.company_id = b.company_id
					AND a.module = ${RESERVATION_AUDIT.module}
					AND a.entity_name = ${RESERVATION_AUDIT.entityName}
					AND a.action = 'create'
				WHERE b.id = ${input.reservationId} AND b.company_id = ${companyId}
				ORDER BY a.id LIMIT 1
				${lock ? sql`FOR UPDATE OF b` : sql``}
			`)
		)[0]
		if (
			!row ||
			row.userId !== actorId ||
			row.deviceId !== input.deviceId ||
			row.values?.deviceId !== input.deviceId ||
			Number(row.values?.branchId) !== branchId
		)
			throw new ForbiddenException({
				message:
					"This number was not reserved by you on this device for the selected branch. It was not recorded.",
				reason: "NOT_YOUR_RESERVATION",
			})
		const startNo = Number(row.startNo)
		const endNo = Number(row.endNo)
		const prefix = row.values?.prefix ?? ""
		const digits = normalizeInvoiceNumberDigits(row.values?.digits)
		if (
			input.seriesNumber < startNo ||
			input.seriesNumber > endNo ||
			reservedInvoiceNumber(prefix, input.seriesNumber, digits) !== input.invoiceNo
		)
			throw new ConflictException({
				message: "The printed number is not this reservation's number.",
				reason: "NUMBER_NOT_IN_RESERVATION",
			})
		return { ...row, blockId: Number(row.blockId), startNo, endNo, prefix, digits }
	}

	/** A number refused for another operation, or already used, is never taken again. */
	private async assertNumberFree(
		tx: Executor,
		companyId: string,
		reservation: Reservation,
		input: OfflineIssueInput
	) {
		const bound = rowsOf<{ operationId: string }>(
			await tx.execute(sql`
				SELECT a.new_values->>'operationId' AS "operationId" FROM audit_logs a
				WHERE a.company_id = ${companyId} AND a.module = ${OFFLINE_ISSUE_AUDIT.module}
					AND a.entity_name = ${OFFLINE_ISSUE_AUDIT.refused}
					AND a.entity_id = ${`${reservation.blockId}:${input.seriesNumber}`}
					AND a.new_values->>'operationId' <> ${input.operationId}
				LIMIT 1
			`)
		)[0]
		if (bound)
			throw new ConflictException({
				message:
					"This printed number belongs to another offline invoice that was refused. Review it online.",
				reason: "NUMBER_BOUND_TO_OTHER_OPERATION",
			})
		const used = rowsOf<{ status: string }>(
			await tx.execute(sql`
				SELECT status FROM offline_number_usage
				WHERE block_id = ${reservation.blockId} AND number_value = ${input.seriesNumber}
				LIMIT 1
			`)
		)[0]
		if (!used || used.status !== "unused")
			throw new ConflictException({
				message: "This reserved number was already used by another invoice.",
				reason: "NUMBER_ALREADY_USED",
			})
	}

	private hooks(
		input: OfflineIssueInput,
		context: {
			companyId: string
			branchId: number
			actorId: string
			requestHash: string
			deviceIssuedAt: string
		}
	): OfflineIssueHooks {
		const { companyId, branchId, actorId } = context
		let reservation: (Reservation & { prefix: string; digits: number }) | null = null
		return {
			claim: async (tx, { documentType, issuingBranchId }) => {
				if (issuingBranchId !== branchId)
					throw new ConflictException("The invoice branch differs from the reserved branch.")
				reservation = await this.reservation(tx, companyId, input, actorId, branchId, true)
				if (documentType !== reservation.documentType)
					throw new ConflictException({
						message: "The invoice type differs from the reserved number's invoice type.",
						reason: "WRONG_DOCUMENT_TYPE",
					})
				await this.assertNumberFree(tx, companyId, reservation, input)
				const claimed = rowsOf<{ id: number }>(
					await tx.execute(sql`
						UPDATE offline_number_usage SET status = 'used'
						WHERE block_id = ${reservation.blockId} AND number_value = ${input.seriesNumber}
							AND status = 'unused'
						RETURNING id
					`)
				)
				if (!claimed.length)
					throw new ConflictException({
						message: "This reserved number was already used by another invoice.",
						reason: "NUMBER_ALREADY_USED",
					})
				// Numbers may be used out of order; one skipped stays listed as unused.
				await tx.execute(sql`
					UPDATE offline_number_blocks SET next_no = GREATEST(next_no, ${input.seriesNumber + 1})
					WHERE id = ${reservation.blockId} AND company_id = ${companyId}
				`)
				return {
					invoiceNo: input.invoiceNo,
					blockId: reservation.blockId,
					seriesNumber: input.seriesNumber,
					seriesCode:
						reservation.counterScope === "branch"
							? (seriesBranchCode(reservation.branchCode) ?? HEAD_OFFICE_SERIES_CODE)
							: HEAD_OFFICE_SERIES_CODE,
				}
			},
			recorded: async (tx, { invoiceId, totals }) => {
				if (!reservation) throw new ConflictException("The reserved number was not claimed.")
				await tx.execute(sql`
					UPDATE offline_number_usage SET sales_invoice_id = ${invoiceId}
					WHERE block_id = ${reservation.blockId} AND number_value = ${input.seriesNumber}
				`)
				const received = rowsOf<{ serverReceivedAt: Date | string }>(
					await tx.execute(sql`
						UPDATE sales_invoice SET
							offline_provisional_number = ${input.invoiceNo},
							client_device_id = ${input.deviceId},
							offline_device_created_at = ${context.deviceIssuedAt}::timestamptz,
							server_received_at = now(),
							offline_idempotency_key = ${input.operationId},
							final_number = ${input.invoiceNo}
						WHERE id = ${invoiceId} AND company_id = ${companyId}
						RETURNING server_received_at AS "serverReceivedAt"
					`)
				)[0]
				const serverReceivedAt = iso(received?.serverReceivedAt)
				if (!serverReceivedAt)
					throw new ConflictException(
						"The offline invoice could not be recorded. Retry the same sync."
					)
				const serverTotals = serverTotalsView(totals)
				const mismatches = compareOfflineTotals(input.printedTotals, serverTotals)
				const deviceDate = philippineDateOnly(new Date(context.deviceIssuedAt))
				const reviewReasons: ReviewReason[] = []
				if (mismatches.length) reviewReasons.push("totals_mismatch")
				if (deviceDate !== input.issuedDate) reviewReasons.push("device_date_mismatch")
				const evidence = {
					operationId: input.operationId,
					requestHash: context.requestHash,
					reservationId: reservation.blockId,
					seriesNumber: input.seriesNumber,
					invoiceNo: input.invoiceNo,
					deviceId: input.deviceId,
					branchId,
					issuedDate: input.issuedDate,
					// The device clock is the phone's claim, kept as provenance only (P06).
					deviceClock: {
						issuedAt: context.deviceIssuedAt,
						manilaDate: deviceDate,
						source: "device_clock",
						trusted: false,
					},
					serverReceivedAt,
					totalsMatch: mismatches.length === 0,
					mismatches,
					printedTotals: input.printedTotals,
					serverTotals,
					reviewReasons,
				}
				await recordWorkspaceAudit(tx, {
					companyId,
					branchId,
					userId: actorId,
					action: "create",
					module: OFFLINE_ISSUE_AUDIT.module,
					entityName: OFFLINE_ISSUE_AUDIT.issued,
					entityId: String(invoiceId),
					activity: `Recorded invoice ${input.invoiceNo} issued offline on a device`,
					reference: input.invoiceNo,
					newValues: evidence,
				})
				if (reviewReasons.length)
					await recordWorkspaceAudit(tx, {
						companyId,
						branchId,
						userId: actorId,
						action: "update",
						module: OFFLINE_ISSUE_AUDIT.module,
						entityName: OFFLINE_ISSUE_AUDIT.review,
						entityId: String(invoiceId),
						activity: `Offline invoice ${input.invoiceNo} needs review`,
						reference: input.invoiceNo,
						newValues: { operationId: input.operationId, reasons: reviewReasons, mismatches },
					})
			},
		}
	}

	/**
	 * A refused sync binds the printed number to this operation, so the number
	 * can never be used for different facts: it stays listed as unused and only
	 * the same operation may be sent again.
	 */
	private async recordRefusal(
		error: unknown,
		input: OfflineIssueInput,
		companyId: string,
		branchId: number,
		actorId: string,
		reservation: Reservation
	) {
		if (!(error instanceof HttpException)) return
		const status = error.getStatus()
		if (status < 400 || status >= 500 || status === 401 || status === 403) return
		if (CLAIM_REASONS.has(errorReason(error) ?? "")) return
		const entityId = `${reservation.blockId}:${input.seriesNumber}`
		const prior = rowsOf<{ id: number }>(
			await this.db.execute(sql`
				SELECT a.id FROM audit_logs a
				WHERE a.company_id = ${companyId} AND a.module = ${OFFLINE_ISSUE_AUDIT.module}
					AND a.entity_name = ${OFFLINE_ISSUE_AUDIT.refused} AND a.entity_id = ${entityId}
					AND a.new_values->>'operationId' = ${input.operationId}
				LIMIT 1
			`)
		)
		if (prior.length) return
		await recordWorkspaceAudit(this.db, {
			companyId,
			branchId,
			userId: actorId,
			action: "void",
			module: OFFLINE_ISSUE_AUDIT.module,
			entityName: OFFLINE_ISSUE_AUDIT.refused,
			entityId,
			activity: `Offline invoice ${input.invoiceNo} was refused on sync; the number is held for review`,
			reference: input.invoiceNo,
			newValues: {
				operationId: input.operationId,
				reservationId: reservation.blockId,
				seriesNumber: input.seriesNumber,
				invoiceNo: input.invoiceNo,
				deviceId: input.deviceId,
				issuedDate: input.issuedDate,
				status,
				message: error.message,
			},
		}).catch(() => null)
	}

	/**
	 * Post a recorded invoice that is still a draft, then answer from the stored
	 * evidence. A refused posting keeps the record and its number for review.
	 */
	private async settle(
		stored: StoredIssue,
		actorId: string,
		branchId: number,
		requestHash: string,
		replayed: boolean
	): Promise<OfflineIssueResult> {
		if (stored.requestHash !== requestHash || stored.cashierId !== actorId)
			throw new ConflictException({
				message: "This offline operation was already recorded with different details.",
				reason: "OPERATION_REUSED",
			})
		if (stored.branchId !== branchId)
			throw new ConflictException({
				message: "This offline invoice was recorded in another branch workspace.",
				reason: "OTHER_BRANCH",
			})
		const evidence = await this.evidence(stored)
		let postingError: string | null = null
		let status = stored.status
		if (status === "draft") {
			try {
				status = (await this.invoices.post(stored.id, actorId)).status
			} catch (error) {
				if (!(error instanceof HttpException) || error.getStatus() >= 500) throw error
				postingError = error.message
				await recordWorkspaceAudit(this.db, {
					companyId: stored.companyId,
					branchId,
					userId: actorId,
					action: "update",
					module: OFFLINE_ISSUE_AUDIT.module,
					entityName: OFFLINE_ISSUE_AUDIT.review,
					entityId: String(stored.id),
					activity: `Offline invoice ${stored.invoiceNo ?? ""} was recorded but not posted; it needs review`,
					reference: stored.invoiceNo,
					newValues: {
						operationId: evidence.operationId ?? null,
						reasons: ["posting_failed"],
						message: postingError,
					},
				}).catch(() => null)
			}
		}
		const issued = status !== "draft"
		const reviewReasons = [...(evidence.reviewReasons ?? [])]
		if (!issued && !reviewReasons.includes("posting_failed")) reviewReasons.push("posting_failed")
		if (!issued && !postingError) postingError = await this.lastPostingError(stored)
		const serverTotals = evidence.serverTotals
		if (!serverTotals || !evidence.operationId || !evidence.invoiceNo)
			throw new ConflictException(
				"The offline invoice evidence could not be read. Review it online."
			)
		return {
			operationId: evidence.operationId,
			invoiceId: stored.id,
			invoiceNo: evidence.invoiceNo,
			reservationId: Number(evidence.reservationId),
			seriesNumber: Number(evidence.seriesNumber),
			issuedDate: evidence.issuedDate ?? "",
			status,
			issued,
			totalsMatch: evidence.totalsMatch === true,
			mismatches: evidence.mismatches ?? [],
			serverTotals,
			reviewRequired: reviewReasons.length > 0,
			reviewReasons,
			postingError,
			receivedAt: evidence.serverReceivedAt ?? "",
			replayed,
		}
	}

	private async evidence(stored: StoredIssue): Promise<IssuedEvidence> {
		const row = rowsOf<{ values: IssuedEvidence | null }>(
			await this.db.execute(sql`
				SELECT a.new_values AS "values" FROM audit_logs a
				WHERE a.company_id = ${stored.companyId} AND a.module = ${OFFLINE_ISSUE_AUDIT.module}
					AND a.entity_name = ${OFFLINE_ISSUE_AUDIT.issued} AND a.action = 'create'
					AND a.entity_id = ${String(stored.id)}
				ORDER BY a.id LIMIT 1
			`)
		)[0]
		return row?.values ?? {}
	}

	private async lastPostingError(stored: StoredIssue) {
		const row = rowsOf<{ message: string | null }>(
			await this.db.execute(sql`
				SELECT a.new_values->>'message' AS message FROM audit_logs a
				WHERE a.company_id = ${stored.companyId} AND a.module = ${OFFLINE_ISSUE_AUDIT.module}
					AND a.entity_name = ${OFFLINE_ISSUE_AUDIT.review}
					AND a.entity_id = ${String(stored.id)}
					AND a.new_values->'reasons' @> '["posting_failed"]'::jsonb
				ORDER BY a.id DESC LIMIT 1
			`)
		)[0]
		return row?.message ?? null
	}
}

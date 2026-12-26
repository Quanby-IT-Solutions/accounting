import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"

import {
	fiveDigitBranchCode,
	HEAD_OFFICE_SERIES_CODE,
	isHeadOfficeSeriesCode,
	lastIssuedSerial,
	seriesBranchCode,
	takeNextSerial,
} from "@repo/contracts/bir-functional"
import { normalizeInvoiceNumberDigits } from "@repo/contracts/receipt-template"
import { adjustmentSeriesByType } from "@repo/contracts/src/adjustment-series"
import { createDBClient } from "@repo/db/client"
import {
	branchDocumentSeries,
	documentSeries,
	offlineNumberBlocks,
	offlineNumberUsage,
	salesInvoices,
} from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { recordInvoiceSeriesAudit } from "@/common/audit/invoice-series-audit"
import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import type { V1Inputs } from "@/config/contract-types"
import { firstUnreservedNumber } from "@/modules/v1/sales-controls/offline-number-reservation-policy"
import { assertOfflineFinalIssuanceAllowed } from "@/modules/v1/sales-controls/paper-recovery-policy"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

import {
	assertNoPrintedSeriesCollision,
	assertValidPrintedSeriesNamespace,
} from "./branch-series-policy"

type SeriesTransaction = Pick<ReturnType<typeof createDBClient>, "execute">
type LockedBranchSeries = typeof branchDocumentSeries.$inferSelect
type BranchRegistration = {
	id: number
	code: string
	name: string
	address: string
	seriesCode: string
	tinBranchSuffix: string
	isHeadOffice: boolean
}
const BRANCH_REGISTRATION_FIELDS = sql`id, code, name, address, series_code AS "seriesCode",
	tin_branch_suffix AS "tinBranchSuffix", is_head_office AS "isHeadOffice"`
// Keep legacy allocator checks type-checked while the policy currently always throws.
const checkOfflineFinalIssuance: () => void = assertOfflineFinalIssuanceAllowed

@Injectable()
export class EinvoiceFunctionalService {
	private readonly db = createDBClient()

	constructor(private readonly invoices: SalesInvoiceOfficialReceiptService) {}

	async manualInvoices(input: V1Inputs["einvoiceFunctional"]["manualInvoices"], actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const from = input?.from
		const to = input?.to
		if (from && to && from > to)
			throw new BadRequestException("The period end is before the start.")
		const rows = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, scope.companyId),
					scope.branchId === null ? undefined : eq(salesInvoices.branchId, scope.branchId),
					sql`manual_serial IS NOT NULL`,
					from ? gte(salesInvoices.transactionDate, new Date(`${from}T00:00:00+08:00`)) : undefined,
					to ? lte(salesInvoices.transactionDate, new Date(`${to}T23:59:59+08:00`)) : undefined
				)
			)
			.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
		const details = await this.manualDetails(rows.map(row => row.id))
		return rows.map(row => ({
			id: row.id,
			invoiceNo: row.invoiceNo || row.receiptNo,
			manualSerial: details.get(row.id)?.manualSerial || "",
			downtimeReason: details.get(row.id)?.downtimeReason ?? null,
			downtimeFrom: details.get(row.id)?.downtimeFrom ?? null,
			downtimeTo: details.get(row.id)?.downtimeTo ?? null,
			transactionDate: row.transactionDate ? row.transactionDate.toISOString().slice(0, 10) : null,
			status: row.status,
			grossAmount: row.grossAmount,
			netAmount: row.netAmount,
		}))
	}

	async reserveOfflineBlock(
		input: V1Inputs["einvoiceFunctional"]["reserveOfflineBlock"],
		actorId: string
	) {
		checkOfflineFinalIssuance()
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Accounting write access is required to reserve invoice numbers."
			)
		const companyId = actor.companyId
		const seriesCode = seriesBranchCode(input.branchCode)
		if (!seriesCode) throw new BadRequestException("Branch code must contain three or five digits.")
		const branchCode = fiveDigitBranchCode(seriesCode)
		return this.db.transaction(async tx => {
			const ready = await schemaCapability(tx)
			await this.lockSeriesConfiguration(tx, companyId)
			if (seriesCode !== HEAD_OFFICE_SERIES_CODE) {
				if (!ready.branchSeries) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
				await this.lockSeriesBranch(tx, companyId, seriesCode)
				const branchSeries = await this.lockBranchSeries(
					tx,
					companyId,
					seriesCode,
					input.documentType
				)
				if (!branchSeries)
					throw new BadRequestException("This branch has no active invoice series to reserve.")
				const digits = await this.assertSeriesNamespace(
					tx,
					companyId,
					seriesCode,
					branchSeries,
					"branch",
					branchSeries.id
				)

				const taken = takeNextSerial({
					startNo: Number(branchSeries.startNo),
					nextNo: Number(branchSeries.nextNo),
					endNo: Number(branchSeries.endNo),
				})
				if ("error" in taken)
					throw new BadRequestException(
						"The branch invoice series does not have enough unused numbers."
					)
				const start = taken.number
				const end = start + input.size - 1
				assertValidPrintedSeriesNamespace({
					prefix: branchSeries.prefix,
					startNo: start,
					endNo: end,
					digits,
				})
				if (end > Number(branchSeries.endNo))
					throw new BadRequestException(
						"The branch invoice series does not have enough unused numbers."
					)
				await tx
					.update(branchDocumentSeries)
					.set({ nextNo: end + 1, updatedAt: new Date() })
					.where(eq(branchDocumentSeries.id, branchSeries.id))
				const [block] = await tx
					.insert(offlineNumberBlocks)
					.values({
						companyId,
						branchCode,
						deviceId: input.deviceId,
						documentType: input.documentType,
						prefix: branchSeries.prefix,
						startNo: start,
						endNo: end,
						nextNo: start,
					})
					.returning()
				if (!block) throw new BadRequestException("The number block was not reserved.")
				await tx.execute(sql`
					UPDATE offline_number_blocks SET counter_scope = 'branch' WHERE id = ${block.id}
				`)
				await tx.insert(offlineNumberUsage).values(
					Array.from({ length: input.size }, (_unused, index) => ({
						blockId: block.id,
						numberValue: start + index,
						status: "unused",
					}))
				)
				return {
					id: block.id,
					deviceId: block.deviceId,
					branchCode: block.branchCode,
					documentType: block.documentType,
					startNo: start,
					endNo: end,
					nextNo: start,
					unused: input.size,
				}
			}
			const companySeries = await tx
				.select()
				.from(documentSeries)
				.where(
					and(
						eq(documentSeries.companyId, companyId),
						eq(documentSeries.documentType, input.documentType),
						eq(documentSeries.isPrimary, true),
						eq(documentSeries.isActive, true)
					)
				)
				.orderBy(documentSeries.id)
				.for("update")
			if (companySeries.length > 1)
				throw new ConflictException(
					"The company has ambiguous active invoice series. Review its configuration."
				)
			const [series] = companySeries
			if (!series) throw new NotFoundException("No active company series is available to reserve.")
			const digits = await this.assertSeriesNamespace(
				tx,
				companyId,
				seriesCode,
				{ ...series, prefix: "" },
				"company",
				series.id
			)
			const taken = takeNextSerial({
				startNo: Number(series.startNo),
				nextNo: Number(series.nextNo),
				endNo: Number(series.endNo),
			})
			if ("error" in taken)
				throw new BadRequestException("The company series does not have enough unused numbers.")
			const start = taken.number
			const end = start + input.size - 1
			assertValidPrintedSeriesNamespace({ prefix: "", startNo: start, endNo: end, digits })
			if (end > Number(series.endNo))
				throw new BadRequestException("The company series does not have enough unused numbers.")
			await tx
				.update(documentSeries)
				.set({ nextNo: end + 1, updatedAt: new Date() })
				.where(eq(documentSeries.id, series.id))
			const [block] = await tx
				.insert(offlineNumberBlocks)
				.values({
					companyId,
					branchCode,
					deviceId: input.deviceId,
					documentType: input.documentType,
					prefix: series.prefix,
					startNo: start,
					endNo: end,
					nextNo: start,
				})
				.returning()
			if (!block) throw new BadRequestException("The number block was not reserved.")
			await tx.insert(offlineNumberUsage).values(
				Array.from({ length: input.size }, (_unused, index) => ({
					blockId: block.id,
					numberValue: start + index,
					status: "unused",
				}))
			)
			return {
				id: block.id,
				deviceId: block.deviceId,
				branchCode: block.branchCode,
				documentType: block.documentType,
				startNo: start,
				endNo: end,
				nextNo: start,
				unused: input.size,
			}
		})
	}

	/**
	 * RON-340: carve one device block from the tip of the counter that online
	 * numbering uses, under the same row lock (branch_document_series for a
	 * branch, the primary document_series row for the head office, selected
	 * exactly as the online allocator selects it). The counter moves past the
	 * block, so online numbering never reaches it. Call inside a transaction
	 * after the caller's own checks; the caller binds and audits the block.
	 */
	async allocateReservedBlock(
		tx: SeriesTransaction & Pick<ReturnType<typeof createDBClient>, "insert" | "update">,
		input: {
			companyId: string
			seriesCode: string
			documentType: string
			deviceId: string
			size: number
		}
	) {
		const { companyId, seriesCode, documentType, deviceId, size } = input
		const branchCode = fiveDigitBranchCode(seriesCode)
		const notEnough = () =>
			new ConflictException({
				message: "The invoice series does not have enough unused numbers to reserve.",
				reason: "SERIES_EXHAUSTED",
			})
		await this.lockSeriesConfiguration(tx, companyId)
		const [company] = rowsOf<{ digits: number | null }>(
			await tx.execute(sql`
				SELECT invoice_number_digits AS digits FROM companies WHERE id = ${companyId}
			`)
		)
		const digits = normalizeInvoiceNumberDigits(company?.digits)
		const headOffice = seriesCode === HEAD_OFFICE_SERIES_CODE
		let start: number
		let endNo: number
		let prefix = ""
		let counter: { table: "branch" | "company"; id: number }
		if (!headOffice) {
			await this.lockSeriesBranch(tx, companyId, seriesCode)
			const series = await this.lockBranchSeries(tx, companyId, seriesCode, documentType)
			if (!series)
				throw new BadRequestException({
					message: "This branch has no active invoice series to reserve.",
					reason: "NO_SERIES",
				})
			await this.assertSeriesNamespace(tx, companyId, seriesCode, series, "branch", series.id)
			const taken = takeNextSerial({
				startNo: Number(series.startNo),
				nextNo: Number(series.nextNo),
				endNo: Number(series.endNo),
			})
			if ("error" in taken) throw notEnough()
			start = await firstUnreservedNumber(tx, {
				companyId,
				documentTypes: [documentType],
				scope: "branch",
				branchCodes: [seriesCode, branchCode],
				hasCounterScope: true,
				candidate: taken.number,
			})
			endNo = Number(series.endNo)
			prefix = series.prefix.trim()
			counter = { table: "branch", id: series.id }
		} else {
			// The same row, filter and order as the online head-office allocator.
			const [series] = rowsOf<{
				id: number
				startNo: number | string
				nextNo: number | string
				endNo: number | string
			}>(
				await tx.execute(sql`
					SELECT id, start_no AS "startNo", next_no AS "nextNo", end_no AS "endNo"
					FROM document_series
					WHERE company_id = ${companyId}
						AND document_type IN (${documentType}, 'invoice')
						AND is_primary = true
						AND is_active = true
						AND status = 'active'
					ORDER BY CASE WHEN document_type = ${documentType} THEN 0 ELSE 1 END, created_at ASC
					LIMIT 1
					FOR UPDATE
				`)
			)
			if (!series)
				throw new BadRequestException({
					message: "No active head office invoice series is available to reserve.",
					reason: "NO_SERIES",
				})
			endNo = Number(series.endNo)
			const nextNo = Number(series.nextNo)
			if (!Number.isSafeInteger(nextNo) || nextNo < 1 || nextNo > endNo) throw notEnough()
			start = await firstUnreservedNumber(tx, {
				companyId,
				documentTypes: [documentType, "invoice"],
				scope: "company",
				hasCounterScope: true,
				candidate: nextNo,
			})
			counter = { table: "company", id: series.id }
		}
		const end = start + size - 1
		if (end > endNo || end > 10 ** digits - 1) throw notEnough()
		const overlapping = rowsOf<{ id: number }>(
			await tx.execute(sql`
				SELECT id FROM offline_number_blocks
				WHERE company_id = ${companyId}
					AND document_type IN (${documentType}, 'invoice')
					AND start_no <= ${end} AND end_no >= ${start}
					AND ${
						headOffice
							? sql`counter_scope = 'company'`
							: sql`counter_scope = 'branch' AND branch_code IN (${seriesCode}, ${branchCode})`
					}
				LIMIT 1
			`)
		)
		if (overlapping.length) throw notEnough()
		if (!headOffice)
			assertValidPrintedSeriesNamespace({ prefix, startNo: start, endNo: end, digits })
		const now = new Date()
		if (counter.table === "branch")
			await tx
				.update(branchDocumentSeries)
				.set({ nextNo: end + 1, updatedAt: now })
				.where(eq(branchDocumentSeries.id, counter.id))
		else
			await tx
				.update(documentSeries)
				.set({ nextNo: end + 1, updatedAt: now })
				.where(eq(documentSeries.id, counter.id))
		const [block] = await tx
			.insert(offlineNumberBlocks)
			.values({
				companyId,
				branchCode,
				deviceId,
				documentType,
				prefix,
				startNo: start,
				endNo: end,
				nextNo: start,
			})
			.returning()
		if (!block) throw new BadRequestException("The number block was not reserved.")
		if (!headOffice)
			await tx.execute(sql`
				UPDATE offline_number_blocks SET counter_scope = 'branch' WHERE id = ${block.id}
			`)
		await tx.insert(offlineNumberUsage).values(
			Array.from({ length: size }, (_unused, index) => ({
				blockId: block.id,
				numberValue: start + index,
				status: "unused",
			}))
		)
		return { block, prefix, digits, counterScope: headOffice ? "company" : "branch" } as const
	}

	async offlineBlocks(actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional) return []
		const aliases = await this.branchReadAliases(
			await this.branchNames(scope.companyId, ready.branchSeries, scope.branchId),
			scope.branchId,
			scope.companyId,
			ready.branchSeries
		)
		const blocks = await this.db
			.select()
			.from(offlineNumberBlocks)
			.where(
				and(
					eq(offlineNumberBlocks.companyId, scope.companyId),
					aliases ? inArray(offlineNumberBlocks.branchCode, aliases) : undefined
				)
			)
			.orderBy(desc(offlineNumberBlocks.id))
		const usage = blocks.length
			? await this.db
					.select({
						blockId: offlineNumberUsage.blockId,
						unused: sql<number>`count(*) filter (where ${offlineNumberUsage.status} = 'unused')`,
					})
					.from(offlineNumberUsage)
					.where(
						inArray(
							offlineNumberUsage.blockId,
							blocks.map(block => block.id)
						)
					)
					.groupBy(offlineNumberUsage.blockId)
			: []
		const unusedByBlock = new Map(usage.map(row => [row.blockId, Number(row.unused)]))
		return blocks.map(block => ({
			id: block.id,
			deviceId: block.deviceId,
			branchCode: block.branchCode,
			documentType: block.documentType,
			startNo: Number(block.startNo),
			endNo: Number(block.endNo),
			nextNo: Number(block.nextNo),
			unused: unusedByBlock.get(block.id) ?? 0,
		}))
	}

	async saveBranchSeries(
		input: V1Inputs["einvoiceFunctional"]["saveBranchSeries"],
		actorId: string
	) {
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional || !ready.branchSeries)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (actor.isAdmin !== true)
			throw new ForbiddenException(
				"Company administrator access is required to change a branch series."
			)
		const companyId = actor.companyId
		const seriesCode = seriesBranchCode(input.branchCode)
		if (!seriesCode)
			throw new BadRequestException(
				"Branch code must be 000 for the head office or 001, 002, and so on."
			)
		if (seriesCode === HEAD_OFFICE_SERIES_CODE)
			throw new BadRequestException(
				"Head office 000 keeps the existing company series. Its next number is not reset."
			)
		if (
			!Number.isSafeInteger(input.nextNo) ||
			input.startNo > input.nextNo ||
			input.nextNo > input.endNo + 1
		)
			throw new BadRequestException(
				"The next number must sit inside the branch range or immediately after its end."
			)
		const prefix = adjustmentSeriesByType(input.documentType)?.prefix ?? input.prefix?.trim() ?? ""
		try {
			const saved = await this.db.transaction(async tx => {
				// Serialize configuration admission, then re-read the allocator's counter under its row lock.
				await this.lockSeriesConfiguration(tx, companyId)
				const branch = await this.lockSeriesBranch(tx, companyId, seriesCode)
				const current = await this.lockBranchSeries(tx, companyId, seriesCode, input.documentType)
				const highWater = rowsOf<{ issued: number | null; reserved: number | null }>(
					await tx.execute(sql`
					SELECT
						(SELECT max(series_number) FROM sales_invoice
						 WHERE company_id = ${companyId} AND series_branch_code IN (${seriesCode}, ${fiveDigitBranchCode(seriesCode)})
						 AND document_type::text = ${input.documentType}) AS issued,
						(SELECT max(end_no) FROM offline_number_blocks
						 WHERE company_id = ${companyId} AND branch_code IN (${seriesCode}, ${fiveDigitBranchCode(seriesCode)})
						 AND document_type = ${input.documentType} AND counter_scope = 'branch') AS reserved
				`)
				)[0]
				const consumed = Math.max(
					current ? Number(current.nextNo) - 1 : 0,
					Number(highWater?.issued ?? 0),
					Number(highWater?.reserved ?? 0)
				)
				if (current && input.nextNo < Number(current.nextNo))
					throw new BadRequestException(
						"The next branch number cannot go backwards. Refresh branch settings and use the current next number."
					)
				if (consumed > 0 && (!current || consumed >= Number(current.startNo))) {
					if (
						!current ||
						prefix !== current.prefix.trim() ||
						input.startNo !== Number(current.startNo)
					)
						throw new BadRequestException(
							"The branch prefix and start number cannot change after numbers have been issued or reserved."
						)
				}
				if (input.nextNo <= consumed || input.endNo < consumed)
					throw new BadRequestException(
						"The branch range must preserve all issued and reserved numbers."
					)
				const values = {
					prefix,
					startNo: input.startNo,
					nextNo: input.nextNo,
					endNo: input.endNo,
					updatedAt: new Date(),
				}
				await this.assertSeriesNamespace(
					tx,
					companyId,
					seriesCode,
					{ ...values, documentType: input.documentType },
					"branch",
					current?.id,
					true
				)
				const [row] = current
					? await tx
							.update(branchDocumentSeries)
							.set(values)
							.where(
								and(
									eq(branchDocumentSeries.id, current.id),
									eq(branchDocumentSeries.companyId, companyId)
								)
							)
							.returning()
					: await tx
							.insert(branchDocumentSeries)
							.values({
								companyId,
								branchCode: fiveDigitBranchCode(seriesCode),
								documentType: input.documentType,
								...values,
							})
							.returning()
				if (!row) throw new BadRequestException("The branch series was not saved.")
				const [permits] = rowsOf<{ atpNo: string | null; ptuNo: string | null }>(
					await tx.execute(sql`
					UPDATE branch_document_series
					SET atp_no = CASE WHEN ${input.atpNo !== undefined} THEN ${input.atpNo?.trim() || null} ELSE atp_no END,
						ptu_no = COALESCE(${input.ptuNo?.trim() || null}, CASE WHEN ${input.ptuNo === undefined} THEN ptu_no END), branch_id = ${branch.id}
					WHERE id = ${row.id} AND company_id = ${companyId}
					RETURNING atp_no AS "atpNo", ptu_no AS "ptuNo"
				`)
				)
				if (!permits) throw new BadRequestException("The branch series permits were not saved.")
				const saved = { ...row, ...permits }
				await recordInvoiceSeriesAudit(tx, {
					companyId,
					branchId: branch.id,
					source: "branch",
					userId: actorId,
					id: saved.id,
					action: current ? "update" : "create",
					before: current ?? null,
					after: saved,
				})
				return saved
			})
			const listed = await this.branchSeries(actorId)
			const match = listed.find(row => row.id === saved.id && row.source === "branch")
			if (match) return match
			return {
				id: saved.id,
				branchCode: seriesCode,
				branchName: seriesCode,
				documentType: saved.documentType,
				prefix: saved.prefix,
				startNo: Number(saved.startNo),
				nextNo: Number(saved.nextNo),
				endNo: Number(saved.endNo),
				lastIssued: lastIssuedSerial(Number(saved.nextNo), Number(saved.startNo)),
				atpNo: saved.atpNo,
				ptuNo: saved.ptuNo,
				source: "branch" as const,
			}
		} catch (error) {
			const code = (error as { code?: string; cause?: { code?: string } }).code
			const cause = (error as { cause?: { code?: string } }).cause?.code
			if (code === "23505" || cause === "23505")
				throw new ConflictException("An active series already exists for this branch and document.")
			throw error
		}
	}

	private async lockSeriesConfiguration(tx: SeriesTransaction, companyId: string) {
		await tx.execute(
			sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-series-config:${companyId}`}, 0))`
		)
	}

	private async lockSeriesBranch(tx: SeriesTransaction, companyId: string, seriesCode: string) {
		const matches = rowsOf<{ id: number }>(
			await tx.execute(sql`
			SELECT id FROM branches WHERE company_id = ${companyId}
			AND (series_code = ${seriesCode} OR code IN (${seriesCode}, ${fiveDigitBranchCode(seriesCode)}))
			ORDER BY id FOR UPDATE
		`)
		)
		if (matches.length > 1)
			throw new ConflictException(
				"This branch has ambiguous branch aliases. Review its configuration."
			)
		if (!matches[0])
			throw new BadRequestException(
				"Create the branch before saving or reserving its invoice series."
			)
		return matches[0]
	}

	private async lockBranchSeries(
		tx: SeriesTransaction,
		companyId: string,
		seriesCode: string,
		documentType: string
	) {
		const matches = rowsOf<LockedBranchSeries>(
			await tx.execute(sql`
			SELECT id, company_id AS "companyId", branch_code AS "branchCode", document_type AS "documentType",
			prefix, start_no AS "startNo", next_no AS "nextNo", end_no AS "endNo",
			is_active AS "isActive", atp_no AS "atpNo", ptu_no AS "ptuNo"
			FROM branch_document_series WHERE company_id = ${companyId}
			AND branch_code IN (${seriesCode}, ${fiveDigitBranchCode(seriesCode)})
			AND document_type = ${documentType} AND is_active = true ORDER BY id FOR UPDATE
		`)
		)
		if (matches.length > 1)
			throw new ConflictException(
				"This branch has ambiguous active series aliases. Review its configuration."
			)
		return matches[0]
	}

	/**
	 * The head office and each branch number their invoices independently
	 * (RR 18-2012), so only ranges of the same branch may not overlap.
	 * Adjustment numbers stay unique across the company.
	 */
	private async assertSeriesNamespace(
		tx: SeriesTransaction,
		companyId: string,
		seriesCode: string,
		candidate: { prefix: string; startNo: number; endNo: number; documentType: string },
		scope: "branch" | "company",
		currentId?: number,
		requirePrintableRange = false
	) {
		const [company] = rowsOf<{ digits: number }>(
			await tx.execute(sql`
			SELECT invoice_number_digits AS digits FROM companies WHERE id = ${companyId}
		`)
		)
		const digits = normalizeInvoiceNumberDigits(company?.digits)
		const max = 10 ** digits - 1
		const printable = (row: { prefix: string; startNo: number; endNo: number }) => ({
			prefix: row.prefix,
			startNo: Number(row.startNo),
			endNo: Math.min(Number(row.endNo), max),
			digits,
		})
		const proposed = requirePrintableRange ? { ...candidate, digits } : printable(candidate)
		assertValidPrintedSeriesNamespace(proposed)
		const companyWide = Boolean(adjustmentSeriesByType(candidate.documentType))
		const peers = rowsOf<{
			scope: string
			id: number
			documentType: string
			prefix: string
			startNo: number
			endNo: number
		}>(
			await tx.execute(sql`
			SELECT 'company' AS scope, id, document_type::text AS "documentType", prefix, start_no AS "startNo", end_no AS "endNo"
			FROM document_series WHERE company_id = ${companyId} AND (${companyWide || seriesCode === HEAD_OFFICE_SERIES_CODE})
			UNION ALL
			SELECT 'branch' AS scope, id, document_type AS "documentType", prefix, start_no AS "startNo", end_no AS "endNo"
			FROM branch_document_series WHERE company_id = ${companyId}
				AND (${companyWide} OR branch_code IN (${seriesCode}, ${fiveDigitBranchCode(seriesCode)}))
		`)
		)
		// Keep retired ranges reserved too: prior issued numbers retain their printed identity.
		assertNoPrintedSeriesCollision(
			proposed,
			peers
				.filter(row => !(row.scope === scope && row.id === currentId))
				.filter(
					row =>
						row.scope === "branch" ||
						[
							"invoice",
							"sales_invoice",
							"service_invoice",
							"billing_invoice",
							"commercial_invoice",
						].includes(row.documentType) ||
						adjustmentSeriesByType(row.documentType)
				)
				.map(row =>
					printable({
						...row,
						prefix:
							row.scope === "company"
								? (adjustmentSeriesByType(row.documentType)?.prefix ?? "")
								: row.prefix,
					})
				)
				.filter(row => row.startNo <= row.endNo)
		)
		return digits
	}

	async branchSeries(actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional) return []
		const companyId = scope.companyId
		const directory = await this.branchNames(companyId, ready.branchSeries, scope.branchId)
		const aliases = await this.branchReadAliases(
			directory,
			scope.branchId,
			companyId,
			ready.branchSeries
		)
		const issued = ready.branchSeries
			? await this.issuedNumbers(companyId, scope.branchId)
			: new Map<string, number>()
		const companyRows =
			!aliases || aliases.includes(HEAD_OFFICE_SERIES_CODE)
				? await this.db
						.select()
						.from(documentSeries)
						.where(
							and(
								eq(documentSeries.companyId, companyId),
								eq(documentSeries.isPrimary, true),
								eq(documentSeries.isActive, true)
							)
						)
				: []
		const branchRows = await this.db
			.select()
			.from(branchDocumentSeries)
			.where(
				and(
					eq(branchDocumentSeries.companyId, companyId),
					eq(branchDocumentSeries.isActive, true),
					aliases ? inArray(branchDocumentSeries.branchCode, aliases) : undefined
				)
			)
			.orderBy(branchDocumentSeries.branchCode)
		const permits = ready.branchSeries ? await this.branchPermits(companyId, aliases) : new Map()
		const headOffice = directory.find(branch => branch.code === HEAD_OFFICE_SERIES_CODE)
		const companySeries = companyRows
			.filter(row =>
				["sales_invoice", "service_invoice", "commercial_invoice", "invoice"].includes(
					String(row.documentType)
				)
			)
			.map(row => {
				const documentType = row.documentType === "invoice" ? "sales_invoice" : row.documentType
				const counterLast = lastIssuedSerial(Number(row.nextNo), Number(row.startNo))
				const issuedLast = issued.get(`${HEAD_OFFICE_SERIES_CODE}:${documentType}`) ?? null
				const lastIssued =
					issuedLast === null
						? counterLast
						: counterLast === null
							? issuedLast
							: Math.max(counterLast, issuedLast)
				return {
					id: row.id,
					branchCode: HEAD_OFFICE_SERIES_CODE,
					branchName: headOffice?.name || "Head Office",
					documentType,
					prefix: "",
					startNo: Number(row.startNo),
					nextNo: Number(row.nextNo),
					endNo: Number(row.endNo),
					lastIssued,
					atpNo: row.atpNo,
					ptuNo: row.ptuNo,
					source: "company" as const,
				}
			})
		const branchSeries = branchRows
			.filter(row => !isHeadOfficeSeriesCode(row.branchCode))
			.map(row => {
				const code = seriesBranchCode(row.branchCode) ?? row.branchCode
				const permit = permits.get(row.id)
				const counterLast = lastIssuedSerial(Number(row.nextNo), Number(row.startNo))
				const issuedLast = issued.get(`${code}:${row.documentType}`) ?? null
				return {
					id: row.id,
					branchCode: code,
					branchName: directory.find(branch => branch.code === code)?.name || `Branch ${code}`,
					documentType: row.documentType,
					prefix: row.prefix,
					startNo: Number(row.startNo),
					nextNo: Number(row.nextNo),
					endNo: Number(row.endNo),
					lastIssued:
						issuedLast === null
							? counterLast
							: counterLast === null
								? issuedLast
								: Math.max(counterLast, issuedLast),
					atpNo: permit?.atpNo ?? null,
					ptuNo: permit?.ptuNo ?? null,
					source: "branch" as const,
				}
			})
		return [...companySeries, ...branchSeries]
	}

	async branchDirectory(actorId: string) {
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const actor = scope.actor
		const ready = await schemaCapability(this.db)
		const branches = await this.branchNames(actor.companyId, ready.branchSeries, scope.branchId)
		const series = ready.birFunctional ? await this.branchSeries(actorId) : []
		const [company] = rowsOf<{ digits: number | null }>(
			await this.db.execute(sql`
				SELECT invoice_number_digits AS digits FROM companies WHERE id = ${actor.companyId}
			`)
		)
		return {
			ready: ready.branchSeries,
			canWrite: actor.isAdmin === true && canWriteCompanyAccounting(actor),
			invoiceNumberDigits: normalizeInvoiceNumberDigits(company?.digits),
			actorBranchId: scope.branchId,
			branches,
			series,
		}
	}

	/** A branch without numbering starts with the invoice type the company registered. */
	async newBranchSeries(actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		const [row] = rowsOf<{
			documentType: "sales_invoice" | "service_invoice" | "commercial_invoice"
		}>(
			await this.db.execute(sql`
			SELECT document_type::text AS "documentType" FROM document_series
			WHERE company_id = ${companyId} AND is_primary = true AND is_active = true
				AND document_type::text IN ('sales_invoice', 'service_invoice', 'commercial_invoice')
			ORDER BY id LIMIT 1
		`)
		)
		return { documentType: row?.documentType ?? ("sales_invoice" as const) }
	}

	async saveBranch(input: V1Inputs["einvoiceFunctional"]["saveBranch"], actorId: string) {
		const ready = await schemaCapability(this.db)
		if (!ready.branchSeries) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (actor.isAdmin !== true)
			throw new ForbiddenException("Company administrator access is required to change branches.")
		const companyId = actor.companyId
		const seriesCode = seriesBranchCode(input.code)
		if (!seriesCode)
			throw new BadRequestException(
				"Branch code must be 000 for the head office or 001, 002, and so on."
			)
		const storedCode = fiveDigitBranchCode(seriesCode)
		const suffix = (input.tinBranchSuffix?.trim() || storedCode).padStart(
			Math.max(3, (input.tinBranchSuffix?.trim() || storedCode).length),
			"0"
		)
		const now = new Date()
		let savedId: number
		try {
			savedId = await this.db.transaction(async tx => {
				const [before] = input.id
					? rowsOf<BranchRegistration>(
							await tx.execute(sql`
						SELECT ${BRANCH_REGISTRATION_FIELDS} FROM branches
						WHERE id = ${input.id} AND company_id = ${companyId} FOR UPDATE
					`)
						)
					: []
				if (input.id && !before) throw new NotFoundException("Branch not found in this workspace.")
				if (before) await this.assertBranchCodeCanChange(tx, companyId, before, seriesCode)
				const [saved] = rowsOf<BranchRegistration>(
					await tx.execute(
						before
							? sql`
						UPDATE branches
						SET code = ${storedCode},
							name = ${input.name},
							address = ${input.address},
							series_code = ${seriesCode},
							tin_branch_suffix = ${suffix},
							is_head_office = ${seriesCode === HEAD_OFFICE_SERIES_CODE},
							updated_at = ${now}
						WHERE id = ${before.id} AND company_id = ${companyId}
						RETURNING ${BRANCH_REGISTRATION_FIELDS}
					`
							: sql`
					INSERT INTO branches (
						company_id, code, name, address, rdo_code, permit_to_use_no,
						is_head_office, is_active, status, series_code, tin_branch_suffix, created_at, updated_at
					)
					VALUES (
						${companyId}, ${storedCode}, ${input.name}, ${input.address}, '', '',
						${seriesCode === HEAD_OFFICE_SERIES_CODE}, true, 'active'::branch_status, ${seriesCode}, ${suffix},
						${now}, ${now}
					)
					RETURNING ${BRANCH_REGISTRATION_FIELDS}
				`
					)
				)
				if (!saved) throw new BadRequestException("The branch was not saved.")
				await recordWorkspaceAudit(tx, {
					companyId,
					branchId: saved.id,
					userId: actorId,
					action: before ? "update" : "create",
					module: "invoice-series",
					entityName: "branches",
					entityId: String(saved.id),
					activity: `${before ? "Updated" : "Created"} invoicing branch ${seriesCode}`,
					oldValues: before ?? null,
					newValues: saved,
				})
				return saved.id
			})
		} catch (error) {
			const code = (error as { code?: string; cause?: { code?: string } }).code
			const cause = (error as { cause?: { code?: string } }).cause?.code
			if (code === "23505" || cause === "23505")
				throw new ConflictException("That branch code is already used in this workspace.")
			throw error
		}
		const saved = (await this.branchNames(companyId, true)).find(branch => branch.id === savedId)
		if (!saved) throw new BadRequestException("The branch was not saved.")
		return saved
	}

	/**
	 * SET-5: invoice series and issued numbers are keyed by the series code, so a
	 * new code on a branch that has any would restart its counter. Only an
	 * unused branch may change its code; nothing else about the series moves.
	 * Runs inside the branch save, with the branch row already locked.
	 */
	private async assertBranchCodeCanChange(
		tx: SeriesTransaction,
		companyId: string,
		before: BranchRegistration,
		seriesCode: string
	) {
		const saved = before.seriesCode || before.code
		const previous = saved ? seriesBranchCode(saved) : null
		if (!previous || previous === seriesCode) return
		// The lock series saves and reservations hold while they work. They take
		// it before the branch rows, so waiting for it here could deadlock: a
		// busy lock is answered as a conflict instead.
		const [lock] = rowsOf<{ locked: boolean }>(
			await tx.execute(
				sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`invoice-series-config:${companyId}`}, 0)) AS locked`
			)
		)
		if (!lock?.locked)
			throw new ConflictException(
				"Invoice series are being changed in this workspace. Try again in a moment."
			)
		const aliases = [previous, fiveDigitBranchCode(previous)]
		const [usage] = rowsOf<{ used: boolean }>(
			await tx.execute(sql`
				SELECT (
					EXISTS (SELECT 1 FROM branch_document_series
						WHERE company_id = ${companyId} AND branch_code IN (${aliases[0]}, ${aliases[1]}))
					OR EXISTS (SELECT 1 FROM sales_invoice
						WHERE company_id = ${companyId} AND series_branch_code IN (${aliases[0]}, ${aliases[1]}))
					OR EXISTS (SELECT 1 FROM offline_number_blocks
						WHERE company_id = ${companyId} AND branch_code IN (${aliases[0]}, ${aliases[1]}))
				) AS used
			`)
		)
		if (usage?.used)
			throw new ConflictException(
				"This branch already has an invoice series or issued numbers, so its series code cannot change."
			)
	}

	private async branchReadAliases(
		directory: { id: number; code: string }[],
		branchId: number | null,
		companyId: string,
		seriesReady: boolean
	) {
		if (branchId === null) return undefined
		const code = seriesBranchCode(directory.find(branch => branch.id === branchId)?.code)
		if (!code)
			throw new ForbiddenException(
				"This branch has no valid invoice series code. Ask your company administrator to review its setup."
			)
		const aliases = [code, fiveDigitBranchCode(code)]
		const aliasList = sql.join(
			aliases.map(alias => sql`${alias}`),
			sql`, `
		)
		const matches = rowsOf<{ id: number }>(
			await this.db.execute(sql`
			SELECT id FROM branches WHERE company_id=${companyId}
				AND (code IN (${aliasList}) ${seriesReady ? sql`OR series_code IN (${aliasList})` : sql``})
			LIMIT 2
		`)
		)
		if (matches.length !== 1 || matches[0]?.id !== branchId)
			throw new ForbiddenException(
				"This branch series code is ambiguous. Ask your company administrator to review its setup."
			)
		return aliases
	}

	private async branchNames(
		companyId: string,
		seriesReady: boolean,
		branchId: number | null = null
	) {
		const branchFilter = branchId === null ? sql`` : sql`AND id=${branchId}`
		if (!seriesReady) {
			const rows = rowsOf<{
				id: number
				code: string
				name: string
				address: string
				isHeadOffice: boolean
				isActive?: boolean
			}>(
				await this.db.execute(sql`
					SELECT id, code, name, address, is_head_office AS "isHeadOffice",
						(is_active AND status = 'active') AS "isActive"
					FROM branches WHERE company_id = ${companyId} ${branchFilter}
					ORDER BY is_head_office DESC, code
				`)
			)
			return rows.map(row => ({
				id: row.id,
				code: seriesBranchCode(row.code) ?? row.code,
				name: row.name,
				address: row.address,
				tinBranchSuffix: /^\d{5}$/.test(row.code) ? row.code : "",
				isHeadOffice: row.isHeadOffice || seriesBranchCode(row.code) === HEAD_OFFICE_SERIES_CODE,
				isActive: row.isActive,
			}))
		}
		const rows = rowsOf<{
			id: number
			code: string
			name: string
			address: string
			tinBranchSuffix: string | null
			isHeadOffice: boolean
			isActive?: boolean
		}>(
			await this.db.execute(sql`
				SELECT id, COALESCE(series_code, code) AS code, name, address,
					tin_branch_suffix AS "tinBranchSuffix", is_head_office AS "isHeadOffice",
					(is_active AND status = 'active') AS "isActive"
				FROM branches WHERE company_id = ${companyId} ${branchFilter}
				ORDER BY is_head_office DESC, series_code NULLS LAST, code
			`)
		)
		return rows.map(row => ({
			id: row.id,
			code: seriesBranchCode(row.code) ?? row.code,
			name: row.name,
			address: row.address,
			tinBranchSuffix: row.tinBranchSuffix ?? "",
			isHeadOffice: row.isHeadOffice || seriesBranchCode(row.code) === HEAD_OFFICE_SERIES_CODE,
			isActive: row.isActive,
		}))
	}

	private async issuedNumbers(companyId: string, branchId: number | null = null) {
		const rows = rowsOf<{ branchCode: string; documentType: string; lastIssued: number | string }>(
			await this.db.execute(sql`
				SELECT series_branch_code AS "branchCode",
					CASE WHEN document_type::text = 'invoice' THEN 'sales_invoice' ELSE document_type::text END AS "documentType",
					MAX(series_number) AS "lastIssued"
				FROM sales_invoice
				WHERE company_id = ${companyId} AND series_number IS NOT NULL AND series_branch_code IS NOT NULL
					${branchId === null ? sql`` : sql`AND branch_id=${branchId}`}
				GROUP BY 1, 2
			`)
		)
		const issued = new Map<string, number>()
		for (const row of rows) {
			const key = `${seriesBranchCode(row.branchCode) ?? row.branchCode}:${row.documentType}`
			issued.set(key, Math.max(issued.get(key) ?? 0, Number(row.lastIssued)))
		}
		return issued
	}

	private async branchPermits(companyId: string, aliases?: string[]) {
		const rows = rowsOf<{ id: number; atpNo: string | null; ptuNo: string | null }>(
			await this.db.execute(sql`
				SELECT id, atp_no AS "atpNo", ptu_no AS "ptuNo"
				FROM branch_document_series
				WHERE company_id = ${companyId}
					${
						aliases
							? sql`AND branch_code IN (${sql.join(
									aliases.map(code => sql`${code}`),
									sql`, `
								)})`
							: sql``
					}
			`)
		)
		return new Map(rows.map(row => [row.id, row]))
	}

	private async manualDetails(ids: number[]) {
		const details = new Map<
			number,
			{
				manualSerial: string | null
				downtimeReason: string | null
				downtimeFrom: string | null
				downtimeTo: string | null
			}
		>()
		if (!ids.length) return details
		const rows = rowsOf<{
			id: number
			manualSerial: string | null
			downtimeReason: string | null
			downtimeFrom: string | null
			downtimeTo: string | null
		}>(
			await this.db.execute(sql`
				SELECT id, manual_serial AS "manualSerial", downtime_reason AS "downtimeReason",
					downtime_from::text AS "downtimeFrom", downtime_to::text AS "downtimeTo"
				FROM sales_invoice WHERE id IN (${sql.join(
					ids.map(id => sql`${id}`),
					sql`, `
				)})
			`)
		)
		for (const row of rows) details.set(row.id, row)
		return details
	}

	async schemaStatus() {
		return schemaCapability(this.db)
	}

	sendToBuyer(id: number, actorId: string) {
		return this.invoices.deliverBuyerCopy(id, actorId, false)
	}

	buyerDeliveryHistory(id: number, actorId: string) {
		return this.invoices.buyerDeliveryHistory(id, actorId)
	}

	createBuyerLink(id: number, actorId: string) {
		return this.invoices.createBuyerLink(id, actorId)
	}

	getBuyerShare(id: number, shareId: number, actorId: string) {
		return this.invoices.getBuyerShare(id, shareId, actorId)
	}

	printedInvoiceQr(id: number, actorId: string) {
		return this.invoices.printedInvoiceQr(id, actorId)
	}

	publicInvoice(token: string, metadataOnly?: boolean) {
		return this.invoices.publicBuyerInvoice(token, metadataOnly)
	}

	publicInvoicePdf(token: string) {
		return this.invoices.publicBuyerInvoicePdf(token)
	}
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

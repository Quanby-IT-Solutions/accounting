import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	auditLogs,
	branches,
	cashierShifts,
	posTerminals,
	readingAutomationRuns,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
	users,
	xReadings,
} from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { endOfBusinessDay, startOfBusinessDay } from "@/modules/v1/sales-controls/business-day"
import { buildTenderBreakdown } from "@/modules/v1/sales-controls/sales-control-posting.rules"
import {
	assertTerminalInCompany,
	requireReadingActor,
} from "@/modules/v1/sales-summary/reading-access"

type XReadingOutput = V1Outputs["xReadings"]["list"][number]
type XReadingListInput = NonNullable<V1Inputs["xReadings"]["list"]>
type XReadingGenerateInput = V1Inputs["xReadings"]["generate"]
type XReadingReviewInput = V1Inputs["xReadings"]["review"]
type XReadingUpdateInput = V1Inputs["xReadings"]["update"]
type XReadingPrintInput = V1Inputs["xReadings"]["print"]
type XReadingExportInput = V1Inputs["xReadings"]["export"]
type XReadingHealthOutput = V1Outputs["xReadings"]["health"]

type XReadingRow = typeof xReadings.$inferSelect
type ShiftRow = typeof cashierShifts.$inferSelect

const DEFAULT_VARIANCE_THRESHOLD = 100
const AUTO_GENERATED_ANNOTATION = "System-generated from finalized sales and posted adjustments."
// Readings are accounting reports, so draft and cancelled invoices must never
// affect their sales, tender, or receipt totals. Voided invoices remain in the
// source set solely to report the void amount.
const REPORTABLE_SALES_STATUSES = [
	"posted",
	"paid",
	"partially_paid",
	"refunded",
	"voided",
] as const

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function reportNo(id: number) {
	return `X-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function parseDate(value: string | undefined) {
	if (!value) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

@Injectable()
export class XReadingsService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(XReadingsService.name)
	private readonly varianceThreshold = Number(
		process.env.X_READING_VARIANCE_THRESHOLD ?? DEFAULT_VARIANCE_THRESHOLD
	)

	constructor(private readonly realtime: RealtimeService) {}

	/**
	 * Keeps the current business-day X reading connected to POS activity without
	 * requiring a cashier to create it from the accounting page.
	 */
	@Cron("*/5 * * * *", { timeZone: "Asia/Manila" })
	async syncCurrentBusinessDayReadings() {
		if (!backgroundJobsEnabled()) return { syncedCount: 0, skipped: true }
		const startedAt = new Date()
		let terminalCount = 0
		let syncedCount = 0
		let failureCount = 0
		let errorMessage: string | null = null
		try {
			const businessDate = startOfBusinessDay(startedAt)
			const terminals = await this.db
				.select()
				.from(posTerminals)
				.where(and(eq(posTerminals.isActive, true), eq(posTerminals.status, "active")))
			terminalCount = terminals.length
			for (const terminal of terminals) {
				try {
					if (await this.syncAutomatedReading(terminal, businessDate, new Date())) syncedCount += 1
				} catch (error) {
					failureCount += 1
					errorMessage ??= error instanceof Error ? error.message : "Unknown terminal sync failure."
					this.logger.error(
						`Unable to sync the X reading for terminal ${terminal.terminalCode}.`,
						error instanceof Error ? error.stack : undefined
					)
				}
			}
		} catch (error) {
			failureCount += 1
			errorMessage = error instanceof Error ? error.message : "Unknown X-reading scheduler failure."
			this.logger.error(
				"Unable to run the X-reading scheduler.",
				error instanceof Error ? error.stack : undefined
			)
		}
		await this.recordAutomationRun({
			job: "x_refresh",
			status: failureCount > 0 ? "failed" : "succeeded",
			startedAt,
			finishedAt: new Date(),
			terminalCount,
			affectedCount: syncedCount,
			failureCount,
			errorMessage,
		})
		return { syncedCount }
	}

	async health(): Promise<XReadingHealthOutput> {
		const [latest] = await this.db
			.select()
			.from(readingAutomationRuns)
			.where(eq(readingAutomationRuns.job, "x_refresh"))
			.orderBy(desc(readingAutomationRuns.finishedAt))
			.limit(1)
		return {
			job: "x_refresh",
			label: "X-reading POS refresh",
			cadence: "Every 5 minutes (Asia/Manila)",
			status: !latest
				? "waiting"
				: latest.status === "failed" || latest.failureCount > 0
					? "degraded"
					: "healthy",
			lastStartedAt: latest?.startedAt.toISOString() ?? null,
			lastFinishedAt: latest?.finishedAt.toISOString() ?? null,
			terminalCount: latest?.terminalCount ?? 0,
			affectedCount: latest?.affectedCount ?? 0,
			failureCount: latest?.failureCount ?? 0,
			errorMessage: latest?.errorMessage ?? null,
		}
	}

	async list(input: XReadingListInput, actorId: string): Promise<XReadingOutput[]> {
		const actor = await requireReadingActor(actorId, "read")
		const filters = [
			eq(branches.companyId, actor.companyId),
			input.terminalId ? eq(xReadings.terminalId, input.terminalId) : undefined,
			input.branchId ? eq(xReadings.branchId, input.branchId) : undefined,
			input.shiftId ? eq(xReadings.shiftId, input.shiftId) : undefined,
			input.status ? eq(xReadings.status, input.status) : undefined,
		].filter(Boolean)

		const rows = await this.db
			.select({ reading: xReadings })
			.from(xReadings)
			.innerJoin(posTerminals, eq(xReadings.terminalId, posTerminals.id))
			.innerJoin(branches, eq(posTerminals.branchId, branches.id))
			.where(and(...filters))
			.orderBy(desc(xReadings.id))

		const hydrated = await this.hydrate(rows.map(row => row.reading))
		const from = parseDate(input.businessDateFrom)
		const to = parseDate(input.businessDateTo)
		const search = input.search?.trim().toLowerCase()

		return hydrated.filter(row => {
			if (from && new Date(row.businessDate).getTime() < startOfBusinessDay(from).getTime())
				return false
			if (to && new Date(row.businessDate).getTime() > endOfBusinessDay(to).getTime()) return false
			if (!search) return true
			return [row.reportNo, row.shiftNo, row.terminalCode, row.branchName, row.cashierName ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number, actorId?: string): Promise<XReadingOutput> {
		const row = await this.getReadingRow(id)
		if (actorId) {
			const actor = await requireReadingActor(actorId, "read")
			await assertTerminalInCompany(actor, row.terminalId)
		}
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`X reading #${id} not found.`)
		return result
	}

	async generate(input: XReadingGenerateInput, actorId: string): Promise<XReadingOutput> {
		const actor = await requireReadingActor(actorId, "write")
		await assertTerminalInCompany(actor, input.terminalId)
		const terminal = await this.getTerminal(input.terminalId)
		// Require active terminal.
		if (!terminal.isActive || terminal.status !== "active") {
			throw new BadRequestException("X readings can only be generated for an active terminal.")
		}

		const branch = await this.getBranch(terminal.branchId)
		// Validate setup is complete (terminal belongs to a registered branch/company chain).
		if (!branch) throw new BadRequestException("Terminal is not linked to a registered branch.")

		// Resolve the reading window: explicit range > shift window > business-date day.
		const explicitStart = parseDate(input.periodStart)
		const explicitEnd = parseDate(input.periodEnd)
		const businessDate = startOfBusinessDay(parseDate(input.businessDate) ?? new Date())
		const shift = await this.resolveShift(input, terminal, businessDate)
		const periodStart = explicitStart ?? shift?.openedAt ?? startOfBusinessDay(businessDate)
		const periodEnd = explicitEnd ?? shift?.closedAt ?? endOfBusinessDay(businessDate)
		if (periodEnd.getTime() < periodStart.getTime()) {
			throw new BadRequestException("Reading period end cannot be earlier than the start.")
		}

		const totals = await this.computeTotals(terminal.id, periodStart, periodEnd)
		const openingCash = toNumber(shift?.openingCash)
		const cashTender = totals.tenderBreakdown.cash ?? 0
		const expectedCash = round2(openingCash + cashTender)
		const declaredCash =
			input.declaredCash !== undefined ? round2(input.declaredCash) : expectedCash
		const cashVariance = round2(declaredCash - expectedCash)

		// Require variance reason when declared cash differs beyond threshold.
		if (Math.abs(cashVariance) > this.varianceThreshold && !input.varianceNotes?.trim()) {
			throw new BadRequestException(
				`Variance reason is required when declared cash differs from expected by more than ${this.varianceThreshold}.`
			)
		}

		if (!shift) throw new BadRequestException("A cashier shift is required to scope the reading.")

		const [created] = await this.db
			.insert(xReadings)
			.values({
				shiftId: shift.id,
				terminalId: terminal.id,
				branchId: branch.id,
				reportNo: `X-GEN-${Date.now()}`,
				businessDate,
				periodStart,
				periodEnd,
				generatedById: input.generatedById?.trim() || (await this.getDefaultUserId()),
				generatedAt: new Date(),
				fromReceiptNo: totals.fromReceiptNo,
				toReceiptNo: totals.toReceiptNo,
				transactionCount: totals.transactionCount,
				grossSales: toMoney(totals.grossSales),
				discounts: toMoney(totals.discounts),
				voids: toMoney(totals.voids),
				refunds: toMoney(totals.refunds),
				returns: toMoney(totals.returns),
				outputVat: toMoney(totals.outputVat),
				vatableSales: toMoney(totals.vatableSales),
				vatExemptSales: toMoney(totals.vatExemptSales),
				zeroRatedSales: toMoney(totals.zeroRatedSales),
				netSales: toMoney(totals.netSales),
				tenderBreakdown: totals.tenderBreakdown,
				openingCash: toMoney(openingCash),
				expectedCash: toMoney(expectedCash),
				declaredCash: toMoney(declaredCash),
				cashVariance: toMoney(cashVariance),
				varianceNotes: input.varianceNotes?.trim() || null,
				status: "generated",
				cashierAccountability: toMoney(expectedCash),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to generate X reading.")

		await this.db
			.update(xReadings)
			.set({ reportNo: reportNo(created.id) })
			.where(eq(xReadings.id, created.id))

		await this.writeAudit({
			companyId: branch.companyId,
			branchId: branch.id,
			userId: input.generatedById?.trim() || null,
			action: "create",
			entityId: String(created.id),
			activity: `Generated X reading ${reportNo(created.id)} for ${terminal.terminalCode}`,
			note: input.varianceNotes,
		})

		return this.get(created.id, actorId)
	}

	async review(input: XReadingReviewInput, actorId: string): Promise<XReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		const actor = await requireReadingActor(actorId, "write")
		await assertTerminalInCompany(actor, existing.terminalId)
		if (existing.status === "reviewed") {
			throw new BadRequestException("X reading is already reviewed.")
		}

		const reviewerId = input.reviewedById?.trim() || (await this.getDefaultUserId())
		await this.db
			.update(xReadings)
			.set({
				status: "reviewed",
				reviewedById: reviewerId,
				reviewedAt: new Date(),
				annotations: input.annotations?.trim() || existing.annotations,
			})
			.where(eq(xReadings.id, input.id))

		await this.writeAuditForReading(existing, {
			userId: reviewerId,
			action: "update",
			activity: `Reviewed X reading ${existing.reportNo}`,
			note: input.annotations,
		})

		return this.get(input.id, actorId)
	}

	async update(input: XReadingUpdateInput, actorId: string): Promise<XReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		const actor = await requireReadingActor(actorId, "write")
		await assertTerminalInCompany(actor, existing.terminalId)
		// Generated readings are locked from edit except review notes / annotations / variance reason.
		if (input.annotations === undefined && input.varianceNotes === undefined) {
			throw new BadRequestException("Provide annotations or a variance reason to update.")
		}

		await this.db
			.update(xReadings)
			.set({
				annotations:
					input.annotations !== undefined ? input.annotations.trim() || null : existing.annotations,
				varianceNotes:
					input.varianceNotes !== undefined
						? input.varianceNotes.trim() || null
						: existing.varianceNotes,
			})
			.where(eq(xReadings.id, input.id))

		const activity =
			input.varianceNotes !== undefined
				? `Updated variance reason for X reading ${existing.reportNo}`
				: `Annotated X reading ${existing.reportNo}`

		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "update",
			activity,
			note: input.varianceNotes ?? input.annotations,
		})

		return this.get(input.id, actorId)
	}

	async print(input: XReadingPrintInput, actorId: string): Promise<XReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		const actor = await requireReadingActor(actorId, "read")
		await assertTerminalInCompany(actor, existing.terminalId)
		await this.db.update(xReadings).set({ printedAt: new Date() }).where(eq(xReadings.id, input.id))
		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "export",
			activity: `Printed X reading ${existing.reportNo}`,
		})
		return this.get(input.id, actorId)
	}

	async export(input: XReadingExportInput, actorId: string): Promise<XReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		const actor = await requireReadingActor(actorId, "read")
		await assertTerminalInCompany(actor, existing.terminalId)
		await this.db
			.update(xReadings)
			.set({ exportedAt: new Date() })
			.where(eq(xReadings.id, input.id))
		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "export",
			activity: `Exported X reading ${existing.reportNo}`,
		})
		return this.get(input.id, actorId)
	}

	private async computeTotals(terminalId: number, periodStart: Date, periodEnd: Date) {
		const invoices = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.terminalId, terminalId),
					gte(salesInvoices.transactionDate, periodStart),
					lte(salesInvoices.transactionDate, periodEnd),
					inArray(salesInvoices.status, REPORTABLE_SALES_STATUSES)
				)
			)
			.orderBy(asc(salesInvoices.invoiceNo), asc(salesInvoices.receiptNo))

		const active = invoices.filter(inv => inv.status !== "voided")
		const voided = invoices.filter(inv => inv.status === "voided")

		const grossSales = active.reduce((sum, inv) => sum + toNumber(inv.grossAmount), 0)
		const discounts = active.reduce((sum, inv) => sum + toNumber(inv.discountAmount), 0)
		const outputVat = active.reduce((sum, inv) => sum + toNumber(inv.outputVatAmount), 0)
		const netSales = active.reduce((sum, inv) => sum + toNumber(inv.netAmount), 0)
		const vatableSales = active.reduce((sum, inv) => sum + toNumber(inv.vatableAmount), 0)
		const vatExemptSales = active.reduce((sum, inv) => sum + toNumber(inv.vatExemptAmount), 0)
		const zeroRatedSales = active.reduce((sum, inv) => sum + toNumber(inv.zeroRatedAmount), 0)
		const voids = voided.reduce((sum, inv) => sum + toNumber(inv.grossAmount), 0)

		const paymentRows = await this.db
			.select({
				method: salesPayments.paymentMethod,
				amount: salesPayments.amount,
				status: salesPayments.status,
			})
			.from(salesPayments)
			.innerJoin(salesInvoices, eq(salesPayments.salesInvoiceId, salesInvoices.id))
			.where(
				and(
					eq(salesInvoices.terminalId, terminalId),
					gte(salesPayments.receivedAt, periodStart),
					lte(salesPayments.receivedAt, periodEnd),
					inArray(salesInvoices.status, REPORTABLE_SALES_STATUSES)
				)
			)

		// Refunds and returns posted in the window for this terminal's invoices.
		const refundRows = await this.db
			.select({
				method: refundTransactions.refundMethod,
				amount: refundTransactions.refundAmount,
				refundedAt: refundTransactions.refundedAt,
			})
			.from(refundTransactions)
			.innerJoin(salesInvoices, eq(refundTransactions.salesInvoiceId, salesInvoices.id))
			.where(
				and(
					eq(salesInvoices.terminalId, terminalId),
					gte(refundTransactions.refundedAt, periodStart),
					lte(refundTransactions.refundedAt, periodEnd),
					inArray(salesInvoices.status, REPORTABLE_SALES_STATUSES)
				)
			)
		const refunds = refundRows.reduce((sum, row) => sum + toNumber(row.amount), 0)
		const refundTenderRows = refundRows.map(row => ({
			method: row.method,
			amount: row.amount,
			posted: true,
		}))

		const returnRows = await this.db
			.select({ amount: salesReturns.returnAmount, returnedAt: salesReturns.returnedAt })
			.from(salesReturns)
			.innerJoin(salesInvoices, eq(salesReturns.salesInvoiceId, salesInvoices.id))
			.where(
				and(
					eq(salesInvoices.terminalId, terminalId),
					gte(salesReturns.returnedAt, periodStart),
					lte(salesReturns.returnedAt, periodEnd),
					inArray(salesInvoices.status, REPORTABLE_SALES_STATUSES)
				)
			)
		const returns = returnRows.reduce((sum, row) => sum + toNumber(row.amount), 0)
		const tenderBreakdown = buildTenderBreakdown(paymentRows, refundTenderRows)

		const receiptNos = active
			.map(inv => inv.invoiceNo?.trim() || inv.receiptNo)
			.filter(Boolean)
			.sort()

		return {
			transactionCount: active.length,
			grossSales: round2(grossSales),
			discounts: round2(discounts),
			voids: round2(voids),
			refunds: round2(refunds),
			returns: round2(returns),
			outputVat: round2(outputVat),
			vatableSales: round2(vatableSales),
			vatExemptSales: round2(vatExemptSales),
			zeroRatedSales: round2(zeroRatedSales),
			netSales: round2(netSales),
			tenderBreakdown,
			fromReceiptNo: receiptNos[0] ?? null,
			toReceiptNo: receiptNos[receiptNos.length - 1] ?? null,
		}
	}

	private async resolveShift(
		input: XReadingGenerateInput,
		terminal: typeof posTerminals.$inferSelect,
		businessDate: Date
	) {
		if (input.shiftId) {
			const [shift] = await this.db
				.select()
				.from(cashierShifts)
				.where(eq(cashierShifts.id, input.shiftId))
				.limit(1)
			if (!shift) throw new NotFoundException(`Cashier shift #${input.shiftId} not found.`)
			if (shift.terminalId !== terminal.id) {
				throw new BadRequestException("Shift does not belong to the requested terminal.")
			}
			return shift
		}

		// Use a shift in the same business day. A historical shift must never be used
		// to scope a current automatic reading.
		const businessDayStart = startOfBusinessDay(businessDate)
		const businessDayEnd = endOfBusinessDay(businessDate)
		const [latest] = await this.db
			.select()
			.from(cashierShifts)
			.where(
				and(
					eq(cashierShifts.terminalId, terminal.id),
					gte(cashierShifts.openedAt, businessDayStart),
					lte(cashierShifts.openedAt, businessDayEnd)
				)
			)
			.orderBy(desc(cashierShifts.openedAt))
			.limit(1)
		if (latest) return latest

		const cashierId = await this.getDefaultUserId()
		if (!cashierId) throw new BadRequestException("No cashier available to scope the reading.")
		const [createdShift] = await this.db
			.insert(cashierShifts)
			.values({
				branchId: terminal.branchId,
				terminalId: terminal.id,
				cashierId,
				shiftNo: `SHIFT-${terminal.terminalCode}-${Date.now()}`,
				status: "open",
				openedAt: businessDayStart,
				openingCash: "0",
				closingCash: "0",
				varianceAmount: "0",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()
		return createdShift as ShiftRow
	}

	private async syncAutomatedReading(
		terminal: typeof posTerminals.$inferSelect,
		businessDate: Date,
		periodEnd: Date
	) {
		const branch = await this.getBranch(terminal.branchId)
		if (!branch) return false

		const periodStart = startOfBusinessDay(businessDate)
		const totals = await this.computeTotals(terminal.id, periodStart, periodEnd)
		const hasSalesActivity =
			totals.transactionCount > 0 || totals.voids > 0 || totals.refunds > 0 || totals.returns > 0
		if (!hasSalesActivity) return false

		const shift = await this.resolveShift(
			{ terminalId: terminal.id, businessDate: businessDate.toISOString() },
			terminal,
			businessDate
		)
		const openingCash = toNumber(shift.openingCash)
		const expectedCash = round2(openingCash + (totals.tenderBreakdown.cash ?? 0))
		const now = new Date()
		const readingValues = {
			shiftId: shift.id,
			branchId: branch.id,
			businessDate,
			periodStart,
			periodEnd,
			generatedAt: now,
			fromReceiptNo: totals.fromReceiptNo,
			toReceiptNo: totals.toReceiptNo,
			transactionCount: totals.transactionCount,
			grossSales: toMoney(totals.grossSales),
			discounts: toMoney(totals.discounts),
			voids: toMoney(totals.voids),
			refunds: toMoney(totals.refunds),
			returns: toMoney(totals.returns),
			outputVat: toMoney(totals.outputVat),
			vatableSales: toMoney(totals.vatableSales),
			vatExemptSales: toMoney(totals.vatExemptSales),
			zeroRatedSales: toMoney(totals.zeroRatedSales),
			netSales: toMoney(totals.netSales),
			tenderBreakdown: totals.tenderBreakdown,
			openingCash: toMoney(openingCash),
			expectedCash: toMoney(expectedCash),
			declaredCash: toMoney(expectedCash),
			cashVariance: "0.00",
			cashierAccountability: toMoney(expectedCash),
			annotations: AUTO_GENERATED_ANNOTATION,
		}

		const [existing] = await this.db
			.select()
			.from(xReadings)
			.where(
				and(
					eq(xReadings.terminalId, terminal.id),
					gte(xReadings.businessDate, periodStart),
					lte(xReadings.businessDate, endOfBusinessDay(businessDate)),
					eq(xReadings.status, "generated"),
					eq(xReadings.annotations, AUTO_GENERATED_ANNOTATION),
					isNull(xReadings.zReadingId)
				)
			)
			.orderBy(desc(xReadings.id))
			.limit(1)

		if (existing) {
			await this.db.update(xReadings).set(readingValues).where(eq(xReadings.id, existing.id))
			this.realtime.emitCollectionUpdated({
				moduleKey: "x-readings",
				collectionKey: "*",
				companyId: branch.companyId,
				updatedAt: now.toISOString(),
			})
			return true
		}

		const generatedById = await this.getDefaultUserId()
		const [created] = await this.db
			.insert(xReadings)
			.values({
				...readingValues,
				terminalId: terminal.id,
				reportNo: `X-AUTO-${Date.now()}`,
				generatedById,
				status: "generated",
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to generate automatic X reading.")

		await this.db
			.update(xReadings)
			.set({ reportNo: reportNo(created.id) })
			.where(eq(xReadings.id, created.id))
		this.realtime.emitCollectionUpdated({
			moduleKey: "x-readings",
			collectionKey: "*",
			companyId: branch.companyId,
			updatedAt: now.toISOString(),
		})
		await this.writeAudit({
			companyId: branch.companyId,
			branchId: branch.id,
			userId: generatedById,
			action: "create",
			entityId: String(created.id),
			activity: `Automatically generated X reading ${reportNo(created.id)} for ${terminal.terminalCode}`,
			note: AUTO_GENERATED_ANNOTATION,
		})
		return true
	}

	private async hydrate(rows: XReadingRow[]): Promise<XReadingOutput[]> {
		if (rows.length === 0) return []

		const shiftIds = Array.from(new Set(rows.map(row => row.shiftId)))
		const shiftRows = await this.db
			.select({
				id: cashierShifts.id,
				shiftNo: cashierShifts.shiftNo,
				terminalId: cashierShifts.terminalId,
				branchId: cashierShifts.branchId,
				cashierId: cashierShifts.cashierId,
			})
			.from(cashierShifts)
			.where(inArray(cashierShifts.id, shiftIds))
		const shiftMap = new Map(shiftRows.map(shift => [shift.id, shift]))

		const terminalIds = Array.from(
			new Set(
				rows
					.map(row => row.terminalId ?? shiftMap.get(row.shiftId)?.terminalId)
					.filter((id): id is number => typeof id === "number")
			)
		)
		const terminalRows = terminalIds.length
			? await this.db
					.select({
						id: posTerminals.id,
						terminalCode: posTerminals.terminalCode,
						machineIdentificationNo: posTerminals.machineIdentificationNo,
					})
					.from(posTerminals)
					.where(inArray(posTerminals.id, terminalIds))
			: []
		const terminalMap = new Map(terminalRows.map(terminal => [terminal.id, terminal]))

		const branchIds = Array.from(
			new Set(
				rows
					.map(row => row.branchId ?? shiftMap.get(row.shiftId)?.branchId)
					.filter((id): id is number => typeof id === "number")
			)
		)
		const branchRows = branchIds.length
			? await this.db
					.select({ id: branches.id, name: branches.name })
					.from(branches)
					.where(inArray(branches.id, branchIds))
			: []
		const branchMap = new Map(branchRows.map(branch => [branch.id, branch.name]))

		const cashierIds = Array.from(
			new Set(
				shiftRows.map(shift => shift.cashierId).filter((id): id is string => typeof id === "string")
			)
		)
		const cashierRows = cashierIds.length
			? await this.db
					.select({ id: users.id, name: users.name })
					.from(users)
					.where(inArray(users.id, cashierIds))
			: []
		const cashierMap = new Map(cashierRows.map(user => [user.id, user.name]))
		const documents = terminalIds.length
			? await this.db
					.select({
						terminalId: adjustmentDocuments.terminalId,
						documentNo: adjustmentDocuments.documentNo,
						originalDocumentNo: adjustmentDocuments.originalDocumentNo,
						documentType: adjustmentDocuments.documentType,
						issuedAt: adjustmentDocuments.issuedAt,
					})
					.from(adjustmentDocuments)
					.where(inArray(adjustmentDocuments.terminalId, terminalIds))
			: []

		return rows.map(row => {
			const shift = shiftMap.get(row.shiftId)
			const terminalId = row.terminalId ?? shift?.terminalId ?? 0
			const branchId = row.branchId ?? shift?.branchId ?? 0
			const cashierId = shift?.cashierId ?? null
			const tenderBreakdown = Object.entries(row.tenderBreakdown ?? {}).map(([method, amount]) => ({
				method,
				amount: toMoney(amount),
			}))
			const periodStart = row.periodStart ?? row.businessDate ?? new Date(0)
			const periodEnd = row.periodEnd ?? row.generatedAt ?? new Date()
			const adjustmentDocumentRefs = documents
				.filter(
					document =>
						document.terminalId === terminalId &&
						document.issuedAt >= periodStart &&
						document.issuedAt <= periodEnd
				)
				.map(document => ({
					documentNo: document.documentNo,
					originalDocumentNo: document.originalDocumentNo,
					documentType: document.documentType,
				}))

			return {
				id: row.id,
				reportNo: row.reportNo,
				shiftId: row.shiftId,
				shiftNo: shift?.shiftNo ?? `SHIFT-${row.shiftId}`,
				terminalId,
				terminalCode: terminalMap.get(terminalId)?.terminalCode ?? `T-${terminalId}`,
				machineIdentificationNo:
					terminalMap.get(terminalId)?.machineIdentificationNo ?? "Not recorded",
				branchId,
				branchName: branchMap.get(branchId) ?? `Branch ${branchId}`,
				cashierId,
				cashierName: cashierId ? (cashierMap.get(cashierId) ?? null) : null,
				businessDate:
					toTimestamp(row.businessDate) ??
					toTimestamp(row.generatedAt) ??
					new Date(0).toISOString(),
				periodStart: toTimestamp(row.periodStart),
				periodEnd: toTimestamp(row.periodEnd),
				generatedById: row.generatedById,
				generatedAt: toTimestamp(row.generatedAt) ?? new Date(0).toISOString(),
				fromReceiptNo: row.fromReceiptNo,
				toReceiptNo: row.toReceiptNo,
				transactionCount: row.transactionCount,
				grossSales: toMoney(row.grossSales),
				discounts: toMoney(row.discounts),
				voids: toMoney(row.voids),
				refunds: toMoney(row.refunds),
				returns: toMoney(row.returns),
				outputVat: toMoney(row.outputVat),
				vatableSales: toMoney(row.vatableSales),
				vatExemptSales: toMoney(row.vatExemptSales),
				zeroRatedSales: toMoney(row.zeroRatedSales),
				netSales: toMoney(row.netSales),
				tenderBreakdown,
				adjustmentDocuments: adjustmentDocumentRefs,
				openingCash: toMoney(row.openingCash),
				expectedCash: toMoney(row.expectedCash),
				declaredCash: toMoney(row.declaredCash),
				cashVariance: toMoney(row.cashVariance),
				cashierAccountability: toMoney(row.cashierAccountability),
				varianceNotes: row.varianceNotes,
				annotations: row.annotations,
				status: row.status,
				reviewedById: row.reviewedById,
				reviewedAt: toTimestamp(row.reviewedAt),
				printedAt: toTimestamp(row.printedAt),
				exportedAt: toTimestamp(row.exportedAt),
			}
		})
	}

	private async writeAuditForReading(
		row: XReadingRow,
		input: {
			userId: string | null
			action: "create" | "update" | "export"
			activity: string
			note?: string
		}
	) {
		const shift = row.shiftId
			? (
					await this.db
						.select({ branchId: cashierShifts.branchId, terminalId: cashierShifts.terminalId })
						.from(cashierShifts)
						.where(eq(cashierShifts.id, row.shiftId))
						.limit(1)
				)[0]
			: undefined
		const branchId = row.branchId ?? shift?.branchId ?? null
		const terminalId = row.terminalId ?? shift?.terminalId ?? null
		const companyId = terminalId ? await this.getTerminalCompanyId(terminalId) : null

		await this.writeAudit({
			companyId,
			branchId,
			userId: input.userId,
			action: input.action,
			entityId: String(row.id),
			activity: input.activity,
			note: input.note,
		})
	}

	private async recordAutomationRun(input: typeof readingAutomationRuns.$inferInsert) {
		try {
			await this.db.insert(readingAutomationRuns).values(input)
		} catch (error) {
			this.logger.error(
				"Unable to persist X-reading automation health.",
				error instanceof Error ? error.stack : undefined
			)
		}
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		userId: string | null
		action: "create" | "update" | "export"
		entityId: string
		activity: string
		note?: string
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "x-readings",
			entityName: "x_reading",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}

	private async getTerminal(id: number) {
		const [terminal] = await this.db
			.select()
			.from(posTerminals)
			.where(eq(posTerminals.id, id))
			.limit(1)
		if (!terminal) throw new NotFoundException(`POS terminal #${id} not found.`)
		return terminal
	}

	private async getBranch(id: number) {
		const [branch] = await this.db.select().from(branches).where(eq(branches.id, id)).limit(1)
		return branch ?? null
	}

	private async getTerminalCompanyId(terminalId: number) {
		const [row] = await this.db
			.select({ companyId: branches.companyId })
			.from(posTerminals)
			.innerJoin(branches, eq(posTerminals.branchId, branches.id))
			.where(eq(posTerminals.id, terminalId))
			.limit(1)
		return row?.companyId ?? null
	}

	private async getReadingRow(id: number) {
		const [row] = await this.db.select().from(xReadings).where(eq(xReadings.id, id)).limit(1)
		if (!row) throw new NotFoundException(`X reading #${id} not found.`)
		return row
	}

	private async getDefaultUserId() {
		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}
}

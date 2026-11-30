import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	auditLogs,
	birReportRuns,
	branches,
	posTerminals,
	readingAutomationRuns,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
	users,
	voidTransactions,
	xReadings,
	zReadings,
} from "@repo/db/schema"

import { RealtimeService } from "@/common/realtime/realtime.service"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { endOfBusinessDay, startOfBusinessDay } from "@/modules/v1/sales-controls/business-day"
import {
	buildTenderBreakdown,
	isPendingRefundForClose,
	isPendingVoidForClose,
} from "@/modules/v1/sales-controls/sales-control-posting.rules"
import {
	assertTerminalInCompany,
	requireReadingActor,
} from "@/modules/v1/sales-summary/reading-access"

type ZReadingOutput = V1Outputs["zReadings"]["list"][number]
type ZReadingListInput = NonNullable<V1Inputs["zReadings"]["list"]>
type ZReadingCloseInput = V1Inputs["zReadings"]["close"]
type ZReadingReviewInput = V1Inputs["zReadings"]["review"]
type ZReadingFileInput = V1Inputs["zReadings"]["file"]
type ZReadingUpdateInput = V1Inputs["zReadings"]["update"]
type ZReadingPrintInput = V1Inputs["zReadings"]["print"]
type ZReadingExportInput = V1Inputs["zReadings"]["export"]
type ZReadingHealthOutput = V1Outputs["zReadings"]["health"]
type ZReadingCorrectInput = V1Inputs["zReadings"]["correct"]

type ZReadingRow = typeof zReadings.$inferSelect

const DEFAULT_VARIANCE_THRESHOLD = 100
// A Z reading is a final accounting close. Draft or cancelled invoices are
// deliberately excluded; voided invoices are retained only for the void total.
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
	return `Z-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function parseDate(value: string | undefined) {
	if (!value) return null
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? null : date
}

@Injectable()
export class ZReadingsService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(ZReadingsService.name)
	private readonly varianceThreshold = Number(
		process.env.Z_READING_VARIANCE_THRESHOLD ?? DEFAULT_VARIANCE_THRESHOLD
	)

	constructor(private readonly realtime: RealtimeService) {}

	/**
	 * Runs after each business-day boundary and retries hourly, so a brief API
	 * outage at midnight does not leave a completed sales day unreported.
	 */
	@Cron("15 * * * *", { timeZone: "Asia/Manila" })
	async closePreviousBusinessDayAutomatically() {
		if (!backgroundJobsEnabled()) return { closedCount: 0, skipped: true }
		const startedAt = new Date()
		let terminalCount = 0
		let closedCount = 0
		let failureCount = 0
		let errorMessage: string | null = null
		const currentBusinessDay = startOfBusinessDay(startedAt)
		const completedBusinessDay = new Date(currentBusinessDay.getTime() - 1)
		const periodStart = startOfBusinessDay(completedBusinessDay)
		const periodEnd = endOfBusinessDay(completedBusinessDay)
		let terminals: Array<typeof posTerminals.$inferSelect> = []
		try {
			terminals = await this.db
				.select()
				.from(posTerminals)
				.where(and(eq(posTerminals.isActive, true), eq(posTerminals.status, "active")))
			terminalCount = terminals.length
		} catch (error) {
			failureCount += 1
			errorMessage = error instanceof Error ? error.message : "Unable to load active terminals."
		}
		for (const terminal of terminals) {
			const [existing] = await this.db
				.select({ id: zReadings.id })
				.from(zReadings)
				.where(
					and(
						eq(zReadings.terminalId, terminal.id),
						gte(zReadings.businessDate, periodStart),
						lte(zReadings.businessDate, periodEnd)
					)
				)
				.limit(1)
			if (existing) continue

			try {
				const period = await this.collectPeriod(terminal.id, periodStart, periodEnd)
				const hasSalesActivity =
					period.invoices.length > 0 ||
					period.payments.length > 0 ||
					period.refundRows.length > 0 ||
					period.returnRows.length > 0
				if (!hasSalesActivity) continue

				await this.close({
					terminalId: terminal.id,
					businessDate: periodStart.toISOString(),
					notes: "System-generated after the completed Asia/Manila business day.",
				})
				closedCount += 1
			} catch (error) {
				failureCount += 1
				errorMessage ??= error instanceof Error ? error.message : "Unknown terminal close failure."
				this.logger.error(
					`Unable to automatically close ${periodStart.toISOString().slice(0, 10)} for terminal ${terminal.terminalCode}.`,
					error instanceof Error ? error.stack : undefined
				)
			}
		}
		await this.recordAutomationRun({
			job: "z_close",
			status: failureCount > 0 ? "failed" : "succeeded",
			startedAt,
			finishedAt: new Date(),
			terminalCount,
			affectedCount: closedCount,
			failureCount,
			errorMessage,
		})
		return { closedCount }
	}

	async health(): Promise<ZReadingHealthOutput> {
		const [latest] = await this.db
			.select()
			.from(readingAutomationRuns)
			.where(eq(readingAutomationRuns.job, "z_close"))
			.orderBy(desc(readingAutomationRuns.finishedAt))
			.limit(1)
		return {
			job: "z_close",
			label: "Z-reading end-of-day close",
			cadence: "Hourly at :15 after the completed business day (Asia/Manila)",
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

	async list(input: ZReadingListInput, actorId: string): Promise<ZReadingOutput[]> {
		const actor = await requireReadingActor(actorId, "read")
		const filters = [
			eq(branches.companyId, actor.companyId),
			input.terminalId ? eq(zReadings.terminalId, input.terminalId) : undefined,
			input.branchId ? eq(zReadings.branchId, input.branchId) : undefined,
			input.status ? eq(zReadings.closeStatus, input.status) : undefined,
		].filter(Boolean)

		const rows = await this.db
			.select({ reading: zReadings })
			.from(zReadings)
			.innerJoin(posTerminals, eq(zReadings.terminalId, posTerminals.id))
			.innerJoin(branches, eq(posTerminals.branchId, branches.id))
			.where(and(...filters))
			.orderBy(desc(zReadings.id))

		const hydrated = await this.hydrate(rows.map(row => row.reading))
		const from = parseDate(input.businessDateFrom)
		const to = parseDate(input.businessDateTo)
		const search = input.search?.trim().toLowerCase()

		return hydrated.filter(row => {
			if (from && new Date(row.businessDate).getTime() < startOfBusinessDay(from).getTime())
				return false
			if (to && new Date(row.businessDate).getTime() > endOfBusinessDay(to).getTime()) return false
			if (!search) return true
			return [row.reportNo, row.terminalCode, row.branchName]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number, actorId?: string): Promise<ZReadingOutput> {
		const row = await this.getReadingRow(id)
		if (actorId) {
			const actor = await requireReadingActor(actorId, "read")
			await assertTerminalInCompany(actor, row.terminalId)
		}
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Z reading #${id} not found.`)
		return result
	}

	async close(input: ZReadingCloseInput, actorId?: string): Promise<ZReadingOutput> {
		if (actorId) {
			const actor = await requireReadingActor(actorId, "write")
			await assertTerminalInCompany(actor, input.terminalId)
		}
		const terminal = await this.getTerminal(input.terminalId)
		// Require active terminal.
		if (!terminal.isActive || terminal.status !== "active") {
			throw new BadRequestException("The business day can only be closed for an active terminal.")
		}

		const branch = await this.getBranch(terminal.branchId)
		// Require setup complete (terminal is tied to a registered branch/company chain).
		if (!branch) throw new BadRequestException("Terminal is not linked to a registered branch.")

		const businessDate = startOfBusinessDay(parseDate(input.businessDate) ?? new Date())
		const periodStart = startOfBusinessDay(businessDate)
		const periodEnd = endOfBusinessDay(businessDate)

		// Prevent duplicate Z reading for the same terminal/date.
		await this.assertNoDuplicate(terminal.id, periodStart, periodEnd)

		const period = await this.collectPeriod(terminal.id, periodStart, periodEnd)
		// Validate all included posted transactions are balanced.
		this.assertBalanced(period.invoices)
		// Block close if a pending critical void/refund/payment state exists.
		await this.assertNoPendingCriticalState(period.invoiceIds)

		const totals = this.computeTotals(period)
		const openingCash = await this.resolveOpeningCash(terminal.id, periodStart, periodEnd)
		const cashTender = totals.tenderBreakdown.cash ?? 0
		const expectedCash = round2(openingCash + cashTender)
		const declaredCash =
			input.declaredCash !== undefined ? round2(input.declaredCash) : expectedCash
		const cashVariance = round2(declaredCash - expectedCash)

		// Require variance notes for cash discrepancy beyond threshold.
		if (Math.abs(cashVariance) > this.varianceThreshold && !input.varianceNotes?.trim()) {
			throw new BadRequestException(
				`Variance notes are required when declared cash differs from expected by more than ${this.varianceThreshold}.`
			)
		}

		const resetCounter = (await this.countTerminalReadings(terminal.id)) + 1
		const generatedById = input.generatedById?.trim() || (await this.getDefaultUserId())

		const created = await this.db.transaction(async tx => {
			const [inserted] = await tx
				.insert(zReadings)
				.values({
					branchId: branch.id,
					terminalId: terminal.id,
					reportNo: `Z-CLOSE-${Date.now()}`,
					businessDate,
					businessDateStart: periodStart,
					businessDateEnd: periodEnd,
					generatedById,
					generatedAt: new Date(),
					fromReceiptNo: totals.fromReceiptNo,
					toReceiptNo: totals.toReceiptNo,
					resetCounter,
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
					closingCash: toMoney(declaredCash),
					varianceNotes: input.varianceNotes?.trim() || null,
					notes: input.notes?.trim() || null,
					lockedTransactionCount: period.invoiceIds.length,
					closeStatus: "closed",
					status: "submitted",
				})
				.returning()
			if (!inserted) throw new BadRequestException("Failed to close the business day.")

			await tx
				.update(zReadings)
				.set({ reportNo: reportNo(inserted.id) })
				.where(eq(zReadings.id, inserted.id))

			// Lock included sales (and transitively their payments/voids/refunds/returns).
			if (period.invoiceIds.length > 0) {
				await tx
					.update(salesInvoices)
					.set({ zReadingId: inserted.id, lockedAt: new Date() })
					.where(inArray(salesInvoices.id, period.invoiceIds))
			}
			// Lock X readings that fall within the closed day for this terminal.
			await tx
				.update(xReadings)
				.set({ zReadingId: inserted.id, lockedAt: new Date() })
				.where(
					and(
						eq(xReadings.terminalId, terminal.id),
						gte(xReadings.businessDate, periodStart),
						lte(xReadings.businessDate, periodEnd)
					)
				)

			// Feed Z reading totals to BIR reports / analytics / books.
			await tx.insert(birReportRuns).values({
				companyId: branch.companyId,
				branchId: branch.id,
				reportType: "Z Reading",
				periodStart,
				periodEnd,
				status: "generated",
				filters: {
					zReadingId: inserted.id,
					terminalId: terminal.id,
					reportNo: reportNo(inserted.id),
				},
				generatedById,
				generatedAt: new Date(),
			})

			return inserted
		})

		this.realtime.emitCollectionUpdated({
			moduleKey: "z-readings",
			collectionKey: "*",
			companyId: branch.companyId,
			updatedAt: new Date().toISOString(),
		})

		await this.writeAudit({
			companyId: branch.companyId,
			branchId: branch.id,
			userId: generatedById,
			action: "create",
			entityId: String(created.id),
			activity: `Closed business day ${reportNo(created.id)} for ${terminal.terminalCode} (${period.invoiceIds.length} records locked)`,
			note: input.varianceNotes ?? input.notes,
		})
		await this.writeAudit({
			companyId: branch.companyId,
			branchId: branch.id,
			userId: generatedById,
			action: "export",
			entityId: String(created.id),
			activity: `Fed Z reading ${reportNo(created.id)} totals to BIR reports, analytics, and books`,
		})

		return this.get(created.id, actorId)
	}

	async review(input: ZReadingReviewInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "write")
		if (existing.closeStatus === "voided")
			throw new BadRequestException("Voided Z reading cannot be reviewed.")
		if (existing.closeStatus === "reviewed" || existing.closeStatus === "filed") {
			throw new BadRequestException("Z reading is already reviewed.")
		}

		const reviewerId = input.reviewedById?.trim() || (await this.getDefaultUserId())
		await this.db
			.update(zReadings)
			.set({
				closeStatus: "reviewed",
				status: "submitted",
				reviewedById: reviewerId,
				reviewedAt: new Date(),
				notes: input.notes?.trim() || existing.notes,
			})
			.where(eq(zReadings.id, input.id))

		await this.writeAuditForReading(existing, {
			userId: reviewerId,
			action: "update",
			activity: `Reviewed Z reading ${existing.reportNo}`,
			note: input.notes,
		})

		return this.get(input.id, actorId)
	}

	async file(input: ZReadingFileInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "write")
		if (existing.closeStatus !== "reviewed") {
			throw new BadRequestException("Only reviewed Z readings can be filed.")
		}

		await this.db
			.update(zReadings)
			.set({ closeStatus: "filed", filedAt: new Date() })
			.where(eq(zReadings.id, input.id))

		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "export",
			activity: `Filed Z reading ${existing.reportNo}`,
		})

		return this.get(input.id, actorId)
	}

	async update(input: ZReadingUpdateInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "write")
		// After close the reading is locked except for variance/review notes.
		if (input.varianceNotes === undefined && input.notes === undefined) {
			throw new BadRequestException("Provide variance notes or review notes to update.")
		}

		await this.db
			.update(zReadings)
			.set({
				varianceNotes:
					input.varianceNotes !== undefined
						? input.varianceNotes.trim() || null
						: existing.varianceNotes,
				notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
			})
			.where(eq(zReadings.id, input.id))

		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "update",
			activity: `Updated notes for Z reading ${existing.reportNo}`,
			note: input.varianceNotes ?? input.notes,
		})

		return this.get(input.id, actorId)
	}

	async print(input: ZReadingPrintInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "read")
		await this.db.update(zReadings).set({ printedAt: new Date() }).where(eq(zReadings.id, input.id))
		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "export",
			activity: `Printed Z reading ${existing.reportNo}`,
		})
		return this.get(input.id, actorId)
	}

	async export(input: ZReadingExportInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "read")
		await this.db
			.update(zReadings)
			.set({ exportedAt: new Date() })
			.where(eq(zReadings.id, input.id))
		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "export",
			activity: `Exported Z reading ${existing.reportNo}`,
		})
		return this.get(input.id, actorId)
	}

	async correct(input: ZReadingCorrectInput, actorId: string): Promise<ZReadingOutput> {
		const existing = await this.getReadingRow(input.id)
		await this.ownReading(actorId, existing.terminalId, "write")
		const ownerApprovalEnabled = process.env.Z_READING_ALLOW_CORRECTION === "true"

		if (!input.approvedByProductOwner || !ownerApprovalEnabled) {
			// Always record the attempt before blocking it.
			await this.writeAuditForReading(existing, {
				userId: input.actorById?.trim() || null,
				action: "update",
				activity: `Blocked correction attempt on closed Z reading ${existing.reportNo}`,
				note: input.reason,
			})
			throw new BadRequestException(
				"Z readings are locked after close. Corrections require product-owner approval and an enabled correction flow."
			)
		}

		// Approved correction path: void the reading and release the locked records.
		await this.db.transaction(async tx => {
			await tx
				.update(zReadings)
				.set({ closeStatus: "voided", status: "voided" })
				.where(eq(zReadings.id, input.id))
			await tx
				.update(salesInvoices)
				.set({ zReadingId: null, lockedAt: null })
				.where(eq(salesInvoices.zReadingId, input.id))
			await tx
				.update(xReadings)
				.set({ zReadingId: null, lockedAt: null })
				.where(eq(xReadings.zReadingId, input.id))
		})

		await this.writeAuditForReading(existing, {
			userId: input.actorById?.trim() || null,
			action: "void",
			activity: `Product-owner approved correction voided Z reading ${existing.reportNo} and released locks`,
			note: input.reason,
		})

		return this.get(input.id, actorId)
	}

	private async ownReading(actorId: string, terminalId: number | null, mode: "read" | "write") {
		const actor = await requireReadingActor(actorId, mode)
		await assertTerminalInCompany(actor, terminalId)
	}

	private async collectPeriod(terminalId: number, periodStart: Date, periodEnd: Date) {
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
		const invoiceIds = invoices.map(inv => inv.id)

		const payments = await this.db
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

		return { invoices, invoiceIds, payments, refundRows, returnRows, periodStart, periodEnd }
	}

	private computeTotals(period: Awaited<ReturnType<ZReadingsService["collectPeriod"]>>) {
		const active = period.invoices.filter(inv => inv.status !== "voided")
		const voided = period.invoices.filter(inv => inv.status === "voided")

		const grossSales = active.reduce((sum, inv) => sum + toNumber(inv.grossAmount), 0)
		const discounts = active.reduce((sum, inv) => sum + toNumber(inv.discountAmount), 0)
		const outputVat = active.reduce((sum, inv) => sum + toNumber(inv.outputVatAmount), 0)
		const netSales = active.reduce((sum, inv) => sum + toNumber(inv.netAmount), 0)
		const vatableSales = active.reduce((sum, inv) => sum + toNumber(inv.vatableAmount), 0)
		const vatExemptSales = active.reduce((sum, inv) => sum + toNumber(inv.vatExemptAmount), 0)
		const zeroRatedSales = active.reduce((sum, inv) => sum + toNumber(inv.zeroRatedAmount), 0)
		const voids = voided.reduce((sum, inv) => sum + toNumber(inv.grossAmount), 0)

		const inWindow = (at: Date) =>
			at.getTime() > 0 &&
			at.getTime() >= period.periodStart.getTime() &&
			at.getTime() <= period.periodEnd.getTime()
		const refunds = period.refundRows.reduce(
			(sum, r) => (inWindow(r.refundedAt) ? sum + toNumber(r.amount) : sum),
			0
		)
		const returns = period.returnRows.reduce(
			(sum, r) => (inWindow(r.returnedAt) ? sum + toNumber(r.amount) : sum),
			0
		)
		const tenderBreakdown = buildTenderBreakdown(
			period.payments,
			period.refundRows.map(row => ({
				method: row.method,
				amount: row.amount,
				posted: inWindow(row.refundedAt),
			}))
		)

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

	private assertBalanced(invoices: Array<typeof salesInvoices.$inferSelect>) {
		for (const inv of invoices) {
			if (inv.status === "voided" || inv.status === "cancelled" || inv.status === "draft") continue
			const expectedNet = round2(toNumber(inv.grossAmount) - toNumber(inv.discountAmount))
			if (Math.abs(expectedNet - toNumber(inv.netAmount)) > 0.02) {
				throw new BadRequestException(
					`Transaction ${inv.invoiceNo?.trim() || inv.receiptNo} is unbalanced (gross - discount != net) and blocks the day close.`
				)
			}
		}
	}

	private async assertNoPendingCriticalState(invoiceIds: number[]) {
		if (invoiceIds.length === 0) return

		const pendingVoids = await this.db
			.select({
				reason: voidTransactions.reason,
				reversalJournalEntryId: voidTransactions.reversalJournalEntryId,
			})
			.from(voidTransactions)
			.where(inArray(voidTransactions.salesInvoiceId, invoiceIds))
		if (pendingVoids.some(isPendingVoidForClose)) {
			throw new BadRequestException(
				"A pending void exists for this day; resolve it before closing."
			)
		}

		const refundRows = await this.db
			.select({ reason: refundTransactions.reason, refundedAt: refundTransactions.refundedAt })
			.from(refundTransactions)
			.where(inArray(refundTransactions.salesInvoiceId, invoiceIds))
		if (refundRows.some(isPendingRefundForClose)) {
			throw new BadRequestException(
				"A pending refund exists for this day; resolve it before closing."
			)
		}
	}

	private async assertNoDuplicate(terminalId: number, periodStart: Date, periodEnd: Date) {
		const existing = await this.db
			.select({ id: zReadings.id, reportNo: zReadings.reportNo })
			.from(zReadings)
			.where(
				and(
					eq(zReadings.terminalId, terminalId),
					gte(zReadings.businessDate, periodStart),
					lte(zReadings.businessDate, periodEnd)
				)
			)
			.limit(1)
		if (existing[0]) {
			throw new BadRequestException(
				`A Z reading (${existing[0].reportNo}) already exists for this terminal and business date.`
			)
		}
	}

	private async resolveOpeningCash(terminalId: number, periodStart: Date, periodEnd: Date) {
		const [reading] = await this.db
			.select({ openingCash: xReadings.openingCash })
			.from(xReadings)
			.where(
				and(
					eq(xReadings.terminalId, terminalId),
					gte(xReadings.businessDate, periodStart),
					lte(xReadings.businessDate, periodEnd)
				)
			)
			.orderBy(asc(xReadings.businessDate))
			.limit(1)
		return toNumber(reading?.openingCash)
	}

	private async countTerminalReadings(terminalId: number) {
		const rows = await this.db
			.select({ id: zReadings.id })
			.from(zReadings)
			.where(eq(zReadings.terminalId, terminalId))
		return rows.length
	}

	private async hydrate(rows: ZReadingRow[]): Promise<ZReadingOutput[]> {
		if (rows.length === 0) return []

		const terminalIds = Array.from(new Set(rows.map(row => row.terminalId)))
		const terminalRows = await this.db
			.select({
				id: posTerminals.id,
				terminalCode: posTerminals.terminalCode,
				machineIdentificationNo: posTerminals.machineIdentificationNo,
			})
			.from(posTerminals)
			.where(inArray(posTerminals.id, terminalIds))
		const terminalMap = new Map(terminalRows.map(terminal => [terminal.id, terminal]))

		const branchIds = Array.from(new Set(rows.map(row => row.branchId)))
		const branchRows = await this.db
			.select({ id: branches.id, name: branches.name })
			.from(branches)
			.where(inArray(branches.id, branchIds))
		const branchMap = new Map(branchRows.map(branch => [branch.id, branch.name]))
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
			const tenderBreakdown = Object.entries(row.tenderBreakdown ?? {}).map(([method, amount]) => ({
				method,
				amount: toMoney(amount),
			}))
			const periodStart = row.businessDateStart ?? row.businessDate
			const periodEnd = row.businessDateEnd ?? row.generatedAt
			const adjustmentDocumentRefs = documents
				.filter(
					document =>
						document.terminalId === row.terminalId &&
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
				terminalId: row.terminalId,
				terminalCode: terminalMap.get(row.terminalId)?.terminalCode ?? `T-${row.terminalId}`,
				machineIdentificationNo:
					terminalMap.get(row.terminalId)?.machineIdentificationNo ?? "Not recorded",
				branchId: row.branchId,
				branchName: branchMap.get(row.branchId) ?? `Branch ${row.branchId}`,
				businessDate: toTimestamp(row.businessDate) ?? new Date(0).toISOString(),
				periodStart: toTimestamp(row.businessDateStart),
				periodEnd: toTimestamp(row.businessDateEnd),
				generatedById: row.generatedById,
				generatedAt: toTimestamp(row.generatedAt) ?? new Date(0).toISOString(),
				fromReceiptNo: row.fromReceiptNo,
				toReceiptNo: row.toReceiptNo,
				resetCounter: row.resetCounter,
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
				closingCash: toMoney(row.closingCash),
				varianceNotes: row.varianceNotes,
				notes: row.notes,
				lockedTransactionCount: row.lockedTransactionCount,
				status: row.closeStatus,
				reviewedById: row.reviewedById,
				reviewedAt: toTimestamp(row.reviewedAt),
				filedAt: toTimestamp(row.filedAt),
				printedAt: toTimestamp(row.printedAt),
				exportedAt: toTimestamp(row.exportedAt),
			}
		})
	}

	private async writeAuditForReading(
		row: ZReadingRow,
		input: {
			userId: string | null
			action: "create" | "update" | "export" | "void"
			activity: string
			note?: string
		}
	) {
		const companyId = await this.getTerminalCompanyId(row.terminalId)
		await this.writeAudit({
			companyId,
			branchId: row.branchId,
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
				"Unable to persist Z-reading automation health.",
				error instanceof Error ? error.stack : undefined
			)
		}
	}

	private async writeAudit(input: {
		companyId: string | null
		branchId: number | null
		userId: string | null
		action: "create" | "update" | "export" | "void"
		entityId: string
		activity: string
		note?: string
	}) {
		await this.db.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "z-readings",
			entityName: "z_reading",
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
		const [row] = await this.db.select().from(zReadings).where(eq(zReadings.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Z reading #${id} not found.`)
		return row
	}

	private async getDefaultUserId() {
		const [user] = await this.db.select({ id: users.id }).from(users).limit(1)
		return user?.id ?? null
	}
}

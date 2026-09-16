import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	customers,
	journalBatches,
	looseleafSourceDocuments,
	salesInvoices,
	salesPayments,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"

type PaymentOutput = V1Outputs["payments"]["list"][number]
type ListPaymentsInput = NonNullable<V1Inputs["payments"]["list"]>
type CreatePaymentInput = V1Inputs["payments"]["create"]
type QlegalPaymentInput = V1Inputs["payments"]["recordQlegalPayment"]
type ReversePaymentInput = V1Inputs["payments"]["reverse"]
type UpdateReconciliationInput = V1Inputs["payments"]["updateReconciliation"]

type PaymentRow = typeof salesPayments.$inferSelect
type PaymentStatus = PaymentOutput["status"]
type TenderType = PaymentOutput["tenderType"]

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function paymentCode(id: number) {
	return `PAY-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function normalizeExternalReference(value: string) {
	return value
		.trim()
		.replace(/[^a-zA-Z0-9._-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 160)
}

function buildQlegalSalesInvoiceTransactionNo(externalInvoiceId: string) {
	const normalized = normalizeExternalReference(externalInvoiceId)
	if (!normalized) {
		throw new BadRequestException("QLegal externalInvoiceId must include letters or numbers.")
	}
	return `QLEGAL-SI-${normalized}`
}

function buildQlegalPaymentReferenceNo(externalPaymentId: string) {
	const normalized = normalizeExternalReference(externalPaymentId)
	if (!normalized) {
		throw new BadRequestException("QLegal externalPaymentId must include letters or numbers.")
	}
	return `QLEGAL-PAY-${normalized}`
}

function paymentMethodToTenderType(value: string): TenderType {
	switch (value) {
		case "credit":
			return "on_account"
		case "card":
			return "card"
		case "bank_transfer":
			return "bank_transfer"
		case "ewallet":
			return "ewallet"
		case "check":
			return "check"
		default:
			return "cash"
	}
}

function tenderTypeToPaymentMethod(value: TenderType) {
	if (value === "on_account") return "credit" as const
	if (value === "mixed_tender") return "cash" as const
	return value
}

function encodeMeta(input: {
	tenderType?: TenderType
	amountTendered?: string
	notes?: string
	reconciliationStatus?: "pending" | "reconciled"
}) {
	return JSON.stringify(input)
}

function decodeMeta(value: string | null): {
	tenderType?: TenderType
	amountTendered?: string
	notes?: string
	reconciliationStatus?: "pending" | "reconciled"
} {
	if (!value) return {}
	try {
		const parsed = JSON.parse(value)
		if (typeof parsed !== "object" || parsed === null) return {}
		return parsed as {
			tenderType?: TenderType
			amountTendered?: string
			notes?: string
			reconciliationStatus?: "pending" | "reconciled"
		}
	} catch {
		return {}
	}
}

@Injectable()
export class PaymentsService {
	private readonly db = createDBClient()

	constructor(private readonly canonicalPosting: CanonicalPostingService) {}

	async list(input: ListPaymentsInput, actorId: string): Promise<PaymentOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const invoiceRows = await this.db
			.select({ id: salesInvoices.id })
			.from(salesInvoices)
			.where(eq(salesInvoices.companyId, companyId))
		const invoiceIds = invoiceRows.map(row => row.id)
		if (!invoiceIds.length) return []
		const filters = [
			inArray(salesPayments.salesInvoiceId, invoiceIds),
			input.salesInvoiceId ? eq(salesPayments.salesInvoiceId, input.salesInvoiceId) : undefined,
		].filter(Boolean)
		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(salesPayments)
						.where(and(...filters))
						.orderBy(desc(salesPayments.id))
				: await this.db.select().from(salesPayments).orderBy(desc(salesPayments.id))

		const hydrated = await this.hydrate(rows)
		const search = input.search?.trim().toLowerCase()

		return hydrated.filter(payment => {
			const statusMatches = input.status ? payment.status === input.status : true
			const customerMatches = input.customerId ? payment.customerId === input.customerId : true
			const tenderMatches = input.tenderType ? payment.tenderType === input.tenderType : true
			const reconciliationMatches = input.reconciliationStatus
				? payment.reconciliationStatus === input.reconciliationStatus
				: true
			if (!statusMatches || !customerMatches || !tenderMatches || !reconciliationMatches)
				return false
			if (!search) return true

			return [
				payment.paymentCode,
				payment.saleReference,
				payment.receiptNo,
				payment.customerName ?? "",
				payment.tenderType,
				payment.referenceNo ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number, actorId?: string): Promise<PaymentOutput> {
		const payment = await this.getPaymentRow(id)
		if (actorId) await this.assertInvoiceCompany(payment.salesInvoiceId, actorId)
		const [result] = await this.hydrate([payment])
		if (!result) throw new NotFoundException(`Payment #${id} not found.`)
		return result
	}

	async updateReconciliation(
		input: UpdateReconciliationInput,
		actorId: string
	): Promise<PaymentOutput> {
		const payment = await this.getPaymentRow(input.id)
		await this.assertInvoiceCompany(payment.salesInvoiceId, actorId)
		const metadata = decodeMeta(payment.ewalletProvider)
		await this.db
			.update(salesPayments)
			.set({
				ewalletProvider: encodeMeta({
					...metadata,
					reconciliationStatus: input.reconciliationStatus,
				}),
			})
			.where(eq(salesPayments.id, input.id))
		return this.get(input.id, actorId)
	}

	async create(input: CreatePaymentInput, actorId: string): Promise<PaymentOutput> {
		const invoice = await this.getInvoice(input.salesInvoiceId)
		await this.assertCompany(invoice.companyId, actorId)
		if (["voided", "refunded", "cancelled", "draft"].includes(invoice.status)) {
			throw new BadRequestException(
				"Payment is blocked for voided, refunded, or locked source documents."
			)
		}

		const tenderType = input.tenderType

		const amountTendered = toNumber(input.amountTendered)
		if (amountTendered <= 0.009) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}

		const payableBalance = toNumber(invoice.balanceDue)
		if (payableBalance <= 0.009) {
			throw new BadRequestException("The selected invoice is already fully settled.")
		}

		const amountApplied =
			input.amountApplied !== undefined
				? toNumber(input.amountApplied)
				: Math.min(amountTendered, payableBalance)
		if (amountApplied <= 0.009) {
			throw new BadRequestException("Applied amount must be greater than zero.")
		}
		if (amountApplied - payableBalance > 0.009) {
			throw new BadRequestException("Applied amount cannot exceed payable balance.")
		}

		const isCash = tenderType === "cash" || tenderType === "mixed_tender"
		if (!isCash && amountTendered - amountApplied > 0.009) {
			throw new BadRequestException("Only cash payments can be over-tendered.")
		}

		const needsReference = ["card", "bank_transfer", "ewallet", "check"].includes(tenderType)
		if (needsReference && !input.referenceNo?.trim()) {
			throw new BadRequestException("Reference number is required for non-cash payments.")
		}

		const changeAmount = isCash ? Math.max(round2(amountTendered - amountApplied), 0) : 0
		const paymentMethod = tenderTypeToPaymentMethod(tenderType)
		const metadata = encodeMeta({
			tenderType,
			amountTendered: toMoney(amountTendered),
			notes: input.notes,
		})

		const created = await this.db.transaction(async tx => {
			const now = new Date()
			const [payment] = await tx
				.insert(salesPayments)
				.values({
					salesInvoiceId: invoice.id,
					paymentMethod,
					amount: toMoney(amountApplied),
					referenceNo: input.referenceNo?.trim() || null,
					bankName: input.bankName?.trim() || null,
					cardType: tenderType === "card" ? "card" : null,
					ewalletProvider: metadata,
					status: "posted",
					receivedById: input.receivedById?.trim() || null,
					receivedAt: now,
					createdAt: now,
				})
				.returning()
			if (!payment) throw new BadRequestException("Failed to create payment record.")

			await this.applyPaymentToInvoice(tx, {
				invoiceId: invoice.id,
				amountDelta: amountApplied,
			})
			const canonical = await this.createPaymentJournal(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				customerId: invoice.customerId,
				invoiceId: invoice.id,
				paymentId: payment.id,
				amountApplied,
				paymentMethod,
				memo: `Apply ${paymentCode(payment.id)} to ${invoice.invoiceNo ?? invoice.transactionNo}`,
				entryDate: now,
				postedById: payment.receivedById,
			})
			await tx
				.update(salesPayments)
				.set({ canonicalJournalEntryId: canonical.journalEntryId })
				.where(eq(salesPayments.id, payment.id))
			await this.createCashReceiptRecord(tx, {
				invoice,
				paymentId: payment.id,
				amountApplied,
				createdById: payment.receivedById,
				canonicalJournalEntryId: canonical.journalEntryId,
			})
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: payment.receivedById,
				action: "create",
				entityId: String(payment.id),
				activity: `Created payment ${paymentCode(payment.id)} on ${invoice.transactionNo}`,
				note: input.notes,
			})
			return payment
		})

		const result = await this.get(created.id, actorId)
		return {
			...result,
			amountTendered: toMoney(amountTendered),
			amountApplied: toMoney(amountApplied),
			changeAmount: toMoney(changeAmount),
		}
	}

	async recordQlegalPayment(input: QlegalPaymentInput, actorId: string): Promise<PaymentOutput> {
		const salesInvoiceId = await this.resolveQlegalSalesInvoiceId(input)
		const referenceNo =
			input.referenceNo?.trim() || buildQlegalPaymentReferenceNo(input.externalPaymentId)
		const amountApplied = input.amountApplied
			? toNumber(input.amountApplied)
			: toNumber(input.amountTendered)
		const existing = await this.findPostedPaymentByReference(salesInvoiceId, referenceNo)
		if (existing) {
			const existingAmount = toNumber(existing.amount)
			if (Math.abs(existingAmount - amountApplied) > 0.009) {
				throw new ConflictException(
					`QLegal payment ${referenceNo} already exists for ${existingAmount.toFixed(2)}, not ${amountApplied.toFixed(2)}.`
				)
			}
			return this.get(existing.id, actorId)
		}

		return this.create(
			{
				salesInvoiceId,
				tenderType: input.tenderType,
				amountTendered: input.amountTendered,
				amountApplied: input.amountApplied,
				referenceNo,
				bankName: input.bankName,
				notes: input.notes
					? `Imported from QLegal payment ${input.externalPaymentId.trim()}.\n${input.notes.trim()}`
					: `Imported from QLegal payment ${input.externalPaymentId.trim()}.`,
				receivedById: input.receivedById,
			},
			actorId
		)
	}

	async reverse(input: ReversePaymentInput, actorId: string): Promise<PaymentOutput> {
		const original = await this.getPaymentRow(input.id)
		if (original.status === "refund" || toNumber(original.amount) < 0) {
			throw new BadRequestException("Payment is already a refund entry.")
		}

		const invoice = await this.getInvoice(original.salesInvoiceId)
		await this.assertCompany(invoice.companyId, actorId)
		if (
			invoice.status === "voided" ||
			invoice.status === "refunded" ||
			invoice.status === "cancelled"
		) {
			throw new BadRequestException(
				"Cannot refund a payment for a voided/refunded/cancelled document."
			)
		}

		const amount = Math.abs(toNumber(original.amount))
		const metadata = decodeMeta(original.ewalletProvider)

		const created = await this.db.transaction(async tx => {
			const now = new Date()
			const [refund] = await tx
				.insert(salesPayments)
				.values({
					salesInvoiceId: original.salesInvoiceId,
					paymentMethod: original.paymentMethod,
					amount: toMoney(-amount),
					referenceNo: `RF-${input.id}`,
					bankName: original.bankName,
					cardType: original.cardType,
					ewalletProvider: encodeMeta({
						tenderType: metadata.tenderType ?? paymentMethodToTenderType(original.paymentMethod),
						amountTendered: toMoney(-(toNumber(metadata.amountTendered) || amount)),
						notes: input.reason,
					}),
					status: "refund",
					receivedById: input.reversedById?.trim() || null,
					receivedAt: now,
					createdAt: now,
				})
				.returning()
			if (!refund) throw new BadRequestException("Failed to create refund payment record.")

			await this.applyPaymentToInvoice(tx, {
				invoiceId: invoice.id,
				amountDelta: -amount,
			})
			const canonical = await this.createPaymentJournal(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				customerId: invoice.customerId,
				invoiceId: invoice.id,
				paymentId: refund.id,
				amountApplied: -amount,
				paymentMethod: original.paymentMethod,
				memo: `Refund ${paymentCode(input.id)}`,
				entryDate: now,
				postedById: refund.receivedById,
				reversesJournalEntryId: original.canonicalJournalEntryId,
			})
			await tx
				.update(salesPayments)
				.set({
					canonicalJournalEntryId: canonical.journalEntryId,
					reversalJournalEntryId: original.canonicalJournalEntryId,
				})
				.where(eq(salesPayments.id, refund.id))

			const [originalBook] = await tx
				.select({ id: looseleafSourceDocuments.id })
				.from(looseleafSourceDocuments)
				.where(
					and(
						eq(looseleafSourceDocuments.companyId, invoice.companyId),
						eq(looseleafSourceDocuments.journalKind, "cash_receipts"),
						eq(looseleafSourceDocuments.sourceModule, "payments"),
						eq(looseleafSourceDocuments.sourceRecordId, String(original.id))
					)
				)
				.limit(1)
			await this.createCashReceiptRecord(tx, {
				invoice,
				paymentId: refund.id,
				amountApplied: -amount,
				createdById: refund.receivedById,
				canonicalJournalEntryId: canonical.journalEntryId,
				reversalOfId: originalBook?.id ?? null,
			})
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: input.reversedById?.trim() || null,
				action: "void",
				entityId: String(refund.id),
				activity: `Refunded payment ${paymentCode(input.id)} -> ${paymentCode(refund.id)}`,
				note: input.reason,
			})
			return refund
		})

		return this.get(created.id, actorId)
	}

	private async hydrate(rows: PaymentRow[]): Promise<PaymentOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				transactionNo: salesInvoices.transactionNo,
				receiptNo: salesInvoices.receiptNo,
				invoiceNo: salesInvoices.invoiceNo,
				customerId: salesInvoices.customerId,
				balanceDue: salesInvoices.balanceDue,
				status: salesInvoices.status,
				terminalId: salesInvoices.terminalId,
				branchId: salesInvoices.branchId,
			})
			.from(salesInvoices)
			.where(inArray(salesInvoices.id, invoiceIds))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))
		const canonicalEntryIds = rows
			.map(row => row.canonicalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const [batchRows, bookRows] = canonicalEntryIds.length
			? await Promise.all([
					this.db
						.select({
							journalEntryId: journalBatches.journalEntryId,
							batchNo: journalBatches.batchNo,
						})
						.from(journalBatches)
						.where(inArray(journalBatches.journalEntryId, canonicalEntryIds)),
					this.db
						.select({
							id: looseleafSourceDocuments.id,
							canonicalJournalEntryId: looseleafSourceDocuments.canonicalJournalEntryId,
						})
						.from(looseleafSourceDocuments)
						.where(inArray(looseleafSourceDocuments.canonicalJournalEntryId, canonicalEntryIds)),
				])
			: [[], []]
		const batchMap = new Map(
			batchRows
				.filter(row => typeof row.journalEntryId === "number")
				.map(row => [row.journalEntryId as number, row.batchNo])
		)
		const bookMap = new Map<number, number[]>()
		for (const book of bookRows) {
			if (typeof book.canonicalJournalEntryId !== "number") continue
			const ids = bookMap.get(book.canonicalJournalEntryId) ?? []
			ids.push(book.id)
			bookMap.set(book.canonicalJournalEntryId, ids)
		}

		const customerIds = Array.from(
			new Set(
				invoices
					.map(invoice => invoice.customerId)
					.filter((id): id is number => typeof id === "number")
			)
		)
		const customerRows = customerIds.length
			? await this.db
					.select({ id: customers.id, name: customers.name })
					.from(customers)
					.where(inArray(customers.id, customerIds))
			: []
		const customerMap = new Map(customerRows.map(customer => [customer.id, customer]))

		return rows.map(row => {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice)
				throw new NotFoundException(
					`Sales invoice #${row.salesInvoiceId} not found for payment ${row.id}.`
				)
			const meta = decodeMeta(row.ewalletProvider)
			const status: PaymentStatus = row.status ?? (toNumber(row.amount) < 0 ? "refund" : "posted")
			const tenderType =
				meta.tenderType ??
				(paymentMethodToTenderType(row.paymentMethod as string) satisfies TenderType)
			const amountApplied = toNumber(row.amount)
			const amountTendered =
				meta.amountTendered !== undefined
					? toNumber(meta.amountTendered)
					: Math.max(amountApplied, 0)
			const changeAmount = Math.max(round2(amountTendered - Math.max(amountApplied, 0)), 0)
			const reconciliationStatus =
				meta.reconciliationStatus ?? (invoice.status === "paid" ? "reconciled" : "pending")

			return {
				id: row.id,
				paymentCode: paymentCode(row.id),
				salesInvoiceId: row.salesInvoiceId,
				saleReference: invoice.transactionNo,
				receiptNo: invoice.receiptNo,
				invoiceNo: invoice.invoiceNo,
				primaryDocumentNo: invoice.invoiceNo ?? invoice.receiptNo,
				customerId: invoice.customerId,
				customerName: invoice.customerId
					? (customerMap.get(invoice.customerId)?.name ?? null)
					: null,
				tenderType,
				amountTendered: toMoney(amountTendered),
				amountApplied: toMoney(amountApplied),
				changeAmount: toMoney(changeAmount),
				balanceDueAfter: toMoney(invoice.balanceDue),
				referenceNo: row.referenceNo,
				bankName: row.bankName,
				terminalId: invoice.terminalId,
				branchId: invoice.branchId,
				reconciliationStatus,
				status,
				canonicalJournalEntryId: row.canonicalJournalEntryId,
				batchNo: row.canonicalJournalEntryId
					? (batchMap.get(row.canonicalJournalEntryId) ?? null)
					: null,
				bookRecordIds: row.canonicalJournalEntryId
					? (bookMap.get(row.canonicalJournalEntryId) ?? [])
					: [],
				notes: meta.notes ?? null,
				createdAt: toTimestamp(row.receivedAt ?? row.createdAt),
			}
		})
	}

	private async applyPaymentToInvoice(tx: any, input: { invoiceId: number; amountDelta: number }) {
		const [invoice] = await tx
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, input.invoiceId))
			.limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${input.invoiceId} not found.`)

		const amountPaid = Math.max(round2(toNumber(invoice.amountPaid) + input.amountDelta), 0)
		const netAmount = toNumber(invoice.netAmount)
		const balanceDue = Math.max(round2(netAmount - amountPaid), 0)

		let status = invoice.status
		if (!["voided", "refunded", "cancelled"].includes(status)) {
			if (balanceDue <= 0.009) status = "paid"
			else if (amountPaid > 0.009) status = "partially_paid"
			else status = "posted"
		}

		await tx
			.update(salesInvoices)
			.set({
				amountPaid: toMoney(amountPaid),
				balanceDue: toMoney(balanceDue),
				status,
				updatedAt: new Date(),
			})
			.where(eq(salesInvoices.id, input.invoiceId))
	}

	private async createPaymentJournal(
		tx: any,
		input: {
			companyId: string
			branchId: number | null
			customerId: number | null
			invoiceId: number
			paymentId: number
			amountApplied: number
			paymentMethod: string
			memo: string
			entryDate: Date
			postedById: string | null
			reversesJournalEntryId?: number | null
		}
	) {
		if (Math.abs(input.amountApplied) <= 0.009) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}

		const cashAccountCode =
			input.paymentMethod === "cash" || input.paymentMethod === "credit" ? "1010" : "1020"
		const cashAccountId = await this.getPostingAccountId(
			tx,
			input.companyId,
			cashAccountCode,
			"cash/bank settlement"
		)
		const receivableAccountId = await this.getPostingAccountId(
			tx,
			input.companyId,
			"1100",
			"accounts receivable"
		)

		const amount = Math.abs(input.amountApplied)
		const lines =
			input.amountApplied >= 0
				? [
						{ accountId: cashAccountId, debit: amount, credit: 0, memo: "Cash/Bank received" },
						{ accountId: receivableAccountId, debit: 0, credit: amount, memo: "AR settlement" },
					]
				: [
						{ accountId: receivableAccountId, debit: amount, credit: 0, memo: "AR reinstated" },
						{ accountId: cashAccountId, debit: 0, credit: amount, memo: "Cash/Bank reversal" },
					]

		return this.canonicalPosting.postWithinTransaction(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			customerId: input.customerId,
			entryDate: input.entryDate,
			sourceModule: "payments",
			sourceDocumentType: input.amountApplied >= 0 ? "sales_payment" : "sales_payment_refund",
			sourceDocumentId: String(input.paymentId),
			sourceReference: paymentCode(input.paymentId),
			description: input.memo,
			postedById: input.postedById,
			reversesJournalEntryId: input.reversesJournalEntryId ?? null,
			lines: lines.map(line => ({
				primaryAccountId: line.accountId,
				debit: line.debit,
				credit: line.credit,
				memo: line.memo,
			})),
		})
	}

	private async createCashReceiptRecord(
		tx: any,
		input: {
			invoice: typeof salesInvoices.$inferSelect
			paymentId: number
			amountApplied: number
			createdById: string | null
			canonicalJournalEntryId: number
			reversalOfId?: number | null
		}
	) {
		const [customer] = input.invoice.customerId
			? await tx
					.select({ name: customers.name, tin: customers.tin, address: customers.address })
					.from(customers)
					.where(eq(customers.id, input.invoice.customerId))
					.limit(1)
			: []
		const invoiceReference =
			input.invoice.invoiceNo ?? input.invoice.receiptNo ?? input.invoice.transactionNo

		await tx.insert(looseleafSourceDocuments).values({
			companyId: input.invoice.companyId,
			branchId: input.invoice.branchId,
			documentType: "sale",
			journalKind: "cash_receipts",
			documentDate: new Date(),
			partyTin: customer?.tin ?? null,
			partyName: customer?.name ?? "Walk-in Customer",
			partyAddress: customer?.address ?? null,
			invoiceNo: invoiceReference,
			referenceNo: `${invoiceReference} / ${paymentCode(input.paymentId)}`,
			sourceModule: "payments",
			sourceRecordId: String(input.paymentId),
			postingStatus: "posted",
			canonicalJournalEntryId: input.canonicalJournalEntryId,
			reversalOfId: input.reversalOfId ?? null,
			description:
				input.amountApplied >= 0
					? `Cash received for sales invoice ${invoiceReference}`
					: `Reversal of cash receipt for sales invoice ${invoiceReference}`,
			taxTreatment:
				toNumber(input.invoice.vatableAmount) > 0
					? "vatable"
					: toNumber(input.invoice.zeroRatedAmount) > 0
						? "zero_rated"
						: "tax_exempt",
			grossAmount: toMoney(input.amountApplied),
			vatRate: "0.120000",
			createdById: input.createdById,
		})
	}

	private async getPostingAccountId(
		tx: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		const [account] = await tx
			.select({ id: chartOfAccounts.id })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.accountCode, accountCode),
					eq(chartOfAccounts.isActive, true)
				)
			)
			.limit(1)
		if (!account) {
			throw new BadRequestException(
				`Payment posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		return account.id
	}

	private async writeAudit(
		tx: any,
		input: {
			companyId: string
			branchId: number | null
			userId: string | null
			action: "create" | "void"
			entityId: string
			activity: string
			note?: string
		}
	) {
		await tx.insert(auditLogs).values({
			companyId: input.companyId,
			branchId: input.branchId,
			userId: input.userId,
			action: input.action,
			module: "payments",
			entityName: "sales_payment",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}

	private async getInvoice(id: number) {
		const [invoice] = await this.db
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, id))
			.limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice
	}

	private async resolveQlegalSalesInvoiceId(input: QlegalPaymentInput) {
		if (input.salesInvoiceId) {
			await this.getInvoice(input.salesInvoiceId)
			return input.salesInvoiceId
		}
		if (!input.externalInvoiceId?.trim()) {
			throw new BadRequestException("QLegal payment requires salesInvoiceId or externalInvoiceId.")
		}
		const transactionNo = buildQlegalSalesInvoiceTransactionNo(input.externalInvoiceId)
		const [invoice] = await this.db
			.select({ id: salesInvoices.id })
			.from(salesInvoices)
			.where(eq(salesInvoices.transactionNo, transactionNo))
			.limit(1)
		if (!invoice) {
			throw new NotFoundException(`QLegal sales invoice ${transactionNo} not found.`)
		}
		return invoice.id
	}

	private async findPostedPaymentByReference(salesInvoiceId: number, referenceNo: string) {
		const [payment] = await this.db
			.select()
			.from(salesPayments)
			.where(
				and(
					eq(salesPayments.salesInvoiceId, salesInvoiceId),
					eq(salesPayments.referenceNo, referenceNo),
					eq(salesPayments.status, "posted")
				)
			)
			.limit(1)
		return payment ?? null
	}

	private async getPaymentRow(id: number) {
		const [payment] = await this.db
			.select()
			.from(salesPayments)
			.where(eq(salesPayments.id, id))
			.limit(1)
		if (!payment) throw new NotFoundException(`Payment #${id} not found.`)
		return payment
	}

	private async resolveUserCompanyId(actorId: string) {
		const [actor] = await this.db
			.select({ companyId: users.companyId })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return actor.companyId
	}

	private async assertCompany(companyId: string, actorId: string) {
		if (companyId !== (await this.resolveUserCompanyId(actorId)))
			throw new NotFoundException("Payment record not found in this company workspace.")
	}

	private async assertInvoiceCompany(invoiceId: number, actorId: string) {
		const invoice = await this.getInvoice(invoiceId)
		await this.assertCompany(invoice.companyId, actorId)
	}

	private async withTransaction(work: (tx: any) => Promise<void>) {
		await this.db.transaction(async tx => {
			await work(tx)
		})
	}
}

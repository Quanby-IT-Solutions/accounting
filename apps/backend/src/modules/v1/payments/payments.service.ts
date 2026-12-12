import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"

import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import { resolveStoredReceiptType, type StoredReceiptType } from "@repo/contracts/receipt-template"
import { createDBClient } from "@repo/db/client"
import {
	chartOfAccounts,
	customers,
	journalBatches,
	looseleafSourceDocuments,
	receiptTemplates,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
	users,
} from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { ensureInvoicePostingAccount } from "@/modules/v1/sales-invoice-official-receipt/invoice-posting-accounts"

import {
	effectiveInvoiceAmount,
	formatMoneyCents,
	recordedMoneyCents,
	type RecordedInvoiceRefund,
	type RecordedInvoiceReturn,
} from "./effective-invoice-amount"
import { paymentCode } from "./payment-code"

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

const CREDITABLE_WITHHOLDING_ACCOUNT = "1150"

type PaymentMeta = {
	tenderType?: TenderType
	amountTendered?: string
	withholdingApplied?: string
	notes?: string
	reconciliationStatus?: "pending" | "reconciled"
	balanceDueAfter?: string
	receivedDate?: string
	receiptType?: StoredReceiptType
	payerName?: string
	payerTin?: string
	payerAddress?: string
	purpose?: string
	creditAccountId?: number
}

function encodeMeta(input: PaymentMeta) {
	return JSON.stringify(input)
}

function decodeMeta(value: string | null): PaymentMeta {
	if (!value) return {}
	try {
		const parsed = JSON.parse(value)
		if (typeof parsed !== "object" || parsed === null) return {}
		return parsed as PaymentMeta
	} catch {
		return {}
	}
}

/** Missing withholding is zero. A present value must be a nonnegative two-decimal amount. */
function optionalMoneyCents(value: string | number | null | undefined, label: string) {
	if (value === undefined || value === null || (typeof value === "string" && value.trim() === ""))
		return 0n
	const text = typeof value === "number" ? round2(value).toFixed(2) : value.trim()
	const cents = parseInvoiceMoneyCents(text)
	if (cents === null)
		throw new BadRequestException(
			`${label} must be a nonnegative amount with at most two decimal places.`
		)
	return cents
}

function signedMoneyCents(value: number) {
	return recordedMoneyCents(round2(value).toFixed(2))
}

function moneyNumber(cents: bigint) {
	return Number(formatMoneyCents(cents))
}

@Injectable()
export class PaymentsService {
	private readonly db = createDBClient()

	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: ListPaymentsInput, actorId: string): Promise<PaymentOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const invoiceRows = await this.db
			.select({ id: salesInvoices.id })
			.from(salesInvoices)
			.where(eq(salesInvoices.companyId, companyId))
		const invoiceIds = invoiceRows.map(row => row.id)
		const receiptsReady = (await schemaCapability(this.db)).unappliedReceipts
		const companyReceipts = receiptsReady
			? and(sql`company_id = ${companyId}`, isNull(salesPayments.salesInvoiceId))
			: undefined
		const filters = [
			invoiceIds.length
				? companyReceipts
					? or(inArray(salesPayments.salesInvoiceId, invoiceIds), companyReceipts)
					: inArray(salesPayments.salesInvoiceId, invoiceIds)
				: companyReceipts,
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

		const templateTitle = await this.paymentTemplateTitle(companyId)
		const hydrated = await this.hydrate(rows, templateTitle)
		const search = input.search?.trim().toLowerCase()

		return hydrated.filter(payment => {
			const statusMatches = input.status ? payment.status === input.status : true
			const typeMatches = input.receiptType ? payment.receiptType === input.receiptType : true
			const customerMatches = input.customerId ? payment.customerId === input.customerId : true
			const tenderMatches = input.tenderType ? payment.tenderType === input.tenderType : true
			const reconciliationMatches = input.reconciliationStatus
				? payment.reconciliationStatus === input.reconciliationStatus
				: true
			if (
				!statusMatches ||
				!typeMatches ||
				!customerMatches ||
				!tenderMatches ||
				!reconciliationMatches
			)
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
		const receiptCompany = (await schemaCapability(this.db)).unappliedReceipts
			? await this.paymentCompanyId(payment.id)
			: null
		let companyId: string | null = receiptCompany
		if (actorId) {
			if (payment.salesInvoiceId) {
				await this.assertInvoiceCompany(payment.salesInvoiceId, actorId)
				companyId = companyId ?? (await this.invoiceCompanyId(payment.salesInvoiceId))
			} else {
				if (!receiptCompany) throw new NotFoundException(`Payment #${id} not found.`)
				await this.assertCompany(receiptCompany, actorId)
			}
		}
		const templateTitle = companyId ? await this.paymentTemplateTitle(companyId) : null
		const [result] = await this.hydrate([payment], templateTitle)
		if (!result) throw new NotFoundException(`Payment #${id} not found.`)
		return result
	}

	async createAcknowledgement(
		input: V1Inputs["payments"]["acknowledge"],
		actorId: string
	): Promise<PaymentOutput> {
		if (!(await schemaCapability(this.db)).unappliedReceipts) {
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		}
		const companyId = await this.resolveUserCompanyId(actorId)
		await this.assertCompany(companyId, actorId)
		const branchId = getWorkspaceActor(actorId)?.branchId ?? null
		if (!["cash", "card", "bank_transfer", "ewallet", "check"].includes(input.tenderType)) {
			throw new BadRequestException("Choose cash, card, transfer, e-wallet, or check.")
		}
		const amount = round2(toNumber(input.amount))
		if (amount <= 0.009) throw new BadRequestException("Amount must be greater than zero.")
		const needsReference = input.tenderType !== "cash"
		if (needsReference && !input.referenceNo?.trim()) {
			throw new BadRequestException("Reference number is required for non-cash receipts.")
		}
		if (needsReference && !input.bankName?.trim()) {
			throw new BadRequestException("A bank or payment provider is required for non-cash receipts.")
		}
		const receivedAt = parsePhilippineBusinessDate(input.receivedDate)
		if (!receivedAt) throw new BadRequestException("Enter the actual date the money was received.")
		const created = await this.db.transaction(async tx => {
			const [account] = await tx
				.select()
				.from(chartOfAccounts)
				.where(eq(chartOfAccounts.id, input.creditAccountId))
				.limit(1)
			if (
				!account ||
				account.companyId !== companyId ||
				account.isActive === false ||
				account.isPostingAccount === false ||
				account.status === "archived" ||
				!["liability", "equity"].includes(account.accountType)
			) {
				throw new BadRequestException(
					"Choose an active liability or equity posting account for this receipt."
				)
			}
			if (input.customerId) {
				const [customer] = await tx
					.select({ id: customers.id })
					.from(customers)
					.where(and(eq(customers.id, input.customerId), eq(customers.companyId, companyId)))
					.limit(1)
				if (!customer) throw new BadRequestException("Customer does not belong to this company.")
			}
			const cashAccountId = await this.getPostingAccountId(
				tx,
				companyId,
				input.tenderType === "cash" ? "1010" : "1020",
				"cash/bank settlement"
			)
			const now = new Date()
			const [payment] = await tx
				.insert(salesPayments)
				.values({
					salesInvoiceId: null,
					paymentMethod: tenderTypeToPaymentMethod(input.tenderType),
					amount: toMoney(amount),
					referenceNo: input.referenceNo?.trim() || null,
					bankName: input.bankName?.trim() || null,
					ewalletProvider: encodeMeta({
						tenderType: input.tenderType,
						amountTendered: toMoney(amount),
						receiptType: "acknowledgement_receipt",
						payerName: input.payerName.trim(),
						payerTin: input.payerTin?.trim() || undefined,
						payerAddress: input.payerAddress?.trim() || undefined,
						purpose: input.description.trim(),
						creditAccountId: account.id,
						notes: input.description.trim(),
						receivedDate: input.receivedDate,
					}),
					status: "posted",
					receivedById: input.receivedById?.trim() || actorId,
					receivedAt,
					createdAt: now,
				})
				.returning()
			if (!payment) throw new BadRequestException("Failed to record the acknowledgement receipt.")
			await tx.execute(sql`
				UPDATE sales_payments SET company_id = ${companyId} WHERE id = ${payment.id}
			`)
			const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
				companyId,
				branchId,
				customerId: input.customerId ?? null,
				entryDate: receivedAt,
				sourceModule: "acknowledgements",
				sourceDocumentType: "acknowledgement_receipt",
				sourceDocumentId: String(payment.id),
				sourceReference: paymentCode(payment.id, payment.receivedAt),
				description: input.description.trim(),
				postedById: payment.receivedById,
				lines: [
					{
						primaryAccountId: cashAccountId,
						debit: amount,
						credit: 0,
						memo: "Cash/Bank received",
					},
					{
						primaryAccountId: account.id,
						debit: 0,
						credit: amount,
						memo: input.description.trim(),
					},
				],
			})
			await tx
				.update(salesPayments)
				.set({ canonicalJournalEntryId: canonical.journalEntryId })
				.where(eq(salesPayments.id, payment.id))
			await tx.insert(looseleafSourceDocuments).values({
				companyId,
				branchId,
				documentType: "sale",
				journalKind: "cash_receipts",
				documentDate: receivedAt,
				partyName: input.payerName.trim(),
				partyTin: input.payerTin?.trim() || null,
				partyAddress: input.payerAddress?.trim() || null,
				referenceNo: paymentCode(payment.id, receivedAt),
				sourceModule: "payments",
				sourceRecordId: String(payment.id),
				postingStatus: "posted",
				canonicalJournalEntryId: canonical.journalEntryId,
				description: input.description.trim(),
				taxTreatment: "tax_exempt",
				grossAmount: toMoney(amount),
				vatRate: "0.000000",
				createdById: actorId,
			})
			await this.writeAudit(tx, {
				companyId,
				branchId,
				terminalId: null,
				userId: payment.receivedById,
				action: "create",
				entityId: String(payment.id),
				reference: paymentCode(payment.id, payment.receivedAt),
				activity: `Recorded acknowledgement receipt ${paymentCode(payment.id, payment.receivedAt)}`,
				note: input.description.trim(),
			})
			return { ...payment, canonicalJournalEntryId: canonical.journalEntryId }
		})
		return this.get(created.id, actorId)
	}

	private async paymentTemplateTitle(companyId: string) {
		const [template] = await this.db
			.select({ documentTitle: receiptTemplates.documentTitle })
			.from(receiptTemplates)
			.where(
				and(
					eq(receiptTemplates.companyId, companyId),
					eq(receiptTemplates.templateType, "payment_receipt")
				)
			)
			.limit(1)
		return template?.documentTitle ?? null
	}

	private async invoiceCompanyId(invoiceId: number) {
		const invoice = await this.getInvoice(invoiceId)
		return invoice.companyId
	}

	private async paymentCompanyId(paymentId: number) {
		const result = await this.db.execute(sql`
			SELECT company_id AS "companyId" FROM sales_payments WHERE id = ${paymentId} LIMIT 1
		`)
		const rows = Array.isArray(result)
			? (result as { companyId?: string | null }[])
			: ((result as { rows?: { companyId?: string | null }[] }).rows ?? [])
		return rows[0]?.companyId ?? null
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
		const created = await this.db.transaction(tx =>
			this.createWithinTransaction(tx, input, actorId, {
				idempotentReference: Boolean(input.referenceNo?.trim()),
			})
		)
		return this.get(created.id, actorId)
	}

	/** Shares the invoice lock, collection, journal, and book writes with the caller. */
	async createWithinTransaction(
		tx: any,
		input: CreatePaymentInput,
		actorId?: string,
		options: { idempotentReference?: boolean } = {}
	): Promise<PaymentRow> {
		const invoice = await this.getInvoice(input.salesInvoiceId, tx, true)
		if (actorId) await this.assertCompany(invoice.companyId, actorId, tx)
		if (
			invoice.recordOrigin === "historical" &&
			(!invoice.historicalFactsConfirmed || !invoice.historicalReceivableConfirmed)
		)
			throw new BadRequestException(
				"Review historical invoice and outstanding-receivable facts before recording a collection."
			)
		if (invoice.recordOrigin === "historical" && input.receivedDate === undefined)
			throw new BadRequestException(
				"A historical invoice collection requires its actual received date."
			)
		const receivedAt =
			input.receivedDate !== undefined
				? parsePhilippineBusinessDate(input.receivedDate, "Received date")
				: new Date()
		if (
			input.receivedDate !== undefined &&
			invoice.transactionDate &&
			input.receivedDate < philippineDateOnly(new Date(invoice.transactionDate))
		)
			throw new BadRequestException(
				"Received date cannot precede the source invoice date. Record a deposit through its own workflow."
			)
		const tenderType = input.tenderType
		if (tenderType === "on_account") {
			throw new BadRequestException(
				"On-account sales are not a payment. Choose a cash or bank collection method."
			)
		}
		if (tenderType === "mixed_tender") {
			throw new BadRequestException(
				"Record each tender component as a separate payment so cash and bank are posted accurately."
			)
		}
		const amountTendered = round2(toNumber(input.amountTendered))
		const withholdingApplied = optionalMoneyCents(input.withholdingApplied, "Withholding applied")
		if (amountTendered <= 0.009 && withholdingApplied === 0n) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}
		const referenceNo = input.referenceNo?.trim()
		if (invoice.recordOrigin === "historical" && !referenceNo)
			throw new BadRequestException(
				"An original receipt or source reference is required for a historical collection."
			)
		if (
			input.receivedDate !== undefined &&
			input.receivedDate < philippineDateOnly(new Date()) &&
			!referenceNo
		)
			throw new BadRequestException(
				"An original receipt or source reference is required for a past received date."
			)
		if (options.idempotentReference && referenceNo) {
			const existing = await this.findPostedPaymentByReference(invoice.id, referenceNo, tx)
			if (existing) {
				const expectedApplied =
					input.amountApplied !== undefined
						? round2(toNumber(input.amountApplied))
						: toNumber(existing.amount)
				const recordedTendered = round2(
					toNumber(decodeMeta(existing.ewalletProvider).amountTendered ?? existing.amount)
				)
				const recordedWithholding = optionalMoneyCents(
					decodeMeta(existing.ewalletProvider).withholdingApplied,
					"Stored withholding"
				)
				if (
					Math.abs(toNumber(existing.amount) - expectedApplied) > 0.009 ||
					recordedWithholding !== withholdingApplied ||
					Math.abs(recordedTendered - amountTendered) > 0.009 ||
					existing.paymentMethod !== tenderTypeToPaymentMethod(input.tenderType) ||
					(input.receivedDate !== undefined &&
						philippineDateOnly(existing.receivedAt) !== input.receivedDate)
				) {
					throw new ConflictException(
						`Payment reference ${referenceNo} already exists with different payment details.`
					)
				}
				return existing
			}
		}
		if (["voided", "refunded", "cancelled", "draft"].includes(invoice.status)) {
			throw new BadRequestException(
				"Payment is blocked for voided, refunded, or locked source documents."
			)
		}

		const invoiceWithholding = optionalMoneyCents(invoice.withholdingTax, "Invoice withholding")
		const settledWithholding = await this.settledWithholdingCents(tx, invoice)
		if (withholdingApplied > invoiceWithholding - settledWithholding) {
			throw new BadRequestException(
				"Withholding applied cannot exceed the unsettled withholding on this invoice."
			)
		}

		const effectiveAmount = await this.getEffectiveInvoiceAmount(tx, invoice)
		const payableBalance = Math.max(round2(effectiveAmount - toNumber(invoice.amountPaid)), 0)
		if (payableBalance <= 0.009) {
			throw new BadRequestException("The selected invoice is already fully settled.")
		}

		const withholdingNumber = moneyNumber(withholdingApplied)
		const amountApplied =
			input.amountApplied !== undefined
				? round2(toNumber(input.amountApplied))
				: Math.min(amountTendered, Math.max(round2(payableBalance - withholdingNumber), 0))
		if (amountApplied <= 0.009 && withholdingApplied === 0n) {
			throw new BadRequestException("Applied amount must be greater than zero.")
		}
		if (amountApplied < -0.009) {
			throw new BadRequestException("Applied amount must be greater than zero.")
		}
		const cashCents = optionalMoneyCents(toMoney(amountApplied), "Applied amount")
		const payableCents = optionalMoneyCents(toMoney(payableBalance), "Payable balance")
		if (cashCents + withholdingApplied > payableCents) {
			throw new BadRequestException("Applied amount cannot exceed payable balance.")
		}

		if (cashCents > optionalMoneyCents(toMoney(amountTendered), "Amount tendered")) {
			throw new BadRequestException("Applied amount cannot exceed the amount received.")
		}

		const isCash = tenderType === "cash"
		if (!isCash && amountTendered - amountApplied > 0.009) {
			throw new BadRequestException("Only cash payments can be over-tendered.")
		}

		const needsReference = ["card", "bank_transfer", "ewallet", "check"].includes(tenderType)
		if (needsReference && !input.referenceNo?.trim()) {
			throw new BadRequestException("Reference number is required for non-cash payments.")
		}

		const paymentMethod = tenderTypeToPaymentMethod(tenderType)
		const settlementCents = cashCents + withholdingApplied
		if (
			input.receiptType &&
			input.receiptType !== "official_receipt" &&
			input.receiptType !== "collection_receipt"
		) {
			throw new BadRequestException(
				"Invoice payments use an Official Receipt or a Collection Receipt."
			)
		}
		let metadata = encodeMeta({
			tenderType,
			...(input.receiptType ? { receiptType: input.receiptType } : {}),
			amountTendered: toMoney(amountTendered),
			...(withholdingApplied > 0n
				? { withholdingApplied: formatMoneyCents(withholdingApplied) }
				: {}),
			notes: input.notes,
			receivedDate: input.receivedDate,
		})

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
				receivedById: input.receivedById?.trim() || actorId || null,
				receivedAt,
				createdAt: now,
			})
			.returning()
		if (!payment) throw new BadRequestException("Failed to create payment record.")

		const balanceDueAfter = await this.applyPaymentToInvoice(tx, {
			invoiceId: invoice.id,
			amountDelta: moneyNumber(settlementCents),
		})
		metadata = encodeMeta({ ...decodeMeta(metadata), balanceDueAfter })
		const canonical = await this.createPaymentJournal(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			customerId: invoice.customerId,
			invoiceId: invoice.id,
			paymentId: payment.id,
			cashApplied: moneyNumber(cashCents),
			withholdingApplied: moneyNumber(withholdingApplied),
			paymentMethod,
			memo: `Apply ${paymentCode(payment.id, payment.receivedAt)} to ${invoice.invoiceNo ?? invoice.transactionNo}`,
			entryDate: receivedAt,
			postedById: payment.receivedById,
		})
		await tx
			.update(salesPayments)
			.set({ canonicalJournalEntryId: canonical.journalEntryId, ewalletProvider: metadata })
			.where(eq(salesPayments.id, payment.id))
		await this.createCashReceiptRecord(tx, {
			invoice,
			paymentId: payment.id,
			amountApplied,
			createdById: payment.receivedById,
			canonicalJournalEntryId: canonical.journalEntryId,
			entryDate: receivedAt,
		})
		await this.writeAudit(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			userId: payment.receivedById,
			action: "create",
			entityId: String(payment.id),
			reference: invoice.invoiceNo ?? invoice.transactionNo,
			activity: `Created payment ${paymentCode(payment.id, payment.receivedAt)} on ${invoice.transactionNo}`,
			note: input.receivedDate
				? [input.notes, `Source received date: ${input.receivedDate}`].filter(Boolean).join(" · ")
				: input.notes,
		})
		await this.documentArchive.captureInvoice(tx, invoice.id, "payment_recorded", actorId)
		await this.documentArchive.capturePayment(tx, payment.id, "payment_recorded", actorId)
		return {
			...payment,
			canonicalJournalEntryId: canonical.journalEntryId,
			ewalletProvider: metadata,
		}
	}

	async recordQlegalPayment(input: QlegalPaymentInput, actorId: string): Promise<PaymentOutput> {
		const salesInvoiceId = await this.resolveQlegalSalesInvoiceId(input)
		const referenceNo =
			input.referenceNo?.trim() || buildQlegalPaymentReferenceNo(input.externalPaymentId)
		const payment = await this.db.transaction(tx =>
			this.createWithinTransaction(
				tx,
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
				actorId,
				{ idempotentReference: true }
			)
		)
		return this.get(payment.id, actorId)
	}

	async reverse(input: ReversePaymentInput, actorId: string): Promise<PaymentOutput> {
		// Read only the invoice identity here. Balance and reversal checks run under its lock.
		await this.getPaymentRow(input.id)
		const created = await this.db.transaction(tx =>
			this.reverseWithinTransaction(tx, input, actorId)
		)
		return this.get(created.id, actorId)
	}

	/** Reverses one posted receipt inside the caller's transaction. */
	async reverseWithinTransaction(tx: any, input: ReversePaymentInput, actorId: string) {
		const source = await this.getPaymentRow(input.id, tx, true)
		const invoice = await this.getInvoice(source.salesInvoiceId, tx, true)
			await this.assertCompany(invoice.companyId, actorId, tx)
			const original = await this.getPaymentRow(input.id, tx, true)
			const metadata = decodeMeta(original.ewalletProvider)
			const cashCents = optionalMoneyCents(
				toMoney(Math.abs(toNumber(original.amount))),
				"Payment amount"
			)
			const withholdingCents = optionalMoneyCents(
				metadata.withholdingApplied,
				"Withholding applied"
			)
			const settledCents = cashCents + withholdingCents
			if (
				original.status === "refund" ||
				toNumber(original.amount) < -0.009 ||
				settledCents <= 0n
			) {
				throw new BadRequestException("Payment is already a refund entry.")
			}
			const [existingRefund] = await tx
				.select()
				.from(salesPayments)
				.where(
					and(
						eq(salesPayments.salesInvoiceId, original.salesInvoiceId),
						eq(salesPayments.referenceNo, `RF-${original.id}`),
						eq(salesPayments.status, "refund")
					)
				)
				.limit(1)
			if (existingRefund) return existingRefund
			if (original.reversalJournalEntryId) {
				throw new ConflictException(
					"This payment already has a journal reversal. Review its source before retrying."
				)
			}
			if (["voided", "refunded", "cancelled"].includes(invoice.status)) {
				throw new BadRequestException(
					"Cannot refund a payment for a voided/refunded/cancelled document."
				)
			}
			const paidCents = optionalMoneyCents(invoice.amountPaid, "Amount paid")
			if (settledCents > paidCents) {
				throw new BadRequestException(
					"The payment cannot be reversed beyond the invoice's recorded collections."
				)
			}
			const now = new Date()
			const [refund] = await tx
				.insert(salesPayments)
				.values({
					salesInvoiceId: original.salesInvoiceId,
					paymentMethod: original.paymentMethod,
					amount: formatMoneyCents(-cashCents),
					referenceNo: `RF-${input.id}`,
					bankName: original.bankName,
					cardType: original.cardType,
					ewalletProvider: encodeMeta({
						tenderType: metadata.tenderType ?? paymentMethodToTenderType(original.paymentMethod),
						...(metadata.receiptType ? { receiptType: metadata.receiptType } : {}),
						amountTendered: toMoney(-(toNumber(metadata.amountTendered) || moneyNumber(cashCents))),
						...(withholdingCents > 0n
							? { withholdingApplied: formatMoneyCents(withholdingCents) }
							: {}),
						notes: input.reason,
					}),
					status: "refund",
					receivedById: input.reversedById?.trim() || actorId,
					receivedAt: now,
					createdAt: now,
				})
				.returning()
			if (!refund) throw new BadRequestException("Failed to create refund payment record.")

			const balanceDueAfter = await this.applyPaymentToInvoice(tx, {
				invoiceId: invoice.id,
				amountDelta: -moneyNumber(settledCents),
			})
			const canonical = await this.createPaymentJournal(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				customerId: invoice.customerId,
				invoiceId: invoice.id,
				paymentId: refund.id,
				cashApplied: -moneyNumber(cashCents),
				withholdingApplied: -moneyNumber(withholdingCents),
				paymentMethod: original.paymentMethod,
				memo: `Refund ${paymentCode(input.id, original.receivedAt)}`,
				entryDate: now,
				postedById: refund.receivedById,
				reversesJournalEntryId: original.canonicalJournalEntryId,
			})
			await tx
				.update(salesPayments)
				.set({
					canonicalJournalEntryId: canonical.journalEntryId,
					reversalJournalEntryId: original.canonicalJournalEntryId,
					ewalletProvider: encodeMeta({ ...decodeMeta(refund.ewalletProvider), balanceDueAfter }),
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
				amountApplied: -moneyNumber(cashCents),
				createdById: refund.receivedById,
				canonicalJournalEntryId: canonical.journalEntryId,
				reversalOfId: originalBook?.id ?? null,
				entryDate: now,
			})
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: input.reversedById?.trim() || actorId,
				action: "void",
				entityId: String(refund.id),
				activity: `Refunded payment ${paymentCode(input.id, original.receivedAt)} -> ${paymentCode(refund.id, refund.receivedAt)}`,
				note: input.reason,
			})
			await tx
				.update(salesPayments)
				.set({ reversalJournalEntryId: canonical.journalEntryId })
				.where(eq(salesPayments.id, original.id))
			await this.documentArchive.captureInvoice(tx, invoice.id, "payment_reversed", actorId)
			await this.documentArchive.capturePayment(tx, refund.id, "payment_reversed", actorId)
			return refund
	}

	private async hydrate(
		rows: PaymentRow[],
		templateTitle: string | null = null
	): Promise<PaymentOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(
			new Set(
				rows.map(row => row.salesInvoiceId).filter((id): id is number => typeof id === "number")
			)
		)
		const invoices = invoiceIds.length
			? await this.db
					.select({
						id: salesInvoices.id,
						transactionNo: salesInvoices.transactionNo,
						receiptNo: salesInvoices.receiptNo,
						invoiceNo: salesInvoices.invoiceNo,
						customerId: salesInvoices.customerId,
						sourceCustomerName: salesInvoices.sourceCustomerName,
						balanceDue: salesInvoices.balanceDue,
						status: salesInvoices.status,
						terminalId: salesInvoices.terminalId,
						branchId: salesInvoices.branchId,
					})
					.from(salesInvoices)
					.where(inArray(salesInvoices.id, invoiceIds))
			: []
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
			const meta = decodeMeta(row.ewalletProvider)
			const receiptType = resolveStoredReceiptType(
				row.salesInvoiceId ? meta.receiptType : "acknowledgement_receipt",
				templateTitle
			)
			if (!row.salesInvoiceId) {
				const amountApplied = toNumber(row.amount)
				return {
					id: row.id,
					paymentCode: paymentCode(row.id, row.receivedAt),
					salesInvoiceId: null,
					receiptType,
					saleReference: meta.purpose || "Acknowledgement",
					receiptNo: paymentCode(row.id, row.receivedAt),
					invoiceNo: null,
					primaryDocumentNo: "",
					customerId: null,
					customerName: meta.payerName || "Walk-in Customer",
					tenderType:
						meta.tenderType ??
						(paymentMethodToTenderType(row.paymentMethod as string) satisfies TenderType),
					amountTendered: toMoney(
						meta.amountTendered !== undefined ? toNumber(meta.amountTendered) : amountApplied
					),
					amountApplied: toMoney(amountApplied),
					withholdingApplied: "0.00",
					changeAmount: "0.00",
					balanceDueAfter: "0.00",
					referenceNo: row.referenceNo,
					bankName: row.bankName,
					terminalId: null,
					branchId: null,
					reconciliationStatus: meta.reconciliationStatus ?? "pending",
					status: row.status ?? "posted",
					canonicalJournalEntryId: row.canonicalJournalEntryId,
					batchNo: row.canonicalJournalEntryId
						? (batchMap.get(row.canonicalJournalEntryId) ?? null)
						: null,
					bookRecordIds: row.canonicalJournalEntryId
						? (bookMap.get(row.canonicalJournalEntryId) ?? [])
						: [],
					notes: meta.notes ?? meta.purpose ?? null,
					createdAt: toTimestamp(row.receivedAt ?? row.createdAt),
					receivedAt: toTimestamp(row.receivedAt),
				}
			}
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice)
				throw new NotFoundException(
					`Sales invoice #${row.salesInvoiceId} not found for payment ${row.id}.`
				)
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
				paymentCode: paymentCode(row.id, row.receivedAt),
				salesInvoiceId: row.salesInvoiceId,
				receiptType,
				saleReference: invoice.transactionNo,
				receiptNo: invoice.receiptNo,
				invoiceNo: invoice.invoiceNo,
				primaryDocumentNo: invoice.invoiceNo ?? invoice.receiptNo,
				customerId: invoice.customerId,
				customerName:
					invoice.sourceCustomerName ||
					(invoice.customerId ? (customerMap.get(invoice.customerId)?.name ?? null) : null),
				tenderType,
				amountTendered: toMoney(amountTendered),
				amountApplied: toMoney(amountApplied),
				withholdingApplied: formatMoneyCents(
					optionalMoneyCents(meta.withholdingApplied, "Withholding applied")
				),
				changeAmount: toMoney(changeAmount),
				balanceDueAfter:
					typeof meta.balanceDueAfter === "string" && /^\d+\.\d{2}$/.test(meta.balanceDueAfter)
						? meta.balanceDueAfter
						: toMoney(invoice.balanceDue),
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
				receivedAt: toTimestamp(row.receivedAt),
			}
		})
	}

	private async applyPaymentToInvoice(tx: any, input: { invoiceId: number; amountDelta: number }) {
		const invoice = await this.getInvoice(input.invoiceId, tx, true)

		const amountPaid = round2(toNumber(invoice.amountPaid) + input.amountDelta)
		const effectiveAmount = await this.getEffectiveInvoiceAmount(tx, invoice)
		if (amountPaid < -0.009 || (input.amountDelta >= 0 && amountPaid - effectiveAmount > 0.009)) {
			throw new BadRequestException(
				"Payment would exceed the invoice's recorded amount or balance."
			)
		}
		const balanceDue = Math.max(round2(effectiveAmount - amountPaid), 0)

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
			.where(
				and(
					eq(salesInvoices.id, input.invoiceId),
					eq(salesInvoices.companyId, invoice.companyId),
					invoice.branchId === null
						? isNull(salesInvoices.branchId)
						: eq(salesInvoices.branchId, invoice.branchId)
				)
			)
		return toMoney(balanceDue)
	}

	private async getEffectiveInvoiceAmount(tx: any, invoice: typeof salesInvoices.$inferSelect) {
		// The caller holds this invoice's row lock, shared with adjustment posting.
		const scope = and(
			eq(salesInvoices.id, invoice.id),
			eq(salesInvoices.companyId, invoice.companyId),
			invoice.branchId === null
				? isNull(salesInvoices.branchId)
				: eq(salesInvoices.branchId, invoice.branchId)
		)
		const returns: RecordedInvoiceReturn[] = await tx
			.select({
				returnAmount: salesReturns.returnAmount,
				linkedRefundId: salesReturns.linkedRefundId,
				reason: salesReturns.reason,
				returnedAt: salesReturns.returnedAt,
				reversalJournalEntryId: salesReturns.reversalJournalEntryId,
			})
			.from(salesReturns)
			.innerJoin(salesInvoices, eq(salesInvoices.id, salesReturns.salesInvoiceId))
			.where(
				and(
					scope,
					gt(salesReturns.returnedAt, new Date(0)),
					isNotNull(salesReturns.reversalJournalEntryId)
				)
			)
		const refunds: RecordedInvoiceRefund[] = await tx
			.select({
				id: refundTransactions.id,
				refundAmount: refundTransactions.refundAmount,
				reason: refundTransactions.reason,
				refundedAt: refundTransactions.refundedAt,
				reversalJournalEntryId: refundTransactions.reversalJournalEntryId,
			})
			.from(refundTransactions)
			.innerJoin(salesInvoices, eq(salesInvoices.id, refundTransactions.salesInvoiceId))
			.where(
				and(
					scope,
					gt(refundTransactions.refundedAt, new Date(0)),
					isNotNull(refundTransactions.reversalJournalEntryId)
				)
			)
		return Number(
			formatMoneyCents(effectiveInvoiceAmount(invoice.netAmount, returns, refunds).effectiveCents)
		)
	}

	private async settledWithholdingCents(tx: any, invoice: typeof salesInvoices.$inferSelect) {
		const rows: Array<{ ewalletProvider: string | null }> = await tx
			.select({ ewalletProvider: salesPayments.ewalletProvider })
			.from(salesPayments)
			.innerJoin(salesInvoices, eq(salesInvoices.id, salesPayments.salesInvoiceId))
			.where(
				and(
					eq(salesPayments.salesInvoiceId, invoice.id),
					eq(salesInvoices.companyId, invoice.companyId),
					invoice.branchId === null
						? isNull(salesInvoices.branchId)
						: eq(salesInvoices.branchId, invoice.branchId),
					eq(salesPayments.status, "posted"),
					isNull(salesPayments.reversalJournalEntryId)
				)
			)
		return rows.reduce(
			(total, row) =>
				total +
				optionalMoneyCents(
					decodeMeta(row.ewalletProvider).withholdingApplied,
					"Withholding applied"
				),
			0n
		)
	}

	private async createPaymentJournal(
		tx: any,
		input: {
			companyId: string
			branchId: number | null
			customerId: number | null
			invoiceId: number
			paymentId: number
			cashApplied: number
			withholdingApplied: number
			paymentMethod: string
			memo: string
			entryDate: Date
			postedById: string | null
			reversesJournalEntryId?: number | null
		}
	) {
		const cashCents = signedMoneyCents(input.cashApplied)
		const withholdingCents = signedMoneyCents(input.withholdingApplied)
		const totalCents = cashCents + withholdingCents
		if (totalCents === 0n) {
			throw new BadRequestException("Payment amount must be greater than zero.")
		}
		if ((cashCents < 0n && withholdingCents > 0n) || (cashCents > 0n && withholdingCents < 0n)) {
			throw new BadRequestException("Cash and withholding must be recorded in the same direction.")
		}
		const reversal = totalCents < 0n
		const cash = reversal ? -cashCents : cashCents
		const withholding = reversal ? -withholdingCents : withholdingCents
		const total = cash + withholding

		const receivableAccountId = await this.getPostingAccountId(
			tx,
			input.companyId,
			"1100",
			"accounts receivable"
		)
		const cashAccountCode =
			input.paymentMethod === "cash" || input.paymentMethod === "credit" ? "1010" : "1020"
		const cashAccountId =
			cash > 0n
				? await this.getPostingAccountId(
						tx,
						input.companyId,
						cashAccountCode,
						"cash/bank settlement"
					)
				: null
		const withholdingAccountId =
			withholding > 0n
				? await ensureInvoicePostingAccount(
						tx,
						input.companyId,
						CREDITABLE_WITHHOLDING_ACCOUNT,
						"creditable withholding tax"
					)
				: null

		const cashAmount = moneyNumber(cash)
		const withholdingAmount = moneyNumber(withholding)
		const totalAmount = moneyNumber(total)
		const lines = reversal
			? [
					{ accountId: receivableAccountId, debit: totalAmount, credit: 0, memo: "AR reinstated" },
					...(cashAccountId
						? [
								{
									accountId: cashAccountId,
									debit: 0,
									credit: cashAmount,
									memo: "Cash/Bank reversal",
								},
							]
						: []),
					...(withholdingAccountId
						? [
								{
									accountId: withholdingAccountId,
									debit: 0,
									credit: withholdingAmount,
									memo: "Creditable withholding reversal",
								},
							]
						: []),
				]
			: [
					...(cashAccountId
						? [
								{
									accountId: cashAccountId,
									debit: cashAmount,
									credit: 0,
									memo: "Cash/Bank received",
								},
							]
						: []),
					...(withholdingAccountId
						? [
								{
									accountId: withholdingAccountId,
									debit: withholdingAmount,
									credit: 0,
									memo: "Creditable withholding tax",
								},
							]
						: []),
					{ accountId: receivableAccountId, debit: 0, credit: totalAmount, memo: "AR settlement" },
				]

		return this.canonicalPosting.postWithinTransaction(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			customerId: input.customerId,
			entryDate: input.entryDate,
			sourceModule: "payments",
			sourceDocumentType: reversal ? "sales_payment_refund" : "sales_payment",
			sourceDocumentId: String(input.paymentId),
			sourceReference: paymentCode(input.paymentId, input.entryDate),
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
			entryDate: Date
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
			documentDate: input.entryDate,
			partyTin:
				input.invoice.recordOrigin === "historical"
					? input.invoice.sourceCustomerTin
					: (customer?.tin ?? null),
			partyName: input.invoice.sourceCustomerName || customer?.name || "Walk-in Customer",
			partyAddress:
				input.invoice.recordOrigin === "historical"
					? input.invoice.sourceCustomerAddress
					: (customer?.address ?? null),
			invoiceNo: invoiceReference,
			referenceNo: `${invoiceReference} / ${paymentCode(input.paymentId, input.entryDate)}`,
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
			vatRate: (toNumber(input.invoice.vatableAmount) > 0
				? toNumber(input.invoice.outputVatAmount) / toNumber(input.invoice.vatableAmount)
				: 0
			).toFixed(6),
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
			terminalId?: number | null
			userId: string | null
			action: "create" | "void"
			entityId: string
			activity: string
			note?: string
			reference?: string | null
		}
	) {
		await recordWorkspaceAudit(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId ?? null,
			userId: input.userId,
			action: input.action,
			module: "payments",
			entityName: "sales_payment",
			entityId: input.entityId,
			activity: input.activity,
			reference: input.reference,
			newValues: input.note ? { note: input.note } : null,
		})
	}

	private async getInvoice(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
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

	private async findPostedPaymentByReference(
		salesInvoiceId: number,
		referenceNo: string,
		client: any = this.db
	) {
		const [payment] = await client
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

	private async getPaymentRow(id: number, client: any = this.db, lock = false) {
		const query = client.select().from(salesPayments).where(eq(salesPayments.id, id)).limit(1)
		const [payment] = await (lock ? query.for("update") : query)
		if (!payment) throw new NotFoundException(`Payment #${id} not found.`)
		return payment
	}

	private async resolveUserCompanyId(actorId: string, client: any = this.db) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId) return scoped.companyId
		const [actor] = await client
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

	private async assertCompany(companyId: string, actorId: string, client: any = this.db) {
		if (companyId !== (await this.resolveUserCompanyId(actorId, client)))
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

import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray } from "drizzle-orm"

import {
	type ApproveDiscountInput,
	type CreateDiscountInput,
	type ListDiscountsInput,
	type RejectDiscountInput,
	type ReverseDiscountInput,
	type UpdateDiscountInput,
} from "@repo/contracts/src/modules/v1/discounts/discounts.schema"
import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	chartOfAccounts,
	customers,
	discountConfigurations,
	generalLedgerPostings,
	journalEntries,
	journalEntryLines,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	taxConfigurations,
	users,
} from "@repo/db/schema"

import type { V1Outputs } from "@/config/contract-types"

type DiscountOutput = V1Outputs["discounts"]["list"][number]
type ListDiscountInput = NonNullable<ListDiscountsInput>
type RejectDiscountOutput = V1Outputs["discounts"]["reject"]

type DiscountRow = typeof salesDiscounts.$inferSelect

type DiscountStatus = DiscountOutput["status"]

const APPROVAL_AMOUNT_THRESHOLD = 1000
const APPROVAL_RATE_THRESHOLD = 0.2
const ALLOWED_DISCOUNT_TYPES = new Set(["senior_citizen", "pwd"])
const QUALIFIED_DISCOUNT_TYPES = new Set(["senior_citizen", "pwd"])
const VAT_EXEMPT_DISCOUNT_TYPES = new Set(["senior_citizen", "pwd"])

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

function discountCode(id: number) {
	return `DISC-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function approvalRef(id: number) {
	return `APR-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

@Injectable()
export class DiscountsService {
	private readonly db = createDBClient()

	async list(input: ListDiscountInput): Promise<DiscountOutput[]> {
		const filters = [
			input.discountType ? eq(salesDiscounts.discountType, input.discountType) : undefined,
			input.salesInvoiceId ? eq(salesDiscounts.salesInvoiceId, input.salesInvoiceId) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(salesDiscounts)
		const rows =
			filters.length > 0
				? await query.where(and(...filters)).orderBy(desc(salesDiscounts.id))
				: await query.orderBy(desc(salesDiscounts.id))

		const activeRows = rows.filter(row => ALLOWED_DISCOUNT_TYPES.has(row.discountType))
		const hydrated = await this.hydrate(activeRows)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(discount => {
			const statusMatches = input.status ? discount.status === input.status : true
			const customerMatches = input.customerId ? discount.customerId === input.customerId : true
			if (!statusMatches || !customerMatches) return false
			if (!search) return true

			return [
				discount.discountCode,
				discount.saleReference,
				discount.receiptNo,
				discount.customerName ?? "",
				discount.discountType,
				discount.beneficiaryIdNo ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number): Promise<DiscountOutput> {
		const row = await this.getDiscountRow(id)
		const [result] = await this.hydrate([row])
		if (!result) throw new NotFoundException(`Discount #${id} not found.`)
		return result
	}

	async create(input: CreateDiscountInput): Promise<DiscountOutput> {
		const invoice = await this.getInvoice(input.salesInvoiceId)
		this.validateDiscountType(input.discountType)
		const config = await this.getDiscountConfig(
			invoice.companyId,
			input.discountType,
			input.discountConfigId
		)
		this.validateStatutory(input.discountType, input.beneficiaryIdNo)

		const computed = this.computeRateAndAmount({
			rate: input.rate,
			amount: input.amount,
			defaultRate: config?.rate,
			saleAmount: invoice.grossAmount,
		})

		const requiresApproval = this.requiresApproval(computed.amount, computed.rate, config?.rate)
		const approvedById = requiresApproval
			? null
			: await this.resolveApproverId(
					input.requestedById ?? invoice.cashierId ?? undefined,
					invoice.companyId
				)
		const vatImpactAmount = this.computeVatImpact(
			computed.amount,
			input.discountType,
			config?.isVatExempt
		)

		const [created] = await this.db
			.insert(salesDiscounts)
			.values({
				salesInvoiceId: invoice.id,
				discountConfigId: config?.id ?? null,
				discountType: input.discountType,
				beneficiaryName: input.beneficiaryName?.trim() || null,
				beneficiaryIdNo: input.referenceNo?.trim() || input.beneficiaryIdNo?.trim() || null,
				rate: computed.rate.toFixed(4),
				amount: computed.amount.toFixed(2),
				vatImpactAmount: vatImpactAmount.toFixed(2),
				approvedById,
				createdAt: new Date(),
			})
			.returning()

		if (!created) throw new BadRequestException("Failed to create discount.")

		await this.withTransaction(async tx => {
			if (approvedById) {
				await this.recalculateInvoiceTotals(tx, invoice.id)
				if (["posted", "paid", "partially_paid"].includes(invoice.status)) {
					await this.createDiscountJournalAdjustment(tx, {
						companyId: invoice.companyId,
						invoiceId: invoice.id,
						discountAmount: computed.amount,
						vatImpactAmount,
						discountConfigId: created.discountConfigId,
						memo: `Apply ${discountCode(created.id)}`,
					})
				}
			}

			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: approvedById,
				action: "create",
				entityId: String(created.id),
				activity: approvedById
					? `Created and applied ${discountCode(created.id)}`
					: `Created ${discountCode(created.id)} for approval`,
				note: input.notes,
			})
		})

		return this.get(created.id)
	}

	async update(input: UpdateDiscountInput): Promise<DiscountOutput> {
		const discount = await this.getDiscountRow(input.id)
		if (discount.approvedById) {
			throw new BadRequestException("Applied discounts are locked from direct edit.")
		}

		const invoice = await this.getInvoice(discount.salesInvoiceId)
		if (invoice.status !== "draft") {
			throw new BadRequestException("Posted discounts are locked from direct edit.")
		}

		this.validateStatutory(
			discount.discountType,
			input.beneficiaryIdNo ?? discount.beneficiaryIdNo ?? undefined
		)

		const computed = this.computeRateAndAmount({
			rate: input.rate ?? String(discount.rate),
			amount: input.amount ?? String(discount.amount),
			defaultRate: undefined,
			saleAmount: invoice.grossAmount,
		})

		const [updated] = await this.db
			.update(salesDiscounts)
			.set({
				rate: computed.rate.toFixed(4),
				amount: computed.amount.toFixed(2),
				vatImpactAmount: this.computeVatImpact(computed.amount, discount.discountType).toFixed(2),
				beneficiaryName: input.beneficiaryName?.trim() || discount.beneficiaryName,
				beneficiaryIdNo:
					input.referenceNo?.trim() || input.beneficiaryIdNo?.trim() || discount.beneficiaryIdNo,
			})
			.where(eq(salesDiscounts.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Discount #${input.id} not found.`)

		await this.withTransaction(async tx => {
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: invoice.cashierId,
				action: "update",
				entityId: String(input.id),
				activity: `Updated ${discountCode(input.id)}`,
				note: input.notes,
			})
		})

		return this.get(input.id)
	}

	async approve(input: ApproveDiscountInput): Promise<DiscountOutput> {
		const discount = await this.getDiscountRow(input.id)
		if (discount.approvedById) {
			throw new BadRequestException("Discount is already approved/applied.")
		}

		const invoice = await this.getInvoice(discount.salesInvoiceId)
		const approverId = await this.resolveApproverId(input.approvedById, invoice.companyId)

		await this.withTransaction(async tx => {
			await tx
				.update(salesDiscounts)
				.set({ approvedById: approverId })
				.where(eq(salesDiscounts.id, input.id))

			await this.recalculateInvoiceTotals(tx, invoice.id)

			if (["posted", "paid", "partially_paid"].includes(invoice.status)) {
				await this.createDiscountJournalAdjustment(tx, {
					companyId: invoice.companyId,
					invoiceId: invoice.id,
					discountAmount: toNumber(discount.amount),
					vatImpactAmount: toNumber(discount.vatImpactAmount),
					discountConfigId: discount.discountConfigId,
					memo: input.approvalReference?.trim() || `Approve ${discountCode(input.id)}`,
				})
			}

			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: approverId,
				action: "post",
				entityId: String(input.id),
				activity: `Approved ${discountCode(input.id)} (${input.approvalReference?.trim() || approvalRef(input.id)})`,
				note: input.notes,
			})
		})

		return this.get(input.id)
	}

	async reject(input: RejectDiscountInput): Promise<RejectDiscountOutput> {
		const discount = await this.getDiscountRow(input.id)
		if (discount.approvedById) {
			throw new BadRequestException("Only pending discounts can be rejected.")
		}

		const invoice = await this.getInvoice(discount.salesInvoiceId)
		const rejectedBy = await this.resolveApproverId(input.rejectedById, invoice.companyId)

		await this.withTransaction(async tx => {
			await tx.delete(salesDiscounts).where(eq(salesDiscounts.id, input.id))
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: rejectedBy,
				action: "update",
				entityId: String(input.id),
				activity: `Rejected ${discountCode(input.id)}`,
				note: input.reason,
			})
		})

		return { ok: true, id: input.id }
	}

	async reverse(input: ReverseDiscountInput): Promise<DiscountOutput> {
		const original = await this.getDiscountRow(input.id)
		if (!original.approvedById || toNumber(original.amount) <= 0) {
			throw new BadRequestException("Only applied discounts can be reversed.")
		}

		const invoice = await this.getInvoice(original.salesInvoiceId)
		const reversedBy = await this.resolveApproverId(input.reversedById, invoice.companyId)

		const [reversal] = await this.db
			.insert(salesDiscounts)
			.values({
				salesInvoiceId: original.salesInvoiceId,
				discountConfigId: original.discountConfigId,
				discountType: original.discountType,
				beneficiaryName: original.beneficiaryName,
				beneficiaryIdNo: original.beneficiaryIdNo,
				rate: (-Math.abs(toNumber(original.rate))).toFixed(4),
				amount: (-Math.abs(toNumber(original.amount))).toFixed(2),
				vatImpactAmount: (-Math.abs(toNumber(original.vatImpactAmount))).toFixed(2),
				approvedById: reversedBy,
				createdAt: new Date(),
			})
			.returning()

		if (!reversal) throw new BadRequestException("Failed to create reversal discount.")

		await this.withTransaction(async tx => {
			await this.recalculateInvoiceTotals(tx, invoice.id)
			if (["posted", "paid", "partially_paid"].includes(invoice.status)) {
				await this.createDiscountJournalAdjustment(tx, {
					companyId: invoice.companyId,
					invoiceId: invoice.id,
					discountAmount: toNumber(reversal.amount),
					vatImpactAmount: toNumber(reversal.vatImpactAmount),
					discountConfigId: reversal.discountConfigId,
					memo: `Reverse ${discountCode(input.id)}`,
				})
			}

			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: reversedBy,
				action: "void",
				entityId: String(reversal.id),
				activity: `Reversed ${discountCode(input.id)} -> ${discountCode(reversal.id)}`,
				note: input.reason,
			})
		})

		return this.get(reversal.id)
	}

	private async hydrate(rows: DiscountRow[]): Promise<DiscountOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				transactionNo: salesInvoices.transactionNo,
				receiptNo: salesInvoices.receiptNo,
				customerId: salesInvoices.customerId,
				status: salesInvoices.status,
			})
			.from(salesInvoices)
			.where(inArray(salesInvoices.id, invoiceIds))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

		const customerIds = Array.from(
			new Set(
				invoices.map(row => row.customerId).filter((id): id is number => typeof id === "number")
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
			if (!invoice) {
				throw new NotFoundException(
					`Sales invoice #${row.salesInvoiceId} not found for discount ${row.id}.`
				)
			}
			const status = this.computeStatus(row)
			const discountType = row.discountType as DiscountOutput["discountType"]
			return {
				id: row.id,
				discountCode: discountCode(row.id),
				salesInvoiceId: row.salesInvoiceId,
				saleReference: invoice.transactionNo,
				receiptNo: invoice.receiptNo,
				customerId: invoice.customerId,
				customerName: invoice.customerId
					? (customerMap.get(invoice.customerId)?.name ?? null)
					: null,
				discountConfigId: row.discountConfigId,
				discountType,
				statutoryCategory: QUALIFIED_DISCOUNT_TYPES.has(row.discountType) ? discountType : null,
				beneficiaryName: row.beneficiaryName,
				beneficiaryIdNo: row.beneficiaryIdNo,
				referenceNo: row.beneficiaryIdNo,
				rate: String(row.rate),
				amount: String(row.amount),
				vatImpactAmount: String(row.vatImpactAmount),
				status,
				approvalReference: row.approvedById ? approvalRef(row.id) : null,
				approvedById: row.approvedById,
				requiresApproval: !row.approvedById,
				isPostedLocked: invoice.status !== "draft",
				notes: null,
				createdAt: toTimestamp(row.createdAt),
			}
		})
	}

	private computeStatus(row: DiscountRow): DiscountStatus {
		if (toNumber(row.amount) < 0) return "reversed"
		if (!row.approvedById) return "pending_approval"
		return "applied"
	}

	private validateStatutory(discountType: string, beneficiaryIdNo?: string) {
		if (QUALIFIED_DISCOUNT_TYPES.has(discountType) && !beneficiaryIdNo?.trim()) {
			throw new BadRequestException("Qualified discounts require beneficiary ID/reference number.")
		}
	}

	private validateDiscountType(discountType: string) {
		if (!ALLOWED_DISCOUNT_TYPES.has(discountType)) {
			throw new BadRequestException(
				"Only Senior Citizen and PWD discounts are available in this discount module."
			)
		}
	}

	private computeRateAndAmount(params: {
		rate?: string
		amount?: string
		defaultRate?: string | number | null
		saleAmount: string | number
	}) {
		const saleAmount = toNumber(params.saleAmount)
		let rate = params.rate !== undefined ? toNumber(params.rate) : toNumber(params.defaultRate)
		let amount = params.amount !== undefined ? toNumber(params.amount) : 0

		if (params.rate === undefined && params.amount === undefined && rate <= 0) {
			throw new BadRequestException("Either discount rate or amount is required.")
		}

		if (params.amount === undefined) {
			amount = round2(saleAmount * rate)
		} else if (params.rate === undefined && saleAmount > 0) {
			rate = round2(amount / saleAmount)
		}

		if (rate < 0 || amount < 0) {
			throw new BadRequestException("Discount rate and amount cannot be negative.")
		}
		if (amount <= 0) {
			throw new BadRequestException("Discount amount must be greater than zero.")
		}
		if (amount - saleAmount > 0.009) {
			throw new BadRequestException("Discount amount cannot exceed sale amount.")
		}

		return { rate, amount }
	}

	private requiresApproval(amount: number, rate: number, configuredRate?: string | number | null) {
		const baselineRate = toNumber(configuredRate)
		if (amount > APPROVAL_AMOUNT_THRESHOLD) return true
		if (rate > APPROVAL_RATE_THRESHOLD) return true
		if (baselineRate > 0 && rate - baselineRate > 0.0001) return true
		return false
	}

	private computeVatImpact(amount: number, discountType: string, isVatExempt?: boolean) {
		if (VAT_EXEMPT_DISCOUNT_TYPES.has(discountType)) {
			return round2(amount * 0.12)
		}
		if (isVatExempt) {
			return round2(amount * 0.12)
		}
		return 0
	}

	private async recalculateInvoiceTotals(tx: any, invoiceId: number) {
		const [invoice] = await tx
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, invoiceId))
			.limit(1)
		if (!invoice) throw new NotFoundException(`Sales invoice #${invoiceId} not found.`)

		const lines = await tx
			.select({
				grossAmount: salesInvoiceLines.grossAmount,
				discountAmount: salesInvoiceLines.discountAmount,
				netAmount: salesInvoiceLines.netAmount,
				outputVatAmount: salesInvoiceLines.outputVatAmount,
				taxType: taxConfigurations.taxType,
			})
			.from(salesInvoiceLines)
			.leftJoin(taxConfigurations, eq(salesInvoiceLines.taxConfigId, taxConfigurations.id))
			.where(eq(salesInvoiceLines.salesInvoiceId, invoiceId))

		if (lines.length === 0) {
			throw new BadRequestException("Invoice must have at least one line to apply discounts.")
		}

		const approvedDiscountRows: {
			amount: string | number | null
			vatImpactAmount: string | number | null
		}[] = await tx
			.select({ amount: salesDiscounts.amount, vatImpactAmount: salesDiscounts.vatImpactAmount })
			.from(salesDiscounts)
			.where(
				and(
					eq(salesDiscounts.salesInvoiceId, invoiceId),
					eq(salesDiscounts.approvedById, salesDiscounts.approvedById)
				)
			)

		const approvedRows = approvedDiscountRows.filter(row => row.amount !== null)
		const moduleDiscountTotal = approvedRows.reduce((sum, row) => sum + toNumber(row.amount), 0)
		const moduleVatImpactTotal = approvedRows.reduce(
			(sum, row) => sum + toNumber(row.vatImpactAmount),
			0
		)

		let gross = 0
		let lineDiscount = 0
		let netBase = 0
		let outputVatBase = 0
		let vatableBase = 0
		let vatExemptBase = 0
		let zeroRatedBase = 0

		for (const line of lines) {
			const lineNet = toNumber(line.netAmount)
			const lineVat = toNumber(line.outputVatAmount)
			gross += toNumber(line.grossAmount)
			lineDiscount += toNumber(line.discountAmount)
			netBase += lineNet
			outputVatBase += lineVat

			if (line.taxType === "vatable") {
				vatableBase += lineNet - lineVat
			} else if (line.taxType === "zero_rated") {
				zeroRatedBase += lineNet
			} else {
				vatExemptBase += lineNet
			}
		}

		const totalDiscount = Math.max(round2(lineDiscount + moduleDiscountTotal), 0)
		const netAmount = Math.max(round2(netBase - moduleDiscountTotal), 0)
		const vatableAmount = Math.max(round2(vatableBase - moduleVatImpactTotal), 0)
		const outputVatAmount = Math.max(round2(outputVatBase - moduleVatImpactTotal), 0)
		const amountPaid = toNumber(invoice.amountPaid)
		const balanceDue = Math.max(round2(netAmount - amountPaid), 0)

		const nextStatus =
			invoice.status === "draft"
				? "draft"
				: balanceDue <= 0.009
					? "paid"
					: amountPaid > 0.009
						? "partially_paid"
						: "posted"

		await tx
			.update(salesInvoices)
			.set({
				grossAmount: toMoney(gross),
				discountAmount: toMoney(totalDiscount),
				vatableAmount: toMoney(vatableAmount),
				vatExemptAmount: toMoney(vatExemptBase),
				zeroRatedAmount: toMoney(zeroRatedBase),
				outputVatAmount: toMoney(outputVatAmount),
				netAmount: toMoney(netAmount),
				balanceDue: toMoney(balanceDue),
				status: nextStatus,
				updatedAt: new Date(),
			})
			.where(eq(salesInvoices.id, invoiceId))
	}

	private async createDiscountJournalAdjustment(
		tx: any,
		input: {
			companyId: string
			invoiceId: number
			discountAmount: number
			vatImpactAmount: number
			discountConfigId: number | null
			memo: string
		}
	) {
		if (Math.abs(input.discountAmount) <= 0.009 && Math.abs(input.vatImpactAmount) <= 0.009) {
			return
		}

		const [settlementAccount] = await tx
			.select({ id: chartOfAccounts.id })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, input.companyId),
					eq(chartOfAccounts.accountType, "asset"),
					eq(chartOfAccounts.isActive, true)
				)
			)
			.orderBy(chartOfAccounts.id)
			.limit(1)

		if (!settlementAccount) return

		let discountAccountId: number | null = null
		if (input.discountConfigId) {
			const [config] = await tx
				.select({ accountId: discountConfigurations.discountAccountId })
				.from(discountConfigurations)
				.where(eq(discountConfigurations.id, input.discountConfigId))
				.limit(1)
			discountAccountId = config?.accountId ?? null
		}
		if (!discountAccountId) {
			const [fallback] = await tx
				.select({ id: chartOfAccounts.id })
				.from(chartOfAccounts)
				.where(
					and(
						eq(chartOfAccounts.companyId, input.companyId),
						eq(chartOfAccounts.accountType, "contra_income"),
						eq(chartOfAccounts.isActive, true)
					)
				)
				.orderBy(chartOfAccounts.id)
				.limit(1)
			discountAccountId = fallback?.id ?? null
		}
		if (!discountAccountId) return

		const [vatAccount] = await tx
			.select({ id: taxConfigurations.outputVatAccountId })
			.from(taxConfigurations)
			.where(
				and(
					eq(taxConfigurations.companyId, input.companyId),
					eq(taxConfigurations.taxType, "vatable")
				)
			)
			.limit(1)

		const entryNo = await this.generateJournalEntryNo(tx, input.companyId)
		const [entry] = await tx
			.insert(journalEntries)
			.values({
				companyId: input.companyId,
				entryNo,
				entryDate: new Date(),
				sourceModule: "discounts",
				sourceDocumentType: "sales_discount",
				sourceDocumentId: String(input.invoiceId),
				description: input.memo,
				status: "posted",
				postedAt: new Date(),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning({ id: journalEntries.id })
		if (!entry) return

		const lines: Array<{ accountId: number; debit: number; credit: number; memo: string }> = []
		const settlementAmount = Math.abs(input.discountAmount) + Math.abs(input.vatImpactAmount)
		if (input.discountAmount >= 0) {
			lines.push({
				accountId: discountAccountId,
				debit: Math.abs(input.discountAmount),
				credit: 0,
				memo: "Discount",
			})
			if (vatAccount?.id && Math.abs(input.vatImpactAmount) > 0.009) {
				lines.push({
					accountId: vatAccount.id,
					debit: Math.abs(input.vatImpactAmount),
					credit: 0,
					memo: "VAT impact",
				})
			}
			lines.push({
				accountId: settlementAccount.id,
				debit: 0,
				credit: settlementAmount,
				memo: "Sales settlement",
			})
		} else {
			lines.push({
				accountId: settlementAccount.id,
				debit: settlementAmount,
				credit: 0,
				memo: "Sales settlement",
			})
			if (vatAccount?.id && Math.abs(input.vatImpactAmount) > 0.009) {
				lines.push({
					accountId: vatAccount.id,
					debit: 0,
					credit: Math.abs(input.vatImpactAmount),
					memo: "VAT impact reversal",
				})
			}
			lines.push({
				accountId: discountAccountId,
				debit: 0,
				credit: Math.abs(input.discountAmount),
				memo: "Discount reversal",
			})
		}

		let lineNo = 1
		for (const line of lines) {
			const [entryLine] = await tx
				.insert(journalEntryLines)
				.values({
					journalEntryId: entry.id,
					lineNo,
					accountId: line.accountId,
					debit: toMoney(line.debit),
					credit: toMoney(line.credit),
					memo: line.memo,
					createdAt: new Date(),
				})
				.returning({ id: journalEntryLines.id })
			if (!entryLine) continue

			await tx.insert(generalLedgerPostings).values({
				companyId: input.companyId,
				journalEntryLineId: entryLine.id,
				accountId: line.accountId,
				postingDate: new Date(),
				debit: toMoney(line.debit),
				credit: toMoney(line.credit),
				runningBalance: toMoney(line.debit - line.credit),
				createdAt: new Date(),
			})
			lineNo += 1
		}
	}

	private async writeAudit(
		tx: any,
		input: {
			companyId: string
			branchId: number
			userId: string | null
			action: "create" | "update" | "post" | "void"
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
			module: "discounts",
			entityName: "sales_discount",
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}

	private async resolveApproverId(preferredId: string | undefined, companyId: string) {
		if (preferredId?.trim()) {
			const [existing] = await this.db
				.select({ id: users.id })
				.from(users)
				.where(eq(users.id, preferredId))
				.limit(1)
			if (existing) return existing.id
		}

		const [companyUser] = await this.db
			.select({ id: users.id })
			.from(users)
			.where(eq(users.companyId, companyId))
			.limit(1)
		if (companyUser) return companyUser.id

		const [anyUser] = await this.db.select({ id: users.id }).from(users).limit(1)
		if (!anyUser) throw new BadRequestException("No available user found for approval action.")
		return anyUser.id
	}

	private async getDiscountConfig(companyId: string, type: string, explicitId?: number) {
		if (explicitId) {
			const [row] = await this.db
				.select()
				.from(discountConfigurations)
				.where(eq(discountConfigurations.id, explicitId))
				.limit(1)
			if (!row) throw new NotFoundException(`Discount configuration #${explicitId} not found.`)
			return row
		}

		const [row] = await this.db
			.select()
			.from(discountConfigurations)
			.where(
				and(
					eq(discountConfigurations.companyId, companyId),
					eq(
						discountConfigurations.discountType,
						type as typeof discountConfigurations.discountType._.data
					),
					eq(discountConfigurations.isActive, true)
				)
			)
			.limit(1)
		return row ?? null
	}

	private async generateJournalEntryNo(tx: any, companyId: string) {
		const year = new Date().getFullYear()
		const prefix = `JE-${year}-`
		const rows = await tx
			.select({ entryNo: journalEntries.entryNo })
			.from(journalEntries)
			.where(eq(journalEntries.companyId, companyId))

		const max = rows.reduce((currentMax: number, row: { entryNo: string }) => {
			if (!row.entryNo.startsWith(prefix)) return currentMax
			const value = Number(row.entryNo.slice(prefix.length))
			return Number.isFinite(value) && value > currentMax ? value : currentMax
		}, 0)

		return `${prefix}${String(max + 1).padStart(6, "0")}`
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

	private async getDiscountRow(id: number) {
		const [discount] = await this.db
			.select()
			.from(salesDiscounts)
			.where(eq(salesDiscounts.id, id))
			.limit(1)
		if (!discount) throw new NotFoundException(`Discount #${id} not found.`)
		return discount
	}

	private async withTransaction(work: (tx: any) => Promise<void>) {
		await this.db.transaction(async tx => {
			await work(tx)
		})
	}
}

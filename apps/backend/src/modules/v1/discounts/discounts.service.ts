import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"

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
	branches,
	chartOfAccounts,
	customers,
	discountConfigurations,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	salesDiscounts,
	salesInvoiceLines,
	salesInvoices,
	taxConfigurations,
	users,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { buildDiscountPostingLines } from "@/modules/v1/sales-controls/sales-control-posting.rules"

type DiscountOutput = V1Outputs["discounts"]["list"][number]
type ListDiscountInput = NonNullable<ListDiscountsInput>
type RejectDiscountOutput = V1Outputs["discounts"]["reject"]

type DiscountRow = typeof salesDiscounts.$inferSelect
type DiscountWorkspace = { actorId: string; companyId: string; branchId: number | null }

type DiscountStatus = DiscountOutput["status"]

const APPROVAL_AMOUNT_THRESHOLD = 1000
const APPROVAL_RATE_THRESHOLD = 0.2
const ALLOWED_DISCOUNT_TYPES = new Set([
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
])
const QUALIFIED_DISCOUNT_TYPES = new Set([
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
])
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
	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: ListDiscountInput, actorId: string): Promise<DiscountOutput[]> {
		const workspace = await this.resolveWorkspace(actorId)
		const filters = [
			this.invoiceScope(workspace),
			input.discountType ? eq(salesDiscounts.discountType, input.discountType) : undefined,
			input.salesInvoiceId ? eq(salesDiscounts.salesInvoiceId, input.salesInvoiceId) : undefined,
		].filter(Boolean)

		const matches = await this.db
			.select({ discount: salesDiscounts })
			.from(salesDiscounts)
			.innerJoin(salesInvoices, eq(salesInvoices.id, salesDiscounts.salesInvoiceId))
			.where(and(...filters))
			.orderBy(desc(salesDiscounts.id))
		const rows = matches.map(match => match.discount)

		const activeRows = rows.filter(row => ALLOWED_DISCOUNT_TYPES.has(row.discountType))
		const hydrated = await this.hydrate(activeRows, workspace)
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

	async get(id: number, actorId: string): Promise<DiscountOutput> {
		const workspace = await this.resolveWorkspace(actorId)
		const row = await this.getDiscountRow(id, workspace)
		const [result] = await this.hydrate([row], workspace)
		if (!result) throw new NotFoundException(`Discount #${id} not found.`)
		return result
	}

	async create(input: CreateDiscountInput, actorId: string): Promise<DiscountOutput> {
		await this.resolveWorkspace(actorId, true)
		const created = await this.db.transaction(async tx => {
			const workspace = await this.resolveWorkspace(actorId, true, tx)
			const invoice = await this.getInvoice(input.salesInvoiceId, workspace, tx, true)
			this.assertInvoiceMutable(invoice)
			this.validateDiscountType(input.discountType)
			const config = await this.getDiscountConfig(
				invoice.companyId,
				input.discountType,
				input.discountConfigId,
				tx
			)
			this.requireVerifiedInvoiceBenefit(input.discountType)
			this.validateStatutory(input.discountType, input.beneficiaryIdNo)
			const computed = this.computeRateAndAmount({
				rate: input.rate,
				amount: input.amount,
				defaultRate: config?.rate,
				saleAmount: invoice.grossAmount,
			})
			const approvedById = this.requiresApproval(computed.amount, computed.rate, config?.rate)
				? null
				: workspace.actorId
			const vatImpactAmount = this.invoiceVatImpact(
				invoice,
				computed.amount,
				input.discountType,
				config?.isVatExempt
			)
			const [created] = await tx
				.insert(salesDiscounts)
				.values({
					salesInvoiceId: invoice.id,
					discountConfigId: config?.id ?? null,
					discountType: input.discountType,
					beneficiaryName: input.beneficiaryName?.trim() || null,
					beneficiaryIdNo: input.beneficiaryIdNo?.trim() || null,
					beneficiaryEvidence: input.beneficiaryEvidence?.trim() || null,
					discountBasis: input.discountBasis?.trim() || null,
					referenceNo: input.referenceNo?.trim() ?? "",
					notes: input.notes?.trim() || null,
					rate: computed.rate.toFixed(4),
					amount: computed.amount.toFixed(2),
					vatImpactAmount: vatImpactAmount.toFixed(2),
					approvedById,
					createdAt: new Date(),
				})
				.returning()
			if (!created) throw new BadRequestException("Failed to create discount.")
			if (approvedById) {
				await this.recalculateInvoiceTotals(tx, invoice.id, workspace)
				if (["posted", "paid", "partially_paid"].includes(invoice.status))
					await this.createDiscountJournalAdjustment(tx, {
						companyId: invoice.companyId,
						branchId: invoice.branchId,
						customerId: invoice.customerId,
						discountId: created.id,
						invoiceId: invoice.id,
						discountAmount: computed.amount,
						vatImpactAmount,
						postedById: workspace.actorId,
						memo: `Apply ${discountCode(created.id)}`,
					})
			}
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				userId: workspace.actorId,
				action: "create",
				entityId: String(created.id),
				activity: approvedById
					? `Created and applied ${discountCode(created.id)}`
					: `Created ${discountCode(created.id)} for approval`,
				note: input.notes,
				reference: invoice.invoiceNo ?? invoice.receiptNo,
			})
			if (approvedById)
				await this.documentArchive.captureInvoice(
					tx,
					invoice.id,
					"discount_updated",
					workspace.actorId
				)
			return created
		})
		return this.get(created.id, actorId)
	}

	async update(input: UpdateDiscountInput, actorId: string): Promise<DiscountOutput> {
		await this.resolveWorkspace(actorId, true)
		await this.withTransaction(async tx => {
			const workspace = await this.resolveWorkspace(actorId, true, tx)
			const discount = await this.getDiscountRow(input.id, workspace, tx, true)
			if (discount.approvedById)
				throw new BadRequestException("Applied discounts are locked from direct edit.")
			const invoice = await this.getInvoice(discount.salesInvoiceId, workspace, tx, true)
			this.assertInvoiceMutable(invoice)
			if (invoice.status !== "draft")
				throw new BadRequestException("Posted discounts are locked from direct edit.")
			this.requireVerifiedInvoiceBenefit(discount.discountType)
			const beneficiaryIdNo =
				input.beneficiaryIdNo === undefined
					? discount.beneficiaryIdNo
					: input.beneficiaryIdNo.trim() || null
			this.validateStatutory(discount.discountType, beneficiaryIdNo ?? undefined)
			const computed = this.computeRateAndAmount({
				rate: input.rate ?? String(discount.rate),
				amount: input.amount ?? String(discount.amount),
				defaultRate: undefined,
				saleAmount: invoice.grossAmount,
			})
			const [updated] = await tx
				.update(salesDiscounts)
				.set({
					rate: computed.rate.toFixed(4),
					amount: computed.amount.toFixed(2),
					vatImpactAmount: this.invoiceVatImpact(
						invoice,
						computed.amount,
						discount.discountType
					).toFixed(2),
					beneficiaryName:
						input.beneficiaryName === undefined
							? discount.beneficiaryName
							: input.beneficiaryName.trim() || null,
					beneficiaryIdNo,
					beneficiaryEvidence:
						input.beneficiaryEvidence === undefined
							? discount.beneficiaryEvidence
							: input.beneficiaryEvidence.trim() || null,
					discountBasis:
						input.discountBasis === undefined
							? discount.discountBasis
							: input.discountBasis.trim() || null,
					referenceNo:
						input.referenceNo === undefined ? discount.referenceNo : input.referenceNo.trim(),
					notes: input.notes === undefined ? discount.notes : input.notes.trim() || null,
				})
				.where(and(eq(salesDiscounts.id, input.id), eq(salesDiscounts.salesInvoiceId, invoice.id)))
				.returning()
			if (!updated) throw new NotFoundException(`Discount #${input.id} not found.`)
			await this.writeAudit(tx, {
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: workspace.actorId,
				action: "update",
				entityId: String(input.id),
				activity: `Updated ${discountCode(input.id)}`,
				note: input.notes,
			})
		})
		return this.get(input.id, actorId)
	}

	async approve(input: ApproveDiscountInput, actorId: string): Promise<DiscountOutput> {
		const workspace = await this.resolveWorkspace(actorId, true)
		let discount = await this.getDiscountRow(input.id, workspace)
		if (discount.approvedById) {
			throw new BadRequestException("Discount is already approved/applied.")
		}

		let invoice = await this.getInvoice(discount.salesInvoiceId, workspace)
		const approverId = workspace.actorId

		await this.withTransaction(async tx => {
			const workspace = await this.resolveWorkspace(actorId, true, tx)
			const current = await this.getDiscountRow(input.id, workspace, tx, true)
			if (current.approvedById) return
			if (current.salesInvoiceId !== invoice.id)
				throw new BadRequestException("Discount invoice changed. Reload before approval.")
			invoice = await this.getInvoice(current.salesInvoiceId, workspace, tx, true)
			this.assertInvoiceMutable(invoice)
			this.requireVerifiedInvoiceBenefit(current.discountType)
			discount = current
			await tx
				.update(salesDiscounts)
				.set({ approvedById: approverId })
				.where(and(eq(salesDiscounts.id, input.id), eq(salesDiscounts.salesInvoiceId, invoice.id)))

			await this.recalculateInvoiceTotals(tx, invoice.id, workspace)

			if (["posted", "paid", "partially_paid"].includes(invoice.status)) {
				await this.createDiscountJournalAdjustment(tx, {
					companyId: invoice.companyId,
					branchId: invoice.branchId,
					customerId: invoice.customerId,
					discountId: discount.id,
					invoiceId: invoice.id,
					discountAmount: toNumber(discount.amount),
					vatImpactAmount: toNumber(discount.vatImpactAmount),
					postedById: approverId,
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
			await this.documentArchive.captureInvoice(
				tx,
				invoice.id,
				"discount_updated",
				approverId ?? undefined
			)
		})

		return this.get(input.id, actorId)
	}

	async reject(input: RejectDiscountInput, actorId: string): Promise<RejectDiscountOutput> {
		await this.resolveWorkspace(actorId, true)
		const rejectedBy = actorId

		await this.withTransaction(async tx => {
			const workspace = await this.resolveWorkspace(actorId, true, tx)
			const discount = await this.getDiscountRow(input.id, workspace, tx, true)
			if (discount.approvedById)
				throw new BadRequestException("Only pending discounts can be rejected.")
			const invoice = await this.getInvoice(discount.salesInvoiceId, workspace, tx, true)
			await tx
				.delete(salesDiscounts)
				.where(and(eq(salesDiscounts.id, input.id), eq(salesDiscounts.salesInvoiceId, invoice.id)))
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

	async reverse(input: ReverseDiscountInput, actorId: string): Promise<DiscountOutput> {
		const workspace = await this.resolveWorkspace(actorId, true)
		const original = await this.getDiscountRow(input.id, workspace)
		if (!original.approvedById || toNumber(original.amount) <= 0) {
			throw new BadRequestException("Only applied discounts can be reversed.")
		}

		let invoice = await this.getInvoice(original.salesInvoiceId, workspace)
		const reversedBy = workspace.actorId

		const reversal = await this.db.transaction(async tx => {
			const workspace = await this.resolveWorkspace(actorId, true, tx)
			const current = await this.getDiscountRow(input.id, workspace, tx, true)
			const [existing] = await tx
				.select()
				.from(salesDiscounts)
				.where(
					and(
						eq(salesDiscounts.reversalOfId, current.id),
						eq(salesDiscounts.salesInvoiceId, invoice.id)
					)
				)
				.limit(1)
			if (existing) return existing
			if (
				current.salesInvoiceId !== invoice.id ||
				!current.approvedById ||
				toNumber(current.amount) <= 0
			)
				throw new BadRequestException("Only applied discounts can be reversed.")
			invoice = await this.getInvoice(current.salesInvoiceId, workspace, tx, true)
			this.assertInvoiceMutable(invoice)
			if (current.discountConfigId)
				await this.getDiscountConfig(
					workspace.companyId,
					current.discountType,
					current.discountConfigId,
					tx,
					false
				)
			if (current.canonicalJournalEntryId) {
				const [journal] = await tx
					.select({ id: glJournalEntries.id })
					.from(glJournalEntries)
					.where(
						and(
							eq(glJournalEntries.id, current.canonicalJournalEntryId),
							eq(glJournalEntries.companyId, workspace.companyId),
							eq(glJournalEntries.sourceModule, "discounts"),
							eq(glJournalEntries.status, "Posted"),
							eq(glJournalEntries.sourceDocumentId, String(current.id)),
							eq(glJournalEntries.sourceDocumentType, "sales_discount"),
							invoice.branchId === null
								? isNull(glJournalEntries.branchId)
								: eq(glJournalEntries.branchId, invoice.branchId)
						)
					)
					.limit(1)
				if (!journal)
					throw new NotFoundException(
						"The original discount journal was not found in this company."
					)
			}
			const [reversal] = await tx
				.insert(salesDiscounts)
				.values({
					salesInvoiceId: current.salesInvoiceId,
					discountConfigId: current.discountConfigId,
					discountType: current.discountType,
					beneficiaryName: current.beneficiaryName,
					beneficiaryIdNo: current.beneficiaryIdNo,
					referenceNo: current.referenceNo,
					notes: current.notes,
					beneficiaryEvidence: current.beneficiaryEvidence,
					discountBasis: current.discountBasis,
					rate: (-Math.abs(toNumber(current.rate))).toFixed(4),
					amount: (-Math.abs(toNumber(current.amount))).toFixed(2),
					vatImpactAmount: (-Math.abs(toNumber(current.vatImpactAmount))).toFixed(2),
					reversalOfId: current.id,
					approvedById: reversedBy,
					createdAt: new Date(),
				})
				.returning()

			if (!reversal) throw new BadRequestException("Failed to create reversal discount.")

			await this.recalculateInvoiceTotals(tx, invoice.id, workspace)
			if (["posted", "paid", "partially_paid"].includes(invoice.status)) {
				await this.createDiscountJournalAdjustment(tx, {
					companyId: invoice.companyId,
					branchId: invoice.branchId,
					customerId: invoice.customerId,
					discountId: reversal.id,
					invoiceId: invoice.id,
					discountAmount: toNumber(reversal.amount),
					vatImpactAmount: toNumber(reversal.vatImpactAmount),
					postedById: reversedBy,
					reversesJournalEntryId: current.canonicalJournalEntryId,
					reversalOfDiscountId: current.id,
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
			await this.documentArchive.captureInvoice(
				tx,
				invoice.id,
				"discount_reversed",
				reversedBy ?? undefined
			)
			return reversal
		})

		return this.get(reversal.id, actorId)
	}

	private async hydrate(
		rows: DiscountRow[],
		workspace: DiscountWorkspace
	): Promise<DiscountOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select({
				id: salesInvoices.id,
				transactionNo: salesInvoices.transactionNo,
				receiptNo: salesInvoices.receiptNo,
				customerId: salesInvoices.customerId,
				status: salesInvoices.status,
				branchId: salesInvoices.branchId,
				terminalId: salesInvoices.terminalId,
			})
			.from(salesInvoices)
			.where(and(inArray(salesInvoices.id, invoiceIds), this.invoiceScope(workspace)))
		for (const invoice of invoices) await this.assertInvoiceRelations(invoice, workspace)
		for (const row of rows)
			if (row.discountConfigId)
				await this.getDiscountConfig(
					workspace.companyId,
					row.discountType,
					row.discountConfigId,
					this.db,
					false
				)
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
					.where(
						and(inArray(customers.id, customerIds), eq(customers.companyId, workspace.companyId))
					)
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
				beneficiaryEvidence: row.beneficiaryEvidence,
				discountBasis: row.discountBasis,
				referenceNo:
					row.referenceNo === null || row.referenceNo === undefined
						? row.beneficiaryIdNo
						: row.referenceNo || null,
				rate: String(row.rate),
				amount: String(row.amount),
				vatImpactAmount: String(row.vatImpactAmount),
				status,
				approvalReference: row.approvedById ? approvalRef(row.id) : null,
				approvedById: row.approvedById,
				requiresApproval: !row.approvedById,
				isPostedLocked: invoice.status !== "draft",
				notes: row.notes,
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

	private requireVerifiedInvoiceBenefit(discountType: string) {
		if (QUALIFIED_DISCOUNT_TYPES.has(discountType))
			throw new BadRequestException(
				"Use Sales Invoice to apply a verified per-item statutory benefit after reviewing eligible items and beneficiary documents. Blanket statutory adjustments cannot be created, edited or approved here."
			)
	}

	private validateDiscountType(discountType: string) {
		if (!ALLOWED_DISCOUNT_TYPES.has(discountType)) {
			throw new BadRequestException(
				"Only configured statutory Senior Citizen, PWD, National Athlete/Coach, and Solo Parent discounts are available."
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

	private invoiceVatImpact(
		invoice: { outputVatAmount?: string; sellerVatRegistrationType?: string | null },
		amount: number,
		discountType: string,
		isVatExempt?: boolean
	) {
		if (invoice.sellerVatRegistrationType === "non_vat" || toNumber(invoice.outputVatAmount) <= 0)
			return 0
		return Math.min(
			toNumber(invoice.outputVatAmount),
			this.computeVatImpact(amount, discountType, isVatExempt)
		)
	}

	private async recalculateInvoiceTotals(tx: any, invoiceId: number, workspace: DiscountWorkspace) {
		const invoice = await this.getInvoice(invoiceId, workspace, tx, true)

		const lines = await tx
			.select({
				grossAmount: salesInvoiceLines.grossAmount,
				discountAmount: salesInvoiceLines.discountAmount,
				netAmount: salesInvoiceLines.netAmount,
				outputVatAmount: salesInvoiceLines.outputVatAmount,
				taxConfigId: salesInvoiceLines.taxConfigId,
				linkedTaxConfigId: taxConfigurations.id,
				taxType: sql`coalesce(${salesInvoiceLines.taxType}, ${taxConfigurations.taxType})`,
			})
			.from(salesInvoiceLines)
			.leftJoin(
				taxConfigurations,
				and(
					eq(salesInvoiceLines.taxConfigId, taxConfigurations.id),
					eq(taxConfigurations.companyId, workspace.companyId)
				)
			)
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
			if (
				line.taxConfigId !== null &&
				line.taxConfigId !== undefined &&
				line.linkedTaxConfigId !== line.taxConfigId
			)
				throw new NotFoundException("Invoice tax configuration not found in this company.")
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
			.where(and(eq(salesInvoices.id, invoiceId), this.invoiceScope(workspace)))
	}

	private async createDiscountJournalAdjustment(
		tx: any,
		input: {
			companyId: string
			branchId: number | null
			customerId: number | null
			discountId: number
			invoiceId: number
			discountAmount: number
			vatImpactAmount: number
			postedById: string | null
			reversesJournalEntryId?: number | null
			reversalOfDiscountId?: number | null
			memo: string
		}
	) {
		if (Math.abs(input.discountAmount) <= 0.009 && Math.abs(input.vatImpactAmount) <= 0.009) {
			throw new BadRequestException("Discount posting amount must be greater than zero.")
		}

		const now = new Date()
		const lines = buildDiscountPostingLines({
			amount: input.discountAmount,
			vatImpact: input.vatImpactAmount,
		})
		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			customerId: input.customerId,
			entryDate: now,
			sourceModule: "discounts",
			sourceDocumentType: input.discountAmount >= 0 ? "sales_discount" : "sales_discount_reversal",
			sourceDocumentId: String(input.discountId),
			sourceReference: discountCode(input.discountId),
			description: input.memo,
			postedById: input.postedById,
			reversesJournalEntryId: input.reversesJournalEntryId ?? null,
			lines: await Promise.all(
				lines.map(async line => ({
					primaryAccountId: await this.getPostingAccountId(
						tx,
						input.companyId,
						line.accountCode,
						line.memo
					),
					debit: line.debit,
					credit: line.credit,
					memo: line.memo,
				}))
			),
		})

		await tx
			.update(salesDiscounts)
			.set({ canonicalJournalEntryId: canonical.journalEntryId })
			.where(
				and(
					eq(salesDiscounts.id, input.discountId),
					eq(salesDiscounts.salesInvoiceId, input.invoiceId)
				)
			)

		const [originalBook] = await tx
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, input.companyId),
					eq(looseleafSourceDocuments.journalKind, "sales_book"),
					eq(looseleafSourceDocuments.sourceModule, "sales-invoice"),
					eq(looseleafSourceDocuments.sourceRecordId, String(input.invoiceId))
				)
			)
			.limit(1)
		if (!originalBook) {
			throw new BadRequestException("The official Sales Book record is missing for this invoice.")
		}
		const [reversedDiscountBook] = input.reversalOfDiscountId
			? await tx
					.select({ id: looseleafSourceDocuments.id })
					.from(looseleafSourceDocuments)
					.where(
						and(
							eq(looseleafSourceDocuments.companyId, input.companyId),
							eq(looseleafSourceDocuments.journalKind, "sales_book"),
							eq(looseleafSourceDocuments.sourceModule, "discounts"),
							eq(looseleafSourceDocuments.sourceRecordId, String(input.reversalOfDiscountId))
						)
					)
					.limit(1)
			: []

		await tx.insert(looseleafSourceDocuments).values({
			companyId: input.companyId,
			branchId: input.branchId,
			documentType: "sale",
			journalKind: "sales_book",
			documentDate: now,
			partyTin: originalBook.partyTin,
			partyName: originalBook.partyName,
			partyAddress: originalBook.partyAddress,
			invoiceNo: originalBook.invoiceNo,
			referenceNo: discountCode(input.discountId),
			sourceModule: "discounts",
			sourceRecordId: String(input.discountId),
			postingStatus: "posted",
			canonicalJournalEntryId: canonical.journalEntryId,
			reversalOfId: reversedDiscountBook?.id ?? null,
			description: input.memo,
			taxTreatment: originalBook.taxTreatment,
			grossAmount: toMoney(-input.discountAmount),
			vatRate: originalBook.vatRate,
			createdById: input.postedById,
		})

		return canonical
	}

	private async writeAudit(
		tx: any,
		input: {
			companyId: string
			branchId: number | null
			terminalId?: number | null
			userId: string | null
			action: "create" | "update" | "post" | "void"
			entityId: string
			activity: string
			note?: string
			reference?: string | null
		}
	) {
		await recordWorkspaceAudit(tx, {
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId,
			userId: input.userId,
			action: input.action,
			module: "discounts",
			entityName: "sales_discount",
			entityId: input.entityId,
			activity: input.activity,
			reference: input.reference,
			newValues: input.note ? { note: input.note } : null,
		})
	}

	private async getDiscountConfig(
		companyId: string,
		type: string,
		explicitId?: number,
		executor: any = this.db,
		activeOnly = true
	) {
		if (explicitId) {
			const [row] = await executor
				.select()
				.from(discountConfigurations)
				.where(
					and(
						eq(discountConfigurations.id, explicitId),
						eq(discountConfigurations.companyId, companyId),
						eq(
							discountConfigurations.discountType,
							type as typeof discountConfigurations.discountType._.data
						),
						activeOnly ? eq(discountConfigurations.isActive, true) : undefined
					)
				)
				.limit(1)
			if (!row) throw new NotFoundException("Discount configuration not found in this company.")
			return row
		}

		const [row] = await executor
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
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
			.limit(1)
		if (!account) {
			throw new BadRequestException(
				`Discount posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		return account.id
	}

	private async getInvoice(
		id: number,
		workspace: DiscountWorkspace,
		client: any = this.db,
		lock = false
	) {
		const query = client
			.select()
			.from(salesInvoices)
			.where(and(eq(salesInvoices.id, id), this.invoiceScope(workspace)))
			.limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
		if (!invoice)
			throw new NotFoundException("Sales invoice not found in this company and branch workspace.")
		await this.assertInvoiceRelations(invoice, workspace, client)
		return invoice
	}

	private async getDiscountRow(
		id: number,
		workspace: DiscountWorkspace,
		client: any = this.db,
		lock = false
	): Promise<DiscountRow> {
		const query = client
			.select({ discount: salesDiscounts })
			.from(salesDiscounts)
			.innerJoin(salesInvoices, eq(salesInvoices.id, salesDiscounts.salesInvoiceId))
			.where(and(eq(salesDiscounts.id, id), this.invoiceScope(workspace)))
			.limit(1)
		const [match] = await (lock ? query.for("update") : query)
		if (!match)
			throw new NotFoundException("Discount not found in this company and branch workspace.")
		if (match.discount.discountConfigId)
			await this.getDiscountConfig(
				workspace.companyId,
				match.discount.discountType,
				match.discount.discountConfigId,
				client,
				false
			)
		return match.discount
	}

	private assertInvoiceMutable(invoice: {
		status: string
		statutoryDiscountBreakdown?: Array<{ policyCode?: unknown }> | null
	}) {
		if (
			invoice.statutoryDiscountBreakdown?.some(
				row => typeof row.policyCode === "string" && row.policyCode.length > 0
			)
		)
			throw new BadRequestException(
				"This invoice already contains a verified per-item statutory benefit. Recalculate its draft benefit instead of stacking an invoice-wide discount."
			)
		if (!["draft", "posted", "paid", "partially_paid"].includes(invoice.status))
			throw new BadRequestException("Cancelled or voided invoices cannot be adjusted.")
	}

	private invoiceScope(workspace: DiscountWorkspace) {
		return and(
			eq(salesInvoices.companyId, workspace.companyId),
			workspace.branchId === null ? undefined : eq(salesInvoices.branchId, workspace.branchId)
		)
	}

	private async resolveWorkspace(
		actorId: string,
		write = false,
		client: any = this.db
	): Promise<DiscountWorkspace> {
		const actor = await requireCompanyActor(actorId)
		if (write && !canWriteCompanyAccounting(actor))
			throw new ForbiddenException("This account has read-only company access")
		const query = client
			.select({ branchId: users.branchId, isAdmin: users.isAdmin, role: users.role })
			.from(users)
			.where(
				and(
					eq(users.id, actor.id),
					eq(users.companyId, homeCompanyForWorkspace(actor.id, actor.companyId)),
					eq(users.isSuspended, false),
					isNull(users.lockedAt),
					eq(users.mustChangePassword, false)
				)
			)
			.limit(1)
		const [homeWorkspaceUser] = await (write && client !== this.db ? query.for("share") : query)
		const assignment = workspaceUser(actor.id, homeWorkspaceUser)
		if (
			!assignment ||
			(write && !canWriteCompanyAccounting({ ...assignment, companyId: actor.companyId }))
		)
			throw new ForbiddenException("Company workspace assignment is unavailable")
		await assertActionPageAccess(
			{ ...actor, ...assignment },
			{ routes: ["/accounting/discounts"] },
			{}
		)
		const workspace = {
			actorId: actor.id,
			companyId: actor.companyId,
			branchId: assignment.isAdmin ? null : (assignment.branchId ?? null),
		}
		if (workspace.branchId !== null) {
			const [branch] = await client
				.select({ id: branches.id })
				.from(branches)
				.where(
					and(eq(branches.id, workspace.branchId), eq(branches.companyId, workspace.companyId))
				)
				.limit(1)
			if (!branch) throw new ForbiddenException("Branch workspace assignment is unavailable")
		}
		return workspace
	}

	private async assertInvoiceRelations(
		invoice: { branchId: number | null; terminalId?: number | null; customerId?: number | null },
		workspace: DiscountWorkspace,
		client: any = this.db
	) {
		if (invoice.branchId !== null) {
			const [branch] = await client
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, invoice.branchId), eq(branches.companyId, workspace.companyId)))
				.limit(1)
			if (!branch) throw new NotFoundException("Invoice branch not found in this company.")
		}
		if (invoice.terminalId !== null && invoice.terminalId !== undefined) {
			if (invoice.branchId === null)
				throw new NotFoundException("Invoice terminal has no company branch.")
			const [terminal] = await client
				.select({ id: posTerminals.id })
				.from(posTerminals)
				.where(
					and(
						eq(posTerminals.id, invoice.terminalId),
						invoice.branchId === null ? undefined : eq(posTerminals.branchId, invoice.branchId)
					)
				)
				.limit(1)
			if (!terminal)
				throw new NotFoundException("Invoice terminal not found in this company and branch.")
		}
		if (invoice.customerId !== null && invoice.customerId !== undefined) {
			const [customer] = await client
				.select({ id: customers.id })
				.from(customers)
				.where(
					and(eq(customers.id, invoice.customerId), eq(customers.companyId, workspace.companyId))
				)
				.limit(1)
			if (!customer) throw new NotFoundException("Invoice customer not found in this company.")
		}
	}

	private async withTransaction(work: (tx: any) => Promise<void>) {
		await this.db.transaction(async tx => {
			await work(tx)
		})
	}
}

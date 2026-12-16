import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, desc, eq, inArray, isNull } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	adjustmentDocuments,
	branches,
	chartOfAccounts,
	customers,
	glJournalEntries,
	looseleafSourceDocuments,
	posTerminals,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesReturns,
	users,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { DocumentArchiveService } from "@/modules/document-archive/document-archive.service"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import {
	createPostedAdjustmentDocument,
	readOriginalInvoiceIdentity,
} from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import {
	returnBookTaxTreatment,
	returnJournalClass,
	taxSplitForReturnedLine,
} from "@/modules/v1/adjustment-documents/adjustment-tax-split"
import { resolveOriginalReturnCost } from "@/modules/v1/sales-controls/original-return-cost"
import { buildSalesReturnPostingLines } from "@/modules/v1/sales-controls/sales-control-posting.rules"

import {
	assertSameCreditRequest,
	creditMetadata,
	creditRequestHash,
	encodeCreditMetadata,
	type InvoiceMemoKind,
} from "./invoice-credit-metadata"
import {
	assertCreditMode,
	creditAllocation,
	creditMoney,
	invoiceLineGross,
} from "./invoice-credit-policy"
import { originalVatAccount } from "./original-vat-account"

type SalesReturnOutput = V1Outputs["salesReturns"]["list"][number]
type SalesReturnListInput = NonNullable<V1Inputs["salesReturns"]["list"]>
type SalesReturnRequestInput = V1Inputs["salesReturns"]["request"]
type SalesReturnUpdateInput = V1Inputs["salesReturns"]["update"]
type SalesReturnApproveInput = V1Inputs["salesReturns"]["approve"]
type SalesReturnRejectInput = V1Inputs["salesReturns"]["reject"]
type SalesReturnPostInput = V1Inputs["salesReturns"]["post"]

type SalesReturnRow = typeof salesReturns.$inferSelect
type ApprovalStatus = SalesReturnOutput["approvalStatus"]
type ReturnWorkspace = {
	actor: Awaited<ReturnType<typeof requireCompanyActor>>
	companyId: string
	branchId: number | null
	client: any
}

const REJECTED_PREFIX = "[REJECTED]"

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}

function textOrNull(value: unknown) {
	return typeof value === "string" && value.trim() ? value.trim() : null
}

function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}

function toQuantity(value: string | number | null | undefined) {
	return toNumber(value).toFixed(4)
}

function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : new Date(0).toISOString()
}

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function returnNo(id: number) {
	return `RET-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	if (!isRejectedReason(reason)) return reason
	return reason.replace(/^\[REJECTED\]\s*/i, "").trim()
}

@Injectable()
export class SalesReturnsService {
	private readonly db = createDBClient()
	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: SalesReturnListInput, actorId: string): Promise<SalesReturnOutput[]> {
		const workspace = await this.requireWorkspace(actorId)
		if (input.salesInvoiceId) await this.getInvoice(input.salesInvoiceId, workspace)
		const filters = [
			this.invoiceScope(workspace),
			input.salesInvoiceId ? eq(salesReturns.salesInvoiceId, input.salesInvoiceId) : undefined,
			input.itemCondition ? eq(salesReturns.itemCondition, input.itemCondition) : undefined,
		].filter(Boolean)

		const selected = await this.db
			.select({ row: salesReturns })
			.from(salesReturns)
			.innerJoin(salesInvoices, eq(salesInvoices.id, salesReturns.salesInvoiceId))
			.where(and(...filters))
			.orderBy(desc(salesReturns.id))
		const rows = selected.map(result => result.row)

		const hydrated = await this.hydrate(rows, workspace)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			const approvalMatches = input.approvalStatus
				? row.approvalStatus === input.approvalStatus
				: true
			const postingMatches = input.postingStatus ? row.postingStatus === input.postingStatus : true
			const terminalMatches = input.terminalId ? row.terminalId === input.terminalId : true
			const branchMatches = input.branchId ? row.branchId === input.branchId : true
			if (!approvalMatches || !postingMatches || !terminalMatches || !branchMatches) return false
			if (!search) return true

			return [
				row.returnNo,
				row.originalReceiptNo,
				row.originalSaleReference,
				row.itemName,
				row.customerName ?? "",
				row.returnReason,
				row.creditMemoRef ?? "",
				row.linkedRefundRef ?? "",
			]
				.join(" ")
				.toLowerCase()
				.includes(search)
		})
	}

	async get(id: number, actorId: string): Promise<SalesReturnOutput> {
		return this.getInWorkspace(id, await this.requireWorkspace(actorId))
	}

	private async getInWorkspace(id: number, workspace: ReturnWorkspace): Promise<SalesReturnOutput> {
		const row = await this.getReturnRow(id, workspace)
		const [result] = await this.hydrate([row], workspace)
		if (!result) throw new NotFoundException(`Sales return #${id} not found.`)
		return result
	}

	async request(input: SalesReturnRequestInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		const mode = this.assertCreditRequest(input)
		const id = await this.db.transaction(tx => this.requestWithin(tx, input, mode, actorId))
		return this.get(id, actorId)
	}

	/**
	 * Creates and posts a credit memo in one step, with no separate approval. Every
	 * check, reservation, journal, document number and audit row of the request,
	 * approval and posting still runs, in one transaction: a refused posting leaves
	 * no memo and uses no number. The same request ID returns the same memo.
	 */
	async issue(input: SalesReturnRequestInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		const mode = this.assertCreditRequest(input)
		const id = await this.db.transaction(async tx => {
			const memoId = await this.requestWithin(tx, input, mode, actorId)
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const memo = await this.getReturnRow(memoId, workspace, true)
			if (memo.returnedAt.getTime() > 0) return memoId
			if (isRejectedReason(memo.reason))
				throw new BadRequestException(
					"This credit memo was rejected. Start a new credit memo instead."
				)
			if (memo.originalJournalEntryId === null)
				await this.approveWithin(tx, { id: memoId }, actorId, true)
			await this.postWithin(tx, { id: memoId }, actorId)
			return memoId
		})
		return this.get(id, actorId)
	}

	/**
	 * What a credit memo for this invoice will print, before it exists: the issued
	 * seller and buyer, the original reference, and what the balance is worked out
	 * from. Read-only; posting reads the same facts again.
	 */
	async creditMemoSource(salesInvoiceId: number, actorId: string) {
		const workspace = await this.requireWorkspace(actorId)
		const invoice = await this.getInvoice(salesInvoiceId, workspace)
		this.assertInvoiceCanBeReturned(invoice)
		const [customer] = invoice.customerId
			? await this.db
					.select({ name: customers.name, tin: customers.tin, address: customers.address })
					.from(customers)
					.where(
						and(eq(customers.id, invoice.customerId), eq(customers.companyId, workspace.companyId))
					)
					.limit(1)
			: []
		const identity = await readOriginalInvoiceIdentity(this.db, {
			companyId: workspace.companyId,
			branchId: invoice.branchId,
			originalInvoice: invoice,
			customer: customer ?? null,
		})
		const postedReturns = await this.getPostedReturnTotal(invoice.id, workspace)
		const postedRefunds = await this.getStandaloneRefundTotal(invoice.id, workspace, true)
		return {
			salesInvoiceId: invoice.id,
			originalDocumentNo: identity.documentNo,
			transactionNo: invoice.transactionNo,
			transactionDate: identity.transactionDate,
			seller: {
				registeredName: textOrNull(identity.seller?.registeredName),
				tradeName: textOrNull(identity.seller?.tradeName),
				tin: textOrNull(identity.seller?.tin),
				address: textOrNull(identity.seller?.address),
			},
			customer: {
				name: textOrNull(identity.customer.name),
				tin: textOrNull(identity.customer.tin),
				address: textOrNull(identity.customer.address),
			},
			netAfterCredits: toMoney(toNumber(invoice.netAmount) - postedReturns - postedRefunds),
			amountPaid: toMoney(invoice.amountPaid),
		}
	}

	private assertCreditRequest(input: SalesReturnRequestInput) {
		if (!input.returnReason.trim()) throw new BadRequestException("Return reason is required.")
		const memoKind = input.memoKind ?? "quantity_return"
		const restock =
			input.restock ?? (memoKind === "quantity_return" && input.itemCondition === "good")
		assertCreditMode(memoKind, input.quantityReturned, restock)
		if (creditMoney(input.returnAmount) <= 0n)
			throw new BadRequestException("Return amount must be positive.")
		if (input.outputVatAmount !== undefined && creditMoney(input.outputVatAmount) < 0n)
			throw new BadRequestException("Credit VAT cannot be negative.")
		return { memoKind, restock }
	}

	private async requestWithin(
		tx: any,
		input: SalesReturnRequestInput,
		{ memoKind, restock }: { memoKind: InvoiceMemoKind; restock: boolean },
		actorId: string
	): Promise<number> {
		const workspace = await this.requireWorkspace(actorId, true, tx)
		const invoice = await this.getInvoice(input.salesInvoiceId, workspace, true)
		const requestHash = input.requestId
			? creditRequestHash({
					protocol: "invoice-credit-request-v1",
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					actorId: workspace.actor.id,
					payload: {
						salesInvoiceId: input.salesInvoiceId,
						salesInvoiceLineId: input.salesInvoiceLineId ?? null,
						memoKind,
						quantityReturned: toQuantity(input.quantityReturned),
						returnAmount: toMoney(input.returnAmount),
						outputVatAmount:
							input.outputVatAmount === undefined ? null : toMoney(input.outputVatAmount),
						restock,
						itemCondition: input.itemCondition,
						returnReason: input.returnReason.trim(),
						linkedRefundId: input.linkedRefundId ?? null,
						creditMemoRef: input.creditMemoRef?.trim() || null,
						notes: input.notes?.trim() || null,
					},
				})
			: null
		if (input.requestId) {
			const matching = (await this.getInvoiceReturns(invoice.id, workspace)).filter(
				row => creditMetadata(row.notes).requestId === input.requestId
			)
			if (matching.length > 1)
				throw new BadRequestException(
					"This credit request ID needs review because multiple saved records match."
				)
			if (matching[0]) {
				assertSameCreditRequest(creditMetadata(matching[0].notes).requestHash, requestHash!)
				return matching[0].id
			}
		}
		this.assertInvoiceCanBeReturned(invoice)
		await this.validateInvoiceReferences(invoice, workspace)
		const line = await this.resolveLine(invoice.id, workspace, input.salesInvoiceLineId)
		if (input.linkedRefundId)
			await this.prepareLinkedRefund(
				input.linkedRefundId,
				invoice.id,
				input.returnAmount,
				workspace
			)
		const allocation = await this.assertReturnAllocation(
			invoice,
			line,
			input.quantityReturned,
			input.returnAmount,
			input.outputVatAmount,
			workspace,
			undefined,
			input.linkedRefundId,
			memoKind
		)
		const [created] = await tx
			.insert(salesReturns)
			.values({
				salesInvoiceId: invoice.id,
				salesInvoiceLineId: line.id,
				returnNo: `RET-REQ-${randomUUID()}`,
				reason: input.returnReason.trim(),
				quantitySold: toQuantity(line.quantity),
				quantityReturned: toQuantity(input.quantityReturned),
				itemCondition: input.itemCondition,
				restock,
				returnAmount: allocation.amount,
				outputVatAmount: allocation.outputVatAmount,
				linkedRefundId: input.linkedRefundId ?? null,
				creditMemoRef: input.creditMemoRef?.trim() || null,
				notes: encodeCreditMetadata({
					protocol: "invoice-credit-v1",
					requestReason: input.returnReason.trim(),
					memoKind,
					requestId: input.requestId ?? null,
					requestHash,
					humanNotes: input.notes?.trim() || null,
				}),
				processedById: workspace.actor.id,
				approvedById: null,
				returnedAt: new Date(0),
				createdAt: new Date(),
			})
			.returning()
		if (!created) throw new BadRequestException("Failed to create sales return request.")
		await tx
			.update(salesReturns)
			.set({ returnNo: returnNo(created.id) })
			.where(and(eq(salesReturns.id, created.id), this.returnScope(workspace)))
		await this.writeAudit(
			{
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: workspace.actor.id,
				action: "create",
				entityId: String(created.id),
				activity: `Requested sales return ${returnNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
				note: input.notes,
			},
			tx
		)
		return created.id
	}

	async update(input: SalesReturnUpdateInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			let existing = await this.getReturnRow(input.id, workspace)
			const invoice = await this.getInvoice(existing.salesInvoiceId, workspace, true)
			existing = await this.getReturnRow(input.id, workspace, true)
			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The adjustment invoice changed. Reload before continuing.")
			await this.validateInvoiceReferences(invoice, workspace)
			await this.validateReturnReferences(existing, invoice, workspace)
			if (
				existing.returnedAt.getTime() > 0 ||
				existing.originalJournalEntryId !== null ||
				isRejectedReason(existing.reason)
			)
				throw new BadRequestException("Only pending sales return requests can be edited.")
			const nextQuantity = input.quantityReturned ?? toNumber(existing.quantityReturned)
			const nextAmount = input.returnAmount ?? toNumber(existing.returnAmount)
			const metadata = creditMetadata(existing.notes)
			const memoKind = input.memoKind ?? metadata.memoKind
			const restock = input.restock ?? existing.restock
			assertCreditMode(memoKind, nextQuantity, restock)
			if (nextAmount <= 0) throw new BadRequestException("Return amount must be positive.")
			if (existing.salesInvoiceLineId === null)
				throw new BadRequestException("A returnable invoice line is required.")
			const line = await this.getLine(existing.salesInvoiceLineId, invoice.id, workspace)
			const linkedRefundId =
				input.linkedRefundId === undefined ? existing.linkedRefundId : input.linkedRefundId
			if (linkedRefundId)
				await this.prepareLinkedRefund(
					linkedRefundId,
					invoice.id,
					nextAmount,
					workspace,
					existing.id
				)
			const unchanged =
				nextAmount === toNumber(existing.returnAmount) &&
				nextQuantity === toNumber(existing.quantityReturned) &&
				memoKind === metadata.memoKind
			const allocation = await this.assertReturnAllocation(
				invoice,
				line,
				nextQuantity,
				nextAmount,
				input.outputVatAmount ?? (unchanged ? existing.outputVatAmount : undefined),
				workspace,
				existing.id,
				linkedRefundId,
				memoKind
			)
			await tx
				.update(salesReturns)
				.set({
					reason: input.returnReason?.trim() || existing.reason,
					quantityReturned: toQuantity(nextQuantity),
					itemCondition: input.itemCondition ?? existing.itemCondition,
					restock,
					returnAmount: allocation.amount,
					outputVatAmount: allocation.outputVatAmount,
					linkedRefundId:
						input.linkedRefundId === undefined
							? existing.linkedRefundId
							: (input.linkedRefundId ?? null),
					creditMemoRef:
						input.creditMemoRef !== undefined
							? input.creditMemoRef.trim() || null
							: existing.creditMemoRef,
					notes: encodeCreditMetadata({
						...metadata,
						memoKind,
						humanNotes:
							input.notes !== undefined ? input.notes.trim() || null : metadata.humanNotes,
					}),
				})
				.where(and(eq(salesReturns.id, input.id), this.returnScope(workspace)))
		})
		return this.get(input.id, actorId)
	}

	async approve(input: SalesReturnApproveInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(tx => this.approveWithin(tx, input, actorId))
		return this.get(input.id, actorId)
	}

	private async approveWithin(
		tx: any,
		input: SalesReturnApproveInput,
		actorId: string,
		direct = false
	) {
		const workspace = await this.requireWorkspace(actorId, true, tx)
		let existing = await this.getReturnRow(input.id, workspace)
		const invoice = await this.getInvoice(existing.salesInvoiceId, workspace, true)
		existing = await this.getReturnRow(input.id, workspace, true)
		if (existing.salesInvoiceId !== invoice.id)
			throw new BadRequestException("The adjustment invoice changed. Reload before continuing.")
		await this.validateInvoiceReferences(invoice, workspace)
		await this.validateReturnReferences(existing, invoice, workspace)
		if (existing.returnedAt.getTime() > 0)
			throw new BadRequestException("Sales return is already posted.")
		if (existing.originalJournalEntryId !== null)
			throw new BadRequestException("Sales return is already approved.")
		if (isRejectedReason(existing.reason))
			throw new BadRequestException("Rejected sales return cannot be approved.")
		if (!invoice.canonicalJournalEntryId)
			throw new BadRequestException("The posted sales invoice has no canonical journal entry.")
		if (existing.salesInvoiceLineId === null)
			throw new BadRequestException("A returnable invoice line is required.")
		await this.assertReturnAllocation(
			invoice,
			await this.getLine(existing.salesInvoiceLineId, invoice.id, workspace),
			existing.quantityReturned,
			existing.returnAmount,
			existing.outputVatAmount,
			workspace,
			existing.id,
			existing.linkedRefundId,
			creditMetadata(existing.notes).memoKind
		)
		await tx
			.update(salesReturns)
			.set({
				approvedById: workspace.actor.id,
				originalJournalEntryId: invoice.canonicalJournalEntryId,
			})
			.where(and(eq(salesReturns.id, input.id), this.returnScope(workspace)))
		await this.writeAudit(
			{
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: workspace.actor.id,
				action: "update",
				entityId: String(input.id),
				activity: direct
					? `Created sales return ${existing.returnNo} for direct posting, with no separate approval`
					: `Approved sales return ${existing.returnNo}`,
				note: input.notes,
			},
			tx
		)
	}

	async reject(input: SalesReturnRejectInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			let existing = await this.getReturnRow(input.id, workspace)
			const invoice = await this.getInvoice(existing.salesInvoiceId, workspace, true)
			existing = await this.getReturnRow(input.id, workspace, true)
			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The adjustment invoice changed. Reload before continuing.")
			await this.validateInvoiceReferences(invoice, workspace)
			await this.validateReturnReferences(existing, invoice, workspace)
			if (existing.returnedAt.getTime() > 0)
				throw new BadRequestException("Posted sales return cannot be rejected.")
			if (isRejectedReason(existing.reason)) return
			const metadata = creditMetadata(existing.notes)
			const reason =
				input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"
			await tx
				.update(salesReturns)
				.set({
					approvedById: null,
					originalJournalEntryId: null,
					reason: `${REJECTED_PREFIX} ${reason}`,
					notes: encodeCreditMetadata({
						...metadata,
						requestReason: metadata.requestReason ?? stripRejectedPrefix(existing.reason),
						humanNotes: [metadata.humanNotes, `Rejected: ${reason}`].filter(Boolean).join("\n"),
					}),
					linkedRefundId: null,
				})
				.where(and(eq(salesReturns.id, input.id), this.returnScope(workspace)))
			await this.writeAudit(
				{
					companyId: invoice.companyId,
					branchId: invoice.branchId,
					userId: workspace.actor.id,
					action: "update",
					entityId: String(input.id),
					activity: `Rejected sales return ${existing.returnNo}`,
					note: input.reason,
				},
				tx
			)
		})
		return this.get(input.id, actorId)
	}

	async post(input: SalesReturnPostInput, actorId: string): Promise<SalesReturnOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(tx => this.postWithin(tx, input, actorId))
		return this.get(input.id, actorId)
	}

	private async postWithin(tx: any, input: SalesReturnPostInput, actorId: string) {
		const workspace = await this.requireWorkspace(actorId, true, tx)
		let existing = await this.getReturnRow(input.id, workspace)
		const invoice = await this.getInvoice(existing.salesInvoiceId, workspace, true)
		existing = await this.getReturnRow(input.id, workspace, true)
		if (existing.salesInvoiceId !== invoice.id)
			throw new BadRequestException("The adjustment invoice changed. Reload before continuing.")
		await this.validateInvoiceReferences(invoice, workspace)
		await this.validateReturnReferences(existing, invoice, workspace)
		if (existing.returnedAt.getTime() > 0) return
		if (existing.originalJournalEntryId === null)
			throw new BadRequestException("Approval is required before posting a sales return.")
		if (isRejectedReason(existing.reason))
			throw new BadRequestException("Rejected sales returns cannot be posted.")
		this.assertInvoiceCanBeReturned(invoice)
		if (existing.salesInvoiceLineId === null)
			throw new BadRequestException("A returnable invoice line is required.")
		await this.assertReturnAllocation(
			invoice,
			await this.getLine(existing.salesInvoiceLineId, invoice.id, workspace),
			existing.quantityReturned,
			existing.returnAmount,
			existing.outputVatAmount,
			workspace,
			existing.id,
			existing.linkedRefundId,
			creditMetadata(existing.notes).memoKind
		)
		const returnedLine = await this.getLine(existing.salesInvoiceLineId, invoice.id, workspace)
		const taxSplit = taxSplitForReturnedLine({
			taxType: returnedLine.taxType,
			lineOutputVat: returnedLine.outputVatAmount,
			returnAmount: existing.returnAmount,
			outputVat: existing.outputVatAmount,
		})
		const { entryId, costAllocation } = await this.createReturnReversalEntry(
			tx,
			invoice,
			existing,
			workspace.actor.id,
			returnedLine.taxType
		)
		await tx
			.update(salesReturns)
			.set({ reversalJournalEntryId: entryId, returnedAt: new Date() })
			.where(and(eq(salesReturns.id, input.id), this.returnScope(workspace)))
		const postedReturnTotal = await this.getPostedReturnTotal(invoice.id, workspace)
		const standaloneRefundTotal = await this.getStandaloneRefundTotal(invoice.id, workspace, true)
		const effectiveTotal = Math.max(
			round2(toNumber(invoice.netAmount) - postedReturnTotal - standaloneRefundTotal),
			0
		)
		const resultingBalance = Math.max(round2(effectiveTotal - toNumber(invoice.amountPaid)), 0)
		const status =
			resultingBalance <= 0.009
				? toNumber(invoice.amountPaid) > 0.009
					? "paid"
					: "posted"
				: toNumber(invoice.amountPaid) > 0.009
					? "partially_paid"
					: "posted"
		await tx
			.update(salesInvoices)
			.set({ balanceDue: toMoney(resultingBalance), status, updatedAt: new Date() })
			.where(and(eq(salesInvoices.id, invoice.id), this.invoiceScope(workspace)))
		await createPostedAdjustmentDocument(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			sourceModule: "sales-returns",
			sourceRecordId: existing.id,
			documentType: "sales_return",
			originalInvoice: invoice,
			journalEntryId: entryId,
			issuedById: workspace.actor.id,
			reason: existing.reason,
			adjustmentAmount: existing.returnAmount,
			outputVatAmount: existing.outputVatAmount,
			taxBreakdown: taxSplit,
			creditedLines: [
				{
					lineNo: returnedLine.lineNo,
					description: returnedLine.description,
					unit: returnedLine.unit,
					quantity: String(existing.quantityReturned),
					unitPrice: String(returnedLine.unitPrice),
					discountAmount: "0.00",
					outputVatAmount: String(existing.outputVatAmount),
					netAmount: String(existing.returnAmount),
				},
			],
			resultingBalance: toMoney(resultingBalance),
			approvedById: existing.approvedById,
			quantityAdjusted: existing.quantityReturned,
			creditMemoRef: existing.creditMemoRef,
			memoKind: creditMetadata(existing.notes).memoKind,
			costAllocation,
			notes: creditMetadata(existing.notes).humanNotes ?? input.notes,
		})
		await this.documentArchive.captureInvoice(tx, invoice.id, "sales_return", workspace.actor.id)
		await this.writeAudit(
			{
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				userId: workspace.actor.id,
				action: "return",
				entityId: String(input.id),
				activity: `Posted sales return ${existing.returnNo} for ${invoiceDocumentNo(invoice)}`,
				note: input.notes,
				reference: invoiceDocumentNo(invoice),
			},
			tx
		)
		if (existing.restock)
			await this.writeAudit(
				{
					companyId: invoice.companyId,
					branchId: invoice.branchId,
					userId: workspace.actor.id,
					action: "update",
					entityId: String(input.id),
					activity: `Restored inventory for ${existing.returnNo} (${toQuantity(existing.quantityReturned)} unit/s)`,
				},
				tx
			)
		await this.writeAudit(
			{
				companyId: invoice.companyId,
				branchId: invoice.branchId,
				userId: workspace.actor.id,
				action: "export",
				entityId: String(input.id),
				activity: `Included sales return ${existing.returnNo} in BIR/sales reports`,
			},
			tx
		)
	}

	private async hydrate(
		rows: SalesReturnRow[],
		workspace: ReturnWorkspace
	): Promise<SalesReturnOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select()
			.from(salesInvoices)
			.where(and(inArray(salesInvoices.id, invoiceIds), this.invoiceScope(workspace)))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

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
					.where(
						and(inArray(customers.id, customerIds), eq(customers.companyId, workspace.companyId))
					)
			: []
		const customerMap = new Map(customerRows.map(customer => [customer.id, customer.name]))

		const lineIds = Array.from(
			new Set(
				rows.map(row => row.salesInvoiceLineId).filter((id): id is number => typeof id === "number")
			)
		)
		const lineRows = lineIds.length
			? await this.db
					.select({
						id: salesInvoiceLines.id,
						salesInvoiceId: salesInvoiceLines.salesInvoiceId,
						description: salesInvoiceLines.description,
					})
					.from(salesInvoiceLines)
					.where(
						and(
							inArray(salesInvoiceLines.id, lineIds),
							inArray(salesInvoiceLines.salesInvoiceId, invoiceIds)
						)
					)
			: []
		const lineMap = new Map(lineRows.map(line => [line.id, line]))

		const refundIds = Array.from(
			new Set(
				rows.map(row => row.linkedRefundId).filter((id): id is number => typeof id === "number")
			)
		)
		const refundRows = refundIds.length
			? await this.db
					.select({
						id: refundTransactions.id,
						salesInvoiceId: refundTransactions.salesInvoiceId,
						refundNo: refundTransactions.refundNo,
					})
					.from(refundTransactions)
					.where(
						and(
							inArray(refundTransactions.id, refundIds),
							inArray(refundTransactions.salesInvoiceId, invoiceIds),
							inArray(
								refundTransactions.salesInvoiceId,
								this.db
									.select({ id: salesInvoices.id })
									.from(salesInvoices)
									.where(this.invoiceScope(workspace))
							)
						)
					)
			: []
		const refundMap = new Map(refundRows.map(refund => [refund.id, refund]))

		const reversalEntryIds = rows
			.map(row => row.reversalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const reversalEntries = reversalEntryIds.length
			? await this.db
					.select({
						id: glJournalEntries.id,
						branchId: glJournalEntries.branchId,
						sourceDocumentId: glJournalEntries.sourceDocumentId,
						entryNo: glJournalEntries.referenceNo,
					})
					.from(glJournalEntries)
					.where(
						and(
							inArray(glJournalEntries.id, reversalEntryIds),
							eq(glJournalEntries.companyId, workspace.companyId),
							eq(glJournalEntries.sourceModule, "sales-returns"),
							eq(glJournalEntries.status, "Posted")
						)
					)
			: []
		const reversalMap = new Map(reversalEntries.map(entry => [entry.id, entry]))
		const documents = await this.db
			.select({
				id: adjustmentDocuments.id,
				originalSalesInvoiceId: adjustmentDocuments.originalSalesInvoiceId,
				branchId: adjustmentDocuments.branchId,
				sourceRecordId: adjustmentDocuments.sourceRecordId,
				documentNo: adjustmentDocuments.documentNo,
			})
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.sourceModule, "sales-returns"),
					eq(adjustmentDocuments.companyId, workspace.companyId),
					inArray(
						adjustmentDocuments.sourceRecordId,
						rows.map(row => String(row.id))
					)
				)
			)
		const documentMap = new Map(documents.map(document => [document.sourceRecordId, document]))

		// Prior posted/active return amounts per invoice to derive returnable balance.
		const consumedByInvoice = new Map<number, number>()
		const activeRows = await this.db
			.select()
			.from(salesReturns)
			.where(and(this.returnScope(workspace), inArray(salesReturns.salesInvoiceId, invoiceIds)))
		for (const row of activeRows) {
			if (isRejectedReason(row.reason)) continue
			consumedByInvoice.set(
				row.salesInvoiceId,
				(consumedByInvoice.get(row.salesInvoiceId) ?? 0) + toNumber(row.returnAmount)
			)
		}

		const output: SalesReturnOutput[] = []
		for (const row of rows) {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice) {
				console.warn(`[sales-returns] skipped return ${row.id} (invoice unavailable)`)
				continue
			}
			try {
				let approvalStatus: ApprovalStatus = "pending"
				if (row.returnedAt.getTime() > 0) approvalStatus = "posted"
				else if (row.originalJournalEntryId !== null) approvalStatus = "approved"
				else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

				const eligibleQuantity = Math.max(
					toNumber(row.quantitySold) -
						activeRows
							.filter(
								item =>
									item.salesInvoiceLineId === row.salesInvoiceLineId &&
									!isRejectedReason(item.reason) &&
									creditMetadata(item.notes).memoKind === "quantity_return"
							)
							.reduce((sum, item) => sum + toNumber(item.quantityReturned), 0),
					0
				)
				const returnableAmount = Math.max(
					toNumber(invoice.netAmount) - (consumedByInvoice.get(row.salesInvoiceId) ?? 0),
					0
				)

				output.push({
					id: row.id,
					memoKind: creditMetadata(row.notes).memoKind,
					returnNo: row.returnNo,
					salesInvoiceId: row.salesInvoiceId,
					salesInvoiceLineId: row.salesInvoiceLineId,
					originalReceiptNo: invoiceDocumentNo(invoice),
					originalInvoiceDate: toTimestamp(invoice.transactionDate),
					originalSaleReference: invoice.transactionNo,
					customerName: invoice.customerId ? (customerMap.get(invoice.customerId) ?? null) : null,
					terminalId: invoice.terminalId,
					branchId: invoice.branchId,
					itemName: row.salesInvoiceLineId
						? lineMap.get(row.salesInvoiceLineId)?.salesInvoiceId === row.salesInvoiceId
							? lineMap.get(row.salesInvoiceLineId)!.description
							: "Returned item"
						: "Returned item",
					quantitySold: toQuantity(row.quantitySold),
					quantityReturned: toQuantity(row.quantityReturned),
					eligibleQuantity: toQuantity(eligibleQuantity),
					itemCondition: row.itemCondition,
					restock: row.restock,
					returnReason: isRejectedReason(row.reason)
						? (creditMetadata(row.notes).requestReason ?? stripRejectedPrefix(row.reason))
						: row.reason,
					returnAmount: toMoney(row.returnAmount),
					outputVatAmount: toMoney(row.outputVatAmount),
					linkedRefundId: row.linkedRefundId,
					linkedRefundRef: row.linkedRefundId
						? refundMap.get(row.linkedRefundId)?.salesInvoiceId === row.salesInvoiceId
							? refundMap.get(row.linkedRefundId)!.refundNo
							: null
						: null,
					creditMemoRef: row.creditMemoRef,
					requestedById: row.processedById,
					approvedById: row.approvedById,
					approvalStatus,
					postingStatus: approvalStatus === "posted" ? "posted" : "unposted",
					reversalJournalEntryId: row.reversalJournalEntryId,
					reversalJournalRef: row.reversalJournalEntryId
						? reversalMap.get(row.reversalJournalEntryId)?.sourceDocumentId === String(row.id) &&
							reversalMap.get(row.reversalJournalEntryId)?.branchId === invoice.branchId
							? reversalMap.get(row.reversalJournalEntryId)!.entryNo
							: null
						: null,
					adjustmentDocumentId:
						documentMap.get(String(row.id))?.originalSalesInvoiceId === row.salesInvoiceId &&
						documentMap.get(String(row.id))?.branchId === invoice.branchId
							? documentMap.get(String(row.id))!.id
							: null,
					adjustmentDocumentNo:
						documentMap.get(String(row.id))?.originalSalesInvoiceId === row.salesInvoiceId &&
						documentMap.get(String(row.id))?.branchId === invoice.branchId
							? documentMap.get(String(row.id))!.documentNo
							: null,
					originalNetAmount: toMoney(invoice.netAmount),
					returnableAmount: toMoney(returnableAmount),
					notes: creditMetadata(row.notes).humanNotes,
					createdAt: toTimestamp(row.createdAt),
					returnedAt: toTimestamp(row.returnedAt),
				})
			} catch (error) {
				const kind = error instanceof Error ? error.name : "Error"
				console.warn(`[sales-returns] skipped return ${row.id} (${kind})`)
			}
		}
		return output
	}

	private async createReturnReversalEntry(
		tx: any,
		invoice: typeof salesInvoices.$inferSelect,
		returnRow: SalesReturnRow,
		postedById: string,
		lineTaxType: string | null = null
	) {
		const now = new Date()
		const memoKind = creditMetadata(returnRow.notes).memoKind
		assertCreditMode(memoKind, returnRow.quantityReturned, returnRow.restock)
		const costAllocation =
			memoKind === "quantity_return" && returnRow.restock
				? await resolveOriginalReturnCost(tx, {
						companyId: invoice.companyId,
						invoiceId: invoice.id,
						invoiceLineId: returnRow.salesInvoiceLineId!,
						originalJournalEntryId: invoice.canonicalJournalEntryId!,
						quantityReturned: returnRow.quantityReturned,
						excludeReturnId: returnRow.id,
					})
				: undefined
		const vatAccount =
			toNumber(returnRow.outputVatAmount) > 0 ? await originalVatAccount(tx, invoice) : null
		const lines = buildSalesReturnPostingLines({
			amount: returnRow.returnAmount,
			outputVat: returnRow.outputVatAmount,
			restockCost: 0,
			classification: returnJournalClass(lineTaxType),
		}).filter(line => line.debit > 0 || line.credit > 0)
		const [originalBook] = await tx
			.select()
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, invoice.companyId),
					eq(looseleafSourceDocuments.journalKind, "sales_book"),
					eq(looseleafSourceDocuments.sourceModule, "sales-invoice"),
					eq(looseleafSourceDocuments.sourceRecordId, String(invoice.id)),
					eq(looseleafSourceDocuments.postingStatus, "posted"),
					eq(looseleafSourceDocuments.canonicalJournalEntryId, invoice.canonicalJournalEntryId!),
					invoice.branchId === null
						? isNull(looseleafSourceDocuments.branchId)
						: eq(looseleafSourceDocuments.branchId, invoice.branchId)
				)
			)
			.limit(1)
		if (!originalBook) {
			throw new BadRequestException("The official Sales Book record is missing for this invoice.")
		}

		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			customerId: invoice.customerId,
			entryDate: now,
			sourceModule: "sales-returns",
			sourceDocumentType: "sales_return",
			sourceDocumentId: String(returnRow.id),
			sourceReference: returnRow.returnNo,
			description: `Sales return reversal for ${invoiceDocumentNo(invoice)}`,
			postedById,
			reversesJournalEntryId: invoice.canonicalJournalEntryId,
			lines: [
				...(await Promise.all(
					lines.map(async line => ({
						primaryAccountId:
							line.accountCode === "2100" && vatAccount
								? vatAccount.primaryAccountId
								: await this.getPostingAccountId(
										tx,
										invoice.companyId,
										line.accountCode,
										line.memo
									),
						...(line.accountCode === "2100" && vatAccount
							? { accountCode: vatAccount.accountCode }
							: {}),
						debit: line.debit,
						credit: line.credit,
						memo: line.memo,
					}))
				)),
				...(costAllocation && toNumber(costAllocation.costAmount) > 0
					? [
							{
								primaryAccountId: costAllocation.inventoryAccountId!,
								accountCode: costAllocation.inventoryAccountCode!,
								debit: toNumber(costAllocation.costAmount),
								credit: 0,
								memo: "Restore original inventory cost",
							},
							{
								primaryAccountId: costAllocation.cogsAccountId!,
								accountCode: costAllocation.cogsAccountCode!,
								debit: 0,
								credit: toNumber(costAllocation.costAmount),
								memo: "Reverse original cost of sales",
							},
						]
					: []),
			],
		})

		await tx.insert(looseleafSourceDocuments).values({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			documentType: "sale",
			journalKind: "sales_book",
			documentDate: now,
			partyTin: originalBook.partyTin,
			partyName: originalBook.partyName,
			partyAddress: originalBook.partyAddress,
			invoiceNo: originalBook.invoiceNo,
			referenceNo: returnRow.returnNo,
			sourceModule: "sales-returns",
			sourceRecordId: String(returnRow.id),
			postingStatus: "posted",
			canonicalJournalEntryId: canonical.journalEntryId,
			reversalOfId: originalBook.id,
			description: `Sales return for ${invoiceDocumentNo(invoice)}`,
			taxTreatment: returnBookTaxTreatment(lineTaxType),
			grossAmount: toMoney(-Math.abs(toNumber(returnRow.returnAmount))),
			vatRate:
				lineTaxType === "vatable" &&
				toNumber(returnRow.returnAmount) > toNumber(returnRow.outputVatAmount)
					? (
							toNumber(returnRow.outputVatAmount) /
							(toNumber(returnRow.returnAmount) - toNumber(returnRow.outputVatAmount))
						).toFixed(6)
					: "0.000000",
			createdById: postedById,
		})

		return { entryId: canonical.journalEntryId, costAllocation }
	}

	private assertInvoiceCanBeReturned(invoice: typeof salesInvoices.$inferSelect) {
		if (!invoice) throw new NotFoundException("Original sale is required.")
		if (invoice.status === "voided") {
			throw new BadRequestException("Voided transactions are not eligible for return.")
		}
		if (!["posted", "paid", "partially_paid", "refunded"].includes(invoice.status)) {
			throw new BadRequestException("Source transaction is not eligible for return.")
		}
	}

	private async resolveLine(invoiceId: number, workspace: ReturnWorkspace, lineId?: number) {
		if (lineId) return this.getLine(lineId, invoiceId, workspace)
		const [line] = await workspace.client
			.select()
			.from(salesInvoiceLines)
			.where(
				and(
					eq(salesInvoiceLines.salesInvoiceId, invoiceId),
					inArray(
						salesInvoiceLines.salesInvoiceId,
						workspace.client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
			.orderBy(salesInvoiceLines.lineNo)
			.limit(1)
		if (!line) throw new BadRequestException("Original sale has no returnable line items.")
		return line as typeof salesInvoiceLines.$inferSelect
	}

	private async getLine(id: number, invoiceId: number, workspace: ReturnWorkspace) {
		const [line] = await workspace.client
			.select()
			.from(salesInvoiceLines)
			.where(
				and(
					eq(salesInvoiceLines.id, id),
					eq(salesInvoiceLines.salesInvoiceId, invoiceId),
					inArray(
						salesInvoiceLines.salesInvoiceId,
						workspace.client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
			.limit(1)
		if (!line) throw new NotFoundException("Returned item is unavailable for this invoice.")
		return line as typeof salesInvoiceLines.$inferSelect
	}

	private async getInvoiceReturns(
		invoiceId: number,
		workspace: ReturnWorkspace
	): Promise<SalesReturnRow[]> {
		return workspace.client
			.select()
			.from(salesReturns)
			.where(and(eq(salesReturns.salesInvoiceId, invoiceId), this.returnScope(workspace)))
	}

	private async getStandaloneRefunds(
		invoiceId: number,
		workspace: ReturnWorkspace,
		linkedRefundId?: number | null,
		excludeReturnId?: number
	): Promise<Array<typeof refundTransactions.$inferSelect>> {
		const returns = await this.getInvoiceReturns(invoiceId, workspace)
		const linkedReturns = returns.filter(
			row => row.id !== excludeReturnId && !isRejectedReason(row.reason)
		)
		const linked = new Set(
			linkedReturns.map(row => row.linkedRefundId).filter((id): id is number => id !== null)
		)
		if (linkedRefundId) linked.add(linkedRefundId)
		const refunds: Array<typeof refundTransactions.$inferSelect> = await workspace.client
			.select()
			.from(refundTransactions)
			.where(
				and(
					eq(refundTransactions.salesInvoiceId, invoiceId),
					inArray(
						refundTransactions.salesInvoiceId,
						workspace.client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
		return refunds.filter(row => {
			if (isRejectedReason(row.reason)) return false
			// An unposted link cannot erase a standalone refund already in the ledger.
			const paired =
				row.refundedAt.getTime() > 0
					? linkedReturns.some(
							item =>
								item.linkedRefundId === row.id &&
								item.returnedAt.getTime() > 0 &&
								item.reversalJournalEntryId !== null
						)
					: linked.has(row.id)
			return !paired
		})
	}

	private async getStandaloneRefundTotal(
		invoiceId: number,
		workspace: ReturnWorkspace,
		postedOnly: boolean
	) {
		return (await this.getStandaloneRefunds(invoiceId, workspace)).reduce(
			(sum, row) =>
				postedOnly && (row.refundedAt.getTime() <= 0 || row.reversalJournalEntryId === null)
					? sum
					: sum + toNumber(row.refundAmount),
			0
		)
	}

	private async assertReturnAllocation(
		invoice: typeof salesInvoices.$inferSelect,
		line: typeof salesInvoiceLines.$inferSelect,
		quantityInput: string | number,
		amountInput: string | number,
		vatInput: string | number | undefined,
		workspace: ReturnWorkspace,
		excludeReturnId?: number,
		linkedRefundId?: number | null,
		memoKind: InvoiceMemoKind = "quantity_return"
	) {
		const savedLines: Array<typeof salesInvoiceLines.$inferSelect> = await workspace.client
			.select()
			.from(salesInvoiceLines)
			.where(eq(salesInvoiceLines.salesInvoiceId, invoice.id))
		if (
			savedLines.reduce((total, item) => total + invoiceLineGross(item), 0n) !==
				creditMoney(invoice.netAmount) ||
			savedLines.reduce((total, item) => total + creditMoney(item.outputVatAmount || "0"), 0n) !==
				creditMoney(invoice.outputVatAmount)
		)
			throw new BadRequestException(
				"The original invoice's line-level amounts or VAT allocation need evidence review before a credit memo can be issued."
			)
		const others = (await this.getInvoiceReturns(invoice.id, workspace)).filter(
			row => row.id !== excludeReturnId && !isRejectedReason(row.reason)
		)
		if (
			others.some(
				row =>
					creditMoney(row.returnAmount) <= 0n ||
					creditMoney(row.outputVatAmount) < 0n ||
					toNumber(row.quantityReturned) < 0
			)
		)
			throw new BadRequestException(
				"Existing credit amounts need evidence review before another credit can be issued."
			)
		const lineReturns = others.filter(row => row.salesInvoiceLineId === line.id)
		const standalone = await this.getStandaloneRefunds(
			invoice.id,
			workspace,
			linkedRefundId,
			excludeReturnId
		)
		return creditAllocation({
			kind: memoKind,
			quantitySold: line.quantity,
			quantityReturned: quantityInput,
			originalGross: invoiceLineGross(line),
			originalVat: creditMoney(line.outputVatAmount || "0"),
			reservedQuantity: lineReturns
				.filter(row => creditMetadata(row.notes).memoKind === "quantity_return")
				.reduce((total, row) => total + toNumber(row.quantityReturned), 0),
			reservedGross: lineReturns.reduce((total, row) => total + creditMoney(row.returnAmount), 0n),
			reservedVat: lineReturns.reduce((total, row) => total + creditMoney(row.outputVatAmount), 0n),
			invoiceRemainingGross:
				creditMoney(invoice.netAmount) -
				[...others.map(row => row.returnAmount), ...standalone.map(row => row.refundAmount)].reduce(
					(total, value) => total + creditMoney(value),
					0n
				),
			invoiceRemainingVat:
				creditMoney(invoice.outputVatAmount) -
				[
					...others.map(row => row.outputVatAmount),
					...standalone.map(row => row.outputVatAmount),
				].reduce((total, value) => total + creditMoney(value), 0n),
			amount: amountInput,
			vat: vatInput,
		})
	}

	private async prepareLinkedRefund(
		refundId: number,
		invoiceId: number,
		returnAmount: number,
		workspace: ReturnWorkspace,
		excludeReturnId?: number
	) {
		const refund = await this.assertRefundBelongsToInvoice(refundId, invoiceId, workspace, true)
		if (refund.refundedAt.getTime() > 0 || isRejectedReason(refund.reason))
			throw new BadRequestException("Only an unposted active refund can settle this return.")
		if (toNumber(refund.refundAmount) > round2(returnAmount) + 0.009)
			throw new BadRequestException("Linked refund exceeds the return credit.")
		// A corrupt legacy link outside this workspace must not be hidden by the
		// ownership filter and allow a second settlement link to be created.
		const linked: Array<{ id: number; salesInvoiceId: number }> = await workspace.client
			.select({ id: salesReturns.id, salesInvoiceId: salesReturns.salesInvoiceId })
			.from(salesReturns)
			.where(eq(salesReturns.linkedRefundId, refundId))
		if (linked.some(row => row.id !== excludeReturnId || row.salesInvoiceId !== invoiceId))
			throw new BadRequestException("This refund is already linked to another return.")
		await workspace.client
			.update(refundTransactions)
			.set({ outputVatAmount: "0.00" })
			.where(
				and(eq(refundTransactions.id, refundId), eq(refundTransactions.salesInvoiceId, invoiceId))
			)
	}

	private async getPostedReturnTotal(invoiceId: number, workspace: ReturnWorkspace) {
		const rows: SalesReturnRow[] = await workspace.client
			.select()
			.from(salesReturns)
			.where(and(eq(salesReturns.salesInvoiceId, invoiceId), this.returnScope(workspace)))
		return rows.reduce(
			(sum, row) =>
				isRejectedReason(row.reason) ||
				row.returnedAt.getTime() <= 0 ||
				row.reversalJournalEntryId === null
					? sum
					: sum + toNumber(row.returnAmount),
			0
		)
	}

	private async assertRefundBelongsToInvoice(
		refundId: number,
		invoiceId: number,
		workspace: ReturnWorkspace,
		lock = false
	) {
		const query = workspace.client
			.select()
			.from(refundTransactions)
			.where(
				and(
					eq(refundTransactions.id, refundId),
					eq(refundTransactions.salesInvoiceId, invoiceId),
					inArray(
						refundTransactions.salesInvoiceId,
						workspace.client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
			.limit(1)
		const [refund] = await (lock ? query.for("update") : query)
		if (!refund) throw new NotFoundException("Linked refund is unavailable for this invoice.")
		return refund as typeof refundTransactions.$inferSelect
	}

	private async writeAudit(
		input: {
			companyId: string | null
			branchId: number | null
			terminalId?: number | null
			userId: string | null
			action: "create" | "update" | "return" | "export"
			entityId: string
			activity: string
			note?: string
			reference?: string | null
		},
		client: any = this.db
	) {
		await recordWorkspaceAudit(client, {
			companyId: input.companyId,
			branchId: input.branchId,
			terminalId: input.terminalId,
			userId: input.userId,
			action: input.action,
			module: "sales-returns",
			entityName: "sales_return",
			entityId: input.entityId,
			activity: input.activity,
			reference: input.reference,
			newValues: input.note ? { note: input.note } : null,
		})
	}

	private async getPostingAccountId(
		tx: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		const accountQuery = () =>
			tx
				.select({
					id: chartOfAccounts.id,
					accountType: chartOfAccounts.accountType,
					normalBalance: chartOfAccounts.normalBalance,
				})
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
		let [account] = await accountQuery()
		if (!account && accountCode === "4020") {
			await tx
				.insert(chartOfAccounts)
				.values({
					companyId,
					accountCode,
					accountName: "Sales Returns and Allowances",
					accountType: "contra_income",
					normalBalance: "debit",
					isActive: true,
					isPostingAccount: true,
					status: "active",
				})
				.onConflictDoNothing({ target: [chartOfAccounts.companyId, chartOfAccounts.accountCode] })
			;[account] = await accountQuery()
		}

		if (!account) {
			throw new BadRequestException(
				`Sales return posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		if (
			accountCode === "4020" &&
			(account.accountType !== "contra_income" || account.normalBalance !== "debit")
		)
			throw new BadRequestException(
				"Account 4020 must be a debit-normal contra-income posting account. Review the existing account before posting the credit memo."
			)
		return account.id
	}

	private async requireWorkspace(
		actorId: string,
		write = false,
		client: any = this.db
	): Promise<ReturnWorkspace> {
		const actor = await requireCompanyActor(actorId)
		if (write && !canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting write access is required.")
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
		const current = workspaceUser(actor.id, homeWorkspaceUser)
		if (
			!current ||
			(write && !canWriteCompanyAccounting({ ...current, companyId: actor.companyId }))
		)
			throw new ForbiddenException("The account's company assignment is unavailable.")
		const verifiedActor = { ...actor, ...current }
		await assertActionPageAccess(verifiedActor, { routes: ["/accounting/sales-invoice"] }, {})
		const { branchId } = await resolveCompanyBranchScope(
			{ ...verifiedActor, companyId: actor.companyId },
			{ write },
			client
		)
		if (branchId !== null) {
			const [branch] = await client
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, branchId), eq(branches.companyId, actor.companyId)))
				.limit(1)
			if (!branch) throw new ForbiddenException("The account's branch assignment is unavailable.")
		}
		return { actor: verifiedActor, companyId: actor.companyId, branchId, client }
	}

	private invoiceScope(workspace: ReturnWorkspace) {
		return and(
			eq(salesInvoices.companyId, workspace.companyId),
			workspace.branchId !== null ? eq(salesInvoices.branchId, workspace.branchId) : undefined
		)
	}

	private returnScope(workspace: ReturnWorkspace) {
		return inArray(
			salesReturns.salesInvoiceId,
			workspace.client
				.select({ id: salesInvoices.id })
				.from(salesInvoices)
				.where(this.invoiceScope(workspace))
		)
	}

	private async getInvoice(id: number, workspace: ReturnWorkspace, lock = false) {
		const query = workspace.client
			.select()
			.from(salesInvoices)
			.where(and(eq(salesInvoices.id, id), this.invoiceScope(workspace)))
			.limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice as typeof salesInvoices.$inferSelect
	}

	private async getReturnRow(
		id: number,
		workspace: ReturnWorkspace,
		lock = false
	): Promise<SalesReturnRow> {
		const query = workspace.client
			.select()
			.from(salesReturns)
			.where(and(eq(salesReturns.id, id), this.returnScope(workspace)))
			.limit(1)
		const [row] = await (lock ? query.for("update") : query)
		if (!row) throw new NotFoundException(`Sales return #${id} not found.`)
		return row
	}

	private async getOwnedJournal(
		id: number,
		invoice: typeof salesInvoices.$inferSelect,
		workspace: ReturnWorkspace,
		sourceModule: string,
		sourceId: number
	) {
		const [entry] = await workspace.client
			.select({ id: glJournalEntries.id })
			.from(glJournalEntries)
			.where(
				and(
					eq(glJournalEntries.id, id),
					eq(glJournalEntries.companyId, workspace.companyId),
					invoice.branchId === null
						? isNull(glJournalEntries.branchId)
						: eq(glJournalEntries.branchId, invoice.branchId),
					eq(glJournalEntries.status, "Posted"),
					eq(glJournalEntries.sourceModule, sourceModule),
					eq(glJournalEntries.sourceDocumentId, String(sourceId))
				)
			)
			.limit(1)
		if (!entry)
			throw new NotFoundException("The linked posted journal is unavailable in this workspace.")
	}

	private async validateInvoiceReferences(
		invoice: typeof salesInvoices.$inferSelect,
		workspace: ReturnWorkspace
	) {
		if (invoice.customerId !== null) {
			const [row] = await workspace.client
				.select({ id: customers.id })
				.from(customers)
				.where(
					and(eq(customers.id, invoice.customerId), eq(customers.companyId, workspace.companyId))
				)
				.limit(1)
			if (!row)
				throw new NotFoundException("The invoice customer is unavailable in this workspace.")
		}
		if (invoice.branchId !== null) {
			const [row] = await workspace.client
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, invoice.branchId), eq(branches.companyId, workspace.companyId)))
				.limit(1)
			if (!row) throw new NotFoundException("The invoice branch is unavailable in this workspace.")
		}
		if (invoice.terminalId !== null) {
			const [row] = await workspace.client
				.select({ id: posTerminals.id })
				.from(posTerminals)
				.where(
					and(
						eq(posTerminals.id, invoice.terminalId),
						eq(posTerminals.branchId, invoice.branchId ?? -1)
					)
				)
				.limit(1)
			if (!row)
				throw new NotFoundException("The invoice terminal is unavailable in this workspace.")
		}
		if (invoice.canonicalJournalEntryId)
			await this.getOwnedJournal(
				invoice.canonicalJournalEntryId,
				invoice,
				workspace,
				"sales-invoice",
				invoice.id
			)
	}

	private async validateReturnReferences(
		row: SalesReturnRow,
		invoice: typeof salesInvoices.$inferSelect,
		workspace: ReturnWorkspace
	) {
		if (row.salesInvoiceLineId !== null)
			await this.getLine(row.salesInvoiceLineId, invoice.id, workspace)
		if (row.linkedRefundId !== null) {
			const refund = await this.assertRefundBelongsToInvoice(
				row.linkedRefundId,
				invoice.id,
				workspace
			)
			if (row.returnedAt.getTime() <= 0 && refund.refundedAt.getTime() > 0)
				throw new BadRequestException(
					"A posted standalone refund cannot also be reversed as a return."
				)
			if (
				toNumber(refund.outputVatAmount) !== 0 ||
				toNumber(refund.refundAmount) > toNumber(row.returnAmount) + 0.009
			)
				throw new BadRequestException(
					"The linked refund must settle this return credit without another VAT reversal."
				)
		}
		if (row.originalJournalEntryId !== null) {
			if (row.originalJournalEntryId !== invoice.canonicalJournalEntryId)
				throw new BadRequestException(
					"The approved original journal no longer matches this invoice."
				)
			await this.getOwnedJournal(
				row.originalJournalEntryId,
				invoice,
				workspace,
				"sales-invoice",
				invoice.id
			)
		}
		if (row.reversalJournalEntryId !== null)
			await this.getOwnedJournal(
				row.reversalJournalEntryId,
				invoice,
				workspace,
				"sales-returns",
				row.id
			)
		else if (row.returnedAt.getTime() > 0)
			throw new BadRequestException("Posted adjustment has no linked reversal journal.")
		// The shared evidence writer also updates source rows. Reject inconsistent
		// legacy identities before it can touch another company's source record.
		const books: Array<{ companyId: string; branchId: number | null }> = await workspace.client
			.select({
				companyId: looseleafSourceDocuments.companyId,
				branchId: looseleafSourceDocuments.branchId,
			})
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.sourceModule, "sales-returns"),
					eq(looseleafSourceDocuments.sourceRecordId, String(row.id))
				)
			)
		const documents: Array<{
			companyId: string
			branchId: number | null
			originalSalesInvoiceId: number
		}> = await workspace.client
			.select({
				companyId: adjustmentDocuments.companyId,
				branchId: adjustmentDocuments.branchId,
				originalSalesInvoiceId: adjustmentDocuments.originalSalesInvoiceId,
			})
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.sourceModule, "sales-returns"),
					eq(adjustmentDocuments.sourceRecordId, String(row.id))
				)
			)
		if (
			books.some(
				book => book.companyId !== workspace.companyId || book.branchId !== invoice.branchId
			) ||
			documents.some(
				document =>
					document.companyId !== workspace.companyId ||
					document.branchId !== invoice.branchId ||
					document.originalSalesInvoiceId !== invoice.id
			)
		)
			throw new NotFoundException("The adjustment evidence is unavailable in this workspace.")
	}
}

import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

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
	salesPayments,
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
import { createPostedAdjustmentDocument } from "@/modules/v1/adjustment-documents/adjustment-document.factory"
import { buildRefundPostingLines } from "@/modules/v1/sales-controls/sales-control-posting.rules"

import {
	assertSameCreditRequest,
	creditRequestHash,
	encodeRefundMetadata,
	humanRefundReason,
	refundMetadata,
} from "../sales-returns/invoice-credit-metadata"

type RefundOutput = V1Outputs["refundTransactions"]["list"][number]
type RefundListInput = NonNullable<V1Inputs["refundTransactions"]["list"]>
type RefundRequestInput = V1Inputs["refundTransactions"]["request"]
type RefundUpdateInput = V1Inputs["refundTransactions"]["update"]
type RefundApproveInput = V1Inputs["refundTransactions"]["approve"]
type RefundRejectInput = V1Inputs["refundTransactions"]["reject"]
type RefundPostInput = V1Inputs["refundTransactions"]["post"]

type RefundRow = typeof refundTransactions.$inferSelect
type ApprovalStatus = RefundOutput["approvalStatus"]
type RefundWorkspace = { actorId: string; companyId: string; branchId: number | null }

const REJECTED_PREFIX = "[REJECTED]"
const DEFAULT_APPROVAL_THRESHOLD = 5000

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

function invoiceDocumentNo(invoice: { receiptNo: string; invoiceNo?: string | null }) {
	return invoice.invoiceNo?.trim() || invoice.receiptNo
}

function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}

function refundNo(id: number) {
	return `RF-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

function isRejectedReason(reason: string) {
	return reason.trim().toUpperCase().startsWith(REJECTED_PREFIX)
}

function stripRejectedPrefix(reason: string) {
	return humanRefundReason(reason)
}

@Injectable()
export class RefundTransactionsService {
	private readonly db = createDBClient()
	private readonly approvalThreshold = Number(
		process.env.REFUND_APPROVAL_THRESHOLD ?? DEFAULT_APPROVAL_THRESHOLD
	)
	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly documentArchive: DocumentArchiveService
	) {}

	async list(input: RefundListInput, actorId: string): Promise<RefundOutput[]> {
		const workspace = await this.requireWorkspace(actorId)
		if (input.salesInvoiceId) await this.getInvoice(input.salesInvoiceId, workspace)
		const rows = await this.db
			.select()
			.from(refundTransactions)
			.where(
				and(
					this.refundScope(workspace),
					input.salesInvoiceId
						? eq(refundTransactions.salesInvoiceId, input.salesInvoiceId)
						: undefined,
					input.refundMethod ? eq(refundTransactions.refundMethod, input.refundMethod) : undefined
				)
			)
			.orderBy(desc(refundTransactions.id))
		const hydrated = await this.hydrate(rows, workspace)
		const search = input.search?.trim().toLowerCase()
		return hydrated.filter(row => {
			if (input.approvalStatus && row.approvalStatus !== input.approvalStatus) return false
			if (input.postingStatus && row.postingStatus !== input.postingStatus) return false
			if (input.terminalId && row.terminalId !== input.terminalId) return false
			if (input.branchId && row.branchId !== input.branchId) return false
			return (
				!search ||
				[
					row.refundNo,
					row.originalReceiptNo,
					row.originalSaleReference,
					row.customerName ?? "",
					row.refundReason,
				]
					.join(" ")
					.toLowerCase()
					.includes(search)
			)
		})
	}

	async get(id: number, actorId: string): Promise<RefundOutput> {
		const workspace = await this.requireWorkspace(actorId)
		const row = await this.getRefundRow(id, workspace)
		const [result] = await this.hydrate([row], workspace)
		if (!result) throw new NotFoundException(`Refund transaction #${id} not found.`)
		return result
	}

	async request(input: RefundRequestInput, actorId: string): Promise<RefundOutput> {
		await this.requireWorkspace(actorId, true)
		if (!input.refundReason.trim()) throw new BadRequestException("Refund reason is required.")
		if (!input.linkedReturnRef?.trim())
			throw new BadRequestException(
				"Select a posted invoice credit memo before recording its refund."
			)
		if (input.refundMethod === "credit")
			throw new BadRequestException("Credit stays on account; it is not a cash or bank refund.")
		this.moneyCents(input.refundAmount)
		const requestHash = creditRequestHash({
			companyActor: actorId,
			invoiceId: input.salesInvoiceId,
			linkedReturnRef: input.linkedReturnRef.trim(),
			amount: toMoney(input.refundAmount),
			method: input.refundMethod,
			reason: input.refundReason.trim(),
			notes: input.notes ?? null,
		})
		if (toNumber(input.refundAmount) <= 0)
			throw new BadRequestException("Refund amount must be positive.")
		const id = await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const invoice = await this.getInvoice(input.salesInvoiceId, workspace, tx, true)
			if (input.requestId) {
				const previous: RefundRow[] = await tx
					.select()
					.from(refundTransactions)
					.where(eq(refundTransactions.salesInvoiceId, invoice.id))
				const matching = previous.filter(
					row => refundMetadata(row.reason)?.requestId === input.requestId
				)
				if (matching.length > 1)
					throw new BadRequestException(
						"This refund request ID matches multiple saved records and needs review."
					)
				const existing = matching[0]
				if (existing) {
					assertSameCreditRequest(refundMetadata(existing.reason)!.requestHash, requestHash)
					return existing.id
				}
			}
			this.assertInvoiceCanBeRefunded(invoice)
			await this.validateInvoiceReferences(invoice, workspace, tx)
			const selectedReturn = input.linkedReturnRef?.trim()
				? await this.selectLinkedReturn(input.linkedReturnRef, invoice.id, workspace, tx)
				: null
			if (
				!selectedReturn ||
				selectedReturn.returnedAt.getTime() <= 0 ||
				!selectedReturn.reversalJournalEntryId
			)
				throw new BadRequestException("Post the linked credit memo before recording its refund.")
			await this.getOwnedJournal(
				selectedReturn.reversalJournalEntryId,
				invoice,
				workspace,
				tx,
				"sales-returns",
				selectedReturn.id
			)
			const balance = await this.getRefundableBalance(
				invoice.id,
				workspace,
				undefined,
				false,
				tx,
				selectedReturn
			)
			if (toNumber(input.refundAmount) > balance + 0.009)
				throw new BadRequestException("Refund amount exceeds refundable balance.")
			const outputVat = selectedReturn
				? 0
				: (input.outputVatAmount ??
					this.computeProportionalVat({
						invoiceNet: toNumber(invoice.netAmount),
						invoiceVat: toNumber(invoice.outputVatAmount),
						refundAmount: toNumber(input.refundAmount),
					}))
			if (selectedReturn && toNumber(input.outputVatAmount) > 0)
				throw new BadRequestException("A return-credit settlement does not reverse VAT again.")
			await this.assertRefundVat(invoice, outputVat, input.refundAmount, undefined, false, tx)
			const [created] = await tx
				.insert(refundTransactions)
				.values({
					salesInvoiceId: invoice.id,
					refundNo: `RF-REQ-${randomUUID()}`,
					refundMethod: input.refundMethod,
					reason: encodeRefundMetadata({
						protocol: "invoice-refund-v1",
						linkedReturnRef: input.linkedReturnRef?.trim() ?? null,
						requestId: input.requestId ?? null,
						requestHash: input.requestId ? requestHash : null,
						reason: input.refundReason.trim(),
						humanNotes: input.notes ?? null,
					}),
					refundAmount: toMoney(input.refundAmount),
					outputVatAmount: toMoney(outputVat),
					processedById: actorId,
					approvedById: toNumber(input.refundAmount) < this.approvalThreshold ? actorId : null,
					refundedAt: new Date(0),
					createdAt: new Date(),
				})
				.returning()
			if (!created) throw new BadRequestException("Failed to create refund request.")
			if (selectedReturn)
				await this.persistReturnLink(selectedReturn, created.id, invoice.id, workspace, tx)
			await tx
				.update(refundTransactions)
				.set({ refundNo: refundNo(created.id) })
				.where(and(eq(refundTransactions.id, created.id), this.refundScope(workspace, tx)))
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "create",
					entityId: String(created.id),
					activity: `Requested refund ${refundNo(created.id)} for ${invoiceDocumentNo(invoice)}`,
					note: input.notes,
				},
				tx
			)
			return created.id
		})
		return this.get(id, actorId)
	}

	async update(input: RefundUpdateInput, actorId: string): Promise<RefundOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const source = await this.getRefundRow(input.id, workspace, tx)
			const invoice = await this.getInvoice(source.salesInvoiceId, workspace, tx, true)
			const existing = await this.getRefundRow(input.id, workspace, tx, true)
			if (refundMetadata(existing.reason)?.requestId)
				throw new BadRequestException(
					"Review and reject this request, then use a new request ID to change refund details."
				)

			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The refund invoice changed. Reload before continuing.")
			if (
				existing.refundedAt.getTime() > 0 ||
				isRejectedReason(existing.reason) ||
				existing.approvedById !== null
			)
				throw new BadRequestException("Only pending refund requests can be edited.")
			await this.validateInvoiceReferences(invoice, workspace, tx)
			await this.validateRefundReferences(existing, invoice, workspace, tx)
			const currentReturn = await this.getLinkedReturn(existing.id, invoice.id, workspace, tx)
			const selectedReturn =
				input.linkedReturnRef === undefined
					? currentReturn
					: input.linkedReturnRef.trim()
						? await this.selectLinkedReturn(
								input.linkedReturnRef,
								invoice.id,
								workspace,
								tx,
								existing.id
							)
						: null
			if (currentReturn && currentReturn.id !== selectedReturn?.id) {
				if (currentReturn.returnedAt.getTime() > 0)
					throw new BadRequestException("A posted return's refund link cannot be changed.")
				await tx
					.update(salesReturns)
					.set({ linkedRefundId: null })
					.where(
						and(eq(salesReturns.id, currentReturn.id), eq(salesReturns.salesInvoiceId, invoice.id))
					)
			}
			if (selectedReturn)
				await this.persistReturnLink(selectedReturn, existing.id, invoice.id, workspace, tx)
			const amount = input.refundAmount ?? toNumber(existing.refundAmount)
			if (amount <= 0) throw new BadRequestException("Refund amount must be positive.")
			if (
				amount >
				(await this.getRefundableBalance(
					invoice.id,
					workspace,
					input.id,
					false,
					tx,
					selectedReturn
				)) +
					0.009
			)
				throw new BadRequestException("Refund amount exceeds refundable balance.")
			const outputVat = selectedReturn
				? 0
				: (input.outputVatAmount ??
					(Math.abs(amount - toNumber(existing.refundAmount)) > 0.009
						? this.computeProportionalVat({
								invoiceNet: toNumber(existing.refundAmount),
								invoiceVat: toNumber(existing.outputVatAmount),
								refundAmount: amount,
							})
						: toNumber(existing.outputVatAmount)))
			if (selectedReturn && toNumber(input.outputVatAmount) > 0)
				throw new BadRequestException("A return-credit settlement does not reverse VAT again.")
			await this.assertRefundVat(invoice, outputVat, amount, existing.id, false, tx)
			await tx
				.update(refundTransactions)
				.set({
					reason: input.refundReason?.trim() || existing.reason,
					refundMethod: input.refundMethod ?? existing.refundMethod,
					refundAmount: toMoney(amount),
					outputVatAmount: toMoney(outputVat),
				})
				.where(and(eq(refundTransactions.id, input.id), this.refundScope(workspace, tx)))
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "update",
					entityId: String(input.id),
					activity: `Updated refund ${existing.refundNo}`,
					note: input.notes,
				},
				tx
			)
		})
		return this.get(input.id, actorId)
	}

	async approve(input: RefundApproveInput, actorId: string): Promise<RefundOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const source = await this.getRefundRow(input.id, workspace, tx)
			const invoice = await this.getInvoice(source.salesInvoiceId, workspace, tx, true)
			const existing = await this.getRefundRow(input.id, workspace, tx, true)
			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The refund invoice changed. Reload before continuing.")
			if (existing.refundedAt.getTime() > 0)
				throw new BadRequestException("Refund is already posted.")
			if (existing.approvedById !== null)
				throw new BadRequestException("Refund request is already approved.")
			if (isRejectedReason(existing.reason))
				throw new BadRequestException("Rejected refund request cannot be approved.")
			await this.validateInvoiceReferences(invoice, workspace, tx)
			await this.validateRefundReferences(existing, invoice, workspace, tx)
			await tx
				.update(refundTransactions)
				.set({ approvedById: actorId })
				.where(and(eq(refundTransactions.id, input.id), this.refundScope(workspace, tx)))
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "update",
					entityId: String(input.id),
					activity: `Approved refund ${existing.refundNo}`,
					note: input.notes,
				},
				tx
			)
		})
		return this.get(input.id, actorId)
	}

	async reject(input: RefundRejectInput, actorId: string): Promise<RefundOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const source = await this.getRefundRow(input.id, workspace, tx)
			const invoice = await this.getInvoice(source.salesInvoiceId, workspace, tx, true)
			const existing = await this.getRefundRow(input.id, workspace, tx, true)
			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The refund invoice changed. Reload before continuing.")
			if (isRejectedReason(existing.reason)) return
			if (existing.refundedAt.getTime() > 0)
				throw new BadRequestException("Posted refund cannot be rejected.")
			await this.validateInvoiceReferences(invoice, workspace, tx)
			await this.validateRefundReferences(existing, invoice, workspace, tx)
			const reason =
				input.reason?.trim() || stripRejectedPrefix(existing.reason) || "Rejected by approver"
			const linkedReturn = await this.getLinkedReturn(existing.id, invoice.id, workspace, tx)
			if (linkedReturn)
				await tx
					.update(salesReturns)
					.set({ linkedRefundId: null })
					.where(
						and(
							eq(salesReturns.id, linkedReturn.id),
							eq(salesReturns.salesInvoiceId, invoice.id),
							eq(salesReturns.linkedRefundId, existing.id)
						)
					)
			await tx
				.update(refundTransactions)
				.set({
					approvedById: null,
					reason: refundMetadata(existing.reason)
						? encodeRefundMetadata(
								{
									...refundMetadata(existing.reason)!,
									humanNotes: [refundMetadata(existing.reason)!.humanNotes, `Rejection: ${reason}`]
										.filter(Boolean)
										.join("\n"),
								},
								true
							)
						: `${REJECTED_PREFIX} ${reason}`,
				})
				.where(and(eq(refundTransactions.id, input.id), this.refundScope(workspace, tx)))
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "update",
					entityId: String(input.id),
					activity: `Rejected refund ${existing.refundNo}`,
					note: input.reason,
				},
				tx
			)
		})
		return this.get(input.id, actorId)
	}

	async post(input: RefundPostInput, actorId: string): Promise<RefundOutput> {
		await this.requireWorkspace(actorId, true)
		await this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, true, tx)
			const source = await this.getRefundRow(input.id, workspace, tx)
			const invoice = await this.getInvoice(source.salesInvoiceId, workspace, tx, true)
			const existing = await this.getRefundRow(input.id, workspace, tx, true)
			if (existing.salesInvoiceId !== invoice.id)
				throw new BadRequestException("The refund invoice changed. Reload before continuing.")
			await this.validateInvoiceReferences(invoice, workspace, tx)
			await this.validateRefundReferences(existing, invoice, workspace, tx)
			if (existing.refundedAt.getTime() > 0) return
			if (isRejectedReason(existing.reason))
				throw new BadRequestException("Rejected refund requests cannot be posted.")
			if (
				toNumber(existing.refundAmount) >= this.approvalThreshold &&
				existing.approvedById === null
			)
				throw new BadRequestException("Approval is required for this refund amount threshold.")
			this.assertInvoiceCanBeRefunded(invoice)
			if (existing.refundMethod === "credit")
				throw new BadRequestException("Credit stays on account; it is not a tender refund.")
			const linkedReturn = await this.getLinkedReturn(existing.id, invoice.id, workspace, tx)
			if (!linkedReturn)
				throw new BadRequestException("Select a posted credit memo before recording a refund.")
			if (linkedReturn.returnedAt.getTime() <= 0)
				throw new BadRequestException(
					"Post the linked sales return before settling its customer credit."
				)
			if (
				toNumber(existing.refundAmount) >
				(await this.getRefundableBalance(invoice.id, workspace, input.id, true, tx, linkedReturn)) +
					0.009
			)
				throw new BadRequestException("Refund amount exceeds remaining refundable balance.")
			await this.assertRefundVat(
				invoice,
				existing.outputVatAmount,
				existing.refundAmount,
				existing.id,
				true,
				tx
			)
			if (linkedReturn && toNumber(existing.outputVatAmount) > 0)
				throw new BadRequestException("A return-credit settlement does not reverse VAT again.")
			const entryId = await this.createRefundReversalEntry(
				tx,
				invoice,
				existing,
				actorId,
				Boolean(linkedReturn)
			)
			await this.getOwnedJournal(
				entryId,
				invoice,
				workspace,
				tx,
				"refund-transactions",
				existing.id
			)
			const amount = toNumber(existing.refundAmount)
			const newPaid = Math.max(toNumber(invoice.amountPaid) - amount, 0)
			const financial = await this.refundFinancialState(invoice, workspace, tx)
			const effectiveTotal = Math.max(
				toNumber(invoice.netAmount) -
					financial.postedReturns -
					financial.postedStandaloneRefunds -
					(linkedReturn ? 0 : amount),
				0
			)
			const newBalance = Math.max(effectiveTotal - newPaid, 0)
			const status =
				effectiveTotal <= 0.009 && newPaid <= 0.009
					? "refunded"
					: newBalance <= 0.009
						? "paid"
						: newPaid > 0.009
							? "partially_paid"
							: "posted"
			await tx
				.update(refundTransactions)
				.set({ reversalJournalEntryId: entryId, refundedAt: new Date() })
				.where(and(eq(refundTransactions.id, input.id), this.refundScope(workspace, tx)))
			await tx
				.update(salesInvoices)
				.set({
					amountPaid: toMoney(newPaid),
					balanceDue: toMoney(newBalance),
					status,
					updatedAt: new Date(),
				})
				.where(and(eq(salesInvoices.id, invoice.id), this.invoiceScope(workspace)))
			await createPostedAdjustmentDocument(tx, {
				companyId: workspace.companyId,
				branchId: invoice.branchId,
				terminalId: invoice.terminalId,
				sourceModule: "refund-transactions",
				sourceRecordId: existing.id,
				documentType: "refund",
				originalInvoice: invoice,
				journalEntryId: entryId,
				issuedById: actorId,
				reason: humanRefundReason(existing.reason),
				adjustmentAmount: existing.refundAmount,
				outputVatAmount: existing.outputVatAmount,
				resultingBalance: toMoney(newBalance),
				approvedById: existing.approvedById,
				refundMethod: existing.refundMethod,
				notes: input.notes,
			})
			await this.documentArchive.captureInvoice(tx, invoice.id, "invoice_refunded", actorId)
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					terminalId: invoice.terminalId,
					userId: actorId,
					action: "refund",
					entityId: String(input.id),
					activity: `Posted refund ${existing.refundNo} and updated ${invoiceDocumentNo(invoice)}`,
					note: input.notes,
					reference: invoiceDocumentNo(invoice),
				},
				tx
			)
			await this.writeAudit(
				{
					companyId: workspace.companyId,
					branchId: invoice.branchId,
					userId: actorId,
					action: "export",
					entityId: String(input.id),
					activity: `Included refund ${existing.refundNo} in BIR/sales reports`,
				},
				tx
			)
		})
		return this.get(input.id, actorId)
	}

	private async hydrate(rows: RefundRow[], workspace: RefundWorkspace): Promise<RefundOutput[]> {
		if (rows.length === 0) return []

		const invoiceIds = Array.from(new Set(rows.map(row => row.salesInvoiceId)))
		const invoices = await this.db
			.select()
			.from(salesInvoices)
			.where(and(inArray(salesInvoices.id, invoiceIds), this.invoiceScope(workspace)))
		const invoiceMap = new Map(invoices.map(invoice => [invoice.id, invoice]))

		for (const row of rows) {
			const invoice = invoiceMap.get(row.salesInvoiceId)
			if (!invoice) throw new NotFoundException(`Sales invoice #${row.salesInvoiceId} not found.`)
			await this.validateInvoiceReferences(invoice, workspace, this.db)
			await this.validateRefundReferences(row, invoice, workspace, this.db)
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
					.where(
						and(inArray(customers.id, customerIds), eq(customers.companyId, workspace.companyId))
					)
			: []
		const customerMap = new Map(customerRows.map(customer => [customer.id, customer.name]))

		const returnRows = await this.db
			.select({
				salesInvoiceId: salesReturns.salesInvoiceId,
				returnNo: salesReturns.returnNo,
				linkedRefundId: salesReturns.linkedRefundId,
			})
			.from(salesReturns)
			.where(inArray(salesReturns.salesInvoiceId, invoiceIds))
		const returnMap = new Map<number, string>()
		for (const row of returnRows) {
			await this.validateLinkedReturn(row.returnNo, row.salesInvoiceId, workspace, this.db)
			if (row.linkedRefundId !== null) returnMap.set(row.linkedRefundId, row.returnNo)
		}

		const reversalIds = rows
			.map(row => row.reversalJournalEntryId)
			.filter((id): id is number => typeof id === "number")
		const reversalEntries = reversalIds.length
			? await this.db
					.select({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
					.from(glJournalEntries)
					.where(
						and(
							inArray(glJournalEntries.id, reversalIds),
							eq(glJournalEntries.companyId, workspace.companyId),
							workspace.branchId !== null
								? eq(glJournalEntries.branchId, workspace.branchId)
								: undefined
						)
					)
			: []
		const reversalMap = new Map(reversalEntries.map(entry => [entry.id, entry.referenceNo]))
		const documents = await this.db
			.select({
				id: adjustmentDocuments.id,
				sourceRecordId: adjustmentDocuments.sourceRecordId,
				documentNo: adjustmentDocuments.documentNo,
			})
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.sourceModule, "refund-transactions"),
					eq(adjustmentDocuments.companyId, workspace.companyId),
					workspace.branchId !== null
						? eq(adjustmentDocuments.branchId, workspace.branchId)
						: undefined,
					inArray(
						adjustmentDocuments.sourceRecordId,
						rows.map(row => String(row.id))
					)
				)
			)
		const documentMap = new Map(documents.map(document => [document.sourceRecordId, document]))

		return Promise.all(
			rows.map(async row => {
				const invoice = invoiceMap.get(row.salesInvoiceId)
				if (!invoice)
					throw new NotFoundException(
						`Invoice ${row.salesInvoiceId} not found for refund ${row.id}.`
					)

				let approvalStatus: ApprovalStatus = "pending"
				if (row.refundedAt.getTime() > 0) approvalStatus = "posted"
				else if (row.approvedById !== null) approvalStatus = "approved"
				else if (isRejectedReason(row.reason)) approvalStatus = "rejected"

				const linkedReturn = await this.getLinkedReturn(row.id, invoice.id, workspace, this.db)
				const refundableBalance = linkedReturn
					? Math.max(
							(await this.getRefundableBalance(
								invoice.id,
								workspace,
								row.id,
								false,
								this.db,
								linkedReturn
							)) - (row.refundedAt.getTime() <= 0 ? toNumber(row.refundAmount) : 0),
							0
						)
					: await this.getRefundableBalance(invoice.id, workspace)

				return {
					id: row.id,
					refundNo: row.refundNo,
					salesInvoiceId: row.salesInvoiceId,
					originalReceiptNo: invoiceDocumentNo(invoice),
					originalInvoiceDate: toTimestamp(invoice.transactionDate),
					originalSaleReference: invoice.transactionNo,
					customerName: invoice.customerId ? (customerMap.get(invoice.customerId) ?? null) : null,
					terminalId: invoice.terminalId,
					branchId: invoice.branchId,
					refundReason: humanRefundReason(row.reason),
					refundMethod: row.refundMethod,
					refundAmount: toMoney(row.refundAmount),
					outputVatAmount: toMoney(row.outputVatAmount),
					tenderReversalAmount: toMoney(row.refundAmount),
					linkedReturnRef:
						returnMap.get(row.id) ?? refundMetadata(row.reason)?.linkedReturnRef ?? null,
					requestedById: row.processedById,
					approvedById: row.approvedById,
					approvalStatus,
					postingStatus: approvalStatus === "posted" ? "posted" : "unposted",
					reversalJournalEntryId: row.reversalJournalEntryId,
					reversalJournalRef: row.reversalJournalEntryId
						? (reversalMap.get(row.reversalJournalEntryId) ?? null)
						: null,
					adjustmentDocumentId: documentMap.get(String(row.id))?.id ?? null,
					adjustmentDocumentNo: documentMap.get(String(row.id))?.documentNo ?? null,
					originalNetAmount: toMoney(invoice.netAmount),
					refundableBalance: toMoney(refundableBalance),
					notes:
						refundMetadata(row.reason)?.humanNotes ??
						(approvalStatus === "rejected" ? humanRefundReason(row.reason) : null),
					createdAt: toTimestamp(row.createdAt),
					refundedAt: toTimestamp(row.refundedAt),
				}
			})
		)
	}

	private async createRefundReversalEntry(
		tx: any,
		invoice: typeof salesInvoices.$inferSelect,
		refundRow: RefundRow,
		postedById: string | null,
		settleReturnCredit = false
	) {
		const now = new Date()
		const lines = settleReturnCredit
			? [
					{
						accountCode: "1100",
						debit: toNumber(refundRow.refundAmount),
						credit: 0,
						memo: "Settle sales return customer credit",
					},
					{
						accountCode: refundRow.refundMethod === "cash" ? "1010" : "1020",
						debit: 0,
						credit: toNumber(refundRow.refundAmount),
						memo: "Cash / bank refund settlement",
					},
				]
			: buildRefundPostingLines({
					amount: refundRow.refundAmount,
					outputVat: refundRow.outputVatAmount,
					method: refundRow.refundMethod,
				})
		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			terminalId: invoice.terminalId,
			customerId: invoice.customerId,
			entryDate: now,
			sourceModule: "refund-transactions",
			sourceDocumentType: "refund_transaction",
			sourceDocumentId: String(refundRow.id),
			sourceReference: refundRow.refundNo,
			description: `Refund reversal for ${invoiceDocumentNo(invoice)}`,
			postedById,
			lines: await Promise.all(
				lines.map(async line => ({
					primaryAccountId: await this.getPostingAccountId(
						tx,
						invoice.companyId,
						line.accountCode,
						line.memo
					),
					debit: line.debit,
					credit: line.credit,
					memo: line.memo,
				}))
			),
		})

		const [customer] = invoice.customerId
			? await tx
					.select({ name: customers.name, tin: customers.tin, address: customers.address })
					.from(customers)
					.where(
						and(eq(customers.id, invoice.customerId), eq(customers.companyId, invoice.companyId))
					)
					.limit(1)
			: []
		const [originalReceipt] = await tx
			.select({ id: looseleafSourceDocuments.id })
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.companyId, invoice.companyId),
					invoice.branchId !== null
						? eq(looseleafSourceDocuments.branchId, invoice.branchId)
						: isNull(looseleafSourceDocuments.branchId),
					eq(looseleafSourceDocuments.journalKind, "cash_receipts"),
					eq(looseleafSourceDocuments.invoiceNo, invoiceDocumentNo(invoice))
				)
			)
			.orderBy(desc(looseleafSourceDocuments.id))
			.limit(1)
		await tx.insert(looseleafSourceDocuments).values({
			companyId: invoice.companyId,
			branchId: invoice.branchId,
			documentType: "sale",
			journalKind: "cash_receipts",
			documentDate: now,
			partyTin: customer?.tin ?? null,
			partyName: customer?.name ?? "Walk-in Customer",
			partyAddress: customer?.address ?? null,
			invoiceNo: invoiceDocumentNo(invoice),
			referenceNo: refundRow.refundNo,
			sourceModule: "refund-transactions",
			sourceRecordId: String(refundRow.id),
			postingStatus: "posted",
			canonicalJournalEntryId: canonical.journalEntryId,
			reversalOfId: originalReceipt?.id ?? null,
			description: `Cash/tender refund for ${invoiceDocumentNo(invoice)}`,
			taxTreatment: settleReturnCredit
				? "tax_exempt"
				: toNumber(invoice.vatableAmount) > 0
					? "vatable"
					: toNumber(invoice.zeroRatedAmount) > 0
						? "zero_rated"
						: "tax_exempt",
			grossAmount: toMoney(-Math.abs(toNumber(refundRow.refundAmount))),
			vatRate:
				settleReturnCredit || toNumber(refundRow.outputVatAmount) === 0 ? "0.000000" : "0.120000",
			createdById: postedById,
		})

		return canonical.journalEntryId
	}

	private assertInvoiceCanBeRefunded(invoice: typeof salesInvoices.$inferSelect) {
		if (!invoice) throw new NotFoundException("Original transaction is required.")
		if (invoice.status === "voided") {
			throw new BadRequestException("Voided transactions are not eligible for refund.")
		}
		if (!["paid", "partially_paid", "refunded"].includes(invoice.status)) {
			throw new BadRequestException("Source transaction is not eligible for refund.")
		}
		if (toNumber(invoice.amountPaid) <= 0.009) {
			throw new BadRequestException(
				"A cash/tender refund requires a posted customer payment. Use Sales Return for an unpaid invoice."
			)
		}
	}

	private async refundFinancialState(
		invoice: typeof salesInvoices.$inferSelect,
		workspace: RefundWorkspace,
		client: any
	) {
		const returns: (typeof salesReturns.$inferSelect)[] = await client
			.select()
			.from(salesReturns)
			.where(
				and(
					eq(salesReturns.salesInvoiceId, invoice.id),
					inArray(
						salesReturns.salesInvoiceId,
						client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
		const refunds: RefundRow[] = await client
			.select()
			.from(refundTransactions)
			.where(eq(refundTransactions.salesInvoiceId, invoice.id))
		const activeReturns = returns.filter(row => !isRejectedReason(row.reason))
		const activeRefunds = refunds.filter(row => !isRejectedReason(row.reason))
		const postedPairedIds = new Set(
			activeReturns
				.filter(row => row.returnedAt?.getTime() > 0 && row.reversalJournalEntryId !== null)
				.map(row => row.linkedRefundId)
				.filter((id): id is number => id !== null)
		)
		const pairedIds = new Set(
			activeReturns.map(row => row.linkedRefundId).filter((id): id is number => id !== null)
		)
		return {
			activeReturns,
			activeRefunds,
			pairedIds,
			postedReturns: activeReturns
				.filter(row => row.returnedAt?.getTime() > 0 && row.reversalJournalEntryId !== null)
				.reduce((total, row) => total + toNumber(row.returnAmount), 0),
			postedStandaloneRefunds: activeRefunds
				.filter(
					row =>
						row.refundedAt.getTime() > 0 &&
						row.reversalJournalEntryId !== null &&
						!postedPairedIds.has(row.id)
				)
				.reduce((total, row) => total + toNumber(row.refundAmount), 0),
		}
	}

	/**
	 * The two caps on a refund linked to a posted credit memo (CRD-5): the
	 * recorded tender left to refund (posted payments, less withholding and the
	 * effective charge, settled and pending refunds) and the memo's remaining
	 * credit. Extracted unchanged from `getRefundableBalance`.
	 */
	private async linkedRefundCaps(
		invoice: Awaited<ReturnType<RefundTransactionsService["getInvoice"]>>,
		workspace: RefundWorkspace,
		client: any,
		state: Awaited<ReturnType<RefundTransactionsService["refundFinancialState"]>>,
		linked: typeof salesReturns.$inferSelect,
		excludeRefundId?: number
	) {
		const payments: (typeof salesPayments.$inferSelect)[] = await client
			.select()
			.from(salesPayments)
			.where(
				and(
					eq(salesPayments.salesInvoiceId, invoice.id),
					eq(salesPayments.status, "posted"),
					isNull(salesPayments.reversalJournalEntryId),
					isNotNull(salesPayments.canonicalJournalEntryId)
				)
			)
		let tender = 0n,
			withholding = 0n
		for (const payment of payments) {
			if (!payment.canonicalJournalEntryId)
				throw new BadRequestException("The original payment has no verified posting evidence.")
			await this.getOwnedJournal(
				payment.canonicalJournalEntryId,
				invoice,
				workspace,
				client,
				"payments",
				payment.id
			)
			if (payment.paymentMethod !== "credit") tender += this.moneyCents(payment.amount)
			if (payment.ewalletProvider?.trim().startsWith("{")) {
				let meta: { withholdingApplied?: unknown }
				try {
					meta = JSON.parse(payment.ewalletProvider)
				} catch {
					throw new BadRequestException(
						"The original payment evidence needs review before refunding tender."
					)
				}
				if (meta.withholdingApplied !== undefined)
					withholding += this.moneyCents(String(meta.withholdingApplied))
			}
		}
		const postedRefunds = state.activeRefunds.filter(
			row => row.refundedAt.getTime() > 0 && row.reversalJournalEntryId !== null
		)
		const settled = postedRefunds.reduce((sum, row) => sum + this.moneyCents(row.refundAmount), 0n)
		const pending = state.activeRefunds
			.filter(row => row.id !== excludeRefundId && row.refundedAt.getTime() <= 0)
			.reduce((sum, row) => sum + this.moneyCents(row.refundAmount), 0n)
		const postedReturns = state.activeReturns.filter(
			row => row.returnedAt.getTime() > 0 && row.reversalJournalEntryId !== null
		)
		const postedLinkedIds = new Set(
			postedReturns.map(row => row.linkedRefundId).filter((id): id is number => id !== null)
		)
		const effective =
			this.moneyCents(invoice.netAmount) -
			postedReturns.reduce((sum, row) => sum + this.moneyCents(row.returnAmount), 0n) -
			postedRefunds
				.filter(row => !postedLinkedIds.has(row.id))
				.reduce((sum, row) => sum + this.moneyCents(row.refundAmount), 0n)
		const charge = effective > withholding ? effective - withholding : 0n
		const overpayment = tender - settled - charge - pending
		const alreadySettled = postedRefunds.find(row => row.id === linked.linkedRefundId)
		const memoRemaining =
			this.moneyCents(linked.returnAmount) -
			(alreadySettled ? this.moneyCents(alreadySettled.refundAmount) : 0n)
		return { overpayment, memoRemaining }
	}

	/**
	 * CRD-5: the server's caps for a refund linked to [linkedReturnRef] before
	 * it is requested (`invoiceCredits.refundableBalance`). Read-only: the
	 * transaction only takes the same row locks as a request's checks.
	 */
	async refundableFor(input: { salesInvoiceId: number; linkedReturnRef: string }, actorId: string) {
		await this.requireWorkspace(actorId)
		return this.db.transaction(async tx => {
			const workspace = await this.requireWorkspace(actorId, false, tx)
			const invoice = await this.getInvoice(input.salesInvoiceId, workspace, tx)
			const linked = await this.selectLinkedReturn(input.linkedReturnRef, invoice.id, workspace, tx)
			if (linked.returnedAt.getTime() <= 0 || !linked.reversalJournalEntryId)
				throw new BadRequestException("Post the linked credit memo before recording its refund.")
			const state = await this.refundFinancialState(invoice, workspace, tx)
			const { overpayment, memoRemaining } = await this.linkedRefundCaps(
				invoice,
				workspace,
				tx,
				state,
				linked
			)
			const tender = overpayment > 0n ? overpayment : 0n
			const credit = memoRemaining > 0n ? memoRemaining : 0n
			return {
				salesInvoiceId: invoice.id,
				linkedReturnRef: linked.returnNo,
				maximum: toMoney(Number(tender < credit ? tender : credit) / 100),
				creditRemaining: toMoney(Number(credit) / 100),
				refundableTender: toMoney(Number(tender) / 100),
			}
		})
	}

	private async getRefundableBalance(
		salesInvoiceId: number,
		workspace: RefundWorkspace,
		excludeRefundId?: number,
		posting = false,
		client: any = this.db,
		selectedReturn?: typeof salesReturns.$inferSelect | null
	) {
		const invoice = await this.getInvoice(salesInvoiceId, workspace, client)
		const state = await this.refundFinancialState(invoice, workspace, client)
		const linked =
			selectedReturn ??
			(excludeRefundId
				? state.activeReturns.find(row => row.linkedRefundId === excludeRefundId)
				: undefined)
		if (linked) {
			if (isRejectedReason(linked.reason))
				throw new BadRequestException("The linked credit memo was rejected.")
			if (linked.returnedAt.getTime() <= 0 || !linked.reversalJournalEntryId) return 0
			const { overpayment, memoRemaining } = await this.linkedRefundCaps(
				invoice,
				workspace,
				client,
				state,
				linked,
				excludeRefundId
			)
			const available = overpayment < memoRemaining ? overpayment : memoRemaining
			return Number(available > 0n ? available : 0n) / 100
		}
		// A cash return must explicitly settle its posted customer credit. It must
		// never generate another revenue/VAT reversal through an unlinked refund.
		if (state.postedReturns > 0.009) return 0
		const pending = posting
			? 0
			: state.activeRefunds
					.filter(row => row.id !== excludeRefundId && row.refundedAt.getTime() <= 0)
					.reduce((total, row) => total + toNumber(row.refundAmount), 0)
		const consumedSales =
			state.activeReturns
				.filter(
					row => !posting || (row.returnedAt.getTime() > 0 && row.reversalJournalEntryId !== null)
				)
				.reduce((total, row) => total + toNumber(row.returnAmount), 0) +
			state.activeRefunds
				.filter(
					row =>
						row.id !== excludeRefundId &&
						!state.pairedIds.has(row.id) &&
						(!posting || (row.refundedAt.getTime() > 0 && row.reversalJournalEntryId !== null))
				)
				.reduce((total, row) => total + toNumber(row.refundAmount), 0)
		return Math.max(
			Math.min(toNumber(invoice.amountPaid) - pending, toNumber(invoice.netAmount) - consumedSales),
			0
		)
	}

	private computeProportionalVat(input: {
		invoiceNet: number
		invoiceVat: number
		refundAmount: number
	}) {
		if (input.invoiceNet <= 0 || input.invoiceVat <= 0 || input.refundAmount <= 0) return 0
		return round2((input.refundAmount / input.invoiceNet) * input.invoiceVat)
	}

	private async assertRefundVat(
		invoice: typeof salesInvoices.$inferSelect,
		outputVat: string | number,
		amount: string | number,
		excludeRefundId: number | undefined,
		posting: boolean,
		client: any
	) {
		const vat = Number(outputVat)
		if (!Number.isFinite(vat) || vat < 0 || vat > toNumber(amount) + 0.009)
			throw new BadRequestException("Refund VAT must be between zero and the refund amount.")
		// The invoice's recorded VAT is the authority, including historical VAT
		// invoices issued before a company's registration changed to NON-VAT.
		const otherRefunds: Pick<
			RefundRow,
			"id" | "reason" | "refundedAt" | "outputVatAmount" | "reversalJournalEntryId"
		>[] = await client
			.select({
				id: refundTransactions.id,
				reason: refundTransactions.reason,
				refundedAt: refundTransactions.refundedAt,
				outputVatAmount: refundTransactions.outputVatAmount,
				reversalJournalEntryId: refundTransactions.reversalJournalEntryId,
			})
			.from(refundTransactions)
			.where(eq(refundTransactions.salesInvoiceId, invoice.id))
		const consumed = otherRefunds.reduce((total, row) => {
			if (row.id === excludeRefundId || isRejectedReason(row.reason)) return total
			if (posting && (row.refundedAt.getTime() <= 0 || row.reversalJournalEntryId === null))
				return total
			return total + toNumber(row.outputVatAmount)
		}, 0)
		const returns: (typeof salesReturns.$inferSelect)[] = await client
			.select()
			.from(salesReturns)
			.where(eq(salesReturns.salesInvoiceId, invoice.id))
		const returnVat = returns
			.filter(
				row =>
					!isRejectedReason(row.reason) &&
					(!posting || (row.returnedAt?.getTime() > 0 && row.reversalJournalEntryId !== null))
			)
			.reduce((total, row) => total + toNumber(row.outputVatAmount), 0)
		const remaining = Math.max(toNumber(invoice.outputVatAmount) - consumed - returnVat, 0)
		if (vat > remaining + 0.009)
			throw new BadRequestException("Refund VAT exceeds the invoice's remaining recorded VAT.")
	}

	private async writeAudit(
		input: {
			companyId: string | null
			branchId: number | null
			terminalId?: number | null
			userId: string | null
			action: "create" | "update" | "refund" | "export"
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
			module: "refund-transactions",
			entityName: "refund_transaction",
			entityId: input.entityId,
			activity: input.activity,
			reference: input.reference,
			newValues: input.note ? { note: input.note } : null,
		})
	}

	private moneyCents(value: string | number): bigint {
		const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value))
		if (!match)
			throw new BadRequestException(
				"Refund evidence must contain nonnegative amounts with at most two decimal places."
			)
		return BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"))
	}

	private async getPostingAccountId(
		tx: any,
		companyId: string,
		accountCode: string,
		purpose: string
	) {
		if (accountCode === "1020") {
			await tx
				.insert(chartOfAccounts)
				.values({
					companyId,
					accountCode: "1020",
					accountName: "Cash in Bank",
					accountType: "asset",
					normalBalance: "debit",
					isActive: true,
					isPostingAccount: true,
				})
				.onConflictDoNothing()
		}
		const [account] = await tx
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
		if (
			!account ||
			(accountCode === "1020" &&
				(account.accountType !== "asset" || account.normalBalance !== "debit"))
		) {
			throw new BadRequestException(
				`Refund posting blocked: active account ${accountCode} is required for ${purpose}.`
			)
		}
		return account.id
	}

	private async requireWorkspace(
		actorId: string,
		write = false,
		client: any = this.db
	): Promise<RefundWorkspace> {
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
		// Hold the current assignment through a write transaction, so reassignment cannot
		// race the owned invoice/refund checks and posting side effects.
		const [homeWorkspaceUser] = await (write && client !== this.db ? query.for("share") : query)
		const current = workspaceUser(actor.id, homeWorkspaceUser)
		if (
			!current ||
			(write && !canWriteCompanyAccounting({ ...current, companyId: actor.companyId }))
		)
			throw new ForbiddenException("The account's company assignment is unavailable.")
		await assertActionPageAccess(
			{ ...actor, ...current },
			{ routes: ["/accounting/sales-invoice"] },
			{}
		)
		const { branchId } = await resolveCompanyBranchScope(
			{ ...actor, ...current, companyId: actor.companyId },
			{ write },
			client
		)
		return {
			actorId: actor.id,
			companyId: actor.companyId,
			branchId,
		}
	}

	private invoiceScope(workspace: RefundWorkspace) {
		return and(
			eq(salesInvoices.companyId, workspace.companyId),
			workspace.branchId !== null ? eq(salesInvoices.branchId, workspace.branchId) : undefined
		)
	}

	private refundScope(workspace: RefundWorkspace, client: any = this.db) {
		return inArray(
			refundTransactions.salesInvoiceId,
			client
				.select({ id: salesInvoices.id })
				.from(salesInvoices)
				.where(this.invoiceScope(workspace))
		)
	}

	private async getInvoice(
		id: number,
		workspace: RefundWorkspace,
		client: any = this.db,
		lock = false
	) {
		const query = client
			.select()
			.from(salesInvoices)
			.where(and(eq(salesInvoices.id, id), this.invoiceScope(workspace)))
			.limit(1)
		const [invoice] = await (lock ? query.for("update") : query)
		if (!invoice) throw new NotFoundException(`Sales invoice #${id} not found.`)
		return invoice as typeof salesInvoices.$inferSelect
	}

	private async getRefundRow(
		id: number,
		workspace: RefundWorkspace,
		client: any = this.db,
		lock = false
	): Promise<RefundRow> {
		const query = client
			.select()
			.from(refundTransactions)
			.where(and(eq(refundTransactions.id, id), this.refundScope(workspace, client)))
			.limit(1)
		const [row] = await (lock ? query.for("update") : query)
		if (!row) throw new NotFoundException(`Refund transaction #${id} not found.`)
		return row
	}

	private async getOwnedJournal(
		id: number,
		invoice: typeof salesInvoices.$inferSelect,
		workspace: RefundWorkspace,
		client: any,
		sourceModule: string,
		sourceId: number
	) {
		const [entry] = await client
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
		return entry
	}

	private async validateInvoiceReferences(
		invoice: typeof salesInvoices.$inferSelect,
		workspace: RefundWorkspace,
		client: any
	) {
		if (invoice.customerId !== null) {
			const [row] = await client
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
			const [row] = await client
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, invoice.branchId), eq(branches.companyId, workspace.companyId)))
				.limit(1)
			if (!row) throw new NotFoundException("The invoice branch is unavailable in this workspace.")
		}
		if (invoice.terminalId !== null) {
			const [row] = await client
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
				client,
				"sales-invoice",
				invoice.id
			)
	}

	private async getLinkedReturn(
		refundId: number,
		invoiceId: number,
		workspace: RefundWorkspace,
		client: any
	) {
		const rows: (typeof salesReturns.$inferSelect)[] = await client
			.select()
			.from(salesReturns)
			.where(eq(salesReturns.linkedRefundId, refundId))
		if (rows.length > 1) throw new BadRequestException("A refund can settle only one sales return.")
		const row = rows[0]
		if (!row) return null
		if (row.salesInvoiceId !== invoiceId)
			throw new NotFoundException("The linked sales return is unavailable for this invoice.")
		await this.validateLinkedReturn(row.returnNo, invoiceId, workspace, client)
		if (row.returnedAt.getTime() > 0) {
			if (!row.reversalJournalEntryId)
				throw new BadRequestException("The linked return has no posted journal.")
			const invoice = await this.getInvoice(invoiceId, workspace, client)
			await this.getOwnedJournal(
				row.reversalJournalEntryId,
				invoice,
				workspace,
				client,
				"sales-returns",
				row.id
			)
		}
		return row
	}

	private async selectLinkedReturn(
		reference: string,
		invoiceId: number,
		workspace: RefundWorkspace,
		client: any,
		refundId?: number
	) {
		await this.validateLinkedReturn(reference, invoiceId, workspace, client)
		const [row]: (typeof salesReturns.$inferSelect)[] = await client
			.select()
			.from(salesReturns)
			.where(
				and(eq(salesReturns.returnNo, reference.trim()), eq(salesReturns.salesInvoiceId, invoiceId))
			)
			.limit(1)
			.for("update")
		if (!row || isRejectedReason(row.reason))
			throw new BadRequestException("Select an active sales return to settle its customer credit.")
		if (row.linkedRefundId !== null && row.linkedRefundId !== refundId)
			throw new BadRequestException(
				"This sales return already has a refund. Only one refund is supported per return."
			)
		return row
	}

	private async persistReturnLink(
		row: typeof salesReturns.$inferSelect,
		refundId: number,
		invoiceId: number,
		workspace: RefundWorkspace,
		client: any
	) {
		const existing = await this.getLinkedReturn(refundId, invoiceId, workspace, client)
		if (existing && existing.id !== row.id)
			throw new BadRequestException("A refund can settle only one sales return.")
		await client
			.update(salesReturns)
			.set({ linkedRefundId: refundId })
			.where(and(eq(salesReturns.id, row.id), eq(salesReturns.salesInvoiceId, invoiceId)))
	}

	private async validateLinkedReturn(
		reference: string | undefined,
		invoiceId: number,
		workspace: RefundWorkspace,
		client: any
	) {
		if (!reference?.trim()) return
		const [row] = await client
			.select({ id: salesReturns.id, salesInvoiceLineId: salesReturns.salesInvoiceLineId })
			.from(salesReturns)
			.where(
				and(
					eq(salesReturns.returnNo, reference.trim()),
					eq(salesReturns.salesInvoiceId, invoiceId),
					inArray(
						salesReturns.salesInvoiceId,
						client
							.select({ id: salesInvoices.id })
							.from(salesInvoices)
							.where(this.invoiceScope(workspace))
					)
				)
			)
			.limit(1)
		if (!row)
			throw new NotFoundException("The linked sales return is unavailable for this invoice.")
		if (row.salesInvoiceLineId !== null) {
			const [line] = await client
				.select({ id: salesInvoiceLines.id })
				.from(salesInvoiceLines)
				.where(
					and(
						eq(salesInvoiceLines.id, row.salesInvoiceLineId),
						eq(salesInvoiceLines.salesInvoiceId, invoiceId)
					)
				)
				.limit(1)
			if (!line)
				throw new NotFoundException("The linked return line is unavailable for this invoice.")
		}
	}

	private async validateRefundReferences(
		row: RefundRow,
		invoice: typeof salesInvoices.$inferSelect,
		workspace: RefundWorkspace,
		client: any
	) {
		await this.getLinkedReturn(row.id, invoice.id, workspace, client)
		if (row.reversalJournalEntryId)
			await this.getOwnedJournal(
				row.reversalJournalEntryId,
				invoice,
				workspace,
				client,
				"refund-transactions",
				row.id
			)
		else if (row.refundedAt.getTime() > 0)
			throw new BadRequestException("Posted adjustment has no linked reversal journal.")
		const books = await client
			.select({
				companyId: looseleafSourceDocuments.companyId,
				branchId: looseleafSourceDocuments.branchId,
			})
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.sourceModule, "refund-transactions"),
					eq(looseleafSourceDocuments.sourceRecordId, String(row.id))
				)
			)
		if (
			books.some(
				(book: { companyId: string; branchId: number | null }) =>
					book.companyId !== workspace.companyId || book.branchId !== invoice.branchId
			)
		)
			throw new NotFoundException("The refund's source book is unavailable in this workspace.")
		const documents = await client
			.select({
				companyId: adjustmentDocuments.companyId,
				branchId: adjustmentDocuments.branchId,
				originalSalesInvoiceId: adjustmentDocuments.originalSalesInvoiceId,
				canonicalJournalEntryId: adjustmentDocuments.canonicalJournalEntryId,
			})
			.from(adjustmentDocuments)
			.where(
				and(
					eq(adjustmentDocuments.sourceModule, "refund-transactions"),
					eq(adjustmentDocuments.sourceRecordId, String(row.id))
				)
			)
		if (
			documents.some(
				(document: {
					companyId: string
					branchId: number | null
					originalSalesInvoiceId: number
					canonicalJournalEntryId: number | null
				}) =>
					document.companyId !== workspace.companyId ||
					document.branchId !== invoice.branchId ||
					document.originalSalesInvoiceId !== invoice.id ||
					document.canonicalJournalEntryId !== row.reversalJournalEntryId
			)
		)
			throw new NotFoundException(
				"The refund's adjustment evidence is unavailable in this workspace."
			)
		if (documents.length && row.refundedAt.getTime() <= 0)
			throw new BadRequestException("This refund already has posted adjustment evidence.")
	}
}

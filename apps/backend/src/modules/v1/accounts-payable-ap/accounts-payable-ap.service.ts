import {
	BadRequestException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	journalBatches,
	looseleafSourceDocuments,
	suppliers,
	users,
} from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { S3Service } from "@/modules/s3/s3.service"
import {
	assertCompanyStorageKey,
	MAX_UPLOAD_BYTES,
	validateUpload,
} from "@/modules/upload/upload-policy"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import { businessDateKey } from "@/modules/v1/sales-controls/business-day"

import { apPaidAt, apSourceDate } from "./ap-source-date"

type PoOutput = V1Outputs["accountsPayable"]["listPurchaseOrders"][number]
type InvoiceOutput = V1Outputs["accountsPayable"]["listInvoices"][number]
type VoucherOutput = V1Outputs["accountsPayable"]["listVouchers"][number]

type CreatePoInput = V1Inputs["accountsPayable"]["createPurchaseOrder"]
type CreateInvoiceInput = V1Inputs["accountsPayable"]["createInvoice"]
type CreateVoucherInput = V1Inputs["accountsPayable"]["createVoucher"]

type PoRow = typeof apPurchaseOrders.$inferSelect
type InvoiceRow = typeof apSupplierInvoices.$inferSelect
type VoucherRow = typeof apVouchers.$inferSelect
type LineInput = CreatePoInput["lines"][number]
type PaymentProof = {
	proofAttachmentKey: string
	proofAttachmentFileName: string
	proofAttachmentMimeType: string
	proofAttachmentSize: number
}
type PaymentProofInput = Partial<PaymentProof>
type InvoiceAttachmentInput = Pick<
	CreateInvoiceInput,
	"attachmentKey" | "attachmentUrl" | "attachmentFileName" | "attachmentMimeType" | "attachmentSize"
>
type PostingLine = {
	accountId?: number
	accountCode?: string
	debit: number
	credit: number
	memo: string
}

const DEFAULT_PO_TOLERANCE = 0.05

function toNumber(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return Number.isFinite(parsed) ? parsed : 0
}
function toMoney(value: string | number | null | undefined) {
	return toNumber(value).toFixed(2)
}
function toQty(value: string | number | null | undefined) {
	return toNumber(value).toFixed(4)
}
function toTimestamp(value: Date | null | undefined) {
	return value ? value.toISOString() : null
}
function round2(value: number) {
	return Math.round((value + Number.EPSILON) * 100) / 100
}
function parseDate(value: string | undefined) {
	if (!value) return null
	const d = new Date(value)
	return Number.isNaN(d.getTime()) ? null : d
}
function poNo(id: number) {
	return `PO-${businessDateKey(new Date()).slice(0, 4)}-${String(id).padStart(6, "0")}`
}
function voucherNo(id: number) {
	return `DV-${businessDateKey(new Date()).slice(0, 4)}-${String(id).padStart(6, "0")}`
}

@Injectable()
export class AccountsPayableService {
	private readonly db = createDBClient()
	private readonly poTolerance = Number(process.env.AP_PO_TOLERANCE ?? DEFAULT_PO_TOLERANCE)

	constructor(
		private readonly canonicalPosting: CanonicalPostingService,
		private readonly storage: S3Service
	) {}

	// ── Purchase orders ────────────────────────────────────────────────────────

	async listPurchaseOrders(
		input: NonNullable<V1Inputs["accountsPayable"]["listPurchaseOrders"]>,
		actorId: string
	): Promise<PoOutput[]> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const filters = [
			eq(apPurchaseOrders.companyId, workspace.companyId),
			workspace.branchId ? eq(apPurchaseOrders.branchId, workspace.branchId) : undefined,
			input.status ? eq(apPurchaseOrders.status, input.status) : undefined,
			input.supplierId ? eq(apPurchaseOrders.supplierId, input.supplierId) : undefined,
		].filter(Boolean)
		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(apPurchaseOrders)
						.where(and(...filters))
						.orderBy(desc(apPurchaseOrders.id))
				: await this.db.select().from(apPurchaseOrders).orderBy(desc(apPurchaseOrders.id))

		const hydrated = await this.hydratePos(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated
		return hydrated.filter(po =>
			[po.poNo, po.supplierName ?? "", po.supplierTin ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async getPurchaseOrder(id: number, actorId: string): Promise<PoOutput> {
		const [row] = await this.db
			.select()
			.from(apPurchaseOrders)
			.where(eq(apPurchaseOrders.id, id))
			.limit(1)
		if (!row) throw new NotFoundException(`Purchase order #${id} not found.`)
		await this.assertCompany(row.companyId, actorId, row.branchId)
		const [hydrated] = await this.hydratePos([row])
		if (!hydrated) throw new NotFoundException(`Purchase order #${id} not found.`)
		return hydrated
	}

	async createPurchaseOrder(input: CreatePoInput, actorId: string): Promise<PoOutput> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const companyId = workspace.companyId
		const supplier = await this.getSupplier(input.supplierId, companyId)
		if (!input.lines?.length)
			throw new BadRequestException("At least one purchase order line is required.")
		this.assertLines(input.lines)

		const totals = this.lineTotals(input.lines)
		const createdById = actorId

		const created = await this.db.transaction(async tx => {
			const [po] = await tx
				.insert(apPurchaseOrders)
				.values({
					companyId,
					branchId: workspace.branchId,
					poNo: `PO-NEW-${Date.now()}`,
					supplierId: supplier.id,
					poDate: parseDate(input.poDate) ?? new Date(),
					expectedDelivery: parseDate(input.expectedDelivery),
					status: "draft",
					grossAmount: toMoney(totals.gross),
					taxAmount: toMoney(totals.tax),
					totalAmount: toMoney(totals.total),
					notes: input.notes?.trim() || null,
					createdById: createdById ?? undefined,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()
			if (!po) throw new BadRequestException("Failed to create purchase order.")
			await tx
				.update(apPurchaseOrders)
				.set({ poNo: poNo(po.id) })
				.where(eq(apPurchaseOrders.id, po.id))
			await this.insertLines(tx, apPurchaseOrderLines, "purchaseOrderId", po.id, input.lines)
			return po
		})

		await this.writeAudit({
			companyId,
			userId: createdById,
			action: "create",
			entityName: "ap_purchase_order",
			entityId: String(created.id),
			activity: `Created purchase order ${poNo(created.id)} for ${supplier.name}`,
			note: input.notes,
		})
		return this.getPurchaseOrder(created.id, actorId)
	}

	async approvePurchaseOrder(
		input: V1Inputs["accountsPayable"]["approvePurchaseOrder"],
		actorId: string
	): Promise<PoOutput> {
		const [row] = await this.db
			.select()
			.from(apPurchaseOrders)
			.where(eq(apPurchaseOrders.id, input.id))
			.limit(1)
		if (!row) throw new NotFoundException(`Purchase order #${input.id} not found.`)
		await this.assertCompany(row.companyId, actorId, row.branchId)
		if (row.status === "cancelled")
			throw new BadRequestException("Cancelled purchase orders cannot be approved.")
		await this.db
			.update(apPurchaseOrders)
			.set({ status: "approved", updatedAt: new Date() })
			.where(eq(apPurchaseOrders.id, input.id))
		await this.writeAudit({
			companyId: row.companyId,
			userId: actorId,
			action: "update",
			entityName: "ap_purchase_order",
			entityId: String(input.id),
			activity: `Approved purchase order ${row.poNo}`,
		})
		return this.getPurchaseOrder(input.id, actorId)
	}

	// ── Supplier invoices ──────────────────────────────────────────────────────

	async listInvoices(
		input: NonNullable<V1Inputs["accountsPayable"]["listInvoices"]>,
		actorId: string
	): Promise<InvoiceOutput[]> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const filters = [
			eq(apSupplierInvoices.companyId, workspace.companyId),
			workspace.branchId ? eq(apSupplierInvoices.branchId, workspace.branchId) : undefined,
			input.supplierId ? eq(apSupplierInvoices.supplierId, input.supplierId) : undefined,
		].filter(Boolean)
		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(apSupplierInvoices)
						.where(and(...filters))
						.orderBy(desc(apSupplierInvoices.id))
				: await this.db.select().from(apSupplierInvoices).orderBy(desc(apSupplierInvoices.id))

		const hydrated = await this.hydrateInvoices(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated
		return hydrated.filter(inv =>
			[inv.invoiceNo, inv.supplierName ?? "", inv.purchaseOrderNo ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async getInvoice(id: number, actorId?: string): Promise<InvoiceOutput> {
		const row = await this.getInvoiceRow(id)
		if (actorId) await this.assertCompany(row.companyId, actorId, row.branchId)
		const [hydrated] = await this.hydrateInvoices([row])
		if (!hydrated) throw new NotFoundException(`Supplier invoice #${id} not found.`)
		return hydrated
	}

	private async verifyInvoiceAttachment(input: InvoiceAttachmentInput, companyId: string) {
		if (!input.attachmentKey) {
			if (
				input.attachmentFileName ||
				input.attachmentMimeType ||
				input.attachmentSize !== undefined
			)
				throw new BadRequestException(
					"Upload the supplier invoice before linking its attachment details."
				)
			return
		}
		assertCompanyStorageKey(input.attachmentKey, companyId)
		if (!input.attachmentKey.startsWith(`companies/${companyId}/supplier-invoices/`))
			throw new BadRequestException("Choose an uploaded supplier invoice document.")
		if (
			!input.attachmentFileName?.trim() ||
			/[\u0000\r\n]/.test(input.attachmentFileName) ||
			!input.attachmentMimeType ||
			!Number.isInteger(input.attachmentSize) ||
			!input.attachmentSize ||
			input.attachmentSize > MAX_UPLOAD_BYTES
		)
			throw new BadRequestException(
				"The supplier invoice attachment details are incomplete or invalid."
			)
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(input.attachmentKey, MAX_UPLOAD_BYTES)
		} catch (error) {
			const failure = error as { code?: string; name?: string }
			if (failure.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(failure.name ?? ""))
				throw new BadRequestException(
					"The uploaded supplier invoice was not found. Upload it again before saving."
				)
			throw new ServiceUnavailableException(
				"The uploaded supplier invoice could not be verified. Keep the form open and retry."
			)
		}
		validateUpload(
			{
				buffer: bytes,
				size: input.attachmentSize,
				mimetype: input.attachmentMimeType,
			} as Express.Multer.File,
			"supplier-invoices"
		)
	}

	async createInvoice(input: CreateInvoiceInput, actorId: string): Promise<InvoiceOutput> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const companyId = workspace.companyId
		const historicalRecord = input.historicalRecord === true
		const invoiceDate =
			apSourceDate(input.invoiceDate, "Original invoice date", historicalRecord) ?? new Date()
		const dueDate = apSourceDate(input.dueDate, "Due date")
		if (historicalRecord && businessDateKey(invoiceDate) > businessDateKey(new Date()))
			throw new BadRequestException("A historical invoice date cannot be in the future.")
		if (historicalRecord && input.lines.some(line => line.taxAmount === undefined))
			throw new BadRequestException(
				"Enter every historical line's source tax amount, including zero."
			)
		if (
			historicalRecord &&
			input.lines.some(
				line =>
					Number(line.quantity.toFixed(4)) !== line.quantity ||
					Number(line.unitCost.toFixed(2)) !== line.unitCost ||
					(line.taxAmount !== undefined && Number(line.taxAmount.toFixed(2)) !== line.taxAmount)
			)
		)
			throw new BadRequestException(
				"Historical quantities support four decimal places; source prices and tax support two. Values must be preserved without rounding."
			)
		await this.verifyInvoiceAttachment(input, companyId)
		if (input.attachmentUrl && !input.attachmentKey)
			throw new BadRequestException(
				"Upload the supplier invoice through the protected upload endpoint"
			)
		const supplier = await this.getSupplier(input.supplierId, companyId)
		if (!input.invoiceNo.trim())
			throw new BadRequestException("Supplier invoice number is required.")
		if (!input.lines?.length)
			throw new BadRequestException("At least one invoice line is required.")
		this.assertLines(input.lines)

		const totals = this.lineTotals(input.lines)
		const hasReceipt = input.hasReceipt ?? !historicalRecord
		if (input.attachmentUrl && !input.attachmentFileName) {
			throw new BadRequestException("The supplier invoice attachment filename is required.")
		}

		let discrepancy: { status: InvoiceRow["discrepancyStatus"]; notes: string | null } = {
			status: "none",
			notes: null,
		}
		let matchedPoLineIds: Array<number | null> = input.lines.map(() => null)

		if (input.purchaseOrderId) {
			const match = await this.matchPurchaseOrder(
				input.purchaseOrderId,
				companyId,
				workspace.branchId,
				supplier.id,
				totals,
				input.lines
			)
			matchedPoLineIds = match.matchedPoLineIds
			discrepancy = { status: match.discrepancyStatus, notes: match.notes }
		}
		if (discrepancy.status === "none" && !hasReceipt) {
			discrepancy = {
				status: "missing_receipt",
				notes: "No receiving report attached to the invoice.",
			}
		}

		const createdById = actorId

		const created = await this.db.transaction(async tx => {
			// Serialize the same supplier/reference before checking for a duplicate.
			await tx.execute(
				sql`select pg_advisory_xact_lock(hashtextextended(${`${companyId}:ap-invoice:${supplier.id}:${input.invoiceNo.trim()}`}, 0))`
			)
			await this.assertNoDuplicateInvoice(supplier.id, input.invoiceNo.trim(), companyId, tx)
			const [inv] = await tx
				.insert(apSupplierInvoices)
				.values({
					companyId,
					branchId: workspace.branchId,
					supplierId: supplier.id,
					invoiceNo: input.invoiceNo.trim(),
					invoiceDate,
					dueDate,
					historicalRecord,
					historicalBuyerVatRegistrationType: historicalRecord
						? (input.historicalBuyerVatRegistrationType ?? null)
						: null,
					historicalFactsConfirmed: false,
					historicalPayableConfirmed: false,
					purchaseOrderId: input.purchaseOrderId ?? null,
					hasReceipt,
					grossAmount: toMoney(totals.gross),
					taxAmount: toMoney(totals.tax),
					totalAmount: toMoney(totals.total),
					amountPaid: "0",
					balanceDue: toMoney(totals.total),
					discrepancyStatus: discrepancy.status,
					discrepancyNotes: discrepancy.notes,
					// Creation, posting and its source-book record commit together.
					approvalStatus: historicalRecord ? "pending" : "approved",
					approvedById: historicalRecord ? null : createdById,
					postingStatus: "unposted",
					attachmentKey: input.attachmentKey?.trim() || null,
					attachmentUrl: input.attachmentKey
						? `/upload/file?key=${encodeURIComponent(input.attachmentKey)}`
						: null,
					attachmentFileName: input.attachmentFileName?.trim() || null,
					attachmentMimeType: input.attachmentMimeType?.trim() || null,
					attachmentSize: input.attachmentSize ?? null,
					notes: input.notes?.trim() || null,
					createdById: createdById ?? undefined,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()
			if (!inv) throw new BadRequestException("Failed to create supplier invoice.")
			await this.insertLines(
				tx,
				apSupplierInvoiceLines,
				"supplierInvoiceId",
				inv.id,
				input.lines,
				matchedPoLineIds
			)
			if (!historicalRecord) await this.postInvoiceWithinTransaction(tx, inv, actorId)
			await this.writeAudit(
				{
					companyId,
					userId: createdById,
					action: "create",
					entityName: "ap_supplier_invoice",
					entityId: String(inv.id),
					activity: `${historicalRecord ? "Captured historical draft" : "Created and posted supplier invoice"} ${input.invoiceNo.trim()} for ${supplier.name}`,
					note: input.notes,
				},
				tx
			)
			if (discrepancy.status !== "none") {
				await this.writeAudit(
					{
						companyId,
						userId: createdById,
						action: "update",
						entityName: "ap_supplier_invoice",
						entityId: String(inv.id),
						activity: `Flagged ${discrepancy.status} discrepancy on invoice ${input.invoiceNo.trim()}`,
						note: discrepancy.notes ?? undefined,
					},
					tx
				)
			}

			return inv
		})

		return this.getInvoice(created.id, actorId)
	}

	async approveInvoice(
		input: V1Inputs["accountsPayable"]["approveInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const current = await this.getInvoiceRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, input.id)
			if (inv.approvalStatus === "cancelled")
				throw new BadRequestException("Cancelled invoices cannot be approved.")
			if (inv.approvalStatus === "disputed")
				throw new BadRequestException("Resolve the dispute before approving the invoice.")
			if (inv.discrepancyStatus === "duplicate")
				throw new BadRequestException("Duplicate invoices cannot be approved.")
			let historicalConfirmation = {}
			if (inv.historicalRecord) {
				if (!inv.historicalFactsConfirmed && input.historicalFactsConfirmed !== true)
					throw new BadRequestException(
						"Confirm the historical source facts before approving this draft."
					)
				if (!inv.historicalPayableConfirmed && input.historicalPayableConfirmed !== true)
					throw new BadRequestException(
						"Confirm that the full historical invoice amount remains an unpaid payable before approval."
					)
				const registration =
					input.historicalBuyerVatRegistrationType ?? inv.historicalBuyerVatRegistrationType
				if (!["vat", "non_vat"].includes(registration ?? ""))
					throw new BadRequestException(
						"Confirm the buyer's VAT registration on the original invoice date."
					)
				if (inv.historicalFactsConfirmed && registration !== inv.historicalBuyerVatRegistrationType)
					throw new BadRequestException(
						"The confirmed historical registration cannot be changed through approval."
					)
				const attachment: InvoiceAttachmentInput = input.attachmentKey
					? input
					: {
							attachmentKey: inv.attachmentKey ?? undefined,
							attachmentFileName: inv.attachmentFileName ?? undefined,
							attachmentMimeType: inv.attachmentMimeType ?? undefined,
							attachmentSize: inv.attachmentSize ?? undefined,
						}
				if (!attachment.attachmentKey || !inv.companyId)
					throw new BadRequestException(
						"Upload the original supplier invoice before confirming this historical draft."
					)
				if (inv.postingStatus === "posted" && attachment.attachmentKey !== inv.attachmentKey)
					throw new BadRequestException(
						"A posted invoice's source attachment cannot be replaced through approval."
					)
				await this.verifyInvoiceAttachment(attachment, inv.companyId)
				historicalConfirmation = {
					historicalFactsConfirmed: true,
					historicalPayableConfirmed: true,
					...(inv.discrepancyStatus === "missing_receipt"
						? { discrepancyStatus: "none", discrepancyNotes: null }
						: {}),
					historicalBuyerVatRegistrationType: registration,
					hasReceipt: true,
					attachmentKey: attachment.attachmentKey,
					attachmentUrl: `/upload/file?key=${encodeURIComponent(attachment.attachmentKey)}`,
					attachmentFileName: attachment.attachmentFileName,
					attachmentMimeType: attachment.attachmentMimeType,
					attachmentSize: attachment.attachmentSize,
				}
			}
			await tx
				.update(apSupplierInvoices)
				.set({
					approvalStatus: "approved",
					approvedById: actorId,
					...historicalConfirmation,
					updatedAt: new Date(),
				})
				.where(eq(apSupplierInvoices.id, input.id))
			await this.writeAudit(
				{
					companyId: inv.companyId,
					userId: actorId,
					action: "update",
					entityName: "ap_supplier_invoice",
					entityId: String(input.id),
					activity: inv.historicalRecord
						? `Confirmed historical source facts and full unpaid payable for invoice ${inv.invoiceNo}; buyer registration ${input.historicalBuyerVatRegistrationType ?? inv.historicalBuyerVatRegistrationType}`
						: `Approved supplier invoice ${inv.invoiceNo}`,
				},
				tx
			)
		})
		return this.getInvoice(input.id, actorId)
	}

	async disputeInvoice(
		input: V1Inputs["accountsPayable"]["disputeInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const current = await this.getInvoiceRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, input.id)
			if (inv.postingStatus === "posted")
				throw new BadRequestException("Posted invoices cannot be disputed; reverse instead.")
			await tx
				.update(apSupplierInvoices)
				.set({
					approvalStatus: "disputed",
					discrepancyNotes: input.reason?.trim() || inv.discrepancyNotes,
					updatedAt: new Date(),
				})
				.where(eq(apSupplierInvoices.id, input.id))
			await this.writeAudit(
				{
					companyId: inv.companyId,
					userId: actorId,
					action: "update",
					entityName: "ap_supplier_invoice",
					entityId: String(input.id),
					activity: `Disputed supplier invoice ${inv.invoiceNo}`,
					note: input.reason,
				},
				tx
			)
		})
		return this.getInvoice(input.id, actorId)
	}

	async postInvoice(
		input: V1Inputs["accountsPayable"]["postInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const current = await this.getInvoiceRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, input.id)
			await this.postInvoiceWithinTransaction(tx, inv, actorId)
		})
		return this.getInvoice(input.id, actorId)
	}

	private async postInvoiceWithinTransaction(tx: any, inv: InvoiceRow, actorId: string) {
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved invoices can be posted.")
		if (inv.postingStatus === "posted") return inv.journalEntryId
		if (inv.postingStatus === "reversed")
			throw new BadRequestException("Reversed invoices cannot be posted again.")
		const accounts = await this.accountMap(tx, inv.companyId)
		const gross = Math.abs(toNumber(inv.grossAmount))
		const tax = Math.abs(toNumber(inv.taxAmount))
		const total = round2(gross + tax)
		if (
			inv.historicalRecord &&
			(!inv.historicalFactsConfirmed ||
				!inv.historicalPayableConfirmed ||
				!["vat", "non_vat"].includes(inv.historicalBuyerVatRegistrationType ?? ""))
		)
			throw new BadRequestException(
				"Confirm historical facts and the original buyer VAT registration before posting."
			)
		if (inv.historicalRecord) {
			if (!inv.attachmentKey || !inv.companyId)
				throw new BadRequestException(
					"The original supplier invoice document is required before historical posting."
				)
			await this.verifyInvoiceAttachment(
				{
					attachmentKey: inv.attachmentKey,
					attachmentFileName: inv.attachmentFileName ?? undefined,
					attachmentMimeType: inv.attachmentMimeType ?? undefined,
					attachmentSize: inv.attachmentSize ?? undefined,
				},
				inv.companyId
			)
		}
		const registration = inv.historicalRecord
			? inv.historicalBuyerVatRegistrationType
			: await this.buyerVatRegistration(tx, inv.companyId)
		const recoverableTax = registration === "vat" ? tax : 0
		const purchaseCost = round2(gross + tax - recoverableTax)
		const id = await this.postJournal(tx, {
			companyId: inv.companyId,
			branchId: inv.branchId,
			supplierId: inv.supplierId,
			entryDate: inv.invoiceDate,
			sourceDocumentType: "ap_supplier_invoice",
			sourceDocumentId: String(inv.id),
			sourceReference: inv.invoiceNo,
			description: `AP invoice ${inv.invoiceNo} posting`,
			postedById: actorId,
			lines: [
				{
					accountId: accounts.expense,
					debit: purchaseCost,
					credit: 0,
					memo: "Inventory / expense",
				},
				...(recoverableTax > 0
					? [{ accountId: accounts.inputTax, debit: recoverableTax, credit: 0, memo: "Input tax" }]
					: []),
				{ accountId: accounts.apControl, debit: 0, credit: total, memo: "AP control" },
			],
		})
		const [supplier] =
			inv.supplierId && inv.companyId
				? await tx
						.select({ name: suppliers.name, tin: suppliers.tin, address: suppliers.address })
						.from(suppliers)
						.where(and(eq(suppliers.id, inv.supplierId), eq(suppliers.companyId, inv.companyId)))
						.limit(1)
				: []
		const invoiceLines = await tx
			.select({ description: apSupplierInvoiceLines.description })
			.from(apSupplierInvoiceLines)
			.where(eq(apSupplierInvoiceLines.supplierInvoiceId, inv.id))
		const bookValues = {
			companyId: inv.companyId!,
			branchId: inv.branchId,
			documentType: "purchase" as const,
			journalKind: "purchases_book" as const,
			documentDate: inv.invoiceDate,
			partyTin: supplier?.tin ?? null,
			partyName: supplier?.name ?? "Supplier",
			partyAddress: supplier?.address ?? null,
			invoiceNo: inv.invoiceNo,
			referenceNo: `AP-${inv.id}`,
			sourceModule: "accounts-payable",
			sourceRecordId: String(inv.id),
			postingStatus: "posted",
			canonicalJournalEntryId: id,
			description:
				invoiceLines
					.map((line: { description: string }) => line.description)
					.filter(Boolean)
					.join("; ") || `Purchase invoice ${inv.invoiceNo}`,
			taxTreatment: tax > 0 ? ("vatable" as const) : ("tax_exempt" as const),
			grossAmount: toMoney(total),
			vatRate: tax > 0 && gross > 0 ? (tax / gross).toFixed(6) : "0.000000",
			createdById: actorId,
			updatedAt: new Date(),
		}
		await tx
			.insert(looseleafSourceDocuments)
			.values(bookValues)
			.onConflictDoUpdate({
				target: [
					looseleafSourceDocuments.companyId,
					looseleafSourceDocuments.journalKind,
					looseleafSourceDocuments.sourceModule,
					looseleafSourceDocuments.sourceRecordId,
				],
				set: bookValues,
			})
		await tx
			.update(apSupplierInvoices)
			.set({
				postingStatus: "posted",
				journalEntryId: id,
				balanceDue: toMoney(total),
				updatedAt: new Date(),
			})
			.where(eq(apSupplierInvoices.id, inv.id))
		await this.writeAudit(
			{
				companyId: inv.companyId,
				userId: actorId,
				action: "post",
				entityName: "ap_supplier_invoice",
				entityId: String(inv.id),
				activity:
					recoverableTax > 0
						? `Posted AP invoice ${inv.invoiceNo} to inventory/expense, input tax, and AP control`
						: `Posted AP invoice ${inv.invoiceNo} to inventory/expense (including nonrecoverable tax) and AP control`,
			},
			tx
		)
		return id
	}

	async cancelInvoice(
		input: V1Inputs["accountsPayable"]["cancelInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const current = await this.getInvoiceRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, input.id)
			if (inv.approvalStatus === "cancelled") return
			if (toNumber(inv.amountPaid) > 0)
				throw new BadRequestException(
					"Paid invoices cannot be cancelled; reverse the voucher first."
				)
			let reversalId: number | null = null
			if (inv.postingStatus === "posted" && inv.journalEntryId) {
				const originalLines = await this.postedJournalLines(tx, inv.companyId, inv.journalEntryId)
				reversalId = await this.postJournal(tx, {
					companyId: inv.companyId,
					branchId: inv.branchId,
					supplierId: inv.supplierId,
					entryDate: new Date(),
					sourceDocumentType: "ap_supplier_invoice_reversal",
					sourceDocumentId: String(inv.id),
					sourceReference: inv.invoiceNo,
					description: `AP invoice ${inv.invoiceNo} reversal`,
					postedById: actorId,
					reversesJournalEntryId: inv.journalEntryId,
					lines: originalLines.map(line => ({
						...line,
						debit: line.credit,
						credit: line.debit,
						memo: "Reverse AP invoice posting",
					})),
				})
				const [originalBook] = await tx
					.select()
					.from(looseleafSourceDocuments)
					.where(
						and(
							eq(looseleafSourceDocuments.companyId, inv.companyId ?? ""),
							eq(looseleafSourceDocuments.journalKind, "purchases_book"),
							eq(looseleafSourceDocuments.sourceModule, "accounts-payable"),
							eq(looseleafSourceDocuments.sourceRecordId, String(inv.id))
						)
					)
					.limit(1)
				if (originalBook) {
					await tx.insert(looseleafSourceDocuments).values({
						companyId: originalBook.companyId,
						branchId: originalBook.branchId,
						documentType: "purchase",
						journalKind: "purchases_book",
						documentDate: new Date(),
						partyTin: originalBook.partyTin,
						partyName: originalBook.partyName,
						partyAddress: originalBook.partyAddress,
						invoiceNo: originalBook.invoiceNo,
						referenceNo: `${originalBook.referenceNo}-REV`,
						sourceModule: "accounts-payable-reversal",
						sourceRecordId: String(inv.id),
						postingStatus: "posted",
						canonicalJournalEntryId: reversalId,
						reversalOfId: originalBook.id,
						description: `Reversal of ${originalBook.description}`,
						taxTreatment: originalBook.taxTreatment,
						grossAmount: toMoney(-Math.abs(toNumber(originalBook.grossAmount))),
						vatRate: originalBook.vatRate,
						createdById: actorId,
					})
				}
			}
			await tx
				.update(apSupplierInvoices)
				.set({
					approvalStatus: "cancelled",
					postingStatus: inv.postingStatus === "posted" ? "reversed" : inv.postingStatus,
					reversalJournalEntryId: reversalId,
					balanceDue: "0",
					updatedAt: new Date(),
				})
				.where(eq(apSupplierInvoices.id, inv.id))
			await this.writeAudit(
				{
					companyId: inv.companyId,
					userId: actorId,
					action: "void",
					entityName: "ap_supplier_invoice",
					entityId: String(input.id),
					activity: `Cancelled/reversed AP invoice ${inv.invoiceNo}`,
					note: input.reason,
				},
				tx
			)
		})

		return this.getInvoice(input.id, actorId)
	}

	// ── Vouchers / payments ────────────────────────────────────────────────────

	async listVouchers(
		input: NonNullable<V1Inputs["accountsPayable"]["listVouchers"]>,
		actorId: string
	): Promise<VoucherOutput[]> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const filters = [
			eq(apVouchers.companyId, workspace.companyId),
			workspace.branchId ? eq(apVouchers.branchId, workspace.branchId) : undefined,
			input.status ? eq(apVouchers.status, input.status) : undefined,
			input.supplierInvoiceId
				? eq(apVouchers.supplierInvoiceId, input.supplierInvoiceId)
				: undefined,
		].filter(Boolean)
		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(apVouchers)
						.where(and(...filters))
						.orderBy(desc(apVouchers.id))
				: await this.db.select().from(apVouchers).orderBy(desc(apVouchers.id))

		const hydrated = await this.hydrateVouchers(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated
		return hydrated.filter(v =>
			[v.voucherNo, v.supplierInvoiceNo, v.supplierName ?? ""]
				.join(" ")
				.toLowerCase()
				.includes(search)
		)
	}

	async createVoucher(input: CreateVoucherInput, actorId: string): Promise<VoucherOutput> {
		if (input.paidAt !== undefined && !input.payImmediately)
			throw new BadRequestException(
				"A payment date can be recorded only when posting an actual payment."
			)
		const current = await this.getInvoiceRow(input.supplierInvoiceId)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		if (current.historicalRecord && input.payImmediately && !input.paymentReference?.trim())
			throw new BadRequestException(
				"Enter the verified original payment reference for a historical payment."
			)
		const proof = await this.verifyPaymentProofAttachment(input, current.companyId)
		const method = this.paymentMethod(input.paymentMethod)
		const reference = input.paymentReference?.trim() || null
		const voucherId = await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, current.id)
			this.assertPayableInvoice(inv)
			if (reference) {
				const [existing] = await tx
					.select()
					.from(apVouchers)
					.where(
						and(
							eq(apVouchers.supplierInvoiceId, inv.id),
							eq(apVouchers.paymentReference, reference)
						)
					)
					.limit(1)
				if (existing) {
					if (existing.status === "cancelled" || existing.status === "reversed")
						throw new BadRequestException(
							"This payment reference belongs to a cancelled or reversed voucher. Use a new reference for a new payment."
						)
					if (
						this.paymentMethod(existing.paymentMethod) !== method ||
						(input.amount !== undefined &&
							Math.abs(toNumber(existing.amount) - round2(input.amount)) > 0.009)
					)
						throw new BadRequestException(
							"This payment reference was already used with different payment details."
						)
					this.assertPaymentDateRetry(existing, input.paidAt, inv.invoiceDate)
					const proofUpdate = this.paymentProofUpdate(existing, proof)
					if (proofUpdate)
						await tx
							.update(apVouchers)
							.set({ ...proofUpdate, updatedAt: new Date() })
							.where(eq(apVouchers.id, existing.id))
					if (input.payImmediately && existing.status !== "paid") {
						const amount = this.paymentAmount(toNumber(existing.amount), inv)
						await this.applyPayment(
							tx,
							existing.id,
							inv,
							amount,
							actorId,
							method,
							existing.voucherNo,
							input.paidAt
						)
					}
					return existing.id
				}
			}
			const amount = this.paymentAmount(input.amount, inv)
			const [voucher] = await tx
				.insert(apVouchers)
				.values({
					companyId: inv.companyId,
					branchId: inv.branchId,
					voucherNo: `DV-NEW-${randomUUID()}`,
					supplierInvoiceId: inv.id,
					amount: toMoney(amount),
					status: "approved",
					paymentMethod: method,
					paymentReference: reference,
					proofAttachmentKey: proof?.proofAttachmentKey ?? null,
					proofAttachmentFileName: proof?.proofAttachmentFileName ?? null,
					proofAttachmentMimeType: proof?.proofAttachmentMimeType ?? null,
					proofAttachmentSize: proof?.proofAttachmentSize ?? null,
					notes: input.notes?.trim() || null,
					approvedById: actorId,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()
			if (!voucher) throw new BadRequestException("Failed to create disbursement voucher.")
			await tx
				.update(apVouchers)
				.set({ voucherNo: voucherNo(voucher.id) })
				.where(eq(apVouchers.id, voucher.id))
			if (input.payImmediately)
				await this.applyPayment(
					tx,
					voucher.id,
					inv,
					amount,
					actorId,
					method,
					voucherNo(voucher.id),
					input.paidAt
				)
			await this.writeAudit(
				{
					companyId: inv.companyId,
					userId: actorId,
					action: "create",
					entityName: "ap_voucher",
					entityId: String(voucher.id),
					activity: `Created disbursement voucher ${voucherNo(voucher.id)} for invoice ${inv.invoiceNo}`,
					note: input.notes,
				},
				tx
			)
			return voucher.id
		})
		return this.getVoucher(voucherId, actorId)
	}

	async payVoucher(
		input: V1Inputs["accountsPayable"]["payVoucher"],
		actorId: string
	): Promise<VoucherOutput> {
		const current = await this.getVoucherRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		const proof = await this.verifyPaymentProofAttachment(input, current.companyId)
		await this.db.transaction(async tx => {
			// All settlement paths acquire invoice before voucher to keep lock order consistent.
			const inv = await this.lockInvoice(tx, current.supplierInvoiceId)
			const voucher = await this.lockVoucher(tx, current.id)
			if (voucher.status === "paid") {
				this.assertPaymentDateRetry(voucher, input.paidAt, inv.invoiceDate)
				if (
					(input.amount !== undefined &&
						Math.abs(toNumber(voucher.amount) - round2(input.amount)) > 0.009) ||
					(input.paymentMethod &&
						this.paymentMethod(input.paymentMethod) !==
							this.paymentMethod(voucher.paymentMethod)) ||
					(input.paymentReference?.trim() &&
						input.paymentReference.trim() !== voucher.paymentReference)
				)
					throw new BadRequestException(
						"This voucher is already paid with different payment details."
					)
				const proofUpdate = this.paymentProofUpdate(voucher, proof)
				if (proofUpdate)
					await tx
						.update(apVouchers)
						.set({ ...proofUpdate, updatedAt: new Date() })
						.where(eq(apVouchers.id, voucher.id))
				return
			}
			if (voucher.status === "cancelled" || voucher.status === "reversed")
				throw new BadRequestException("Cancelled/reversed vouchers cannot be paid.")
			this.assertPayableInvoice(inv)
			const amount = this.paymentAmount(input.amount ?? toNumber(voucher.amount), inv)
			if (
				inv.historicalRecord &&
				!input.paymentReference?.trim() &&
				!voucher.paymentReference?.trim()
			)
				throw new BadRequestException(
					"Enter the verified original payment reference for a historical payment."
				)
			const method = this.paymentMethod(input.paymentMethod || voucher.paymentMethod)
			const proofUpdate = this.paymentProofUpdate(voucher, proof)
			await tx
				.update(apVouchers)
				.set({
					amount: toMoney(amount),
					paymentMethod: method,
					paymentReference: input.paymentReference?.trim() || voucher.paymentReference,
					...proofUpdate,
				})
				.where(eq(apVouchers.id, voucher.id))
			await this.applyPayment(
				tx,
				voucher.id,
				inv,
				amount,
				actorId,
				method,
				voucher.voucherNo,
				input.paidAt
			)
			await this.writeAudit(
				{
					companyId: voucher.companyId,
					userId: actorId,
					action: "update",
					entityName: "ap_voucher",
					entityId: String(voucher.id),
					activity: `Posted payment for voucher ${voucher.voucherNo}`,
				},
				tx
			)
		})
		return this.getVoucher(input.id, actorId)
	}

	private async verifyPaymentProofAttachment(
		input: PaymentProofInput,
		companyId: string | null
	): Promise<PaymentProof | null> {
		if (input.proofAttachmentKey === undefined) {
			if (
				input.proofAttachmentFileName !== undefined ||
				input.proofAttachmentMimeType !== undefined ||
				input.proofAttachmentSize !== undefined
			)
				throw new BadRequestException(
					"Upload the payment proof before linking its attachment details."
				)
			return null
		}
		if (!companyId) throw new BadRequestException("A company is required for payment proof.")
		const key = input.proofAttachmentKey
		assertCompanyStorageKey(key, companyId)
		if (!key.startsWith(`companies/${companyId}/payment-proofs/`))
			throw new BadRequestException("Choose an uploaded payment proof document.")
		if (
			!input.proofAttachmentFileName?.trim() ||
			/[\u0000\r\n]/.test(input.proofAttachmentFileName) ||
			!input.proofAttachmentMimeType ||
			!Number.isSafeInteger(input.proofAttachmentSize) ||
			!input.proofAttachmentSize ||
			input.proofAttachmentSize < 1 ||
			input.proofAttachmentSize > MAX_UPLOAD_BYTES
		)
			throw new BadRequestException(
				"The payment proof attachment details are incomplete or invalid."
			)
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(key, MAX_UPLOAD_BYTES)
		} catch (error) {
			const failure = error as { code?: string; name?: string }
			if (failure.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(failure.name ?? ""))
				throw new BadRequestException(
					"The uploaded payment proof was not found. Upload it again before saving."
				)
			throw new ServiceUnavailableException(
				"The uploaded payment proof could not be verified. Keep the form open and retry."
			)
		}
		validateUpload(
			{
				buffer: bytes,
				size: input.proofAttachmentSize,
				mimetype: input.proofAttachmentMimeType,
			} as Express.Multer.File,
			"payment-proofs"
		)
		return {
			proofAttachmentKey: key,
			proofAttachmentFileName: input.proofAttachmentFileName.trim(),
			proofAttachmentMimeType: input.proofAttachmentMimeType,
			proofAttachmentSize: input.proofAttachmentSize,
		}
	}

	private paymentProofUpdate(voucher: VoucherRow, proof: PaymentProof | null) {
		if (!proof) return undefined
		if (!voucher.proofAttachmentKey) return proof
		if (
			voucher.proofAttachmentKey !== proof.proofAttachmentKey ||
			voucher.proofAttachmentFileName !== proof.proofAttachmentFileName ||
			voucher.proofAttachmentMimeType !== proof.proofAttachmentMimeType ||
			voucher.proofAttachmentSize !== proof.proofAttachmentSize
		)
			throw new BadRequestException(
				"This payment already has a different proof document. Its saved proof cannot be replaced."
			)
		return undefined
	}

	async reverseVoucher(
		input: V1Inputs["accountsPayable"]["reverseVoucher"],
		actorId: string
	): Promise<VoucherOutput> {
		const current = await this.getVoucherRow(input.id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const inv = await this.lockInvoice(tx, current.supplierInvoiceId)
			const voucher = await this.lockVoucher(tx, current.id)
			if (voucher.status === "reversed") return
			if (voucher.status !== "paid")
				throw new BadRequestException("Only paid vouchers can be reversed.")
			const amount = round2(toNumber(voucher.amount))
			if (toNumber(inv.amountPaid) + 0.009 < amount)
				throw new BadRequestException(
					"The invoice paid balance does not match this voucher. Reconcile it before reversing."
				)
			const originalLines = await this.postedJournalLines(
				tx,
				voucher.companyId,
				voucher.paymentJournalEntryId
			)
			const reversalDate = new Date()
			const reversalId = await this.postJournal(tx, {
				companyId: voucher.companyId,
				branchId: voucher.branchId,
				supplierId: inv.supplierId,
				entryDate: reversalDate,
				sourceDocumentType: "ap_voucher_reversal",
				sourceDocumentId: String(voucher.id),
				sourceReference: voucher.voucherNo,
				description: `Voucher ${voucher.voucherNo} payment reversal`,
				postedById: actorId,
				reversesJournalEntryId: voucher.paymentJournalEntryId,
				lines: originalLines.map(line => ({
					...line,
					debit: line.credit,
					credit: line.debit,
					memo: "Reverse voucher payment",
				})),
			})
			await tx
				.update(apVouchers)
				.set({ status: "reversed", reversalJournalEntryId: reversalId, updatedAt: reversalDate })
				.where(eq(apVouchers.id, voucher.id))
			const [originalBook] = await tx
				.select({ id: looseleafSourceDocuments.id })
				.from(looseleafSourceDocuments)
				.where(
					and(
						eq(looseleafSourceDocuments.companyId, voucher.companyId ?? ""),
						eq(looseleafSourceDocuments.journalKind, "cash_disbursements"),
						eq(looseleafSourceDocuments.sourceModule, "accounts-payable"),
						eq(looseleafSourceDocuments.sourceRecordId, String(voucher.id))
					)
				)
				.limit(1)
			await this.createCashDisbursementRecord(tx, {
				invoice: inv,
				voucherId: voucher.id,
				amount,
				createdById: actorId,
				canonicalJournalEntryId: reversalId,
				reversalOfId: originalBook?.id ?? null,
				isReversal: true,
				documentDate: reversalDate,
				voucherReference: voucher.voucherNo,
			})
			const newPaid = round2(toNumber(inv.amountPaid) - amount)
			await tx
				.update(apSupplierInvoices)
				.set({
					amountPaid: toMoney(newPaid),
					balanceDue: toMoney(round2(toNumber(inv.totalAmount) - newPaid)),
					paymentStatus: "for_payment",
					updatedAt: reversalDate,
				})
				.where(eq(apSupplierInvoices.id, inv.id))
			await this.writeAudit(
				{
					companyId: voucher.companyId,
					userId: actorId,
					action: "void",
					entityName: "ap_voucher",
					entityId: String(voucher.id),
					activity: `Reversed payment for voucher ${voucher.voucherNo}`,
					note: input.reason,
				},
				tx
			)
		})
		return this.getVoucher(input.id, actorId)
	}

	// ── Internal helpers ───────────────────────────────────────────────────────

	private assertPaymentDateRetry(
		voucher: VoucherRow,
		value: string | undefined,
		invoiceDate: Date
	) {
		if (value === undefined || voucher.status !== "paid") return
		const requested = apPaidAt(value, invoiceDate)
		if (
			!voucher.paidAt ||
			(value.length === 10
				? businessDateKey(voucher.paidAt) !== businessDateKey(requested)
				: voucher.paidAt.getTime() !== requested.getTime())
		)
			throw new BadRequestException("This voucher is already paid with a different payment date.")
	}

	private async applyPayment(
		tx: any,
		voucherId: number,
		inv: InvoiceRow,
		amount: number,
		actorById: string | null,
		paymentMethod: string,
		voucherReference: string,
		paidAtInput?: string
	) {
		if (inv.historicalRecord && !paidAtInput)
			throw new BadRequestException(
				"Enter the verified actual payment date for a historical invoice."
			)
		const accounts = await this.accountMap(tx, inv.companyId, paymentMethod)
		const originalLines = await this.postedJournalLines(tx, inv.companyId, inv.journalEntryId)
		const payableLines = originalLines.filter(
			line => line.debit === 0 && Math.abs(line.credit - toNumber(inv.totalAmount)) < 0.009
		)
		if (payableLines.length !== 1)
			throw new BadRequestException(
				"The posted AP control account could not be identified. Review the original invoice journal."
			)
		const payable = payableLines[0]!
		const paidAt = apPaidAt(paidAtInput, inv.invoiceDate)
		const paymentEntryId = await this.postJournal(tx, {
			companyId: inv.companyId,
			branchId: inv.branchId,
			supplierId: inv.supplierId,
			entryDate: paidAt,
			sourceDocumentType: "ap_voucher_payment",
			sourceDocumentId: String(voucherId),
			sourceReference: voucherReference,
			description: `Voucher payment for invoice ${inv.invoiceNo}`,
			postedById: actorById,
			lines: [
				{
					accountId: payable.accountId,
					accountCode: payable.accountCode,
					debit: amount,
					credit: 0,
					memo: "AP control",
				},
				{ accountId: accounts.cash, debit: 0, credit: amount, memo: "Cash / bank" },
			],
		})
		await tx
			.update(apVouchers)
			.set({
				status: "paid",
				paidAt,
				paymentJournalEntryId: paymentEntryId,
				updatedAt: new Date(),
			})
			.where(eq(apVouchers.id, voucherId))
		const newPaid = round2(toNumber(inv.amountPaid) + amount)
		const newBalance = Math.max(round2(toNumber(inv.totalAmount) - newPaid), 0)
		await tx
			.update(apSupplierInvoices)
			.set({
				amountPaid: toMoney(newPaid),
				balanceDue: toMoney(newBalance),
				paymentStatus: newBalance <= 0.009 ? "paid" : "for_payment",
				updatedAt: new Date(),
			})
			.where(eq(apSupplierInvoices.id, inv.id))
		await this.createCashDisbursementRecord(tx, {
			invoice: inv,
			voucherId,
			amount,
			createdById: actorById,
			canonicalJournalEntryId: paymentEntryId,
			documentDate: paidAt,
			voucherReference,
		})
	}

	private async createCashDisbursementRecord(
		tx: any,
		input: {
			invoice: InvoiceRow
			voucherId: number
			amount: number
			createdById: string | null
			canonicalJournalEntryId: number
			reversalOfId?: number | null
			isReversal?: boolean
			documentDate?: Date
			voucherReference?: string
		}
	) {
		const [supplier] =
			input.invoice.supplierId && input.invoice.companyId
				? await tx
						.select({ name: suppliers.name, tin: suppliers.tin, address: suppliers.address })
						.from(suppliers)
						.where(
							and(
								eq(suppliers.id, input.invoice.supplierId),
								eq(suppliers.companyId, input.invoice.companyId)
							)
						)
						.limit(1)
				: []

		const reversal = input.isReversal ?? Boolean(input.reversalOfId)
		const invoiceGross = toNumber(input.invoice.grossAmount)
		const invoiceTax = toNumber(input.invoice.taxAmount)
		await tx.insert(looseleafSourceDocuments).values({
			companyId: input.invoice.companyId ?? "",
			branchId: input.invoice.branchId,
			documentType: "purchase",
			journalKind: "cash_disbursements",
			documentDate: input.documentDate ?? new Date(),
			partyTin: supplier?.tin ?? null,
			partyName: supplier?.name ?? "Supplier",
			partyAddress: supplier?.address ?? null,
			invoiceNo: input.invoice.invoiceNo,
			referenceNo: `${input.invoice.invoiceNo} / ${input.voucherReference ?? voucherNo(input.voucherId)}${reversal ? "-REV" : ""}`,
			sourceModule: reversal ? "accounts-payable-reversal" : "accounts-payable",
			sourceRecordId: String(input.voucherId),
			postingStatus: "posted",
			canonicalJournalEntryId: input.canonicalJournalEntryId,
			reversalOfId: input.reversalOfId ?? null,
			description: reversal
				? `Reversal of cash disbursement for purchase invoice ${input.invoice.invoiceNo}`
				: `Cash paid for purchase invoice ${input.invoice.invoiceNo}`,
			taxTreatment: toNumber(input.invoice.taxAmount) > 0 ? "vatable" : "tax_exempt",
			grossAmount: toMoney(reversal ? -Math.abs(input.amount) : input.amount),
			vatRate:
				invoiceTax > 0 && invoiceGross > 0 ? (invoiceTax / invoiceGross).toFixed(6) : "0.000000",
			createdById: input.createdById,
		})
	}

	private async matchPurchaseOrder(
		purchaseOrderId: number,
		companyId: string,
		branchId: number | null,
		supplierId: number,
		totals: { gross: number; tax: number; total: number },
		lines: LineInput[]
	) {
		const [po] = await this.db
			.select()
			.from(apPurchaseOrders)
			.where(
				and(
					eq(apPurchaseOrders.id, purchaseOrderId),
					eq(apPurchaseOrders.companyId, companyId),
					branchId ? eq(apPurchaseOrders.branchId, branchId) : undefined
				)
			)
			.limit(1)
		if (!po)
			throw new NotFoundException(`Purchase order #${purchaseOrderId} not found for matching.`)
		if (po.supplierId !== supplierId) {
			throw new BadRequestException("The matched purchase order belongs to a different supplier.")
		}
		const poLines = await this.db
			.select()
			.from(apPurchaseOrderLines)
			.where(eq(apPurchaseOrderLines.purchaseOrderId, purchaseOrderId))
			.orderBy(apPurchaseOrderLines.lineNo)

		const poTotal = toNumber(po.totalAmount)
		const poTax = toNumber(po.taxAmount)
		const exceedsTolerance = totals.total > poTotal * (1 + this.poTolerance) + 0.009

		// Match invoice lines to PO lines positionally for quantity/price comparison.
		const matchedPoLineIds = lines.map((_, index) => poLines[index]?.id ?? null)
		let status: InvoiceRow["discrepancyStatus"] = "none"
		const notes: string[] = []

		if (Math.abs(totals.total - poTotal) > 0.02) {
			let qtyMismatch = false
			let priceMismatch = false
			for (const [index, line] of lines.entries()) {
				const poLine = poLines[index]
				if (!poLine) continue
				if (Math.abs(toNumber(line.quantity) - toNumber(poLine.quantity)) > 0.0001)
					qtyMismatch = true
				if (Math.abs(toNumber(line.unitCost) - toNumber(poLine.unitCost)) > 0.009)
					priceMismatch = true
			}
			if (qtyMismatch) {
				status = "quantity"
				notes.push("Invoiced quantity differs from the purchase order.")
			} else if (priceMismatch) {
				status = "price"
				notes.push("Invoiced unit cost differs from the purchase order.")
			} else {
				status = "price"
				notes.push(
					`Invoice total ${totals.total.toFixed(2)} differs from PO total ${poTotal.toFixed(2)}.`
				)
			}
		} else if (Math.abs(totals.tax - poTax) > 0.02) {
			status = "tax"
			notes.push("Invoiced tax differs from the purchase order.")
		}

		return {
			discrepancyStatus: status,
			notes: notes.length ? notes.join(" ") : null,
			exceedsTolerance,
			matchedPoLineIds,
		}
	}

	private lineTotals(lines: LineInput[]) {
		let gross = 0
		let tax = 0
		for (const line of lines) {
			gross += round2(toNumber(line.quantity) * toNumber(line.unitCost))
			tax += toNumber(line.taxAmount)
		}
		gross = round2(gross)
		tax = round2(tax)
		return { gross, tax, total: round2(gross + tax) }
	}

	private assertLines(lines: LineInput[]) {
		for (const line of lines) {
			if (!line.description?.trim())
				throw new BadRequestException("Each line requires a description.")
			if (!Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0)
				throw new BadRequestException("Each line requires a positive quantity.")
			if (!Number.isFinite(Number(line.unitCost)) || Number(line.unitCost) < 0)
				throw new BadRequestException("Unit cost must be a valid non-negative number.")
			if (!Number.isFinite(Number(line.taxAmount ?? 0)) || Number(line.taxAmount ?? 0) < 0)
				throw new BadRequestException("Tax amount must be a valid non-negative number.")
		}
	}

	private async insertLines(
		tx: any,
		table: typeof apPurchaseOrderLines | typeof apSupplierInvoiceLines,
		fkColumn: "purchaseOrderId" | "supplierInvoiceId",
		parentId: number,
		lines: LineInput[],
		matchedPoLineIds?: Array<number | null>
	) {
		for (const [index, line] of lines.entries()) {
			const lineTotal = round2(
				toNumber(line.quantity) * toNumber(line.unitCost) + toNumber(line.taxAmount)
			)
			const values: Record<string, unknown> = {
				[fkColumn]: parentId,
				lineNo: index + 1,
				description: line.description.trim(),
				quantity: toQty(line.quantity),
				unitCost: toMoney(line.unitCost),
				taxAmount: toMoney(line.taxAmount ?? 0),
				lineTotal: toMoney(lineTotal),
				createdAt: new Date(),
			}
			if (fkColumn === "supplierInvoiceId") {
				values.matchedPoLineId = matchedPoLineIds?.[index] ?? null
				values.atc = line.atc?.trim().toUpperCase() || null
			}
			await tx.insert(table).values(values as any)
		}
	}

	private async assertNoDuplicateInvoice(
		supplierId: number,
		invoiceNo: string,
		companyId: string,
		executor: any = this.db
	) {
		const existing = await executor
			.select({ id: apSupplierInvoices.id })
			.from(apSupplierInvoices)
			.where(
				and(
					eq(apSupplierInvoices.companyId, companyId),
					eq(apSupplierInvoices.supplierId, supplierId),
					eq(apSupplierInvoices.invoiceNo, invoiceNo),
					ne(apSupplierInvoices.approvalStatus, "cancelled")
				)
			)
			.limit(1)
		if (existing[0]) {
			throw new BadRequestException(
				`Duplicate supplier invoice number ${invoiceNo} for this supplier.`
			)
		}
	}

	private async buyerVatRegistration(tx: any, companyId: string | null) {
		if (!companyId) throw new BadRequestException("A company is required for AP posting.")
		const [company] = await tx
			.select({ businessTaxRegime: companies.businessTaxRegime })
			.from(companies)
			.where(eq(companies.id, companyId))
			.limit(1)
		if (!company || !["vat", "non_vat"].includes(company.businessTaxRegime))
			throw new BadRequestException(
				"Choose Business Tax Registration in Company Profile before posting purchases."
			)
		return company.businessTaxRegime as "vat" | "non_vat"
	}

	private async postedJournalLines(
		tx: any,
		companyId: string | null,
		entryId: number | null
	): Promise<PostingLine[]> {
		if (!companyId || !entryId)
			throw new BadRequestException("The original posted AP journal is required.")
		const rows = await tx
			.select({
				accountCode: financeChartAccounts.accountCode,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				memo: glJournalEntryLines.remarks,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.innerJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.where(
				and(
					eq(glJournalEntries.id, entryId),
					eq(glJournalEntries.companyId, companyId),
					eq(glJournalEntries.sourceModule, "accounts-payable"),
					inArray(glJournalEntries.status, ["Posted", "Reversed"])
				)
			)
		const lines: PostingLine[] = rows.map((row: any) => ({
			accountCode: row.accountCode,
			debit: toNumber(row.debit),
			credit: toNumber(row.credit),
			memo: row.memo || "AP posting",
		}))
		if (
			lines.length < 2 ||
			lines.some(line => !line.accountCode) ||
			Math.abs(lines.reduce((total, line) => total + line.debit - line.credit, 0)) > 0.009
		)
			throw new BadRequestException(
				"The original posted AP journal is missing or unbalanced. Review it before settling or reversing."
			)
		return lines
	}

	private async accountMap(tx: any, companyId: string | null, paymentMethod = "bank_transfer") {
		if (!companyId) throw new BadRequestException("A company is required for AP account mapping.")
		const rows = await tx
			.select({ id: chartOfAccounts.id, accountCode: chartOfAccounts.accountCode })
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
		const byCode = new Map<string, number>(
			(rows as Array<{ id: number; accountCode: string }>).map(row => [row.accountCode, row.id])
		)
		const requireAccount = (codes: string[], purpose: string) => {
			const id = codes.map(code => byCode.get(code)).find(Boolean)
			if (!id) {
				throw new BadRequestException(
					`AP posting blocked: active posting account ${codes.join(" or ")} is required for ${purpose}.`
				)
			}
			return id
		}
		return {
			get expense() {
				return requireAccount(["5020", "5000"], "inventory or expense")
			},
			get inputTax() {
				return requireAccount(["1310"], "input VAT")
			},
			get apControl() {
				return requireAccount(["2110", "2000"], "accounts payable control")
			},
			get cash() {
				return requireAccount(
					[paymentMethod === "cash" ? "1010" : "1020"],
					"cash or bank settlement"
				)
			},
		}
	}

	private async postJournal(
		tx: any,
		input: {
			companyId: string | null
			branchId?: number | null
			supplierId?: number | null
			entryDate?: Date
			sourceDocumentType: string
			sourceDocumentId: string
			sourceReference?: string | null
			description: string
			postedById: string | null
			reversesJournalEntryId?: number | null
			lines: PostingLine[]
		}
	) {
		if (!input.companyId)
			throw new BadRequestException("A company is required to post AP journals.")
		const drafts = input.lines.filter(
			l => Math.abs(l.debit) > 0.0001 || Math.abs(l.credit) > 0.0001
		)
		const canonical = await this.canonicalPosting.postWithinTransaction(tx, {
			companyId: input.companyId,
			branchId: input.branchId ?? null,
			supplierId: input.supplierId ?? null,
			entryDate: input.entryDate ?? new Date(),
			sourceModule: "accounts-payable",
			sourceDocumentType: input.sourceDocumentType,
			sourceDocumentId: input.sourceDocumentId,
			sourceReference: input.sourceReference ?? null,
			description: input.description,
			postedById: input.postedById,
			reversesJournalEntryId: input.reversesJournalEntryId ?? null,
			lines: drafts.map(draft => ({
				...(draft.accountId
					? { primaryAccountId: draft.accountId }
					: { accountCode: draft.accountCode }),
				debit: draft.debit,
				credit: draft.credit,
				memo: draft.memo,
			})),
		})
		return canonical.journalEntryId
	}

	private async hydratePos(rows: PoRow[]): Promise<PoOutput[]> {
		if (rows.length === 0) return []
		const supplierMap = await this.supplierMap(rows)
		const lineRows = await this.db
			.select()
			.from(apPurchaseOrderLines)
			.where(
				inArray(
					apPurchaseOrderLines.purchaseOrderId,
					rows.map(r => r.id)
				)
			)
			.orderBy(apPurchaseOrderLines.lineNo)
		const linesByPo = new Map<number, typeof lineRows>()
		for (const line of lineRows) {
			const list = linesByPo.get(line.purchaseOrderId) ?? []
			list.push(line)
			linesByPo.set(line.purchaseOrderId, list)
		}
		return rows.map(row => {
			const supplier = row.supplierId
				? supplierMap.get(`${row.companyId}:${row.supplierId}`)
				: undefined
			const lines = (linesByPo.get(row.id) ?? []).map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				description: l.description,
				quantity: toQty(l.quantity),
				unitCost: toMoney(l.unitCost),
				taxAmount: toMoney(l.taxAmount),
				lineTotal: toMoney(l.lineTotal),
			}))
			return {
				id: row.id,
				branchId: row.branchId,
				poNo: row.poNo,
				supplierId: row.supplierId,
				supplierName: supplier?.name ?? null,
				supplierTin: supplier?.tin ?? null,
				poDate: toTimestamp(row.poDate) ?? new Date(0).toISOString(),
				expectedDelivery: toTimestamp(row.expectedDelivery),
				status: row.status,
				grossAmount: toMoney(row.grossAmount),
				taxAmount: toMoney(row.taxAmount),
				totalAmount: toMoney(row.totalAmount),
				notes: row.notes,
				lineCount: lines.length,
				lines,
				createdAt: toTimestamp(row.createdAt) ?? new Date(0).toISOString(),
			}
		})
	}

	private async hydrateInvoices(rows: InvoiceRow[]): Promise<InvoiceOutput[]> {
		if (rows.length === 0) return []
		const supplierMap = await this.supplierMap(rows)
		const poIds = rows
			.map(r => r.purchaseOrderId)
			.filter((id): id is number => typeof id === "number")
		const poRows = poIds.length
			? await this.db
					.select({ id: apPurchaseOrders.id, poNo: apPurchaseOrders.poNo })
					.from(apPurchaseOrders)
					.where(inArray(apPurchaseOrders.id, poIds))
			: []
		const poMap = new Map(poRows.map(p => [p.id, p.poNo]))
		const entryIds = rows
			.map(r => r.journalEntryId)
			.filter((id): id is number => typeof id === "number")
		const [entryRows, batchRows, bookRows] = entryIds.length
			? await Promise.all([
					this.db
						.select({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
						.from(glJournalEntries)
						.where(inArray(glJournalEntries.id, entryIds)),
					this.db
						.select({
							journalEntryId: journalBatches.journalEntryId,
							batchNo: journalBatches.batchNo,
						})
						.from(journalBatches)
						.where(inArray(journalBatches.journalEntryId, entryIds)),
					this.db
						.select({
							id: looseleafSourceDocuments.id,
							canonicalJournalEntryId: looseleafSourceDocuments.canonicalJournalEntryId,
						})
						.from(looseleafSourceDocuments)
						.where(inArray(looseleafSourceDocuments.canonicalJournalEntryId, entryIds)),
				])
			: [[], [], []]
		const entryMap = new Map(entryRows.map(e => [e.id, e.referenceNo]))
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
		const lineRows = await this.db
			.select()
			.from(apSupplierInvoiceLines)
			.where(
				inArray(
					apSupplierInvoiceLines.supplierInvoiceId,
					rows.map(r => r.id)
				)
			)
			.orderBy(apSupplierInvoiceLines.lineNo)
		const linesByInv = new Map<number, typeof lineRows>()
		for (const line of lineRows) {
			const list = linesByInv.get(line.supplierInvoiceId) ?? []
			list.push(line)
			linesByInv.set(line.supplierInvoiceId, list)
		}

		return rows.map(row => {
			const supplier = row.supplierId
				? supplierMap.get(`${row.companyId}:${row.supplierId}`)
				: undefined
			const lines = (linesByInv.get(row.id) ?? []).map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				atc: l.atc,
				description: l.description,
				quantity: toQty(l.quantity),
				unitCost: toMoney(l.unitCost),
				taxAmount: toMoney(l.taxAmount),
				lineTotal: toMoney(l.lineTotal),
			}))
			return {
				id: row.id,
				branchId: row.branchId,
				invoiceNo: row.invoiceNo,
				atc: row.atc,
				historicalRecord: row.historicalRecord ?? false,
				historicalBuyerVatRegistrationType:
					row.historicalBuyerVatRegistrationType === "vat" ||
					row.historicalBuyerVatRegistrationType === "non_vat"
						? row.historicalBuyerVatRegistrationType
						: null,
				historicalFactsConfirmed: row.historicalFactsConfirmed ?? false,
				historicalPayableConfirmed: row.historicalPayableConfirmed ?? false,
				supplierId: row.supplierId,
				supplierName: supplier?.name ?? null,
				supplierTin: supplier?.tin ?? null,
				invoiceDate: toTimestamp(row.invoiceDate) ?? new Date(0).toISOString(),
				dueDate: toTimestamp(row.dueDate),
				purchaseOrderId: row.purchaseOrderId,
				purchaseOrderNo: row.purchaseOrderId ? (poMap.get(row.purchaseOrderId) ?? null) : null,
				hasReceipt: row.hasReceipt,
				grossAmount: toMoney(row.grossAmount),
				taxAmount: toMoney(row.taxAmount),
				totalAmount: toMoney(row.totalAmount),
				amountPaid: toMoney(row.amountPaid),
				balanceDue: toMoney(row.balanceDue),
				paymentStatus: row.paymentStatus,
				discrepancyStatus: row.discrepancyStatus,
				discrepancyNotes: row.discrepancyNotes,
				approvalStatus: row.approvalStatus,
				postingStatus: row.postingStatus,
				journalEntryId: row.journalEntryId,
				journalEntryRef: row.journalEntryId ? (entryMap.get(row.journalEntryId) ?? null) : null,
				canonicalJournalEntryId: row.journalEntryId,
				batchNo: row.journalEntryId ? (batchMap.get(row.journalEntryId) ?? null) : null,
				bookRecordIds: row.journalEntryId ? (bookMap.get(row.journalEntryId) ?? []) : [],
				attachmentKey: row.attachmentKey,
				attachmentUrl: row.attachmentUrl,
				attachmentFileName: row.attachmentFileName,
				attachmentMimeType: row.attachmentMimeType,
				attachmentSize: row.attachmentSize,
				notes: row.notes,
				lineCount: lines.length,
				lines,
				createdAt: toTimestamp(row.createdAt) ?? new Date(0).toISOString(),
			}
		})
	}

	private async hydrateVouchers(rows: VoucherRow[]): Promise<VoucherOutput[]> {
		if (rows.length === 0) return []
		const invRows = await this.db
			.select({
				id: apSupplierInvoices.id,
				companyId: apSupplierInvoices.companyId,
				invoiceNo: apSupplierInvoices.invoiceNo,
				supplierId: apSupplierInvoices.supplierId,
			})
			.from(apSupplierInvoices)
			.where(
				inArray(
					apSupplierInvoices.id,
					rows.map(r => r.supplierInvoiceId)
				)
			)
		const invMap = new Map(invRows.map(i => [i.id, i]))
		const supplierMap = await this.supplierMap(invRows)
		const entryIds = rows
			.flatMap(r => [r.voucherJournalEntryId, r.paymentJournalEntryId])
			.filter((id): id is number => typeof id === "number")
		const [entryRows, batchRows, bookRows] = entryIds.length
			? await Promise.all([
					this.db
						.select({ id: glJournalEntries.id, referenceNo: glJournalEntries.referenceNo })
						.from(glJournalEntries)
						.where(inArray(glJournalEntries.id, entryIds)),
					this.db
						.select({
							journalEntryId: journalBatches.journalEntryId,
							batchNo: journalBatches.batchNo,
						})
						.from(journalBatches)
						.where(inArray(journalBatches.journalEntryId, entryIds)),
					this.db
						.select({
							id: looseleafSourceDocuments.id,
							canonicalJournalEntryId: looseleafSourceDocuments.canonicalJournalEntryId,
						})
						.from(looseleafSourceDocuments)
						.where(inArray(looseleafSourceDocuments.canonicalJournalEntryId, entryIds)),
				])
			: [[], [], []]
		const entryMap = new Map(entryRows.map(e => [e.id, e.referenceNo]))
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

		return rows.map(row => {
			const inv = invMap.get(row.supplierInvoiceId)
			const supplier = inv?.supplierId
				? supplierMap.get(`${row.companyId}:${inv.supplierId}`)
				: undefined
			return {
				id: row.id,
				branchId: row.branchId,
				voucherNo: row.voucherNo,
				supplierInvoiceId: row.supplierInvoiceId,
				supplierInvoiceNo: inv?.invoiceNo ?? `INV-${row.supplierInvoiceId}`,
				supplierName: supplier?.name ?? null,
				amount: toMoney(row.amount),
				status: row.status,
				paymentMethod: row.paymentMethod,
				paymentReference: row.paymentReference,
				proofAttachmentKey: row.proofAttachmentKey ?? null,
				proofAttachmentFileName: row.proofAttachmentFileName ?? null,
				proofAttachmentMimeType: row.proofAttachmentMimeType ?? null,
				proofAttachmentSize: row.proofAttachmentSize ?? null,
				voucherJournalRef: row.voucherJournalEntryId
					? (entryMap.get(row.voucherJournalEntryId) ?? null)
					: null,
				paymentJournalRef: row.paymentJournalEntryId
					? (entryMap.get(row.paymentJournalEntryId) ?? null)
					: null,
				canonicalJournalEntryId: row.paymentJournalEntryId,
				batchNo: row.paymentJournalEntryId
					? (batchMap.get(row.paymentJournalEntryId) ?? null)
					: null,
				bookRecordIds: row.paymentJournalEntryId
					? (bookMap.get(row.paymentJournalEntryId) ?? [])
					: [],
				paidAt: toTimestamp(row.paidAt),
				notes: row.notes,
				createdAt: toTimestamp(row.createdAt) ?? new Date(0).toISOString(),
			}
		})
	}

	private async supplierMap(
		references: Array<{ supplierId: number | null; companyId: string | null }>
	) {
		const ownedReferences = new Map<string, { supplierId: number; companyId: string }>()
		for (const reference of references) {
			if (typeof reference.supplierId === "number" && reference.companyId) {
				ownedReferences.set(`${reference.companyId}:${reference.supplierId}`, {
					supplierId: reference.supplierId,
					companyId: reference.companyId,
				})
			}
		}
		const rows = ownedReferences.size
			? await this.db
					.select({
						id: suppliers.id,
						companyId: suppliers.companyId,
						name: suppliers.name,
						tin: suppliers.tin,
					})
					.from(suppliers)
					.where(
						or(
							...Array.from(ownedReferences.values(), reference =>
								and(
									eq(suppliers.id, reference.supplierId),
									eq(suppliers.companyId, reference.companyId)
								)
							)
						)
					)
			: []
		return new Map(rows.map(s => [`${s.companyId}:${s.id}`, s]))
	}

	private async getVoucher(id: number, actorId?: string): Promise<VoucherOutput> {
		const row = await this.getVoucherRow(id)
		if (actorId) await this.assertCompany(row.companyId, actorId, row.branchId)
		const [hydrated] = await this.hydrateVouchers([row])
		if (!hydrated) throw new NotFoundException(`Voucher #${id} not found.`)
		return hydrated
	}

	private async getSupplier(id: number, companyId: string) {
		const [supplier] = await this.db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
			.limit(1)
		if (!supplier) throw new NotFoundException(`Supplier #${id} not found.`)
		return supplier
	}

	private async lockInvoice(tx: any, id: number): Promise<InvoiceRow> {
		const [row] = await tx
			.select()
			.from(apSupplierInvoices)
			.where(eq(apSupplierInvoices.id, id))
			.limit(1)
			.for("update")
		if (!row) throw new NotFoundException(`Supplier invoice #${id} not found.`)
		return row
	}

	private async lockVoucher(tx: any, id: number): Promise<VoucherRow> {
		const [row] = await tx
			.select()
			.from(apVouchers)
			.where(eq(apVouchers.id, id))
			.limit(1)
			.for("update")
		if (!row) throw new NotFoundException(`Voucher #${id} not found.`)
		return row
	}

	private assertPayableInvoice(inv: InvoiceRow) {
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved, undisputed invoices can be paid.")
		if (inv.postingStatus !== "posted")
			throw new BadRequestException("Post the AP invoice before creating a disbursement voucher.")
	}

	private paymentAmount(requested: number | undefined, inv: InvoiceRow) {
		const balance = toNumber(inv.balanceDue)
		const amount = requested === undefined ? round2(balance) : round2(requested)
		if (!Number.isFinite(amount) || amount <= 0.009)
			throw new BadRequestException("Voucher payment amount must be greater than zero.")
		if (amount > balance + 0.009)
			throw new BadRequestException("Payment amount exceeds the approved payable balance.")
		return amount
	}

	private paymentMethod(value: string | null | undefined) {
		const method = value?.trim().toLowerCase() || "bank_transfer"
		if (!["cash", "card", "bank_transfer", "check", "ewallet"].includes(method))
			throw new BadRequestException(
				"Choose cash, card, bank transfer, check, or e-wallet for a disbursement."
			)
		return method
	}

	private async getInvoiceRow(id: number) {
		const [row] = await this.db
			.select()
			.from(apSupplierInvoices)
			.where(eq(apSupplierInvoices.id, id))
			.limit(1)
		if (!row) throw new NotFoundException(`Supplier invoice #${id} not found.`)
		return row
	}

	private async getVoucherRow(id: number) {
		const [row] = await this.db.select().from(apVouchers).where(eq(apVouchers.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Voucher #${id} not found.`)
		return row
	}

	private async resolveUserWorkspace(actorId: string) {
		const scoped = getWorkspaceActor(actorId)
		if (scoped?.companyId) return { companyId: scoped.companyId, branchId: scoped.branchId ?? null }
		const [actor] = await this.db
			.select({ companyId: users.companyId, branchId: users.branchId })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor?.companyId)
			throw new BadRequestException(
				"The authenticated user is not assigned to a company workspace."
			)
		return { companyId: actor.companyId, branchId: actor.branchId ?? null }
	}

	private async assertCompany(companyId: string | null, actorId: string, branchId?: number | null) {
		const workspace = await this.resolveUserWorkspace(actorId)
		if (
			!companyId ||
			companyId !== workspace.companyId ||
			(workspace.branchId !== null && branchId !== workspace.branchId)
		)
			throw new NotFoundException(
				"The requested Accounts Payable record was not found in this company and branch workspace."
			)
	}

	private async writeAudit(
		input: {
			companyId: string | null
			userId: string | null
			action: "create" | "update" | "post" | "void" | "export"
			entityName: string
			entityId: string
			activity: string
			note?: string
			branchId?: number | null
		},
		executor: any = this.db
	) {
		let branchId = input.branchId ?? null
		const scoped = getWorkspaceActor(input.userId)
		if (branchId === null && scoped?.isClientWorkspace) branchId = scoped.branchId ?? null
		else if (branchId === null && input.userId) {
			const [actor] = await executor
				.select({ branchId: users.branchId })
				.from(users)
				.where(eq(users.id, input.userId))
				.limit(1)
			branchId = actor?.branchId ?? null
		}
		await executor.insert(auditLogs).values({
			companyId: input.companyId,
			branchId,
			userId: input.userId,
			action: input.action,
			module: "accounts-payable",
			entityName: input.entityName,
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
			createdAt: new Date(),
		})
	}
}

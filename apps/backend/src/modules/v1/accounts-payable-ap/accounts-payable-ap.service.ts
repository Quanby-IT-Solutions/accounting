import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	auditLogs,
	chartOfAccounts,
	glJournalEntries,
	journalBatches,
	looseleafSourceDocuments,
	suppliers,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"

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
	return `PO-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}
function voucherNo(id: number) {
	return `DV-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`
}

@Injectable()
export class AccountsPayableService {
	private readonly db = createDBClient()
	private readonly poTolerance = Number(process.env.AP_PO_TOLERANCE ?? DEFAULT_PO_TOLERANCE)

	constructor(private readonly canonicalPosting: CanonicalPostingService) {}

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
			input.approvalStatus
				? eq(apSupplierInvoices.approvalStatus, input.approvalStatus)
				: undefined,
			input.postingStatus ? eq(apSupplierInvoices.postingStatus, input.postingStatus) : undefined,
			input.discrepancyStatus
				? eq(apSupplierInvoices.discrepancyStatus, input.discrepancyStatus)
				: undefined,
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

	async createInvoice(input: CreateInvoiceInput, actorId: string): Promise<InvoiceOutput> {
		const workspace = await this.resolveUserWorkspace(actorId)
		const companyId = workspace.companyId
		const supplier = await this.getSupplier(input.supplierId, companyId)
		if (!input.invoiceNo.trim())
			throw new BadRequestException("Supplier invoice number is required.")
		if (!input.lines?.length)
			throw new BadRequestException("At least one invoice line is required.")
		this.assertLines(input.lines)

		// Validate duplicate supplier invoice number.
		await this.assertNoDuplicateInvoice(supplier.id, input.invoiceNo.trim())

		const totals = this.lineTotals(input.lines)
		const hasReceipt = input.hasReceipt ?? true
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
			// Validate matched invoice does not exceed PO tolerance without approval.
			if (match.exceedsTolerance && !input.approveDiscrepancy) {
				throw new BadRequestException(
					`Invoice total exceeds the matched PO by more than ${(this.poTolerance * 100).toFixed(0)}% tolerance. Approval is required to proceed.`
				)
			}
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
			const [inv] = await tx
				.insert(apSupplierInvoices)
				.values({
					companyId,
					branchId: workspace.branchId,
					supplierId: supplier.id,
					invoiceNo: input.invoiceNo.trim(),
					invoiceDate: parseDate(input.invoiceDate) ?? new Date(),
					dueDate: parseDate(input.dueDate),
					purchaseOrderId: input.purchaseOrderId ?? null,
					hasReceipt,
					grossAmount: toMoney(totals.gross),
					taxAmount: toMoney(totals.tax),
					totalAmount: toMoney(totals.total),
					amountPaid: "0",
					balanceDue: toMoney(totals.total),
					discrepancyStatus: discrepancy.status,
					discrepancyNotes: discrepancy.notes,
					// Supplier invoices are accepted automatically after the required
					// supplier document is uploaded; posting remains a separate action.
					approvalStatus: "approved",
					approvedById: createdById ?? undefined,
					postingStatus: "unposted",
					attachmentKey: input.attachmentKey?.trim() || null,
					attachmentUrl: input.attachmentUrl?.trim() || null,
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
			const invoiceLines = await tx
				.select({ description: apSupplierInvoiceLines.description })
				.from(apSupplierInvoiceLines)
				.where(eq(apSupplierInvoiceLines.supplierInvoiceId, inv.id))
			await tx.insert(looseleafSourceDocuments).values({
				companyId,
				branchId: workspace.branchId,
				documentType: "purchase",
				journalKind: "purchases_book",
				documentDate: inv.invoiceDate,
				partyTin: supplier.tin ?? null,
				partyName: supplier.name,
				partyAddress: supplier.address ?? null,
				invoiceNo: inv.invoiceNo,
				referenceNo: `AP-${inv.id}`,
				sourceModule: "accounts-payable",
				sourceRecordId: String(inv.id),
				postingStatus: "unposted",
				description:
					invoiceLines.map(line => line.description).filter(Boolean).join("; ") ||
					`Purchase invoice ${inv.invoiceNo}`,
				taxTreatment: totals.tax > 0 ? "vatable" : "tax_exempt",
				grossAmount: toMoney(totals.total),
				vatRate: totals.tax > 0 && totals.gross > 0 ? (totals.tax / totals.gross).toFixed(6) : "0.000000",
				createdById,
			})
			return inv
		})

		await this.writeAudit({
			companyId,
			userId: createdById,
			action: "create",
			entityName: "ap_supplier_invoice",
			entityId: String(created.id),
			activity: `Created supplier invoice ${input.invoiceNo.trim()} for ${supplier.name}`,
			note: input.notes,
		})
		if (discrepancy.status !== "none") {
			await this.writeAudit({
				companyId,
				userId: createdById,
				action: "update",
				entityName: "ap_supplier_invoice",
				entityId: String(created.id),
				activity: `Flagged ${discrepancy.status} discrepancy on invoice ${input.invoiceNo.trim()}`,
				note: discrepancy.notes ?? undefined,
			})
		}

		return this.getInvoice(created.id, actorId)
	}

	async approveInvoice(
		input: V1Inputs["accountsPayable"]["approveInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const inv = await this.getInvoiceRow(input.id)
		await this.assertCompany(inv.companyId, actorId, inv.branchId)
		if (inv.approvalStatus === "cancelled")
			throw new BadRequestException("Cancelled invoices cannot be approved.")
		if (inv.approvalStatus === "disputed")
			throw new BadRequestException("Resolve the dispute before approving the invoice.")
		if (inv.discrepancyStatus === "duplicate")
			throw new BadRequestException("Duplicate invoices cannot be approved.")
		await this.db
			.update(apSupplierInvoices)
			.set({
				approvalStatus: "approved",
				approvedById: actorId,
				updatedAt: new Date(),
			})
			.where(eq(apSupplierInvoices.id, input.id))
		await this.writeAudit({
			companyId: inv.companyId,
			userId: actorId,
			action: "update",
			entityName: "ap_supplier_invoice",
			entityId: String(input.id),
			activity: `Approved supplier invoice ${inv.invoiceNo}`,
		})
		return this.getInvoice(input.id, actorId)
	}

	async disputeInvoice(
		input: V1Inputs["accountsPayable"]["disputeInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const inv = await this.getInvoiceRow(input.id)
		await this.assertCompany(inv.companyId, actorId, inv.branchId)
		if (inv.postingStatus === "posted")
			throw new BadRequestException("Posted invoices cannot be disputed; reverse instead.")
		await this.db
			.update(apSupplierInvoices)
			.set({
				approvalStatus: "disputed",
				discrepancyNotes: input.reason?.trim() || inv.discrepancyNotes,
				updatedAt: new Date(),
			})
			.where(eq(apSupplierInvoices.id, input.id))
		await this.writeAudit({
			companyId: inv.companyId,
			userId: actorId,
			action: "update",
			entityName: "ap_supplier_invoice",
			entityId: String(input.id),
			activity: `Disputed supplier invoice ${inv.invoiceNo}`,
			note: input.reason,
		})
		return this.getInvoice(input.id, actorId)
	}

	async postInvoice(
		input: V1Inputs["accountsPayable"]["postInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const inv = await this.getInvoiceRow(input.id)
		await this.assertCompany(inv.companyId, actorId, inv.branchId)
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved invoices can be posted.")
		if (inv.postingStatus === "posted") throw new BadRequestException("Invoice is already posted.")

		const entryId = await this.db.transaction(async tx => {
			const accounts = await this.accountMap(tx, inv.companyId)
			const gross = Math.abs(toNumber(inv.grossAmount))
			const tax = Math.abs(toNumber(inv.taxAmount))
			const total = round2(gross + tax)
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
					{ accountId: accounts.expense, debit: gross, credit: 0, memo: "Inventory / expense" },
					{ accountId: accounts.inputTax, debit: tax, credit: 0, memo: "Input tax" },
					{ accountId: accounts.apControl, debit: 0, credit: total, memo: "AP control" },
				],
			})
			const [supplier] = inv.supplierId
				? await tx
						.select({ name: suppliers.name, tin: suppliers.tin, address: suppliers.address })
						.from(suppliers)
						.where(eq(suppliers.id, inv.supplierId))
						.limit(1)
				: []
			await tx
				.update(looseleafSourceDocuments)
				.set({
					postingStatus: "posted",
					canonicalJournalEntryId: id,
					partyTin: supplier?.tin ?? null,
					partyName: supplier?.name ?? "Supplier",
					partyAddress: supplier?.address ?? null,
					grossAmount: toMoney(total),
					vatRate: tax > 0 && gross > 0 ? (tax / gross).toFixed(6) : "0.000000",
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(looseleafSourceDocuments.journalKind, "purchases_book"),
						eq(looseleafSourceDocuments.sourceModule, "accounts-payable"),
						eq(looseleafSourceDocuments.sourceRecordId, String(inv.id))
					)
				)
			await tx
				.update(apSupplierInvoices)
				.set({
					postingStatus: "posted",
					journalEntryId: id,
					balanceDue: toMoney(total),
					updatedAt: new Date(),
				})
				.where(eq(apSupplierInvoices.id, inv.id))
			return id
		})

		await this.writeAudit({
			companyId: inv.companyId,
			userId: actorId,
			action: "post",
			entityName: "ap_supplier_invoice",
			entityId: String(input.id),
			activity: `Posted AP invoice ${inv.invoiceNo} to inventory/expense, input tax, and AP control`,
		})
		if (!entryId) throw new BadRequestException("Failed to post the AP invoice.")
		return this.getInvoice(input.id, actorId)
	}

	async cancelInvoice(
		input: V1Inputs["accountsPayable"]["cancelInvoice"],
		actorId: string
	): Promise<InvoiceOutput> {
		const inv = await this.getInvoiceRow(input.id)
		await this.assertCompany(inv.companyId, actorId, inv.branchId)
		if (toNumber(inv.amountPaid) > 0)
			throw new BadRequestException("Paid invoices cannot be cancelled; reverse the voucher first.")

		await this.db.transaction(async tx => {
			let reversalId: number | null = null
			if (inv.postingStatus === "posted" && inv.journalEntryId) {
				const accounts = await this.accountMap(tx, inv.companyId)
				const gross = Math.abs(toNumber(inv.grossAmount))
				const tax = Math.abs(toNumber(inv.taxAmount))
				const total = round2(gross + tax)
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
					lines: [
						{ accountId: accounts.apControl, debit: total, credit: 0, memo: "Reverse AP control" },
						{ accountId: accounts.inputTax, debit: 0, credit: tax, memo: "Reverse input tax" },
						{
							accountId: accounts.expense,
							debit: 0,
							credit: gross,
							memo: "Reverse inventory / expense",
						},
					],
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
		})

		await this.writeAudit({
			companyId: inv.companyId,
			userId: actorId,
			action: "void",
			entityName: "ap_supplier_invoice",
			entityId: String(input.id),
			activity: `Cancelled/reversed AP invoice ${inv.invoiceNo}`,
			note: input.reason,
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
		const inv = await this.getInvoiceRow(input.supplierInvoiceId)
		await this.assertCompany(inv.companyId, actorId, inv.branchId)
		// Prevent paying unapproved, disputed, cancelled, or already-paid invoices.
		if (inv.approvalStatus === "disputed")
			throw new BadRequestException("Disputed invoices cannot be paid.")
		if (inv.approvalStatus === "cancelled")
			throw new BadRequestException("Cancelled invoices cannot be paid.")
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved invoices can be paid.")
		if (inv.postingStatus !== "posted")
			throw new BadRequestException("Post the AP invoice before creating a disbursement voucher.")
		const balance = toNumber(inv.balanceDue)
		if (balance <= 0.009) throw new BadRequestException("Invoice is already fully paid.")

		const amount = input.amount !== undefined ? round2(input.amount) : round2(balance)
		if (amount <= 0.009) {
			throw new BadRequestException("Voucher payment amount must be greater than zero.")
		}
		// Validate payment amount does not exceed approved payable balance.
		if (amount > balance + 0.009)
			throw new BadRequestException("Payment amount exceeds the approved payable balance.")

		const companyId = inv.companyId
		const actorById = actorId

		const created = await this.db.transaction(async tx => {
			const [voucher] = await tx
				.insert(apVouchers)
				.values({
					companyId,
					branchId: inv.branchId,
					voucherNo: `DV-NEW-${Date.now()}`,
					supplierInvoiceId: inv.id,
					amount: toMoney(amount),
					status: "approved",
					paymentMethod: input.paymentMethod?.trim() || "bank_transfer",
					paymentReference: input.paymentReference?.trim() || null,
					notes: input.notes?.trim() || null,
					approvedById: actorById,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()
			if (!voucher) throw new BadRequestException("Failed to create disbursement voucher.")
			await tx
				.update(apVouchers)
				.set({ voucherNo: voucherNo(voucher.id) })
				.where(eq(apVouchers.id, voucher.id))

			if (input.payImmediately) {
				await this.applyPayment(tx, voucher.id, inv, amount, actorById)
			}
			return voucher
		})

		await this.writeAudit({
			companyId,
			userId: actorById,
			action: "create",
			entityName: "ap_voucher",
			entityId: String(created.id),
			activity: `Created disbursement voucher ${voucherNo(created.id)} for invoice ${inv.invoiceNo}`,
			note: input.notes,
		})
		return this.getVoucher(created.id, actorId)
	}

	async payVoucher(
		input: V1Inputs["accountsPayable"]["payVoucher"],
		actorId: string
	): Promise<VoucherOutput> {
		const voucher = await this.getVoucherRow(input.id)
		await this.assertCompany(voucher.companyId, actorId, voucher.branchId)
		if (voucher.status === "paid") throw new BadRequestException("Voucher is already paid.")
		if (voucher.status === "cancelled" || voucher.status === "reversed") {
			throw new BadRequestException("Cancelled/reversed vouchers cannot be paid.")
		}
		const inv = await this.getInvoiceRow(voucher.supplierInvoiceId)
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved invoices can be paid.")
		const balance = toNumber(inv.balanceDue)
		const amount =
			input.amount !== undefined
				? round2(input.amount)
				: round2(toNumber(voucher.amount) || balance)
		if (amount <= 0.009) {
			throw new BadRequestException("Voucher payment amount must be greater than zero.")
		}
		if (amount > balance + 0.009)
			throw new BadRequestException("Payment amount exceeds the approved payable balance.")

		await this.db.transaction(async tx => {
			await tx
				.update(apVouchers)
				.set({
					amount: toMoney(amount),
					paymentMethod: input.paymentMethod?.trim() || voucher.paymentMethod,
					paymentReference: input.paymentReference?.trim() || voucher.paymentReference,
				})
				.where(eq(apVouchers.id, voucher.id))
			await this.applyPayment(tx, voucher.id, inv, amount, actorId)
		})

		await this.writeAudit({
			companyId: voucher.companyId,
			userId: actorId,
			action: "update",
			entityName: "ap_voucher",
			entityId: String(input.id),
			activity: `Posted payment for voucher ${voucher.voucherNo}`,
		})
		return this.getVoucher(input.id, actorId)
	}

	async reverseVoucher(
		input: V1Inputs["accountsPayable"]["reverseVoucher"],
		actorId: string
	): Promise<VoucherOutput> {
		const voucher = await this.getVoucherRow(input.id)
		await this.assertCompany(voucher.companyId, actorId, voucher.branchId)
		if (voucher.status !== "paid")
			throw new BadRequestException("Only paid vouchers can be reversed.")
		const inv = await this.getInvoiceRow(voucher.supplierInvoiceId)
		const amount = round2(toNumber(voucher.amount))

		await this.db.transaction(async tx => {
			const accounts = await this.accountMap(tx, voucher.companyId)
			const reversalId = await this.postJournal(tx, {
				companyId: voucher.companyId,
				branchId: voucher.branchId,
				supplierId: inv.supplierId,
				entryDate: new Date(),
				sourceDocumentType: "ap_voucher_reversal",
				sourceDocumentId: String(voucher.id),
				sourceReference: voucher.voucherNo,
				description: `Voucher ${voucher.voucherNo} payment reversal`,
				postedById: actorId,
				reversesJournalEntryId: voucher.paymentJournalEntryId,
				lines: [
					{ accountId: accounts.cash, debit: amount, credit: 0, memo: "Reverse cash/bank" },
					{ accountId: accounts.apControl, debit: 0, credit: amount, memo: "Restore AP control" },
				],
			})
			await tx
				.update(apVouchers)
				.set({ status: "reversed", reversalJournalEntryId: reversalId, updatedAt: new Date() })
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
			})
			const newPaid = Math.max(toNumber(inv.amountPaid) - amount, 0)
			await tx
				.update(apSupplierInvoices)
				.set({
					amountPaid: toMoney(newPaid),
					balanceDue: toMoney(Math.max(toNumber(inv.totalAmount) - newPaid, 0)),
					updatedAt: new Date(),
				})
				.where(eq(apSupplierInvoices.id, inv.id))
		})

		await this.writeAudit({
			companyId: voucher.companyId,
			userId: actorId,
			action: "void",
			entityName: "ap_voucher",
			entityId: String(input.id),
			activity: `Reversed payment for voucher ${voucher.voucherNo}`,
			note: input.reason,
		})
		return this.getVoucher(input.id, actorId)
	}

	// ── Internal helpers ───────────────────────────────────────────────────────

	private async applyPayment(
		tx: any,
		voucherId: number,
		inv: InvoiceRow,
		amount: number,
		actorById: string | null
	) {
		const accounts = await this.accountMap(tx, inv.companyId)
		const paymentEntryId = await this.postJournal(tx, {
			companyId: inv.companyId,
			branchId: inv.branchId,
			supplierId: inv.supplierId,
			entryDate: new Date(),
			sourceDocumentType: "ap_voucher_payment",
			sourceDocumentId: String(voucherId),
			sourceReference: voucherNo(voucherId),
			description: `Voucher payment for invoice ${inv.invoiceNo}`,
			postedById: actorById,
			lines: [
				{ accountId: accounts.apControl, debit: amount, credit: 0, memo: "AP control" },
				{ accountId: accounts.cash, debit: 0, credit: amount, memo: "Cash / bank" },
			],
		})
		await tx
			.update(apVouchers)
			.set({
				status: "paid",
				paidAt: new Date(),
				paymentJournalEntryId: paymentEntryId,
				updatedAt: new Date(),
			})
			.where(eq(apVouchers.id, voucherId))
		const newPaid = round2(toNumber(inv.amountPaid) + amount)
		const newBalance = Math.max(round2(toNumber(inv.totalAmount) - newPaid), 0)
		await tx
			.update(apSupplierInvoices)
			.set({ amountPaid: toMoney(newPaid), balanceDue: toMoney(newBalance), updatedAt: new Date() })
			.where(eq(apSupplierInvoices.id, inv.id))
		await this.createCashDisbursementRecord(tx, {
			invoice: inv,
			voucherId,
			amount,
			createdById: actorById,
			canonicalJournalEntryId: paymentEntryId,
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
		}
	) {
		const [supplier] = input.invoice.supplierId
			? await tx
					.select({ name: suppliers.name, tin: suppliers.tin, address: suppliers.address })
					.from(suppliers)
					.where(eq(suppliers.id, input.invoice.supplierId))
					.limit(1)
			: []

		await tx.insert(looseleafSourceDocuments).values({
			companyId: input.invoice.companyId ?? "",
			branchId: input.invoice.branchId,
			documentType: "purchase",
			journalKind: "cash_disbursements",
			documentDate: new Date(),
			partyTin: supplier?.tin ?? null,
			partyName: supplier?.name ?? "Supplier",
			partyAddress: supplier?.address ?? null,
			invoiceNo: input.invoice.invoiceNo,
			referenceNo: `${input.invoice.invoiceNo} / ${voucherNo(input.voucherId)}${input.reversalOfId ? "-REV" : ""}`,
			sourceModule: input.reversalOfId ? "accounts-payable-reversal" : "accounts-payable",
			sourceRecordId: String(input.voucherId),
			postingStatus: "posted",
			canonicalJournalEntryId: input.canonicalJournalEntryId,
			reversalOfId: input.reversalOfId ?? null,
			description: input.reversalOfId
				? `Reversal of cash disbursement for purchase invoice ${input.invoice.invoiceNo}`
				: `Cash paid for purchase invoice ${input.invoice.invoiceNo}`,
			taxTreatment: toNumber(input.invoice.taxAmount) > 0 ? "vatable" : "tax_exempt",
			grossAmount: toMoney(input.reversalOfId ? -Math.abs(input.amount) : input.amount),
			vatRate: "0.120000",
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
			if (toNumber(line.quantity) <= 0)
				throw new BadRequestException("Each line requires a positive quantity.")
			if (toNumber(line.unitCost) < 0)
				throw new BadRequestException("Unit cost cannot be negative.")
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
			if (fkColumn === "supplierInvoiceId")
				values.matchedPoLineId = matchedPoLineIds?.[index] ?? null
			await tx.insert(table).values(values as any)
		}
	}

	private async assertNoDuplicateInvoice(supplierId: number, invoiceNo: string) {
		const existing = await this.db
			.select({ id: apSupplierInvoices.id })
			.from(apSupplierInvoices)
			.where(
				and(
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

	private async accountMap(tx: any, companyId: string | null) {
		if (!companyId) throw new BadRequestException("A company is required for AP account mapping.")
		const rows = await tx
			.select({ id: chartOfAccounts.id, accountCode: chartOfAccounts.accountCode })
			.from(chartOfAccounts)
			.where(and(eq(chartOfAccounts.companyId, companyId), eq(chartOfAccounts.isActive, true)))
		const byCode = new Map<string, number>(
			(rows as Array<{ id: number; accountCode: string }>).map(row => [row.accountCode, row.id])
		)
		const requireAccount = (code: string, purpose: string) => {
			const id = byCode.get(code)
			if (!id) {
				throw new BadRequestException(
					`AP posting blocked: active account ${code} is required for ${purpose}.`
				)
			}
			return id
		}
		return {
			expense: requireAccount("5020", "inventory or expense"),
			inputTax: requireAccount("1310", "input VAT"),
			apControl: requireAccount("2110", "accounts payable control"),
			cash: requireAccount("1020", "cash or bank settlement"),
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
			lines: Array<{ accountId: number; debit: number; credit: number; memo: string }>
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
				primaryAccountId: draft.accountId,
				debit: draft.debit,
				credit: draft.credit,
				memo: draft.memo,
			})),
		})
		return canonical.journalEntryId
	}

	private async hydratePos(rows: PoRow[]): Promise<PoOutput[]> {
		if (rows.length === 0) return []
		const supplierMap = await this.supplierMap(rows.map(r => r.supplierId))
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
			const supplier = row.supplierId ? supplierMap.get(row.supplierId) : undefined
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
		const supplierMap = await this.supplierMap(rows.map(r => r.supplierId))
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
			const supplier = row.supplierId ? supplierMap.get(row.supplierId) : undefined
			const lines = (linesByInv.get(row.id) ?? []).map(l => ({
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
				invoiceNo: row.invoiceNo,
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
		const supplierMap = await this.supplierMap(invRows.map(i => i.supplierId))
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
			const supplier = inv?.supplierId ? supplierMap.get(inv.supplierId) : undefined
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

	private async supplierMap(ids: Array<number | null>) {
		const supplierIds = Array.from(
			new Set(ids.filter((id): id is number => typeof id === "number"))
		)
		const rows = supplierIds.length
			? await this.db
					.select({ id: suppliers.id, name: suppliers.name, tin: suppliers.tin })
					.from(suppliers)
					.where(inArray(suppliers.id, supplierIds))
			: []
		return new Map(rows.map(s => [s.id, s]))
	}

	private async getVoucher(id: number, actorId?: string): Promise<VoucherOutput> {
		const row = await this.getVoucherRow(id)
		if (actorId) await this.assertCompany(row.companyId, actorId, row.branchId)
		const [hydrated] = await this.hydrateVouchers([row])
		if (!hydrated) throw new NotFoundException(`Voucher #${id} not found.`)
		return hydrated
	}

	private async getSupplier(id: number, _companyId: string) {
		const [supplier] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
		if (!supplier) throw new NotFoundException(`Supplier #${id} not found.`)
		return supplier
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

	private async writeAudit(input: {
		companyId: string | null
		userId: string | null
		action: "create" | "update" | "post" | "void" | "export"
		entityName: string
		entityId: string
		activity: string
		note?: string
		branchId?: number | null
	}) {
		let branchId = input.branchId ?? null
		if (branchId === null && input.userId) {
			const [actor] = await this.db
				.select({ branchId: users.branchId })
				.from(users)
				.where(eq(users.id, input.userId))
				.limit(1)
			branchId = actor?.branchId ?? null
		}
		await this.db.insert(auditLogs).values({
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

import {
	BadRequestException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, gt, gte, inArray, lt, ne, or, sql } from "drizzle-orm"

import { withholdingForAtc } from "@repo/contracts/withholding-amount"
import { createDBClient } from "@repo/db/client"
import {
	apPurchaseOrderLines,
	apPurchaseOrders,
	apSupplierInvoiceLines,
	apSupplierInvoices,
	apVouchers,
	chartOfAccounts,
	companies,
	financeChartAccounts,
	gamPageCollections,
	glJournalEntries,
	glJournalEntryLines,
	journalBatches,
	looseleafSourceDocuments,
	suppliers,
	taxTypes,
	users,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { publicCompanyTin } from "@/common/company/company-identity"
import { buildAccountingForm } from "@/common/documents/accounting-form"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { S3Service } from "@/modules/s3/s3.service"
import {
	assertCompanyStorageKey,
	MAX_UPLOAD_BYTES,
	validateUpload,
} from "@/modules/upload/upload-policy"
import { CanonicalPostingService } from "@/modules/v1/accounting-engine/canonical-posting.service"
import {
	businessDateKey,
	businessTimestamp,
	endOfBusinessDay,
} from "@/modules/v1/sales-controls/business-day"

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
type PayableSource = InvoiceRow | PoRow
const isPurchaseOrder = (source: PayableSource): source is PoRow => "poNo" in source
const sourceNo = (source: PayableSource) =>
	isPurchaseOrder(source) ? source.poNo : source.invoiceNo
const sourceDate = (source: PayableSource) =>
	isPurchaseOrder(source) ? source.poDate : source.invoiceDate
type LineInput = CreatePoInput["lines"][number]

/** Supplier ATCs: a legacy single code, a delimited list, or the stored JSON array. */
function supplierAtcCodes(value: string | null | undefined): string[] {
	if (!value) return []
	const trimmed = value.trim()
	if (trimmed.startsWith("[")) {
		try {
			const parsed: unknown = JSON.parse(trimmed)
			if (Array.isArray(parsed))
				return parsed
					.filter((code): code is string => typeof code === "string")
					.map(code => code.trim().toUpperCase())
					.filter(Boolean)
		} catch {
			// Not JSON: fall back to the delimited form.
		}
	}
	return trimmed
		.split(",")
		.map(code => code.trim().toUpperCase())
		.filter(Boolean)
}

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

const AP_POSTING_MODULE = "ap-posting-accounts"
const AP_WITHHOLDING_MODULE = "ap-withholding"

type PostingAccountRow = {
	id: number
	accountCode: string
	accountName: string
	accountType: string
}

type PostingAccountChoice = {
	inputVatAccountId?: number | null
	expenseAccountId?: number | null
	apControlAccountId?: number | null
	withholdingPayableAccountId?: number | null
	saveInputVatAccount?: boolean
	saveWithholdingAccount?: boolean
}

type StoredWithholding = {
	lines: { lineNo: number; withholdingAmount: string }[]
	total: string
	recognized: string
}

function postingAccountId(value: unknown) {
	const id = Number(value)
	return Number.isInteger(id) && id > 0 ? id : null
}

function resolvePostingAccount(
	rows: PostingAccountRow[],
	explicit: number | null | undefined,
	saved: number | null,
	codes: string[],
	purpose: string
) {
	if (explicit !== undefined && explicit !== null) {
		const selected = rows.find(row => row.id === explicit)
		if (!selected)
			throw new BadRequestException(
				`The ${purpose} account must be an active posting account in this company.`
			)
		return selected.id
	}
	if (saved !== null && rows.some(row => row.id === saved)) return saved
	return (
		codes
			.map(code => rows.find(row => row.accountCode === code)?.id)
			.find(id => id !== undefined) ?? null
	)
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
			input.forInvoice
				? sql`${apPurchaseOrders.branchId} IS NOT DISTINCT FROM ${workspace.branchId}`
				: workspace.branchId
					? eq(apPurchaseOrders.branchId, workspace.branchId)
					: undefined,
			input.status ? eq(apPurchaseOrders.status, input.status) : undefined,
			input.supplierId ? eq(apPurchaseOrders.supplierId, input.supplierId) : undefined,
			input.forInvoice ? inArray(apPurchaseOrders.status, ["draft", "approved"]) : undefined,
			input.forInvoice ? eq(apPurchaseOrders.amountPaid, "0.00") : undefined,
			input.forInvoice ? eq(apPurchaseOrders.paymentStatus, "for_payment") : undefined,
			input.forInvoice ? gt(apPurchaseOrders.balanceDue, "0.00") : undefined,
		].filter(Boolean)
		const rows =
			filters.length > 0
				? await this.db
						.select()
						.from(apPurchaseOrders)
						.where(and(...filters))
						.orderBy(desc(apPurchaseOrders.id))
				: await this.db.select().from(apPurchaseOrders).orderBy(desc(apPurchaseOrders.id))

		const hydrated = (await this.hydratePos(rows)).filter(
			po => !input.forInvoice || !po.hasLinkedInvoice
		)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated
		return hydrated.filter(po =>
			[po.poNo, po.referenceNo ?? "", po.supplierName ?? "", po.supplierTin ?? ""]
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
		this.assertSupplierAtcs(input.lines, supplier)
		await this.verifyInvoiceAttachment(input, companyId)
		const poDate = apSourceDate(input.poDate, "Purchase order date") ?? new Date()
		const expectedDelivery = apSourceDate(input.expectedDelivery, "Expected delivery")
		const dueDate = apSourceDate(input.dueDate, "Due date")

		const totals = this.lineTotals(input.lines)
		const createdById = actorId

		const created = await this.db.transaction(async tx => {
			await this.keepPostingChoice(tx, companyId, createdById, input)
			const withholding = await this.lineWithholdingAmounts(tx, input.lines, supplier.atc)
			const withholdingTotal = round2(withholding.reduce((sum, amount) => sum + amount, 0))
			const amountDue = round2(totals.total - withholdingTotal)
			const [po] = await tx
				.insert(apPurchaseOrders)
				.values({
					companyId,
					branchId: workspace.branchId,
					poNo: `PO-NEW-${randomUUID()}`,
					referenceNo: input.referenceNo?.trim() || null,
					supplierId: supplier.id,
					poDate,
					expectedDelivery,
					dueDate,
					status: "draft",
					grossAmount: toMoney(totals.gross),
					taxAmount: toMoney(totals.tax),
					totalAmount: toMoney(totals.total),
					amountPaid: "0.00",
					balanceDue: toMoney(amountDue),
					paymentStatus: "for_payment",
					attachmentKey: input.attachmentKey ?? null,
					attachmentUrl: input.attachmentKey
						? `/upload/file?key=${encodeURIComponent(input.attachmentKey)}`
						: null,
					attachmentFileName: input.attachmentFileName ?? null,
					attachmentMimeType: input.attachmentMimeType ?? null,
					attachmentSize: input.attachmentSize ?? null,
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
			await this.writeWithholding(tx, companyId, createdById, "po", po.id, withholding)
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

	async payableVoucherPdf(id: number, actorId: string) {
		const { companyId, branchId } = await this.resolveUserWorkspace(actorId)
		const lines = await this.db
			.select({
				organization: companies.legalName,
				address: companies.businessAddress,
				tin: companies.tin,
				invoiceNo: apSupplierInvoices.invoiceNo,
				invoiceDate: apSupplierInvoices.invoiceDate,
				dueDate: apSupplierInvoices.dueDate,
				invoiceTotal: apSupplierInvoices.totalAmount,
				supplierName: suppliers.name,
				supplierTin: suppliers.tin,
				journalReference: glJournalEntries.referenceNo,
				entryDate: glJournalEntries.entryDate,
				currency: glJournalEntries.currencyCode,
				postedAt: glJournalEntries.postedAt,
				postedBy: users.name,
				accountCode: financeChartAccounts.accountCode,
				accountTitle: financeChartAccounts.title,
				memo: glJournalEntryLines.remarks,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				totalDebit: sql<string>`(sum(${glJournalEntryLines.debitAmount}) over ())::text`,
				totalCredit: sql<string>`(sum(${glJournalEntryLines.creditAmount}) over ())::text`,
			})
			.from(apSupplierInvoices)
			.innerJoin(companies, eq(companies.id, apSupplierInvoices.companyId))
			.leftJoin(
				suppliers,
				and(
					eq(suppliers.id, apSupplierInvoices.supplierId),
					eq(suppliers.companyId, apSupplierInvoices.companyId)
				)
			)
			.innerJoin(
				glJournalEntries,
				and(
					eq(glJournalEntries.id, apSupplierInvoices.journalEntryId),
					eq(glJournalEntries.companyId, apSupplierInvoices.companyId),
					sql`${glJournalEntries.branchId} is not distinct from ${apSupplierInvoices.branchId}`,
					eq(glJournalEntries.sourceModule, "accounts-payable"),
					eq(glJournalEntries.sourceDocumentType, "ap_supplier_invoice"),
					eq(glJournalEntries.sourceDocumentId, sql`${apSupplierInvoices.id}::text`),
					eq(glJournalEntries.status, "Posted")
				)
			)
			.innerJoin(glJournalEntryLines, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.leftJoin(financeChartAccounts, eq(financeChartAccounts.id, glJournalEntryLines.accountId))
			.leftJoin(users, eq(users.id, glJournalEntries.postedById))
			.where(
				and(
					eq(apSupplierInvoices.id, id),
					eq(apSupplierInvoices.companyId, companyId),
					branchId === null ? undefined : eq(apSupplierInvoices.branchId, branchId),
					eq(apSupplierInvoices.postingStatus, "posted")
				)
			)
			.orderBy(asc(glJournalEntryLines.lineNo))
		const [voucher] = lines
		if (!voucher)
			throw new NotFoundException("No posted payable voucher was found for this invoice.")
		if (
			lines.length < 2 ||
			voucher.totalDebit !== voucher.totalCredit ||
			lines.some(line => !line.accountCode)
		) {
			throw new BadRequestException("The posted payable journal is incomplete or out of balance.")
		}
		const tin = publicCompanyTin(voucher.tin)
		return buildAccountingForm({
			title: "Accounts Payable Voucher",
			organization: voucher.organization,
			address: voucher.address,
			registration: tin ? `TIN ${tin}` : undefined,
			status: "POSTED PAYABLE RECOGNITION",
			fields: [
				["Supplier invoice", voucher.invoiceNo],
				["Supplier", voucher.supplierName],
				["Supplier TIN", voucher.supplierTin],
				["Invoice date", businessDateKey(voucher.invoiceDate)],
				["Due date", voucher.dueDate && businessDateKey(voucher.dueDate)],
				["Posting reference", voucher.journalReference],
				["Posting date", businessDateKey(voucher.entryDate)],
				["Currency", voucher.currency ?? "PHP"],
				["Invoice total", voucher.invoiceTotal],
			],
			columns: [
				{ label: "Account code", width: 85 },
				{ label: "Account and particulars", width: 250 },
				{ label: "Debit", width: 90, right: true },
				{ label: "Credit", width: 90, right: true },
			],
			rows: [
				...lines.map(line => [
					line.accountCode ?? "",
					[line.accountTitle, line.memo].filter(Boolean).join("\n"),
					line.debit,
					line.credit,
				]),
				["", "Totals", voucher.totalDebit, voucher.totalCredit],
			],
			closingFields: [
				["Posted by", voucher.postedBy],
				["Posted on", voucher.postedAt && businessTimestamp(voucher.postedAt)],
				["Generated at", businessTimestamp(new Date())],
			],
		})
	}

	async listExpenses(
		input: NonNullable<V1Inputs["accountsPayable"]["listExpenses"]>,
		actorId: string
	): Promise<V1Outputs["accountsPayable"]["listExpenses"]> {
		const { companyId, branchId } = await this.resolveUserWorkspace(actorId)
		const from = apSourceDate(input.dateFrom, "Start date")
		const to = apSourceDate(input.dateTo, "End date")
		const upperBound = to ? new Date(endOfBusinessDay(to).getTime() + 1) : null
		const rows = await this.db
			.select({
				id: glJournalEntryLines.id,
				invoiceId: apSupplierInvoices.id,
				invoiceNo: apSupplierInvoices.invoiceNo,
				supplierName: suppliers.name,
				entryDate: glJournalEntries.entryDate,
				journalReference: glJournalEntries.referenceNo,
				accountCode: chartOfAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				memo: glJournalEntryLines.remarks,
				journalDescription: glJournalEntries.description,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
			})
			.from(apSupplierInvoices)
			.innerJoin(
				glJournalEntries,
				and(
					eq(glJournalEntries.companyId, apSupplierInvoices.companyId),
					eq(glJournalEntries.sourceModule, "accounts-payable"),
					eq(glJournalEntries.sourceDocumentId, sql`${apSupplierInvoices.id}::text`),
					or(
						and(
							eq(glJournalEntries.id, apSupplierInvoices.journalEntryId),
							eq(glJournalEntries.sourceDocumentType, "ap_supplier_invoice")
						),
						and(
							eq(glJournalEntries.id, apSupplierInvoices.reversalJournalEntryId),
							eq(glJournalEntries.reversedEntryId, apSupplierInvoices.journalEntryId),
							eq(glJournalEntries.sourceDocumentType, "ap_supplier_invoice_reversal")
						)
					)
				)
			)
			.innerJoin(glJournalEntryLines, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.innerJoin(financeChartAccounts, eq(financeChartAccounts.id, glJournalEntryLines.accountId))
			.innerJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, apSupplierInvoices.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode),
					eq(chartOfAccounts.accountType, "expense")
				)
			)
			.leftJoin(
				suppliers,
				and(eq(suppliers.id, apSupplierInvoices.supplierId), eq(suppliers.companyId, companyId))
			)
			.where(
				and(
					eq(apSupplierInvoices.companyId, companyId),
					branchId === null ? undefined : eq(apSupplierInvoices.branchId, branchId),
					branchId === null ? undefined : eq(glJournalEntries.branchId, branchId),
					inArray(apSupplierInvoices.postingStatus, ["posted", "reversed"]),
					inArray(glJournalEntries.status, ["Posted", "Reversed"]),
					from ? gte(glJournalEntries.entryDate, from) : undefined,
					upperBound ? lt(glJournalEntries.entryDate, upperBound) : undefined
				)
			)
			.orderBy(
				desc(glJournalEntries.entryDate),
				desc(glJournalEntries.id),
				asc(glJournalEntryLines.lineNo)
			)
		return rows.map(({ entryDate, memo, journalDescription, ...row }) => ({
			...row,
			postingDate: businessDateKey(entryDate),
			description: memo?.trim() || journalDescription,
		}))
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
		if (!historicalRecord && !input.cashDisbursement)
			throw new BadRequestException("Enter the cash disbursement for this purchase invoice.")
		if (historicalRecord && input.cashDisbursement)
			throw new BadRequestException(
				"Historical records must be reviewed before recording an actual payment in Payments."
			)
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
		if (!historicalRecord && totals.total <= 0)
			throw new BadRequestException("A paid purchase invoice must have a positive total.")
		const cash = input.cashDisbursement
		const proof = cash ? await this.verifyPaymentProofAttachment(cash, companyId) : null
		if (cash) {
			this.paymentMethod(cash.paymentMethod)
			apPaidAt(cash.paidAt, invoiceDate)
		}
		// Goods/service receipt is independent of the optional current-invoice file.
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
				notes: "Receipt of the purchased goods or services has not been confirmed.",
			}
		}

		const createdById = actorId

		const created = await this.db.transaction(async tx => {
			await this.keepPostingChoice(tx, companyId, createdById, input)
			// Serialize the same supplier/reference before checking for a duplicate.
			await tx.execute(
				sql`select pg_advisory_xact_lock(hashtextextended(${`${companyId}:ap-invoice:${supplier.id}:${input.invoiceNo.trim()}`}, 0))`
			)
			const poWithholding = input.purchaseOrderId
				? [
						...((await this.readWithholding(tx, companyId, "po", [input.purchaseOrderId])).get(
							input.purchaseOrderId
						)?.lines ?? []),
					]
						.sort((left, right) => left.lineNo - right.lineNo)
						.map(line => Number(line.withholdingAmount))
				: []
			const withholding = await this.lineWithholdingAmounts(
				tx,
				input.lines,
				supplier.atc,
				poWithholding
			)
			const amountDue = round2(totals.total - withholding.reduce((sum, amount) => sum + amount, 0))
			const retry = await this.invoiceCreationRetry(
				tx,
				input,
				companyId,
				workspace.branchId,
				amountDue
			)
			if (retry) return retry
			if (input.purchaseOrderId) {
				const order = await this.lockPaymentSource(tx, {
					supplierInvoiceId: null,
					purchaseOrderId: input.purchaseOrderId,
				})
				if (
					order.companyId !== companyId ||
					order.branchId !== workspace.branchId ||
					order.supplierId !== supplier.id ||
					!isPurchaseOrder(order) ||
					!["draft", "approved"].includes(order.status)
				)
					throw new BadRequestException(
						"Choose an open purchase order in the same company, branch and supplier."
					)
				if (toNumber(order.amountPaid) > 0)
					throw new BadRequestException(
						"This purchase order has supplier advances. Reconcile those advances before recording its supplier invoice; another automatic cash payment would duplicate the disbursement."
					)
				await this.assertUninvoicedOrder(tx, order)
			}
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
					balanceDue: toMoney(amountDue),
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
			const savedWithholding = await this.writeWithholding(
				tx,
				companyId,
				createdById,
				"invoice",
				inv.id,
				withholding
			)
			if (!historicalRecord) {
				const journalEntryId = await this.postInvoiceWithinTransaction(
					tx,
					inv,
					actorId,
					input.inputVatAccountId
				)
				await this.createVoucherWithinTransaction(
					tx,
					{ ...inv, journalEntryId, postingStatus: "posted" },
					{
						supplierInvoiceId: inv.id,
						...cash!,
						amount: amountDue,
						withholdingPayableAccountId: input.withholdingPayableAccountId,
						saveWithholdingAccount: input.saveWithholdingAccount,
						payImmediately: true,
					},
					actorId,
					proof,
					savedWithholding
				)
			}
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
			await this.keepPostingChoice(tx, inv.companyId, actorId, input)
			await this.postInvoiceWithinTransaction(tx, inv, actorId, input.inputVatAccountId)
		})
		return this.getInvoice(input.id, actorId)
	}

	private async postInvoiceWithinTransaction(
		tx: any,
		inv: InvoiceRow,
		actorId: string,
		inputVatAccountId?: number | null
	) {
		if (inv.approvalStatus !== "approved")
			throw new BadRequestException("Only approved invoices can be posted.")
		if (inv.postingStatus === "posted") return inv.journalEntryId
		if (inv.postingStatus === "reversed")
			throw new BadRequestException("Reversed invoices cannot be posted again.")
		const accounts = await this.accountMap(tx, inv.companyId, "bank_transfer", null, {
			inputVatAccountId,
		})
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
			input.purchaseOrderId ? eq(apVouchers.purchaseOrderId, input.purchaseOrderId) : undefined,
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
			[v.voucherNo, v.sourceNo, v.supplierName, v.paymentReference, v.paymentBank]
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
		if (
			Number(input.supplierInvoiceId !== undefined) +
				Number(input.purchaseOrderId !== undefined) !==
			1
		)
			throw new BadRequestException("Choose exactly one purchase invoice or purchase order.")
		const current: PayableSource =
			input.purchaseOrderId !== undefined
				? await this.getPurchaseOrderRow(input.purchaseOrderId)
				: await this.getInvoiceRow(input.supplierInvoiceId!)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		if (
			!isPurchaseOrder(current) &&
			current.historicalRecord &&
			input.payImmediately &&
			!input.paymentReference?.trim()
		)
			throw new BadRequestException(
				"Enter the verified original payment reference for a historical payment."
			)
		const proof = await this.verifyPaymentProofAttachment(input, current.companyId)
		this.paymentMethod(input.paymentMethod)
		const voucherId = await this.db.transaction(async tx => {
			const inv = await this.lockPaymentSource(tx, {
				supplierInvoiceId: isPurchaseOrder(current) ? null : current.id,
				purchaseOrderId: isPurchaseOrder(current) ? current.id : null,
			})
			if (inv.companyId !== current.companyId || inv.branchId !== current.branchId)
				throw new NotFoundException(
					"The payment source changed company or branch. Reload before continuing."
				)
			return this.createVoucherWithinTransaction(tx, inv, input, actorId, proof)
		})
		return this.getVoucher(voucherId, actorId)
	}

	private async createVoucherWithinTransaction(
		tx: any,
		inv: PayableSource,
		input: CreateVoucherInput,
		actorId: string,
		proof: PaymentProof | null,
		knownWithholding?: StoredWithholding
	) {
		this.assertPayableSource(inv)
		if (isPurchaseOrder(inv)) await this.assertUninvoicedOrder(tx, inv)
		if (!isPurchaseOrder(inv) && input.supplierAdvanceAccountId !== undefined)
			throw new BadRequestException("A supplier advance account is only valid for purchase orders.")
		const method = this.paymentMethod(input.paymentMethod)
		const reference = input.paymentReference?.trim() || null
		const paymentBank = input.paymentBank?.trim() || null
		this.assertInstrumentDetails(method, reference, paymentBank)
		if (reference) {
			const [existing] = await tx
				.select()
				.from(apVouchers)
				.where(
					and(
						isPurchaseOrder(inv)
							? eq(apVouchers.purchaseOrderId, inv.id)
							: eq(apVouchers.supplierInvoiceId, inv.id),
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
					(paymentBank !== null && (existing.paymentBank ?? null) !== paymentBank) ||
					(input.amount !== undefined &&
						Math.abs(toNumber(existing.amount) - round2(input.amount)) > 0.009)
				)
					throw new BadRequestException(
						"This payment reference was already used with different payment details."
					)
				if (
					input.supplierAdvanceAccountId !== undefined &&
					existing.supplierAdvanceAccountId !== input.supplierAdvanceAccountId
				)
					throw new BadRequestException(
						"This payment reference already uses a different supplier advance account."
					)
				this.assertPaymentDateRetry(existing, input.paidAt, sourceDate(inv))
				const proofUpdate = this.paymentProofUpdate(existing, proof)
				if (proofUpdate)
					await tx
						.update(apVouchers)
						.set({ ...proofUpdate, updatedAt: new Date() })
						.where(eq(apVouchers.id, existing.id))
				if (input.payImmediately && existing.status !== "paid") {
					if (existing.status !== "approved")
						throw new BadRequestException("Approve the saved voucher before posting its payment.")
					const amount = this.paymentAmount(toNumber(existing.amount), inv)
					await this.applyPayment(
						tx,
						existing.id,
						inv,
						amount,
						actorId,
						method,
						existing.voucherNo,
						input.paidAt,
						input.supplierAdvanceAccountId ?? existing.supplierAdvanceAccountId,
						input.withholdingPayableAccountId,
						knownWithholding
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
				supplierInvoiceId: isPurchaseOrder(inv) ? null : inv.id,
				purchaseOrderId: isPurchaseOrder(inv) ? inv.id : null,
				supplierAdvanceAccountId: isPurchaseOrder(inv)
					? (input.supplierAdvanceAccountId ?? null)
					: null,
				amount: toMoney(amount),
				status: input.payImmediately ? "approved" : "draft",
				paymentMethod: method,
				paymentReference: reference,
				paymentBank,
				proofAttachmentKey: proof?.proofAttachmentKey ?? null,
				proofAttachmentFileName: proof?.proofAttachmentFileName ?? null,
				proofAttachmentMimeType: proof?.proofAttachmentMimeType ?? null,
				proofAttachmentSize: proof?.proofAttachmentSize ?? null,
				notes: input.notes?.trim() || null,
				approvedById: input.payImmediately ? actorId : null,
				approvedAt: input.payImmediately ? new Date() : null,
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
				input.paidAt,
				input.supplierAdvanceAccountId,
				input.withholdingPayableAccountId,
				knownWithholding
			)
		await this.writeAudit(
			{
				companyId: inv.companyId,
				userId: actorId,
				action: "create",
				entityName: "ap_voucher",
				entityId: String(voucher.id),
				activity: `Created disbursement voucher ${voucherNo(voucher.id)} for ${isPurchaseOrder(inv) ? "purchase order" : "invoice"} ${sourceNo(inv)}`,
				note: input.notes,
			},
			tx
		)
		return voucher.id
	}

	async approveVoucher(id: number, actorId: string): Promise<VoucherOutput> {
		const current = await this.getVoucherRow(id)
		await this.assertCompany(current.companyId, actorId, current.branchId)
		await this.db.transaction(async tx => {
			const source = await this.lockPaymentSource(tx, current)
			const voucher = await this.lockVoucher(tx, current.id)
			this.assertVoucherSource(voucher, source)
			if (voucher.status === "approved") return
			if (voucher.status !== "draft")
				throw new BadRequestException("Only draft disbursement vouchers can be approved.")
			this.assertPayableSource(source)
			if (isPurchaseOrder(source)) await this.assertUninvoicedOrder(tx, source)
			this.paymentAmount(toNumber(voucher.amount), source)
			const now = new Date()
			this.assertInstrumentDetails(
				this.paymentMethod(voucher.paymentMethod),
				voucher.paymentReference,
				voucher.paymentBank
			)
			await tx
				.update(apVouchers)
				.set({ status: "approved", approvedById: actorId, approvedAt: now, updatedAt: now })
				.where(eq(apVouchers.id, voucher.id))
			await this.writeAudit(
				{
					companyId: voucher.companyId,
					branchId: voucher.branchId,
					userId: actorId,
					action: "update",
					entityName: "ap_voucher",
					entityId: String(voucher.id),
					activity: `Approved disbursement voucher ${voucher.voucherNo}`,
				},
				tx
			)
		})
		return this.getVoucher(id, actorId)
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
			const inv = await this.lockPaymentSource(tx, current)
			const voucher = await this.lockVoucher(tx, current.id)
			this.assertVoucherSource(voucher, inv)
			if (!isPurchaseOrder(inv) && input.supplierAdvanceAccountId !== undefined)
				throw new BadRequestException(
					"A supplier advance account is only valid for purchase orders."
				)
			if (
				voucher.status === "paid" &&
				input.supplierAdvanceAccountId !== undefined &&
				voucher.supplierAdvanceAccountId !== input.supplierAdvanceAccountId
			)
				throw new BadRequestException(
					"This paid voucher already uses a different supplier advance account."
				)
			if (voucher.status === "paid") {
				this.assertPaymentDateRetry(voucher, input.paidAt, sourceDate(inv))
				if (
					(input.amount !== undefined &&
						Math.abs(toNumber(voucher.amount) - round2(input.amount)) > 0.009) ||
					(input.paymentMethod &&
						this.paymentMethod(input.paymentMethod) !==
							this.paymentMethod(voucher.paymentMethod)) ||
					(input.paymentReference?.trim() &&
						input.paymentReference.trim() !== voucher.paymentReference) ||
					(input.paymentBank?.trim() && input.paymentBank.trim() !== voucher.paymentBank)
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
			if (voucher.status !== "approved")
				throw new BadRequestException(
					"Approve the disbursement voucher before posting its payment."
				)
			this.assertPayableSource(inv)
			if (isPurchaseOrder(inv)) await this.assertUninvoicedOrder(tx, inv)
			const amount = this.paymentAmount(input.amount ?? toNumber(voucher.amount), inv)
			if (
				!isPurchaseOrder(inv) &&
				inv.historicalRecord &&
				!input.paymentReference?.trim() &&
				!voucher.paymentReference?.trim()
			)
				throw new BadRequestException(
					"Enter the verified original payment reference for a historical payment."
				)
			const method = this.paymentMethod(input.paymentMethod || voucher.paymentMethod)
			const reference = input.paymentReference?.trim() || voucher.paymentReference
			const paymentBank = input.paymentBank?.trim() || voucher.paymentBank
			this.assertInstrumentDetails(method, reference, paymentBank)
			if (
				voucher.approvedAt &&
				(amount !== toNumber(voucher.amount) ||
					method !== this.paymentMethod(voucher.paymentMethod))
			)
				throw new BadRequestException(
					"The payment amount and method must match the approved voucher."
				)
			if (
				voucher.approvedAt &&
				(method === "check" || method === "ada") &&
				(reference !== voucher.paymentReference ||
					(paymentBank ?? null) !== (voucher.paymentBank ?? null))
			)
				throw new BadRequestException(
					"The bank instrument details must match the approved voucher."
				)
			const proofUpdate = this.paymentProofUpdate(voucher, proof)
			await tx
				.update(apVouchers)
				.set({
					amount: toMoney(amount),
					paymentMethod: method,
					supplierAdvanceAccountId: isPurchaseOrder(inv)
						? (input.supplierAdvanceAccountId ?? voucher.supplierAdvanceAccountId)
						: null,
					paymentReference: reference,
					paymentBank,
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
				input.paidAt,
				input.supplierAdvanceAccountId ?? voucher.supplierAdvanceAccountId,
				input.withholdingPayableAccountId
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
			const inv = await this.lockPaymentSource(tx, current)
			const voucher = await this.lockVoucher(tx, current.id)
			this.assertVoucherSource(voucher, inv)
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
			const reversedWithholding = round2(
				originalLines
					.filter(line => line.memo === "Expanded withholding tax")
					.reduce((sum, line) => sum + line.credit, 0)
			)
			if (!isPurchaseOrder(inv) && inv.companyId && reversedWithholding > 0) {
				const stored = (await this.readWithholding(tx, inv.companyId, "invoice", [inv.id])).get(
					inv.id
				)
				if (stored)
					await this.writeWithholding(
						tx,
						inv.companyId,
						actorId,
						"invoice",
						inv.id,
						stored.lines.map(line => Number(line.withholdingAmount)),
						Math.max(0, round2(Number(stored.recognized) - reversedWithholding))
					)
			}
			await tx
				.update(isPurchaseOrder(inv) ? apPurchaseOrders : apSupplierInvoices)
				.set({
					amountPaid: toMoney(newPaid),
					balanceDue: toMoney(round2(toNumber(inv.balanceDue) + amount)),
					paymentStatus: "for_payment",
					updatedAt: reversalDate,
				})
				.where(eq(isPurchaseOrder(inv) ? apPurchaseOrders.id : apSupplierInvoices.id, inv.id))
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
		inv: PayableSource,
		amount: number,
		actorById: string | null,
		paymentMethod: string,
		voucherReference: string,
		paidAtInput?: string,
		supplierAdvanceAccountId?: number | null,
		withholdingPayableAccountId?: number | null,
		knownWithholding?: StoredWithholding
	) {
		if (!isPurchaseOrder(inv) && inv.historicalRecord && !paidAtInput)
			throw new BadRequestException(
				"Enter the verified actual payment date for a historical invoice."
			)
		const storedWithholding =
			knownWithholding ??
			(!isPurchaseOrder(inv) && inv.companyId
				? (await this.readWithholding(tx, inv.companyId, "invoice", [inv.id])).get(inv.id)
				: undefined)
		const remainingWithholding = storedWithholding
			? round2(Number(storedWithholding.total) - Number(storedWithholding.recognized))
			: 0
		const withholdingPortion = this.withholdingShare(
			amount,
			toNumber(inv.balanceDue),
			remainingWithholding
		)
		const accounts = await this.accountMap(
			tx,
			inv.companyId,
			paymentMethod,
			supplierAdvanceAccountId,
			{
				withholdingPayableAccountId,
			}
		)
		const originalLines = isPurchaseOrder(inv)
			? []
			: await this.postedJournalLines(tx, inv.companyId, inv.journalEntryId)
		const payableLines = originalLines.filter(
			line => line.debit === 0 && Math.abs(line.credit - toNumber(inv.totalAmount)) < 0.009
		)
		if (!isPurchaseOrder(inv) && payableLines.length !== 1)
			throw new BadRequestException(
				"The posted AP control account could not be identified. Review the original invoice journal."
			)
		const payable = isPurchaseOrder(inv)
			? { accountId: accounts.supplierAdvance, accountCode: undefined }
			: payableLines[0]!
		const paidAt = apPaidAt(paidAtInput, sourceDate(inv))
		const paymentEntryId = await this.postJournal(tx, {
			companyId: inv.companyId,
			branchId: inv.branchId,
			supplierId: inv.supplierId,
			entryDate: paidAt,
			sourceDocumentType: "ap_voucher_payment",
			sourceDocumentId: String(voucherId),
			sourceReference: voucherReference,
			description: `Voucher payment for ${isPurchaseOrder(inv) ? "purchase order supplier advance" : "invoice"} ${sourceNo(inv)}`,
			postedById: actorById,
			lines: [
				{
					accountId: payable.accountId,
					accountCode: payable.accountCode,
					debit: round2(amount + withholdingPortion),
					credit: 0,
					memo: isPurchaseOrder(inv) ? "Supplier advance (no input VAT claimed)" : "AP control",
				},
				{ accountId: accounts.cash, debit: 0, credit: amount, memo: "Cash / bank" },
				...(withholdingPortion > 0.009
					? [
							{
								accountId: accounts.withholdingPayable,
								debit: 0,
								credit: withholdingPortion,
								memo: "Expanded withholding tax",
							},
						]
					: []),
			],
		})
		if (storedWithholding && inv.companyId && withholdingPortion > 0)
			await this.writeWithholding(
				tx,
				inv.companyId,
				actorById,
				"invoice",
				inv.id,
				storedWithholding.lines.map(line => Number(line.withholdingAmount)),
				round2(Number(storedWithholding.recognized) + withholdingPortion)
			)
		await tx
			.update(apVouchers)
			.set({
				status: "paid",
				paidAt,
				paymentJournalEntryId: paymentEntryId,
				...(isPurchaseOrder(inv) ? { supplierAdvanceAccountId: payable.accountId } : {}),
				updatedAt: new Date(),
			})
			.where(eq(apVouchers.id, voucherId))
		const newPaid = round2(toNumber(inv.amountPaid) + amount)
		const newBalance = Math.max(round2(toNumber(inv.balanceDue) - amount), 0)
		await tx
			.update(isPurchaseOrder(inv) ? apPurchaseOrders : apSupplierInvoices)
			.set({
				amountPaid: toMoney(newPaid),
				balanceDue: toMoney(newBalance),
				paymentStatus: newBalance <= 0.009 ? "paid" : "for_payment",
				updatedAt: new Date(),
			})
			.where(eq(isPurchaseOrder(inv) ? apPurchaseOrders.id : apSupplierInvoices.id, inv.id))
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
			invoice: PayableSource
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
			invoiceNo: isPurchaseOrder(input.invoice) ? null : input.invoice.invoiceNo,
			referenceNo: `${sourceNo(input.invoice)} / ${input.voucherReference ?? voucherNo(input.voucherId)}${reversal ? "-REV" : ""}`,
			sourceModule: reversal ? "accounts-payable-reversal" : "accounts-payable",
			sourceRecordId: String(input.voucherId),
			postingStatus: "posted",
			canonicalJournalEntryId: input.canonicalJournalEntryId,
			reversalOfId: input.reversalOfId ?? null,
			description: reversal
				? `Reversal of cash disbursement for ${sourceNo(input.invoice)}`
				: isPurchaseOrder(input.invoice)
					? `Supplier advance for purchase order ${input.invoice.poNo} (no supplier invoice or input VAT)`
					: `Cash paid for purchase invoice ${input.invoice.invoiceNo}`,
			taxTreatment:
				!isPurchaseOrder(input.invoice) && toNumber(input.invoice.taxAmount) > 0
					? "vatable"
					: "tax_exempt",
			grossAmount: toMoney(reversal ? -Math.abs(input.amount) : input.amount),
			vatRate:
				!isPurchaseOrder(input.invoice) && invoiceTax > 0 && invoiceGross > 0
					? (invoiceTax / invoiceGross).toFixed(6)
					: "0.000000",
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

	/** A purchase-order line may only carry an ATC registered to the chosen supplier. */
	private assertSupplierAtcs(lines: LineInput[], supplier: { name: string; atc?: string | null }) {
		const registered = supplierAtcCodes(supplier.atc)
		// Suppliers without registered ATCs keep the previous behaviour for now.
		if (registered.length === 0) return
		for (const line of lines) {
			const atc = line.atc?.trim().toUpperCase()
			if (!atc) continue
			if (!registered.includes(atc))
				throw new BadRequestException(
					`ATC ${atc} is not registered to ${supplier.name}. Registered ATCs: ${registered.join(", ")}.`
				)
		}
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
				atc: line.atc?.trim().toUpperCase() || null,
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

	private async invoiceCreationRetry(
		tx: any,
		input: CreateInvoiceInput,
		companyId: string,
		branchId: number | null,
		amountDue: number
	): Promise<InvoiceRow | null> {
		if (input.historicalRecord) return null
		const [candidate] = await tx
			.select()
			.from(apSupplierInvoices)
			.where(
				and(
					eq(apSupplierInvoices.companyId, companyId),
					eq(apSupplierInvoices.supplierId, input.supplierId),
					eq(apSupplierInvoices.invoiceNo, input.invoiceNo.trim()),
					ne(apSupplierInvoices.approvalStatus, "cancelled")
				)
			)
			.limit(1)
		if (!candidate) return null
		const existing = await this.lockInvoice(tx, candidate.id)
		const mismatch = () =>
			new BadRequestException(
				"This supplier invoice number already exists with different source or payment details. Open the saved invoice instead of creating another payment."
			)
		const totals = this.lineTotals(input.lines)
		if (
			existing.companyId !== companyId ||
			existing.branchId !== branchId ||
			existing.historicalRecord ||
			existing.postingStatus !== "posted" ||
			existing.paymentStatus !== "paid" ||
			toMoney(existing.amountPaid) !== toMoney(amountDue) ||
			toMoney(existing.totalAmount) !== toMoney(totals.total) ||
			existing.purchaseOrderId !== (input.purchaseOrderId ?? null) ||
			existing.hasReceipt !== (input.hasReceipt ?? true) ||
			(existing.notes ?? null) !== (input.notes?.trim() || null)
		)
			throw mismatch()
		if (
			input.invoiceDate &&
			businessDateKey(existing.invoiceDate) !==
				businessDateKey(apSourceDate(input.invoiceDate, "Invoice date")!)
		)
			throw mismatch()
		if (
			(existing.dueDate?.getTime() ?? null) !==
			(apSourceDate(input.dueDate, "Due date")?.getTime() ?? null)
		)
			throw mismatch()
		for (const key of [
			"attachmentKey",
			"attachmentFileName",
			"attachmentMimeType",
			"attachmentSize",
		] as const)
			if (
				(existing[key] ?? null) !==
				(typeof input[key] === "string" ? input[key].trim() : (input[key] ?? null))
			)
				throw mismatch()
		const lines = await tx
			.select()
			.from(apSupplierInvoiceLines)
			.where(eq(apSupplierInvoiceLines.supplierInvoiceId, existing.id))
			.orderBy(apSupplierInvoiceLines.lineNo)
		if (
			lines.length !== input.lines.length ||
			lines.some((line: any, index: number) => {
				const next = input.lines[index]!
				return (
					line.description !== next.description.trim() ||
					toQty(line.quantity) !== toQty(next.quantity) ||
					toMoney(line.unitCost) !== toMoney(next.unitCost) ||
					toMoney(line.taxAmount) !== toMoney(next.taxAmount) ||
					(line.atc ?? null) !== (next.atc?.trim().toUpperCase() || null)
				)
			})
		)
			throw mismatch()
		const vouchers = await tx
			.select()
			.from(apVouchers)
			.where(eq(apVouchers.supplierInvoiceId, existing.id))
		if (vouchers.length !== 1) throw mismatch()
		const voucher = vouchers[0]!
		const cash = input.cashDisbursement!
		if (
			voucher.status !== "paid" ||
			toMoney(voucher.amount) !== toMoney(totals.total) ||
			this.paymentMethod(voucher.paymentMethod) !== this.paymentMethod(cash.paymentMethod) ||
			(voucher.paymentReference ?? null) !== (cash.paymentReference?.trim() || null)
		)
			throw mismatch()
		for (const key of [
			"proofAttachmentKey",
			"proofAttachmentFileName",
			"proofAttachmentMimeType",
			"proofAttachmentSize",
		] as const)
			if (
				(voucher[key] ?? null) !==
				(typeof cash[key] === "string" ? cash[key].trim() : (cash[key] ?? null))
			)
				throw mismatch()
		this.assertPaymentDateRetry(voucher, cash.paidAt, existing.invoiceDate)
		return existing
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

	private async postingAccountRows(tx: any, companyId: string): Promise<PostingAccountRow[]> {
		return tx
			.select({
				id: chartOfAccounts.id,
				accountCode: chartOfAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				accountType: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
			})
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
	}

	private async savedPostingAccounts(tx: any, companyId: string): Promise<PostingAccountChoice> {
		const rows = await tx
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, AP_POSTING_MODULE),
					eq(gamPageCollections.collectionKey, companyId)
				)
			)
			.limit(1)
		const payload = rows[0]?.payload
		if (!payload || typeof payload !== "object") return {}
		const record = payload as Record<string, unknown>
		return {
			inputVatAccountId: postingAccountId(record.inputVatAccountId),
			expenseAccountId: postingAccountId(record.expenseAccountId),
			apControlAccountId: postingAccountId(record.apControlAccountId),
			withholdingPayableAccountId: postingAccountId(record.withholdingPayableAccountId),
		}
	}

	private withholdingStorageKey(companyId: string, kind: "invoice" | "po", id: number) {
		return `${companyId}:${kind}:${id}`
	}

	private parseStoredWithholding(payload: unknown): StoredWithholding | null {
		if (!payload || typeof payload !== "object") return null
		const record = payload as { lines?: unknown; total?: unknown; recognized?: unknown }
		const lines = Array.isArray(record.lines)
			? record.lines.flatMap(line => {
					if (!line || typeof line !== "object") return []
					const row = line as { lineNo?: unknown; withholdingAmount?: unknown }
					const lineNo = Number(row.lineNo)
					const amount = Number(row.withholdingAmount)
					if (!Number.isInteger(lineNo) || lineNo < 1 || !Number.isFinite(amount)) return []
					return [{ lineNo, withholdingAmount: round2(amount).toFixed(2) }]
				})
			: []
		const total = Number(record.total)
		const recognized = Number(record.recognized ?? 0)
		return {
			lines,
			total: Number.isFinite(total) ? round2(total).toFixed(2) : "0.00",
			recognized: Number.isFinite(recognized) ? round2(recognized).toFixed(2) : "0.00",
		}
	}

	private async readWithholding(tx: any, companyId: string, kind: "invoice" | "po", ids: number[]) {
		const map = new Map<number, StoredWithholding>()
		if (!ids.length) return map
		const keys = ids.map(id => this.withholdingStorageKey(companyId, kind, id))
		const rows = await tx
			.select({
				collectionKey: gamPageCollections.collectionKey,
				payload: gamPageCollections.payload,
			})
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, AP_WITHHOLDING_MODULE),
					inArray(gamPageCollections.collectionKey, keys)
				)
			)
		for (const row of rows) {
			const id = Number(String(row.collectionKey).split(":").at(-1))
			const stored = this.parseStoredWithholding(row.payload)
			if (Number.isInteger(id) && stored) map.set(id, stored)
		}
		return map
	}

	private async writeWithholding(
		tx: any,
		companyId: string,
		userId: string | null,
		kind: "invoice" | "po",
		id: number,
		amounts: number[],
		recognized = 0
	) {
		const lines = amounts.map((amount, index) => ({
			lineNo: index + 1,
			withholdingAmount: round2(amount).toFixed(2),
		}))
		const payload: StoredWithholding = {
			lines,
			total: round2(amounts.reduce((sum, amount) => sum + amount, 0)).toFixed(2),
			recognized: round2(recognized).toFixed(2),
		}
		await tx
			.insert(gamPageCollections)
			.values({
				moduleKey: AP_WITHHOLDING_MODULE,
				collectionKey: this.withholdingStorageKey(companyId, kind, id),
				payload,
				updatedBy: userId,
				updatedAt: new Date(),
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: { payload, updatedBy: userId, updatedAt: new Date() },
			})
		return payload
	}

	private async lineWithholdingAmounts(
		tx: any,
		lines: LineInput[],
		supplierAtc: string | null | undefined,
		fallback: number[] = []
	) {
		const needsRate = lines.some(line => line.withholdingAmount === undefined && line.atc)
		const rates = needsRate
			? await tx
					.select({ code: taxTypes.code, rate: taxTypes.rate })
					.from(taxTypes)
					.where(eq(taxTypes.isActive, true))
			: []
		const rateByCode = new Map(
			(rates as Array<{ code: string; rate: string }>).map(
				row => [row.code.trim().toUpperCase(), Number(row.rate)] as const
			)
		)
		const supplierCode = supplierAtcCodes(supplierAtc)[0]
		return lines.map((line, index) => {
			const net = round2(toNumber(line.quantity) * toNumber(line.unitCost))
			if (line.withholdingAmount !== undefined) {
				const amount = round2(line.withholdingAmount)
				if (amount < 0 || amount - net > 0.009)
					throw new BadRequestException(
						"Withholding tax cannot be negative or more than the line amount net of VAT."
					)
				return amount
			}
			if (fallback[index] !== undefined) return round2(fallback[index]!)
			const code = line.atc?.trim() || supplierCode
			const settings = code ? rateByCode.get(code.toUpperCase()) : null
			const withholding = withholdingForAtc(net.toFixed(2), code, settings ?? null)
			return withholding.withholding ? Number(withholding.withholding) : 0
		})
	}

	private withholdingShare(cash: number, remainingCash: number, remainingWithholding: number) {
		if (remainingWithholding <= 0.009 || remainingCash <= 0.009) return 0
		if (cash + 0.009 >= remainingCash) return round2(remainingWithholding)
		return round2(remainingWithholding * (cash / remainingCash))
	}

	private async keepPostingChoice(
		tx: any,
		companyId: string | null,
		userId: string | null,
		choice: PostingAccountChoice
	) {
		if (!companyId || (!choice.inputVatAccountId && !choice.withholdingPayableAccountId)) return
		const rows = await this.postingAccountRows(tx, companyId)
		const current = await this.savedPostingAccounts(tx, companyId)
		const payload = { ...current }
		if (choice.inputVatAccountId) {
			resolvePostingAccount(rows, choice.inputVatAccountId, null, [], "Input VAT")
			if (choice.saveInputVatAccount) payload.inputVatAccountId = choice.inputVatAccountId
		}
		if (choice.withholdingPayableAccountId) {
			resolvePostingAccount(
				rows,
				choice.withholdingPayableAccountId,
				null,
				[],
				"withholding tax payable"
			)
			if (choice.saveWithholdingAccount)
				payload.withholdingPayableAccountId = choice.withholdingPayableAccountId
		}
		if (
			payload.inputVatAccountId === current.inputVatAccountId &&
			payload.withholdingPayableAccountId === current.withholdingPayableAccountId
		)
			return
		await tx
			.insert(gamPageCollections)
			.values({
				moduleKey: AP_POSTING_MODULE,
				collectionKey: companyId,
				payload,
				updatedBy: userId,
				updatedAt: new Date(),
			})
			.onConflictDoUpdate({
				target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				set: { payload, updatedBy: userId, updatedAt: new Date() },
			})
	}

	async listPostingAccounts(actorId: string) {
		const workspace = await this.resolveUserWorkspace(actorId)
		const rows = await this.postingAccountRows(this.db, workspace.companyId)
		const saved = await this.savedPostingAccounts(this.db, workspace.companyId)
		const inputVatAccountId = resolvePostingAccount(
			rows,
			null,
			saved.inputVatAccountId ?? null,
			["1310"],
			"Input VAT"
		)
		const expenseAccountId = resolvePostingAccount(
			rows,
			null,
			saved.expenseAccountId ?? null,
			["5020", "5000"],
			"inventory or expense"
		)
		const apControlAccountId = resolvePostingAccount(
			rows,
			null,
			saved.apControlAccountId ?? null,
			["2110", "2000"],
			"accounts payable control"
		)
		const withholdingPayableAccountId = resolvePostingAccount(
			rows,
			null,
			saved.withholdingPayableAccountId ?? null,
			["2220", "2130", "2120"],
			"withholding tax payable"
		)
		return {
			accounts: [...rows].sort(
				(left, right) =>
					Number(right.accountType === "asset") - Number(left.accountType === "asset") ||
					left.accountCode.localeCompare(right.accountCode)
			),
			inputVatAccountId,
			expenseAccountId,
			apControlAccountId,
			withholdingPayableAccountId,
		}
	}

	private async accountMap(
		tx: any,
		companyId: string | null,
		paymentMethod = "bank_transfer",
		supplierAdvanceAccountId?: number | null,
		choice?: PostingAccountChoice
	) {
		if (!companyId) throw new BadRequestException("A company is required for AP account mapping.")
		const rows = await this.postingAccountRows(tx, companyId)
		const saved = await this.savedPostingAccounts(tx, companyId)
		const inputVatAccountId = resolvePostingAccount(
			rows,
			choice?.inputVatAccountId,
			saved.inputVatAccountId ?? null,
			["1310"],
			"Input VAT"
		)
		const expenseAccountId = resolvePostingAccount(
			rows,
			choice?.expenseAccountId,
			saved.expenseAccountId ?? null,
			["5020", "5000"],
			"inventory or expense"
		)
		const apControlAccountId = resolvePostingAccount(
			rows,
			choice?.apControlAccountId,
			saved.apControlAccountId ?? null,
			["2110", "2000"],
			"accounts payable control"
		)
		const withholdingPayableAccountId = resolvePostingAccount(
			rows,
			choice?.withholdingPayableAccountId,
			saved.withholdingPayableAccountId ?? null,
			["2220", "2130", "2120"],
			"withholding tax payable"
		)
		const byCode = new Map<string, number>(
			(rows as Array<{ id: number; accountCode: string }>).map(row => [row.accountCode, row.id])
		)
		const suitableAdvance = (row: {
			id: number
			accountCode: string
			accountName: string
			accountType: string
			normalBalance: string
		}) =>
			row.accountType === "asset" &&
			row.normalBalance === "debit" &&
			!["1010", "1020", "1310", "1170"].includes(row.accountCode) &&
			row.id !== byCode.get(paymentMethod === "cash" ? "1010" : "1020") &&
			!/\b(?:cash|bank|receivables?|inventory|inventories|input\s*(?:vat|tax))\b/i.test(
				(row.accountName ?? "").replace(/[^a-z0-9]+/gi, " ")
			)
		const advances = (
			rows as Array<{
				id: number
				accountCode: string
				accountName: string
				accountType: string
				normalBalance: string
			}>
		).filter(
			row =>
				suitableAdvance(row) &&
				[
					"advances to suppliers",
					"supplier advances",
					"prepayments to suppliers",
					"prepaid expenses",
				].includes(row.accountName?.trim().toLowerCase())
		)
		const requireAccount = (codes: string[], purpose: string, resolved: number | null) => {
			if (resolved !== null) return resolved
			throw new BadRequestException(
				`Choose an active posting account for ${purpose}. This company has no account ${codes.join(" or ")}.`
			)
		}
		return {
			get supplierAdvance() {
				if (supplierAdvanceAccountId !== undefined && supplierAdvanceAccountId !== null) {
					const selected = (
						rows as Array<{
							id: number
							accountCode: string
							accountName: string
							accountType: string
							normalBalance: string
						}>
					).find(row => row.id === supplierAdvanceAccountId && suitableAdvance(row))
					if (!selected)
						throw new BadRequestException(
							"Choose an active posting debit asset account for supplier advances, excluding cash, bank, input VAT, receivables and inventory controls."
						)
					return selected.id
				}
				if (advances.length !== 1)
					throw new BadRequestException(
						"Set up one active posting debit asset account named Advances to Suppliers, Supplier Advances, Prepayments to Suppliers, or Prepaid Expenses before paying a purchase order."
					)
				return advances[0]!.id
			},
			get expense() {
				return requireAccount(["5020", "5000"], "inventory or expense", expenseAccountId)
			},
			get inputTax() {
				return requireAccount(["1310"], "Input VAT", inputVatAccountId)
			},
			get apControl() {
				return requireAccount(["2110", "2000"], "accounts payable control", apControlAccountId)
			},
			get withholdingPayable() {
				return requireAccount(
					["2220", "2130", "2120"],
					"withholding tax payable",
					withholdingPayableAccountId
				)
			},
			get cash() {
				return requireAccount(
					[paymentMethod === "cash" ? "1010" : "1020"],
					"cash or bank settlement",
					byCode.get(paymentMethod === "cash" ? "1010" : "1020") ?? null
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
		const linkedInvoices = await this.db
			.select({ purchaseOrderId: apSupplierInvoices.purchaseOrderId })
			.from(apSupplierInvoices)
			.innerJoin(
				apPurchaseOrders,
				and(
					eq(apPurchaseOrders.id, apSupplierInvoices.purchaseOrderId),
					eq(apPurchaseOrders.companyId, apSupplierInvoices.companyId),
					sql`${apPurchaseOrders.branchId} IS NOT DISTINCT FROM ${apSupplierInvoices.branchId}`
				)
			)
			.where(
				and(
					inArray(
						apPurchaseOrders.id,
						rows.map(row => row.id)
					),
					ne(apSupplierInvoices.approvalStatus, "cancelled")
				)
			)
		const invoicedOrders = new Set(linkedInvoices.map(row => row.purchaseOrderId))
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
		const withholdingByPo = new Map<number, StoredWithholding>()
		for (const companyId of new Set(rows.map(row => row.companyId).filter(Boolean))) {
			const ids = rows.filter(row => row.companyId === companyId).map(row => row.id)
			for (const [id, stored] of await this.readWithholding(this.db, companyId!, "po", ids))
				withholdingByPo.set(id, stored)
		}
		return rows.map(row => {
			const supplier = row.supplierId
				? supplierMap.get(`${row.companyId}:${row.supplierId}`)
				: undefined
			const storedWithholding = withholdingByPo.get(row.id)
			const withholdingByLine = new Map(
				(storedWithholding?.lines ?? []).map(line => [line.lineNo, line.withholdingAmount])
			)
			const lines = (linesByPo.get(row.id) ?? []).map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				atc: l.atc ?? null,
				description: l.description,
				quantity: toQty(l.quantity),
				unitCost: toMoney(l.unitCost),
				taxAmount: toMoney(l.taxAmount),
				withholdingAmount: withholdingByLine.get(l.lineNo) ?? "0.00",
				lineTotal: toMoney(l.lineTotal),
			}))
			return {
				id: row.id,
				branchId: row.branchId,
				poNo: row.poNo,
				hasLinkedInvoice: invoicedOrders.has(row.id),
				referenceNo: row.referenceNo ?? null,
				supplierId: row.supplierId,
				supplierName: supplier?.name ?? null,
				supplierTin: supplier?.tin ?? null,
				poDate: toTimestamp(row.poDate) ?? new Date(0).toISOString(),
				expectedDelivery: toTimestamp(row.expectedDelivery),
				dueDate: toTimestamp(row.dueDate),
				status: row.status,
				grossAmount: toMoney(row.grossAmount),
				taxAmount: toMoney(row.taxAmount),
				withholdingAmount: storedWithholding?.total ?? "0.00",
				totalAmount: toMoney(row.totalAmount),
				amountPaid: toMoney(row.amountPaid),
				balanceDue: toMoney(row.balanceDue ?? row.totalAmount),
				paymentStatus: row.paymentStatus ?? "for_payment",
				attachmentKey: row.attachmentKey ?? null,
				attachmentUrl: row.attachmentUrl ?? null,
				attachmentFileName: row.attachmentFileName ?? null,
				attachmentMimeType: row.attachmentMimeType ?? null,
				attachmentSize: row.attachmentSize ?? null,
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
		const withholdingByInvoice = new Map<number, StoredWithholding>()
		for (const companyId of new Set(rows.map(row => row.companyId).filter(Boolean))) {
			const ids = rows.filter(row => row.companyId === companyId).map(row => row.id)
			for (const [id, stored] of await this.readWithholding(this.db, companyId!, "invoice", ids))
				withholdingByInvoice.set(id, stored)
		}

		return rows.map(row => {
			const supplier = row.supplierId
				? supplierMap.get(`${row.companyId}:${row.supplierId}`)
				: undefined
			const storedWithholding = withholdingByInvoice.get(row.id)
			const withholdingByLine = new Map(
				(storedWithholding?.lines ?? []).map(line => [line.lineNo, line.withholdingAmount])
			)
			const lines = (linesByInv.get(row.id) ?? []).map(l => ({
				id: l.id,
				lineNo: l.lineNo,
				atc: l.atc,
				description: l.description,
				quantity: toQty(l.quantity),
				unitCost: toMoney(l.unitCost),
				taxAmount: toMoney(l.taxAmount),
				withholdingAmount: withholdingByLine.get(l.lineNo) ?? "0.00",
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
				withholdingAmount: storedWithholding?.total ?? "0.00",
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
		const approverIds = [
			...new Set(rows.flatMap(row => (row.approvedById ? [row.approvedById] : []))),
		]
		const approvers = approverIds.length
			? await this.db
					.select({ id: users.id, name: users.name })
					.from(users)
					.where(inArray(users.id, approverIds))
			: []
		const approverNames = new Map(approvers.map(row => [row.id, row.name]))
		const invoiceIds = rows
			.map(row => row.supplierInvoiceId)
			.filter((id): id is number => typeof id === "number")
		const orderIds = rows
			.map(row => row.purchaseOrderId)
			.filter((id): id is number => typeof id === "number")
		const invRows = invoiceIds.length
			? await this.db
					.select({
						id: apSupplierInvoices.id,
						companyId: apSupplierInvoices.companyId,
						invoiceNo: apSupplierInvoices.invoiceNo,
						supplierId: apSupplierInvoices.supplierId,
					})
					.from(apSupplierInvoices)
					.where(inArray(apSupplierInvoices.id, invoiceIds))
			: []
		const poRows = orderIds.length
			? await this.db
					.select({
						id: apPurchaseOrders.id,
						companyId: apPurchaseOrders.companyId,
						poNo: apPurchaseOrders.poNo,
						supplierId: apPurchaseOrders.supplierId,
					})
					.from(apPurchaseOrders)
					.where(inArray(apPurchaseOrders.id, orderIds))
			: []
		const invMap = new Map(invRows.map(i => [i.id, i]))
		const poMap = new Map(poRows.map(i => [i.id, i]))
		const supplierMap = await this.supplierMap([...invRows, ...poRows])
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
			const inv = row.supplierInvoiceId ? invMap.get(row.supplierInvoiceId) : undefined
			const po = row.purchaseOrderId ? poMap.get(row.purchaseOrderId) : undefined
			const source = inv ?? po
			const supplier = source?.supplierId
				? supplierMap.get(`${row.companyId}:${source.supplierId}`)
				: undefined
			return {
				id: row.id,
				branchId: row.branchId,
				voucherNo: row.voucherNo,
				supplierInvoiceId: row.supplierInvoiceId,
				supplierInvoiceNo: inv?.invoiceNo ?? null,
				purchaseOrderId: row.purchaseOrderId ?? null,
				purchaseOrderNo: po?.poNo ?? null,
				sourceType: row.purchaseOrderId ? "purchase_order" : "invoice",
				sourceNo: po?.poNo ?? inv?.invoiceNo ?? "Unavailable source",
				supplierAdvanceAccountId: row.supplierAdvanceAccountId ?? null,
				supplierName: supplier?.name ?? null,
				amount: toMoney(row.amount),
				status: row.status,
				paymentMethod: row.paymentMethod,
				paymentReference: row.paymentReference,
				paymentBank: row.paymentBank ?? null,
				approvedByName: row.approvedById ? (approverNames.get(row.approvedById) ?? null) : null,
				approvedAt: toTimestamp(row.approvedAt),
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
	private async getPurchaseOrderRow(id: number): Promise<PoRow> {
		const [row] = await this.db
			.select()
			.from(apPurchaseOrders)
			.where(eq(apPurchaseOrders.id, id))
			.limit(1)
		if (!row) throw new NotFoundException(`Purchase order #${id} not found.`)
		return row
	}
	private async lockPaymentSource(
		tx: any,
		voucher: { supplierInvoiceId: number | null; purchaseOrderId?: number | null }
	): Promise<PayableSource> {
		if (voucher.supplierInvoiceId !== null && voucher.supplierInvoiceId !== undefined)
			return this.lockInvoice(tx, voucher.supplierInvoiceId)
		if (!voucher.purchaseOrderId) throw new BadRequestException("Payment source is missing.")
		const [row] = await tx
			.select()
			.from(apPurchaseOrders)
			.where(eq(apPurchaseOrders.id, voucher.purchaseOrderId))
			.limit(1)
			.for("update")
		if (!row) throw new NotFoundException("Purchase order not found.")
		return row
	}
	private assertVoucherSource(voucher: VoucherRow, source: PayableSource) {
		if (
			voucher.companyId !== source.companyId ||
			voucher.branchId !== source.branchId ||
			(voucher.supplierInvoiceId ?? null) !== (isPurchaseOrder(source) ? null : source.id) ||
			(voucher.purchaseOrderId ?? null) !== (isPurchaseOrder(source) ? source.id : null)
		)
			throw new BadRequestException(
				"This voucher no longer matches its company-scoped payment source. Reload before continuing."
			)
	}
	private assertPayableSource(source: PayableSource) {
		if (!isPurchaseOrder(source)) return this.assertPayableInvoice(source)
		if (!["draft", "approved"].includes(source.status))
			throw new BadRequestException("Only open purchase orders can receive a supplier advance.")
	}
	private async assertUninvoicedOrder(tx: any, source: PoRow) {
		const [invoice] = await tx
			.select({ id: apSupplierInvoices.id })
			.from(apSupplierInvoices)
			.where(
				and(
					eq(apSupplierInvoices.companyId, source.companyId!),
					eq(apSupplierInvoices.purchaseOrderId, source.id),
					ne(apSupplierInvoices.approvalStatus, "cancelled")
				)
			)
			.limit(1)
		if (invoice)
			throw new BadRequestException(
				"This purchase order already has a supplier invoice. Record its payment against the invoice instead of another supplier advance."
			)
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

	private paymentAmount(requested: number | undefined, inv: PayableSource) {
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
		if (!["cash", "card", "bank_transfer", "check", "ewallet", "ada"].includes(method))
			throw new BadRequestException(
				"Choose cash, card, bank transfer, check, e-wallet, or ADA for a disbursement."
			)
		return method
	}

	private assertInstrumentDetails(
		method: string,
		reference: string | null | undefined,
		paymentBank: string | null | undefined
	) {
		if (method === "check" && !reference)
			throw new BadRequestException("Enter the issued check number.")
		if (method === "ada" && (!reference || !paymentBank))
			throw new BadRequestException("An ADA number and debit bank account label are required.")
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
		await recordWorkspaceAudit(executor, {
			companyId: input.companyId,
			branchId,
			userId: input.userId,
			action: input.action,
			module: "accounts-payable",
			entityName: input.entityName,
			entityId: input.entityId,
			activity: input.activity,
			newValues: input.note ? { note: input.note } : null,
		})
	}
}

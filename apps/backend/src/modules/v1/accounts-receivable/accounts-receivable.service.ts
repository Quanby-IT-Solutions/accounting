import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	branches,
	companies,
	customers,
	glJournalEntries,
	refundTransactions,
	salesInvoiceLines,
	salesInvoices,
	salesPayments,
	salesReturns,
	users,
} from "@repo/db/schema"

import {
	parsePhilippineBusinessDate,
	philippineDateOnly,
} from "@/common/dates/philippine-business-date"
import { buildAccountingForm } from "@/common/documents/accounting-form"
import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import {
	recordedMoneyCents as cents,
	effectiveInvoiceAmount,
	formatMoneyCents as money,
	positiveMoneyCents as positive,
} from "../payments/effective-invoice-amount"

type ListInput = NonNullable<V1Inputs["arInvoices"]["list"]>
type InvoiceOutput = V1Outputs["arInvoices"]["list"][number]
type Workspace = { companyId: string; branchId: number | null }
const buckets: InvoiceOutput["agingBucket"][] = [
	"Current",
	"1-30 Days",
	"31-60 Days",
	"61-90 Days",
	"90+ Days",
]
function group<T>(rows: T[], key: (row: T) => number) {
	const result = new Map<number, T[]>()
	for (const row of rows) {
		const id = key(row),
			values = result.get(id) ?? []
		values.push(row)
		result.set(id, values)
	}
	return result
}

/** Read-only projection. It never creates another invoice, collection, or journal. */
@Injectable()
export class AccountsReceivableService {
	private readonly db = createDBClient()

	async list(input: ListInput, actorId: string | undefined): Promise<InvoiceOutput[]> {
		return this.read(input, actorId)
	}
	async get(salesInvoiceId: number, actorId: string | undefined): Promise<InvoiceOutput> {
		if (!Number.isSafeInteger(salesInvoiceId) || salesInvoiceId <= 0)
			throw new BadRequestException("A canonical sales invoice ID is required.")
		const [invoice] = await this.read({}, actorId, salesInvoiceId)
		if (!invoice) throw new NotFoundException("Issued sales invoice not found.")
		return invoice
	}
	async orderOfPaymentPdf(salesInvoiceId: number, actorId: string | undefined) {
		const invoice = await this.get(salesInvoiceId, actorId)
		if (invoice.salesType !== "credit" || cents(invoice.balanceDue) <= 0n) {
			throw new BadRequestException("An Order of Payment requires an outstanding charge invoice.")
		}
		const [organization] = await this.db
			.select({ name: companies.legalName, address: companies.businessAddress })
			.from(companies)
			.where(eq(companies.id, invoice.companyId))
			.limit(1)
		if (!organization) throw new NotFoundException("Issuing organization not found.")
		return buildAccountingForm({
			title: "Order of Payment",
			organization: organization.name,
			address: organization.address,
			fields: [
				["Order reference", `OP-${invoice.transactionNo}`],
				["Billing document", invoice.primaryDocumentNo],
				["Payer", invoice.customerName],
				["Payer address", invoice.customerAddress],
				["Invoice date", invoice.invoiceDate],
				["Due date", invoice.dueDate],
				["Balance as of", philippineDateOnly(new Date())],
			],
			columns: [
				{ label: "Particulars", width: 385 },
				{ label: "Amount (PHP)", width: 130, right: true },
			],
			rows: [
				...invoice.lineItems.map(line => [line.description, line.netAmount]),
				["Effective amount after posted adjustments", invoice.effectiveAmount],
				["Collections applied", invoice.amountPaid],
				["Total to pay", invoice.balanceDue],
			],
			closingFields: [
				[
					"Payment instructions",
					"Present this order and the billing reference to the cashier. The cashier will issue the receipt after recording payment.",
				],
			],
		})
	}
	async getAgingReport(input: ListInput, actorId: string | undefined) {
		const invoices = await this.list(input, actorId)
		return buckets.map(bucket => {
			const matches = invoices.filter(
				invoice => invoice.agingBucket === bucket && cents(invoice.balanceDue) > 0n
			)
			return {
				bucket,
				count: matches.length,
				totalOutstanding: money(matches.reduce((sum, row) => sum + cents(row.balanceDue), 0n)),
				invoices: matches,
			}
		})
	}

	private async read(
		input: ListInput,
		actorId: string | undefined,
		invoiceId?: number
	): Promise<InvoiceOutput[]> {
		const actor = await requireCompanyActor(actorId)
		if (input.dateFrom && input.dateTo && input.dateFrom > input.dateTo)
			throw new BadRequestException("The start date must not follow the end date.")
		return this.db.transaction(
			async tx => {
				const [homeWorkspaceUser] = await tx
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
				const current = workspaceUser(actor.id, homeWorkspaceUser)
				if (!current)
					throw new ForbiddenException("The account's company assignment is unavailable.")
				await assertActionPageAccess(
					{ ...actor, ...current },
					{ routes: ["/accounting/accounts-receivable"] },
					{}
				)
				const workspace: Workspace = {
					companyId: actor.companyId,
					branchId: current.isAdmin ? null : current.branchId,
				}
				for (const branchId of new Set(
					[workspace.branchId, input.branchId].filter(
						(id): id is number => id !== null && id !== undefined
					)
				)) {
					if (workspace.branchId !== null && workspace.branchId !== branchId)
						throw new ForbiddenException("Branch access denied.")
					const [branch] = await tx
						.select({ id: branches.id })
						.from(branches)
						.where(and(eq(branches.id, branchId), eq(branches.companyId, workspace.companyId)))
						.limit(1)
					if (!branch) throw new NotFoundException("Branch not found.")
				}
				if (input.customerId) {
					const [customer] = await tx
						.select({ id: customers.id })
						.from(customers)
						.where(
							and(eq(customers.id, input.customerId), eq(customers.companyId, workspace.companyId))
						)
						.limit(1)
					if (!customer) throw new NotFoundException("Customer not found.")
				}
				const conditions = [
					this.scope(workspace),
					this.issued(),
					invoiceId ? eq(salesInvoices.id, invoiceId) : undefined,
					input.customerId ? eq(salesInvoices.customerId, input.customerId) : undefined,
					input.branchId ? eq(salesInvoices.branchId, input.branchId) : undefined,
					input.dateFrom
						? gte(
								salesInvoices.transactionDate,
								parsePhilippineBusinessDate(input.dateFrom, "Start date", new Date(), true)
							)
						: undefined,
					input.dateTo
						? lt(
								salesInvoices.transactionDate,
								new Date(
									parsePhilippineBusinessDate(
										input.dateTo,
										"End date",
										new Date(),
										true
									).getTime() + 86_400_000
								)
							)
						: undefined,
				]
				const rows = await tx
					.select({
						invoice: salesInvoices,
						customerName: customers.name,
						customerTin: customers.tin,
						customerAddress: customers.address,
					})
					.from(salesInvoices)
					.innerJoin(
						glJournalEntries,
						and(
							eq(glJournalEntries.id, salesInvoices.canonicalJournalEntryId),
							eq(glJournalEntries.companyId, salesInvoices.companyId),
							sql`${glJournalEntries.branchId} IS NOT DISTINCT FROM ${salesInvoices.branchId}`,
							inArray(glJournalEntries.status, ["Posted", "Reversed"]),
							eq(glJournalEntries.sourceModule, "sales-invoice"),
							eq(glJournalEntries.sourceDocumentType, "sales_invoice"),
							sql`${glJournalEntries.sourceDocumentId} = ${salesInvoices.id}::text`
						)
					)
					.leftJoin(
						customers,
						and(
							eq(customers.id, salesInvoices.customerId),
							eq(customers.companyId, salesInvoices.companyId)
						)
					)
					.where(and(...conditions))
					.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
				if (!rows.length) return []
				const ids = rows.map(row => row.invoice.id)
				const childScope = and(this.scope(workspace), inArray(salesInvoices.id, ids))
				const lineRows = await tx
					.select({ line: salesInvoiceLines })
					.from(salesInvoiceLines)
					.innerJoin(salesInvoices, eq(salesInvoices.id, salesInvoiceLines.salesInvoiceId))
					.where(childScope)
					.orderBy(asc(salesInvoiceLines.lineNo), asc(salesInvoiceLines.id))
				const paymentRows = await tx
					.select({ payment: salesPayments })
					.from(salesPayments)
					.innerJoin(salesInvoices, eq(salesInvoices.id, salesPayments.salesInvoiceId))
					.where(childScope)
					.orderBy(desc(salesPayments.receivedAt), desc(salesPayments.id))
				const returnRows = await tx
					.select({ adjustment: salesReturns })
					.from(salesReturns)
					.innerJoin(salesInvoices, eq(salesInvoices.id, salesReturns.salesInvoiceId))
					.where(
						and(
							childScope,
							gt(salesReturns.returnedAt, new Date(0)),
							isNotNull(salesReturns.reversalJournalEntryId)
						)
					)
				const refundRows = await tx
					.select({ adjustment: refundTransactions })
					.from(refundTransactions)
					.innerJoin(salesInvoices, eq(salesInvoices.id, refundTransactions.salesInvoiceId))
					.where(
						and(
							childScope,
							gt(refundTransactions.refundedAt, new Date(0)),
							isNotNull(refundTransactions.reversalJournalEntryId)
						)
					)
				const linesByInvoice = group(
					lineRows.map(row => row.line),
					row => row.salesInvoiceId
				)
				const paymentsByInvoice = group(
					paymentRows.map(row => row.payment).filter(payment => payment.salesInvoiceId !== null),
					row => row.salesInvoiceId!
				)
				const returnsByInvoice = group(
					returnRows.map(row => row.adjustment),
					row => row.salesInvoiceId
				)
				const refundsByInvoice = group(
					refundRows.map(row => row.adjustment),
					row => row.salesInvoiceId
				)
				const today = philippineDateOnly(new Date())
				return rows
					.map(({ invoice, customerName, customerTin, customerAddress }): InvoiceOutput => {
						const { adjustmentCents: adjustment, effectiveCents: effective } =
							effectiveInvoiceAmount(
								invoice.netAmount,
								returnsByInvoice.get(invoice.id) ?? [],
								refundsByInvoice.get(invoice.id) ?? []
							)
						// Header collections include cash refunds, which need not create another
						// sales_payments row. Do not sum only receipt rows as a replacement.
						const paid = cents(invoice.amountPaid)
						const balance = positive(effective - paid)
						const dueDate = invoice.dueDate ? philippineDateOnly(invoice.dueDate) : null
						const daysOverdue =
							dueDate && balance > 0n
								? Math.max(Math.floor((Date.parse(today) - Date.parse(dueDate)) / 86_400_000), 0)
								: 0
						const agingBucket =
							buckets[
								daysOverdue <= 0
									? 0
									: daysOverdue <= 30
										? 1
										: daysOverdue <= 60
											? 2
											: daysOverdue <= 90
												? 3
												: 4
							]!
						const historical = invoice.recordOrigin === "historical"
						const transactionDate = philippineDateOnly(invoice.transactionDate)
						return {
							id: invoice.id,
							companyId: invoice.companyId,
							branchId: invoice.branchId,
							customerId: invoice.customerId,
							invoiceNo: invoice.invoiceNo,
							primaryDocumentNo: invoice.invoiceNo?.trim() || invoice.receiptNo,
							transactionNo: invoice.transactionNo,
							documentType:
								invoice.documentType === "service_invoice" ||
								invoice.documentType === "commercial_invoice"
									? invoice.documentType
									: "sales_invoice",
							salesType: invoice.salesType,
							recordOrigin: historical ? "historical" : "system_issued",
							sourceReference: invoice.sourceReference,
							evidenceType: invoice.evidenceType as InvoiceOutput["evidenceType"],
							customerName: historical
								? invoice.sourceCustomerName?.trim() || "Customer name unavailable"
								: customerName ||
									(invoice.customerId ? "Customer unavailable" : "Walk-in Customer"),
							customerTin: historical ? invoice.sourceCustomerTin : customerTin,
							customerAddress: historical ? invoice.sourceCustomerAddress : customerAddress,
							transactionDate,
							invoiceDate: transactionDate,
							dueDate,
							terms: invoice.terms,
							notes: invoice.notes,
							netAmount: money(cents(invoice.netAmount)),
							amountPaid: money(paid),
							adjustmentAmount: money(adjustment),
							effectiveAmount: money(effective),
							balanceDue: money(balance),
							customerCreditAmount: money(positive(paid - effective)),
							status: invoice.status as InvoiceOutput["status"],
							paymentStatus: balance === 0n ? "paid" : paid > 0n ? "partially_paid" : "unpaid",
							receivableStatus:
								balance === 0n
									? "Paid"
									: daysOverdue > 0
										? "Overdue"
										: paid > 0n
											? "Partially Paid"
											: "Open",
							daysOverdue,
							agingBucket,
							createdAt: invoice.createdAt.toISOString(),
							updatedAt: invoice.updatedAt.toISOString(),
							lineItems: (linesByInvoice.get(invoice.id) ?? []).map(line => ({
								id: line.id,
								lineNo: line.lineNo,
								productServiceId: line.productServiceId,
								unit: line.unit,
								description: line.description,
								quantity: line.quantity,
								unitPrice: line.unitPrice,
								discountAmount: line.discountAmount,
								taxConfigId: line.taxConfigId,
								taxType: line.taxType,
								vatInclusive: line.vatInclusive,
								vatAmount: line.outputVatAmount,
								netAmount: line.netAmount,
								grossAmount: line.grossAmount,
							})),
							payments: (paymentsByInvoice.get(invoice.id) ?? []).map(payment => ({
								id: payment.id,
								paymentMethod: payment.paymentMethod,
								amount: payment.amount,
								referenceNo: payment.referenceNo,
								receivedAt: payment.receivedAt.toISOString(),
								receivedById: payment.receivedById,
								status: payment.status,
							})),
						}
					})
					.filter(
						invoice =>
							(!input.paymentStatus || invoice.paymentStatus === input.paymentStatus) &&
							(!input.receivableStatus || invoice.receivableStatus === input.receivableStatus) &&
							(!input.agingBucket || invoice.agingBucket === input.agingBucket) &&
							(!input.search?.trim() ||
								[
									invoice.primaryDocumentNo,
									invoice.transactionNo,
									invoice.customerName,
									invoice.sourceReference ?? "",
								]
									.join(" ")
									.toLowerCase()
									.includes(input.search.trim().toLowerCase()))
					)
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}

	private scope(workspace: Workspace) {
		return and(
			eq(salesInvoices.companyId, workspace.companyId),
			workspace.branchId !== null ? eq(salesInvoices.branchId, workspace.branchId) : undefined
		)
	}
	private issued() {
		return and(
			inArray(salesInvoices.status, ["posted", "partially_paid", "paid"]),
			gt(salesInvoices.postedAt, new Date(0)),
			isNotNull(salesInvoices.canonicalJournalEntryId),
			sql`NULLIF(trim(COALESCE(${salesInvoices.invoiceNo}, ${salesInvoices.receiptNo})), '') IS NOT NULL`,
			or(
				sql`${salesInvoices.recordOrigin} <> 'historical'`,
				and(
					eq(salesInvoices.historicalFactsConfirmed, true),
					eq(salesInvoices.historicalReceivableConfirmed, true),
					eq(salesInvoices.evidenceType, "original_invoice"),
					sql`NULLIF(trim(${salesInvoices.invoiceNo}), '') IS NOT NULL`
				)
			)
		)
	}
}

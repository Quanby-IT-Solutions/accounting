import { ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common"
import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"

import { canViewSystemData, getOnboardingAdminAccess } from "@repo/auth/onboarding-admin"
import { APPLICANT_ONBOARDING_PATH } from "@repo/contracts/applicant-onboarding"
import { maskAuditValues } from "@repo/db/audit-log"
import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	branches,
	companies,
	customers,
	gamPageCollections,
	salesInvoiceLines,
	salesInvoices,
	users,
} from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { requireCurrentActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import {
	draftHoldsNoNumber,
	recordedInvoiceNo,
	UNNUMBERED_DRAFT_LABEL,
} from "@/utils/draft-invoice-number"

type Inputs = V1Inputs["systemAdmin"]
type Outputs = V1Outputs["systemAdmin"]

const PAGE_SIZE = 25
const ISSUED = ["posted", "paid", "partially_paid", "refunded"] as const

const invoiceColumns = {
	id: salesInvoices.id,
	invoiceNo: salesInvoices.invoiceNo,
	receiptNo: salesInvoices.receiptNo,
	transactionNo: salesInvoices.transactionNo,
	recordOrigin: salesInvoices.recordOrigin,
	companyId: salesInvoices.companyId,
	companyName: companies.legalName,
	branchName: branches.name,
	customerName: customers.name,
	sourceCustomerName: salesInvoices.sourceCustomerName,
	status: salesInvoices.status,
	salesType: salesInvoices.salesType,
	transactionDate: salesInvoices.transactionDate,
	netAmount: salesInvoices.netAmount,
	balanceDue: salesInvoices.balanceDue,
}
const auditColumns = {
	id: auditLogs.id,
	companyName: companies.legalName,
	branchName: branches.name,
	userName: auditLogs.userName,
	action: auditLogs.action,
	module: auditLogs.module,
	entityName: auditLogs.entityName,
	entityId: auditLogs.entityId,
	activity: auditLogs.activity,
	oldValues: auditLogs.oldValues,
	newValues: auditLogs.newValues,
	ipAddress: auditLogs.ipAddress,
	createdAt: auditLogs.createdAt,
}

/** A plain "contains" search: the caller's % and _ are ordinary characters. */
function matches(search: string | undefined, columns: (PgColumn | SQL)[]): SQL | undefined {
	if (!search) return undefined
	const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`
	return or(...columns.map(column => ilike(column, pattern)))
}

/** A draft cannot be found by a number it does not show (`draftHoldsNoNumber`). */
const issuedNumber = (column: PgColumn) =>
	sql`CASE WHEN ${salesInvoices.status}::text = 'draft' AND ${salesInvoices.recordOrigin} <> 'historical' THEN NULL ELSE ${column} END`

function presentInvoice(row: {
	id: number
	invoiceNo: string | null
	receiptNo: string
	transactionNo: string
	recordOrigin: string
	companyId: string
	companyName: string
	branchName: string | null
	customerName: string | null
	sourceCustomerName: string | null
	status: Outputs["invoices"]["items"][number]["status"]
	salesType: string
	transactionDate: Date
	netAmount: string
	balanceDue: string
}): Outputs["invoices"]["items"][number] {
	return {
		id: row.id,
		number:
			(draftHoldsNoNumber(row) ? "" : recordedInvoiceNo(row.invoiceNo, row.receiptNo)) ||
			UNNUMBERED_DRAFT_LABEL,
		companyId: row.companyId,
		companyName: row.companyName,
		branchName: row.branchName,
		customerName: row.sourceCustomerName ?? row.customerName,
		status: row.status,
		salesType: row.salesType,
		issueDate: philippineDateOnly(row.transactionDate),
		netAmount: row.netAmount,
		balanceDue: row.balanceDue,
	}
}

/**
 * View-only access to every company's records for the accounts listed in
 * SYSTEM_ADMIN_USER_IDS. It only reads; each read checks the account again.
 */
@Injectable()
export class SystemAdminService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(SystemAdminService.name)

	private async assertAccess(actorId: string, resource: string) {
		const actor = await requireCurrentActor(actorId)
		if (actor.onboardingRequired || !canViewSystemData(actor.id))
			throw new ForbiddenException("System administrator access is required.")
		this.logger.log(`System data viewed: ${resource} by user ${actor.id}`)
	}

	private invoiceQuery() {
		return this.db
			.select(invoiceColumns)
			.from(salesInvoices)
			.innerJoin(companies, eq(companies.id, salesInvoices.companyId))
			.leftJoin(branches, eq(branches.id, salesInvoices.branchId))
			.leftJoin(customers, eq(customers.id, salesInvoices.customerId))
			.$dynamic()
	}

	private auditQuery() {
		return this.db
			.select(auditColumns)
			.from(auditLogs)
			.leftJoin(companies, eq(companies.id, auditLogs.companyId))
			.leftJoin(branches, eq(branches.id, auditLogs.branchId))
			.$dynamic()
	}

	private async recentAudit(where: SQL | undefined, limit: number, offset = 0) {
		const rows = await this.auditQuery()
			.where(where)
			.orderBy(desc(auditLogs.id))
			.limit(limit)
			.offset(offset)
		return rows.map(row => ({
			...row,
			// Masked when stored; masked again so an older row can't reveal more.
			oldValues: maskAuditValues(row.oldValues),
			newValues: maskAuditValues(row.newValues),
			createdAt: row.createdAt.toISOString(),
		}))
	}

	async overview(actorId: string): Promise<Outputs["overview"]> {
		await this.assertAccess(actorId, "overview")
		const [[company], [user], [invoice], [application], recentInvoices, recentActivity] =
			await Promise.all([
				this.db
					.select({ total: count() })
					.from(companies)
					.where(eq(companies.workspaceStatus, "active")),
				this.db.select({ total: count() }).from(users),
				this.db
					.select({ total: count() })
					.from(salesInvoices)
					.where(inArray(salesInvoices.status, [...ISSUED])),
				this.db
					.select({ total: count() })
					.from(gamPageCollections)
					.where(
						and(
							eq(gamPageCollections.moduleKey, "applicant-onboarding-v1"),
							sql`${gamPageCollections.payload}->>'status' = 'submitted'`
						)
					),
				this.invoiceQuery().orderBy(desc(salesInvoices.id)).limit(6),
				this.recentAudit(undefined, 6),
			])
		return {
			companies: company?.total ?? 0,
			users: user?.total ?? 0,
			issuedInvoices: invoice?.total ?? 0,
			pendingApplications: application?.total ?? 0,
			recentInvoices: recentInvoices.map(presentInvoice),
			recentActivity,
		}
	}

	async companies(actorId: string, input: Inputs["companies"]): Promise<Outputs["companies"]> {
		await this.assertAccess(actorId, "companies")
		const page = input.page ?? 1
		const where = matches(input.search, [companies.legalName, companies.tradeName, companies.tin])
		const [rows, [counted]] = await Promise.all([
			this.db
				.select({
					id: companies.id,
					legalName: companies.legalName,
					tradeName: companies.tradeName,
					tin: companies.tin,
					branchCode: companies.branchCode,
					rdoCode: companies.rdoCode,
					businessAddress: companies.businessAddress,
					registeredEmail: companies.registeredEmail,
					registeredPhone: companies.registeredPhone,
					setupStatus: companies.status,
					workspaceStatus: companies.workspaceStatus,
					createdAt: companies.createdAt,
				})
				.from(companies)
				.where(where)
				.orderBy(asc(companies.legalName), asc(companies.id))
				.limit(PAGE_SIZE)
				.offset((page - 1) * PAGE_SIZE),
			this.db.select({ total: count() }).from(companies).where(where),
		])
		const ids = rows.map(row => row.id)
		const [userCounts, invoiceCounts] = ids.length
			? await Promise.all([
					this.db
						.select({ companyId: users.companyId, total: count() })
						.from(users)
						.where(inArray(users.companyId, ids))
						.groupBy(users.companyId),
					this.db
						.select({ companyId: salesInvoices.companyId, total: count() })
						.from(salesInvoices)
						.where(
							and(inArray(salesInvoices.companyId, ids), inArray(salesInvoices.status, [...ISSUED]))
						)
						.groupBy(salesInvoices.companyId),
				])
			: [[], []]
		return {
			items: rows.map(row => ({
				...row,
				userCount: userCounts.find(item => item.companyId === row.id)?.total ?? 0,
				invoiceCount: invoiceCounts.find(item => item.companyId === row.id)?.total ?? 0,
				createdAt: row.createdAt.toISOString(),
			})),
			total: counted?.total ?? 0,
			page,
		}
	}

	async invoices(actorId: string, input: Inputs["invoices"]): Promise<Outputs["invoices"]> {
		await this.assertAccess(actorId, "invoices")
		const page = input.page ?? 1
		const where = and(
			input.companyId ? eq(salesInvoices.companyId, input.companyId) : undefined,
			input.status === "posted"
				? inArray(salesInvoices.status, ["posted", "paid", "partially_paid"])
				: input.status
					? eq(salesInvoices.status, input.status)
					: undefined,
			matches(input.search, [
				issuedNumber(salesInvoices.invoiceNo),
				issuedNumber(salesInvoices.receiptNo),
				companies.legalName,
				customers.name,
				salesInvoices.sourceCustomerName,
			])
		)
		const [rows, [counted]] = await Promise.all([
			this.invoiceQuery()
				.where(where)
				.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
				.limit(PAGE_SIZE)
				.offset((page - 1) * PAGE_SIZE),
			this.db
				.select({ total: count() })
				.from(salesInvoices)
				.innerJoin(companies, eq(companies.id, salesInvoices.companyId))
				.leftJoin(customers, eq(customers.id, salesInvoices.customerId))
				.where(where),
		])
		return { items: rows.map(presentInvoice), total: counted?.total ?? 0, page }
	}

	async invoice(actorId: string, id: number): Promise<Outputs["invoice"]> {
		await this.assertAccess(actorId, `invoice ${id}`)
		const [[row], [extra], lines] = await Promise.all([
			this.invoiceQuery().where(eq(salesInvoices.id, id)).limit(1),
			this.db
				.select({
					sourceCustomerTin: salesInvoices.sourceCustomerTin,
					customerTin: customers.tin,
					grossAmount: salesInvoices.grossAmount,
					discountAmount: salesInvoices.discountAmount,
					vatableAmount: salesInvoices.vatableAmount,
					vatExemptAmount: salesInvoices.vatExemptAmount,
					zeroRatedAmount: salesInvoices.zeroRatedAmount,
					outputVatAmount: salesInvoices.outputVatAmount,
					withholdingTax: salesInvoices.withholdingTax,
					amountPaid: salesInvoices.amountPaid,
					createdAt: salesInvoices.createdAt,
					postedAt: salesInvoices.postedAt,
				})
				.from(salesInvoices)
				.leftJoin(customers, eq(customers.id, salesInvoices.customerId))
				.where(eq(salesInvoices.id, id))
				.limit(1),
			this.db
				.select({
					lineNo: salesInvoiceLines.lineNo,
					description: salesInvoiceLines.description,
					quantity: salesInvoiceLines.quantity,
					unit: salesInvoiceLines.unit,
					unitPrice: salesInvoiceLines.unitPrice,
					netAmount: salesInvoiceLines.netAmount,
				})
				.from(salesInvoiceLines)
				.where(eq(salesInvoiceLines.salesInvoiceId, id))
				.orderBy(asc(salesInvoiceLines.lineNo)),
		])
		if (!row || !extra) throw new NotFoundException("Invoice not found.")
		const { sourceCustomerTin, customerTin, createdAt, postedAt, ...amounts } = extra
		return {
			...presentInvoice(row),
			...amounts,
			customerTin: sourceCustomerTin ?? customerTin,
			createdAt: createdAt.toISOString(),
			postedAt: postedAt?.toISOString() ?? null,
			lines,
		}
	}

	async customers(actorId: string, input: Inputs["customers"]): Promise<Outputs["customers"]> {
		await this.assertAccess(actorId, "customers")
		const page = input.page ?? 1
		const where = and(
			input.companyId ? eq(customers.companyId, input.companyId) : undefined,
			matches(input.search, [
				customers.name,
				customers.customerNo,
				customers.tin,
				customers.email,
				companies.legalName,
			])
		)
		const [rows, [counted]] = await Promise.all([
			this.db
				.select({
					id: customers.id,
					customerNo: customers.customerNo,
					name: customers.name,
					companyName: companies.legalName,
					type: customers.type,
					tin: customers.tin,
					email: customers.email,
					phone: customers.phone,
					address: customers.address,
					isActive: customers.isActive,
					createdAt: customers.createdAt,
				})
				.from(customers)
				.innerJoin(companies, eq(companies.id, customers.companyId))
				.where(where)
				.orderBy(asc(customers.name), asc(customers.id))
				.limit(PAGE_SIZE)
				.offset((page - 1) * PAGE_SIZE),
			this.db
				.select({ total: count() })
				.from(customers)
				.innerJoin(companies, eq(companies.id, customers.companyId))
				.where(where),
		])
		return {
			items: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
			total: counted?.total ?? 0,
			page,
		}
	}

	async users(actorId: string, input: Inputs["users"]): Promise<Outputs["users"]> {
		await this.assertAccess(actorId, "users")
		const page = input.page ?? 1
		const where = and(
			input.companyId ? eq(users.companyId, input.companyId) : undefined,
			matches(input.search, [users.name, users.email, companies.legalName])
		)
		const [rows, [counted]] = await Promise.all([
			this.db
				.select({
					id: users.id,
					name: users.name,
					email: users.email,
					companyName: companies.legalName,
					branchName: branches.name,
					isAdmin: users.isAdmin,
					restrictedRedirectPath: users.restrictedRedirectPath,
					companyId: users.companyId,
					isSuspended: users.isSuspended,
					lockedAt: users.lockedAt,
					emailVerified: users.emailVerified,
					twoFactorEnabled: users.twoFactorEnabled,
					lastLoginAt: users.lastLoginAt,
					createdAt: users.createdAt,
				})
				.from(users)
				.leftJoin(companies, eq(companies.id, users.companyId))
				.leftJoin(branches, eq(branches.id, users.branchId))
				.where(where)
				.orderBy(asc(users.name), asc(users.id))
				.limit(PAGE_SIZE)
				.offset((page - 1) * PAGE_SIZE),
			this.db
				.select({ total: count() })
				.from(users)
				.leftJoin(companies, eq(companies.id, users.companyId))
				.where(where),
		])
		return {
			items: rows.map(row => ({
				id: row.id,
				name: row.name,
				email: row.email,
				companyName: row.companyName,
				branchName: row.branchName,
				access: getOnboardingAdminAccess(row.id).isOnboardingAdmin
					? "system_administrator"
					: row.restrictedRedirectPath === APPLICANT_ONBOARDING_PATH && !row.companyId
						? "applicant"
						: row.isAdmin
							? "administrator"
							: "staff",
				status: row.isSuspended ? "suspended" : row.lockedAt ? "locked" : "active",
				emailVerified: row.emailVerified,
				twoFactorEnabled: row.twoFactorEnabled,
				lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
				createdAt: row.createdAt.toISOString(),
			})),
			total: counted?.total ?? 0,
			page,
		}
	}

	async auditTrail(actorId: string, input: Inputs["auditTrail"]): Promise<Outputs["auditTrail"]> {
		await this.assertAccess(actorId, "audit trail")
		const page = input.page ?? 1
		const where = and(
			input.companyId ? eq(auditLogs.companyId, input.companyId) : undefined,
			matches(input.search, [
				auditLogs.activity,
				auditLogs.userName,
				auditLogs.module,
				auditLogs.entityName,
				auditLogs.entityId,
				companies.legalName,
			])
		)
		const [items, [counted]] = await Promise.all([
			this.recentAudit(where, PAGE_SIZE, (page - 1) * PAGE_SIZE),
			this.db
				.select({ total: count() })
				.from(auditLogs)
				.leftJoin(companies, eq(companies.id, auditLogs.companyId))
				.where(where),
		])
		return { items, total: counted?.total ?? 0, page }
	}
}

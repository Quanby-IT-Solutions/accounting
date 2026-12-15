import { oc } from "@orpc/contract"
import { z } from "zod"

const instant = z.iso.datetime()
/** Decimal string straight from the database, never a number. */
const money = z.string()
const invoiceStatus = z.enum([
	"draft",
	"posted",
	"paid",
	"partially_paid",
	"voided",
	"refunded",
	"cancelled",
])
const listInput = z.object({
	search: z.string().trim().max(120).optional(),
	companyId: z.string().min(1).max(100).optional(),
	page: z.coerce.number<number>().int().min(1).max(100_000).default(1),
})
function pageOf<T extends z.ZodType>(item: T) {
	return z.object({ items: z.array(item), total: z.number().int(), page: z.number().int() })
}

const company = z.object({
	id: z.string(),
	legalName: z.string(),
	tradeName: z.string(),
	tin: z.string(),
	branchCode: z.string(),
	rdoCode: z.string(),
	businessAddress: z.string(),
	registeredEmail: z.string(),
	registeredPhone: z.string(),
	setupStatus: z.string(),
	workspaceStatus: z.enum(["active", "archived", "deleted"]),
	userCount: z.number().int(),
	invoiceCount: z.number().int(),
	createdAt: instant,
})
const invoice = z.object({
	id: z.number().int(),
	number: z.string(),
	companyId: z.string(),
	companyName: z.string(),
	branchName: z.string().nullable(),
	customerName: z.string().nullable(),
	status: invoiceStatus,
	salesType: z.string(),
	/** Asia/Manila calendar date. */
	issueDate: z.iso.date(),
	netAmount: money,
	balanceDue: money,
})
const invoiceDetail = invoice.extend({
	customerTin: z.string().nullable(),
	grossAmount: money,
	discountAmount: money,
	vatableAmount: money,
	vatExemptAmount: money,
	zeroRatedAmount: money,
	outputVatAmount: money,
	withholdingTax: money,
	amountPaid: money,
	createdAt: instant,
	postedAt: instant.nullable(),
	lines: z.array(
		z.object({
			lineNo: z.number().int(),
			description: z.string(),
			quantity: z.string(),
			unit: z.string(),
			unitPrice: money,
			netAmount: money,
		})
	),
})
const customer = z.object({
	id: z.number().int(),
	customerNo: z.string(),
	name: z.string(),
	companyName: z.string(),
	type: z.string(),
	tin: z.string(),
	email: z.string(),
	phone: z.string(),
	address: z.string(),
	isActive: z.boolean(),
	createdAt: instant,
})
const user = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	companyName: z.string().nullable(),
	branchName: z.string().nullable(),
	access: z.enum(["system_administrator", "administrator", "staff", "applicant"]),
	status: z.enum(["active", "suspended", "locked"]),
	emailVerified: z.boolean(),
	twoFactorEnabled: z.boolean(),
	lastLoginAt: instant.nullable(),
	createdAt: instant,
})
const auditValues = z.record(z.string(), z.unknown()).nullable()
const auditEvent = z.object({
	id: z.number().int(),
	companyName: z.string().nullable(),
	branchName: z.string().nullable(),
	userName: z.string().nullable(),
	action: z.string(),
	module: z.string(),
	entityName: z.string(),
	entityId: z.string().nullable(),
	activity: z.string(),
	oldValues: auditValues,
	newValues: auditValues,
	ipAddress: z.string().nullable(),
	createdAt: instant,
})

const tags = ["System administration"]

/** View-only figures and records across every company. There is no write operation. */
export const systemAdminContract = {
	overview: oc.route({ method: "GET", path: "/system-admin/overview", tags }).output(
		z.object({
			companies: z.number().int(),
			users: z.number().int(),
			issuedInvoices: z.number().int(),
			pendingApplications: z.number().int(),
			recentInvoices: z.array(invoice),
			recentActivity: z.array(auditEvent),
		})
	),
	companies: oc
		.route({ method: "GET", path: "/system-admin/companies", tags })
		.input(listInput.omit({ companyId: true }))
		.output(pageOf(company)),
	invoices: oc
		.route({ method: "GET", path: "/system-admin/invoices", tags })
		.input(listInput.extend({ status: invoiceStatus.optional() }))
		.output(pageOf(invoice)),
	invoice: oc
		.route({ method: "GET", path: "/system-admin/invoices/{id}", tags })
		.input(z.object({ id: z.coerce.number<number>().int().positive().max(2_147_483_647) }))
		.output(invoiceDetail),
	customers: oc
		.route({ method: "GET", path: "/system-admin/customers", tags })
		.input(listInput)
		.output(pageOf(customer)),
	users: oc
		.route({ method: "GET", path: "/system-admin/users", tags })
		.input(listInput)
		.output(pageOf(user)),
	auditTrail: oc
		.route({ method: "GET", path: "/system-admin/audit-trail", tags })
		.input(listInput)
		.output(pageOf(auditEvent)),
}

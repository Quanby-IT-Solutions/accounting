import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import {
	deriveInvoiceReportAmounts,
	invoiceReportCsv,
	type InvoiceReportAmountFacts,
} from "@repo/contracts/invoice-report"
import { createDBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { requireCompanyActor, type CurrentActor } from "@/common/security/actor-policy"
import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"
import type { V1Outputs } from "@/config/contract-types"

import {
	INVOICE_REPORT_EXPORT_LIMIT,
	INVOICE_REPORT_PREVIEW_LIMIT,
	reportCount,
	validateInvoiceReportInput,
	type InvoiceReportInput,
} from "./invoice-report-policy"
import { invoiceReportQuery } from "./invoice-report-query"

type Overview = V1Outputs["invoiceReports"]["overview"]
type ReportRow = Overview["rows"][number]
type Totals = Overview["totals"]
type RawRow = Omit<
	ReportRow,
	"creditAmount" | "netAmount" | "outstanding" | "tenderRefunds" | "includedInTotals"
> &
	InvoiceReportAmountFacts
type RawTotals = { [K in keyof Totals]: string }
type QueryResult = {
	totals: RawTotals
	rows: RawRow[]
	analytics: Overview["analytics"]
	invalid: boolean
}
type WorkspaceUser = Pick<CurrentActor, "isAdmin" | "role"> & {
	branchId: number | null
	auditHistoryAvailable: boolean
	deliveryHistoryAvailable: boolean
}
const resultRows = <T>(value: unknown): T[] =>
	Array.isArray(value) ? value : ((value as { rows?: T[] } | null)?.rows ?? [])
const REVIEW_MESSAGE =
	"Invoice report amounts or posted credit/refund evidence need review. No report was produced. Review the affected invoice and its original journals."
const DELIVERY_LABELS: Record<ReportRow["deliveryStatus"], string> = {
	not_sent: "No recorded send",
	pending: "Send attempt pending",
	sent: "Email sent",
	failed: "Email failed",
	unknown: "Unknown (legacy)",
}
const CHANNEL_LABELS = {
	online: "Online store",
	physical: "Physical store",
	unclassified: "Unclassified",
} as const

@Injectable()
export class InvoiceReportsService {
	private readonly db = createDBClient()

	private async workspace(actorId: string, requestedBranch?: number) {
		const actor = await requireCompanyActor(actorId)
		const homeCompanyId = homeCompanyForWorkspace(actor.id, actor.companyId)
		const [home] = resultRows<WorkspaceUser>(
			await this.db.execute(sql`
			SELECT branch_id AS "branchId", ${users.isAdmin} AS "isAdmin", role,
				to_regclass('audit_logs') IS NOT NULL AS "auditHistoryAvailable",
				to_regclass('invoice_delivery_events') IS NOT NULL AS "deliveryHistoryAvailable"
			FROM users
			WHERE id=${actor.id} AND company_id=${homeCompanyId}
			AND is_suspended=false AND locked_at IS NULL AND must_change_password=false LIMIT 1
		`)
		)
		const current = workspaceUser(actor.id, home)
		if (!current) throw new ForbiddenException("The account's company assignment is unavailable.")
		await assertActionPageAccess(
			{ ...actor, ...current },
			{ routes: ["/accounting/sales-invoice"] },
			{}
		)
		const { branchId } = await resolveCompanyBranchScope(
			{ ...actor, ...current, companyId: actor.companyId },
			{ requestedBranchId: requestedBranch },
			this.db
		)
		if (branchId !== null) {
			const [branch] = resultRows<{ id: number }>(
				await this.db.execute(sql`
				SELECT id FROM branches WHERE id=${branchId} AND company_id=${actor.companyId} LIMIT 1
			`)
			)
			if (!branch)
				throw new ForbiddenException("The requested branch is unavailable in this workspace.")
		}
		const configuredCompany = process.env.ESP_OWN_BILLING_COMPANY_ID
		const ownBillingAvailable = Boolean(
			configuredCompany &&
			/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(configuredCompany) &&
			configuredCompany === actor.companyId &&
			homeCompanyId === actor.companyId &&
			!actor.isClientWorkspace &&
			actor.workspaceRole !== "viewer" &&
			home?.isAdmin === true
		)
		return {
			companyId: actor.companyId,
			branchId,
			ownBillingAvailable,
			storage: {
				auditHistory: home?.auditHistoryAvailable === true,
				emailHistory: home?.deliveryHistoryAvailable === true,
			},
		}
	}

	private row(row: RawRow): ReportRow {
		const amounts = deriveInvoiceReportAmounts(row)
		return {
			id: row.id,
			invoiceNo: row.invoiceNo,
			issueDate: row.issueDate,
			branchId: row.branchId,
			branchName: row.branchName,
			customerName: row.customerName,
			status: row.status,
			deliveryStatus: row.deliveryStatus,
			salesChannel: row.salesChannel,
			originalAmount: amounts.originalAmount,
			creditAmount: amounts.creditAmount,
			netAmount: amounts.netAmount,
			outstanding: amounts.outstandingAmount,
			tenderRefunds: amounts.tenderRefundAmount,
			includedInTotals: amounts.includedInFinancials,
		}
	}

	private async query(input: InvoiceReportInput, actorId: string, limit: number) {
		const filters = validateInvoiceReportInput(input)
		const workspace = await this.workspace(actorId, filters.branchId)
		if (filters.ownBillingOnly && !workspace.ownBillingAvailable)
			throw new ForbiddenException(
				"ESP own-billing reporting is unavailable for this company workspace."
			)
		const [report] = resultRows<QueryResult>(
			await this.db.execute(
				invoiceReportQuery(
					workspace.companyId,
					workspace.branchId,
					filters,
					limit,
					workspace.storage
				)
			)
		)
		if (!report || report.invalid) throw new ConflictException(REVIEW_MESSAGE)
		try {
			const aggregate = deriveInvoiceReportAmounts({
				includedInFinancials: true,
				originalAmount: report.totals.originalInvoiced,
				postedCreditMemoAmount: report.totals.credits,
				postedStandaloneRefundAmount: "0",
				postedTenderRefundAmount: report.totals.tenderRefunds,
				outstandingAmount: report.totals.outstanding,
			})
			const totals: Totals = {
				recordCount: reportCount(report.totals.recordCount),
				issuedCount: reportCount(report.totals.issuedCount),
				draftCount: reportCount(report.totals.draftCount),
				voidedCount: reportCount(report.totals.voidedCount),
				cancelledCount: reportCount(report.totals.cancelledCount),
				originalInvoiced: aggregate.originalAmount,
				credits: aggregate.creditAmount,
				netInvoiced: aggregate.netAmount,
				outstanding: aggregate.outstandingAmount,
				tenderRefunds: aggregate.tenderRefundAmount,
			}
			return {
				filters,
				totals,
				analytics: report.analytics,
				rows: report.rows.map(row => this.row(row)),
				ownBillingAvailable: workspace.ownBillingAvailable,
			}
		} catch {
			throw new ConflictException(REVIEW_MESSAGE)
		}
	}

	async overview(input: InvoiceReportInput, actorId: string): Promise<Overview> {
		const report = await this.query(input, actorId, INVOICE_REPORT_PREVIEW_LIMIT)
		return {
			ownBillingAvailable: report.ownBillingAvailable,
			generatedAt: new Date().toISOString(),
			totals: report.totals,
			analytics: report.analytics,
			rows: report.rows,
			rowLimit: INVOICE_REPORT_PREVIEW_LIMIT,
			truncated: report.totals.recordCount > report.rows.length,
		}
	}

	async exportCsv(
		input: InvoiceReportInput,
		actorId: string
	): Promise<V1Outputs["invoiceReports"]["exportCsv"]> {
		const report = await this.query(input, actorId, INVOICE_REPORT_EXPORT_LIMIT + 1)
		if (report.totals.recordCount > INVOICE_REPORT_EXPORT_LIMIT)
			throw new BadRequestException(
				"CSV export is limited to 10,000 invoices. Select a narrower range or additional filters."
			)
		if (report.rows.length !== report.totals.recordCount)
			throw new ConflictException(
				"The invoice export is incomplete. Reload and retry with a narrower range."
			)
		const body = invoiceReportCsv(
			[
				"Invoice number",
				"Issue date",
				"Branch",
				"Customer",
				"Status",
				"SMTP tracking state",
				"Original face amount",
				"Credits",
				"Net invoiced",
				"Outstanding",
				"Recorded tender refunds (all filtered records)",
				"Included in sales totals",
				"Sales channel",
			],
			report.rows.map(row => [
				row.invoiceNo,
				row.issueDate,
				row.branchName,
				row.customerName,
				row.status,
				DELIVERY_LABELS[row.deliveryStatus],
				row.originalAmount,
				row.creditAmount,
				row.netAmount,
				row.outstanding,
				row.tenderRefunds,
				row.includedInTotals ? "Yes" : "No",
				CHANNEL_LABELS[row.salesChannel ?? "unclassified"],
			])
		)
		return {
			fileName: `invoice-report${report.filters.ownBillingOnly ? "-own-billing" : ""}-${report.filters.from}-to-${report.filters.to}.csv`,
			mimeType: "text/csv",
			bodyBase64: Buffer.from(body, "utf8").toString("base64"),
			rowCount: report.rows.length,
		}
	}
}

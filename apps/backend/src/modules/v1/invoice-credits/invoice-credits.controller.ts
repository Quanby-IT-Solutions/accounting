import {
	BadRequestException,
	Controller,
	Get,
	Header,
	HttpException,
	Param,
	ParseIntPipe,
	SetMetadata,
	StreamableFile,
	UnauthorizedException,
	Version,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { renderCreditMemoTemplatePreview } from "../adjustment-documents/credit-memo-template-preview"
import { RefundTransactionsService } from "../refund-transactions/refund-transactions.service"
import { SalesReturnsService } from "../sales-returns/sales-returns.service"
import { InvoiceCreditsService } from "./invoice-credits.service"

/**
 * The credit and refund histories and a posted memo's PDF (CRD-1), a credit
 * memo request (CRD-2), its approval or rejection (CRD-3), its posting
 * (CRD-4), and a refund's cap and request (CRD-5) audit a page-grant or
 * read-only refusal (P15): the caller gets the same 403, and one masked
 * `audit_logs` row is written.
 * The other writes are left unmarked here. This is exactly
 * `@AuditPageDenial(...)` (`SetMetadata(AUDIT_PAGE_DENIAL, audit)`).
 */
const creditAudit: PageDenialAudit = { module: "invoice-credits", entityName: "Credit memo" }
const auditCreditRead = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditCreditRequest = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditCreditIssue = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditCreditDecision = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditCreditPost = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditRefundRequest = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditRefundDecision = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
const auditRefundPost = SetMetadata(AUDIT_PAGE_DENIAL, creditAudit)
// CRD-7: the posted memo's JSON download the mobile app calls.
const auditCreditJson = SetMetadata(AUDIT_PAGE_DENIAL, {
	module: "invoice-credits",
	entityName: "Credit memo data download",
} satisfies PageDenialAudit)
// CRD-9: the credit memo template preview the mobile app shows.
const auditCreditTemplate = SetMetadata(AUDIT_PAGE_DENIAL, {
	module: "invoice-credits",
	entityName: "Credit memo template",
} satisfies PageDenialAudit)

@Controller()
@RequireAnyPage("/accounting/sales-invoice")
export class InvoiceCreditsController {
	constructor(
		private readonly credits: SalesReturnsService,
		private readonly refunds: RefundTransactionsService,
		private readonly documents: InvoiceCreditsService
	) {}
	private async run<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation()
		} catch (error) {
			if (error instanceof HttpException && error.getStatus() < 500) {
				const status = error.getStatus()
				throw new ORPCError(
					status === 401
						? "UNAUTHORIZED"
						: status === 403
							? "FORBIDDEN"
							: status === 404
								? "NOT_FOUND"
								: status === 409
									? "CONFLICT"
									: "BAD_REQUEST",
					{ message: error.message }
				)
			}
			throw error
		}
	}

	@auditCreditRead
	@Implement(v1.invoiceCredits.listCreditMemos)
	async listCreditMemos(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.listCreditMemos).handler(async ({ input }) =>
			this.run(() => this.credits.list(input, session.user.id))
		)
	}

	@auditCreditRequest
	@Implement(v1.invoiceCredits.requestCreditMemo)
	async requestCreditMemo(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.requestCreditMemo).handler(async ({ input }) =>
			this.run(() =>
				this.credits.request({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditCreditIssue
	@Implement(v1.invoiceCredits.issueCreditMemo)
	async issueCreditMemo(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.issueCreditMemo).handler(async ({ input }) =>
			this.run(() =>
				this.credits.issue({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditCreditRead
	@Implement(v1.invoiceCredits.creditMemoSource)
	async creditMemoSource(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.creditMemoSource).handler(async ({ input }) =>
			this.run(() => this.credits.creditMemoSource(input.salesInvoiceId, session.user.id))
		)
	}

	@auditCreditDecision
	@Implement(v1.invoiceCredits.approveCreditMemo)
	async approveCreditMemo(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.approveCreditMemo).handler(async ({ input }) =>
			this.run(() =>
				this.credits.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditCreditDecision
	@Implement(v1.invoiceCredits.rejectCreditMemo)
	async rejectCreditMemo(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.rejectCreditMemo).handler(async ({ input }) =>
			this.run(() =>
				this.credits.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditCreditPost
	@Implement(v1.invoiceCredits.postCreditMemo)
	async postCreditMemo(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.postCreditMemo).handler(async ({ input }) =>
			this.run(() => this.credits.post({ ...input, postedById: session.user.id }, session.user.id))
		)
	}

	@auditCreditRead
	@Implement(v1.invoiceCredits.creditMemoPdf)
	async creditMemoPdf(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.creditMemoPdf).handler(async ({ input }) =>
			this.run(() => this.documents.creditMemoPdf(input.id, session.user.id))
		)
	}

	@auditCreditJson
	@Get("invoice-credits/:id/json")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async creditMemoJson(
		@Param("id", ParseIntPipe) id: number,
		@Session() session: UserSession | undefined
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647)
			throw new BadRequestException("Enter a valid credit memo ID.")
		const { bytes, fileName } = await this.documents.creditMemoJson(id, session.user.id)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="${fileName}"`,
		})
	}

	@Get("adjustment-documents/credit-memo-template.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@auditCreditTemplate
	async creditMemoTemplatePreview(@Session() session: UserSession | undefined) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return new StreamableFile(await renderCreditMemoTemplatePreview(session.user.id), {
			type: "application/pdf",
			disposition: 'inline; filename="credit-memo-template.pdf"',
		})
	}

	@auditCreditRead
	@Implement(v1.invoiceCredits.listRefunds)
	async listRefunds(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.listRefunds).handler(async ({ input }) =>
			this.run(() => this.refunds.list(input, session.user.id))
		)
	}

	@auditCreditRead
	@Implement(v1.invoiceCredits.refundableBalance)
	async refundableBalance(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.refundableBalance).handler(async ({ input }) =>
			this.run(() => this.refunds.refundableFor(input, session.user.id))
		)
	}

	@auditRefundRequest
	@Implement(v1.invoiceCredits.requestRefund)
	async requestRefund(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.requestRefund).handler(async ({ input }) =>
			this.run(() =>
				this.refunds.request({ ...input, requestedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditRefundDecision
	@Implement(v1.invoiceCredits.approveRefund)
	async approveRefund(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.approveRefund).handler(async ({ input }) =>
			this.run(() =>
				this.refunds.approve({ ...input, approvedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditRefundDecision
	@Implement(v1.invoiceCredits.rejectRefund)
	async rejectRefund(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.rejectRefund).handler(async ({ input }) =>
			this.run(() =>
				this.refunds.reject({ ...input, rejectedById: session.user.id }, session.user.id)
			)
		)
	}

	@auditRefundPost
	@Implement(v1.invoiceCredits.postRefund)
	async postRefund(@Session() session: UserSession) {
		return implement(v1.invoiceCredits.postRefund).handler(async ({ input }) =>
			this.run(() => this.refunds.post({ ...input, postedById: session.user.id }, session.user.id))
		)
	}
}

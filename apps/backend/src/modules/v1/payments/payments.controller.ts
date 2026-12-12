import { Controller, HttpException, NotFoundException } from "@nestjs/common"
import { oc } from "@orpc/contract"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { paymentsContract } from "@repo/contracts/payments-contract"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import {
	assertRecordBranch,
	requireCompanyBranchScope,
} from "@/common/security/company-branch-scope"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { PaymentsService } from "./payments.service"

/** The payments routes under the v1 prefix, as `v1Contract` mounts its routers. */
const v1Payments = oc.prefix("/v1").router(paymentsContract)

/**
 * COL-1: records a collection against an issued invoice (`payments.create`);
 * COL-2 lists an invoice's collections and reads one (`payments.list`, `get`),
 * on the scope approved in `docs/collections-scope.md`. Only these routes of the
 * payments contract are mounted; the others stay gated (PRD D1).
 *
 * The invoice grant (either invoice page, as for credits), accounting write
 * authority, a concrete branch workspace, and the invoice in that company and
 * branch. A page-grant or read-only refusal is audited (P15). The receiver is
 * the session user, never a body field (P02); the `Idempotency-Key` header is
 * handled by the global `IdempotencyInterceptor` (P09).
 */
@Controller()
@RequireAnyPage("/accounting/sales-invoice")
export class PaymentsController {
	constructor(private readonly payments: PaymentsService) {}

	/**
	 * COL-2: an invoice's collections, newest first, each with the balance left
	 * after it. Same guards as create; only collections on invoices in the
	 * workspace's branch are returned (receipts not tied to an invoice are not
	 * part of this scope).
	 */
	@AuditPageDenial({ module: "payments", entityName: "Collection history" })
	@Implement(v1Payments.list)
	async list(@Session() session: UserSession) {
		return implement(v1Payments.list).handler(async ({ input }) =>
			this.run(async () => {
				const scope = await this.scope(session.user.id)
				if (input?.salesInvoiceId)
					assertRecordBranch(scope, await this.payments.invoiceWorkspace(input.salesInvoiceId))
				const rows = await this.payments.list(input ?? {}, session.user.id)
				return rows.filter(row => row.salesInvoiceId !== null && row.branchId === scope.branchId)
			})
		)
	}

	/** COL-2: one collection (its receipt facts), with the same guards. */
	@AuditPageDenial({ module: "payments", entityName: "Collection receipt" })
	@Implement(v1Payments.get)
	async get(@Session() session: UserSession) {
		return implement(v1Payments.get).handler(async ({ input }) =>
			this.run(async () => {
				const scope = await this.scope(session.user.id)
				const payment = await this.payments.get(input.id, session.user.id)
				if (payment.salesInvoiceId === null)
					throw new NotFoundException("Payment record not found in this company workspace.")
				assertRecordBranch(scope, await this.payments.invoiceWorkspace(payment.salesInvoiceId))
				return payment
			})
		)
	}

	@AuditPageDenial({ module: "payments", entityName: "Collection" })
	@Implement(v1Payments.create)
	async create(@Session() session: UserSession) {
		return implement(v1Payments.create).handler(async ({ input }) =>
			this.run(async () => {
				const scope = await this.scope(session.user.id)
				assertRecordBranch(scope, await this.payments.invoiceWorkspace(input.salesInvoiceId))
				return this.payments.create({ ...input, receivedById: session.user.id }, session.user.id)
			})
		)
	}

	/** COL-1 and COL-2: write authority in a concrete branch workspace. */
	private scope(actorId: string) {
		return requireCompanyBranchScope(actorId, { write: true, requireConcrete: true })
	}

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
}

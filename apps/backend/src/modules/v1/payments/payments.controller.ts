import { Controller, HttpException } from "@nestjs/common"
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
 * COL-1: records a collection against an issued invoice (`payments.create`),
 * on the scope approved in `docs/collections-scope.md`. Only this route of the
 * payments contract is mounted; the others stay gated (COL-2, PRD D1).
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

	@AuditPageDenial({ module: "payments", entityName: "Collection" })
	@Implement(v1Payments.create)
	async create(@Session() session: UserSession) {
		return implement(v1Payments.create).handler(async ({ input }) =>
			this.run(async () => {
				const scope = await requireCompanyBranchScope(session.user.id, {
					write: true,
					requireConcrete: true,
				})
				assertRecordBranch(scope, await this.payments.invoiceWorkspace(input.salesInvoiceId))
				return this.payments.create({ ...input, receivedById: session.user.id }, session.user.id)
			})
		)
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

import { Controller, UnauthorizedException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { v1 } from "@/config/api-versions.config"

import { SystemAdminService } from "./system-admin.service"

function sessionUserId(session: UserSession | undefined) {
	if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
	return session.user.id
}

@Controller()
export class SystemAdminController {
	constructor(private readonly service: SystemAdminService) {}

	@Implement(v1.systemAdmin.overview)
	overview(@Session() session: UserSession) {
		return implement(v1.systemAdmin.overview).handler(() =>
			withHttpErrors(() => this.service.overview(sessionUserId(session)))
		)
	}

	@Implement(v1.systemAdmin.companies)
	companies(@Session() session: UserSession) {
		return implement(v1.systemAdmin.companies).handler(({ input }) =>
			withHttpErrors(() => this.service.companies(sessionUserId(session), input))
		)
	}

	@Implement(v1.systemAdmin.invoices)
	invoices(@Session() session: UserSession) {
		return implement(v1.systemAdmin.invoices).handler(({ input }) =>
			withHttpErrors(() => this.service.invoices(sessionUserId(session), input))
		)
	}

	@Implement(v1.systemAdmin.invoice)
	invoice(@Session() session: UserSession) {
		return implement(v1.systemAdmin.invoice).handler(({ input }) =>
			withHttpErrors(() => this.service.invoice(sessionUserId(session), input.id))
		)
	}

	@Implement(v1.systemAdmin.customers)
	customers(@Session() session: UserSession) {
		return implement(v1.systemAdmin.customers).handler(({ input }) =>
			withHttpErrors(() => this.service.customers(sessionUserId(session), input))
		)
	}

	@Implement(v1.systemAdmin.users)
	users(@Session() session: UserSession) {
		return implement(v1.systemAdmin.users).handler(({ input }) =>
			withHttpErrors(() => this.service.users(sessionUserId(session), input))
		)
	}

	@Implement(v1.systemAdmin.auditTrail)
	auditTrail(@Session() session: UserSession) {
		return implement(v1.systemAdmin.auditTrail).handler(({ input }) =>
			withHttpErrors(() => this.service.auditTrail(sessionUserId(session), input))
		)
	}
}

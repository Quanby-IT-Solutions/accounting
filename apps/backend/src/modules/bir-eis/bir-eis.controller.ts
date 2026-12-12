import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { BirEisService } from "./bir-eis.service"

@Controller()
@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
export class BirEisController {
	constructor(private readonly service: BirEisService) {}
	@Implement(v1.birEis.health)
	health(@Session() session: UserSession) {
		return implement(v1.birEis.health).handler(() =>
			withHttpErrors(() => this.service.health(session.user.id))
		)
	}
	@Implement(v1.birEis.list)
	list(@Session() session: UserSession) {
		return implement(v1.birEis.list).handler(({ input }) =>
			withHttpErrors(() => this.service.list(input ?? {}, session.user.id))
		)
	}
	@Implement(v1.birEis.get)
	get(@Session() session: UserSession) {
		return implement(v1.birEis.get).handler(({ input }) =>
			withHttpErrors(() => this.service.get(input.id, session.user.id))
		)
	}
	@Implement(v1.birEis.report)
	report(@Session() session: UserSession) {
		return implement(v1.birEis.report).handler(({ input }) =>
			withHttpErrors(() => this.service.report(input, session.user.id))
		)
	}
	@Implement(v1.birEis.exportReport)
	exportReport(@Session() session: UserSession) {
		return implement(v1.birEis.exportReport).handler(({ input }) =>
			withHttpErrors(() => this.service.exportReport(input, session.user.id))
		)
	}
	@Implement(v1.birEis.retry)
	retry(@Session() session: UserSession) {
		return implement(v1.birEis.retry).handler(({ input }) =>
			withHttpErrors(() => this.service.retry(input.id, session.user.id))
		)
	}
}

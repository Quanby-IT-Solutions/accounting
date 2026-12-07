// TEMPLATE: oRPC controller for accounting.
// Placeholders: {{EntityName}} Pascal, {{entityName}} camel (the v1 router key),
// {{entity-name}} kebab, {{page-route}} an existing AppRoutePath from
// packages/contracts/src/app-routes.ts (e.g. "/accounting/sales-invoice").
// Model: apps/backend/src/modules/v1/invoice-reports/invoice-reports.controller.ts
//
// - Access is a page grant (@RequireAnyPage). No permission keys, no new guards (PRD D6).
// - The actor ID comes from the session, never from input or x-workspace-* headers (P02).
// - withHttpErrors keeps NestJS exception status/messages through oRPC.
// - Idempotent writes: the global IdempotencyInterceptor handles the Idempotency-Key header (P09).
import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { {{EntityName}}Service } from "./{{entity-name}}.service"

@Controller() // no path: oRPC derives routes from the contract
@RequireAnyPage("{{page-route}}")
export class {{EntityName}}Controller {
	constructor(private readonly service: {{EntityName}}Service) {}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.{{entityName}}.list)
	list(@Session() session: UserSession) {
		return implement(v1.{{entityName}}.list).handler(({ input }) =>
			withHttpErrors(() => this.service.list(input, session.user.id))
		)
	}

	@Implement(v1.{{entityName}}.get)
	get(@Session() session: UserSession) {
		return implement(v1.{{entityName}}.get).handler(({ input }) =>
			withHttpErrors(() => this.service.get(input, session.user.id))
		)
	}
}

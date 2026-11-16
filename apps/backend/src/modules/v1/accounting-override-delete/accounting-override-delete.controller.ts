import {
	BadRequestException,
	Body,
	Controller,
	ForbiddenException,
	Get,
	Post,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { isCompanyAdministrator, requireCompanyActor } from "@/common/security/actor-policy"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { AccountingOverrideDeleteService } from "./accounting-override-delete.service"

const overridePages = [
	"/accounting/sales-invoice",
	"/accounting/accounts-payable",
	"/accounting/purchase-orders",
	"/accounting/payments",
	"/accounting/receipts",
	"/accounting/sales-book-journal",
	"/accounting/purchases-book-journal",
	"/accounting/cash-receipts-journal",
	"/accounting/cash-disbursements-journal",
	"/accounting/general-journal",
	"/accounting/general-ledger",
] as const

const target = z.object({
	kind: z.enum([
		"sales-invoice",
		"purchase-invoice",
		"purchase-order",
		"receipt",
		"payment",
		"book-entry",
		"journal-entry",
	]),
	id: z.number().int().positive().max(2_147_483_647),
})
const executeInput = target.extend({
	token: z.string().regex(/^[a-f0-9]{64}$/),
	confirmation: z.string().trim().min(1).max(1000),
	reason: z.string().trim().min(10).max(2000),
})
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
	const parsed = schema.safeParse(value)
	if (!parsed.success)
		throw new BadRequestException("Check the selected record, confirmation and deletion reason.")
	return parsed.data
}

@Controller({ path: "accounting/override-delete", version: "1" })
export class AccountingOverrideDeleteController {
	constructor(private readonly service: AccountingOverrideDeleteService) {}

	private async actor(session: UserSession) {
		if (!session?.user?.id || !session.session?.id)
			throw new UnauthorizedException("An authenticated session is required.")
		const actor = await requireCompanyActor(session.user.id)
		return { ...actor, sessionId: session.session.id }
	}

	@Get("access")
	async access(@Session() session: UserSession) {
		const actor = await this.actor(session)
		return {
			allowed: isCompanyAdministrator(actor) && actor.workspaceRole !== "viewer",
			companyId: actor.companyId,
		}
	}

	@Post("preview")
	@RequireAnyPage(...overridePages)
	async preview(@Session() session: UserSession, @Body() body: unknown) {
		const actor = await this.actor(session)
		if (!isCompanyAdministrator(actor) || actor.workspaceRole === "viewer")
			throw new ForbiddenException("Company administrator access is required for override delete.")
		return this.service.preview(parse(target.strict(), body), actor)
	}

	@Post("execute")
	@RequireAnyPage(...overridePages)
	async execute(@Session() session: UserSession, @Body() body: unknown) {
		const actor = await this.actor(session)
		if (!isCompanyAdministrator(actor) || actor.workspaceRole === "viewer")
			throw new ForbiddenException("Company administrator access is required for override delete.")
		return this.service.execute(parse(executeInput.strict(), body), actor)
	}
}

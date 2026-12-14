import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	Patch,
	Post,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { ClientWorkspacesService } from "./client-workspaces.service"
import { WorkspaceSwitchDenials } from "./workspace-switch-denials"

const identifier = z
	.string()
	.trim()
	.min(1)
	.max(200)
	.regex(/^[a-zA-Z0-9_-]+$/)
const role = z.enum(["administrator", "accountant", "viewer"])
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
	const result = schema.safeParse(value)
	if (!result.success) throw new BadRequestException("Please check the client workspace details.")
	return result.data
}
@Controller({ path: "client-workspaces", version: "1" })
export class ClientWorkspacesController {
	constructor(
		private readonly service: ClientWorkspacesService,
		private readonly denials: WorkspaceSwitchDenials = new WorkspaceSwitchDenials()
	) {}
	private caller(session: UserSession) {
		if (!session?.user?.id || !session.session?.id)
			throw new UnauthorizedException("An authenticated session is required.")
		return { userId: session.user.id, sessionId: session.session.id }
	}
	@Get()
	list(@Session() session: UserSession) {
		const caller = this.caller(session)
		return this.service.list(caller.userId, caller.sessionId)
	}
	@Post()
	create(@Session() session: UserSession, @Body() body: unknown) {
		return this.service.create(
			this.caller(session).userId,
			parse(
				z
					.object({
						legalName: z.string().trim().min(1).max(200),
						tradeName: z.string().trim().max(200).optional(),
						tin: z.string().trim().max(64).optional(),
					})
					.strict(),
				body
			)
		)
	}
	@Post("switch")
	switch(@Session() session: UserSession, @Body() body: unknown) {
		const caller = this.caller(session)
		const companyId = parse(z.object({ companyId: identifier }).strict(), body).companyId
		// A refusal is audited after the switch transaction rolls back (WSP-1).
		return this.service
			.switch(caller.userId, caller.sessionId, companyId)
			.catch(async (error: unknown) => {
				await this.denials.record(caller.userId, caller.sessionId, companyId, error)
				throw error
			})
	}
	@Get(":id/members")
	members(@Session() session: UserSession, @Param("id") id: string) {
		return this.service.members(this.caller(session).userId, parse(identifier, id))
	}
	@Post(":id/members")
	assign(@Session() session: UserSession, @Param("id") id: string, @Body() body: unknown) {
		const input = parse(z.object({ userId: identifier, role }).strict(), body)
		return this.service.assign(
			this.caller(session).userId,
			parse(identifier, id),
			input.userId,
			input.role
		)
	}
	@Delete(":id/members/:userId")
	revoke(
		@Session() session: UserSession,
		@Param("id") id: string,
		@Param("userId") userId: string
	) {
		return this.service.revoke(
			this.caller(session).userId,
			parse(identifier, id),
			parse(identifier, userId)
		)
	}
	@Patch(":id")
	setStatus(@Session() session: UserSession, @Param("id") id: string, @Body() body: unknown) {
		return this.service.setStatus(
			this.caller(session).userId,
			parse(identifier, id),
			parse(z.object({ status: z.enum(["active", "archived"]) }).strict(), body).status
		)
	}
	@Delete(":id")
	remove(@Session() session: UserSession, @Param("id") id: string, @Body() body: unknown) {
		const caller = this.caller(session)
		const input = parse(
			z.object({ confirmationName: z.string().trim().min(1).max(200) }).strict(),
			body
		)
		return this.service.remove(
			caller.userId,
			caller.sessionId,
			parse(identifier, id),
			input.confirmationName
		)
	}
}

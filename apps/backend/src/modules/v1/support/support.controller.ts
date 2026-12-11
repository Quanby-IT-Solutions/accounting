import {
	BadRequestException,
	Body,
	Controller,
	Get,
	Header,
	Param,
	Patch,
	Post,
	Put,
	Query,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { SupportService } from "./support.service"

const ticketId = z
	.string()
	.regex(/^[1-9]\d{0,18}$/)
	.refine(value => value.length < 19 || value <= "9223372036854775807")
const ticketFields = z.strictObject({
	subject: z.string().trim().min(1).max(160),
	body: z.string().trim().min(1).max(4000),
})
const contactFields = z.strictObject({
	channels: z.string().trim().max(500),
	hours: z.string().trim().max(300),
	escalation: z.string().trim().max(500),
})

function validate<S extends z.ZodType>(schema: S, input: unknown) {
	const result = schema.safeParse(input)
	if (!result.success)
		throw new BadRequestException("Check the support request fields and try again")
	return result.data
}

function sessionUserId(session?: UserSession) {
	if (!session?.user.id) throw new UnauthorizedException("Authentication required")
	return session.user.id
}

@Controller({ path: "support-tickets", version: "1" })
export class SupportController {
	constructor(private readonly service: SupportService) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	list(@Session() session: UserSession | undefined, @Query("beforeId") beforeId?: string) {
		return this.service.list(sessionUserId(session), validate(ticketId.optional(), beforeId))
	}

	@Post()
	create(@Session() session: UserSession | undefined, @Body() body: unknown) {
		return this.service.create(sessionUserId(session), validate(ticketFields, body))
	}

	@Patch(":id/resolve")
	resolve(@Session() session: UserSession | undefined, @Param("id") id: string) {
		return this.service.resolve(sessionUserId(session), validate(ticketId, id))
	}

	@Patch(":id/acknowledge")
	acknowledge(@Session() session: UserSession | undefined, @Param("id") id: string) {
		return this.service.acknowledge(sessionUserId(session), validate(ticketId, id))
	}

	@Put("contacts")
	updateContacts(@Session() session: UserSession | undefined, @Body() body: unknown) {
		return this.service.updateContacts(sessionUserId(session), validate(contactFields, body))
	}
}

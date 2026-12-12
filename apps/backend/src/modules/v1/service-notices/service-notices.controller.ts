import {
	BadRequestException,
	Body,
	Controller,
	Get,
	Header,
	Param,
	Post,
	Query,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { ServiceNoticesService } from "./service-notices.service"

const noticeId = z
	.string()
	.regex(/^[1-9]\d{0,18}$/)
	.refine(value => value.length < 19 || value <= "9223372036854775807")
const noticeFields = z.strictObject({
	requestId: z.uuid(),
	kind: z.enum(["outage", "suspension", "transition"]),
	title: z.string().trim().min(1).max(160),
	body: z.string().trim().min(1).max(4000),
})

function parse<S extends z.ZodType>(schema: S, input: unknown) {
	const result = schema.safeParse(input)
	if (!result.success)
		throw new BadRequestException("Check the service notice details and try again")
	return result.data
}

function actorId(session?: UserSession) {
	if (!session?.user.id) throw new UnauthorizedException("Authentication required")
	return session.user.id
}

@Controller({ path: "service-notices", version: "1" })
export class ServiceNoticesController {
	constructor(private readonly service: ServiceNoticesService) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	list(@Session() session: UserSession | undefined, @Query("beforeId") beforeId?: string) {
		return this.service.list(actorId(session), parse(noticeId.optional(), beforeId))
	}

	@Post()
	publish(@Session() session: UserSession | undefined, @Body() body: unknown) {
		return this.service.publish(actorId(session), parse(noticeFields, body))
	}

	@Post(":id/acknowledge")
	acknowledge(@Session() session: UserSession | undefined, @Param("id") id: string) {
		return this.service.acknowledge(actorId(session), parse(noticeId, id))
	}

	@Post(":id/withdraw")
	withdraw(@Session() session: UserSession | undefined, @Param("id") id: string) {
		return this.service.withdraw(actorId(session), parse(noticeId, id))
	}
}

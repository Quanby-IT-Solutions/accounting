import {
	BadRequestException,
	Body,
	Controller,
	Get,
	Header,
	HttpCode,
	Post,
	Query,
	Res,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"
import { z } from "zod"

import { BirMonitoringFilingService } from "./bir-monitoring-filing.service"
import { BIR_MONITORING_MAX_PAGE } from "./bir-monitoring.query"

const companyId = z
	.string()
	.min(1)
	.max(512)
	.regex(/^[^\u0000-\u0020\u007f,]+$/)
const filingQuery = z.strictObject({ companyId, id: z.uuid() })
const filingListQuery = z.strictObject({
	companyId,
	year: z
		.string()
		.regex(/^\d{4}$/)
		.transform(Number)
		.pipe(z.number().int().min(1000).max(9998)),
	page: z
		.string()
		.regex(/^[1-9]\d{0,7}$/)
		.transform(Number)
		.pipe(z.number().int().min(1).max(BIR_MONITORING_MAX_PAGE))
		.optional(),
})
const filingAcknowledgmentBody = filingQuery.extend({ sha256: z.string().regex(/^[a-f0-9]{64}$/) })

@Controller({ path: "bir-monitoring", version: "1" })
export class BirMonitoringFilingController {
	constructor(private readonly service: BirMonitoringFilingService) {}

	@Get("operational-filings")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	list(@Session() session: UserSession | undefined, @Query() query: unknown) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const input = filingListQuery.safeParse(query)
		if (!input.success) throw new BadRequestException("Select a taxpayer and a reporting year.")
		return this.service.list(session.user.id, { ...input.data, page: input.data.page ?? 1 })
	}

	@Get("operational-filing")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(
		@Session() session: UserSession | undefined,
		@Query() query: unknown,
		@Res({ passthrough: true }) response: Response
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const input = filingQuery.safeParse(query)
		if (!input.success) throw new BadRequestException("Select a shared operational report filing.")
		const { bytes, fileName, sha256 } = await this.service.download(session.user.id, input.data)
		response.setHeader("X-Document-Sha256", sha256)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="${fileName}"`,
			length: bytes.byteLength,
		})
	}

	@Post("operational-filing-acknowledgment")
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	acknowledge(@Session() session: UserSession | undefined, @Body() body: unknown) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const input = filingAcknowledgmentBody.safeParse(body)
		if (!input.success)
			throw new BadRequestException("Select a shared operational report filing and its checksum.")
		return this.service.acknowledge(session.user.id, input.data)
	}
}

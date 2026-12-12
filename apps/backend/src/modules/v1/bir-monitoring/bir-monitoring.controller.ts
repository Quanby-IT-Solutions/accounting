import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Query,
	Res,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"
import { z } from "zod"

import {
	BIR_CONTINUITY_EXERCISE_TYPES,
	BIR_MONITORING_KINDS,
	BIR_MONITORING_MAX_PAGE,
} from "./bir-monitoring.query"
import { BirMonitoringService } from "./bir-monitoring.service"

const recordsQuery = z
	.strictObject({
		companyId: z
			.string()
			.min(1)
			.max(512)
			.regex(/^[^\u0000-\u0020\u007f,]+$/),
		year: z
			.string()
			.regex(/^\d{4}$/)
			.transform(Number)
			.pipe(z.number().int().min(1000).max(9998)),
		kind: z.enum(BIR_MONITORING_KINDS),
		page: z
			.string()
			.regex(/^[1-9]\d{0,7}$/)
			.transform(Number)
			.pipe(z.number().int().min(1).max(BIR_MONITORING_MAX_PAGE))
			.optional(),
		status: z
			.string()
			.regex(/^[a-z][a-z0-9_-]{0,47}$/i)
			.optional(),
		exerciseType: z.enum(BIR_CONTINUITY_EXERCISE_TYPES).optional(),
	})
	.refine(input => !input.exerciseType || input.kind === "continuity", { path: ["exerciseType"] })

const creditMemoQuery = z.strictObject({
	companyId: recordsQuery.shape.companyId,
	adjustmentId: z
		.string()
		.regex(/^[1-9]\d{0,9}$/)
		.transform(Number)
		.pipe(z.number().int().max(2_147_483_647)),
})

const issuedInvoiceQuery = z.strictObject({
	companyId: recordsQuery.shape.companyId,
	invoiceId: creditMemoQuery.shape.adjustmentId,
	format: z.enum(["pdf", "json"]),
})

@Controller({ path: "bir-monitoring", version: "1" })
export class BirMonitoringController {
	constructor(private readonly service: BirMonitoringService) {}

	@Get("companies")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async companies(@Session() session: UserSession | undefined) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return this.service.companies(session.user.id)
	}

	@Get("records")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async records(@Session() session: UserSession | undefined, @Query() query: unknown) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const parsed = recordsQuery.safeParse(query)
		if (!parsed.success)
			throw new BadRequestException(
				"Select a taxpayer, a calendar year, and a monitoring record type."
			)
		return this.service.records(session.user.id, { ...parsed.data, page: parsed.data.page ?? 1 })
	}

	@Get("credit-memo-pdf")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async creditMemoPdf(@Session() session: UserSession | undefined, @Query() query: unknown) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const parsed = creditMemoQuery.safeParse(query)
		if (!parsed.success)
			throw new BadRequestException("Select a taxpayer and a posted credit memo.")
		const { companyId, adjustmentId } = parsed.data
		const { bytes, fileName } = await this.service.creditMemoPdf(
			session.user.id,
			companyId,
			adjustmentId
		)
		return new StreamableFile(bytes, {
			type: "application/pdf",
			disposition: `attachment; filename="${fileName}"`,
			length: bytes.byteLength,
		})
	}

	@Get("issued-invoice")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async issuedInvoice(
		@Session() session: UserSession | undefined,
		@Query() query: unknown,
		@Res({ passthrough: true }) response: Response
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const parsed = issuedInvoiceQuery.safeParse(query)
		if (!parsed.success)
			throw new BadRequestException(
				"Select a taxpayer, an original issued invoice and a file format."
			)
		const { companyId, invoiceId, format } = parsed.data
		const { bytes, fileName, digest } = await this.service.issuedInvoice(
			session.user.id,
			companyId,
			invoiceId,
			format
		)
		response.setHeader("X-Document-Sha256", digest)
		return new StreamableFile(bytes, {
			type: format === "pdf" ? "application/pdf" : "application/json; charset=utf-8",
			disposition: `attachment; filename="${fileName}"`,
			length: bytes.byteLength,
		})
	}
}

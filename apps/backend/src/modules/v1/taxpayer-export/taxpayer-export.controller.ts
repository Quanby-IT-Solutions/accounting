import {
	BadRequestException,
	Controller,
	Get,
	Header,
	HttpCode,
	Post,
	Query,
	Req,
	Res,
	SetMetadata,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"

import type { TaxpayerExportMode } from "./taxpayer-export-format"
import { TaxpayerExportService } from "./taxpayer-export.service"

async function streamExport(
	request: Request,
	response: Response,
	mode: TaxpayerExportMode,
	prepare: (signal: AbortSignal) => ReturnType<TaxpayerExportService["export"]>
) {
	const controller = new AbortController()
	const cancel = () => controller.abort()
	request.once("aborted", cancel)
	response.once("close", cancel)
	if (request.aborted || response.destroyed) cancel()
	try {
		const { bytes, digest, capturedAt } = await prepare(controller.signal)
		response.setHeader("X-Export-Sha256", digest)
		response.setHeader("X-Export-Mode", mode)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="${mode === "records" ? "taxpayer-records" : "taxpayer-export"}-${capturedAt.slice(0, 10)}.json"`,
			length: bytes.length,
		})
	} finally {
		request.off("aborted", cancel)
		response.off("close", cancel)
	}
}

/**
 * SET-17: a page-grant or read-only refusal of the company export, which
 * the mobile app calls, is audited (P15). Exactly `@AuditPageDenial(...)`
 * (`SetMetadata(AUDIT_PAGE_DENIAL, audit)`). The BIR officer export below
 * stays unmarked.
 */
const taxpayerExportAudit: PageDenialAudit = {
	module: "taxpayer-export",
	entityName: "Taxpayer data export",
}

@Controller({ path: "taxpayer-export", version: "1" })
@RequireAnyPage("/accounting/sales-invoice")
export class TaxpayerExportController {
	constructor(private readonly service: TaxpayerExportService) {}

	@Post()
	@SetMetadata(AUDIT_PAGE_DENIAL, taxpayerExportAudit)
	@HttpCode(200)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(
		@Session() session: UserSession | undefined,
		@Req() request: Request,
		@Res({ passthrough: true }) response: Response,
		@Query("mode") requestedMode?: unknown
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		if (requestedMode !== undefined && requestedMode !== "records")
			throw new BadRequestException(
				"Omit mode for the complete export, or use mode=records for records-only JSON."
			)
		const mode = requestedMode === "records" ? "records" : "complete"
		return streamExport(request, response, mode, signal =>
			this.service.export(session.user.id, signal, mode)
		)
	}
}

@Controller({ path: "bir-monitoring", version: "1" })
export class BirMonitoringExportController {
	constructor(private readonly service: TaxpayerExportService) {}

	@Get("export")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(
		@Session() session: UserSession | undefined,
		@Req() request: Request,
		@Res({ passthrough: true }) response: Response,
		@Query("companyId") companyId: unknown,
		@Query("mode") requestedMode: unknown
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		if (
			typeof companyId !== "string" ||
			!/^[^\u0000-\u0020\u007f,]{1,512}$/.test(companyId) ||
			(requestedMode !== "records" && requestedMode !== "archive")
		) {
			throw new BadRequestException("Select a taxpayer and an export format.")
		}
		const mode = requestedMode === "records" ? "records" : "complete"
		return streamExport(request, response, mode, signal =>
			this.service.exportForOfficer(session.user.id, companyId, signal, mode)
		)
	}
}

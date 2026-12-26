import {
	Controller,
	Delete,
	ForbiddenException,
	Get,
	Patch,
	Post,
	Req,
	Res,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request as ExpressRequest, Response as ExpressResponse } from "express"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { assertActionPageAccess } from "@/common/security/page-access"
import { RequireAnyPage, RequireCustomerMutationPage } from "@/common/security/require-any-page"
import { getWorkspaceActor } from "@/common/security/workspace-context"

import * as branches from "./branches"
import * as checklist from "./checklist"
import * as customers from "./customers"
import * as document_series from "./document-series"
import * as issuing_scope from "./issuing-scope"
import * as pos_terminals from "./pos-terminals"
import * as products_services from "./products-services"
import * as resolve_document_series from "./resolve-document-series"
import * as route_access from "./route-access"

function toRequest(req: ExpressRequest): Request {
	const method = req.method.toUpperCase()
	return new Request(`http://backend${req.originalUrl}`, {
		method,
		headers: { "content-type": "application/json" },
		...(!["GET", "HEAD"].includes(method) ? { body: JSON.stringify(req.body ?? {}) } : {}),
	})
}

async function sendResponse(res: ExpressResponse, result: Response) {
	res.setHeader("Cache-Control", "private, no-store")
	result.headers.forEach((value, key) => res.setHeader(key, value))
	return res.status(result.status).send(await result.text())
}

/** Database-backed web APIs use the backend connection and authenticated company context. */
@Controller({ path: "workspace-data", version: "1" })
export class WorkspaceDataController {
	@Get("route-access")
	async routeAccess(@Session() session: UserSession, @Res() res: ExpressResponse) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await route_access.GET(session))
	}

	@Get("checklist")
	async checklist_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await checklist.GET(session))
	}

	@Get("document-series")
	async document_series_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await document_series.GET(session))
	}

	@Post("document-series")
	@RequireAnyPage(
		"/accounting/receipt-template",
		"/accounting/sales-invoice",
		"/accounting/sales-invoice-official-receipt"
	)
	async document_series_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await document_series.POST(session, request))
	}

	@Patch("document-series")
	@RequireAnyPage(
		"/accounting/receipt-template",
		"/accounting/sales-invoice",
		"/accounting/sales-invoice-official-receipt"
	)
	// SET-13: the mobile invoice footer saves through here; refusals are audited.
	@AuditPageDenial({ module: "receipt-template", entityName: "Invoice footer" })
	async document_series_PATCH(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await document_series.PATCH(session, request))
	}

	@Delete("document-series")
	@RequireAnyPage("/accounting/receipt-template")
	async document_series_DELETE(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await document_series.DELETE(session, request))
	}

	@Get("resolve-document-series")
	async resolve_document_series_GET(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await resolve_document_series.GET(session, request))
	}

	@Get("issuing-scope")
	async issuing_scope_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await issuing_scope.GET(session))
	}

	@Get("branches")
	async branches_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await branches.GET(session))
	}

	@Post("branches")
	@RequireAnyPage("/accounting/company-profile")
	async branches_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await branches.POST(session, request))
	}

	@Get("pos-terminals")
	async pos_terminals_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await pos_terminals.GET(session))
	}

	@Post("pos-terminals")
	@RequireAnyPage("/accounting/pos-terminals")
	// SET-6 (G08): a refused save answers the same 403 and is audited once.
	@AuditPageDenial({ module: "setup", entityName: "POS terminal" })
	async pos_terminals_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await pos_terminals.POST(session, request))
	}

	@Get("products-services")
	async products_services_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const actor = getWorkspaceActor(session.user.id)
		let includeRbeTaxRegime = false
		if (actor) {
			try {
				await assertActionPageAccess(
					actor,
					{ routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] },
					{}
				)
				includeRbeTaxRegime = true
			} catch (error) {
				if (!(error instanceof ForbiddenException)) throw error
			}
		}
		return sendResponse(res, await products_services.GET(session, includeRbeTaxRegime))
	}

	@Post("products-services")
	@RequireAnyPage("/accounting/products-services")
	// SET-8 (G08): a refused save answers the same 403 and is audited once.
	@AuditPageDenial({ module: "setup", entityName: "Product/Service" })
	async products_services_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await products_services.POST(session, request))
	}

	@Get("customers")
	async customers_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await customers.GET(session))
	}

	@Post("customers")
	@RequireCustomerMutationPage()
	// SET-7 (G08): a refused save answers the same 403 and is audited once.
	@AuditPageDenial({ module: "setup", entityName: "Customer" })
	async customers_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await customers.POST(session, request))
	}
}

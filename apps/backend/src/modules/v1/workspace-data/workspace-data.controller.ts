import {
	Controller,
	Delete,
	Get,
	Param,
	Patch,
	Post,
	Req,
	Res,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request as ExpressRequest, Response as ExpressResponse } from "express"

import { RequireAnyPage, RequireCustomerMutationPage } from "@/common/security/require-any-page"

import * as branches from "./branches"
import * as checklist from "./checklist"
import * as customers from "./customers"
import * as dashboard from "./dashboard"
import * as document_series from "./document-series"
import * as financial_statement from "./financial-statement"
import * as inventory_listing from "./inventory-listing"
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
		"/accounting/sales-invoice-official-receipt",
		"/accounting/adjustment-series"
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
		"/accounting/sales-invoice-official-receipt",
		"/accounting/adjustment-series"
	)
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

	@Get("dashboard")
	async dashboard_GET(
		@Session() session: UserSession,
		@Req() _req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await dashboard.GET(session))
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
		return sendResponse(res, await products_services.GET(session))
	}

	@Get("products-services/inventory-listing")
	async inventory_listing_GET(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await inventory_listing.GET(session, toRequest(req)))
	}

	@Post("products-services/inventory-counts")
	@RequireAnyPage("/accounting/inventory-listing", "/accounting/products-services")
	async inventory_counts_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return sendResponse(res, await inventory_listing.POST_COUNT(session, toRequest(req)))
	}

	@Post("products-services")
	@RequireAnyPage("/accounting/products-services")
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
	async customers_POST(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(res, await customers.POST(session, request))
	}

	@Get("financial-statement/:id")
	async financial_statement_GET(
		@Session() session: UserSession,
		@Req() req: ExpressRequest,
		@Res() res: ExpressResponse,
		@Param("id") id: string
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const request = toRequest(req)
		return sendResponse(
			res,
			await financial_statement.GET(session, request, { params: Promise.resolve({ id }) })
		)
	}
}

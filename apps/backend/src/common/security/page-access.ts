import { ForbiddenException } from "@nestjs/common"
import { eq } from "drizzle-orm"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
	isRouteAllowedByUser,
	USER_MANAGEMENT_ROUTE,
	type AppRoutePath,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { userPageAccess } from "@repo/db/schema"

import { isPlatformAdministrator, type CurrentActor } from "./actor-policy"
import {
	OCR_INVOICE_DOCUMENT_TYPE,
	OCR_INVOICE_PAGES,
	ocrDocumentTypeOf,
} from "./ocr-document-page"
import type { PageAccessRequirement } from "./require-any-page"

const SETUP_PAGES: Record<string, AppRoutePath> = {
	company: "/accounting/company-profile",
	tax: "/accounting/tax-configuration",
	template: "/accounting/receipt-template",
}

function object(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {}
}

export function requiredActionPages(
	requirement: PageAccessRequirement,
	request: { body?: unknown; params?: unknown; query?: unknown }
): readonly AppRoutePath[] {
	if ("routes" in requirement) return requirement.routes
	if ("userAdministration" in requirement) return [USER_MANAGEMENT_ROUTE]
	if ("ocrDocument" in requirement)
		return requirementApplies(requirement, request) ? OCR_INVOICE_PAGES : []
	if ("customerMutation" in requirement)
		return object(request.body).mode === "create"
			? [
					"/accounting/customers",
					"/accounting/sales-invoice",
					"/accounting/sales-invoice-official-receipt",
				]
			: ["/accounting/customers"]
	const key = object(request[requirement.source])[requirement.setupField]
	const page =
		typeof key === "string" && Object.hasOwn(SETUP_PAGES, key) ? SETUP_PAGES[key] : undefined
	return page ? [page] : []
}

/**
 * Whether [requirement] applies to this request at all. Only an OCR scan of
 * a sales invoice needs a page (INV-12); a scan of another document type
 * keeps its earlier rules: no page check and no denial audit.
 */
export function requirementApplies(
	requirement: PageAccessRequirement,
	request: { body?: unknown; params?: unknown; query?: unknown }
): boolean {
	return !("ocrDocument" in requirement) || ocrDocumentTypeOf(request) === OCR_INVOICE_DOCUMENT_TYPE
}

export async function assertActionPageAccess(
	actor: CurrentActor,
	requirement: PageAccessRequirement,
	request: { body?: unknown; params?: unknown; query?: unknown }
) {
	if (actor.isClientWorkspace) {
		const required = requiredActionPages(requirement, request)
		const routes: readonly string[] =
			actor.workspaceRole === "administrator"
				? COMPANY_ADMIN_APP_ROUTE_PATHS
				: actor.workspaceRole === "accountant"
					? ACCOUNTANT_APP_ROUTE_PATHS
					: CORE_APP_ROUTE_PATHS
		if (!required.length || !required.some(route => routes.includes(route)))
			throw new ForbiddenException("This action's workspace page is not enabled for your account")
		return
	}
	// These are verified actor flags, not role labels or caller-supplied hints.
	// Existing services still enforce company ownership and setup administration.
	if (isPlatformAdministrator(actor.id)) return
	const required = requiredActionPages(requirement, request)
	if (!required.length) throw new ForbiddenException("This action is not enabled for your account")
	if (
		actor.isAdmin === true &&
		required.some(route => COMPANY_ADMIN_APP_ROUTE_PATHS.includes(route))
	)
		return
	const rows = await createDBClient()
		.select({ routePath: userPageAccess.routePath })
		.from(userPageAccess)
		.where(eq(userPageAccess.userId, actor.id))
	const grantable: readonly string[] =
		actor.role === "accountant" ? ACCOUNTANT_APP_ROUTE_PATHS : CORE_APP_ROUTE_PATHS
	const grants = rows.map(row => row.routePath).filter(route => grantable.includes(route))
	if (!required.some(route => isRouteAllowedByUser(route, grants)))
		throw new ForbiddenException("This action's workspace page is not enabled for your account")
}

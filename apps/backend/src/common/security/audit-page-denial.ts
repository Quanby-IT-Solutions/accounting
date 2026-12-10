import { Logger, SetMetadata } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"

import type { CurrentActor } from "./actor-policy"
import type { PageAccessRequirement } from "./require-any-page"

export const AUDIT_PAGE_DENIAL = "company:audit-page-denial"

export type PageDenialAudit = {
	/** The audit row's module, e.g. `invoice-reports`. */
	module: string
	/** The audit row's entity name, e.g. `Invoice report`. */
	entityName: string
}

/**
 * Opt-in (DSH-1, P15): when the page grant refuses this endpoint, the refusal
 * is written to `audit_logs`. The caller still gets the same 403; endpoints
 * without the marker are unchanged.
 */
export const AuditPageDenial = (audit: PageDenialAudit) => SetMetadata(AUDIT_PAGE_DENIAL, audit)

const logger = new Logger("PageDenialAudit")

type DeniedRequest = {
	method?: string
	path?: string
	url?: string
	body?: unknown
	params?: unknown
}

/**
 * Appends one masked audit row for a page-grant refusal, in the company the
 * actor was working in. Never throws: a failure to audit is logged and the
 * 403 stands.
 */
export async function recordPageDenial(
	actor: CurrentActor,
	requirement: PageAccessRequirement,
	request: DeniedRequest,
	audit: PageDenialAudit
) {
	try {
		// Loaded here, not at the top: page-access pulls in the contract
		// package, and controllers that only carry the marker (and their
		// specs) must not.
		const { requiredActionPages } = await import("./page-access")
		const method = String(request.method ?? "GET").toUpperCase()
		const path = String(request.path ?? request.url ?? "").split("?")[0] ?? ""
		await recordWorkspaceAudit(createDBClient(), {
			companyId: actor.companyId ?? null,
			branchId: actor.workspaceBranchId ?? null,
			userId: actor.id,
			userName: actor.name ?? null,
			actorRole: actor.workspaceRole ?? actor.role ?? null,
			action: method === "GET" || method === "HEAD" ? "read" : "update",
			module: audit.module,
			entityName: audit.entityName,
			activity: `Denied ${audit.entityName.toLowerCase()} (page grant)`,
			newValues: {
				outcome: "denied",
				status: 403,
				method,
				path,
				requiredPages: [...requiredActionPages(requirement, request)],
			},
		})
	} catch {
		logger.error(`Could not audit a denied ${audit.module} request`)
	}
}

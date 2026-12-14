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

/**
 * Why a marked endpoint refused (WSP-3). A page-grant refusal keeps the DSH-1
 * row exactly; the others add `reason` to it.
 */
export type PageDenialReason =
	| "page_grant"
	| "read_only_workspace"
	| "read_only_company_access"
	| "administrator_required"
	// OFF-2: an offline draft synced into another company workspace.
	| "other_workspace"
	// ACC-5B: an account deletion request whose email or password did not match.
	| "credentials_mismatch"

const REASON_LABEL: Record<PageDenialReason, string> = {
	page_grant: "page grant",
	read_only_workspace: "read-only workspace",
	read_only_company_access: "read-only company access",
	administrator_required: "administrator required",
	other_workspace: "another company workspace",
	credentials_mismatch: "email or password did not match",
}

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
	audit: PageDenialAudit,
	reason: PageDenialReason = "page_grant"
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
			activity: `Denied ${audit.entityName.toLowerCase()} (${REASON_LABEL[reason]})`,
			newValues: {
				outcome: "denied",
				status: 403,
				method,
				path,
				requiredPages: [...requiredActionPages(requirement, request)],
				...(reason === "page_grant" ? {} : { reason }),
			},
		})
	} catch {
		logger.error(`Could not audit a denied ${audit.module} request`)
	}
}

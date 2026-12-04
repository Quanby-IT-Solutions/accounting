import { ForbiddenException, NotFoundException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"

import {
	canWriteCompanyAccounting,
	isPlatformAdministrator,
	requireCompanyActor,
	type CurrentActor,
} from "./actor-policy"

export type CompanyBranchScope = {
	actor: CurrentActor & { companyId: string }
	companyId: string
	/** Null is company-wide; it is never an implicit staff permission. */
	branchId: number | null
}
export type CompanyBranchScopeOptions = {
	write?: boolean
	requestedBranchId?: number | null
	requireConcrete?: boolean
}
const positive = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647

export function parseWorkspaceBranchHeader(value: unknown): number | null | undefined {
	if (value === undefined) return undefined
	if (value === "all") return null
	if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value) || !positive(Number(value)))
		throw new ForbiddenException("Select a valid branch workspace and reload before continuing.")
	return Number(value)
}

/** Input/header branch values select only from authority already granted by the fresh home actor. */
export async function resolveCompanyBranchScope(
	actor: CurrentActor & { companyId: string },
	options: CompanyBranchScopeOptions = {},
	db: Pick<DBClient, "execute"> = createDBClient()
): Promise<CompanyBranchScope> {
	if (
		!actor.companyId ||
		(actor.homeCompanyId &&
			actor.homeCompanyId !== actor.companyId &&
			!isPlatformAdministrator(actor.id) &&
			!(
				actor.isFirmAdmin &&
				actor.isClientWorkspace &&
				actor.isAdmin &&
				actor.workspaceRole === "administrator"
			))
	)
		throw new ForbiddenException("Return to your own company workspace before continuing.")
	if (options.write && (!canWriteCompanyAccounting(actor) || actor.workspaceRole === "viewer"))
		throw new ForbiddenException("Accounting write access is required.")
	const selected = actor.workspaceBranchId
	let branchId: number | null
	if (actor.isAdmin === true || (actor.isClientWorkspace && isPlatformAdministrator(actor.id))) {
		if (selected !== undefined && selected !== null && !positive(selected))
			throw new ForbiddenException("The selected branch workspace is unavailable.")
		branchId = selected ?? null
	} else {
		if (!positive(actor.branchId))
			throw new ForbiddenException(
				"An active branch assignment is required. Ask your company administrator to assign your branch."
			)
		if (selected !== undefined && selected !== actor.branchId)
			throw new ForbiddenException("This account is limited to its assigned branch.")
		branchId = actor.branchId
	}
	if (options.requestedBranchId !== undefined && options.requestedBranchId !== null) {
		if (!positive(options.requestedBranchId))
			throw new ForbiddenException("Select a valid branch in this company.")
		if (branchId !== null && branchId !== options.requestedBranchId)
			throw new ForbiddenException(
				"The requested branch does not match the active branch workspace."
			)
		branchId = options.requestedBranchId
	}
	if (options.requireConcrete && branchId === null)
		throw new ForbiddenException("Select an issuing branch before creating an invoice.")
	if (branchId !== null) {
		const result = await db.execute(
			sql`SELECT id FROM branches WHERE id=${branchId} AND company_id=${actor.companyId} AND is_active=true AND status='active' LIMIT 1`
		)
		const rows = Array.isArray(result) ? result : result.rows
		if (!rows.some(row => row.id === branchId))
			throw new ForbiddenException("The selected branch is not active in this company workspace.")
	}
	return { actor, companyId: actor.companyId, branchId }
}

export async function requireCompanyBranchScope(
	actorId: string | undefined,
	options: CompanyBranchScopeOptions = {},
	db?: Pick<DBClient, "execute">
) {
	return resolveCompanyBranchScope(await requireCompanyActor(actorId), options, db)
}

/** Use before hydrating, exporting, sharing or mutating a selected record. */
export function assertRecordBranch(
	scope: Pick<CompanyBranchScope, "companyId" | "branchId">,
	record: { companyId: string; branchId?: number | null }
) {
	if (
		record.companyId !== scope.companyId ||
		(scope.branchId !== null && record.branchId !== scope.branchId)
	)
		throw new NotFoundException("Invoice not found in this company and branch workspace.")
}

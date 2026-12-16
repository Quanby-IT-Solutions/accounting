import { sql } from "drizzle-orm"

import {
	fiveDigitBranchCode,
	HEAD_OFFICE_SERIES_CODE,
	seriesBranchCode,
} from "@repo/contracts/bir-functional"
import type { DBClient } from "@repo/db/client"
import { schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { canWriteCompanyAccounting, type CurrentActor } from "@/common/security/actor-policy"

type CompanyRegistration = { address: string; suffix: string; rdo: string }
type SavedHeadOffice = CompanyRegistration & { id: number }

function rowsOf<T>(result: unknown): T[] {
	return (Array.isArray(result) ? result : ((result as { rows?: T[] }).rows ?? [])) as T[]
}

/**
 * Every company has its main branch: the place registered in its Company
 * Profile, which issues on the company's own invoice series. This creates it
 * when it is missing and, when `previous` is given, lets it follow a Company
 * Profile change. Details that were edited on the branch itself are kept.
 *
 * Runs in the caller's transaction. Off together with branch approval.
 */
export async function ensureHeadOffice(
	tx: DBClient,
	companyId: string,
	actorId: string,
	previous?: Record<string, unknown> | null
) {
	if (process.env.BRANCH_APPROVAL_REQUIRED === "false") return
	if (!(await schemaCapability(tx)).branchSeries) return
	await tx.execute(
		sql`SELECT pg_advisory_xact_lock(hashtextextended(${`head-office:${companyId}`}, 0))`
	)
	const [company] = rowsOf<CompanyRegistration>(
		await tx.execute(sql`
			SELECT btrim(business_address) AS address, branch_code AS suffix, rdo_code AS rdo
			FROM companies WHERE id = ${companyId}
		`)
	)
	// The main branch prints this address, so it waits for the Company Profile.
	if (!company?.address) return
	const suffix = /^\d{5}$/.test(company.suffix) ? company.suffix : "00000"
	const branches = rowsOf<SavedHeadOffice & { code: string; isHeadOffice: boolean }>(
		await tx.execute(sql`
			SELECT id, COALESCE(NULLIF(series_code, ''), code) AS code, btrim(address) AS address,
				rdo_code AS rdo, COALESCE(tin_branch_suffix, '') AS suffix,
				is_head_office AS "isHeadOffice"
			FROM branches WHERE company_id = ${companyId} ORDER BY is_head_office DESC, id
		`)
	)
	const saved = branches.find(
		branch => branch.isHeadOffice || seriesBranchCode(branch.code) === HEAD_OFFICE_SERIES_CODE
	)
	if (!saved) {
		// An older branch without a readable code may already be the main one.
		if (branches.some(branch => !seriesBranchCode(branch.code))) return
		const name = suffix === "00000" ? "Head Office" : "Main Branch"
		const [created] = rowsOf<{ id: number }>(
			await tx.execute(sql`
				INSERT INTO branches (
					company_id, code, name, address, rdo_code, permit_to_use_no,
					is_head_office, is_active, status, series_code, tin_branch_suffix, created_at, updated_at
				)
				VALUES (
					${companyId}, ${fiveDigitBranchCode(HEAD_OFFICE_SERIES_CODE)}, ${name},
					${company.address}, ${company.rdo}, '', true, true, 'active'::branch_status,
					${HEAD_OFFICE_SERIES_CODE}, ${suffix}, now(), now()
				)
				ON CONFLICT DO NOTHING
				RETURNING id
			`)
		)
		if (created)
			await recordWorkspaceAudit(tx, {
				companyId,
				branchId: created.id,
				userId: actorId,
				action: "create",
				module: "invoice-series",
				entityName: "branches",
				entityId: String(created.id),
				activity: "Created the main branch from the Company Profile",
				newValues: { name, address: company.address, tinBranchSuffix: suffix, rdo: company.rdo },
			})
		return
	}
	if (!previous) return
	const follow = (current: string, before: unknown, after: string) =>
		current === String(before ?? "").trim() ? after : current
	const next = {
		address: follow(saved.address, previous.business_address, company.address),
		suffix: follow(saved.suffix, previous.branch_code, suffix),
		rdo: follow(saved.rdo, previous.rdo_code, company.rdo),
	}
	if (next.address === saved.address && next.suffix === saved.suffix && next.rdo === saved.rdo)
		return
	await tx.execute(sql`
		UPDATE branches SET address = ${next.address}, tin_branch_suffix = ${next.suffix},
			rdo_code = ${next.rdo}, updated_at = now()
		WHERE id = ${saved.id} AND company_id = ${companyId}
	`)
	await recordWorkspaceAudit(tx, {
		companyId,
		branchId: saved.id,
		userId: actorId,
		action: "update",
		module: "invoice-series",
		entityName: "branches",
		entityId: String(saved.id),
		activity: "Updated the main branch from the Company Profile",
		oldValues: { address: saved.address, tinBranchSuffix: saved.suffix, rdo: saved.rdo },
		newValues: { address: next.address, tinBranchSuffix: next.suffix, rdo: next.rdo },
	})
}

/** Opening a workspace creates it only for an administrator who may write there. */
export async function ensureHeadOfficeFor(
	db: DBClient,
	actor: CurrentActor & { companyId: string }
) {
	if (!actor.isAdmin || actor.workspaceRole === "viewer" || !canWriteCompanyAccounting(actor))
		return false
	await db.transaction(tx => ensureHeadOffice(tx as DBClient, actor.companyId, actor.id))
	return true
}

import { ConflictException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { HEAD_OFFICE_SERIES_CODE, seriesBranchCode } from "@repo/contracts/bir-functional"
import {
	BRANCH_REQUESTS_COLLECTION,
	BranchDirectoryRequestSchema,
} from "@repo/contracts/branch-requests"
import { createDBClient, type DBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"

export const BRANCH_APPROVAL_MESSAGE =
	"A new branch, or a change to a branch's registration, needs approval first. Send a branch request from Branch & Numbering."

/** On unless an operator turns it off. */
export function branchApprovalRequired() {
	return process.env.BRANCH_APPROVAL_REQUIRED !== "false"
}

type DirectBranchSave = {
	id?: number
	code: string
	name: string
	address: string
	tinBranchSuffix?: string
	rdoCode?: string
	isHeadOffice?: boolean
	active?: boolean
}

type SavedBranch = {
	code: string | null
	name: string
	address: string
	rdoCode: string
	tinBranchSuffix: string | null
	isHeadOffice: boolean
	active: boolean
}

const suffix = (value: string | null | undefined) => (value?.trim() || "").padStart(5, "0")

/**
 * Keeps the direct branch saves from skipping approval. The head office was
 * already checked with the company's application, so it can still be saved. Any
 * other branch may only be saved without touching its registration.
 */
export async function assertDirectBranchSaveAllowed(
	actorId: string,
	input: DirectBranchSave,
	db: Pick<DBClient, "execute"> = createDBClient()
) {
	if (!branchApprovalRequired()) return
	const code = seriesBranchCode(input.code)
	// An invalid code keeps the save's own message.
	if (!code) return
	if (!input.id) {
		if (code === HEAD_OFFICE_SERIES_CODE) return
		throw new ConflictException(BRANCH_APPROVAL_MESSAGE)
	}
	const { companyId } = await requireCompanyActor(actorId)
	const result = await db.execute(sql`
		SELECT COALESCE(to_jsonb(branch)->>'series_code', code) AS code, name, address,
			rdo_code AS "rdoCode", to_jsonb(branch)->>'tin_branch_suffix' AS "tinBranchSuffix",
			is_head_office AS "isHeadOffice", (is_active AND status = 'active') AS active
		FROM branches AS branch WHERE id = ${input.id} AND company_id = ${companyId}
	`)
	const [saved] = (Array.isArray(result) ? result : result.rows) as SavedBranch[]
	// The save itself answers a branch that is not in this company.
	if (!saved) return
	const savedCode = seriesBranchCode(saved.code)
	if (code === HEAD_OFFICE_SERIES_CODE && savedCode === HEAD_OFFICE_SERIES_CODE) return
	const unchanged =
		code === savedCode &&
		input.name.trim() === saved.name.trim() &&
		input.address.trim() === saved.address.trim() &&
		(input.tinBranchSuffix === undefined ||
			suffix(input.tinBranchSuffix) === suffix(saved.tinBranchSuffix ?? savedCode)) &&
		(input.rdoCode === undefined || input.rdoCode.trim() === saved.rdoCode.trim()) &&
		(input.isHeadOffice === undefined || input.isHeadOffice === saved.isHeadOffice) &&
		(!input.active || saved.active)
	if (!unchanged) throw new ConflictException(BRANCH_APPROVAL_MESSAGE)
}

/** The company's open requests, listed with its branches. */
export async function openBranchRequests(
	actorId: string,
	db: Pick<DBClient, "execute"> = createDBClient()
) {
	const { companyId } = await requireCompanyActor(actorId)
	const result = await db.execute(sql`
		SELECT collection_key AS id, payload->>'type' AS type, payload->>'status' AS status,
			payload->'branchId' AS "branchId", payload->'details' AS details
		FROM gam_page_collections
		WHERE module_key = ${BRANCH_REQUESTS_COLLECTION} AND payload->>'companyId' = ${companyId}
			AND payload->>'status' IN ('submitted', 'changes_requested')
		ORDER BY payload->'details'->>'code', collection_key
	`)
	return (Array.isArray(result) ? result : result.rows).map(row =>
		BranchDirectoryRequestSchema.parse(row)
	)
}

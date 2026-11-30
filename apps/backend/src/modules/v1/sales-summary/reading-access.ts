import { ForbiddenException } from "@nestjs/common"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { branches, posTerminals } from "@repo/db/schema"

import {
	canWriteCompanyAccounting,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"

/** Workspace readers may view their own company. Generating a reading is a write. */
export async function requireReadingActor(
	actorId: string | null | undefined,
	mode: "read" | "write"
) {
	const actor = await requireCompanyActor(actorId)
	if (mode === "write" && (actor.workspaceRole === "viewer" || !canWriteCompanyAccounting(actor))) {
		throw new ForbiddenException("Company accounting access is required to generate this reading")
	}
	return actor
}

export async function assertTerminalInCompany(
	actor: CurrentActor,
	terminalId: number | null | undefined
) {
	if (!terminalId) throw new ForbiddenException("Company access denied")
	const [row] = await createDBClient()
		.select({ companyId: branches.companyId })
		.from(posTerminals)
		.innerJoin(branches, eq(posTerminals.branchId, branches.id))
		.where(eq(posTerminals.id, terminalId))
		.limit(1)
	if (row?.companyId !== actor.companyId) throw new ForbiddenException("Company access denied")
}

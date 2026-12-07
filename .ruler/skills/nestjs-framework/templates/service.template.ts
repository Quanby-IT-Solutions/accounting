// TEMPLATE: service over EXISTING tables for accounting.
// Placeholders: {{EntityName}} Pascal, {{entityName}} camel, {{table}} an existing
// table export from @repo/db/schema with a companyId column (e.g. customers).
// Model: apps/backend/src/modules/v1/invoice-reports/invoice-reports.service.ts
//
// - Never add a table, column, index or migration (project-rules.md section 1).
// - Scope every query by the resolved actor's company (and branch where it applies).
// - Money stays a decimal string (P05); business dates use
//   @/common/dates/philippine-business-date (P06).
// - Throw NestJS exceptions; the controller wraps calls in withHttpErrors.
import { Injectable, NotFoundException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { {{table}} } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ListInput = V1Inputs["{{entityName}}"]["list"]
type GetInput = V1Inputs["{{entityName}}"]["get"]
type Item = V1Outputs["{{entityName}}"]["get"]

@Injectable()
export class {{EntityName}}Service {
	private readonly db = createDBClient()

	async list(_input: ListInput, actorId: string): Promise<Item[]> {
		const actor = await requireCompanyActor(actorId)
		const rows = await this.db
			.select()
			.from({{table}})
			.where(eq({{table}}.companyId, actor.companyId))
		return rows.map(toItem)
	}

	// Scope IN the where clause: filter, don't fetch-then-check. 0 rows is 404
	// whether the record is missing or belongs to another company.
	async get(input: GetInput, actorId: string): Promise<Item> {
		const actor = await requireCompanyActor(actorId)
		const [row] = await this.db
			.select()
			.from({{table}})
			.where(and(eq({{table}}.id, input.id), eq({{table}}.companyId, actor.companyId)))
			.limit(1)
		if (!row) throw new NotFoundException("The record is unavailable in this workspace.")
		return toItem(row)
	}
}

function toItem(row: typeof {{table}}.$inferSelect): Item {
	// Map columns to the contract's output schema here (decimal strings stay strings).
	return row as unknown as Item
}

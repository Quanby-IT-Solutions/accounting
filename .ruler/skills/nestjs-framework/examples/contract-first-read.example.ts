/**
 * EXAMPLE: a contract-first, page-granted, workspace-scoped read endpoint in accounting
 * (oRPC + Drizzle over the existing schema + Better Auth).
 *
 * Shaped like apps/backend/src/modules/v1/invoice-reports/. Flow:
 * Zod schema -> oRPC contract -> service over an EXISTING table -> @Implement controller.
 * No schema change, no permission key, no new guard. See orpc-contracts, drizzle-postgres.
 */
import { Controller, Header, Injectable, NotFoundException } from "@nestjs/common"
import { oc } from "@orpc/contract"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { and, eq, ilike } from "drizzle-orm"
import { z } from "zod"

import { createDBClient } from "@repo/db/client"
import { customers } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

// ── Contract (packages/contracts/src/modules/v1/customer-lookup/) ──────────
// customer-lookup.schema.ts
export const CustomerLookupInputSchema = z
	.object({ search: z.string().trim().min(1).max(100) })
	.strict()
export const CustomerLookupRowSchema = z.object({
	id: z.number().int().positive(),
	customerNo: z.string(),
	name: z.string(),
	creditLimit: z.string(), // numeric column: a decimal string, never a number (P05)
})
// customer-lookup.contract.ts, registered in v1.contract.ts as `customerLookup`
export const customerLookupContract = {
	search: oc
		.route({ method: "GET", path: "/customer-lookup", tags: ["Customer lookup"] })
		.input(CustomerLookupInputSchema)
		.output(z.array(CustomerLookupRowSchema)),
} as const

// Types are inferred FROM the contract — never hand-written.
type SearchInput = V1Inputs["customerLookup"]["search"]
type SearchOutput = V1Outputs["customerLookup"]["search"]

// ── Service: existing table, scoped by the resolved actor ─────────────────
@Injectable()
export class CustomerLookupService {
	private readonly db = createDBClient()

	async search(input: SearchInput, actorId: string): Promise<SearchOutput> {
		// The actor comes from the session; x-workspace-* headers only bind context (P02).
		const actor = await requireCompanyActor(actorId)
		const rows = await this.db
			.select({
				id: customers.id,
				customerNo: customers.customerNo,
				name: customers.name,
				creditLimit: customers.creditLimit,
			})
			.from(customers)
			// Company scope IN the where clause, not fetch-then-check.
			.where(
				and(
					eq(customers.companyId, actor.companyId),
					eq(customers.isActive, true),
					ilike(customers.name, `%${input.search}%`)
				)
			)
			.limit(20)
		if (!rows.length) throw new NotFoundException("No matching customer in this workspace.")
		return rows
	}
}

// ── Controller: @Implement + implement().handler(), page grant ─────────────
@Controller()
@RequireAnyPage("/accounting/sales-invoice", "/accounting/customers")
export class CustomerLookupController {
	constructor(private readonly service: CustomerLookupService) {}

	@Header("Cache-Control", "private, no-store")
	@Implement(v1.customerLookup.search)
	search(@Session() session: UserSession) {
		return implement(v1.customerLookup.search).handler(({ input }) =>
			// withHttpErrors keeps the 404/403 status and public message through oRPC.
			withHttpErrors(() => this.service.search(input, session.user.id))
		)
	}
}

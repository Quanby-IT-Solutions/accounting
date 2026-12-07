// TEMPLATE: Zod schema + oRPC contract for accounting.
// Lives in packages/contracts/src/modules/v1/{{entity-name}}/.
// Placeholders: {{EntityName}} Pascal, {{entityName}} camel, {{endpoint-path}} route path.
// Model: packages/contracts/src/modules/v1/invoice-reports/*
// See the orpc-contracts skill for the full schema -> contract -> router flow.
//
// - Money fields are decimal strings (P05); never z.number() for amounts.
// - Do not change an existing schema's shape; older clients and the other app depend on it.
//
// ── {{entity-name}}.schema.ts (NO @orpc import) ─────────────────────────────
import { z } from "zod"

const money = z.string().regex(/^\d+\.\d{2}$/)

export const {{EntityName}}Schema = z.object({
	id: z.number().int().positive(),
	// add domain fields here, always bounded:
	name: z.string().min(1, "Required").max(255, "Too long"),
	amount: money,
	createdAt: z.string(),
})

export const {{EntityName}}ListInputSchema = z
	.object({ search: z.string().trim().max(100).optional() })
	.strict()
export const {{EntityName}}IdSchema = z.object({ id: z.coerce.number().int().positive() })

export type {{EntityName}} = z.infer<typeof {{EntityName}}Schema>

// ── {{entity-name}}.contract.ts (imports schema via .js) ────────────────────
import { oc } from "@orpc/contract"
// import { {{EntityName}}IdSchema, {{EntityName}}ListInputSchema, {{EntityName}}Schema } from "./{{entity-name}}.schema.js"

const tags = ["{{EntityName}}"]
export const {{entityName}}Contract = {
	list: oc
		.route({ method: "GET", path: "/{{endpoint-path}}", tags })
		.input({{EntityName}}ListInputSchema)
		.output(z.array({{EntityName}}Schema)),
	get: oc
		.route({ method: "GET", path: "/{{endpoint-path}}/{id}", tags })
		.input({{EntityName}}IdSchema)
		.output({{EntityName}}Schema),
} as const
// Register {{entityName}}Contract in packages/contracts/src/modules/v1/v1.contract.ts
// (both the V1FeatureContracts type and the oc.router({...}) object).
// A backend spec importing a new @repo/contracts/<sub-path> may need a moduleNameMapper
// entry in apps/backend/package.json.

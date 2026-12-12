import { z } from "zod"

/**
 * SET-8 (M22, G06): the body `POST /workspace-data/products-services`
 * accepts. It keeps the `{mode, id, ...draft}` adapter the web sends today,
 * so every current web body still parses: the full record the Products and
 * Services page sends back (with `referenceNo`, `barcode`, `taxCode`), the
 * archive save, and the invoice editor's quick create. Keys the server does
 * not read are ignored, never stored. The statutory classification is
 * checked separately by the server (`statutoryDiscountClassification`): it
 * needs reviewed evidence and is never inferred from the name.
 */

export const ITEM_TYPES = ["Product", "Service", "Fee"] as const
/** Fee is a legacy type: kept on saved records, never chosen for a new one. */
export const NEW_ITEM_TYPES = ["Product", "Service"] as const
export const ITEM_STATUSES = ["Active", "Draft", "For Review", "Archived"] as const

const text = (max: number) =>
	z
		.union([z.string(), z.number()])
		.nullish()
		.transform(value => (value === null || value === undefined ? "" : String(value).trim()))
		.pipe(z.string().max(max))

/** "Yes" only for "Yes" or `true`, as the server read it before SET-8. */
const yesNo = (fallback: "Yes" | "No") =>
	z
		.union([z.string(), z.boolean()])
		.nullish()
		.transform(value =>
			value === null || value === undefined
				? fallback
				: value === true || value === "Yes"
					? ("Yes" as const)
					: ("No" as const)
		)

/** A nonnegative decimal string with at most two places (numeric(16,2)); empty is 0. */
export const ItemAmountSchema = (label: string) =>
	z
		.union([z.string(), z.number()])
		.nullish()
		.transform(value => (value === null || value === undefined ? "" : String(value).trim()))
		.pipe(
			z.string().regex(/^(\d{1,14}(\.\d{1,2})?)?$/, `${label} must be zero or a positive amount.`)
		)
		.transform(value => (value === "" ? "0" : value))

const ItemTypeSchema = z
	.union([z.string(), z.number()])
	.nullish()
	.transform(value => {
		const typed = value === null || value === undefined ? "Product" : String(value).trim()
		return ITEM_TYPES.find(type => type.toLowerCase() === typed.toLowerCase()) ?? typed
	})
	.pipe(z.enum(ITEM_TYPES))

export const ProductServiceSaveSchema = z
	.object({
		mode: z.enum(["create", "edit"]).optional(),
		id: z.union([z.string(), z.number()]).nullish(),
		quickCreate: z
			.unknown()
			.optional()
			.transform(value => value === true),
		type: ItemTypeSchema,
		sku: text(128),
		name: text(500).pipe(z.string().min(1, "Item name is required.")),
		description: text(5000),
		unit: text(64),
		unitPrice: ItemAmountSchema("Unit price"),
		cost: ItemAmountSchema("Cost"),
		discountable: yesNo("Yes"),
		isFood: yesNo("No"),
		status: z.enum(ITEM_STATUSES).default("Draft"),
		notes: text(5000),
		salesAccount: text(300).optional(),
		inventoryAccount: text(300).optional(),
		cogsAccount: text(300).optional(),
		statutoryDiscountClassification: z.unknown().optional(),
		/** The item's tax treatment (a `tax_configurations` ID); left out keeps it as saved. */
		taxConfigId: z.coerce.number().int().positive().nullish(),
	})
	.superRefine((draft, ctx) => {
		if (draft.mode !== "edit" && !(NEW_ITEM_TYPES as readonly string[]).includes(draft.type))
			ctx.addIssue({
				code: "custom",
				path: ["type"],
				message: "Choose Product or Service for a new item.",
			})
		if (draft.type === "Product" && !draft.sku && !draft.quickCreate)
			ctx.addIssue({ code: "custom", path: ["sku"], message: "SKU is required for Products." })
	})

export type ProductServiceSaveInput = z.infer<typeof ProductServiceSaveSchema>

/** The first refusal as `{message, field}`, for a 400 answer. */
export function productServiceSaveIssue(error: z.ZodError): {
	message: string
	field: string | null
} {
	const issue = error.issues[0]
	const field = issue?.path[0]
	const known = typeof field === "string" ? field : null
	if (known === "status") return { message: "Select a valid item status.", field: known }
	if (known === "type" && issue?.code !== "custom")
		return { message: "Invalid product/service type.", field: known }
	if (known === "mode") return { message: "Select create or edit.", field: known }
	return { message: issue?.message ?? "Item details are not valid.", field: known }
}

import { z } from "zod"

/**
 * SET-7 (M21, G06): the body `POST /workspace-data/customers` accepts. It
 * keeps the `{mode, id, ...draft}` adapter the web sends today, so every
 * current web body still parses: the full record the Customers page sends
 * back (with `referenceNo`, `isProtected`), and the Sales Invoice manual
 * customer. Keys the server does not read are ignored, never stored.
 */

export const CUSTOMER_TYPES = ["Walk-in", "Individual", "Company", "Government"] as const
export const CUSTOMER_AR_STATUSES = ["Cash Only", "Good Standing", "Watchlist", "Blocked"] as const
export const CUSTOMER_STATUSES = ["Active", "Draft", "For Review", "Archived"] as const

/** Fields a protected (walk-in) record keeps as saved. */
export const CUSTOMER_PROTECTED_FIELDS = ["customerNo", "type", "name", "status"] as const

const text = (max: number) =>
	z
		.union([z.string(), z.number()])
		.nullish()
		.transform(value => (value === null || value === undefined ? "" : String(value).trim()))
		.pipe(z.string().max(max))

/** A nonnegative decimal string with at most two places; empty is 0.00. */
export const CreditLimitSchema = z
	.union([z.string(), z.number()])
	.nullish()
	.transform(value => (value === null || value === undefined ? "" : String(value).trim()))
	.pipe(
		z.string().regex(/^(\d{1,14}(\.\d{1,2})?)?$/, "Credit limit must be zero or a positive amount.")
	)
	.transform(value => (value === "" ? "0" : value))

export const CustomerSaveSchema = z
	.object({
		mode: z.enum(["create", "edit"]).optional(),
		id: z.union([z.string(), z.number()]).nullish(),
		customerNo: text(64).pipe(z.string().min(1, "Customer number is required.")),
		type: z.enum(CUSTOMER_TYPES).default("Individual"),
		name: text(200).pipe(z.string().min(1, "Customer name is required.")),
		tin: text(32),
		email: text(160),
		phone: text(40),
		address: text(500),
		creditLimit: CreditLimitSchema,
		arStatus: z.enum(CUSTOMER_AR_STATUSES).default("Cash Only"),
		status: z.enum(CUSTOMER_STATUSES).default("Active"),
		isProtected: z.union([z.enum(["Yes", "No"]), z.boolean()]).optional(),
		notes: text(2000),
	})
	.superRefine((draft, ctx) => {
		// The buyer details a BIR invoice prints. Email and phone stay a web
		// form rule: the Sales Invoice manual customer sends them empty.
		if (draft.type === "Walk-in") return
		if (!draft.tin) ctx.addIssue({ code: "custom", path: ["tin"], message: "TIN is required." })
		if (!draft.address)
			ctx.addIssue({ code: "custom", path: ["address"], message: "Address is required." })
	})

export type CustomerSaveInput = z.infer<typeof CustomerSaveSchema>

/** The first refusal as `{message, field}`, for a 400 answer. */
export function customerSaveIssue(error: z.ZodError): { message: string; field: string | null } {
	const issue = error.issues[0]
	const field = issue?.path[0]
	const known = typeof field === "string" ? field : null
	if (known === "status") return { message: "Select a valid customer status.", field: known }
	if (known === "type") return { message: "Select a valid customer type.", field: known }
	if (known === "arStatus") return { message: "Select a valid AR status.", field: known }
	return { message: issue?.message ?? "Customer details are not valid.", field: known }
}

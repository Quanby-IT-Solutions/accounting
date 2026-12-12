import { z } from "zod"

export const chartImportColumns = [
	"Account Code",
	"Account Name",
	"Account Class",
	"Normal Balance",
	"Posting Account",
] as const

export const chartAccountImportSchema = z
	.object({
		rows: z
			.array(
				z
					.object({
						accountCode: z
							.string()
							.trim()
							.regex(
								/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/,
								"Use an account code of up to 40 letters, digits, periods, underscores or hyphens."
							),
						accountName: z.string().trim().min(1).max(180),
						accountType: z.enum([
							"asset",
							"contra_asset",
							"liability",
							"equity",
							"contra_equity",
							"income",
							"contra_income",
							"expense",
						]),
						normalBalance: z.enum(["debit", "credit"]),
						isPostingAccount: z.boolean(),
					})
					.strict()
			)
			.min(1)
			.max(200),
	})
	.strict()

export type ChartAccountImport = z.infer<typeof chartAccountImportSchema>

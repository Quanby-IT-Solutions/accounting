import { z } from "zod"

/**
 * SET-6 (M20, G06, G07): the body `POST /workspace-data/pos-terminals`
 * accepts. It keeps the `{mode, id, ...draft}` adapter the web sends today,
 * with the branch named in `branch`. `branchId` is additive and optional: the
 * server checks it against the company's active branches and stores it as
 * `pos_terminals.branch_id`. Keys the server does not read (`referenceNo`)
 * are ignored, never stored.
 */

export const TERMINAL_STATUSES = ["Active", "Draft", "For Review", "Archived"] as const
export const TERMINAL_TRAINING_MODES = ["Enabled", "Disabled"] as const
export const TERMINAL_ONLINE_STATUSES = ["Online", "Offline"] as const

/** What an Active terminal with training off must carry. */
export const TERMINAL_PRODUCTION_FIELDS = [
	"permitToUseNo",
	"accreditationNo",
	"softwareVersion",
] as const

export const TERMINAL_PRODUCTION_MESSAGE =
	"Production terminals require actual permit, accreditation, and software version details. Keep training mode enabled until registration is complete."

const scalar = z.union([z.string(), z.number()])

const text = (max: number) =>
	scalar
		.nullish()
		.transform(value => (value === null || value === undefined ? "" : String(value)))
		.pipe(z.string().max(max))

/** An identifier the unique indexes compare: stored without outer spaces. */
const identifier = (label: string) =>
	scalar
		.nullish()
		.transform(value => (value === null || value === undefined ? "" : String(value).trim()))
		.pipe(z.string().min(1, `${label} is required.`).max(200))

const BranchIdSchema = z
	.union([z.string(), z.number()])
	.nullish()
	.transform(value =>
		value === null || value === undefined || value === "" ? undefined : Number(value)
	)
	.pipe(z.number().int().positive().max(2_147_483_647).optional())

/**
 * The legacy series keys. The web form stopped sending them, other callers may
 * still: the server tells a key that was left out from one sent empty, so
 * nothing here fills them in.
 */
const legacySeries = z.union([z.string(), z.number()]).nullable().optional()

export const PosTerminalSaveSchema = z
	.object({
		mode: z.enum(["create", "edit"]).optional(),
		id: scalar.nullish(),
		status: z.enum(TERMINAL_STATUSES).default("Draft"),
		terminalCode: identifier("Terminal code"),
		/** The branch by name, as the web sends it. */
		branch: text(500),
		branchId: BranchIdSchema,
		machineIdentificationNo: identifier("Machine Identification Number (MIN)"),
		serialNo: identifier("Serial number"),
		model: text(500),
		softwareVersion: scalar.nullish(),
		permitToUseNo: text(500),
		accreditationNo: text(500),
		trainingMode: z.enum(TERMINAL_TRAINING_MODES).default("Disabled"),
		onlineStatus: z.enum(TERMINAL_ONLINE_STATUSES).default("Online"),
		notes: text(5000),
		sequencePrefix: legacySeries,
		sequenceStart: legacySeries,
		sequenceEnd: legacySeries,
		sequenceNext: legacySeries,
		seriesAtpNo: legacySeries,
		seriesPtuNo: legacySeries,
	})
	.superRefine((draft, ctx) => {
		// A software version left out is stored as "1.0.0"; that default is not
		// an actual version, so a production terminal has to send one.
		if (draft.status !== "Active" || draft.trainingMode !== "Disabled") return
		const missing = TERMINAL_PRODUCTION_FIELDS.find(field => !String(draft[field] ?? "").trim())
		if (missing)
			ctx.addIssue({ code: "custom", path: [missing], message: TERMINAL_PRODUCTION_MESSAGE })
	})

export type PosTerminalSaveInput = z.infer<typeof PosTerminalSaveSchema>

const FIELD_MESSAGES: Record<string, string> = {
	status: "Select a valid terminal status.",
	trainingMode: "Select a valid training mode.",
	onlineStatus: "Select a valid connection status.",
	branchId: "Select a branch from your company registry.",
	mode: "Select a valid save mode.",
}

/** The first refusal as `{message, field}`, for a 400 answer. */
export function posTerminalSaveIssue(error: z.ZodError): {
	message: string
	field: string | null
} {
	const issue = error.issues[0]
	const path = issue?.path[0]
	const field = typeof path === "string" ? path : null
	const message = (field && FIELD_MESSAGES[field]) || issue?.message
	return { message: message ?? "Terminal details are not valid.", field }
}

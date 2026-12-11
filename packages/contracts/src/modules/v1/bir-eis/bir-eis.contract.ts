import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BirEisHealthSchema,
	BirEisIdInputSchema,
	BirEisListInputSchema,
	BirEisReconciliationInputSchema,
	BirEisReconciliationSchema,
	BirEisSubmissionDetailSchema,
	BirEisSubmissionSchema,
} from "./bir-eis.schema.js"

const tags = ["BIR EIS Certification"]

export const birEisContract = {
	reconciliation: oc
		.route({ method: "GET", path: "/bir-eis/reconciliation", tags })
		.input(BirEisReconciliationInputSchema)
		.output(BirEisReconciliationSchema),
	health: oc.route({ method: "GET", path: "/bir-eis/health", tags }).output(BirEisHealthSchema),
	list: oc
		.route({ method: "GET", path: "/bir-eis/submissions", tags })
		.input(BirEisListInputSchema)
		.output(z.array(BirEisSubmissionSchema)),
	get: oc
		.route({ method: "GET", path: "/bir-eis/submissions/{id}", tags })
		.input(BirEisIdInputSchema)
		.output(BirEisSubmissionDetailSchema),
	retry: oc
		.route({ method: "POST", path: "/bir-eis/submissions/{id}/retry", tags })
		.input(BirEisIdInputSchema)
		.output(BirEisSubmissionSchema),
} as const

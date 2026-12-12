import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BirEisHealthSchema,
	BirEisIdInputSchema,
	BirEisListInputSchema,
	BirEisReportExportSchema,
	BirEisReportFilterSchema,
	BirEisReportInputSchema,
	BirEisReportSchema,
	BirEisSubmissionDetailSchema,
	BirEisSubmissionSchema,
} from "./bir-eis.schema.js"

const tags = ["BIR EIS Certification"]

export const birEisContract = {
	health: oc.route({ method: "GET", path: "/bir-eis/health", tags }).output(BirEisHealthSchema),
	list: oc
		.route({ method: "GET", path: "/bir-eis/submissions", tags })
		.input(BirEisListInputSchema)
		.output(z.array(BirEisSubmissionSchema)),
	report: oc
		.route({ method: "GET", path: "/bir-eis/sales-report", tags })
		.input(BirEisReportInputSchema)
		.output(BirEisReportSchema),
	exportReport: oc
		.route({ method: "POST", path: "/bir-eis/sales-report/export", tags })
		.input(BirEisReportFilterSchema)
		.output(BirEisReportExportSchema),
	get: oc
		.route({ method: "GET", path: "/bir-eis/submissions/{id}", tags })
		.input(BirEisIdInputSchema)
		.output(BirEisSubmissionDetailSchema),
	retry: oc
		.route({ method: "POST", path: "/bir-eis/submissions/{id}/retry", tags })
		.input(BirEisIdInputSchema)
		.output(BirEisSubmissionSchema),
} as const

import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	Bir2550QPreviewSchema,
	BirComplianceExportSchema,
	BirFormIdSchema,
	BirFormPrefillSchema,
	BirFormRecordSchema,
	BirReportIdSchema,
	BirReportRunDetailSchema,
	BirReportRunSchema,
	ExportBirFormSchema,
	ExportBirReportSchema,
	GenerateBirReportSchema,
	ListBirFormsSchema,
	ListBirReportsSchema,
	PrefillBirFormSchema,
	PreviewBir2550QSchema,
	RecordBirReportOutputSchema,
	SaveBirFormSchema,
	SetBirFormStatusSchema,
	SetBirReportStatusSchema,
} from "./bir-compliance.schema.js"

export const birReportsContract = {
	preview2550Q: oc
		.route({ method: "GET", path: "/bir-reports/2550q-preview", tags: ["BIR Reports"] })
		.input(PreviewBir2550QSchema)
		.output(Bir2550QPreviewSchema),
	list: oc
		.route({ method: "GET", path: "/bir-reports", tags: ["BIR Reports"] })
		.input(ListBirReportsSchema.optional())
		.output(z.array(BirReportRunSchema)),
	get: oc
		.route({ method: "GET", path: "/bir-reports/{id}", tags: ["BIR Reports"] })
		.input(BirReportIdSchema)
		.output(BirReportRunDetailSchema),
	generate: oc
		.route({ method: "POST", path: "/bir-reports", tags: ["BIR Reports"] })
		.input(GenerateBirReportSchema)
		.output(BirReportRunDetailSchema),
	review: oc
		.route({ method: "POST", path: "/bir-reports/{id}/review", tags: ["BIR Reports"] })
		.input(BirReportIdSchema)
		.output(BirReportRunDetailSchema),
	finalize: oc
		.route({ method: "POST", path: "/bir-reports/{id}/finalize", tags: ["BIR Reports"] })
		.input(BirReportIdSchema)
		.output(BirReportRunDetailSchema),
	setStatus: oc
		.route({ method: "POST", path: "/bir-reports/{id}/status", tags: ["BIR Reports"] })
		.input(SetBirReportStatusSchema)
		.output(BirReportRunDetailSchema),
	export: oc
		.route({ method: "POST", path: "/bir-reports/{id}/export", tags: ["BIR Reports"] })
		.input(ExportBirReportSchema)
		.output(BirComplianceExportSchema),
	recordOutput: oc
		.route({ method: "POST", path: "/bir-reports/{id}/output", tags: ["BIR Reports"] })
		.input(RecordBirReportOutputSchema)
		.output(BirReportRunDetailSchema),
} as const

export const birFormsContract = {
	list: oc
		.route({ method: "GET", path: "/bir-forms", tags: ["BIR Forms"] })
		.input(ListBirFormsSchema.optional())
		.output(z.array(BirFormRecordSchema)),
	get: oc
		.route({ method: "GET", path: "/bir-forms/{id}", tags: ["BIR Forms"] })
		.input(BirFormIdSchema)
		.output(BirFormRecordSchema),
	save: oc
		.route({ method: "POST", path: "/bir-forms", tags: ["BIR Forms"] })
		.input(SaveBirFormSchema)
		.output(BirFormRecordSchema),
	prefill: oc
		.route({ method: "POST", path: "/bir-forms/prefill", tags: ["BIR Forms"] })
		.input(PrefillBirFormSchema)
		.output(BirFormPrefillSchema),
	setStatus: oc
		.route({ method: "POST", path: "/bir-forms/{id}/status", tags: ["BIR Forms"] })
		.input(SetBirFormStatusSchema)
		.output(BirFormRecordSchema),
	export: oc
		.route({ method: "POST", path: "/bir-forms/{id}/export", tags: ["BIR Forms"] })
		.input(ExportBirFormSchema)
		.output(BirComplianceExportSchema),
} as const

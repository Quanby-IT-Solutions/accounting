import { oc } from "@orpc/contract"
import { z } from "zod"

import { AfStateInputSchema, AfStateSchema } from "../../../bir-1604f.js"
import {
	Bir2550QPreviewSchema,
	BirComplianceExportSchema,
	BirFormIdSchema,
	BirFormPrefillSchema,
	BirFormRecordSchema,
	BirReportIdSchema,
	BirReportRunDetailSchema,
	BirReportRunSchema,
	ewtPreviewInput1601EQSchema,
	ewtPreviewInput1604ESchema,
	ewtPreviewInputSchema,
	ewtPreviewResponse0619ESchema,
	ewtPreviewResponse1601EQSchema,
	ewtPreviewResponse1604ESchema,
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
import {
	CwtAutofillSchema,
	CwtBookLinesSchema,
	CwtIdSchema,
	CwtListSchema,
	CwtOutputSchema,
	CwtPeriodSchema,
	CwtPrefillInputSchema,
	CwtPrefillSchema,
	CwtSaveInputSchema,
	CwtSourcesSchema,
	CwtStatusSchema,
} from "./creditable-withholding.schema.js"
import {
	FwtEventInputSchema,
	FwtRemittanceInputSchema,
	FwtRuleInputSchema,
	FwtStateSchema,
} from "./final-withholding.schema.js"
import { FqPeriodSchema, FqReviewSchema, FqStateSchema } from "./quarterly-withholding.schema.js"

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
	ewtAutofill: oc
		.route({
			method: "GET",
			path: "/bir-forms/creditable-withholding/autofill",
			tags: ["BIR Forms"],
		})
		.input(CwtPeriodSchema)
		.output(CwtAutofillSchema),
	ewtBookLines: oc
		.route({
			method: "GET",
			path: "/bir-forms/creditable-withholding/book-lines",
			tags: ["BIR Forms"],
		})
		.input(CwtPeriodSchema)
		.output(CwtBookLinesSchema),
	ewtSources: oc
		.route({
			method: "GET",
			path: "/bir-forms/creditable-withholding/sources",
			tags: ["BIR Forms"],
		})
		.input(CwtPeriodSchema)
		.output(CwtSourcesSchema),
	ewtPrefill: oc
		.route({
			method: "POST",
			path: "/bir-forms/creditable-withholding/prefill",
			tags: ["BIR Forms"],
		})
		.input(CwtPrefillInputSchema)
		.output(CwtPrefillSchema),
	ewtList: oc
		.route({ method: "GET", path: "/bir-forms/creditable-withholding", tags: ["BIR Forms"] })
		.input(CwtListSchema)
		.output(z.array(BirFormRecordSchema)),
	ewtGet: oc
		.route({ method: "GET", path: "/bir-forms/creditable-withholding/{id}", tags: ["BIR Forms"] })
		.input(CwtIdSchema)
		.output(BirFormRecordSchema),
	ewtSave: oc
		.route({ method: "POST", path: "/bir-forms/creditable-withholding", tags: ["BIR Forms"] })
		.input(CwtSaveInputSchema)
		.output(BirFormRecordSchema),
	ewtStatus: oc
		.route({
			method: "POST",
			path: "/bir-forms/creditable-withholding/{id}/status",
			tags: ["BIR Forms"],
		})
		.input(CwtStatusSchema)
		.output(BirFormRecordSchema),
	ewtOutput: oc
		.route({
			method: "POST",
			path: "/bir-forms/creditable-withholding/{id}/output",
			tags: ["BIR Forms"],
		})
		.input(CwtOutputSchema)
		.output(BirFormRecordSchema),
	afState: oc
		.route({ method: "GET", path: "/bir-forms/annual-withholding/state", tags: ["BIR Forms"] })
		.input(AfStateInputSchema)
		.output(AfStateSchema),
	fqState: oc
		.route({ method: "GET", path: "/bir-forms/quarterly-withholding/state", tags: ["BIR Forms"] })
		.input(FqPeriodSchema)
		.output(FqStateSchema),
	fqReview: oc
		.route({
			method: "POST",
			path: "/bir-forms/quarterly-withholding/reviews",
			tags: ["BIR Forms"],
		})
		.input(FqReviewSchema)
		.output(z.object({ id: z.number() })),
	fwtState: oc
		.route({ method: "GET", path: "/bir-forms/final-withholding/state", tags: ["BIR Forms"] })
		.input(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }))
		.output(FwtStateSchema),
	fwtRule: oc
		.route({ method: "POST", path: "/bir-forms/final-withholding/rules", tags: ["BIR Forms"] })
		.input(FwtRuleInputSchema)
		.output(z.object({ id: z.number() })),
	fwtEvent: oc
		.route({ method: "POST", path: "/bir-forms/final-withholding/events", tags: ["BIR Forms"] })
		.input(FwtEventInputSchema)
		.output(z.object({ id: z.number() })),
	fwtRemittance: oc
		.route({
			method: "POST",
			path: "/bir-forms/final-withholding/remittances",
			tags: ["BIR Forms"],
		})
		.input(FwtRemittanceInputSchema)
		.output(z.object({ id: z.number() })),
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
	delete: oc
		.route({ method: "DELETE", path: "/bir-forms/{id}", tags: ["BIR Forms"] })
		.input(BirFormIdSchema)
		.output(z.void()),
	export: oc
		.route({ method: "POST", path: "/bir-forms/{id}/export", tags: ["BIR Forms"] })
		.input(ExportBirFormSchema)
		.output(BirComplianceExportSchema),
	preview0619E: oc
		.route({
			method: "POST",
			path: "/bir-forms/expanded-withholding/0619e/preview",
			tags: ["BIR Forms"],
		})
		.input(ewtPreviewInputSchema)
		.output(ewtPreviewResponse0619ESchema),
	preview1601EQ: oc
		.route({
			method: "POST",
			path: "/bir-forms/expanded-withholding/1601eq/preview",
			tags: ["BIR Forms"],
		})
		.input(ewtPreviewInput1601EQSchema)
		.output(ewtPreviewResponse1601EQSchema),
	preview1604E: oc
		.route({
			method: "POST",
			path: "/bir-forms/expanded-withholding/1604e/preview",
			tags: ["BIR Forms"],
		})
		.input(ewtPreviewInput1604ESchema)
		.output(ewtPreviewResponse1604ESchema),
} as const

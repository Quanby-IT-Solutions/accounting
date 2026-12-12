import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AmendTaxComputationSchema,
	AssignCanonicalTaxSourceSchema,
	CanonicalTaxSourcesSchema,
	CreateTaxComputationSchema,
	CreateTaxTemplateSchema,
	CreateTaxTypeSchema,
	ExportTaxComputationsSchema,
	ExportTaxReconciliationSchema,
	ListCanonicalTaxSourcesSchema,
	ListTaxComputationsSchema,
	ListTaxTemplatesSchema,
	ListTaxTypesSchema,
	TaxComputationExportSchema,
	TaxComputationRecordSchema,
	TaxComputationResultSchema,
	TaxTemplateIdSchema,
	TaxTemplateSchema,
	TaxTypeIdSchema,
	TaxTypeSchema,
	UpdateTaxComputationStatusSchema,
	UpdateTaxTemplateSchema,
	UpdateTaxTypeSchema,
} from "./tax-management.schema.js"

const TAX_MANAGEMENT_TAG = "Tax Management"

export const taxManagementContract = {
	sourceLines: {
		list: oc
			.route({
				method: "GET",
				path: "/tax-management/source-lines",
				summary: "Review canonical invoice lines for company tax filing",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ListCanonicalTaxSourcesSchema)
			.output(CanonicalTaxSourcesSchema),
		exportReconciliation: oc
			.route({
				method: "POST",
				path: "/tax-management/source-lines/reconciliation/export",
				summary: "Export the issued-invoice tax reconciliation schedule",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ExportTaxReconciliationSchema)
			.output(TaxComputationExportSchema),
		assign: oc
			.route({
				method: "PATCH",
				path: "/tax-management/source-lines/classification",
				summary: "Classify an existing invoice line for tax filing",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(AssignCanonicalTaxSourceSchema)
			.output(z.object({ ok: z.boolean(), lineId: z.number() })),
	},
	taxTypes: {
		list: oc
			.route({
				method: "GET",
				path: "/tax-management/types",
				summary: "List tax types",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ListTaxTypesSchema.optional())
			.output(z.array(TaxTypeSchema)),

		create: oc
			.route({
				method: "POST",
				path: "/tax-management/types",
				summary: "Create tax type",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(CreateTaxTypeSchema)
			.output(TaxTypeSchema),

		update: oc
			.route({
				method: "PATCH",
				path: "/tax-management/types/{id}",
				summary: "Update tax type",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(UpdateTaxTypeSchema)
			.output(TaxTypeSchema),

		delete: oc
			.route({
				method: "DELETE",
				path: "/tax-management/types/{id}",
				summary: "Delete tax type",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(TaxTypeIdSchema)
			.output(z.object({ ok: z.boolean(), id: z.number() })),
	},

	taxTemplates: {
		list: oc
			.route({
				method: "GET",
				path: "/tax-management/templates",
				summary: "List tax templates",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ListTaxTemplatesSchema.optional())
			.output(z.array(TaxTemplateSchema)),

		create: oc
			.route({
				method: "POST",
				path: "/tax-management/templates",
				summary: "Create tax template",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(CreateTaxTemplateSchema)
			.output(TaxTemplateSchema),

		update: oc
			.route({
				method: "PATCH",
				path: "/tax-management/templates/{id}",
				summary: "Update tax template",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(UpdateTaxTemplateSchema)
			.output(TaxTemplateSchema),

		delete: oc
			.route({
				method: "DELETE",
				path: "/tax-management/templates/{id}",
				summary: "Delete tax template",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(TaxTemplateIdSchema)
			.output(z.object({ ok: z.boolean(), id: z.number() })),
	},

	taxComputations: {
		list: oc
			.route({
				method: "GET",
				path: "/tax-management/computations",
				summary: "List tax computation records",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ListTaxComputationsSchema.optional())
			.output(z.array(TaxComputationRecordSchema)),

		create: oc
			.route({
				method: "POST",
				path: "/tax-management/computations",
				summary: "Compute tax for a period",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(CreateTaxComputationSchema)
			.output(TaxComputationResultSchema),

		setStatus: oc
			.route({
				method: "POST",
				path: "/tax-management/computations/{id}/status",
				summary: "Update tax computation status",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(UpdateTaxComputationStatusSchema)
			.output(TaxComputationRecordSchema),

		amend: oc
			.route({
				method: "POST",
				path: "/tax-management/computations/{id}/amend",
				summary: "Amend a filed/paid tax computation",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(AmendTaxComputationSchema)
			.output(TaxComputationRecordSchema),

		export: oc
			.route({
				method: "POST",
				path: "/tax-management/computations/export",
				summary: "Export tax computations as a filing-support CSV",
				tags: [TAX_MANAGEMENT_TAG],
			})
			.input(ExportTaxComputationsSchema.optional())
			.output(TaxComputationExportSchema),
	},
} as const

export type TaxManagementContract = typeof taxManagementContract

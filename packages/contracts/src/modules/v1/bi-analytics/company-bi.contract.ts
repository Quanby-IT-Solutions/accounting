import { oc } from "@orpc/contract"

import {
	CompanyBiDefinitionResponseSchema,
	CompanyBiExportInputSchema,
	CompanyBiExportResponseSchema,
	CompanyBiFiltersSchema,
	CompanyBiRecordsQuerySchema,
	CompanyBiRecordsResponseSchema,
	CompanyBiSnapshotSchema,
	SaveCompanyBiDefinitionSchema,
} from "../../../company-bi.js"

const tags = ["Company BI Analytics"]
const path = "/bi-analytics/company-dashboard"

export const companyBiDashboardContract = {
	definition: oc
		.route({
			method: "GET",
			path: `${path}/definition`,
			summary: "Read the shared company dashboard",
			tags,
		})
		.output(CompanyBiDefinitionResponseSchema),
	saveDefinition: oc
		.route({
			method: "PUT",
			path: `${path}/definition`,
			summary: "Atomically save the shared company dashboard",
			tags,
		})
		.input(SaveCompanyBiDefinitionSchema)
		.output(CompanyBiDefinitionResponseSchema),
	data: oc
		.route({
			method: "GET",
			path: `${path}/data`,
			summary: "Read company accounting analytics",
			tags,
		})
		.input(CompanyBiFiltersSchema)
		.output(CompanyBiSnapshotSchema),
	records: oc
		.route({
			method: "GET",
			path: `${path}/records`,
			summary: "Read records behind a company analytics value",
			tags,
		})
		.input(CompanyBiRecordsQuerySchema)
		.output(CompanyBiRecordsResponseSchema),
	export: oc
		.route({
			method: "POST",
			path: `${path}/export`,
			summary: "Prepare and audit a company analytics export",
			tags,
		})
		.input(CompanyBiExportInputSchema)
		.output(CompanyBiExportResponseSchema),
} as const

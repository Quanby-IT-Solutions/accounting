import { oc } from "@orpc/contract"

import {
	InvoiceReportCsvSchema,
	InvoiceReportInputSchema,
	InvoiceReportOverviewSchema,
} from "./invoice-reports.schema.js"

const tags = ["Invoice reports"]
export const invoiceReportsContract = {
	overview: oc
		.route({ method: "GET", path: "/invoice-reports", tags })
		.input(InvoiceReportInputSchema)
		.output(InvoiceReportOverviewSchema),
	exportCsv: oc
		.route({ method: "GET", path: "/invoice-reports/csv", tags })
		.input(InvoiceReportInputSchema)
		.output(InvoiceReportCsvSchema),
} as const

type SourceReport = {
	id: number
	reportType: string
	status: string
	branchId: number | null
	summary: Record<string, unknown>
}

/** Saved forms must not export figures from an obsolete or incompatible source snapshot. */
export function birSourceIssue(report: SourceReport, reportId: number, formType: string) {
	if (report.id !== reportId) return "The linked source report could not be verified."
	if (report.status === "voided")
		return "This source report was voided. Prepare a new validated return before exporting."
	if (report.branchId !== null)
		return "This branch source lacks verified BIR registration details. Prepare a company-wide validated return."
	if (report.summary.calculationVersion !== "exact-cent-v2")
		return "This return uses an older calculation snapshot. Refresh it from posted books before exporting."
	if (formType === "0605") {
		if (
			!["2550Q", "2551Q"].includes(report.reportType) ||
			!["finalized", "submitted"].includes(report.status)
		)
			return "Prepare this payment from a finalized, validated VAT or percentage-tax return."
	} else if (report.reportType !== formType)
		return "The source report does not match this BIR form."
	return null
}

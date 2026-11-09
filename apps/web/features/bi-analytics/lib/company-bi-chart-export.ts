import type {
	CompanyBiDataset,
	CompanyBiFilters,
	CompanyBiWidget,
} from "@repo/contracts/company-bi"

import { companyBiChartSvg, svgPng } from "./company-bi-export"

/** Export the displayed chart, including derived allocations that have no saved widget ID. */
export async function downloadBiChart({
	dataset,
	widget,
	filters,
	generatedAt,
	format,
	printWindow,
}: {
	dataset: CompanyBiDataset
	widget: CompanyBiWidget
	filters?: CompanyBiFilters
	generatedAt?: string
	format: "pdf" | "xlsx"
	printWindow?: Window
}) {
	const name = widget.title.replace(/[^a-zA-Z0-9-]+/g, "-").slice(0, 90) || "account-analytics"
	const metadata = [
		["Analytics", widget.title],
		["Basis", dataset.detail],
		["Status", dataset.status],
		[
			"Period",
			filters ? `${filters.dateFrom} to ${filters.dateTo}` : "Current dashboard selection",
		],
		["Branch", filters?.branchId ? String(filters.branchId) : "All company branches"],
		["Grouping", filters?.granularity ?? "Dashboard grouping"],
		["Snapshot generated", generatedAt ?? "Current displayed snapshot"],
		["Currency", "PHP"],
		["Net movement", dataset.total ?? "Unavailable / not applicable"],
	]
	const header = ["Category", ...dataset.series.map(series => `${series.label} (PHP)`)]
	const rows = dataset.rows.map(row => [
		row.label,
		...dataset.series.map(series => row.values[series.key] ?? ""),
	])
	if (format === "xlsx") {
		const XLSX = await import("xlsx")
		const workbook = XLSX.utils.book_new()
		const sheet = XLSX.utils.aoa_to_sheet([...metadata, [], header, ...rows])
		sheet["!cols"] = [{ wch: 55 }, ...dataset.series.map(() => ({ wch: 28 }))]
		XLSX.utils.book_append_sheet(workbook, sheet, "Analytics")
		XLSX.writeFile(workbook, `${name}.xlsx`)
		return
	}
	const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([
		import("jspdf"),
		import("jspdf-autotable"),
	])
	const doc = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4", compress: true })
	doc.setFontSize(16)
	const title = doc.splitTextToSize(widget.title, 265) as string[]
	doc.text(title, 14, 17)
	let y = 20 + title.length * 6
	doc.setFontSize(9)
	const description = doc.splitTextToSize(
		metadata
			.slice(1, 8)
			.map(([label, value]) => `${label}: ${value}`)
			.join(" | "),
		265
	) as string[]
	doc.text(description, 14, y)
	y += description.length * 4 + 5
	const svg = companyBiChartSvg(dataset, widget.visualization)
	if (svg) {
		if (y + 100 > 190) {
			doc.addPage()
			y = 15
		}
		doc.addImage(await svgPng(svg), "PNG", 14, y, 265, 100, undefined, "FAST")
		y += 105
	}
	if (dataset.total !== null) {
		doc.text(`Net movement: PHP ${dataset.total}`, 14, y)
		y += 7
	}
	if (dataset.status !== "unavailable")
		autoTable(doc, {
			startY: y,
			head: [header],
			body: rows,
			styles: { fontSize: 8 },
			headStyles: { fillColor: [33, 73, 132] },
		})
	if (printWindow) {
		if (printWindow.closed) throw new Error("The print window was closed. Select Print again.")
		doc.autoPrint()
		const url = URL.createObjectURL(doc.output("blob"))
		printWindow.location.replace(url)
		setTimeout(() => URL.revokeObjectURL(url), 300_000)
	} else doc.save(`${name}.pdf`)
}

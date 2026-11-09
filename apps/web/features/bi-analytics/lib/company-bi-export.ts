import {
	getCompanyBiDataset,
	getCompanyBiOverviewWidgets,
	type CompanyBiDataset,
	type CompanyBiExportResponse,
	type CompanyBiVisualization,
	type CompanyBiWidget,
} from "@repo/contracts/company-bi"

const palette = ["#214984", "#10a779", "#d29518", "#8054b3", "#d65252"]
const escape = (value: string) =>
	value.replace(
		/[&<>"']/g,
		char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!
	)
const short = (value: string, length = 20) =>
	value.length > length ? `${value.slice(0, length - 1)}…` : value
const compact = (value: number) =>
	new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 }).format(value)

/** Excel can calculate ordinary amounts, while larger decimals retain their exact source text. */
const excelMoney = (value: string): string | number => {
	const scale = value.split(".")[1]?.length ?? 0
	const number = Number(value)
	const significantDigits = value.replace(/^-?0*/, "").replace(".", "").length
	return Number.isFinite(number) && scale <= 10 && significantDigits <= 15 ? number : value
}
const pdfMoney = (value: string) => {
	const [integer = "0", fraction = ""] = value.split(".")
	return `PHP ${value.startsWith("-") ? "-" : ""}${BigInt(integer.replace("-", "")).toLocaleString("en-PH")}.${fraction.padEnd(2, "0")}`
}

function exportDataset(
	snapshot: CompanyBiExportResponse["snapshot"],
	widget: CompanyBiWidget
): CompanyBiDataset {
	return (
		snapshot.datasets.find(item => item.key === widget.datasetKey) ?? {
			key: widget.datasetKey,
			label: widget.title,
			status: "unavailable",
			detail:
				"This saved source is no longer available in the company Chart of Accounts. Update the widget's data source.",
			series: [],
			rows: [],
			total: null,
			comparison: null,
			current: getCompanyBiDataset(widget.datasetKey).current,
		}
	)
}

/** Pure chart output for the audited snapshot; all labels are escaped and signed values stay signed. */
export function companyBiChartSvg(
	dataset: CompanyBiDataset,
	visualization: CompanyBiVisualization
): string | null {
	if (
		["metric", "table"].includes(visualization) ||
		dataset.status !== "ready" ||
		!dataset.rows.length
	)
		return null
	const rows = dataset.rows.slice(
		0,
		["line", "area", "donut"].includes(visualization) ? undefined : 20
	)
	const series = dataset.series
	if (!series.length) return null
	const values = rows.flatMap(row => series.map(item => Number(row.values[item.key] ?? "0")))
	if (visualization === "donut" && values.some(value => value < 0)) visualization = "bar"
	const elements: string[] = []
	const text = (x: number, y: number, value: string, attrs = "") =>
		`<text x="${x}" y="${y}" font-size="15" fill="#525252" ${attrs}>${escape(value)}</text>`
	if (visualization === "donut") {
		const amounts = rows.map(row => Number(row.values[series[0]!.key] ?? "0"))
		const total = amounts.reduce((sum, value) => sum + value, 0)
		if (!total) return null
		const circumference = 2 * Math.PI * 120
		let offset = 0
		rows.forEach((row, index) => {
			const size = (amounts[index]! / total) * circumference
			elements.push(
				`<circle cx="260" cy="205" r="120" fill="none" stroke="${palette[index % palette.length]}" stroke-width="56" stroke-dasharray="${size} ${circumference - size}" stroke-dashoffset="${-offset}" transform="rotate(-90 260 205)"/>`
			)
			offset += size
			if (index < 12)
				elements.push(
					`<rect x="485" y="${48 + index * 27}" width="13" height="13" rx="3" fill="${palette[index % palette.length]}"/>`,
					text(510, 60 + index * 27, `${short(row.label, 34)}  ${compact(amounts[index]!)}`)
				)
		})
		elements.push(text(260, 211, `PHP ${compact(total)}`, 'text-anchor="middle" font-weight="700"'))
		if (rows.length > 12)
			elements.push(
				text(
					970,
					400,
					`All ${rows.length} categories shown; full labels and values in the data table.`,
					'text-anchor="end"'
				)
			)
	} else {
		const left = 85,
			top = 30,
			width = 885,
			height = 290
		const min = Math.min(0, ...values),
			max = Math.max(0, ...values)
		const range = max - min || 1
		const y = (value: number) => top + height - ((value - min) / range) * height
		const step = width / Math.max(rows.length, 1)
		for (let index = 0; index <= 4; index++) {
			const value = min + (range * index) / 4
			const axisY = y(value)
			elements.push(
				`<line x1="${left}" y1="${axisY}" x2="970" y2="${axisY}" stroke="#e5e5e5"/>`,
				text(left - 10, axisY + 5, compact(value), 'text-anchor="end"')
			)
		}
		series.forEach((item, seriesIndex) => {
			const color = palette[seriesIndex % palette.length]!
			if (visualization === "bar") {
				const barWidth = Math.min(40, (step * 0.7) / series.length)
				rows.forEach((row, index) => {
					const value = Number(row.values[item.key] ?? "0")
					elements.push(
						`<rect x="${left + step * index + (step - barWidth * series.length) / 2 + seriesIndex * barWidth}" y="${Math.min(y(value), y(0))}" width="${Math.max(1, barWidth - 2)}" height="${Math.abs(y(value) - y(0))}" rx="2" fill="${color}"/>`
					)
				})
			} else {
				const points = rows.map(
					(row, index) => `${left + step * (index + 0.5)},${y(Number(row.values[item.key] ?? "0"))}`
				)
				if (visualization === "area")
					elements.push(
						`<polygon points="${left + step / 2},${y(0)} ${points.join(" ")} ${left + step * (rows.length - 0.5)},${y(0)}" fill="${color}" opacity=".12"/>`
					)
				elements.push(
					`<polyline points="${points.join(" ")}" fill="none" stroke="${color}" stroke-width="3"/>`
				)
			}
			elements.push(
				`<rect x="${85 + seriesIndex * 220}" y="392" width="13" height="13" rx="3" fill="${color}"/>`,
				text(106 + seriesIndex * 220, 404, item.label)
			)
		})
		rows.forEach((row, index) => {
			if (index % Math.max(1, Math.ceil(rows.length / 8)) === 0)
				elements.push(
					text(left + step * (index + 0.5), 350, short(row.label, 18), 'text-anchor="middle"')
				)
		})
		if (dataset.rows.length > rows.length)
			elements.push(
				text(
					970,
					375,
					`First ${rows.length} categories; full values in the data table.`,
					'text-anchor="end"'
				)
			)
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="430" viewBox="0 0 1000 430"><rect width="1000" height="430" fill="white"/><g font-family="Arial,sans-serif">${elements.join("")}</g></svg>`
}

export function companyBiExportOverview(result: CompanyBiExportResponse) {
	return result.widgetId
		? []
		: getCompanyBiOverviewWidgets(result.definition.widgets).map(widget => ({
				...exportDataset(result.snapshot, widget),
				label: widget.title,
			}))
}

export function companyBiExportSheets(result: CompanyBiExportResponse) {
	const { snapshot, definition } = result
	const branch = snapshot.filters.branchId
		? (snapshot.branches.find(item => item.id === snapshot.filters.branchId)?.name ??
			"Selected branch")
		: "All branches"
	const sheets: { name: string; rows: (string | number)[][] }[] = [
		{
			name: "Overview",
			rows: [
				["Business Intelligence & Analytics"],
				["From", snapshot.filters.dateFrom],
				["To", snapshot.filters.dateTo],
				["Branch", branch],
				["Grouping", snapshot.filters.granularity],
				["Currency", "PHP"],
				["Generated", result.generatedAt],
				["Layout revision", result.revision],
				["Audit reference", result.auditEntityId],
				[],
			],
		},
	]
	const overview = companyBiExportOverview(result)
	if (overview.length) {
		sheets[0]!.rows.push(
			["Financial overview", "Status", "Total (PHP)", "Basis"],
			...overview.map(dataset => [
				dataset.label,
				dataset.status,
				dataset.total === null ? "Unavailable" : excelMoney(dataset.total),
				dataset.current
					? "Current balance; date range does not apply"
					: "Selected transaction period",
			]),
			[]
		)
	}
	sheets[0]!.rows.push(["Widget", "Status", "Total (PHP)", "Basis"])
	const names = new Set(["overview"])
	for (const widget of definition.widgets) {
		const dataset = exportDataset(snapshot, widget)
		if (result.widgetId || widget.visualization !== "metric")
			sheets[0]!.rows.push([
				widget.title,
				dataset.status,
				dataset.total === null ? "Unavailable" : excelMoney(dataset.total),
				dataset.current
					? "Current balance; date range does not apply"
					: "Selected transaction period",
			])
		const baseName =
			widget.title
				.replace(/[\\/?*\[\]:]/g, " ")
				.trim()
				.slice(0, 27) || "Widget"
		let name = baseName,
			suffix = 1
		while (names.has(name.toLowerCase())) name = `${baseName} ${++suffix}`.slice(0, 31)
		names.add(name.toLowerCase())
		sheets.push({
			name,
			rows: [
				[widget.title],
				["Dataset", dataset.label],
				["Status", dataset.status],
				["Source", dataset.detail],
				[
					"Basis",
					dataset.current
						? "Current ledger balance through generation time"
						: `${snapshot.filters.dateFrom} to ${snapshot.filters.dateTo}`,
				],
				...(dataset.comparison
					? [
							["Previous period (PHP)", excelMoney(dataset.comparison.previous)],
							["Change (PHP)", excelMoney(dataset.comparison.change)],
							["Change (%)", dataset.comparison.percent ?? "No comparison base"],
						]
					: []),
				[],
				["Category", ...dataset.series.map(series => `${series.label} (PHP)`)],
				...dataset.rows.map(row => [
					row.label,
					...dataset.series.map(series =>
						row.values[series.key] === undefined ? "" : excelMoney(row.values[series.key]!)
					),
				]),
			],
		})
	}
	return sheets
}

export async function svgPng(svg: string) {
	const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }))
	try {
		const image = new Image()
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve()
			image.onerror = () => reject(new Error("Unable to render export chart."))
			image.src = url
		})
		const canvas = document.createElement("canvas")
		canvas.width = 1500
		canvas.height = 645
		const context = canvas.getContext("2d")
		if (!context) throw new Error("Chart export is unavailable in this browser.")
		context.drawImage(image, 0, 0, canvas.width, canvas.height)
		return canvas.toDataURL("image/png")
	} finally {
		URL.revokeObjectURL(url)
	}
}

/** Open during the user's click, before awaiting the audited export request. */
export function openCompanyBiPrintWindow() {
	const preview = window.open("", "_blank")
	if (!preview) throw new Error("Allow pop-ups for this site to open the print PDF.")
	preview.opener = null
	preview.document.title = "Preparing dashboard PDF"
	preview.document.body.textContent = "Preparing your dashboard PDF…"
	return preview
}

export async function downloadCompanyBiExport(
	result: CompanyBiExportResponse,
	printWindow?: Window
) {
	const sheets = companyBiExportSheets(result)
	const filename = `company-bi-${result.snapshot.filters.dateFrom}-${result.snapshot.filters.dateTo}`
	if (result.format === "xlsx") {
		const XLSX = await import("xlsx")
		const workbook = XLSX.utils.book_new()
		for (const sheet of sheets) {
			const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows)
			worksheet["!cols"] = [{ wch: 38 }, { wch: 28 }, { wch: 26 }, { wch: 65 }]
			const headerRow =
				sheet.name === "Overview" ? 10 : sheet.rows.findIndex(row => row[0] === "Category")
			for (let row = headerRow + 1; row < sheet.rows.length; row++) {
				for (
					let column = sheet.name === "Overview" ? 2 : 1;
					column < sheet.rows[row]!.length;
					column++
				) {
					const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: column })]
					if (cell?.t === "n") cell.z = "#,##0.00;[Red]-#,##0.00"
				}
			}
			XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name)
		}
		XLSX.writeFile(workbook, `${filename}.xlsx`)
		return
	}
	const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([
		import("jspdf"),
		import("jspdf-autotable"),
	])
	const doc = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4", compress: true })
	const heading = (title: string) => {
		doc.setTextColor(33, 73, 132)
		doc.setFontSize(17)
		const lines = doc.splitTextToSize(title, 266) as string[]
		doc.text(lines, 14, 17)
		doc.setTextColor(60)
		doc.setFontSize(9)
		return 17 + lines.length * 7
	}
	heading("Business Intelligence & Analytics")
	doc.text(
		`${result.snapshot.filters.dateFrom} to ${result.snapshot.filters.dateTo} | Generated ${result.generatedAt} | PHP`,
		14,
		25
	)
	const overview = companyBiExportOverview(result)
	if (overview.length) {
		doc.setFontSize(11)
		doc.text("Financial overview", 14, 46)
		overview.forEach((dataset, index) => {
			if (index > 0 && index % 6 === 0) {
				doc.addPage()
				heading("Financial overview (continued)")
			}
			const x = 14 + (index % 3) * 90
			const y = 52 + Math.floor((index % 6) / 3) * 35
			doc.setDrawColor(224, 229, 237)
			doc.setFillColor(248, 250, 253)
			doc.roundedRect(x, y, 86, 30, 2, 2, "FD")
			doc.setFontSize(9)
			doc.setTextColor(70)
			doc.text(short(dataset.label, 46), x + 5, y + 7)
			const value = dataset.total === null ? "Unavailable" : pdfMoney(dataset.total)
			doc.setFontSize(18)
			doc.setFontSize(Math.max(8, Math.min(18, (18 * 76) / Math.max(1, doc.getTextWidth(value)))))
			doc.setTextColor(33, 73, 132)
			doc.text(value, x + 5, y + 18)
			doc.setFontSize(8)
			doc.setTextColor(90)
			doc.text(
				dataset.current ? "Current balance - all posted dates" : "Selected period",
				x + 5,
				y + 25
			)
		})
	}
	autoTable(doc, {
		startY: overview.length ? 130 : 42,
		head: [["Widget", "Status", "Total (PHP)", "Basis"]],
		body: result.definition.widgets
			.filter(widget => result.widgetId || widget.visualization !== "metric")
			.flatMap(widget => {
				const dataset = exportDataset(result.snapshot, widget)
				return dataset
					? [
							[
								widget.title,
								dataset.status,
								dataset.total === null ? "Unavailable" : pdfMoney(dataset.total),
								dataset.current
									? "Current balance; date range does not apply"
									: "Selected transaction period",
							],
						]
					: []
			}),
		styles: { fontSize: 9 },
		headStyles: { fillColor: [33, 73, 132] },
	})
	doc.setPage(1)
	doc.setFontSize(9)
	doc.setTextColor(60)
	doc.text(
		`Branch: ${sheets[0]!.rows[3]![1]} | Grouping: ${result.snapshot.filters.granularity} | Layout revision: ${result.revision}`,
		14,
		31
	)
	doc.text(`Audit reference: ${result.auditEntityId}`, 14, 37)
	for (const widget of result.definition.widgets) {
		const dataset = exportDataset(result.snapshot, widget)
		doc.addPage()
		const headingEnd = heading(widget.title)
		const description = doc.splitTextToSize(
			`${dataset.detail}${dataset.current ? " Current balance: transaction date range does not apply." : ""}`,
			266
		) as string[]
		doc.text(description, 14, headingEnd)
		const svg = companyBiChartSvg(dataset, widget.visualization)
		let startY = headingEnd + description.length * 4 + 6
		if (svg) {
			doc.addImage(await svgPng(svg), "PNG", 14, startY, 265, 114, undefined, "FAST")
			startY += 120
		}
		if (dataset.total !== null) {
			doc.text(`Total: ${pdfMoney(dataset.total)}`, 14, startY)
			startY += 7
		}
		if (dataset.status === "unavailable")
			doc.text("Source unavailable. No zero balance has been substituted.", 14, startY)
		else
			autoTable(doc, {
				startY,
				head: [["Category", ...dataset.series.map(series => `${series.label} (PHP)`)]],
				body: dataset.rows.map(row => [
					row.label,
					...dataset.series.map(series =>
						row.values[series.key] === undefined ? "" : pdfMoney(row.values[series.key]!)
					),
				]),
				styles: { fontSize: 8 },
				headStyles: { fillColor: [33, 73, 132] },
			})
	}
	for (let page = 1; page <= doc.getNumberOfPages(); page++) {
		doc.setPage(page)
		doc.setFontSize(8)
		doc.setTextColor(110)
		doc.text(
			`${result.snapshot.filters.dateFrom} to ${result.snapshot.filters.dateTo} | PHP | Page ${page} of ${doc.getNumberOfPages()}`,
			14,
			204
		)
	}
	if (printWindow) {
		if (printWindow.closed) throw new Error("The print window was closed. Select Print again.")
		doc.autoPrint()
		const url = URL.createObjectURL(doc.output("blob"))
		printWindow.location.replace(url)
		setTimeout(() => URL.revokeObjectURL(url), 300_000)
	} else doc.save(`${filename}.pdf`)
}

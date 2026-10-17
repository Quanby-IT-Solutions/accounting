export type InventoryListingItem = {
	id: string | number
	sku: string
	barcode: string
	name: string
	description: string
	unit: string
	catalogUnit: string
	itemType: "product" | "service" | "fee"
	status: string
	quantity: number | null
	unitCost: number | null
	catalogUnitCost: number
	inventoryValue: number | null
	countedOn: string | null
	location: string
	notes: string
	inventoryAccountCode: string | null
	inventoryAccountName: string | null
	currentInventoryAccountId: number | null
	currentInventoryAccountCode?: string | null
	currentInventoryAccountName?: string | null
	cogsAccountCode?: string | null
	issues: string[]
}

export type InventoryReconciliationRow = {
	accountId: string | number | null
	accountCode: string | null
	accountName: string
	inventoryValue: number | null
	knownInventoryValue?: number
	openingBalance: number | null
	periodDebits: number | null
	periodCredits: number | null
	ledgerBalance: number | null
	variance: number | null
	status: "reconciled" | "variance" | "unavailable" | "unmapped" | "incomplete"
	issues: string[]
}

export type InventoryListingReport = {
	company: { name: string; tin?: string | null }
	asOf: string
	generatedAt: string
	currency: string
	valuationMethod: string
	quantityBasis: string
	notes: string[]
	summary: {
		productCount: number
		inventoryValue: number | null
		ledgerBalance: number | null
		variance: number | null
		unmappedProductCount: number
		incompleteValuationCount: number
		knownInventoryValue: number
		countedProductCount: number
		staleCount: number
	}
	items: InventoryListingItem[]
	reconciliation: InventoryReconciliationRow[]
}

export type InventoryReportCell = string | number | null
export type InventoryReportSheet = {
	name: string
	rows: InventoryReportCell[][]
	widths: number[]
	headerRow: number
	numericColumns: number[]
}

export const INVENTORY_RECONCILIATION_LABELS: Record<InventoryReconciliationRow["status"], string> =
	{
		reconciled: "Reconciled",
		variance: "Variance",
		unavailable: "Needs review",
		unmapped: "Unmapped",
		incomplete: "Incomplete counts",
	}

export function filterInventoryItems(items: InventoryListingItem[], search: string) {
	const query = search.trim().toLocaleLowerCase()
	if (!query) return items
	return items.filter(item =>
		[
			item.sku,
			item.barcode,
			item.name,
			item.description,
			item.inventoryAccountCode,
			item.inventoryAccountName,
		]
			.join(" ")
			.toLocaleLowerCase()
			.includes(query)
	)
}

export function inventoryExportFileName(report: InventoryListingReport, extension: "xlsx" | "csv") {
	return `inventory-listing-${report.asOf}.${extension}`
}

/** Keep catalog text as text when opened by spreadsheet applications. */
export function safeInventorySpreadsheetText(value: string) {
	return /^[\s\u0000-\u001f]*[=+@-]/u.test(value) ? `'${value}` : value
}

export function inventoryReportSheets(report: InventoryListingReport): InventoryReportSheet[] {
	const metadata: InventoryReportCell[][] = [
		[report.company.name],
		["Inventory Listing"],
		["As of", report.asOf, "Currency", report.currency],
		["Generated at", report.generatedAt],
		["Valuation method", report.valuationMethod],
		["Quantity basis", report.quantityBasis],
		[],
	]
	const account = (item: InventoryListingItem) =>
		[item.inventoryAccountCode, item.inventoryAccountName].filter(Boolean).join(" - ")
	const itemRows: InventoryReportCell[][] = [
		...metadata,
		[
			"SKU",
			"Product",
			"Description",
			"Barcode",
			"Status",
			"Unit",
			"Count date",
			"Location",
			"Quantity on hand",
			"Unit cost",
			"Inventory value",
			"Inventory account",
			"Current COGS account",
			"Count notes",
			"Review notes",
			"Current catalog type",
			"Current catalog unit",
			"Current inventory account",
		],
		...report.items.map(item => [
			item.sku,
			item.name,
			item.description,
			item.barcode,
			item.status,
			item.unit,
			item.countedOn,
			item.location,
			item.quantity,
			item.unitCost,
			item.inventoryValue,
			account(item),
			item.cogsAccountCode ?? "",
			item.notes,
			item.issues.join("; "),
			item.itemType,
			item.catalogUnit,
			[item.currentInventoryAccountCode, item.currentInventoryAccountName]
				.filter(Boolean)
				.join(" - "),
		]),
		["TOTAL", null, null, null, null, null, null, null, null, null, report.summary.inventoryValue],
	]
	const reconciliationRows: InventoryReportCell[][] = [
		...metadata.map((row, index) => (index === 1 ? ["Inventory Account Reconciliation"] : row)),
		[
			"Account code",
			"Account name",
			"Inventory listing value",
			"Opening balance",
			"Posted debits",
			"Posted credits",
			"Accounting balance",
			"Variance (listing less accounting)",
			"Status",
			"Review notes",
			"Known count value (may be incomplete)",
		],
		...report.reconciliation.map(row => [
			row.accountCode,
			row.accountName,
			row.inventoryValue,
			row.openingBalance,
			row.periodDebits,
			row.periodCredits,
			row.ledgerBalance,
			row.variance,
			INVENTORY_RECONCILIATION_LABELS[row.status],
			row.issues.join("; "),
			row.knownInventoryValue ?? row.inventoryValue,
		]),
		[
			"TOTAL",
			null,
			report.summary.inventoryValue,
			null,
			null,
			null,
			report.summary.ledgerBalance,
			report.summary.variance,
			null,
			null,
			report.summary.knownInventoryValue,
		],
	]
	return [
		{
			name: "Inventory Listing",
			rows: itemRows,
			widths: [22, 32, 48, 22, 16, 12, 16, 26, 20, 20, 22, 44, 20, 48, 65, 20, 20, 44],
			headerRow: metadata.length,
			numericColumns: [8, 9, 10],
		},
		{
			name: "Account Reconciliation",
			rows: reconciliationRows,
			widths: [20, 38, 26, 22, 22, 22, 26, 32, 20, 65, 38],
			headerRow: metadata.length,
			numericColumns: [2, 3, 4, 5, 6, 7, 10],
		},
		{
			name: "Report Notes",
			rows: [
				[report.company.name],
				["Inventory Listing - Report Notes"],
				["As of", report.asOf],
				["Generated at", report.generatedAt],
				["Currency", report.currency],
				["Valuation method", report.valuationMethod],
				["Quantity basis", report.quantityBasis],
				["Products", report.summary.productCount],
				["Products with counts", report.summary.countedProductCount],
				["Known counted inventory value", report.summary.knownInventoryValue],
				["Products with older counts", report.summary.staleCount],
				["Products without an inventory account", report.summary.unmappedProductCount],
				["Products with incomplete valuation", report.summary.incompleteValuationCount],
				[],
				[
					"Reconciliation convention",
					"Variance = inventory listing value less accounting balance.",
				],
				["Unavailable values", "Blank numeric cells mean unavailable; they do not represent zero."],
				["Export scope", "All products and all reconciliation accounts for this report date."],
				...report.notes.map(note => ["Report note", note]),
			],
			widths: [44, 110],
			headerRow: -1,
			numericColumns: [],
		},
	]
}

export function inventoryReportCsv(report: InventoryListingReport) {
	const escapeCell = (value: InventoryReportCell) => {
		if (value === null) return ""
		const text = typeof value === "string" ? safeInventorySpreadsheetText(value) : String(value)
		return `"${text.replaceAll('"', '""')}"`
	}
	const sections = inventoryReportSheets(report)
		.map(sheet => sheet.rows.map(row => row.map(escapeCell).join(",")).join("\r\n"))
		.join("\r\n\r\n")
	return `\uFEFF${sections}\r\n`
}

export async function downloadInventoryWorkbook(report: InventoryListingReport) {
	const XLSX = await import("xlsx-js-style")
	const workbook = XLSX.utils.book_new()
	workbook.Props = {
		Title: `Inventory Listing as of ${report.asOf}`,
		Subject: "Inventory valuation and reconciliation to accounting records",
		Company: report.company.name,
	}
	for (const data of inventoryReportSheets(report)) {
		const sheet = XLSX.utils.aoa_to_sheet(
			data.rows.map(row =>
				row.map(value => (typeof value === "string" ? safeInventorySpreadsheetText(value) : value))
			)
		)
		sheet["!cols"] = data.widths.map(width => ({ wch: width }))
		sheet["!merges"] = [
			{ s: { r: 0, c: 0 }, e: { r: 0, c: data.widths.length - 1 } },
			{ s: { r: 1, c: 0 }, e: { r: 1, c: data.widths.length - 1 } },
			...(data.headerRow >= 0
				? [4, 5].map(row => ({
						s: { r: row, c: 1 },
						e: { r: row, c: data.widths.length - 1 },
					}))
				: []),
		]
		sheet["!rows"] = data.rows.map((row, index) => ({
			hpt:
				index < 2
					? 26
					: index === data.headerRow
						? 36
						: data.headerRow < 0 && String(row[1] ?? "").length > 110
							? 44
							: 30,
		}))
		for (let row = 0; row < data.rows.length; row++) {
			for (let column = 0; column < data.widths.length; column++) {
				const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })]
				if (!cell) continue
				const isHeader = row === data.headerRow
				const isTotal = data.headerRow >= 0 && row === data.rows.length - 1
				cell.s = {
					font: {
						name: "Calibri",
						sz: row < 2 ? 14 : 11,
						bold: row < 2 || isHeader || isTotal,
						color: { rgb: isHeader ? "FFFFFF" : "203858" },
					},
					fill: {
						fgColor: {
							rgb: isHeader
								? "203858"
								: isTotal
									? "E4EBF5"
									: row > data.headerRow && row % 2 === 0
										? "F4F7FB"
										: "FFFFFF",
						},
					},
					alignment: {
						vertical: "center",
						horizontal: cell.t === "n" ? "right" : "left",
						wrapText: true,
					},
				}
			}
		}
		if (data.headerRow >= 0) {
			sheet["!autofilter"] = {
				ref: XLSX.utils.encode_range({
					s: { r: data.headerRow, c: 0 },
					e: { r: data.rows.length - 2, c: data.widths.length - 1 },
				}),
			}
			for (let row = data.headerRow + 1; row < data.rows.length; row++) {
				for (const column of data.numericColumns) {
					const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })]
					if (cell?.t === "n")
						cell.z =
							data.name === "Inventory Listing" && column === 8
								? "#,##0.####;[Red](#,##0.####)"
								: "#,##0.00;[Red](#,##0.00)"
				}
			}
		}
		XLSX.utils.book_append_sheet(workbook, sheet, data.name)
	}
	XLSX.writeFile(workbook, inventoryExportFileName(report, "xlsx"))
}

export function downloadInventoryCsv(report: InventoryListingReport) {
	const blob = new Blob([inventoryReportCsv(report)], { type: "text/csv;charset=utf-8" })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = inventoryExportFileName(report, "csv")
	document.body.appendChild(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

"use client"

import type { CSSProperties } from "react"

const FIXED_ROWS = 18

interface TableRow {
	entryDate: string
	referenceParNo: string
	receiptQty: string
	issueTransferDisposalQty: string
	issueTransferDisposalOfficeOfficer: string
	balanceQty: string
	amount: string
	remarks: string
}

interface PropertyCardPreviewProps {
	entityName: string
	fundCluster: string
	propertyPlantEquipment: string
	description: string
	propertyNumber: string
	propertyCardNo: string
	tableRows: TableRow[]
}

function fmtDate(value: string) {
	if (!value || value.trim() === "") return ""
	try {
		return new Date(value).toLocaleDateString("en-PH")
	} catch {
		return value
	}
}

function fmtInt(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return Number.isInteger(n) ? n.toString() : Math.round(n).toString()
}

function fmtAmount(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const BORDER = "1px solid #9ca3af"
const HEADER_BG = "#f3f4f6"

const thBase: CSSProperties = {
	border: BORDER,
	padding: "3px 4px",
	textAlign: "center",
	fontWeight: 600,
	backgroundColor: HEADER_BG,
	verticalAlign: "middle",
	lineHeight: "1.3",
}

const tdBase: CSSProperties = {
	border: BORDER,
	padding: "1px 4px",
	fontSize: "7.5pt",
	height: "7.2mm",
	overflowWrap: "anywhere",
	whiteSpace: "normal",
}

export function PropertyCardPreview({
	entityName,
	fundCluster,
	propertyPlantEquipment,
	description,
	propertyNumber,
	propertyCardNo,
	tableRows,
}: PropertyCardPreviewProps) {
	// Always render exactly FIXED_ROWS — data rows fill from top, rest are blank
	const rows: (TableRow | null)[] = Array.from(
		{ length: FIXED_ROWS },
		(_, i) => tableRows[i] ?? null
	)

	return (
		<>
			<style>{`
				@media print {
					.no-print { display: none !important; }
					body { background: white !important; }
					.pc-a4-page { box-shadow: none !important; margin: 0 !important; padding: 8mm 10mm !important; }
				}
				.pc-a4-page * { box-sizing: border-box; }
			`}</style>

			{/* Horizontal scroll wrapper so the modal is not clipped */}
			<div style={{ overflowX: "auto", width: "100%" }}>
				<div
					className="pc-a4-page bg-background border border-gray-300 shadow-sm"
					style={{
						width: "297mm",
						minHeight: "210mm",
						padding: "8mm 10mm",
						fontFamily: "Arial, sans-serif",
						fontSize: "8.5pt",
						display: "flex",
						flexDirection: "column",
					}}
				>
					{/* Appendix label */}
					<div style={{ textAlign: "right", fontSize: "7pt", color: "#666", marginBottom: "2mm" }}>
						Appendix 73
					</div>

					{/* Title */}
					<div
						style={{
							textAlign: "center",
							fontWeight: "bold",
							fontSize: "11pt",
							letterSpacing: "3px",
							marginBottom: "4mm",
						}}
					>
						PROPERTY CARD
					</div>

					{/* Header fields */}
					<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "3mm" }}>
						<tbody>
							<tr>
								<td style={{ width: "55%", paddingBottom: "2mm" }}>
									<span style={{ fontWeight: 600 }}>Entity Name:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "150px",
											paddingBottom: "1px",
										}}
									>
										{entityName}
									</span>
								</td>
								<td style={{ width: "45%", paddingBottom: "2mm" }}>
									<span style={{ fontWeight: 600 }}>Fund Cluster:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "120px",
											paddingBottom: "1px",
										}}
									>
										{fundCluster}
									</span>
								</td>
							</tr>
							<tr>
								<td colSpan={2} style={{ paddingBottom: "2mm" }}>
									<span style={{ fontWeight: 600 }}>Property, Plant and Equipment:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "200px",
											paddingBottom: "1px",
										}}
									>
										{propertyPlantEquipment}
									</span>
								</td>
							</tr>
							<tr>
								<td style={{ paddingBottom: "3mm" }}>
									<span style={{ fontWeight: 600 }}>Description:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "150px",
											paddingBottom: "1px",
										}}
									>
										{description}
									</span>
								</td>
								<td style={{ paddingBottom: "3mm" }}>
									<span style={{ fontWeight: 600 }}>Property Number:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "120px",
											paddingBottom: "1px",
										}}
									>
										{propertyNumber}
									</span>
								</td>
							</tr>
						</tbody>
					</table>

					{/* Movement table — fixed rows, fills the remainder of the A4 page */}
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: "8pt",
							tableLayout: "fixed",
							flex: 1,
						}}
					>
						<colgroup>
							<col style={{ width: "10%" }} />
							<col style={{ width: "13%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "22%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "11%" }} />
							<col style={{ width: "23%" }} />
						</colgroup>

						<thead>
							<tr>
								<th rowSpan={2} style={thBase}>
									Date
								</th>
								<th rowSpan={2} style={thBase}>
									Reference /<br />
									PAR No.
								</th>
								<th rowSpan={2} style={thBase}>
									Receipt
									<br />
									(Qty)
								</th>
								<th colSpan={2} style={{ ...thBase, verticalAlign: "bottom" }}>
									Issue / Transfer / Disposal
								</th>
								<th rowSpan={2} style={thBase}>
									Balance
									<br />
									(Qty)
								</th>
								<th rowSpan={2} style={thBase}>
									Amount
								</th>
								<th rowSpan={2} style={thBase}>
									Remarks
								</th>
							</tr>
							<tr>
								<th style={thBase}>Qty</th>
								<th style={thBase}>Office / Officer</th>
							</tr>
						</thead>

						<tbody>
							{rows.map((row, index) => (
								<tr key={index}>
									{/* Date */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtDate(row.entryDate) : ""}
									</td>
									{/* Reference / PAR No. */}
									<td style={tdBase}>{row ? (row.referenceParNo ?? "") : ""}</td>
									{/* Receipt Qty */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtInt(row.receiptQty) : ""}
									</td>
									{/* Issue Qty */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtInt(row.issueTransferDisposalQty) : ""}
									</td>
									{/* Office / Officer */}
									<td style={tdBase}>
										{row ? (row.issueTransferDisposalOfficeOfficer ?? "") : ""}
									</td>
									{/* Balance Qty */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtInt(row.balanceQty) : ""}
									</td>
									{/* Amount */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.amount) : ""}
									</td>
									{/* Remarks */}
									<td style={tdBase}>{row ? (row.remarks ?? "") : ""}</td>
								</tr>
							))}
						</tbody>
					</table>

					{/* Footer */}
					<div
						style={{
							marginTop: "3mm",
							display: "flex",
							justifyContent: "space-between",
							fontSize: "7pt",
							color: "#555",
						}}
					>
						<span>Document No.: {propertyCardNo || "—"}</span>
						<span>Page 1 of 1</span>
					</div>
				</div>
			</div>
		</>
	)
}

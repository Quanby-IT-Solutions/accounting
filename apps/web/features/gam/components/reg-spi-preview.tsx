"use client"

import type { CSSProperties } from "react"

const FIXED_ROWS = 15

interface EntryRow {
	entryDate: string
	reference: string
	iicRrspNo: string
	semiExpendablePropertyNo: string
	itemDescription: string
	estimatedUsefulLife: string
	issuedQty: string
	issuedOfficeOfficer: string
	returnedQty: string
	returnedOfficeOfficer: string
	reissuedQty: string
	reissuedOfficeOfficer: string
	disposedQty: string
	balance: string
	amount: string
	remarks: string
}

interface RegSpiPreviewProps {
	entityName: string
	semiExpendableProperty: string
	fundCluster: string
	sheetNumber: string
	regSpiNo: string
	entries: EntryRow[]
}

function fmtDate(value: string) {
	if (!value || value.trim() === "") return ""
	try {
		return new Date(value).toLocaleDateString("en-PH")
	} catch {
		return value
	}
}

function fmtQty(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n === 0 ? "" : Number.isInteger(n) ? n.toString() : n.toFixed(2)
}

function fmtAmount(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n === 0
		? ""
		: n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const BORDER = "1px solid #9ca3af"
const HEADER_BG = "#f3f4f6"

const thBase: CSSProperties = {
	border: BORDER,
	padding: "2px 3px",
	textAlign: "center",
	fontWeight: 600,
	backgroundColor: HEADER_BG,
	verticalAlign: "middle",
	lineHeight: "1.2",
	fontSize: "6pt",
}

const tdBase: CSSProperties = {
	border: BORDER,
	padding: "1px 3px",
	fontSize: "6.5pt",
	height: "6.5mm",
	overflowWrap: "anywhere",
	whiteSpace: "normal",
}

export function RegSpiPreview({
	entityName,
	semiExpendableProperty,
	fundCluster,
	sheetNumber,
	regSpiNo,
	entries,
}: RegSpiPreviewProps) {
	const rows: (EntryRow | null)[] = Array.from({ length: FIXED_ROWS }, (_, i) => entries[i] ?? null)

	return (
		<>
			<style>{`
				@media print {
					.no-print { display: none !important; }
					body { background: white !important; }
					.regspi-a4-page { box-shadow: none !important; margin: 0 !important; padding: 8mm 10mm !important; }
				}
				.regspi-a4-page * { box-sizing: border-box; }
			`}</style>

			<div style={{ overflowX: "auto", width: "100%" }}>
				<div
					className="regspi-a4-page bg-background border border-gray-300 shadow-sm"
					style={{
						width: "297mm",
						minHeight: "210mm",
						padding: "8mm 10mm",
						fontFamily: "Arial, sans-serif",
						fontSize: "7.5pt",
						display: "flex",
						flexDirection: "column",
					}}
				>
					{/* Appendix label */}
					<div
						style={{ textAlign: "right", fontSize: "6.5pt", color: "#666", marginBottom: "2mm" }}
					>
						Appendix 68
					</div>

					{/* Title */}
					<div
						style={{
							textAlign: "center",
							fontWeight: "bold",
							fontSize: "10pt",
							letterSpacing: "2px",
							marginBottom: "3mm",
						}}
					>
						REGISTRY OF SEMI-EXPENDABLE PROPERTY ISSUED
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
								<td style={{ paddingBottom: "3mm" }}>
									<span style={{ fontWeight: 600 }}>Semi-Expendable Property:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "140px",
											paddingBottom: "1px",
										}}
									>
										{semiExpendableProperty}
									</span>
								</td>
								<td style={{ paddingBottom: "3mm" }}>
									<span style={{ fontWeight: 600 }}>Sheet Number:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "80px",
											paddingBottom: "1px",
										}}
									>
										{sheetNumber}
									</span>
								</td>
							</tr>
						</tbody>
					</table>

					{/* Entry table */}
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: "6.5pt",
							tableLayout: "fixed",
							flex: 1,
						}}
					>
						<colgroup>
							{/* Date */}
							<col style={{ width: "5.5%" }} />
							{/* Reference */}
							<col style={{ width: "6%" }} />
							{/* IIC/RRSP No */}
							<col style={{ width: "6.5%" }} />
							{/* Semi-Expendable Property No */}
							<col style={{ width: "7%" }} />
							{/* Item Description */}
							<col style={{ width: "10%" }} />
							{/* Est. Useful Life */}
							<col style={{ width: "5.5%" }} />
							{/* Issued Qty */}
							<col style={{ width: "4.5%" }} />
							{/* Issued Office/Officer */}
							<col style={{ width: "9%" }} />
							{/* Returned Qty */}
							<col style={{ width: "4.5%" }} />
							{/* Returned Office/Officer */}
							<col style={{ width: "9%" }} />
							{/* Reissued Qty */}
							<col style={{ width: "4.5%" }} />
							{/* Reissued Office/Officer */}
							<col style={{ width: "9%" }} />
							{/* Disposed Qty */}
							<col style={{ width: "5%" }} />
							{/* Balance */}
							<col style={{ width: "5%" }} />
							{/* Amount */}
							<col style={{ width: "6.5%" }} />
							{/* Remarks */}
							<col style={{ width: "7%" }} />
						</colgroup>

						<thead>
							<tr>
								<th rowSpan={2} style={thBase}>
									Date
								</th>
								<th rowSpan={2} style={thBase}>
									Refer-
									<br />
									ence
								</th>
								<th rowSpan={2} style={thBase}>
									IIC /<br />
									RRSP No.
								</th>
								<th rowSpan={2} style={thBase}>
									Semi-Exp.
									<br />
									Prop. No.
								</th>
								<th rowSpan={2} style={thBase}>
									Item
									<br />
									Description
								</th>
								<th rowSpan={2} style={thBase}>
									Est.
									<br />
									Useful Life
								</th>
								<th colSpan={2} style={{ ...thBase, verticalAlign: "bottom" }}>
									Issued
								</th>
								<th colSpan={2} style={{ ...thBase, verticalAlign: "bottom" }}>
									Returned
								</th>
								<th colSpan={2} style={{ ...thBase, verticalAlign: "bottom" }}>
									Reissued
								</th>
								<th rowSpan={2} style={thBase}>
									Disposed
									<br />
									(Qty.)
								</th>
								<th rowSpan={2} style={thBase}>
									Balance
								</th>
								<th rowSpan={2} style={thBase}>
									Amount
								</th>
								<th rowSpan={2} style={thBase}>
									Remarks
								</th>
							</tr>
							<tr>
								<th style={thBase}>Qty.</th>
								<th style={thBase}>
									Office /<br />
									Officer
								</th>
								<th style={thBase}>Qty.</th>
								<th style={thBase}>
									Office /<br />
									Officer
								</th>
								<th style={thBase}>Qty.</th>
								<th style={thBase}>
									Office /<br />
									Officer
								</th>
							</tr>
						</thead>

						<tbody>
							{rows.map((row, index) => (
								<tr key={index}>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtDate(row.entryDate) : ""}
									</td>
									<td style={tdBase}>{row ? row.reference : ""}</td>
									<td style={tdBase}>{row ? row.iicRrspNo : ""}</td>
									<td style={tdBase}>{row ? row.semiExpendablePropertyNo : ""}</td>
									<td style={tdBase}>{row ? row.itemDescription : ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? row.estimatedUsefulLife : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.issuedQty) : ""}
									</td>
									<td style={tdBase}>{row ? row.issuedOfficeOfficer : ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.returnedQty) : ""}
									</td>
									<td style={tdBase}>{row ? row.returnedOfficeOfficer : ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.reissuedQty) : ""}
									</td>
									<td style={tdBase}>{row ? row.reissuedOfficeOfficer : ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.disposedQty) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.balance) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.amount) : ""}
									</td>
									<td style={tdBase}>{row ? row.remarks : ""}</td>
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
							fontSize: "6.5pt",
							color: "#555",
						}}
					>
						<span>Document No.: {regSpiNo || "—"}</span>
						<span>Page 1 of 1</span>
					</div>
				</div>
			</div>
		</>
	)
}

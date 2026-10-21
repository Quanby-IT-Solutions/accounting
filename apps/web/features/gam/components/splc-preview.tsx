"use client"

import { useState, type CSSProperties } from "react"

const FIXED_ROWS = 12

type SplcEntryRow = {
	entryDate: string
	reference: string
	receiptQty: string
	unitCost: string
	totalCost: string
	issuesTransfersAdjustments: string
	accumulatedImpairmentLosses: string
	adjustedCost: string
	natureOfRepair: string
	amount: string
}

export type SplcPreviewProps = {
	entityName: string
	fundCluster: string
	semiExpendableProperty: string
	semiExpendablePropertyNumber?: string
	description: string
	uacsObjectCode?: string
	repairHistory?: string
	entries: SplcEntryRow[]
	onEditEntry?: (entryIndex: number) => void
	onDeleteEntry?: (entryIndex: number) => void
	activeEntryIndex?: number | null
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

const BORDER = "1px solid #222"
const HEADER_BG = "#efefef"

const thBase: CSSProperties = {
	border: BORDER,
	padding: "2px 3px",
	textAlign: "center",
	fontWeight: 700,
	backgroundColor: HEADER_BG,
	verticalAlign: "middle",
	lineHeight: "1.2",
	fontSize: "7pt",
}

const tdBase: CSSProperties = {
	border: BORDER,
	padding: "1px 3px",
	fontSize: "7pt",
	height: "7mm",
	overflowWrap: "anywhere",
	whiteSpace: "normal",
}

export function SplcPreview({
	entityName,
	fundCluster,
	semiExpendableProperty,
	semiExpendablePropertyNumber,
	description,
	uacsObjectCode,
	repairHistory,
	entries,
	onEditEntry,
	onDeleteEntry,
	activeEntryIndex,
}: SplcPreviewProps) {
	const [hoveredEntryIndex, setHoveredEntryIndex] = useState<number | null>(null)
	const rows: (SplcEntryRow | null)[] = Array.from(
		{ length: FIXED_ROWS },
		(_, index) => entries[index] ?? null
	)

	return (
		<div style={{ overflowX: "auto", width: "100%" }}>
			<div
				className="splc-a4-page bg-background border border-gray-300 shadow-sm"
				style={{
					width: "297mm",
					minHeight: "210mm",
					padding: "8mm 10mm",
					fontFamily: "Arial, sans-serif",
					fontSize: "8pt",
					display: "flex",
					flexDirection: "column",
				}}
			>
				<div
					style={{ textAlign: "center", fontWeight: 700, fontSize: "11pt", marginBottom: "5mm" }}
				>
					SEMI-EXPENDABLE PROPERTY LEDGER CARD
				</div>

				<table
					style={{
						width: "100%",
						borderCollapse: "collapse",
						marginBottom: "4mm",
						tableLayout: "fixed",
					}}
				>
					<colgroup>
						<col style={{ width: "8%" }} />
						<col style={{ width: "13%" }} />
						<col style={{ width: "8%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "11%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "11%" }} />
						<col style={{ width: "12%" }} />
					</colgroup>
					<tbody>
						<tr>
							<td colSpan={7} style={{ borderBottom: BORDER, padding: "1mm 0" }}>
								<span style={{ fontWeight: 700 }}>Entity Name : </span>
								{entityName}
							</td>
							<td colSpan={3} style={{ borderBottom: BORDER, padding: "1mm 0 1mm 6mm" }}>
								<span style={{ fontWeight: 700 }}>Fund Cluster: </span>
								{fundCluster}
							</td>
						</tr>
						<tr>
							<td colSpan={7} style={{ borderBottom: BORDER, padding: "1mm 0" }}>
								<span style={{ fontWeight: 700 }}>Semi-expendable Property : </span>
								{semiExpendableProperty}
							</td>
							<td colSpan={3} style={{ borderBottom: BORDER, padding: "1mm 0 1mm 6mm" }}>
								<span style={{ fontWeight: 700 }}>Semi-expendable Property Number: </span>
								{semiExpendablePropertyNumber ?? ""}
							</td>
						</tr>
						<tr>
							<td colSpan={5} style={{ borderBottom: BORDER, padding: "1mm 0" }}>
								<span style={{ fontWeight: 700 }}>Description : </span>
								{description}
							</td>
							<td colSpan={3} style={{ borderBottom: BORDER, padding: "1mm 0 1mm 6mm" }}>
								<span style={{ fontWeight: 700 }}>UACS Object Code: </span>
								{uacsObjectCode ?? ""}
							</td>
							<td style={{ borderBottom: BORDER, padding: "1mm 0 1mm 6mm" }}>
								<span style={{ fontWeight: 700 }}>Repair History: </span>
								{repairHistory ?? ""}
							</td>
							<td style={{ borderBottom: BORDER, padding: "1mm 0" }} />
						</tr>
					</tbody>
				</table>

				<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", flex: 1 }}>
					<colgroup>
						<col style={{ width: "8%" }} />
						<col style={{ width: "13%" }} />
						<col style={{ width: "8%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "11%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "11%" }} />
						<col style={{ width: "12%" }} />
					</colgroup>
					<thead>
						<tr>
							<th rowSpan={2} style={thBase}>
								Date
							</th>
							<th rowSpan={2} style={thBase}>
								Reference
							</th>
							<th colSpan={3} style={thBase}>
								Receipt
							</th>
							<th rowSpan={2} style={thBase}>
								Issues / Transfers /<br />
								Adjustments
							</th>
							<th rowSpan={2} style={thBase}>
								Accumulated
								<br />
								Impairment Losses
							</th>
							<th rowSpan={2} style={thBase}>
								Adjusted Cost
							</th>
							<th colSpan={2} style={thBase}>
								Repair History
							</th>
						</tr>
						<tr>
							<th style={thBase}>Qty.</th>
							<th style={thBase}>Unit Cost</th>
							<th style={thBase}>Total Cost</th>
							<th style={thBase}>Nature of Repair</th>
							<th style={thBase}>Amount</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row, index) => {
							const hasEntry = row !== null
							const isHovered = hoveredEntryIndex === index
							const isActive = activeEntryIndex === index

							return (
								<tr
									key={index}
									onMouseEnter={() => {
										if (hasEntry) setHoveredEntryIndex(index)
									}}
									onMouseLeave={() => {
										if (hoveredEntryIndex === index) setHoveredEntryIndex(null)
									}}
									style={isActive ? { backgroundColor: "#fff8e1" } : undefined}
								>
									<td style={{ ...tdBase, textAlign: "center", position: "relative" }}>
										{row ? fmtDate(row.entryDate) : ""}
										{hasEntry && isHovered ? (
											<span
												style={{
													position: "absolute",
													top: "1px",
													right: "1px",
													display: "flex",
													gap: "2px",
												}}
											>
												{onEditEntry ? (
													<button
														type="button"
														onClick={() => onEditEntry(index)}
														style={{
															fontSize: "6.5pt",
															lineHeight: 1,
															padding: "2px 4px",
															border: "1px solid #475569",
															backgroundColor: "#f8fafc",
															cursor: "pointer",
														}}
													>
														Edit
													</button>
												) : null}
												{onDeleteEntry ? (
													<button
														type="button"
														onClick={() => onDeleteEntry(index)}
														style={{
															fontSize: "6.5pt",
															lineHeight: 1,
															padding: "2px 4px",
															border: "1px solid #b91c1c",
															backgroundColor: "#fef2f2",
															color: "#b91c1c",
															cursor: "pointer",
														}}
													>
														Delete
													</button>
												) : null}
											</span>
										) : null}
									</td>
									<td style={tdBase}>{row?.reference ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtQty(row.receiptQty) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.unitCost) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.totalCost) : ""}
									</td>
									<td style={tdBase}>{row?.issuesTransfersAdjustments ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.accumulatedImpairmentLosses) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.adjustedCost) : ""}
									</td>
									<td style={tdBase}>{row?.natureOfRepair ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.amount) : ""}
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			</div>
		</div>
	)
}

"use client"

import type { CSSProperties } from "react"

const FIXED_ROWS = 15

interface PPELCPreviewProps {
	entityName: string
	fundCluster: string
	propertyPlantEquipment: string
	description: string
	objectAccountCode: string
	estimatedUsefulLife: string
	rateOfDepreciation: string
	entryDate: string
	reference: string
	qty: string
	receiptQty: string
	unitCost: string
	totalCost: string
	accumulatedDepreciation: string
	accumulatedImpairmentLosses: string
	adjustmentsIssuesTransfer: string
	adjustedCost: string
	repairHistory: string
	natureOfRepair: string
	amount: string
	ppelcNo: string
}

function fmtDate(value: string) {
	if (!value || value.trim() === "") return ""
	try {
		return new Date(value).toLocaleDateString("en-PH")
	} catch {
		return value
	}
}

function fmtAmount(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const BORDER = "1px solid #000"

const thBase: CSSProperties = {
	border: BORDER,
	padding: "3px 2px",
	textAlign: "center",
	fontWeight: 600,
	backgroundColor: "#f3f4f6",
	verticalAlign: "middle",
	fontSize: "7pt",
	lineHeight: "1.2",
}

const tdBase: CSSProperties = {
	border: BORDER,
	padding: "2px 3px",
	fontSize: "7pt",
	height: "6mm",
	overflowWrap: "anywhere",
	whiteSpace: "normal",
}

export function PPELCPreview({
	entityName,
	fundCluster,
	propertyPlantEquipment,
	description,
	objectAccountCode,
	estimatedUsefulLife,
	rateOfDepreciation,
	entryDate,
	reference,
	qty,
	receiptQty,
	unitCost,
	totalCost,
	accumulatedDepreciation,
	accumulatedImpairmentLosses,
	adjustmentsIssuesTransfer,
	adjustedCost,
	repairHistory,
	natureOfRepair,
	amount,
	ppelcNo,
}: PPELCPreviewProps) {
	const hasData =
		entryDate ||
		reference ||
		receiptQty ||
		unitCost ||
		totalCost ||
		accumulatedDepreciation ||
		accumulatedImpairmentLosses ||
		adjustedCost ||
		amount

	const rows = Array.from({ length: FIXED_ROWS }, (_, index) => {
		if (index === 0 && hasData) {
			return {
				entryDate,
				reference,
				qty,
				receiptQty,
				unitCost,
				totalCost,
				accumulatedDepreciation,
				accumulatedImpairmentLosses,
				adjustmentsIssuesTransfer,
				adjustedCost,
				natureOfRepair: natureOfRepair || repairHistory || "",
				amount,
			}
		}
		return null
	})

	return (
		<>
			<style>{`
				@media print {
					.no-print { display: none !important; }
					body { background: white !important; }
					.ppelc-a4-page { box-shadow: none !important; margin: 0 !important; padding: 6mm 8mm !important; }
				}
				.ppelc-a4-page * { box-sizing: border-box; }
			`}</style>

			<div style={{ overflowX: "auto", width: "100%" }}>
				<div
					className="ppelc-a4-page bg-background"
					style={{
						width: "297mm",
						minHeight: "210mm",
						padding: "6mm 8mm",
						fontFamily: "Arial, sans-serif",
						fontSize: "8pt",
						display: "flex",
						flexDirection: "column",
					}}
				>
					{/* Appendix label */}
					<div style={{ textAlign: "right", fontSize: "7pt", color: "#666", marginBottom: "1mm" }}>
						Appendix 74
					</div>

					{/* Title - Centered, Bold, All Caps */}
					<div
						style={{
							textAlign: "center",
							fontWeight: "bold",
							fontSize: "10pt",
							letterSpacing: "1px",
							marginBottom: "3mm",
						}}
					>
						PROPERTY, PLANT AND EQUIPMENT LEDGER CARD
					</div>

					{/* Entity Name & Fund Cluster Row */}
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							marginBottom: "3mm",
							paddingBottom: "2mm",
						}}
					>
						<div style={{ flex: 1 }}>
							<span style={{ fontWeight: 600 }}>Entity Name: </span>
							<span
								style={{
									borderBottom: "1px solid #000",
									display: "inline-block",
									minWidth: "200px",
									paddingBottom: "1px",
								}}
							>
								{entityName}
							</span>
						</div>
						<div style={{ flex: 1, textAlign: "right" }}>
							<span style={{ fontWeight: 600 }}>Fund Cluster: </span>
							<span
								style={{
									borderBottom: "1px solid #000",
									display: "inline-block",
									minWidth: "150px",
									paddingBottom: "1px",
								}}
							>
								{fundCluster}
							</span>
						</div>
					</div>

					{/* Specification Grid - Top Box with Border */}
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							marginBottom: "2mm",
							border: BORDER,
						}}
					>
						<tbody>
							<tr>
								{/* Left Column - 75% */}
								<td
									style={{
										width: "75%",
										borderRight: BORDER,
										padding: "3mm",
										verticalAlign: "top",
									}}
								>
									{/* Property, Plant and Equipment */}
									<div style={{ marginBottom: "2mm" }}>
										<span style={{ fontWeight: 600 }}>Property, Plant and Equipment: </span>
										<span
											style={{
												borderBottom: "1px solid #000",
												display: "inline-block",
												minWidth: "250px",
												paddingBottom: "1px",
											}}
										>
											{propertyPlantEquipment}
										</span>
									</div>
									{/* Description */}
									<div>
										<span style={{ fontWeight: 600 }}>Description: </span>
										<span
											style={{
												borderBottom: "1px solid #000",
												display: "inline-block",
												minWidth: "300px",
												paddingBottom: "1px",
											}}
										>
											{description}
										</span>
									</div>
								</td>
								{/* Right Column - 25% */}
								<td
									style={{
										width: "25%",
										padding: "3mm",
										verticalAlign: "top",
									}}
								>
									{/* Object Account Code */}
									<div style={{ marginBottom: "2mm" }}>
										<span style={{ fontWeight: 600 }}>Object Account Code: </span>
										<span
											style={{
												borderBottom: "1px solid #000",
												display: "block",
												minWidth: "80px",
												paddingBottom: "1px",
											}}
										>
											{objectAccountCode}
										</span>
									</div>
									{/* Estimated Useful Life */}
									<div style={{ marginBottom: "2mm" }}>
										<span style={{ fontWeight: 600 }}>Estimated Useful Life: </span>
										<span
											style={{
												borderBottom: "1px solid #000",
												display: "inline-block",
												minWidth: "40px",
												paddingBottom: "1px",
											}}
										>
											{estimatedUsefulLife}
										</span>
									</div>
									{/* Rate of Depreciation */}
									<div>
										<span style={{ fontWeight: 600 }}>Rate of Depreciation: </span>
										<span
											style={{
												borderBottom: "1px solid #000",
												display: "inline-block",
												minWidth: "50px",
												paddingBottom: "1px",
											}}
										>
											{rateOfDepreciation}
										</span>
									</div>
								</td>
							</tr>
						</tbody>
					</table>

					{/* Transaction Table */}
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: "7pt",
							tableLayout: "fixed",
							border: BORDER,
						}}
					>
						<colgroup>
							<col style={{ width: "9%" }} />
							<col style={{ width: "10%" }} />
							<col style={{ width: "5%" }} />
							<col style={{ width: "6%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "10%" }} />
							<col style={{ width: "8%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "8%" }} />
						</colgroup>

						{/* Header Row */}
						<thead>
							<tr>
								<th rowSpan={2} style={{ ...thBase, width: "9%" }}>
									Date
								</th>
								<th rowSpan={2} style={{ ...thBase, width: "10%" }}>
									Reference
								</th>
								<th colSpan={3} style={{ ...thBase, width: "18%" }}>
									Receipt
								</th>
								<th rowSpan={2} style={{ ...thBase, width: "9%" }}>
									Accumulated
									<br />
									Depreciation
								</th>
								<th rowSpan={2} style={{ ...thBase, width: "9%" }}>
									Accumulated
									<br />
									Impairment
									<br />
									Losses
								</th>
								<th rowSpan={2} style={{ ...thBase, width: "10%" }}>
									Issues / Transfer
									<br />/ Adjustment/s
								</th>
								<th rowSpan={2} style={{ ...thBase, width: "8%" }}>
									Adjusted
									<br />
									Cost
								</th>
								<th colSpan={2} style={{ ...thBase, width: "17%" }}>
									Repair History
								</th>
							</tr>
							{/* Sub-header Row */}
							<tr>
								<th style={{ ...thBase, width: "5%" }}>Qty</th>
								<th style={{ ...thBase, width: "6%" }}>Unit Cost</th>
								<th style={{ ...thBase, width: "7%" }}>Total Cost</th>
								<th style={{ ...thBase, width: "9%" }}>Nature of Repair</th>
								<th style={{ ...thBase, width: "8%" }}>Amount</th>
							</tr>
						</thead>

						<tbody>
							{rows.map((row, index) => (
								<tr key={index}>
									{/* Date */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtDate(row.entryDate) : ""}
									</td>
									{/* Reference */}
									<td style={tdBase}>{row ? row.reference : ""}</td>
									{/* Receipt Qty */}
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? row.qty || row.receiptQty : ""}
									</td>
									{/* Unit Cost */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.unitCost) : ""}
									</td>
									{/* Total Cost */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.totalCost) : ""}
									</td>
									{/* Accumulated Depreciation */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.accumulatedDepreciation) : ""}
									</td>
									{/* Accumulated Impairment Losses */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.accumulatedImpairmentLosses) : ""}
									</td>
									{/* Issues/Transfer/Adjustment */}
									<td style={tdBase}>{row ? row.adjustmentsIssuesTransfer : ""}</td>
									{/* Adjusted Cost */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.adjustedCost) : ""}
									</td>
									{/* Nature of Repair */}
									<td style={tdBase}>{row ? row.natureOfRepair : ""}</td>
									{/* Amount */}
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.amount) : ""}
									</td>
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
						<span>Document No.: {ppelcNo || "—"}</span>
						<span>Page 1 of 1</span>
					</div>
				</div>
			</div>
		</>
	)
}

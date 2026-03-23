import React from "react"

const FIXED_ROWS = 14

type IcsPreviewProps = {
	entityName?: string
	fundCluster?: string
	icsNo?: string
	quantity?: string
	unit?: string
	unitCost?: string
	totalCost?: string
	description?: string
	inventoryItemNo?: string
	estimatedUsefulLife?: string
	receivedFromName?: string
	receivedFromPosition?: string
	receivedFromDate?: string
	receivedByName?: string
	receivedByPosition?: string
	receivedByDate?: string
}

function fmtDate(value?: string) {
	if (!value || value.trim() === "") return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtAmount(value?: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function IcsPreview({
	entityName = "",
	fundCluster = "",
	icsNo = "",
	quantity = "",
	unit = "",
	unitCost = "",
	totalCost = "",
	description = "",
	inventoryItemNo = "",
	estimatedUsefulLife = "",
	receivedFromName = "",
	receivedFromPosition = "",
	receivedFromDate = "",
	receivedByName = "",
	receivedByPosition = "",
	receivedByDate = "",
}: IcsPreviewProps) {
	const cell = "border border-gray-800 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-800 px-1 py-0.5 text-[7pt] font-semibold text-center bg-gray-50"

	const hasData = Boolean(quantity || unit || unitCost || totalCost || description || inventoryItemNo || estimatedUsefulLife)

	return (
		<div
			style={{
				width: "210mm",
				minHeight: "297mm",
				padding: "12mm 14mm",
				fontFamily: "Arial, sans-serif",
				fontSize: "7.5pt",
				backgroundColor: "#fff",
				boxSizing: "border-box",
			}}
		>
			{/* Appendix label */}
			<div style={{ textAlign: "right", marginBottom: "2px", fontSize: "7pt", fontStyle: "italic" }}>
				Appendix 59
			</div>

			{/* Title header */}
			<div style={{ textAlign: "center", marginBottom: "8px" }}>
				<div style={{ fontSize: "8pt", fontWeight: "bold" }}>Department of Education</div>
				<div style={{ fontSize: "8pt", fontWeight: "bold" }}>Central Office</div>
				<div style={{ fontSize: "11pt", fontWeight: "bold", letterSpacing: "0.5px", marginTop: "4px" }}>
					INVENTORY CUSTODIAN SLIP
				</div>
			</div>

			{/* Entity Name / Fund Cluster / ICS No. */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "6px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "2px 0" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name: </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "150px", minHeight: "14px" }}>
								{entityName || "\u00a0"}
							</span>
						</td>
						<td style={{ width: "50%", padding: "2px 0" }} />
					</tr>
					<tr>
						<td style={{ padding: "2px 0" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster : </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "130px", minHeight: "14px" }}>
								{fundCluster || "\u00a0"}
							</span>
						</td>
						<td style={{ padding: "2px 0", textAlign: "right" }}>
							<span style={{ fontWeight: "bold" }}>ICS No : </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "100px", minHeight: "14px" }}>
								{icsNo || "\u00a0"}
							</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* Main table */}
			<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt", border: "1px solid #000" }}>
				<thead>
					<tr>
						<th className={th} rowSpan={2} style={{ width: "9%", verticalAlign: "middle" }}>Quantity</th>
						<th className={th} rowSpan={2} style={{ width: "8%", verticalAlign: "middle" }}>Unit</th>
						<th className={th} colSpan={2} style={{ width: "24%" }}>Amount</th>
						<th className={th} rowSpan={2} style={{ width: "33%", verticalAlign: "middle" }}>Description</th>
						<th className={th} rowSpan={2} style={{ width: "13%", verticalAlign: "middle" }}>Inventory Item No.</th>
						<th className={th} rowSpan={2} style={{ width: "13%", verticalAlign: "middle" }}>Estimated Useful Life</th>
					</tr>
					<tr>
						<th className={th} style={{ width: "12%" }}>Unit Cost</th>
						<th className={th} style={{ width: "12%" }}>Total Cost</th>
					</tr>
				</thead>
				<tbody>
					{/* Data row */}
					{hasData && (
						<tr style={{ height: "16px" }}>
							<td className={cell} style={{ textAlign: "center" }}>{quantity || "\u00a0"}</td>
							<td className={cell} style={{ textAlign: "center" }}>{unit || "\u00a0"}</td>
							<td className={cell} style={{ textAlign: "right" }}>{fmtAmount(unitCost) || "\u00a0"}</td>
							<td className={cell} style={{ textAlign: "right" }}>{fmtAmount(totalCost) || "\u00a0"}</td>
							<td className={cell}>{description || "\u00a0"}</td>
							<td className={cell}>{inventoryItemNo || "\u00a0"}</td>
							<td className={cell}>{estimatedUsefulLife || "\u00a0"}</td>
						</tr>
					)}
					{/* Empty rows */}
					{Array.from({ length: Math.max(0, FIXED_ROWS - (hasData ? 1 : 0)) }).map((_, i) => (
						<tr key={i} style={{ height: "16px" }}>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
						</tr>
					))}
					{/* Accountability note row */}
					<tr>
						<td
							colSpan={7}
							style={{
								border: "1px solid #000",
								padding: "4px 6px",
								fontSize: "6.5pt",
								fontWeight: "bold",
								lineHeight: "1.4",
							}}
						>
							Accountability over Semi-expendable Property. Inventory Custodian Slip (ICS) shall be issued to end-user of Semi-expendable Property to establish accountability. Accountability shall be extinguished upon return of the item to the Asset Management Division (AMD) or in case of loss, upon approval of the relief from property accountability.
						</td>
					</tr>
					{/* Extra blank row after note */}
					<tr style={{ height: "16px" }}>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
						<td className={cell}>&nbsp;</td>
					</tr>
				</tbody>
			</table>

			{/* Signatory section */}
			<table
				style={{
					width: "100%",
					borderCollapse: "collapse",
					fontSize: "7pt",
					border: "1px solid #000",
					borderTop: "none",
				}}
			>
				<tbody>
					<tr>
						{/* Received from */}
						<td
							style={{
								width: "50%",
								padding: "8px 10px 6px",
								borderRight: "1px solid #000",
								verticalAlign: "top",
							}}
						>
							<div style={{ marginBottom: "24px" }}>Received from:</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{receivedFromName || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Signature Over Printed Name
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{receivedFromPosition || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Position/Office
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{fmtDate(receivedFromDate) || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt" }}>
								Date
							</div>
						</td>

						{/* Received by */}
						<td
							style={{
								width: "50%",
								padding: "8px 10px 6px",
								verticalAlign: "top",
							}}
						>
							<div style={{ marginBottom: "24px" }}>Received by:</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{receivedByName || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Signature Over Printed Name
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{receivedByPosition || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Position/Office
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{fmtDate(receivedByDate) || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt" }}>
								Date
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}

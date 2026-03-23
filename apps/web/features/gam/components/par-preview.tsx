import React from "react"

const FIXED_ROWS = 18

type ParPreviewProps = {
	entityName?: string
	fundCluster?: string
	parNo?: string
	quantity?: string
	unit?: string
	description?: string
	propertyNumber?: string
	dateAcquired?: string
	amount?: string
	receivedByName?: string
	receivedByPosition?: string
	receivedByDate?: string
	issuedByName?: string
	issuedByPosition?: string
	issuedByDate?: string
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

export function ParPreview({
	entityName = "",
	fundCluster = "",
	parNo = "",
	quantity = "",
	unit = "",
	description = "",
	propertyNumber = "",
	dateAcquired = "",
	amount = "",
	receivedByName = "",
	receivedByPosition = "",
	receivedByDate = "",
	issuedByName = "",
	issuedByPosition = "",
	issuedByDate = "",
}: ParPreviewProps) {
	const cell = "border border-gray-800 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-800 px-1 py-0.5 text-[7pt] font-semibold text-center bg-gray-50"

	const hasData = Boolean(quantity || unit || description || propertyNumber || dateAcquired || amount)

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
			<div style={{ textAlign: "right", marginBottom: "4px", fontSize: "7pt", fontStyle: "italic" }}>
				Appendix 71
			</div>

			{/* Title */}
			<div style={{ textAlign: "center", marginBottom: "8px" }}>
				<div style={{ fontSize: "10pt", fontWeight: "bold", letterSpacing: "0.5px" }}>
					PROPERTY ACKNOWLEDGMENT RECEIPT
				</div>
			</div>

			{/* Entity Name & Fund Cluster / PAR No. */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "6px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "2px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name : </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "140px", minHeight: "14px" }}>
								{entityName || "\u00a0"}
							</span>
						</td>
						<td style={{ width: "50%", padding: "2px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "80px", minHeight: "14px" }}>
								{fundCluster || "\u00a0"}
							</span>
						</td>
					</tr>
					<tr>
						<td style={{ padding: "2px 2px" }} />
						<td style={{ padding: "2px 2px" }}>
							<span style={{ fontWeight: "bold" }}>PAR No. </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "100px", minHeight: "14px" }}>
								{parNo || "\u00a0"}
							</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* Main table */}
			<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt", border: "1px solid #000" }}>
				<thead>
					<tr>
						<th className={th} style={{ width: "10%" }}>Quantity</th>
						<th className={th} style={{ width: "8%" }}>Unit</th>
						<th className={th} style={{ width: "36%" }}>Description</th>
						<th className={th} style={{ width: "18%" }}>Property Number</th>
						<th className={th} style={{ width: "14%" }}>Date Acquired</th>
						<th className={th} style={{ width: "14%" }}>Amount</th>
					</tr>
				</thead>
				<tbody>
					{/* Data row */}
					{hasData && (
						<tr style={{ height: "16px" }}>
							<td className={cell} style={{ textAlign: "center" }}>{quantity || "\u00a0"}</td>
							<td className={cell} style={{ textAlign: "center" }}>{unit || "\u00a0"}</td>
							<td className={cell}>{description || "\u00a0"}</td>
							<td className={cell}>{propertyNumber || "\u00a0"}</td>
							<td className={cell}>{fmtDate(dateAcquired) || "\u00a0"}</td>
							<td className={cell} style={{ textAlign: "right" }}>{fmtAmount(amount) || "\u00a0"}</td>
						</tr>
					)}
					{/* Remaining empty rows up to FIXED_ROWS */}
					{Array.from({ length: Math.max(0, FIXED_ROWS - (hasData ? 1 : 0)) }).map((_, i) => (
						<tr key={i} style={{ height: "16px" }}>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
							<td className={cell}>&nbsp;</td>
						</tr>
					))}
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
						{/* Received by */}
						<td
							style={{
								width: "50%",
								padding: "8px 10px 6px",
								borderRight: "1px solid #000",
								verticalAlign: "top",
							}}
						>
							<div style={{ fontWeight: "bold", marginBottom: "24px" }}>Received by:</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{receivedByName || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Signatue over Printed Name of End User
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

						{/* Issued by */}
						<td
							style={{
								width: "50%",
								padding: "8px 10px 6px",
								verticalAlign: "top",
							}}
						>
							<div style={{ fontWeight: "bold", marginBottom: "24px" }}>Issued by:</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{issuedByName || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Signatue over Printed Name of Supply and/or Property Custodian
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{issuedByPosition || "\u00a0"}
							</div>
							<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "12px" }}>
								Position/Office
							</div>
							<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
								{fmtDate(issuedByDate) || "\u00a0"}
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

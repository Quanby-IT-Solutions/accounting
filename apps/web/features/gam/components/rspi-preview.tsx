import React from "react"

type RspiLine = {
	icsNo?: string
	responsibilityCenterCode?: string
	semiExpendablePropertyNo?: string
	itemDescription?: string
	unit?: string
	quantityIssued: string
	unitCost: string
	amount: string
}

type RspiPreviewProps = {
	entityName?: string
	fundCluster?: string
	serialNo?: string
	reportDate?: string
	certifiedBy?: string
	postedBy?: string
	certificationDate?: string
	rspiNo?: string
	lines: RspiLine[]
}

const FIXED_ROWS = 10

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtNum(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function RspiPreview({
	entityName = "",
	fundCluster = "",
	serialNo = "",
	reportDate = "",
	certifiedBy = "",
	postedBy = "",
	certificationDate = "",
	rspiNo = "Auto-generated",
	lines,
}: RspiPreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => lines[i] ?? null)

	const totalAmount = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0)

	const cell = "border border-gray-400 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-400 px-1 py-0.5 text-[7pt] font-semibold text-center"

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
			{/* Title */}
			<div style={{ textAlign: "center", marginBottom: "6px" }}>
				<div style={{ fontSize: "10pt", fontWeight: "bold", letterSpacing: "0.5px" }}>
					REPORT OF SEMI-EXPENDABLE PROPERTY ISSUED (RSPI)
				</div>
			</div>

			{/* Header info */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "6px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name: </span>{entityName || "\u00a0"}
						</td>
						<td style={{ width: "50%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>{fundCluster || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Serial No.: </span>{serialNo || "\u00a0"}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Date: </span>{fmtDate(reportDate) || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td colSpan={2} style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>RSPI No.: </span>{rspiNo}
						</td>
					</tr>
				</tbody>
			</table>

			{/* Section header row */}
			<div style={{ overflowX: "auto" }}>
				<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
					<colgroup>
						<col style={{ width: "14%" }} />
						<col style={{ width: "12%" }} />
						<col style={{ width: "14%" }} />
						<col style={{ width: "28%" }} />
						<col style={{ width: "8%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "12%" }} />
					</colgroup>
					<thead>
						<tr>
							<th className={th} colSpan={6} style={{ backgroundColor: "#f0f0f0" }}>
								To be filled by the Property and/or Supply Division/Unit
							</th>
							<th className={th} colSpan={2} style={{ backgroundColor: "#e8e8e8" }}>
								To be filled out by the Accounting Division/Unit
							</th>
						</tr>
						<tr>
							<th className={th}>ICS No.</th>
							<th className={th}>Responsibility Center Code</th>
							<th className={th}>Semi-expendable Property No.</th>
							<th className={th}>Item Description</th>
							<th className={th}>Unit</th>
							<th className={th}>Quantity Issued</th>
							<th className={th}>Unit Cost</th>
							<th className={th}>Amount</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((line, idx) => (
							<tr key={idx} style={{ height: "18px" }}>
								<td className={cell}>{line?.icsNo || "\u00a0"}</td>
								<td className={cell}>{line?.responsibilityCenterCode || "\u00a0"}</td>
								<td className={cell}>{line?.semiExpendablePropertyNo || "\u00a0"}</td>
								<td className={cell}>{line?.itemDescription || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "center" }}>{line?.unit || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.quantityIssued) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.unitCost) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.amount) : "\u00a0"}</td>
							</tr>
						))}
						<tr>
							<td className={cell} colSpan={7} style={{ textAlign: "right", fontWeight: "bold" }}>
								TOTAL
							</td>
							<td className={cell} style={{ textAlign: "right", fontWeight: "bold" }}>
								{fmtNum(String(totalAmount))}
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			{/* Signature section */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginTop: "16px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Certify:</div>
							<div style={{ marginTop: "4px" }}>{certifiedBy || "\u00a0"}</div>
							<div style={{ marginTop: "16px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Administrative Officer II / Designated Supply Officer
							</div>
						</td>
						<td style={{ width: "50%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Posted by:</div>
							<div style={{ marginTop: "4px" }}>{postedBy || "\u00a0"}</div>
							<div style={{ marginTop: "16px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Senior Bookkeeper
							</div>
							<div style={{ marginTop: "8px" }}>
								<span style={{ fontWeight: "bold" }}>Date: </span>{fmtDate(certificationDate) || "\u00a0"}
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}

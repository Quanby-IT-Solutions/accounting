import React from "react"

type RpcspLine = {
	article?: string
	description?: string
	semiExpendablePropertyNo?: string
	unitOfMeasure?: string
	unitValue: string
	balancePerCardQty: string
	onHandPerCardQty: string
	shortageOverageQty: string
	shortageOverageValue: string
	remarks?: string
}

type RpcspPreviewProps = {
	fundCluster?: string
	forWhich?: string
	nameOfAccountableOfficer?: string
	officialDesignation?: string
	entityName?: string
	dateOfAssumption?: string
	certifiedCorrectBy?: string
	approvedBy?: string
	verifiedBy?: string
	rpcspNo?: string
	lines: RpcspLine[]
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

export function RpcspPreview({
	fundCluster = "",
	forWhich = "",
	nameOfAccountableOfficer = "",
	officialDesignation = "",
	entityName = "",
	dateOfAssumption = "",
	certifiedCorrectBy = "",
	approvedBy = "",
	verifiedBy = "",
	rpcspNo = "Auto-generated",
	lines,
}: RpcspPreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => lines[i] ?? null)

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
					REPORT ON THE PHYSICAL COUNT OF SEMI-EXPENDABLE PROPERTY (RPCSP)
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
							<span style={{ fontWeight: "bold" }}>For which: </span>{forWhich || "\u00a0"}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>RPCSP No.: </span>{rpcspNo}
						</td>
					</tr>
					<tr>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Name of Accountable Officer: </span>{nameOfAccountableOfficer || "\u00a0"}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Official Designation: </span>{officialDesignation || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td colSpan={2} style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Date of Assumption: </span>{fmtDate(dateOfAssumption) || "\u00a0"}
						</td>
					</tr>
				</tbody>
			</table>

			{/* Line items table */}
			<div style={{ overflowX: "auto" }}>
				<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
					<colgroup>
						<col style={{ width: "10%" }} />
						<col style={{ width: "20%" }} />
						<col style={{ width: "13%" }} />
						<col style={{ width: "8%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "9%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "10%" }} />
					</colgroup>
					<thead>
						<tr>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Article</th>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Description</th>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Semi-expendable Property No.</th>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Unit of Measure</th>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Unit Value</th>
							<th className={th} colSpan={2} style={{ backgroundColor: "#e8e8e8" }}>Balance per Card</th>
							<th className={th} colSpan={2} style={{ backgroundColor: "#e8e8e8" }}>Shortage/Overage</th>
							<th className={th} rowSpan={2} style={{ backgroundColor: "#f0f0f0" }}>Remarks</th>
						</tr>
						<tr>
							<th className={th} style={{ backgroundColor: "#e8e8e8" }}>Qty</th>
							<th className={th} style={{ backgroundColor: "#e8e8e8" }}>On Hand Per Card Qty</th>
							<th className={th} style={{ backgroundColor: "#e8e8e8" }}>Qty</th>
							<th className={th} style={{ backgroundColor: "#e8e8e8" }}>Value</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((line, idx) => (
							<tr key={idx} style={{ height: "18px" }}>
								<td className={cell}>{line?.article || "\u00a0"}</td>
								<td className={cell}>{line?.description || "\u00a0"}</td>
								<td className={cell}>{line?.semiExpendablePropertyNo || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "center" }}>{line?.unitOfMeasure || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.unitValue) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.balancePerCardQty) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.onHandPerCardQty) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.shortageOverageQty) : "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{line ? fmtNum(line.shortageOverageValue) : "\u00a0"}</td>
								<td className={cell}>{line?.remarks || "\u00a0"}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			{/* Signature section */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginTop: "16px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "33%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Certified Correct by:</div>
							<div style={{ marginTop: "4px" }}>{certifiedCorrectBy || "\u00a0"}</div>
							<div style={{ marginTop: "16px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Accountable Officer
							</div>
						</td>
						<td style={{ width: "33%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Approved by:</div>
							<div style={{ marginTop: "4px" }}>{approvedBy || "\u00a0"}</div>
							<div style={{ marginTop: "16px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Head of Agency/Authorized Representative
							</div>
						</td>
						<td style={{ width: "33%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Verified by:</div>
							<div style={{ marginTop: "4px" }}>{verifiedBy || "\u00a0"}</div>
							<div style={{ marginTop: "16px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Auditor
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}

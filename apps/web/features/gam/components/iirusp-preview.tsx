import React from "react"

type IiruspItem = {
	inventory?: string
	dateAcquired?: string
	particularsArticles?: string
	propertyNo?: string
	qty: string
	unitCost: string
	totalCost: string
	accumulatedDepreciation: string
	accumulatedImpairmentLosses: string
	carryingAmount: string
	remarks?: string
}

export type IiruspPreviewProps = {
	iiruspNo?: string
	entityName?: string
	nameOfAccountableOfficer?: string
	designation?: string
	station?: string
	fundCluster?: string
	disposal?: string
	sale?: string
	transfer?: string
	destruction?: string
	others?: string
	total?: string
	appraisedValue?: string
	recordOfSalesOrNo?: string
	recordOfSalesAmount?: string
	items: IiruspItem[]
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

export function IiruspPreview({
	iiruspNo = "Auto-generated",
	entityName = "",
	nameOfAccountableOfficer = "",
	designation = "",
	station = "",
	fundCluster = "",
	disposal = "",
	sale = "",
	transfer = "",
	destruction = "",
	others = "",
	total = "0",
	appraisedValue = "0",
	recordOfSalesOrNo = "",
	recordOfSalesAmount = "0",
	items,
}: IiruspPreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => items[i] ?? null)

	const cell = "border border-gray-400 px-1 py-0.5 text-[6.5pt] align-top"
	const th = "border border-gray-400 px-1 py-0.5 text-[6.5pt] font-semibold text-center bg-gray-100"

	return (
		<div
			style={{
				width: "210mm",
				minHeight: "297mm",
				padding: "10mm 12mm",
				fontFamily: "Arial, sans-serif",
				fontSize: "7pt",
				backgroundColor: "#fff",
				boxSizing: "border-box",
			}}
		>
			{/* ── Title ── */}
			<div style={{ textAlign: "center", marginBottom: "6px" }}>
				<div style={{ fontSize: "9.5pt", fontWeight: "bold", letterSpacing: "0.4px", lineHeight: 1.3 }}>
					INVENTORY AND INSPECTION REPORT OF UNSERVICEABLE SEMI-EXPENDABLE PROPERTY (IIRUSP)
				</div>
			</div>

			{/* ── Header ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "5px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "45%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name: </span>{entityName || "\u00a0"}
						</td>
						<td style={{ width: "30%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>{fundCluster || "\u00a0"}
						</td>
						<td style={{ width: "25%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>IIRUSP No.: </span>{iiruspNo}
						</td>
					</tr>
					<tr>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Name of Accountable Officer: </span>{nameOfAccountableOfficer || "\u00a0"}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Designation: </span>{designation || "\u00a0"}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Station: </span>{station || "\u00a0"}
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── SECTION A: INVENTORY ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					INVENTORY
				</div>
				<div style={{ overflowX: "auto" }}>
					<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
						<colgroup>
							<col style={{ width: "8%" }} />
							<col style={{ width: "8%" }} />
							<col style={{ width: "16%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "5%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "10%" }} />
							<col style={{ width: "10%" }} />
							<col style={{ width: "9%" }} />
							<col style={{ width: "7%" }} />
						</colgroup>
						<thead>
							<tr>
								<th className={th}>Inventory</th>
								<th className={th}>Date Acquired</th>
								<th className={th}>Particulars / Articles</th>
								<th className={th}>Property No.</th>
								<th className={th}>Qty.</th>
								<th className={th}>Unit Cost</th>
								<th className={th}>Total Cost</th>
								<th className={th}>Accumulated Depreciation</th>
								<th className={th}>Accumulated Impairment Losses</th>
								<th className={th}>Carrying Amount</th>
								<th className={th}>Remarks</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((item, idx) => (
								<tr key={idx} style={{ height: "18px" }}>
									<td className={cell}>{item?.inventory || "\u00a0"}</td>
									<td className={cell}>{item ? fmtDate(item.dateAcquired) || "\u00a0" : "\u00a0"}</td>
									<td className={cell}>{item?.particularsArticles || "\u00a0"}</td>
									<td className={cell}>{item?.propertyNo || "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.qty) : "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.unitCost) : "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.totalCost) : "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.accumulatedDepreciation) : "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.accumulatedImpairmentLosses) : "\u00a0"}</td>
									<td className={cell} style={{ textAlign: "right" }}>{item ? fmtNum(item.carryingAmount) : "\u00a0"}</td>
									<td className={cell}>{item?.remarks || "\u00a0"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>

			{/* ── SECTION B: INSPECTION AND DISPOSAL ── */}
			<div style={{ border: "1px solid #888" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					INSPECTION AND DISPOSAL
				</div>
				<table style={{ width: "100%", borderCollapse: "collapse" }}>
					<tbody>
						<tr style={{ borderBottom: "1px solid #ccc" }}>
							<td style={{ width: "20%", padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Disposal</div>
								<div style={{ fontSize: "7pt" }}>{disposal || "\u00a0"}</div>
							</td>
							<td style={{ width: "15%", padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Sale</div>
								<div style={{ fontSize: "7pt" }}>{sale || "\u00a0"}</div>
							</td>
							<td style={{ width: "15%", padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Transfer</div>
								<div style={{ fontSize: "7pt" }}>{transfer || "\u00a0"}</div>
							</td>
							<td style={{ width: "15%", padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Destruction</div>
								<div style={{ fontSize: "7pt" }}>{destruction || "\u00a0"}</div>
							</td>
							<td style={{ width: "15%", padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Others</div>
								<div style={{ fontSize: "7pt" }}>{others || "\u00a0"}</div>
							</td>
							<td style={{ width: "20%", padding: "3px 5px" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Total</div>
								<div style={{ fontSize: "7pt", textAlign: "right", fontWeight: "bold" }}>{fmtNum(total)}</div>
							</td>
						</tr>
						<tr>
							<td style={{ padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Appraised Value</div>
								<div style={{ fontSize: "7pt", textAlign: "right" }}>{fmtNum(appraisedValue)}</div>
							</td>
							<td colSpan={2} style={{ padding: "3px 5px", borderRight: "1px solid #ccc" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Record of Sales — OR No.</div>
								<div style={{ fontSize: "7pt" }}>{recordOfSalesOrNo || "\u00a0"}</div>
							</td>
							<td colSpan={3} style={{ padding: "3px 5px" }}>
								<div style={{ fontSize: "6pt", color: "#555", fontWeight: "bold" }}>Record of Sales — Amount</div>
								<div style={{ fontSize: "7pt", textAlign: "right" }}>{fmtNum(recordOfSalesAmount)}</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	)
}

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

const FIXED_ROWS = 24

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtNum(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function sumNum(items: IiruspItem[], key: keyof IiruspItem): number {
	return items.reduce((acc, item) => {
		const v = Number(item[key] ?? "0")
		return acc + (Number.isNaN(v) ? 0 : v)
	}, 0)
}

function Underline({ children, width }: { children: React.ReactNode; width?: string }) {
	return (
		<span style={{
			display: "inline-block",
			borderBottom: "1px solid #000",
			minWidth: width ?? "80px",
			textAlign: "center",
			lineHeight: 1.4,
		}}>
			{children}
		</span>
	)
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

	const totalQty = sumNum(items, "qty")
	const totalCostSum = sumNum(items, "totalCost")
	const totalAccDepr = sumNum(items, "accumulatedDepreciation")
	const totalAccImpair = sumNum(items, "accumulatedImpairmentLosses")
	const totalCarrying = sumNum(items, "carryingAmount")

	const b = "1px solid #000"

	const headerThStyle: React.CSSProperties = {
		border: b,
		padding: "2px 2px",
		fontSize: "6pt",
		fontWeight: "bold",
		textAlign: "center",
		verticalAlign: "middle",
		backgroundColor: "#fff",
		lineHeight: 1.2,
	}

	const numThStyle: React.CSSProperties = {
		border: b,
		padding: "1px",
		fontSize: "5.5pt",
		textAlign: "center",
		fontStyle: "italic",
		backgroundColor: "#fff",
	}

	const cellStyle: React.CSSProperties = {
		border: b,
		padding: "1px 2px",
		fontSize: "6pt",
		verticalAlign: "top",
		height: "14px",
	}

	const numCellStyle: React.CSSProperties = {
		...cellStyle,
		textAlign: "right",
	}

	return (
		<div
			style={{
				width: "297mm",
				minHeight: "210mm",
				padding: "8mm 10mm",
				fontFamily: "Arial, sans-serif",
				fontSize: "7pt",
				backgroundColor: "#fff",
				boxSizing: "border-box",
				position: "relative",
			}}
		>
			{/* ── Annex Number ── */}
			<div style={{ position: "absolute", top: "8mm", right: "10mm", fontStyle: "italic", fontSize: "8pt" }}>
				Annex A.10
			</div>

			{/* ── Title ── */}
			<div style={{ textAlign: "center", marginBottom: "3px" }}>
				<div style={{ fontSize: "8.5pt", fontWeight: "bold", letterSpacing: "0.5px", lineHeight: 1.3 }}>
					INVENTORY AND INSPECTION REPORT OF UNSERVICEABLE SEMI-EXPENDABLE PROPERTY
				</div>
				<div style={{ fontSize: "7pt", marginTop: "1px" }}>
					As of <Underline width="70px">{"\u00a0"}</Underline>
				</div>
			</div>

			{/* ── Entity Name / Fund Cluster ── */}
			<div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px", fontSize: "7pt" }}>
				<div>
					<span style={{ fontWeight: "bold" }}>Entity Name: </span>
					<Underline width="140px">{entityName || "\u00a0"}</Underline>
				</div>
				<div>
					<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>
					<Underline width="100px">{fundCluster || "\u00a0"}</Underline>
				</div>
			</div>

			{/* ── Identification row ── */}
			<div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px", fontSize: "7pt" }}>
				<div style={{ flex: 1, textAlign: "center" }}>
					<Underline width="150px">{nameOfAccountableOfficer || "\u00a0"}</Underline>
					<div style={{ fontSize: "6pt", fontStyle: "italic", marginTop: "1px" }}>(Name of Accountable Officer)</div>
				</div>
				<div style={{ flex: 1, textAlign: "center" }}>
					<Underline width="110px">{designation || "\u00a0"}</Underline>
					<div style={{ fontSize: "6pt", fontStyle: "italic", marginTop: "1px" }}>(Designation)</div>
				</div>
				<div style={{ flex: 1, textAlign: "center" }}>
					<Underline width="110px">{station || "\u00a0"}</Underline>
					<div style={{ fontSize: "6pt", fontStyle: "italic", marginTop: "1px" }}>(Station)</div>
				</div>
			</div>

			{/* ── Main Table ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
				<colgroup>
					{/* INVENTORY: Date, Particulars, Property No, Qty, Unit Cost, Total Cost, Acc Depr, Acc Impair, Carrying, Remarks */}
					<col style={{ width: "5%" }} />
					<col style={{ width: "13%" }} />
					<col style={{ width: "7%" }} />
					<col style={{ width: "3.5%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "5%" }} />
					{/* INSPECTION AND DISPOSAL: Sale, Transfer, Destruction, Others, Total, Appraised, OR No, Amount */}
					<col style={{ width: "4%" }} />
					<col style={{ width: "4%" }} />
					<col style={{ width: "4.5%" }} />
					<col style={{ width: "4.5%" }} />
					<col style={{ width: "4%" }} />
					<col style={{ width: "5.5%" }} />
					<col style={{ width: "4%" }} />
					<col style={{ width: "5.5%" }} />
				</colgroup>

				<thead>
					{/* ── Row 1: Section groups ── */}
					<tr>
						<th colSpan={10} style={{ ...headerThStyle, backgroundColor: "#f5f5f5" }}>INVENTORY</th>
						<th colSpan={8} style={{ ...headerThStyle, backgroundColor: "#f5f5f5" }}>INSPECTION AND DISPOSAL</th>
					</tr>

					{/* ── Row 2: Sub-group headers ── */}
					<tr>
						{/* INVENTORY individual columns — each rowSpan=2 */}
						<th rowSpan={2} style={headerThStyle}>Date Acquired</th>
						<th rowSpan={2} style={headerThStyle}>Particulars/ Articles</th>
						<th rowSpan={2} style={headerThStyle}>Property No.</th>
						<th rowSpan={2} style={headerThStyle}>Qty</th>
						<th rowSpan={2} style={headerThStyle}>Unit Cost</th>
						<th rowSpan={2} style={headerThStyle}>Total Cost</th>
						<th rowSpan={2} style={headerThStyle}>Accumulated Depreciation</th>
						<th rowSpan={2} style={headerThStyle}>Accumulated Impairment Losses</th>
						<th rowSpan={2} style={headerThStyle}>Carrying Amount</th>
						<th rowSpan={2} style={headerThStyle}>Remarks</th>
						{/* INSPECTION AND DISPOSAL sub-groups */}
						<th colSpan={3} style={headerThStyle}>DISPOSAL</th>
						<th rowSpan={2} style={headerThStyle}>Others (Specify)</th>
						<th rowSpan={2} style={headerThStyle}>Total</th>
						<th rowSpan={2} style={headerThStyle}>Appraised Value</th>
						<th colSpan={2} style={headerThStyle}>RECORD OF SALES</th>
					</tr>

					{/* ── Row 3: DISPOSAL and RECORD OF SALES leaf columns ── */}
					<tr>
						<th style={headerThStyle}>Sale</th>
						<th style={headerThStyle}>Transfer</th>
						<th style={headerThStyle}>Destruction</th>
						<th style={headerThStyle}>OR No.</th>
						<th style={headerThStyle}>Amount</th>
					</tr>

					{/* ── Row 4: Column numbers ── */}
					<tr>
						{["(1)","(2)","(3)","(4)","(5)","(6)","(7)","(8)","(9)","(10)","(11)","(12)","(13)","(14)","(15)","(16)","(17)","(18)"].map(n => (
							<th key={n} style={numThStyle}>{n}</th>
						))}
					</tr>
				</thead>

				<tbody>
					{rows.map((item, idx) => (
						<tr key={idx}>
							<td style={cellStyle}>{item ? fmtDate(item.dateAcquired) : "\u00a0"}</td>
							<td style={cellStyle}>{item?.particularsArticles || "\u00a0"}</td>
							<td style={cellStyle}>{item?.propertyNo || "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.qty) : "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.unitCost) : "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.totalCost) : "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.accumulatedDepreciation) : "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.accumulatedImpairmentLosses) : "\u00a0"}</td>
							<td style={numCellStyle}>{item ? fmtNum(item.carryingAmount) : "\u00a0"}</td>
							<td style={cellStyle}>{item?.remarks || "\u00a0"}</td>
							{/* INSPECTION AND DISPOSAL — blank (per-item disposal not tracked) */}
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
							<td style={cellStyle}>{"\u00a0"}</td>
							<td style={numCellStyle}>{"\u00a0"}</td>
						</tr>
					))}

					{/* ── TOTAL row ── */}
					<tr style={{ backgroundColor: "#f0f0f0" }}>
						<td colSpan={3} style={{ ...cellStyle, fontWeight: "bold", textAlign: "center" }}>TOTAL</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(String(totalQty))}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(String(totalCostSum))}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(String(totalAccDepr))}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(String(totalAccImpair))}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(String(totalCarrying))}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={numCellStyle}>{"\u00a0"}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(total)}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(appraisedValue)}</td>
						<td style={cellStyle}>{recordOfSalesOrNo || "\u00a0"}</td>
						<td style={{ ...numCellStyle, fontWeight: "bold" }}>{fmtNum(recordOfSalesAmount)}</td>
					</tr>
				</tbody>
			</table>

			{/* ── Certification 3-column section ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginTop: "0" }}>
				<tbody>
					<tr>
						<td style={{ border: b, borderTop: "none", padding: "4px 5px", width: "35%", verticalAlign: "top", fontSize: "6.5pt" }}>
							I HEREBY request inspection and disposition, pursuant to Section 79 of PD 1445, of the property enumerated above.
						</td>
						<td style={{ border: b, borderTop: "none", borderLeft: "none", padding: "4px 5px", width: "35%", verticalAlign: "top", fontSize: "6.5pt" }}>
							I CERTIFY that I have inspected each and every article enumerated in this report, and that the disposition made thereof was, in my judgment, the best for the public interest.
						</td>
						<td style={{ border: b, borderTop: "none", borderLeft: "none", padding: "4px 5px", width: "30%", verticalAlign: "top", fontSize: "6.5pt" }}>
							I CERTIFY that I have witnessed the disposition of the articles enumerated on this report this{" "}
							<Underline width="16px">{"\u00a0"}</Underline> day of{" "}
							<Underline width="40px">{"\u00a0"}</Underline>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Signature Section ── */}
			<div style={{ marginTop: "10px", fontSize: "6.5pt" }}>
				<div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
					<div>Requested by:</div>
					<div style={{ marginLeft: "40%" }}>Approved by:</div>
					<div />
				</div>
				<div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
					<div style={{ flex: 1, textAlign: "center" }}>
						<div style={{ borderTop: b, marginTop: "20px", paddingTop: "2px" }}>
							(Signature over Printed Name of<br />Accountable Officer)
						</div>
					</div>
					<div style={{ flex: 1, textAlign: "center" }}>
						<div style={{ borderTop: b, marginTop: "20px", paddingTop: "2px" }}>
							(Signature over Printed Name of<br />Authorized Official)
						</div>
					</div>
					<div style={{ flex: 1, textAlign: "center" }}>
						<div style={{ borderTop: b, marginTop: "20px", paddingTop: "2px" }}>
							(Signature over Printed Name of<br />Inspection Officer)
						</div>
					</div>
					<div style={{ flex: 1, textAlign: "center" }}>
						<div style={{ borderTop: b, marginTop: "20px", paddingTop: "2px" }}>
							(Signature over Printed Name of<br />Witness)
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}

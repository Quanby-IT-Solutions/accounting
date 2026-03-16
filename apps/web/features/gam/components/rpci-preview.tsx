import React from "react"

type RpciLine = {
	article?: string
	description?: string
	stockNo?: string
	unitOfMeasure?: string
	balancePerCard: string
	unitValue: string
	onHandPerCount: string
	shortageOverage: string
	remarks?: string
}

export type RpciPreviewProps = {
	rpciNo?: string
	typeOfInventory?: string
	asAtDate?: string
	fundCluster?: string
	nameOfAccountableOfficer?: string
	officialDesignation?: string
	entityName?: string
	dateOfAssumption?: string
	certifiedCorrectBy?: string
	approvedBy?: string
	verifiedBy?: string
	lines: RpciLine[]
}

const FIXED_ROWS = 15
const b = "1px solid #000"
const bThick = "2px solid #000"

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtNum(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function calcValue(shortageOverage: string, unitValue: string) {
	const qty = Number(shortageOverage)
	const val = Number(unitValue)
	if (Number.isNaN(qty) || Number.isNaN(val)) return ""
	const result = qty * val
	return result === 0 ? "" : fmtNum(String(result))
}

function Underline({ children, width }: { children: React.ReactNode; width?: string }) {
	return (
		<span style={{
			display: "inline-block",
			borderBottom: b,
			minWidth: width ?? "80px",
			textAlign: "center",
			lineHeight: 1.5,
		}}>
			{children}
		</span>
	)
}

export function RpciPreview({
	rpciNo = "Auto-generated",
	typeOfInventory = "",
	asAtDate = "",
	fundCluster = "",
	nameOfAccountableOfficer = "",
	officialDesignation = "",
	entityName = "",
	dateOfAssumption = "",
	certifiedCorrectBy = "",
	approvedBy = "",
	verifiedBy = "",
	lines,
}: RpciPreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => lines[i] ?? null)

	const fs = "7.5pt"

	const thStyle: React.CSSProperties = {
		border: b,
		padding: "3px 4px",
		fontSize: "7pt",
		fontWeight: "bold",
		textAlign: "center",
		verticalAlign: "middle",
		backgroundColor: "#fff",
		lineHeight: 1.3,
	}

	const tdStyle: React.CSSProperties = {
		border: b,
		padding: "1px 3px",
		fontSize: fs,
		verticalAlign: "top",
		height: "17px",
	}

	return (
		<div style={{
			width: "297mm",
			minHeight: "210mm",
			padding: "8mm 10mm",
			fontFamily: "Arial, sans-serif",
			fontSize: fs,
			backgroundColor: "#fff",
			boxSizing: "border-box",
			position: "relative",
		}}>
			{/* ── Appendix 66 ── */}
			<div style={{ position: "absolute", top: "8mm", right: "10mm", fontStyle: "italic", fontSize: "9pt" }}>
				Appendix 66
			</div>

			{/* ── Title ── */}
			<div style={{ textAlign: "center", fontWeight: "bold", fontSize: "11pt", marginBottom: "3px", marginTop: "2px" }}>
				REPORT ON THE PHYSICAL COUNT OF INVENTORIES
			</div>

			{/* ── Type of Inventory Item ── */}
			<div style={{ textAlign: "center", marginBottom: "3px" }}>
				<Underline width="180px">{typeOfInventory || "\u00a0"}</Underline>
				<div style={{ fontSize: "7pt", fontStyle: "italic" }}>(Type of Inventory Item)</div>
			</div>

			{/* ── As at ── */}
			<div style={{ textAlign: "center", marginBottom: "4px", fontSize: fs }}>
				<span style={{ fontWeight: "bold" }}>As at </span>
				<Underline width="110px">{fmtDate(asAtDate) || "\u00a0"}</Underline>
			</div>

			{/* ── Fund Cluster ── */}
			<div style={{ marginBottom: "3px", fontSize: fs }}>
				<span style={{ fontWeight: "bold" }}>Fund Cluster : </span>
				<Underline width="150px">{fundCluster || "\u00a0"}</Underline>
			</div>

			{/* ── For which... ── */}
			<div style={{ marginBottom: "5px", fontSize: fs, lineHeight: 1.7 }}>
				<span style={{ fontWeight: "bold" }}>For which </span>
				<Underline width="110px">
					<span style={{ fontStyle: "italic" }}>{nameOfAccountableOfficer || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Name of Accountable Officer)</span>
				<span> , </span>
				<Underline width="90px">
					<span style={{ fontStyle: "italic" }}>{officialDesignation || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Official Designation)</span>
				<span> , </span>
				<Underline width="110px">
					<span style={{ fontStyle: "italic" }}>{entityName || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Entity Name)</span>
				<span> is accountable, having assumed such accountability on </span>
				<Underline width="90px">
					<span style={{ fontStyle: "italic" }}>{dateOfAssumption ? fmtDate(dateOfAssumption) : "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Date of Assumption)</span>
			</div>

			{/* ── Main Table (data rows + signature row) ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", border: bThick }}>
				<colgroup>
					<col style={{ width: "7%" }} />
					<col style={{ width: "20%" }} />
					<col style={{ width: "8%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "7%" }} />
					<col style={{ width: "9%" }} />
					<col style={{ width: "9%" }} />
					<col style={{ width: "9%" }} />
					<col style={{ width: "9%" }} />
					<col style={{ width: "16%" }} />
				</colgroup>

				<thead>
					{/* ── Header Row 1 ── */}
					<tr>
						<th rowSpan={2} style={thStyle}>Article</th>
						<th rowSpan={2} style={thStyle}>Description</th>
						<th rowSpan={2} style={thStyle}>Stock Number</th>
						<th rowSpan={2} style={thStyle}>Unit of Measure</th>
						<th rowSpan={2} style={thStyle}>Unit Value</th>
						<th style={thStyle}>Balance Per Card</th>
						<th style={thStyle}>On Hand Per Count</th>
						<th colSpan={2} style={thStyle}>Shortage/Overage</th>
						<th rowSpan={2} style={thStyle}>Remarks</th>
					</tr>
					{/* ── Header Row 2 ── */}
					<tr>
						<th style={{ ...thStyle, fontWeight: "normal", fontStyle: "italic" }}>(Quantity)</th>
						<th style={{ ...thStyle, fontWeight: "normal", fontStyle: "italic" }}>(Quantity)</th>
						<th style={thStyle}>Quantity</th>
						<th style={thStyle}>Value</th>
					</tr>
				</thead>

				<tbody>
					{rows.map((line, idx) => (
						<tr key={idx}>
							<td style={tdStyle}>{line?.article || "\u00a0"}</td>
							<td style={tdStyle}>{line?.description || "\u00a0"}</td>
							<td style={tdStyle}>{line?.stockNo || "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "center" }}>{line?.unitOfMeasure || "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>{line ? fmtNum(line.unitValue) : "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>{line ? fmtNum(line.balancePerCard) : "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>{line ? fmtNum(line.onHandPerCount) : "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>{line ? fmtNum(line.shortageOverage) : "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>{line ? (calcValue(line.shortageOverage, line.unitValue) || "\u00a0") : "\u00a0"}</td>
							<td style={tdStyle}>{line?.remarks || "\u00a0"}</td>
						</tr>
					))}

					{/* ── Signature Row (inside same outer border) ── */}
					<tr>
						<td colSpan={4} style={{ border: b, borderLeft: "none", padding: "5px 8px", verticalAlign: "top", fontSize: fs }}>
							<div style={{ marginBottom: "16px" }}>Certified Correct by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{certifiedCorrectBy || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of<br />Inventory Committee Chair and<br />Members
							</div>
						</td>
						<td colSpan={3} style={{ border: b, padding: "5px 8px", verticalAlign: "top", fontSize: fs }}>
							<div style={{ marginBottom: "16px" }}>Approved by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{approvedBy || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of Head of<br />Agency/Entity or Authorized Representative
							</div>
						</td>
						<td colSpan={3} style={{ border: b, borderRight: "none", padding: "5px 8px", verticalAlign: "top", fontSize: fs }}>
							<div style={{ marginBottom: "16px" }}>Verified by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{verifiedBy || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of COA<br />Representative
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
